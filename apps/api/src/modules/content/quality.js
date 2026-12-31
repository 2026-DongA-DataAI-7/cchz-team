import { isClosedDown } from "../../../../web/src/shared/placePolicy.js";
import {editText} from "../../../../web/src/shared/post.js";
import {db} from "../../infrastructure/db.js";
import {kept,isLive} from "../../infrastructure/kept.js";
import { correctionsFor, displayKey } from "../../../../web/src/shared/categories.js";
import { text, coordinates, number, details } from "./fields.js";
import { fail, record } from "../identity/index.js";
const changes = kept("content_change"), infoChanges = kept("content_info");
export const edits = [changes, infoChanges];
export const overlay = (p) => {
  const next={...p,...changes.get(p.id)};
  // An administrative text correction must not remove approved photos.
  if(next.description!==p.description&&p.blocks?.length){
    const lines=next.description.split("\n");
    const texts=p.blocks.filter(b=>!b.src);
    if(lines.length===texts.length){
      let i=0;
      next.blocks=p.blocks.map(b=>b.src?b:editText(b,lines[i++]));
    }else next.blocks=[{text:next.description},...p.blocks.filter(b=>b.src)];
  }
  const patch=infoChanges.get(p.id);
  if(patch){
    next.info={...p.info};
    for(const [k,v] of Object.entries(patch)){if(v===null)delete next.info[k];else next.info[k]=v;}
  }
  return next;
};
export const visible = (p) => !p.suspended && !p.duplicateOf && !isClosedDown(p);
export async function revise(actor, current, b, pool=db) {
  if (!current) fail("콘텐츠를 찾을 수 없습니다.", 404);
  const reason = text(b.reason);
  if (!reason) fail("수정 사유가 필요합니다.");
  const patch = {
    ...coordinates(b),
    suspended: b.suspended === undefined ? !!current.suspended : b.suspended === true,
    displayPrice: number(b.displayPrice),
  };
  for (const k of [
    "name",
    "description",
    "address",
    "hours",
    "operation",
    "checked",
    "imageSource",
    "rights",
    "duplicateOf",
    "region",
  ])
    patch[k] = text(b[k], k === "description" ? 20000 : 200);
  if (
    !patch.name ||
    !patch.address ||
    !patch.description ||
    !["정상 영업", "휴업", "폐업", "미확인"].includes(patch.operation)
  )
    fail("이름, 주소, 소개와 영업 상태를 확인하세요.");
  if (patch.checked) {
    const date=new Date(patch.checked+"T00:00:00Z");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(patch.checked)||!Number.isFinite(date.getTime())||
       date.getUTCFullYear()<1||date.toISOString().slice(0,10)!==patch.checked)
      fail("확인일을 검토하세요.");
  }
  if (patch.duplicateOf === current.id)
    fail("자기 자신을 중복 대상으로 지정할 수 없습니다.");
  const next = { ...changes.get(current.id) };
  const keys = Object.keys(patch).filter(
    (k) => (current[k] ?? "") !== (patch[k] ?? ""),
  );
  for (const k of keys) next[k] = patch[k];
  if (b.unitPrice != null)
    keys.push("예약 단가 " + current.id + " → " + b.unitPrice);
  // 예약과 통계는 content의 공개 상태를 보므로 사업자가 올린 가게도 함께 고친다.
  if(pool&&(!current.partnerProvided||isLive())){
    const operation={"정상 영업":"open","휴업":"temporary_closed","폐업":"closed","미확인":"unknown"};
    const [result]=await pool.execute(
      "UPDATE content SET publication_status=?, operating_status=? WHERE service_id=?",
      [patch.suspended?"suspended":"public",operation[patch.operation],current.id]);
    if(result.affectedRows===0)fail("콘텐츠를 찾을 수 없습니다.",404);
  }
  if((current.displayPrice??null)!==(patch.displayPrice??null))record(actor,"가격 변경",current.id,{target_type:"content_detail",before_price:current.displayPrice??null,after_price:patch.displayPrice??null});
  changes.set(current.id, next);
  record(
    actor,
    "정보 변경 " + keys.join(", ") + " · " + reason,
    current.name + " (" + current.id + ")",
  );
  return { ok: true };
}
// An approved partner update supersedes overlapping editorial fields only.
// Moderation, rights, source and duplicate decisions stay with the administrator.
export function reconcile(previous, next) {
  const patch = changes.get(next.id);
  if (!previous) return;
  if(patch){
    if(previous.subcategory!==next.subcategory)delete patch.subcategory;
    changes.touch(next.id);
  }
  const infoPatch=infoChanges.get(next.id);
  if(infoPatch)infoChanges.touch(next.id);
  if(infoPatch)for(const k of Object.keys(infoPatch))if(previous.info?.[k]!==next.info?.[k])delete infoPatch[k];
  if(!patch)return;
  for (const k of [
    "name",
    "address",
    "region",
    "description",
    "hours",
    "lat",
    "lng",
    "displayPrice",
  ]) {
    if (previous[k] !== next[k]) delete patch[k];
  }
}

// Only editable descriptive fields; reservation configuration and products are not rewritten here.
export function reviseInfo(actor,current,b) {
  if(!current) fail('콘텐츠를 찾을 수 없습니다.',404);
  const reason=text(b.reason);
  if(!reason)fail('수정 사유가 필요합니다.');
  if(b.subcategory!==undefined&&b.info===undefined)b={...b,info:{}};
  if(!b.info || typeof b.info !== 'object' || Array.isArray(b.info))fail('상세정보를 확인하세요.');
  const child=displayKey(b.subcategory??b.info["세부 분류"]);
  if(child!==undefined&&!correctionsFor(current.category).includes(child)) fail("세부 분류를 확인하세요.");
  const editable=details({info:b.info}).info;
  const allowed=['세부 분류','휴무일','시설·편의정보','세부 유형','작가·양조장 소개','소재','제작기법','주종','체크인','체크아웃','문양','역사','행사','방문 안내','주차·교통'];
  if(Object.keys(b.info).some(k=>!allowed.includes(k)))fail('지원하지 않는 상세정보 항목입니다.');
  const patch={...infoChanges.get(current.id)};
  for(const k of Object.keys(b.info)) {
    if(typeof b.info[k]!=="string")fail('상세정보는 문자열로 입력하세요.');
    if(k!=="세부 분류")patch[k]=editable[k]||null;
  }
  const finish=()=>{
    if(child!==undefined&&!persist)changes.set(current.id,{...changes.get(current.id),subcategory:child});
    infoChanges.set(current.id,patch);
    record(actor,'상세정보 변경 · '+reason,current.name+' ('+current.id+')');
    return {ok:true};
  };
  const persist=db&&!current.partnerProvided&&child!==undefined;
  if(!persist)return finish();
  return db.execute('UPDATE content SET subcategory=? WHERE service_id=?',[child,current.id]).then(([result])=>{
    if(!result.affectedRows)fail('콘텐츠를 찾을 수 없습니다.',404);
    return finish();
  });
}

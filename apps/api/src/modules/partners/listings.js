import {importProducts} from "../order/catalog.js";
import { partnerOptions, classify, displayKey, listingCategory } from "../../../../web/src/shared/categories.js";
import { overlay,reconcile } from "../content/quality.js";
import { resolveAddress } from "../tags/regions.js";
import { details, postFields, text } from "../content/fields.js";
import { randomUUID } from "node:crypto";
import { fail, record } from "../identity/index.js";
import { photo } from "../reviews/index.js";
import { knownTag, tagRevision } from "../tags/index.js";
import { mode } from "../../infrastructure/db.js";
import { kept } from "../../infrastructure/kept.js";
import { drafts as draftTable, listings as listingTable } from "../../infrastructure/tables/shops.js";
export const published = kept("published", { order: 3, table: listingTable }),
  drafts = kept("drafts", { order: 3, table: draftTable });
// 시연 서버의 가게만 시연이라고 적는다.
const demo = mode === "demo";
import { bindShop, send, admins } from "../notifications/events.js";
bindShop((place) => [...published].find(([, p]) => p.id === place)?.[0]);
export const owned = (u) => published.get(u?.id)?.id;
export function save(u, b) {
  const old = drafts.get(u.id), live = published.get(u.id);
  const waiting = old?.state === "검토 중";
  if (waiting && !(live && b.submit)) fail("이미 검토 중입니다.");
  // 저장하면 바로 공개되므로, 먼저 열어 둔 창의 옛 내용이 새 내용을 덮지 못하게 한다.
  // 첫 등록의 임시 저장도 같다. 번호가 없으면 저장된 내용을 보지 못한 창이다.
  if (old && (b.revision || "") !== (old.revision || ""))
    fail("다른 창에서 먼저 저장했어요. 새로고침한 뒤 다시 수정해 주세요.", 409);
  const category=listingCategory(text(b.category,20),b.subcategory??b.info?.["세부 분류"]);
  if(category==="축제/공연")fail("축제와 공연은 관리자가 등록해요.");
  if (
    !["공방", "전통주", "숙소", "음식", "관광지", "소장거리", "전통놀이"].includes(
      category,
    ) ||
    (published.has(u.id) && published.get(u.id).category !== category)
  )
    fail("분류를 확인하세요. 게시 후 분류 변경은 지원하지 않아요.");
  if (b.tags !== undefined && !Array.isArray(b.tags))
    fail("태그 목록을 확인하세요.");
  if (b.tagRevision !== undefined && b.tagRevision !== tagRevision())
    fail("태그 목록이 변경되었습니다. 최신 목록을 확인한 후 다시 저장하세요.", 409);
  // Preserve links to disabled tags across edits, but never accept new disabled or unknown links.
  const previous = new Map((old?.tags || []).map(knownTag).filter(Boolean).map(t => [t.id, t]));
  const chosen = new Map();
  for (const value of b.tags ?? old?.tags ?? []) {
    const t = knownTag(value);
    if (!t || (!t.active && !previous.has(t.id)))
      fail("변경되었거나 사용할 수 없는 태그가 있습니다. 태그 목록을 새로고침하세요.", 409);
    chosen.set(t.id, t);
  }
  if ([...chosen.values()].filter(t => t.active).length > 15)
    fail("문화 태그는 최대 15개입니다.");
  for (const t of previous.values()) if (!t.active) chosen.set(t.id, t);
  const tags = [...chosen.values()].map(t => t.name);
  const child=displayKey(b.subcategory??b.info?.["세부 분류"]??(old?.category===category?old.subcategory:null));
  if(child!=null && !partnerOptions(category).includes(child)) fail("세부 분류를 확인하세요.");
  const field=(value,label,max)=>{
    if(value!=null&&(typeof value!=="string"||value.length>max))fail(label+" 항목은 "+max+"자까지 입력하세요.");
    const v=text(value,max);
    if(b.submit&&!v)fail(label+" 항목을 입력하세요.");
    return v;
  };
  const name=field(b.name,"장소 이름",80),address=field(b.address,"도로명 주소",180);
  const entry = {
    id: old?.id || "local-" + randomUUID(),
    ...details(b,{draft:!b.submit}),
    name,
    region: resolveAddress(address).at(-1)?.abbr || field(b.region,"지역",30),
    address,
    ...postFields(b,"사업장 소개",!!b.submit),
    hours: String(b.hours || "").slice(0, 120),
    cover: photo(b.cover),
    imageSource: "사업자 제공",
    category,
    tags,
    visit: "상시",
    demo,
    active: true,
    source: demo ? "사업자 등록 시연" : "사업자 제공",
    state: b.submit ? "검토 중" : "임시 저장",
  };
  // 관리자가 보고 있는 상호와 위치는 결정이 날 때까지 바꾸지 않는다.
  if (waiting && LOCATED.some(k => !same(entry[k], old[k])))
    fail("상호와 위치는 검토가 끝난 뒤에 바꿀 수 있어요.");
  identify(entry.products, live?.products || old?.products || [], !!live);
  const linked=live?.products||[];
  for(const item of entry.products){
    if(item.type!=="상품")continue;
    const prior=linked.find(x=>x.type==="상품"&&x.title===item.title);
    if(prior?.storeId)item.storeId=prior.storeId;
  }
  entry.subcategory=child??classify(entry);
  // 세부 분류를 비워 두면 이름과 태그로 정하므로, 축제/공연 제한은 그 결과에도 적용한다.
  if(!partnerOptions(category).includes(entry.subcategory))fail("세부 분류를 골라 주세요. 축제와 공연은 관리자가 등록해요.");
  entry.revision = randomUUID();
  const review = b.submit && (!live || LOCATED.some(k => !same(entry[k], live[k])));
  // 관리자의 결정이 지금 이 요청에 대한 것인지 확인하는 번호.
  if (review) entry.reviewId = waiting ? old.reviewId : randomUUID();
  if (b.submit && live) {
    // 상호나 위치가 바뀌었으면 그 부분만 지금 공개된 값으로 두고 나머지를 먼저 공개한다.
    const kept = review ? Object.fromEntries(LOCATED.map(k => [k, live[k]])) : {};
    apply(u, u.id, { ...entry, ...kept, state: "게시 승인" }, true);
    if (!review) entry.state = "게시 승인";
  }
  drafts.set(u.id, entry);
  if (review && !waiting)
    admins(
      "approval",
      "entry:" + entry.revision,
      "콘텐츠 검토 요청 · " + entry.name,
      { page: 3, id: entry.id },
    );
  return entry;
}
// 게시된 사업장에서 관리자 승인이 필요한 항목. 지도 위치도 주소와 같이 다룬다.
const LOCATED = ["name", "address", "region", "lat", "lng"];
const PARTS = {소개:["description","blocks"],사진:["cover","photos"],"운영 시간":["hours"],가격:["displayPrice"],"메뉴와 항목":["products"],
  태그:["tags"],"상세 정보":["info","subcategory"]};
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
// 항목마다 바뀌지 않는 번호를 둔다. 이름이 같거나 순서, 이름이 바뀌어도 같은 항목을 찾는다.
const twin = x => y => y.type === x.type && y.title === x.title;
const only = rows => rows.length === 1 ? rows[0] : null;
// 번호가 없는 항목에 번호를 붙인다. from에 같은 항목이 하나뿐이면 그 번호를 함께 쓴다.
function stamp(rows = [], from = []) {
  for (const x of rows) if (!x.id) {
    const id = only(from.filter(twin(x)))?.id;
    x.id = id && !rows.some(y => y.id === id) ? id : randomUUID();
  }
}
// 사업자 화면이 읽는 내용. 옛 항목에도 번호를 붙여 보내야 저장할 때 같은 항목을 찾는다.
export function current(owner) {
  const d = drafts.get(owner), live = published.get(owner), old = JSON.stringify([d?.products, live?.products]);
  stamp(live?.products);
  stamp(d?.products, live?.products);
  if (JSON.stringify([d?.products, live?.products]) !== old) for (const store of [drafts, published]) if (store.has(owner)) store.touch(owner);
  return d;
}
function identify(next, before, live) {
  stamp(before);
  const used = new Set();
  for (const x of next) if (x.id && !used.has(x.id)) used.add(x.id); else x.id = null;
  // 지우고 같은 이름으로 다시 넣은 항목은 하나뿐일 때만 같은 항목으로 본다. 여럿이면 짝을 추측하지 않는다.
  const known = new Set(before.map(x => x.id)), fresh = next.filter(x => !known.has(x.id));
  let gone = before.filter(x => !used.has(x.id));
  const pairs = fresh.map(x => [x, only(fresh.filter(twin(x))) && only(gone.filter(twin(x)))]).filter(([, old]) => old);
  for (const [x, old] of pairs) x.id = old.id;
  gone = gone.filter(old => !pairs.some(p => p[1] === old));
  for (const x of next) {
    if (x.id) continue;
    // 번호 없이 온 항목이 사라진 항목을 고친 것인지 새것인지 알 수 없으면 가격 기록이 틀릴 수 있다.
    if (live && gone.some(old => old.type === x.type)) fail("메뉴나 항목 정보가 오래됐어요. 새로고침한 뒤 다시 수정해 주세요.", 409);
    x.id = randomUUID();
  }
}
function priceChanges(prev, next) {
  const before = new Map((prev.products || []).map(x => [x.id, x]));
  return next.products.flatMap(x => {
    if (x.storeId) return [];
    const old = before.get(x.id);
    return old && (old.price ?? null) !== (x.price ?? null) ? [[x.title, old.price ?? null, x.price ?? null]] : [];
  });
}
// 공개 내용을 바꾸는 유일한 곳. 관리자 승인과 사업자의 바로 수정이 함께 쓴다.
function apply(actor, owner, d, direct = false) {
  const prev = published.get(owner);
  const before = prev ? overlay(prev).displayPrice ?? null : null;
  const changed = direct ? Object.keys(PARTS).filter(label => PARTS[label].some(k => !same(prev[k], d[k]))) : [];
  reconcile(prev, d);
  const after = overlay(d).displayPrice ?? null;
  const priced = (action, before_price, after_price) =>
    record(actor, action, d.id, {target_type: "content_detail", before_price, after_price});
  if (before !== after) priced("가격 변경", before, after);
  if (prev) for (const [title, was, now] of priceChanges(prev, d)) priced("가격 변경 · " + title, was, now);
  importProducts(owner, d, direct);
  published.set(owner, { ...d });
  if (changed.length) record(actor, "사업자 바로 수정 · " + changed.join(", "), d.name);
}
export function publish(actor, b) {
  const d = drafts.get(b.owner);
  if (!d || d.state !== "검토 중") fail("검토 요청이 없습니다.");
  if (b.review !== d.reviewId) fail("그사이 검토 요청이 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요.", 409);
  d.state = b.approve ? "게시 승인" : "반려";
  drafts.touch(b.owner);
  if (b.approve) {
    apply(actor, b.owner, d);
  } else if (published.has(b.owner)) {
    // 반려하면 사업자 화면의 상호와 위치도 공개된 값으로 돌린다.
    const live = published.get(b.owner);
    drafts.set(b.owner, { ...live, state: d.state, revision: randomUUID() });
  }
  send(
    b.owner,
    "approval",
    "decision:" + d.revision,
    d.state + " · " + d.name,
    { page: 2 },
  );
  record(actor, d.state, d.name);
  return d;
}

import { isOperating, isPaused } from "../../../../web/src/shared/placePolicy.js";
import { FESTIVAL_ID, isFestival, isWaiting, todayInKorea } from "../../../../web/src/shared/festival.js";
import {displayedItems,products} from "../order/catalog.js";
import { canonical, classify, groupOf, listingCategory, parentOf } from "../../../../web/src/shared/categories.js";
import { projectMedia, mediaRevision } from "./media.js";
import { projectSourceImages } from "./source-images.js";
import { illustrate } from "./reference.js";
import { regionalize } from "../tags/regions.js";
import { overlay, visible, edits } from "./quality.js";
import { configured, settings } from "../reservation/settings.js";
import { resolvePlace, publicTags, contentRevision,tagRevision } from "../tags/index.js";
import { snapshot } from "../../infrastructure/snapshot.js";
import { db } from "../../infrastructure/db.js";
import { places, placesVersion } from "../../infrastructure/places.js";
async function base(admin) {
  if (!db) return snapshot().items.filter((x) => x.active);
  return admin ? places() : places().filter((p) => !p.suspended);
}
let indexed,byId;
const found=new WeakMap();
// 공개 전 축제는 없는 곳으로 다룬다. 상세, 도우미, 예약, 찜이 모두 이 함수를 거친다. 관리자는 management()로 본다.
export async function getPlace(id) {
  const p=await findPlace(id);
  return p&&!isWaiting(p)?p:null;
}
async function findPlace(id) {
  if(!db && snapshot().preview){
    if(indexed!==snapshot()){
      indexed=snapshot();byId=new Map(indexed.items.map(x=>[x.id,x]));
    }
    const raw=byId.get(id);
    if(raw?.active){
      const p=project(raw,false);
      if(!visible(p))return null;
      const {originalTagIds,duplicateOf,rights,...result}=p;
      return result;
    }
    if(!id.startsWith("local-")&&!id.startsWith(FESTIVAL_ID))return null;
  }
  const items=await listed();
  if(!db)return items.find((x) => x.id === id) || null;
  if(!found.has(items))found.set(items,new Map(items.map(x=>[x.id,x])));
  return found.get(items).get(id) || null;
}
// 일정에 담은 뒤 휴업하거나 폐업한 곳. 비공개, 삭제, 중복된 곳은 알려 주지 않는다.
const closed=p=>!isWaiting(p)&&!p.suspended&&!p.duplicateOf&&!isOperating(p);
export async function closedPlaces(ids) {
  const wanted=new Set(ids);
  const rows=[...await base(false),...published.values()].filter(x=>wanted.has(x.id));
  return rows.map(raw=>project(raw,false)).filter(closed)
    .map(({id,name,region,group,category,address,lat,lng,operation})=>({id,name,region,group,category,address,lat,lng,operation,tags:[],regionKeys:[]}));
}
export async function metadata(items = null) {
  items ??= await catalogue();
  return {
    count: items.length,
    real: items.filter((i) => !i.demo).length,
    demo: items.filter((i) => i.demo).length,
    regions: [
      ...new Set(
        items.flatMap((x) => [
          x.region,
          ...x.regionKeys.filter((v) => v.length <= 2),
        ]),
      ),
    ].sort(),
    categories: [...new Set(items.map((x) => x.group))],
    tags: publicTags().tags.map((t) => t.name),
    tagRegistry: publicTags(),
    version: snapshot().version,
  };
}

import { published } from "../partners/listings.js";
import { festivalPlaces, festivalRevision, withPeriod } from "./festivals.js";
import { summary, ratings } from "../reviews/index.js";

export async function management({adminMedia = false} = {}) {
  return [...(await base(adminMedia)), ...published.values(), ...festivalPlaces()].map(raw=>project(raw,adminMedia));
}
// 저장된 분류 이름은 그대로 두고 화면에 쓰는 이름과 메뉴로 바꿔 내보낸다.
function placement(x){
  const subcategory=classify(x),group=groupOf(x),moved=parentOf(x.category)!==group;
  const category=moved?listingCategory(group,subcategory):canonical(x.category);
  return {category,group,subcategory,
    ...(x.category==="즐길거리"?{originalCategory:x.category}:{}),
    ...(x.menus?{menus:[...new Set(x.menus.map(m=>moved&&parentOf(m)===parentOf(x.category)?group:canonical(m)))]}:{})};
}
function project(raw,adminMedia){
    const x = regionalize(resolvePlace(overlay(projectSourceImages(raw,((db||snapshot().preview) && process.env.NODE_ENV!=="production") || adminMedia))));
    const local = x.id.startsWith("local-");
    const guidance=x.info?.["방문 안내"];
    const selectable=local&&["상시 방문","예약 가능","예약 필수"].includes(guidance);
    const bookable=local&&configured(x.id)&&!isPaused(x);
    return projectMedia(illustrate(demoShow(withPeriod({
      ...x,
      ...(local?{products:displayedItems(x)}:{}),
      partnerProvided: local,
      visit:local?(bookable||guidance==="예약 필수"?"예약":"상시"):x.visit,
      ...(selectable?{walkIn:guidance!=="예약 필수",reservationVisit:!!bookable||guidance!=="상시 방문"}:{}),
      rating: summary(x.id),
      ...placement(x),
    }))), adminMedia);
}
// 시연용 가상 공연에는 날짜가 없다. 관리자가 기간을 정하기 전에는 상시 운영으로 본다.
const demoShow=p=>p.demo&&isFestival(p)&&!p.event?
  {...p,event:{kind:"공연",periods:[{startsOn:"",endsOn:"",yearly:false,always:true,closedOn:"",noticeDays:0}]}}:p;
let cache;
// 사용자 목록. 아직 알리지 않은 축제와 일정 미정은 뺀다.
export async function catalogue() {
  const today=todayInKorea(),items=await listed();
  if(cache?.items===items&&cache.today===today)return cache.shown;
  const shown=items.filter(p=>!isWaiting(p,today));
  if(cache?.items===items)Object.assign(cache,{today,shown});
  return shown;
}
async function listed() {
  // MySQL에서는 고친 횟수를 견주므로 사업자가 올린 가게가 있어도 목록을 다시 쓴다.
  const key=db ? [placesVersion(),published.version,products.version,ratings.version,settings.version,tagRevision(),contentRevision(),mediaRevision(),festivalRevision(),...edits.map(x=>x.version)].join("/") :
    snapshot().preview && !published.size ? [snapshot().version,tagRevision(),contentRevision(),mediaRevision(),festivalRevision()].join("/") : null;
  if(key && cache?.key===key)return cache.items;
  const items=(await management())
    .filter(visible)
    .map(({ originalTagIds, duplicateOf, rights, ...p }) => p);
  if(key)cache={key,items};
  return items;
}

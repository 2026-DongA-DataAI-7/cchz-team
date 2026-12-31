import {existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {pathToFileURL} from "node:url";
import {FESTIVAL,FESTIVAL_ID,NOTICE_DAYS,festivalKinds,isFestival,isWaiting,todayInKorea,yearsLater} from "../../../../web/src/shared/festival.js";
import {db,mode} from "../../infrastructure/db.js";
import {kept} from "../../infrastructure/kept.js";
import {reloadPlace} from "../../infrastructure/places.js";
import {festivals as festivalTable} from "../../infrastructure/tables/festivals.js";
import {isPhotoRef} from "../../infrastructure/tables/photos.js";
import {eventRevision} from "../../infrastructure/events.js";
import {storeEvent} from "../../infrastructure/event-store.js";
import {fail,record} from "../identity/index.js";
import {photo} from "../reviews/index.js";
import {resolveAddress} from "../tags/regions.js";
import {coordinates,number,text} from "./fields.js";

// 관리자가 올리는 축제와 공연. 로컬에서는 서버 파일에, MySQL에서는 content와 content_event에 저장한다.
// 원래 있던 장소에 붙이는 기간은 MySQL에서 storeEvent가 따로 저장한다.
const LIMIT=300,MAX_PERIODS=20,MAX_NOTICE=365;
const file=process.env.FESTIVAL_STORE_PATH?pathToFileURL(process.env.FESTIVAL_STORE_PATH):
  new URL(`../../../../../data/local/festivals${process.env.LOCAL_CATALOG==="empty"?"-empty":""}.json`,import.meta.url);
const persist=mode==="demo"&&(!!process.env.FESTIVAL_STORE_PATH||!process.env.NODE_TEST_CONTEXT);
// 기간을 하나만 담던 이전 파일을 읽는다.
function upgrade({startsOn,endsOn,always,closed,...x}){
  if(x.periods)return x;
  return {...x,periods:[{startsOn,endsOn,yearly:false,always:!!always,closedOn:closed?todayInKorea(Date.parse(x.updatedAt)):"",noticeDays:always?0:NOTICE_DAYS}]};
}
const rows=kept("festival",{order:3,table:festivalTable});
let unreadable=false;
if(persist&&existsSync(file)){
  // 읽지 못한 파일을 빈 목록으로 덮어쓰지 않도록 저장을 막는다.
  try{for(const [id,x] of JSON.parse(readFileSync(file,"utf8")))rows.set(id,upgrade(x));}
  catch{unreadable=true;console.error("[festivals] 저장 파일을 읽지 못해 축제 저장을 멈춥니다.");}
}
export const festivalRevision=()=>rows.version;
const live=()=>[...rows.values()].filter(x=>!x.deletedAt);
const own=x=>x.id.startsWith(FESTIVAL_ID);
const period=({kind,periods})=>({kind,periods});
const cover=x=>isPhotoRef(x.cover)?x.cover:x.cover?`/api/festivals/photo/${x.id}?v=${x.revision}`:"";
const place=x=>({
  id:x.id,name:x.name,region:"",address:x.address,description:x.description,hours:x.hours,lat:x.lat,lng:x.lng,
  displayPrice:x.displayPrice,cover:cover(x),category:FESTIVAL,subcategory:FESTIVAL,tags:[],info:x.closedDays?{"휴무일":x.closedDays}:{},products:[],
  visit:"상시",demo:false,active:true,source:"나들이 운영팀",imageSource:x.cover?"나들이 운영팀":"",event:period(x),
});
export const festivalPlaces=()=>live().filter(own).map(place);
// 이미 등록된 장소에 관리자가 정한 기간을 붙인다.
export function withPeriod(p){
  const x=rows.get(p.id);
  return x&&!x.deletedAt&&!own(x)?{...p,event:period(x)}:p;
}
// 공개 전 축제의 사진은 관리자에게만 준다.
export function festivalPhoto(id,admin=false){
  const x=rows.get(id);
  return x?.cover&&!isPhotoRef(x.cover)&&!x.deletedAt&&(admin||!isWaiting({event:period(x)}))?Buffer.from(x.cover.split(",")[1],"base64"):null;
}
// 관리자 목록. 기간이 없는 기존 축제도 함께 보여 주어 기간을 정할 수 있게 한다.
export function listFestivals(items){
  return items.filter(p=>isFestival(p)&&!p.duplicateOf).map(p=>{
    const x=rows.get(p.id),saved=x&&!x.deletedAt,stored=db&&!own(p)&&p.event;
    return {id:p.id,name:p.name,address:p.address||"",description:p.description||"",hours:p.hours||"",closedDays:p.info?.["휴무일"]||"",
      lat:p.lat??null,lng:p.lng??null,displayPrice:p.displayPrice??null,cover:own(p)?p.cover:"",
      event:p.event||null,revision:stored?eventRevision(p.event):saved?x.revision:null,linked:!own(p)};
  });
}
function day(value,label){
  const v=text(value,10),at=/^\d{4}-\d{2}-\d{2}$/.test(v)?Date.parse(v+"T00:00:00Z"):NaN;
  if(!Number.isFinite(at)||new Date(at).toISOString().slice(0,10)!==v||v<"2000-01-01")fail(label+"을 확인해 주세요.");
  return v;
}
function write(row){
  if(persist){
    const tmp=new URL(file.href+".tmp");
    try{
      mkdirSync(new URL(".",file),{recursive:true});
      writeFileSync(tmp,JSON.stringify([...new Map(rows).set(row.id,row)]),{mode:0o600});
      renameSync(tmp,file);
    }catch{fail("축제 정보를 저장하지 못했어요.",503);}
  }
  rows.set(row.id,row);
}
function ready(old,b){
  if(unreadable)fail("축제 정보를 저장하지 못했어요.",503);
  if((old?.revision??null)!==(b.revision??null))fail("다른 관리자가 먼저 고쳤어요. 새로고침해 주세요.",409);
}
function periodOf(x){
  if(!x||[x.yearly,x.always].some(v=>typeof v!=="boolean"))fail("기간을 확인해 주세요.");
  const closedOn=x.closedOn?day(x.closedOn,"종료한 날"):"";
  if(closedOn>todayInKorea())fail("종료한 날을 확인해 주세요.");
  // 상시 운영이면 날짜를 받지 않는다. 보내도 저장하지 않는다.
  if(x.always)return {startsOn:"",endsOn:"",yearly:false,always:true,closedOn,noticeDays:0};
  const startsOn=day(x.startsOn,"시작일"),endsOn=day(x.endsOn,"종료일"),noticeDays=Number(x.noticeDays===""?NaN:x.noticeDays);
  if(endsOn<startsOn)fail("종료일은 시작일보다 빠를 수 없어요.");
  if(x.yearly&&endsOn>=yearsLater(startsOn,1))fail("매년 반복은 1년보다 짧아야 해요.");
  if(!Number.isInteger(noticeDays)||noticeDays<0||noticeDays>MAX_NOTICE)fail("준비 중 표시는 0~365일로 정해 주세요.");
  return {startsOn,endsOn,yearly:x.yearly,always:false,closedOn,noticeDays};
}
function periodsOf(list){
  if(!Array.isArray(list)||!list.length)fail("기간을 하나 이상 넣어 주세요.");
  if(list.length>MAX_PERIODS)fail("기간은 20개까지 넣을 수 있어요.");
  const periods=list.map(periodOf).sort((a,b)=>a.startsOn.localeCompare(b.startsOn));
  if(periods.filter(x=>x.always).length>1)fail("상시 운영은 하나만 넣을 수 있어요.");
  const dated=periods.filter(x=>!x.always),once=dated.filter(x=>!x.yearly);
  if(new Set(dated.map(x=>x.startsOn)).size<dated.length||once.some((x,i)=>i&&x.startsOn<=once[i-1].endsOn))fail("기간이 서로 겹쳐요.");
  return periods;
}
const summary=periods=>periods.map(x=>(x.always?"상시 운영":x.startsOn+" ~ "+x.endsOn+(x.yearly?" 매년":""))+(x.closedOn?" 종료 "+x.closedOn:"")).join(", ");
// current는 고치려는 장소다. 새로 올릴 때는 없다.
export function saveFestival(actor,b,current){
  if(b.id&&!current)fail("축제를 찾을 수 없어요.",404);
  if(current&&!isFestival(current))fail("축제와 공연만 기간을 정할 수 있어요.");
  const saved=current&&rows.get(current.id),old=saved&&!saved.deletedAt?saved:null;
  const linked=current&&!own(current);
  if(!db||!linked)ready(old,b);
  if(!old&&live().length>=LIMIT)fail("축제는 300개까지 등록할 수 있어요.");
  if(!festivalKinds.includes(b.kind))fail("종류를 골라 주세요.");
  const periods=periodsOf(b.periods);
  if(db&&linked)
    return storeEvent(current.id,{kind:b.kind,periods},b.revision,actor)
      .then(result=>{record(actor,"축제 수정 · "+summary(periods),current.name+" ("+current.id+")");return reloadPlace(current.id).then(()=>result);});
  const dates={kind:b.kind,periods,revision:randomUUID(),updatedAt:new Date().toISOString(),updatedBy:actor.id};
  let row;
  if(linked)row={id:current.id,...dates};
  else{
    const name=text(b.name,80),address=text(b.address,180),description=text(b.description,5000);
    if(!name)fail("이름을 입력해 주세요.");
    if(!resolveAddress(address).length)fail("주소를 시·도부터 입력해 주세요.");
    if(!description)fail("소개를 입력해 주세요.");
    const displayPrice=number(b.displayPrice);
    if(displayPrice!==null&&!Number.isInteger(displayPrice))fail("입장료를 확인해 주세요.");
    row={id:old?.id||FESTIVAL_ID+randomUUID(),...dates,name,address,description,hours:text(b.hours,120),closedDays:text(b.closedDays,120),
      ...coordinates(b),displayPrice,cover:old?.cover&&b.cover===cover(old)?old.cover:photo(b.cover)};
  }
  write(row);
  const label=(row.name||current.name)+" ("+row.id+")";
  record(actor,(old?"축제 수정":"축제 등록")+" · "+summary(periods),label);
  if(own(row)&&(old?.displayPrice??null)!==row.displayPrice)
    record(actor,"가격 변경",row.id,{target_type:"content_detail",before_price:old?.displayPrice??null,after_price:row.displayPrice});
  return {id:row.id};
}
// 목록에서 내리고 기록은 남긴다. 원래 있던 장소는 기간만 지운다.
export function deleteFestival(actor,b){
  if(db&&!rows.has(b.id))return storeEvent(b.id,null,b.revision,actor).then(result=>{record(actor,"축제 기간 삭제","("+b.id+")");return reloadPlace(b.id).then(()=>result);});
  const old=typeof b.id==="string"?rows.get(b.id):null;
  if(!old||old.deletedAt)fail("축제를 찾을 수 없어요.",404);
  ready(old,b);
  write({...old,deletedAt:new Date().toISOString(),deletedBy:actor.id,updatedBy:actor.id});
  record(actor,own(old)?"축제 삭제":"축제 기간 삭제",(old.name||"")+" ("+old.id+")");
  return {ok:true};
}

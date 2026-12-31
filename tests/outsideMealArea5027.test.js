// v5.0.27: 고른 지역 밖에서 데려온 식당에는 그곳이 있는 지역을 적는다.
import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {areaOf,awayArea,AROUND} from "../apps/web/src/shared/regions.js";
import {awayOf} from "../apps/api/src/modules/plans/edit.js";
import "./planner-env.js";
import {regionName} from "../apps/web/src/features/region/pick.js";
import {setLocale} from "../apps/web/src/shared/locale.js";
import {plan} from "../apps/api/src/modules/plans/index.js";
import {readDraft,understand,act} from "../apps/api/src/modules/plans/edit.js";

const at=(city,ids)=>({region:city,regionIds:ids,regionKeys:[ids[1].split("/")[1],city,ids[1].split("/").slice(1).join(" ")]});
const GJ=at("경주",["R/경북","R/경북/경주시"]),PH=at("포항",["R/경북","R/경북/포항시"]);
const make=(id,group,km,east,where,extra={})=>({id,name:id,group,tags:[],cover:"a.jpg",lat:36+km/111.195,lng:127+east/90,hours:"00:00~24:00",info:{휴무일:"연중무휴"},...where,...extra});
const food=(id,km,east,where)=>make(id,"음식",km,east,where,{subcategory:"한식"});
const visits=Array.from({length:12},(_,i)=>make("s"+i,"관광지",(i%4)*.4,Math.floor(i/4)*.4,GJ));
const areas=p=>Object.fromEntries(p.stops.filter(x=>x.area).map(x=>[x.id,x.area]));

test("장소가 있는 곳의 이름은 시군구가 먼저고, 없으면 시도다",()=>{
  assert.equal(areaOf({region:"충북",regionIds:["R/충북","R/충북/청주시"]}),"충북 청주시");
  assert.equal(areaOf({region:"세종",regionIds:["R/세종"]}),"세종");
  assert.equal(areaOf({region:"제주"}),"제주");
  assert.equal(areaOf({}),null);
  assert.equal(areaOf(null),null);
});
test("초안: 지역 밖에서 데려온 식당에만 지역을 단다",()=>{
  const p=plan("경주 당일치기 일정",[...visits,food("near1",1,4,PH),food("near2",2,4,PH)]);
  assert.deepEqual(areas(p),{near1:"경북 포항시",near2:"경북 포항시"});
  // 지역 안의 식당만 쓴 초안에는 달지 않는다.
  const inside=plan("경주 당일치기 일정",[...visits,food("in1",1,.4,GJ),food("in2",1.2,.4,GJ)]);
  assert.deepEqual(areas(inside),{});
  assert.ok(inside.stops.every(x=>!("area" in x)));
});
test("초안을 말로 고친 뒤에도 지역이 남고, 화면이 보낸 값은 믿지 않는다",()=>{
  const items=[...visits,food("near1",1,4,PH),food("near2",2,4,PH)];
  const p=plan("경주 당일치기 일정",items);
  // 화면이 엉뚱한 지역을 붙여 보내도 장소 자료로 다시 구한다.
  const sent={region:p.region,length:p.length,nights:p.nights,stops:p.stops.map(x=>({no:x.order,day:x.day,id:x.id,kind:x.kind,area:"서울 중구"}))};
  const draft=readDraft(sent,items,[]),first=p.stops.find(x=>x.kind==="visit").order;
  const edited=act(understand(first+"번 빼줘",draft),draft,items,{fresh:()=>p});
  assert.equal(edited.stops.length,p.stops.length-1);
  assert.deepEqual(areas(edited),{near1:"경북 포항시",near2:"경북 포항시"});
});
test("지역을 고르지 않은 일정(전체, 내 주변)에는 지역을 적지 않는다",()=>{
  const pohang={region:"경북",regionIds:["R/경북","R/경북/포항시"],regionKeys:["경북","포항시","경북 포항시"]};
  assert.equal(awayArea("경북 경주시",pohang),"경북 포항시");
  assert.equal(awayArea("경북",pohang),null);
  assert.equal(awayArea("경북 포항시",pohang),null);
  assert.equal(awayArea("전체",pohang),null);
  assert.equal(awayArea(AROUND,pohang),null);
  // 서버가 초안을 다시 만들 때도 같은 함수를 쓴다.
  assert.deepEqual(awayOf(AROUND,pohang),{});
  assert.deepEqual(awayOf("전체",pohang),{});
  assert.deepEqual(awayOf("경북 경주시",pohang),{area:"경북 포항시"});
});
test("지역 이름은 지역 고르기와 같은 함수로 옮긴다. 영어 화면에서 시군 이름이 한국어로 남지 않는다",()=>{
  globalThis.document.documentElement??={};
  setLocale("en","KRW");
  try{
    assert.equal(regionName("경북 포항시"),"Gyeongbuk Pohang");
    assert.equal(regionName("충북 청주시"),"Chungbuk Cheongju");
    assert.equal(regionName("세종"),"Sejong");
  }finally{setLocale("ko","KRW");}
  assert.equal(regionName("경북 포항시"),"경북 포항시");
  const rani=readFileSync("apps/web/src/features/assistant.js","utf8"),planner=readFileSync("apps/web/src/features/planner.js","utf8"),pick=readFileSync("apps/web/src/features/areaPick.js","utf8");
  for(const [name,text] of [["assistant",rani],["planner",planner],["areaPick",pick]]){
    assert.match(text,/regionName\(/,name);
    assert.ok(!/split\(" "\)\.map\(\(?x?\)?(?: => )?t/.test(text)&&!text.includes('.split(" ").map(t)'),name+": 낱말마다 따로 옮기지 않는다");
  }
});
test("화면: 초안과 일정이 지역 밖 장소에 있는 곳을 적는다",()=>{
  const rani=readFileSync("apps/web/src/features/assistant.js","utf8"),planner=readFileSync("apps/web/src/features/planner.js","utf8");
  assert.match(rani,/x\.area && regionName\(String\(x\.area\)\)/);
  assert.match(planner,/const away=x=>\{const area=awayArea\(s\.region,x\);return area&&regionName\(area\);\};/);
  assert.match(planner,/\[away\(x\),x\.hours,/);
});

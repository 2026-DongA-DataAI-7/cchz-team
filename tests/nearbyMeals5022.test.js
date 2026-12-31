// v5.0.22: 고른 지역에 맞는 식당이 없으면 지역 밖의 가까운 식당을 쓰고, 없으면 "가까이에 등록된 식당이 없어요."라고 알린다.
import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {plan} from "../apps/api/src/modules/plans/index.js";
import {readDraft,understand,act} from "../apps/api/src/modules/plans/edit.js";
import {course} from "../apps/web/src/features/course.js";
import {courseConfig} from "../apps/web/src/features/courseConfig.js";

const at=(city,ids)=>({region:city,regionIds:ids,regionKeys:[ids[1].split("/")[1],city,ids[1].split("/").slice(1).join(" ")]});
const GJ=at("경주",["R/경북","R/경북/경주시"]),PH=at("포항",["R/경북","R/경북/포항시"]);
const make=(id,group,km,east,where,extra={})=>({id,name:id,group,tags:[],cover:"a.jpg",lat:36+km/111.195,lng:127+east/90,hours:"00:00~24:00",info:{휴무일:"연중무휴"},...where,...extra});
const food=(id,km,east,where)=>make(id,"음식",km,east,where,{subcategory:"한식"});
const visits=Array.from({length:12},(_,i)=>make("s"+i,"관광지",(i%4)*.4,Math.floor(i/4)*.4,GJ));
const NONE="가까이에 등록된 식당이 없어요.";
const meals=p=>p.stops.filter(x=>x.kind==="lunch"||x.kind==="dinner").map(x=>x.id);
const reasons=p=>p.notices.flat().filter(x=>x.role==="lunch"||x.role==="dinner").map(x=>x.reason);

test("지역에 식당이 없으면 지역 밖의 가까운 식당을 쓴다",()=>{
  const items=[...visits,food("near1",1,4,PH),food("near2",2,4,PH)];
  const p=plan("경주 당일치기 일정",items);
  assert.deepEqual(meals(p).sort(),["near1","near2"]);
  assert.deepEqual(reasons(p),[]);
  // 초안의 줄에 이름과 식사 표시가 그대로 있다.
  assert.ok(p.stops.every(x=>x.name&&x.kind));
  // 구경하는 곳은 지역 밖에서 고르지 않는다.
  const out=plan("경주 당일치기 일정",[...items,make("far-visit","관광지",1,4,PH)]);
  assert.ok(!out.stops.some(x=>x.id==="far-visit"));
});
test("지역 안에 맞는 식당이 있으면 더 가까운 지역 밖 식당이 있어도 안의 것을 쓴다",()=>{
  const items=[...visits,food("in1",3,1,GJ),food("in2",3,1.2,GJ),food("out1",.2,.2,PH),food("out2",.4,.4,PH)];
  assert.deepEqual(meals(plan("경주 당일치기 일정",items)).sort(),["in1","in2"]);
});
test("지역 밖 식당도 돌아가는 한도를 넘으면 쓰지 않고, 까닭을 사실대로 적는다",()=>{
  const p=plan("경주 당일치기 일정",[...visits,food("far1",60,0,PH),food("far2",61,0,PH)]);
  assert.deepEqual(meals(p),[]);
  assert.deepEqual(reasons(p),[NONE,NONE]);
  // 한도 값은 그대로다.
  assert.equal(courseConfig.maxRoleDetour,20);
});
test("v5.0.24: 가까이에 식당이 있는데 시간이나 휴무로 못 넣었으면 시간이 맞지 않는다고 적는다",()=>{
  const TIME="시간이 맞는 식당이 없어요.";
  // 월요일(2027-04-05)에 쉬는 식당이 바로 옆에 있다.
  const shut=plan("경주 당일치기 일정",[...visits,{...food("mon",1,.4,GJ),info:{휴무일:"월요일"}}],{start:"2027-04-05"});
  assert.deepEqual(meals(shut),[]);
  assert.deepEqual(reasons(shut),[TIME,TIME]);
  // 저녁에만 여는 식당 둘: 하나는 저녁에 넣고, 남은 하나가 점심에는 시간이 안 맞는다.
  const late=plan("경주 당일치기 일정",[...visits,{...food("eve1",1,.4,GJ),hours:"17:00~21:00"},{...food("eve2",1.2,.4,GJ),hours:"17:00~21:00"}]);
  assert.equal(meals(late).length,1);
  assert.deepEqual(reasons(late),[TIME]);
  // 하나뿐인 식당을 저녁에 썼으면 점심에는 남은 식당이 없다. 이미 넣은 식당은 세지 않는다.
  const one=plan("경주 당일치기 일정",[...visits,{...food("eve",1,.4,GJ),hours:"17:00~21:00"}]);
  assert.deepEqual([meals(one),reasons(one)],[["eve"],[NONE]]);
  // 지역 밖의 가까운 식당이 쉬는 날도 같다. 한도 밖의 식당만 있으면 등록된 식당이 없다고 적는다.
  const out=plan("경주 당일치기 일정",[...visits,{...food("mon",1,4,PH),info:{휴무일:"월요일"}}],{start:"2027-04-05"});
  assert.deepEqual(reasons(out),[TIME,TIME]);
  assert.deepEqual(reasons(plan("경주 당일치기 일정",[...visits,food("far1",60,0,PH)])),[NONE,NONE]);
  for(const lang of ["ko","en","ja"]){
    const json=JSON.parse(readFileSync(`apps/web/src/locales/${lang}.json`,"utf8")),js=readFileSync(`apps/web/src/locales/${lang}.js`,"utf8");
    assert.ok(json[TIME]&&js.includes(JSON.stringify(TIME)+": "+JSON.stringify(json[TIME])),lang);
  }
});
test("지역 밖에서는 식당만 고른다. 카페와 숙소는 고르지 않는다",()=>{
  const cafe=make("cafe","음식",1,.4,PH,{subcategory:"디저트/카페"}),stay=make("stay","숙소",1,.4,PH,{info:{휴무일:"연중무휴",체크인:"15:00~23:00"}});
  const p=plan("경주 1박 2일 일정",[...visits,cafe,stay,food("near1",1,.4,PH)]);
  assert.ok(!p.stops.some(x=>x.id==="stay"),"숙소는 지역 안에서만 찾는다");
  assert.ok(!p.stops.some(x=>x.id==="cafe"&&(x.kind==="lunch"||x.kind==="dinner")));
  assert.ok(meals(p).includes("near1"));
});
test("추천 코스가 아니면(tidy 아님) 지역 밖 식당을 쓰지 않는다",()=>{
  const around=[food("near1",1,.4,PH)];
  const tidy=course({items:visits,around,days:1,tidy:true}),plain=course({items:visits,around,days:1});
  assert.ok(tidy.days[0].includes("near1"));
  assert.ok(!plain.days[0].includes("near1"));
});
test("지역 밖 식당이 든 초안도 말로 고칠 수 있다",()=>{
  const items=[...visits,food("near1",1,.4,PH),food("near2",2,.4,PH)];
  const p=plan("경주 당일치기 일정",items),sent={region:p.region,length:p.length,nights:p.nights,stops:p.stops.map(x=>({no:x.order,day:x.day,id:x.id,kind:x.kind}))};
  const draft=readDraft(sent,items,[]);
  assert.ok(draft,"초안을 읽는다");
  const edited=act(understand("1번 빼줘",draft),draft,items,{fresh:()=>p});
  assert.equal(edited.stops.length,p.stops.length-1);
  assert.deepEqual(meals(edited).sort(),meals(p).sort(),"식당은 그대로다");
});
test("화면: 일정 화면의 추천 코스도 같은 식당을 넘기고, 문구는 세 언어에 있다",()=>{
  const planner=readFileSync("apps/web/src/features/planner.js","utf8"),day=readFileSync("apps/web/src/features/courseDay.js","utf8");
  assert.match(planner,/const around=items\.filter\(x=>x\.group===courseConfig\.groups\.meal&&canRecommend\(x,hidden\)&&!within\(x\)\);/);
  assert.match(planner,/courseWithRoutes\(\{items:\[\.\.\.this\.places\(\)\.values\(\)\],pool,around,/);
  assert.ok(!day.includes("추천할 식당을 찾지 못했어요."));
  for(const lang of ["ko","en","ja"]){
    const json=JSON.parse(readFileSync(`apps/web/src/locales/${lang}.json`,"utf8")),js=readFileSync(`apps/web/src/locales/${lang}.js`,"utf8");
    assert.ok(json[NONE]&&js.includes(JSON.stringify(NONE)+": "+JSON.stringify(json[NONE])),lang);
    // 전에 저장한 일정에 남은 옛 문구도 번역한다.
    assert.ok(json["추천할 식당을 찾지 못했어요."],lang+" 옛 문구");
  }
});

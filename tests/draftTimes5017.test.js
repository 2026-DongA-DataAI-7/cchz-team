// v5.0.17: 도우미 초안의 줄마다 도착 시각과 작은 사진을 보여 주고, 초안에서 고른 출발 시간을 일정에 넘긴다.
import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {plan} from "../apps/api/src/modules/plans/index.js";
import {readDraft,act} from "../apps/api/src/modules/plans/edit.js";
import {draftTimes,DEPARTURES,DEPARTURE,validDeparture} from "../apps/web/src/features/draftTimes.js";
import {timeline} from "../apps/web/src/features/timeline.js";
import {minutes} from "../apps/web/src/features/openInfo.js";

const GJ={region:"경주",regionIds:["R/경북","R/경북/경주시"],regionKeys:["경북","경주","경북 경주시"]};
const make=(id,group,km,east=0,extra={})=>({id,name:id,group,tags:[],cover:"a.jpg",lat:36+km/111.195,lng:127+east/90,hours:"00:00~24:00",info:{휴무일:"연중무휴"},...GJ,...extra});
const items=[
  ...Array.from({length:40},(_,i)=>make("s"+i,"관광지",(i%8)*.4,Math.floor(i/8)*.4)),
  ...Array.from({length:8},(_,i)=>make("f"+i,"음식",i*.4+.1,.2,{subcategory:"한식"})),
  make("h0","숙소",1,.4,{info:{휴무일:"연중무휴",체크인:"15:00~23:00"}}),
];
const first=plan("경주 1박 2일 일정",items),by=new Map(items.map(p=>[p.id,p]));
const sent=p=>({region:p.region,length:p.length,nights:p.nights,stops:p.stops.map(x=>({no:x.order,day:x.day,id:x.id,kind:x.kind}))});

test("시각: 초안의 모든 줄에 시각이 있고 하루 안에서 뒤로만 간다",()=>{
  const times=draftTimes(first,items);
  assert.equal(times.size,first.stops.length);
  for(const day of [1,2]){
    const list=first.stops.filter(x=>x.day===day).map(x=>minutes(times.get(x.order)));
    assert.ok(list.every((x,i)=>Number.isFinite(x)&&(!i||x>=list[i-1])),"day "+day+" "+list);
  }
});
test("시각: 일정 화면과 같은 계산이다",()=>{
  // 1일차는 일정 화면이 쓰는 timeline에 같은 값을 넣은 결과와 같다.
  const ids=first.days[0],rows=timeline(ids.map(id=>({...by.get(id),id})),{departure:"09:00",mode:"car",stopSettings:first.settings[0],overnight:true,halfDay:false});
  const times=draftTimes(first,items,"09:00");
  assert.deepEqual(ids.map((_,i)=>times.get(i+1)),rows.map(x=>x.time));
  // 2일차는 전날 묵은 곳에서 나선다.
  const stay=by.get(first.stops.find(x=>x.kind==="stay").id),ids2=first.days[1];
  const rows2=timeline([{...stay,id:"origin"},...ids2.map(id=>({...by.get(id),id}))],{departure:"09:00",mode:"car",stopSettings:first.settings[1],overnight:false,halfDay:false});
  assert.deepEqual(ids2.map((_,i)=>times.get(ids.length+i+1)),rows2.map(x=>x.time));
});
test("시각: 출발 시간을 바꾸면 한꺼번에 다시 계산하고, 점심과 저녁은 식사 시간대를 지킨다",()=>{
  const early=draftTimes(first,items,"07:00"),late=draftTimes(first,items,"10:30");
  const firstVisit=first.stops.find(x=>x.day===1&&x.kind==="visit").order;
  assert.equal(early.get(firstVisit),"07:00");
  assert.equal(late.get(firstVisit),"10:30");
  for(const times of [early,late])for(const x of first.stops){
    if(x.kind==="lunch")assert.ok(minutes(times.get(x.order))>=minutes("11:00"),"점심 "+times.get(x.order));
    if(x.kind==="dinner")assert.ok(minutes(times.get(x.order))>=minutes("17:00"),"저녁 "+times.get(x.order));
  }
  // 이상한 출발 시간은 기본값으로 계산한다.
  assert.deepEqual([...draftTimes(first,items,"25:99")],[...draftTimes(first,items,DEPARTURE)]);
  assert.ok(DEPARTURES.includes(DEPARTURE)&&DEPARTURES.every(validDeparture));
  assert.deepEqual([DEPARTURES[0],DEPARTURES.at(-1)],["06:00","12:00"]);
});
test("시각: 말로 고친 초안도 남은 곳으로 다시 계산한다",()=>{
  const cut=act({action:"plan_remove",numbers:[2,3]},readDraft(sent(first),items),items),times=draftTimes(cut,items);
  assert.equal(times.size,cut.stops.length);
  assert.equal(times.size,first.stops.length-2);
  // 모르는 장소가 있는 날은 비운다. 나머지 날은 그대로 계산한다.
  const some=draftTimes(first,items.filter(p=>p.id!==first.days[0][0]));
  assert.equal(some.get(1),undefined);
  assert.ok(some.get(first.days[0].length+1));
  assert.equal(draftTimes(null,items).size,0);
});
test("화면: 출발 시간을 고르고, 줄마다 시각과 사진을 보여 주고, 일정에 출발 시간을 넘긴다",()=>{
  const src=readFileSync("apps/web/src/features/assistant.js","utf8"),planner=readFileSync("apps/web/src/features/planner.js","utf8"),css=readFileSync("apps/web/src/shared/rani.css","utf8");
  assert.match(src,/h\("select", \{ value: m\.departure \|\| DEPARTURE, onChange: \(e\) => this\.setDeparture\(i, e\.target\.value\) \}/);
  assert.match(src,/this\.stop\(x, m\.plan === shownDraft\(s\.messages\) && !s\.busy, this\.timesOf\(m\)\.get\(x\.order\)\)/);
  assert.match(src,/this\.props\.useDraft\(\{ \.\.\.m\.plan, departure: m\.departure \|\| DEPARTURE \}, m\.booking\)/);
  // 사진이 없거나 안 열리면 분류 아이콘이다. 참고용 분위기 그림은 쓰지 않는다.
  assert.match(src,/h\(SafeImage, \{ src: p\?\.cover \|\| p\?\.photos\?\.find\(Boolean\) \|\| "", alt: "",\s*fallback: icon\(/);
  assert.match(planner,/\.\.\.\(validDeparture\(plan\.departure\) && \{ departure: plan\.departure \}\)/);
  assert.ok(!css.includes("!important"));
  for(const lang of ["ko","en","ja"])assert.ok(JSON.parse(readFileSync(`apps/web/src/locales/${lang}.json`,"utf8"))["시각은 어림한 값이에요."],lang);
});

// v5.0.20: 재심사에서 남은 것. 늦은 출발의 식사 안내, 손가락 기기의 출발 시간 칸, "어제 말한", 되물은 뒤의 "경주 말고 부산"과 "일주일".
import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {plan,lengthOf,isTrip} from "../apps/api/src/modules/plans/index.js";
import {parseBooking} from "../apps/api/src/modules/assistant/index.js";
import {draftClock,draftTimes,DEPARTURES} from "../apps/web/src/features/draftTimes.js";
import {minutes} from "../apps/web/src/features/openInfo.js";
import {courseConfig} from "../apps/web/src/features/courseConfig.js";

const at=(city,ids)=>({region:city,regionIds:ids,regionKeys:[ids[1].split("/")[1],city,ids[1].split("/").slice(1).join(" ")]});
const GJ=at("경주",["R/경북","R/경북/경주시"]),BS=at("부산",["R/부산","R/부산/해운대구"]);
const make=(id,group,km,east,where,extra={})=>({id,name:id,group,tags:[],cover:"a.jpg",lat:36+km/111.195,lng:127+east/90,hours:"00:00~24:00",info:{휴무일:"연중무휴"},...where,...extra});
const town=(k,where)=>[
  ...Array.from({length:40},(_,i)=>make(k+"s"+i,"관광지",(i%8)*.4,Math.floor(i/8)*.4,where)),
  ...Array.from({length:8},(_,i)=>make(k+"f"+i,"음식",i*.4+.1,.2,where,{subcategory:"한식"})),
  make(k+"h0","숙소",1,.4,where,{info:{휴무일:"연중무휴",체크인:"15:00~23:00"}}),
];
const items=[...town("g",GJ),...town("b",BS)];

test("식사 안내: 기본 출발 시간에는 없고, 늦게 나서 점심이 밀리면 알린다",()=>{
  const draft=plan("경주 1박 2일 일정",items);
  assert.equal(draftClock(draft,items,"09:00").offMeal,false);
  const late=draftClock(draft,items,"12:00"),lunch=draft.stops.find(x=>x.kind==="lunch");
  assert.ok(lunch,"초안에 점심이 있다");
  assert.ok(minutes(late.times.get(lunch.order))>minutes(courseConfig.meals.lunch.to),"12:00에 나서면 점심이 시간대 뒤다");
  assert.equal(late.offMeal,true);
  // 안내는 일정 화면의 경고와 같은 판정이다. 시각은 전과 같다.
  for(const d of DEPARTURES){
    const clock=draftClock(draft,items,d),off=draft.stops.some(x=>{
      const meal=courseConfig.meals[x.kind],t=minutes(clock.times.get(x.order));
      return !!meal&&x.kind!=="breakfast"&&(t<minutes(meal.from)||t>minutes(meal.to));
    });
    assert.equal(clock.offMeal,off,d);
    assert.deepEqual([...draftTimes(draft,items,d)],[...clock.times],d);
  }
  assert.deepEqual(draftClock(null,items),{times:new Map(),offMeal:false});
});
test("화면: 식사 안내는 벗어났을 때만 한 줄이고, 손가락 기기의 출발 시간 칸은 16px이다",()=>{
  const src=readFileSync("apps/web/src/features/assistant.js","utf8"),css=readFileSync("apps/web/src/shared/rani.css","utf8");
  assert.match(src,/this\.clockOf\(m\)\.offMeal && h\("small", \{ className: "ai-day" \}, t\("식사 시간대를 벗어난 곳이 있어요\."\)\)/);
  assert.match(css,/@media \(hover: none\) and \(pointer: coarse\) \{ \.ai-depart select \{ font-size: 16px; \} \}/);
  assert.ok(!css.includes("!important"));
  for(const lang of ["ko","en","ja"]){
    const json=JSON.parse(readFileSync(`apps/web/src/locales/${lang}.json`,"utf8"))["식사 시간대를 벗어난 곳이 있어요."];
    assert.ok(json,lang);
    assert.ok(readFileSync(`apps/web/src/locales/${lang}.js`,"utf8").includes(JSON.stringify(json)),lang+" js");
  }
});
test("날짜: 앞의 대화를 가리키는 어제는 날짜로 읽지 않는다",async t=>{
  t.mock.timers.enable({apis:["Date"],now:new Date("2026-12-30T03:00:00Z")});
  for(const q of ["어제 말한 경주 1박2일 일정 다시 짜줘","어제 짜 준 일정 다시 보여줘","어제 봤던 경주 일정","그저께 추천받은 일정 다시","어제 얘기했던 부산 당일치기"])
    assert.equal(parseBooking(q,{date:"2027-05-01"}).date,"2027-05-01",q);
  // 날짜로 말한 어제는 전과 같이 정하지 않는다.
  for(const q of ["어제","어제 2명 예약","어제 출발한 일정","어제 경주 1박2일 일정"])assert.equal(parseBooking(q,{date:"2027-05-01"}).date,null,q);
  const {answer}=await import("../apps/api/src/modules/assistant/index.js");
  const ask=async q=>{const out=[];await answer(q,new AbortController().signal,x=>out.push(x),"ko",{});return out.filter(x=>x.text).map(x=>x.text).join("");};
  assert.doesNotMatch(await ask("어제 말한 경주 1박2일 일정 다시 짜줘"),/지난 날짜/);
  assert.match(await ask("어제 경주 1박2일 일정"),/지난 날짜라 날짜는 정하지 않았어요\./);
});
test("되묻기 뒤: '경주 말고 부산'과 '일주일'은 답이다",()=>{
  const first=plan("여행 일정 짜줘",items);
  assert.ok(first.ask.region&&first.ask.length);
  const busan=plan("경주 말고 부산",items,{prior:first.q});
  assert.deepEqual([busan.ask.region,busan.ask.length,busan.q],[false,true,"여행 일정 부산"]);
  const week=plan("일주일",items,{prior:busan.q});
  assert.deepEqual([week.region,week.nights,week.duration],["부산",6,"6박 7일"]);
  // 앞에서 정한 곳을 가지 않겠다고 하면 그곳을 지우고 지역을 다시 묻는다.
  const not=plan("경주 말고",items,{prior:"여행 일정 경북 경주시"});
  assert.deepEqual([not.ask.region,not.q],[true,"여행 일정"]);
  assert.equal(plan("경주 말고 부산",items,{prior:"여행 일정 경북 경주시 1박 2일"}).region,"부산");
  assert.equal(plan("부산 말고",items,{prior:"여행 일정 경북 경주시 1박 2일"}).region,"경북 경주시","다른 곳을 뺀 말은 앞의 지역을 지우지 않는다");
  // 지역이 아닌 것을 뺀 말, 다른 낱말이 섞인 말은 답이 아니다.
  for(const q of ["3번 말고","그거 말고","경주 말고 맛집 알려줘"])assert.equal(plan(q,items,{prior:first.q}),null,q);
});
test("기간: 나흘, 닷새, 일주일을 읽고 '일주일 전'은 읽지 않는다",()=>{
  assert.deepEqual([lengthOf("나흘").nights,lengthOf("닷새").nights,lengthOf("일주일").nights,lengthOf("1주일 정도").nights],[3,4,6,6]);
  for(const q of ["일주일 전에 본 곳","일주일 뒤","일주일째"])assert.equal(lengthOf(q),null,q);
  assert.equal(isTrip("일주일 전에 본 축제 일정 알려줘"),false);
  assert.equal(isTrip("경주 일주일 여행 코스"),true);
});

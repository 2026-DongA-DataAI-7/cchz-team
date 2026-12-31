// v5.0.11: 해를 말하지 않은 날짜와 붙여 쓴 지역 이름 읽기.
import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {regionOf,readRegion,plan} from "../apps/api/src/modules/plans/index.js";
import {areaOptions} from "../apps/web/src/shared/regions.js";
import {parseBooking} from "../apps/api/src/modules/assistant/index.js";

const at=(city,ids)=>({region:city,regionIds:ids,regionKeys:[ids[1].split("/")[1],city,ids[1].split("/").slice(1).join(" ")]});
const spot=(id,city,ids)=>({id,name:id,group:"관광지",tags:[],lat:36,lng:127,cover:"a.jpg",hours:"00:00~24:00",info:{휴무일:"연중무휴"},...at(city,ids)});
const items=[
  ...["g0","g1","g2"].map(id=>spot(id,"경주",["R/경북","R/경북/경주시"])),spot("j0","전주",["R/전북","R/전북/전주시"]),spot("a0","안동",["R/경북","R/경북/안동시"]),
  spot("s0","서울",["R/서울","R/서울/종로구"]),spot("k0","강릉",["R/강원","R/강원/강릉시"]),spot("b0","부산",["R/부산","R/부산/해운대구"]),
  spot("y0","예산",["R/충남","R/충남/예산군"]),spot("r0","고령",["R/경북","R/경북/고령군"]),spot("e0","영광",["R/전남","R/전남/영광군"]),
],areas=areaOptions(items);

test("날짜: 해를 말하지 않은 날짜가 지났으면 다음 해로 읽는다",t=>{
  t.mock.timers.enable({apis:["Date"],now:new Date("2026-12-30T03:00:00Z")});
  assert.equal(parseBooking("1월 5일 경주 1박2일").date,"2027-01-05");
  assert.equal(parseBooking("12월 31일 경주 당일치기").date,"2026-12-31");
  assert.equal(parseBooking("12월 30일").date,"2026-12-30","오늘은 올해다");
  // 지난 지 한 달 안의 날짜와 "어제"는 정하지 않는다. 앞에서 말한 날짜도 이어 쓰지 않는다.
  assert.equal(parseBooking("12월 29일").date,null);
  assert.equal(parseBooking("12월 1일").date,null);
  assert.equal(parseBooking("11월 20일").date,"2027-11-20");
  assert.equal(parseBooking("12월 29일 2명",{date:"2027-05-01"}).date,null);
  assert.equal(parseBooking("어제",{date:"2027-05-01"}).date,null);
  assert.equal(parseBooking("어제 2명 예약",{date:"2027-05-01"}).date,null);
  assert.equal(parseBooking("2명",{date:"2027-05-01"}).date,"2027-05-01","날짜를 말하지 않으면 이어 쓴다");
  // 해를 말한 지난 날짜와 없는 날짜는 그대로 버린다.
  assert.equal(parseBooking("2026년 1월 5일").date,null);
  assert.equal(parseBooking("2월 30일").date,null);
  assert.equal(parseBooking("2027-01-05 경주").date,"2027-01-05");
});
test("날짜: 해가 바뀌기 직전에 말한 어제 날짜는 다음 해로 넘기지 않는다",t=>{
  // 한국 시간 2026-12-31 23:59:59
  t.mock.timers.enable({apis:["Date"],now:new Date("2026-12-31T14:59:59Z")});
  assert.equal(parseBooking("12월 30일").date,null);
  assert.equal(parseBooking("12월 31일").date,"2026-12-31");
  assert.equal(parseBooking("1월 5일").date,"2027-01-05");
});
test("날짜: 연초에는 올해로 읽는다",t=>{
  t.mock.timers.enable({apis:["Date"],now:new Date("2027-01-02T03:00:00Z")});
  assert.equal(parseBooking("1월 5일").date,"2027-01-05");
  assert.equal(parseBooking("12월 25일").date,"2027-12-25");
});
test("지역: 기간, 일정, 코스, 마을을 붙여 써도 읽는다",()=>{
  for(const [q,want] of [["경주당일치기","경북 경주시"],["전주당일치기 코스","전북 전주시"],["전주한옥마을 1박2일 여행","전북 전주시"],["안동하회마을 당일치기","경북 안동시"],
    ["경주일정 짜줘","경북 경주시"],["부산코스 1박2일","부산"],["경주반나절 코스","경북 경주시"]])assert.equal(regionOf(q,areas),want,q);
  assert.equal(plan("경주당일치기",items).region,"경북 경주시");
});
test("지역: 떠나는 곳은 목적지로 읽지 않는다",()=>{
  for(const q of ["서울에서 출발해서 강릉 1박2일","서울 출발 강릉 1박2일 일정","서울에서 출발하는 강릉 여행 일정"])assert.equal(regionOf(q,areas),"강원 강릉시",q);
  // 떠나는 곳이 아니면 전처럼 둘 가운데서 묻는다.
  assert.deepEqual(readRegion("경주에서 부산 1박2일 일정",areas),{region:null,options:["경북 경주시","부산"]});
  assert.equal(regionOf("내일 출발 경주 당일치기",areas),"경북 경주시");
  // 이름이 "로"로 끝나는 곳도 떠나는 곳이다.
  assert.equal(regionOf("종로 출발 경주 1박2일",areas),"경북 경주시");
  assert.equal(regionOf("종로에서 출발 경주 1박2일",areas),"경북 경주시");
  // "으로 출발"은 가는 곳이다.
  for(const q of ["강릉으로 출발 1박2일","강릉으로 출발하는 1박2일 여행"])assert.equal(regionOf(q,areas),"강원 강릉시",q);
  assert.equal(regionOf("부산으로 출발하는 1박2일 여행",areas),"부산");
});
test("지역: 전에 막은 말은 그대로 읽지 않는다",()=>{
  for(const q of ["영광스러운 1박 2일 일정","고령 부모님과 갈 1박 2일 여행","예산 10만원으로 1박2일 일정","예산 10만원으로 1박2일 일정 짜줘","경주마 보러 가는 일정"])assert.equal(regionOf(q,areas),null,q);
  assert.equal(regionOf("예산 10만원으로 부산 1박2일 일정 짜줘",areas),"부산");
  assert.equal(regionOf("고령 1박 2일 일정",areas),"경북 고령군");
  // 보통 말과 같은 이름 뒤에 장소 이름이 끼어도 읽는다. 숫자, 금액, 사람이 끼면 읽지 않는다.
  assert.equal(regionOf("고령 대가야박물관 1박2일",areas),"경북 고령군");
  // 띄어 쓴 기간도 읽는다.
  for(const q of ["고령 1 박 2일 일정","고령 1박 2일","고령 2 박 3 일 여행"])assert.equal(regionOf(q,areas),"경북 고령군",q);
  for(const q of ["예산 넉넉한 1박2일 여행","예산 부족한데 1박2일 여행","예산 적게 1박2일"])assert.equal(regionOf(q,areas),null,q);
  for(const q of ["예산 20만원 1박 2일","예산 넉넉한 부모님과 1박2일 여행","고령 부모님 1박2일 여행"])assert.equal(regionOf(q,areas),null,q);
  assert.equal(regionOf("경주 말고 부산 당일치기",areas),"부산");
});
test("지역: 떠나는 곳만 말했으면 그곳을 도는 여행이다",()=>{
  for(const [q,want] of [["부산 출발 1박2일 일정","부산"],["경주에서 출발하는 1박2일 코스","경북 경주시"],["경주 출발해서 한바퀴 도는 당일치기","경북 경주시"],
    ["전주에서 출발해 1박2일 여행 코스","전북 전주시"],["강릉 출발로 당일치기 코스","강원 강릉시"]])assert.equal(regionOf(q,areas),want,q);
  // 가는 곳을 함께 말했으면 전처럼 가는 곳이다. 아는 곳이 없으면 묻는다.
  assert.equal(regionOf("서울 출발 강릉 1박2일",areas),"강원 강릉시");
  assert.deepEqual(readRegion("집에서 출발 당일치기 일정",areas),{region:null,options:[]});
});
test("날짜: 지난 날짜로 일정을 부탁하면 날짜를 정하지 않았다고 알린다",async t=>{
  t.mock.timers.enable({apis:["Date"],now:new Date("2026-12-30T03:00:00Z")});
  const {answer}=await import("../apps/api/src/modules/assistant/index.js");
  const ask=async q=>{const out=[];await answer(q,new AbortController().signal,x=>out.push(x),"ko",{});return {text:out.filter(x=>x.text).map(x=>x.text).join(""),r:out.find(x=>x.type==="resources")};};
  const past=await ask("12월 29일 경주 1박2일 일정");
  assert.match(past.text,/지난 날짜라 날짜는 정하지 않았어요\./);
  assert.equal(past.r.booking.date,null);
  assert.equal("past" in past.r.booking,false,"화면에 보내는 예약 조건의 모양은 그대로다");
  const next=await ask("1월 5일 경주 1박2일 일정");
  assert.doesNotMatch(next.text,/지난 날짜/);
  assert.equal(next.r.booking.date,"2027-01-05");
  if(!next.r.plan.ask)assert.equal(next.r.plan.start,"2027-01-05","초안에 날짜를 담는다");
  assert.doesNotMatch((await ask("경주 1박2일 일정")).text,/지난 날짜/);
});

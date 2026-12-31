// v5.0.31: 챗GPT 검수(2026-12-31, main 2b14b5a)에서 나온 일정 초안의 다섯 건.
import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {plan,lengthOf} from "../apps/api/src/modules/plans/index.js";
import {readDraft,understand,act} from "../apps/api/src/modules/plans/edit.js";
import {ROLE_REASONS} from "../apps/web/src/features/courseDay.js";

const at=(city,ids)=>({region:city,regionIds:ids,regionKeys:[ids[1].split("/")[1],city,ids[1].split("/").slice(1).join(" ")]});
const GJ=at("경주",["R/경북","R/경북/경주시"]);
const make=(id,group,km,east,extra={})=>({id,name:id,group,tags:[],cover:"a.jpg",lat:36+km/111.195,lng:127+east/90,hours:"00:00~24:00",info:{휴무일:"연중무휴"},...GJ,...extra});
const visits=Array.from({length:7},(_,i)=>make("s"+i,"관광지",(i%4)*.4,Math.floor(i/4)*.4));
const food=(id,km)=>make(id,"음식",km,.4,{subcategory:"한식"});
const NONE="가까이에 등록된 식당이 없어요.";
// 화면이 다음 말과 함께 보내는 초안. (features/assistant.js의 draftOf와 같은 모양)
const sent=p=>({region:p.region,length:p.length,nights:p.nights,stops:p.stops.map(x=>({day:x.day,id:x.id,kind:x.kind})),...(p.back&&{back:p.back}),...(p.notices&&{notices:p.notices}),...(p.backNotices&&{backNotices:p.backNotices})});
const say=(q,p,items)=>{const draft=readDraft(sent(p),items,[]);return act(understand(q,draft),draft,items,{fresh:()=>plan("경주 당일치기 일정",items)});};
const reasons=p=>p.notices.flat().map(x=>x.role+":"+x.reason);

test("1. 날짜와 기간을 한 문장으로 말해도 기간을 읽는다",()=>{
  for(const q of ["경상북도 1월 5일부터 3일 동안 일정 짜줘","1월 5일부터 3일간 경주 일정","1월 5일 출발 3일 일정","5월에 3일 동안 경주"])
    assert.deepEqual(lengthOf(q),{length:"연박",nights:2},q);
  assert.deepEqual(lengthOf("12월 31일부터 2일 동안"),{length:"1박 2일",nights:1});
  // 날짜만 말했으면 기간이 없다. 끝나는 날짜("7일까지")도 기간이 아니다.
  for(const q of ["경주 1월 5일 일정","5월 3일 경주 여행","5월 3일","1월 5일부터 7일까지 경주","2027-01-05 경주 일정"])
    assert.equal(lengthOf(q),null,q);
  // 전에 읽던 말은 그대로다.
  assert.deepEqual(lengthOf("경주 3일 일정"),{length:"연박",nights:2});
  assert.deepEqual(lengthOf("1월 5일 경주 1박 2일"),{length:"1박 2일",nights:1});
  assert.deepEqual(lengthOf("1월 5일 당일치기"),{length:"당일치기",nights:0});
});
test("2. 초안을 고치거나 되돌려도 출발일이 남는다",async()=>{
  const {answer}=await import("../apps/api/src/modules/assistant/index.js");
  const ask=async(q,context={})=>{const out=[];await answer(q,new AbortController().signal,x=>out.push(x),"ko",{context});return out.find(x=>x.type==="resources");};
  const first=await ask("경상북도 2027-01-05 당일치기 일정 짜줘");
  assert.equal(first.plan.start,"2027-01-05");
  assert.ok(first.plan.stops.length>1);
  const context=p=>({...first.booking,draft:sent(p)});
  const edited=await ask("1번 빼줘",context(first.plan));
  assert.equal(edited.plan.stops.length,first.plan.stops.length-1);
  assert.equal(edited.plan.start,"2027-01-05","고친 초안");
  assert.equal(edited.booking.date,"2027-01-05");
  const undone=await ask("되돌려줘",context(edited.plan));
  assert.equal(undone.plan.stops.length,first.plan.stops.length);
  assert.equal(undone.plan.start,"2027-01-05","되돌린 초안");
  // 되묻는 답에는 일정이 없으니 날짜도 달지 않는다.
  const asked=await ask("99번 빼줘",context(first.plan));
  assert.ok(asked.plan.ask&&!("start" in asked.plan));
});
test("3. 방문지만 빼면 식당을 넣지 못했다는 안내가 남고, 되돌려도 돌아온다",()=>{
  const p=plan("경주 당일치기 일정",visits);
  assert.deepEqual(reasons(p),["lunch:"+NONE,"dinner:"+NONE]);
  const edited=say("1번 빼줘",p,visits);
  assert.equal(edited.stops.length,p.stops.length-1);
  assert.deepEqual(reasons(edited),["lunch:"+NONE,"dinner:"+NONE]);
  const undone=say("되돌려줘",edited,visits);
  assert.equal(undone.stops.length,p.stops.length);
  assert.deepEqual(reasons(undone),["lunch:"+NONE,"dinner:"+NONE]);
  // 두 번 고쳐도 남는다.
  assert.deepEqual(reasons(say("1번 빼줘",edited,visits)),["lunch:"+NONE,"dinner:"+NONE]);
});
test("3. 사용자가 직접 뺀 식사에는 안내를 달지 않고, 되돌리면 뺀 식사가 돌아온다",()=>{
  const items=[...visits,food("f1",.2)];
  const p=plan("경주 당일치기 일정",items);
  // 식당이 하나라 한 끼만 들어가고 다른 끼에만 안내가 있다.
  const meal=p.stops.find(x=>x.kind==="lunch"||x.kind==="dinner"),other=meal.kind==="lunch"?"dinner":"lunch";
  assert.deepEqual(p.notices.flat().map(x=>x.role),[other]);
  const edited=say((meal.kind==="lunch"?"점심":"저녁")+" 빼줘",p,items);
  assert.ok(!edited.stops.some(x=>x.kind===meal.kind));
  assert.deepEqual(edited.notices.flat().map(x=>x.role),[other],"뺀 끼에는 달지 않는다");
  const undone=say("되돌려줘",edited,items);
  assert.ok(undone.stops.some(x=>x.kind===meal.kind));
  assert.deepEqual(undone.notices.flat().map(x=>x.role),[other]);
});
test("3. 화면이 보낸 안내는 우리가 한 말만 받는다",()=>{
  const p=plan("경주 당일치기 일정",visits);
  const draft=readDraft({...sent(p),notices:[[{role:"lunch",reason:"<b>아무 말</b>"},{role:"dinner",reason:NONE,extra:1},{role:"dinner",reason:NONE},{role:"day",reason:NONE},null],[{role:"lunch",reason:NONE}]]},visits,[]);
  assert.deepEqual(draft.notices,[[{role:"dinner",reason:NONE}]]);
  assert.deepEqual(readDraft({...sent(p),notices:"x"},visits,[]).notices,[[]]);
  // 추천 코스가 식사와 숙소에 남기는 말이 모두 목록에 있다.
  const day=readFileSync(new URL("../apps/web/src/features/courseDay.js",import.meta.url),"utf8");
  for(const text of ["다른 일정과 겹쳐 뺐어요.","추천할 숙소를 찾지 못했어요.","종료 시각까지 도착할 숙소가 없어요.",NONE,"시간이 맞는 식당이 없어요."])
    assert.ok(ROLE_REASONS.includes(text)&&day.includes(text),text);
  assert.equal(ROLE_REASONS.length,5);
});
test("5. 이미 그 곳만 있는 초안에 남겨 달라고 하면 초안을 그대로 둔다",()=>{
  const p=plan("경주 당일치기 일정",visits);
  const kept=say("1일차만 남겨줘",p,visits);
  assert.equal(kept.ask.edit.say,"이미 그렇게 되어 있어요.");
  assert.deepEqual(kept.stops,[]);
  const all=p.stops.map(x=>x.order).join(", ");
  assert.equal(say(all+"번만 남겨줘",p,visits).ask.edit.say,"이미 그렇게 되어 있어요.");
  // 다 빼 달라는 말은 전처럼 막는다.
  assert.equal(say("1일차 빼줘",p,visits).ask.edit.say,"모두 빼면 일정이 비어요.");
  for(const lang of ["ko","en","ja"]){
    const json=JSON.parse(readFileSync(new URL(`../apps/web/src/locales/${lang}.json`,import.meta.url),"utf8")),js=readFileSync(new URL(`../apps/web/src/locales/${lang}.js`,import.meta.url),"utf8");
    const k="이미 그렇게 되어 있어요.";
    assert.ok(json[k]&&js.includes(JSON.stringify(k)+": "+JSON.stringify(json[k])),lang);
  }
});
test("화면: 다음 말과 함께 안내를 되돌려 보낸다",()=>{
  const rani=readFileSync(new URL("../apps/web/src/features/assistant.js",import.meta.url),"utf8");
  assert.match(rani,/\.\.\.\(shown\.notices && \{ notices: shown\.notices \}\), \.\.\.\(shown\.backNotices && \{ backNotices: shown\.backNotices \}\)/);
});
test("담지 못하면 다시 담을지 묻는다. 든 초안은 담은 뒤에 지운다",()=>{
  const main=readFileSync(new URL("../apps/web/src/app/main.js",import.meta.url),"utf8");
  const use=main.slice(main.indexOf("async usePlan("),main.indexOf("selectMap="));
  assert.ok(use.indexOf("await acceptDraft(")<use.indexOf("takeDraft();"));
  // 실패하면 같은 초안으로 다시 담는다. 회원은 그때의 접속으로 다시 읽는다.
  assert.match(use,/catch \(e\) \{[^}]*if \(await dialog\(\{ title: "일정을 담지 못했어요\. 다시 담을까요\?", description: t\(e\.message\), action: "다시 시도" \}\)\) return this\.usePlan\(plan, booking\);\s*return;\s*\}/);
  for(const lang of ["ko","en","ja"]){
    const json=JSON.parse(readFileSync(new URL(`../apps/web/src/locales/${lang}.json`,import.meta.url),"utf8")),js=readFileSync(new URL(`../apps/web/src/locales/${lang}.js`,import.meta.url),"utf8");
    for(const k of ["일정을 담지 못했어요. 다시 담을까요?","다시 시도"])assert.ok(json[k]&&js.includes(JSON.stringify(k)+": "+JSON.stringify(json[k])),lang+" "+k);
  }
});

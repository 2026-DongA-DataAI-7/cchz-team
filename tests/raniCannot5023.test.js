// v5.0.23: 초안이 떠 있을 때 아직 할 수 없는 고치기(장소 넣기, 번호 없는 바꾸기)는 못 한다고 답한다.
import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {plan} from "../apps/api/src/modules/plans/index.js";
import {readDraft,understand,act} from "../apps/api/src/modules/plans/edit.js";
import {NOT_EDITS} from "./fixtures-rani-says.js";

const GJ={region:"경주",regionIds:["R/경북","R/경북/경주시"],regionKeys:["경북","경주","경북 경주시"]};
const make=(id,group,km,east=0,extra={})=>({id,name:id,group,tags:[],cover:"a.jpg",lat:36+km/111.195,lng:127+east/90,hours:"00:00~24:00",info:{휴무일:"연중무휴"},...GJ,...extra});
const items=[
  ...Array.from({length:40},(_,i)=>make("s"+i,"관광지",(i%8)*.4,Math.floor(i/8)*.4)),
  ...Array.from({length:8},(_,i)=>make("f"+i,"음식",i*.4+.1,.2,{subcategory:"한식"})),
  make("h0","숙소",1,.4,{info:{휴무일:"연중무휴",체크인:"15:00~23:00"}}),
];
const first=plan("경주 1박 2일 일정",items);
const sent=p=>({region:p.region,length:p.length,nights:p.nights,stops:p.stops.map(x=>({no:x.order,day:x.day,id:x.id,kind:x.kind}))});
const draft=readDraft(sent(first),items,[]);
const reply=(q,opts)=>{const a=understand(q,draft,opts);return a?{a,edit:act(a,draft,items).ask?.edit}:null;};
const ADD="아직 장소를 넣지는 못해요. 일정 계획에서 넣을 수 있어요.",SWAP="아직 바꿔 넣지는 못해요. 뺄까요?";

test("넣어 달라는 말: 못 한다고 말하고 일정 계획을 알려 준다",()=>{
  for(const q of ["한 곳 더 넣어줘","2일차 한 곳 더 넣어줘","한 곳 더 추가해줘","두 군데 더 넣어주세요","추가해줘"]){
    const r=reply(q);
    assert.equal(r?.a.action,"plan_cannot",q);
    assert.deepEqual([r.edit.say,r.edit.options],[ADD,[]],q);
  }
  // 일정은 바뀌지 않는다.
  assert.equal(act({action:"plan_cannot",what:"add"},draft,items).stops.length,0);
});
test("번호 없이 바꿔 달라는 말: 번호로 말할 때처럼 그 종류의 빼기를 권한다",()=>{
  for(const [q,label,ask] of [["점심 바꿔줘","점심 빼기","점심 빼줘"],["숙소 다른 데로","숙소 빼기","숙소 빼줘"],["저녁 딴 곳으로 바꿔줘","저녁 빼기","저녁 빼줘"],["아침 바꿔줘","아침 빼기","아침 빼줘"]]){
    const r=reply(q);
    assert.equal(r?.a.action,"plan_cannot",q);
    assert.equal(r.edit.say,SWAP,q);
    assert.deepEqual(r.edit.options.map(x=>[x.label,x.ask]),[[label,ask]],q);
    // 권한 말을 그대로 보내면 그 종류를 뺀다.
    const cut=act(understand(ask,draft),draft,items),kind=r.a.kinds[0];
    assert.ok(cut.stops.length<first.stops.length&&!cut.stops.some(x=>x.kind===kind),ask);
  }
  // "식당 바꿔줘"는 초안에 있는 식사마다 권한다.
  assert.deepEqual(reply("식당 바꿔줘").edit.options.map(x=>x.label),["아침 빼기","점심 빼기","저녁 빼기"]);
  // 초안에 없는 종류면 없다고 말한다.
  const day=readDraft(sent(plan("경주 당일치기 일정",items)),items,[]);
  assert.equal(act(understand("숙소 바꿔줘",day),day,items).ask.edit.say,"그런 곳이 일정에 없어요.");
});
test("전에 되던 말은 그대로다",()=>{
  assert.equal(understand("3번 다른 곳으로 바꿔줘",draft).action,"plan_replace");
  assert.equal(understand("점심 빼줘",draft).action,"plan_remove");
  assert.equal(understand("숙소 빼지 마",draft).action,"ask");
  assert.equal(understand("2박 3일로 바꿔줘",draft).action,"plan_new");
  assert.equal(understand("부산으로 바꿔줘",draft,{renames:()=>true}),null,"지역을 바꾸는 말은 새 일정으로 간다");
  // 묻는 말, 초안이 없을 때는 고치는 말이 아니다.
  for(const q of ["점심 바꿀 수 있어?","추가 요금 있어?","한 곳 더 넣을까?"])assert.equal(understand(q,draft,{loose:true}),null,q);
  assert.equal(understand("점심 바꿔줘",null),null);
});
test("다른 낱말이 섞이면 느슨하게 볼 때만 읽고, 마음 이야기는 읽지 않는다",()=>{
  for(const q of ["첨성대 넣어줘","경주 첨성대 하나 넣어줘","저녁 메뉴 바꿔줘","점심 대신 카페"]){
    assert.equal(understand(q,draft),null,q);
    assert.equal(understand(q,draft,{loose:true})?.action,"plan_cannot",q);
  }
  for(const q of [...NOT_EDITS,"주머니에 손 넣고 걷고 싶어","다른 곳도 알려줘","점심은 다른 데서 먹을래","숙소 바꾸면 얼마야?","요즘 너무 힘들어서 다 그만두고 다른 데로 가고 싶어 정말"])
    assert.equal(understand(q,draft,{loose:true}),null,q);
});
test("도우미의 답: 찾은 곳이 없을 때만 못 한다고 답하고, 찾았으면 그대로 보여 준다",async()=>{
  const {answer}=await import("../apps/api/src/modules/assistant/index.js");
  const ask=async(q,context={})=>{const out=[];await answer(q,new AbortController().signal,x=>out.push(x),"ko",{context});
    return {r:out.find(x=>x.type==="resources"),text:out.filter(x=>x.text).map(x=>x.text).join(""),mode:out.find(x=>x.type==="done")?.mode};};
  const made=(await ask("경주 1박2일 일정 짜줘")).r.plan;
  assert.ok(made.stops.length);
  const context={draft:sent(made)};
  const add=await ask("첨성대 넣어줘",context);
  assert.equal(add.r.plan.ask.edit.say,ADD);
  assert.doesNotMatch(add.text,/조건에 맞는 장소가 없어요/);
  assert.equal((await ask("한 곳 더 넣어줘",context)).r.plan.ask.edit.say,ADD);
  // 이름을 말한 곳이 목록에 있으면 그곳을 보여 준다.
  const named=made.stops[0].name,found=await ask(named+" 넣어줘",context);
  assert.ok(found.r.items.length>0||found.r.plan?.ask?.edit.say===ADD);
  // 초안이 없으면 전과 같다.
  assert.equal((await ask("첨성대 넣어줘")).r.plan,null);
});
test("문구는 세 언어에 있다",()=>{
  for(const lang of ["ko","en","ja"]){
    const json=JSON.parse(readFileSync(`apps/web/src/locales/${lang}.json`,"utf8")),js=readFileSync(`apps/web/src/locales/${lang}.js`,"utf8");
    for(const key of [ADD,SWAP,"아침 빼기","점심 빼기","저녁 빼기","숙소 빼기","그런 곳이 일정에 없어요."])assert.ok(json[key]&&js.includes(JSON.stringify(key)+": "+JSON.stringify(json[key])),lang+" "+key);
  }
});

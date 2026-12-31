// v5.0.14: 라니가 보여 준 일정 초안을 말로 고치기.
import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {plan,isTrip,mentions} from "../apps/api/src/modules/plans/index.js";
import {readDraft,understand,act} from "../apps/api/src/modules/plans/edit.js";
import {raniTalk} from "../apps/web/src/features/raniTalk.js";
import {answer} from "../apps/api/src/modules/assistant/index.js";
import {courseConfig} from "../apps/web/src/features/courseConfig.js";
import {SAID,NOT_EDITS} from "./fixtures-rani-says.js";

const GJ={region:"경주",regionIds:["R/경북","R/경북/경주시"],regionKeys:["경북","경주","경북 경주시"]};
const make=(id,group,km,east=0,extra={})=>({id,name:id,group,tags:[],cover:"a.jpg",lat:36+km/111.195,lng:127+east/90,hours:"00:00~24:00",info:{휴무일:"연중무휴"},...GJ,...extra});
const town=()=>[
  ...Array.from({length:40},(_,i)=>make("s"+i,"관광지",(i%8)*.4,Math.floor(i/8)*.4)),
  ...Array.from({length:8},(_,i)=>make("f"+i,"음식",i*.4+.1,.2,{subcategory:"한식"})),
  make("h0","숙소",1,.4,{info:{휴무일:"연중무휴",체크인:"15:00~23:00"}}),
];
const sent=p=>({region:p.region,length:p.length,nights:p.nights,stops:p.stops.map(x=>({no:x.order,day:x.day,id:x.id,kind:x.kind})),...(p.back&&{back:p.back})});
const items=town(),first=plan("경주 1박 2일 일정",items),draft=readDraft(sent(first),items);
const ids=p=>p.stops.map(x=>x.id);

test("초안: 식당과 숙소에 종류가 붙고 방문지는 하루 5곳까지다",()=>{
  assert.equal(courseConfig.maxVisitsPerDay,5);
  assert.ok(first.stops.length>8);
  for(const day of [1,2])assert.ok(first.stops.filter(x=>x.day===day&&x.kind==="visit").length<=5);
  assert.deepEqual([...new Set(first.stops.map(x=>x.kind))].sort(),["breakfast","dinner","lunch","stay","visit"]);
  assert.ok(first.stops.filter(x=>x.kind==="stay").every(x=>x.id[0]==="h"));
  assert.ok(first.stops.filter(x=>["lunch","dinner","breakfast"].includes(x.kind)).every(x=>x.id[0]==="f"));
});
test("알아듣기: 모아 둔 말마다 정해 둔 행동을 고른다",()=>{
  // 새 일정으로 읽는지는 부산이 있는 목록으로 본다.
  const wide=[...items,make("b0","관광지",0,0,{region:"부산",regionIds:["R/부산","R/부산/해운대구"],regionKeys:["부산","부산 해운대구"]})],wrong=[];
  for(const x of SAID){
    const named=mentions(x.q,wide),a=understand(x.q,draft,{renames:()=>named.region||named.length}),got=a?a.action:isTrip(x.q)||plan(x.q,wide,{prior:"여행 일정 경북 경주시 1박 2일"})?"plan_new":"other";
    if(got!==x.want)wrong.push(`${x.q}: ${got}`);
    if(x.numbers)assert.deepEqual(a?.numbers,x.numbers,x.q);
    if(x.day)assert.equal(a?.day,x.day,x.q);
    if(x.count)assert.equal(a?.count,x.count,x.q);
    if(x.kinds)assert.deepEqual(a?.kinds,x.kinds,x.q);
  }
  assert.deepEqual(wrong,[]);
  // 다른 말이 섞였으면 고치지 않는다. 지역이나 기간을 말해도 마찬가지다.
  for(const q of NOT_EDITS)assert.equal(understand(q,draft,{renames:()=>true}),null,q);
  // 초안이 없으면 고치는 말로 읽지 않는다.
  for(const x of SAID)assert.equal(understand(x.q,null),null,x.q);
});
test("실행: 번호로 남기고 빼면 남은 곳의 순서가 그대로다",()=>{
  const keep=act({action:"plan_keep",numbers:[1,4,6,7,9]},draft,items),all=ids(first);
  assert.deepEqual(ids(keep),[1,4,6,7,9].map(n=>all[n-1]));
  assert.deepEqual(keep.stops.map(x=>x.order),[1,2,3,4,5]);
  assert.equal(keep.days.length,2);
  assert.deepEqual(keep.days.flat(),ids(keep));
  // 한 날이 비어도 날 수는 그대로다.
  assert.deepEqual(act({action:"plan_keep",numbers:[1,2]},draft,items).days[1],[]);
  const gone=act({action:"plan_remove",numbers:[3,5]},draft,items);
  assert.deepEqual(ids(gone),all.filter((_,i)=>i!==2&&i!==4));
  // 식사와 숙소의 자리는 종류와 함께 남고, 못 찾았다는 안내는 달지 않는다.
  for(const x of gone.stops)assert.equal(x.kind,first.stops.find(y=>y.id===x.id).kind);
  for(const x of gone.stops)assert.equal(gone.settings[x.day-1][x.id].role,x.kind==="visit"?undefined:x.kind);
  assert.deepEqual(gone.notices,[[],[]]);
  assert.equal(gone.region,"경북 경주시");
  assert.equal(gone.duration,"1박 2일");
  assert.equal(gone.edited,true);
  assert.deepEqual(gone.back,sent(first).stops.map(({day,id,kind})=>({day,id,kind})));
});
test("실행: 마스터가 한 말 그대로 고친다",()=>{
  const q=SAID[0].q,r=act(understand(q,draft),draft,items),all=ids(first);
  assert.deepEqual(ids(r),SAID[0].numbers.map(n=>all[n-1]));
});
test("실행: 줄이기는 식사와 숙소를 두고 방문지만 줄인다",()=>{
  const less=act({action:"plan_reduce",count:3},draft,items);
  for(const day of [1,2])assert.equal(less.stops.filter(x=>x.day===day&&x.kind==="visit").length,3);
  assert.deepEqual(less.stops.filter(x=>x.kind!=="visit").map(x=>x.id),first.stops.filter(x=>x.kind!=="visit").map(x=>x.id));
  // 남은 곳의 순서는 그대로다.
  assert.deepEqual(ids(less),ids(first).filter(id=>ids(less).includes(id)));
  const second=act({action:"plan_reduce",day:2,count:2},draft,items);
  assert.deepEqual(second.days[0],first.days[0]);
  assert.equal(second.stops.filter(x=>x.day===2&&x.kind==="visit").length,2);
  // 장소 수를 말하지 않았으면 묻는다.
  const asked=act({action:"plan_reduce"},draft,items);
  assert.equal(asked.ask.edit.say,"몇 곳이 좋을까요?");
  assert.deepEqual(asked.ask.edit.options.map(x=>x.ask),["하루 3곳으로 줄여줘","하루 4곳으로 줄여줘"]);
  for(const x of asked.ask.edit.options)assert.equal(understand(x.ask,draft).action,"plan_reduce");
  assert.deepEqual(asked.stops,[]);
  // 지금보다 많거나 같은 수는 줄이는 게 아니다.
  assert.ok(act({action:"plan_reduce",count:9},draft,items).ask);
});
test("실행: 되돌리기는 고치기 전 그대로 돌아간다",()=>{
  const gone=act({action:"plan_remove",numbers:[3]},draft,items),next=readDraft(sent(gone),items);
  const back=act(understand("되돌리기",next),next,items);
  assert.deepEqual(back.days,first.days);
  assert.deepEqual(back.stops.map(({id,order,day,kind})=>({id,order,day,kind})),first.stops.map(({id,order,day,kind})=>({id,order,day,kind})));
  // 고친 적이 없으면 되돌릴 것이 없다고 말한다.
  assert.equal(act({action:"plan_undo"},draft,items).ask.edit.say,"되돌릴 일정이 없어요.");
});
test("실행: 처음부터 다시는 같은 지역과 기간으로 새로 짠다",()=>{
  const gone=act({action:"plan_remove",numbers:[1,2,3]},draft,items),next=readDraft(sent(gone),items);
  const again=act({action:"plan_reset"},next,items,{fresh:()=>plan("경주 1박 2일 일정",items)});
  assert.deepEqual(again.days,first.days);
  assert.equal(again.edited,true);
});
test("실행: 없는 번호, 모르는 행동, 빠진 값이면 일정을 바꾸지 않고 되묻는다",()=>{
  const total=first.stops.length;
  for(const action of [{action:"plan_remove",numbers:[total+1]},{action:"plan_keep",numbers:[1,0]},{action:"plan_keep",numbers:[1,99]}]){
    const r=act(action,draft,items);
    assert.equal(r.ask.edit.say,"{끝}번까지 있어요.");
    assert.equal(r.ask.edit.vars.끝,total);
    assert.deepEqual(r.stops,[]);
  }
  // AI가 준 값도 같은 검사를 거친다.
  for(const action of [null,{},{action:"fly"},{action:"plan_keep"},{action:"plan_keep",numbers:"1,2"},{action:"plan_remove",numbers:["3"]},{action:"plan_reduce",count:"3"},{action:"plan_reduce",count:0}]){
    const r=act(action,draft,items);
    assert.ok(r.ask?.edit&&r.stops.length===0,JSON.stringify(action));
  }
  assert.equal(act({action:"plan_reduce",day:5,count:2},draft,items).ask.edit.say,"{끝}일차까지 있어요.");
  assert.equal(act({action:"plan_keep",numbers:[]},draft,items).ask.edit.say,"어떻게 바꿀까요?");
  // 모두 빼는 말, 바꿔 넣는 말, 남길지 뺄지 모르는 말.
  assert.equal(act({action:"plan_remove",numbers:first.stops.map(x=>x.order)},draft,items).ask.edit.say,"모두 빼면 일정이 비어요.");
  const swap=act(understand("5번 대신 카페",draft),draft,items);
  assert.equal(swap.ask.edit.say,"아직 바꿔 넣지는 못해요. 뺄까요?");
  assert.deepEqual(understand(swap.ask.edit.options[0].ask,draft),{action:"plan_remove",numbers:[5]});
  const which=act(understand("3번",draft),draft,items);
  assert.deepEqual(which.ask.edit.options.map(x=>understand(x.ask,draft).action),["plan_keep","plan_remove"]);
});
test("초안 검사: 모양이 다르거나 내린 곳이 있으면 초안으로 보지 않는다",()=>{
  const ok=sent(first);
  assert.ok(readDraft(ok,items));
  for(const bad of [null,"x",{...ok,region:1},{...ok,length:"한달"},{...ok,stops:[]},{...ok,stops:"a"},{...ok,stops:[{...ok.stops[0],id:"없는곳"}]},
    {...ok,stops:ok.stops.map(x=>({...x,day:9}))},{...ok,stops:[...ok.stops].reverse()},{...ok,stops:Array.from({length:81},()=>ok.stops[0])},{...ok,length:"연박",nights:1}])
    assert.equal(readDraft(bad,items),null,JSON.stringify(bad)?.slice(0,60));
  // 초안을 본 뒤 "관심 없음"으로 돌린 곳이 있어도 고칠 수 있다. 번호는 화면과 같고, 고친 일정에는 그곳이 없다.
  const hid=ok.stops[1].id,off=readDraft(ok,items,[hid]);
  assert.equal(off.stops[1].gone,true);
  assert.equal(off.stops.length,ok.stops.length);
  const cut=act({action:"plan_remove",numbers:[4]},off,items);
  assert.deepEqual(ids(cut),ok.stops.map(x=>x.id).filter((id,i)=>i!==3&&id!==hid));
  assert.deepEqual(cut.removed.map(x=>x.no),[4]);
  // 번호는 화면이 보낸 값이 아니라 순서로 다시 센다. 모르는 종류는 방문지다.
  const odd=readDraft({...ok,stops:ok.stops.map(x=>({...x,no:99,kind:x.kind==="visit"?"??":x.kind}))},items);
  assert.deepEqual(odd.stops.map(x=>x.no),ok.stops.map((_,i)=>i+1));
  assert.ok(odd.stops.every(x=>["visit","breakfast","lunch","dinner","stay"].includes(x.kind)));
});
test("도우미: 초안을 보여 준 뒤에는 지역부터 다시 묻지 않는다",async()=>{
  const {catalogue}=await import("../apps/api/src/modules/content/index.js");
  const all=await catalogue(),say=async(q,context)=>{
    const out=[];
    await answer(q,new AbortController().signal,x=>out.push(x),"ko",{q,tags:[],hidden:[],context});
    return {r:out.find(x=>x.type==="resources"),text:out.find(x=>x.type==="fallback")?.text,done:out.find(x=>x.type==="done")};
  };
  const made=(await say("경주 당일치기 일정 짜줘",{})).r.plan;
  assert.ok(made.stops.length>2,"시연 목록으로 초안이 나온다");
  const context={draft:sent(made)},total=made.stops.length;
  const kept=await say(`너무많은데 1일 일정에서 1,${total}번 로해주라`,context);
  assert.deepEqual(kept.r.plan.stops.map(x=>x.id),[made.stops[0].id,made.stops.at(-1).id]);
  assert.equal(kept.r.plan.ask,undefined);
  // 무엇을 뺐는지 번호와 이름으로 말한다. 세 곳이 넘으면 나머지는 수만 적는다.
  const dropped=made.stops.slice(1,-1);
  assert.equal(kept.text,"뺀 곳: "+dropped.slice(0,3).map(x=>x.order+"번 "+x.name).join(", ")+(dropped.length>3?` 외 ${dropped.length-3}곳`:""));
  assert.deepEqual(kept.r.plan.removed.map(x=>x.no),dropped.map(x=>x.order));
  assert.equal(kept.done.mode,"plan");
  assert.deepEqual(kept.r.items,[]);
  // 초안이 없는데 번호로 고쳐 달라고 하면 지역을 묻지 않고 초안부터 만들라고 한다.
  assert.equal((await say(`너무많은데 1일 일정에서 1,${total}번 로해주라`,{})).r.plan.ask.edit.say,"일정 초안을 먼저 만들어 주세요.");
  // 되돌리기.
  const back=await say("되돌리기",{draft:sent(kept.r.plan)});
  assert.deepEqual(back.r.plan.stops.map(x=>x.id),made.stops.map(x=>x.id));
  assert.equal(back.text,"되돌렸어요.");
  // 반대로 읽기 쉬운 말은 고치지 않고 되묻는다.
  for(const q of ["1번은 빼지 마","1번 빼고 다 빼줘","1번 말고 다 빼줘"]){
    const r=await say(q,context);
    assert.equal(r.r.plan.stops.length,0,q);
    assert.equal(r.r.plan.ask.edit.say,"남길까요, 뺄까요?",q);
  }
  // 종류로 뺀다.
  const meal=made.stops.find(x=>x.kind==="lunch");
  if(meal){
    const r=await say("점심 빼줘",context);
    assert.ok(r.r.plan.stops.every(x=>x.kind!=="lunch"));
    assert.equal(r.r.plan.stops.length,total-made.stops.filter(x=>x.kind==="lunch").length);
  }
  // 초안의 번호를 가리켰지만 고치는 말이 아니면 장소를 찾지 않고 말하는 법을 알려 준다.
  const where=await say("1번 어디야?",context);
  assert.equal(where.r.plan.ask.edit.say,"'3번 빼줘'처럼 말해 주세요.");
  assert.deepEqual(where.r.items,[]);
  // 번호가 든 말이어도 찾은 장소가 있으면 그대로 보여 준다.
  const found=await say("경주는 2번 가봤어 안 가본 곳 추천해줘",context);
  assert.ok(found.r.items.length>0);
  assert.equal(found.r.plan,null);
  // 고칠 초안이 없는데 번호로 고쳐 달라고 하면 까닭을 말한다.
  const none=await say("3번 빼줘",{});
  assert.equal(none.r.plan.ask.edit.say,"일정 초안을 먼저 만들어 주세요.");
  // 없는 번호는 초안에 대해 되묻는다.
  const far=await say("99번 빼줘",context);
  assert.equal(far.r.plan.ask.edit.vars.끝,total);
  assert.equal(far.text,"일정을 어떻게 고칠지 알려 주세요.");
  // 기간만 말하면 같은 지역으로 새로 짠다.
  const reset=await say("1박 2일로 다시 짜줘",context);
  assert.equal(reset.r.plan.region,made.region);
  assert.equal(reset.r.plan.duration,"1박 2일");
  assert.equal(reset.r.plan.edited,undefined);
  const longer=await say("1박 2일로 바꿔줘",context);
  assert.equal(longer.r.plan.region,made.region);
  assert.equal(longer.r.plan.duration,"1박 2일");
  // 죽고 싶다는 말이 섞였으면 고치면서 상담전화를 알린다. 장소 찾기는 그대로 장소 찾기다.
  const hurt=await say("죽고 싶어 3번 빼줘",context);
  assert.equal(hurt.r.plan.edited,true);assert.match(hurt.r.care,/109/);
  // 고치는 말에 다른 말이 섞였으면 초안을 고치지 않는다. 그 말은 AI와 장소 찾기로 간다.
  for(const q of NOT_EDITS){
    const r=await say(q,context);
    assert.ok(!r.r.plan?.edited,q);
    // 번호를 말했으면("3번 버스 타면 돼?") 장소 찾기 대신 말하는 법을 알려 줄 수 있다. 그 밖에는 초안에 대해 되묻지도 않는다.
    if(r.r.plan?.ask?.edit)assert.deepEqual([/\d\s*번/.test(q),r.r.plan.ask.edit.say],[true,"'3번 빼줘'처럼 말해 주세요."],q);
  }
  const find=await say("공방 추천해줘",context);
  assert.equal(find.r.plan,null);
  // 손댄 초안(없는 장소)은 무시한다.
  const fake=await say("1번 빼줘",{draft:{...sent(made),stops:[{no:1,day:1,id:"없는곳",kind:"visit"}]}});
  assert.ok(!fake.r.plan?.stops?.length);
  assert.equal(fake.r.plan.ask.edit.say,"일정 초안을 먼저 만들어 주세요.");
  assert.ok(all.length>0);
});
test("라니: 되묻는 말과 버튼, 고친 뒤의 되돌리기",()=>{
  const bot=plan=>[{role:"user",text:"너무 많아"},{role:"bot",text:"답",items:[],plan}];
  const asked=raniTalk(bot(act({action:"plan_reduce"},draft,items)),false,{items:[]});
  assert.equal(asked.say,"몇 곳이 좋을까요?");
  assert.deepEqual(asked.actions.map(x=>[x.label,x.ask]),[["하루 3곳","하루 3곳으로 줄여줘"],["하루 4곳","하루 4곳으로 줄여줘"]]);
  const range=raniTalk(bot(act({action:"plan_remove",numbers:[99]},draft,items)),false,{items:[]});
  assert.equal(range.say,first.stops.length+"번까지 있어요.");
  const which=raniTalk(bot(act(understand("3번이랑 5번",draft),draft,items)),false,{items:[]});
  assert.deepEqual(which.actions.map(x=>x.label),["3, 5번만 남기기","3, 5번 빼기"]);
  // 화면은 고친 초안을 앞의 답에 두고, 이 답에는 고쳤다는 표시만 둔다.
  const marked=raniTalk([{role:"user",text:"3번 빼줘"},{role:"bot",text:"답",items:[],plan:null,edit:{back:true}}],false,{items:[]});
  assert.deepEqual(marked.actions.map(x=>[x.label,x.ask]),[["되돌리기","되돌리기"]]);
  assert.equal(raniTalk(bot(first),false,{items:[]}).say,"'3번 빼줘'처럼 말로 고칠 수 있어요.");
  const edited=raniTalk(bot(act({action:"plan_remove",numbers:[3]},draft,items)),false,{items:[]});
  assert.equal(edited.say,"마음에 안 들면 되돌릴 수 있어요.");
  assert.deepEqual(edited.actions.map(x=>[x.label,x.ask]),[["되돌리기","되돌리기"]]);
  assert.equal(understand(edited.actions[0].ask,draft).action,"plan_undo");
});
test("화면: 초안을 다음 말과 함께 보내고, 식당과 숙소를 표시하고, 문구가 동작과 맞다",()=>{
  const src=readFileSync("apps/web/src/features/assistant.js","utf8");
  assert.match(src,/\.\.\.draftOf\(this\.state\.messages\)/);
  // 줄마다 번호, 분류, 식사·숙소 표시가 있고, 지금 고칠 수 있는 초안에만 빼기 버튼이 있다. 버튼은 "N번 빼줘"를 보낸다.
  // v5.0.17: 줄마다 시각을 함께 넘긴다.
  assert.match(src,/this\.stop\(x, m\.plan === shownDraft\(s\.messages\) && !s\.busy, /);
  assert.match(src,/role && h\("span", \{ className: "ai-role" \}, \[t\(role\), time\]/);
  assert.match(src,/editable && btn\(icon\("x", 16\), \(\) => this\.send\(null, x\.order \+ "번 빼줘"/);
  assert.deepEqual(understand("7번 빼줘",draft),{action:"plan_remove",numbers:[7]});
  assert.ok(!readFileSync("apps/web/src/shared/rani.css","utf8").includes("!important"));
  // 영업시간을 모르는 곳이 있을 수 있어 확인하라고 안내한다. 초안에 없는 이동 시간은 말하지 않는다.
  assert.ok(src.includes("영업시간과 휴무일은 방문 전에 확인해 주세요."));
  assert.ok(!src.includes("이동 시간은 어림한 값이에요."));
  // 고친 일정은 새로 붙이지 않고 보여 준 초안을 그 자리에서 바꾼다. 빼기 버튼을 누르면 보던 자리에 둔다.
  assert.match(src,/i === at \? \{ \.\.\.m, plan: a\.plan \}/);
  assert.match(src,/if \(stay\) this\.follow\.away = true;/);
  // 한 곳도 넣지 못한 초안도 못 넣은 이유는 보여 준다.
  assert.match(src,/!m\.plan\?\.stops\?\.length && \(m\.plan\?\.notices \|\| \[\]\)\.flat\(\)\.length > 0/);
  // 알아듣는 부분과 실행하는 부분이 나뉘어 있다.
  const edit=readFileSync("apps/api/src/modules/plans/edit.js","utf8");
  assert.match(edit,/export function understand\(/);
  assert.match(edit,/export function act\(/);
  assert.match(readFileSync("apps/api/src/modules/assistant/index.js","utf8"),/const action = understand\(q, draft, /);
});
test("실행: 종류와 일차로 빼고 남긴다",()=>{
  const all=first.stops,by=k=>all.filter(x=>x.kind===k).length;
  const noStay=act(understand("숙소 빼줘",draft),draft,items);
  assert.equal(noStay.stops.length,all.length-by("stay"));
  assert.ok(noStay.removed.every(x=>all[x.no-1].kind==="stay"));
  const day2=act(understand("2일차 빼줘",draft),draft,items);
  assert.deepEqual(ids(day2),all.filter(x=>x.day===1).map(x=>x.id));
  assert.equal(day2.days.length,2);
  const lunch2=act(understand("2일차 점심은 빼줘",draft),draft,items);
  assert.equal(lunch2.stops.length,all.length-all.filter(x=>x.day===2&&x.kind==="lunch").length);
  const onlyStay=act(understand("숙소만 남겨줘",draft),draft,items);
  assert.ok(onlyStay.stops.length>0&&onlyStay.stops.every(x=>x.kind==="stay"));
  // 없는 일차, 없는 종류, 모두 빼기는 고치지 않고 되묻는다.
  assert.equal(act({action:"plan_remove",day:5},draft,items).ask.edit.say,"{끝}일차까지 있어요.");
  assert.equal(act({action:"plan_remove",kinds:["brunch"]},draft,items).ask.edit.say,"어떻게 바꿀까요?");
  assert.equal(act(understand("다 빼줘",draft),draft,items).ask.edit.say,"모두 빼면 일정이 비어요.");
  assert.equal(act(understand("일정 지워줘",draft),draft,items).ask.edit.say,"모두 빼면 일정이 비어요.");
  const noBreakfast=act({action:"plan_remove",kinds:["breakfast"]},readDraft(sent(noStay),items),items);
  assert.ok(noBreakfast.stops||noBreakfast.ask);
  // 번호와 함께 말한 일차나 종류가 그 번호와 다르면 고치지 않고 되묻는다.
  const stayNo=all.find(x=>x.kind==="stay").order,day2No=all.find(x=>x.day===2).order,visitNo=all.find(x=>x.kind==="visit"&&x.day===1).order;
  for(const q of [`2일차 ${visitNo}번 빼줘`,`${visitNo}번 숙소 빼줘`,`${visitNo}번 점심 빼줘`,`1일차 ${day2No}번만 남겨줘`])
    assert.equal(act(understand(q,draft),draft,items).ask?.edit.say,"번호와 맞지 않아요. 번호만 말해 주세요.",q);
  // 맞으면 그대로 고친다.
  assert.deepEqual(act(understand(`2일차 ${day2No}번 빼줘`,draft),draft,items).removed.map(x=>x.no),[day2No]);
  assert.deepEqual(act(understand(`${stayNo}번 숙소 빼줘`,draft),draft,items).removed.map(x=>x.no),[stayNo]);
  assert.equal(act({action:"plan_remove",numbers:[visitNo],kinds:"stay"},draft,items).ask.edit.say,"번호와 맞지 않아요. 번호만 말해 주세요.");
  // 범위는 끝과 끝 사이를 모두 뺀다.
  assert.deepEqual(act(understand("1번부터 5번까지 빼줘",draft),draft,items).removed.map(x=>x.no),[1,2,3,4,5]);
});
test("도우미: 초안이 떠 있어도 고치는 말이 아니면 AI에게 가고, 초안은 그대로 둔다",async t=>{
  const usual=globalThis.fetch;let calls=0;
  process.env.EMBEDDING_API_URL="http://ai.test";
  globalThis.fetch=async()=>{calls++;return {ok:true,status:200,json:async()=>({type:"chat",answer:"말해 줘서 고마워요. 자살예방 상담전화 109로도 도움을 받을 수 있어요.",results:[]})};};
  t.after(()=>{globalThis.fetch=usual;process.env.EMBEDDING_API_URL="";});
  const say=async(q,context)=>{const out=[];await answer(q,new AbortController().signal,x=>out.push(x),"ko",{q,tags:[],hidden:[],context});return out.find(x=>x.type==="resources");};
  const made=(await say("경주 당일치기 일정 짜줘",{})).plan,context={draft:sent(made)};
  assert.ok(made.stops.length>2);
  // 고치는 말처럼 들리는 낱말(많다, 빡빡, 처음부터, 지워, 빼)이 있어도 다른 말이 섞였으면 AI가 판단한다.
  for(const q of ["요즘 힘든 일이 너무 많아서 다 내려놓고 싶어","사는 게 너무 빡빡해서 이제 그만하고 싶어","처음부터 다시 태어나고 싶어 너무 지쳤어","다 지워버리고 싶어","내 인생에서 나를 빼줘","1번 보니까 이제 다 놓고 싶어"]){
    calls=0;
    const r=await say(q,context);
    assert.deepEqual([r.talk,r.plan,calls],["chat",null,1],q);
  }
  // 고치는 말만으로 된 문장은 AI를 부르지 않고 고친다.
  calls=0;
  assert.equal((await say("1번 빼줘",context)).plan.edited,true);
  assert.equal(calls,0);
});

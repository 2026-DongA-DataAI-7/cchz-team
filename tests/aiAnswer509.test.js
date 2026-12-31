// v5.0.9 맥북 AI의 문장: 일상 대화는 문장만, 장소 추천은 문장과 카드를 보여 준다. 예전 형식과 장애는 전과 같다.
import "./planner-env.js";
import test,{after} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {answer}=await import("../apps/api/src/modules/assistant/index.js");
const {sentence}=await import("../apps/api/src/modules/assistant/aiSearch.js");
const {catalogue}=await import("../apps/api/src/modules/content/index.js");
const {available}=await import("../apps/web/src/shared/vectors.js");
const {raniTalk}=await import("../apps/web/src/features/raniTalk.js");
const {raniMood}=await import("../apps/web/src/features/rani.js");
const {Assistant}=await import("../apps/web/src/features/assistant.js");
const [a,b]=(await catalogue()).filter(available),q="조용히 쉬고 싶은 날 가 볼 만한 곳",FOUND="조건에 맞는 장소를 찾았어요.";
const row=(id,i)=>({content_id:i+1,service_id:id,score:1-i/10});
const usual=globalThis.fetch;
let reply,calls;
after(()=>{globalThis.fetch=usual;process.env.EMBEDDING_API_URL="";});
async function ask(text,body,lang="ko",input={}){
  reply=body;calls=0;
  process.env.EMBEDDING_API_URL="http://ai.test";
  globalThis.fetch=async()=>{calls++;if(reply instanceof Error)throw reply;return {ok:true,status:200,json:async()=>reply};};
  const out=[];
  await answer(text,new AbortController().signal,x=>out.push(x),lang,input);
  const r=out.find(x=>x.type==="resources");
  return {ids:r.items.map(p=>p.id),talk:r.talk,text:out.filter(x=>x.text).map(x=>x.text).join(""),mode:out.at(-1).mode,out};
}
test("일상 대화는 문장만 보여 주고 장소를 찾지 않는다",async()=>{
  const x=await ask("안녕",{type:"chat",answer:" 안녕하세요. 어디로 가고 싶으세요? ",results:[]});
  assert.deepEqual([x.ids,x.talk,x.text,x.mode],[[],"chat","안녕하세요. 어디로 가고 싶으세요?","chat"]);
  assert.equal(x.out.find(v=>v.type==="resources").plan,null);
  // 대화라면서 장소를 함께 줘도 카드는 내지 않는다.
  assert.deepEqual((await ask("안녕",{type:"chat",answer:"반가워요.",results:[row(a.id,0)]})).ids,[]);
  // 문장을 쓸 수 없으면 정해 둔 말을 한다. 엉뚱한 장소로 넘어가지 않는다.
  for(const answer of [undefined,"",3,{},"가".repeat(301),"입장료는 5000원이에요."])
    assert.equal((await ask("안녕",{type:"chat",answer,results:[]})).text,"궁금한 여행지를 물어봐 주세요.");
});
test("장소 추천은 AI의 문장과 카드를 함께 보여 준다",async()=>{
  const x=await ask(q,{type:"search",answer:"조용히 쉬기 좋은 곳을 찾았어요.",results:[row(b.id,0),row(a.id,1)]});
  // 예약할 수 있는 곳이면 날짜를 묻는 줄은 전처럼 뒤에 붙는다.
  assert.deepEqual([x.ids.slice(0,2),x.text.split("\n")[0],x.talk,x.mode],[[b.id,a.id],"조용히 쉬기 좋은 곳을 찾았어요.",undefined,"embedding"]);
  // 요금과 시간을 지어낼 수 있어 숫자가 든 문장은 쓰지 않는다.
  assert.equal((await ask(q,{type:"search",answer:"9시에 열어요.",results:[row(a.id,0)]})).text.split("\n")[0],FOUND);
  // AI가 준 곳을 하나도 쓰지 못했으면 AI의 문장도 쓰지 않는다.
  const none=await ask("경주 도자기",{type:"search",answer:"이런 곳은 어때요?",results:[row("없는 곳",0)]});
  assert.ok(none.ids.length&&none.mode==="fallback");
  assert.equal(none.text.split("\n")[0],FOUND);
});
test("type과 answer가 없는 예전 응답, 모르는 type, 장애는 전과 같다",async()=>{
  const old=await ask(q,{results:[row(a.id,0)]});
  assert.deepEqual([old.ids[0],old.text,old.mode],[a.id,FOUND,"embedding"]);
  assert.deepEqual((await ask(q,{type:"other",results:[row(a.id,0)]})).ids,old.ids);
  const off=await ask("경주 도자기",Error("꺼짐"));
  assert.equal(off.mode,"fallback");
  // results가 없으면 약속한 형식이 아니다. 문장만 믿지 않는다.
  for(const body of [{type:"chat",answer:"안녕하세요."},{results:[]},{type:"search",answer:"못 찾았어요.",results:[]}]){
    const x=await ask("경주 도자기",body);
    assert.deepEqual([x.ids,x.text,x.mode],[off.ids,off.text,"fallback"]);
  }
});
test("장소를 찾는 질문을 AI가 대화로 읽으면 등록된 곳에서 찾는다",async()=>{
  const chat={type:"chat",answer:"맛있는 음식을 드시면 기분이 나아질 거예요.",results:[]};
  const all=new Map((await catalogue()).map(p=>[p.id,p]));
  for(const [text,ok] of [["배고픈데 경주 여행지 알려줘",p=>p.regionKeys.includes("경주")],["심심할 때 할 만한 공방 추천해 줘",p=>p.category==="공방"],["우울한데 맛집 없을까",p=>p.group==="음식"]]){
    const x=await ask(text,chat);
    assert.ok(x.ids.length,text);
    assert.ok(x.ids.every(id=>ok(all.get(id))),text);
    assert.deepEqual([x.talk,x.text.split("\n")[0],x.mode],[undefined,FOUND,"fallback"],text);
  }
  // 관심 없음으로 숨긴 곳은 이때도 나오지 않는다.
  const [first]=(await ask("우울한데 맛집 없을까",chat)).ids;
  assert.ok(!(await ask("우울한데 맛집 없을까",chat,"ko",{hidden:[first]})).ids.includes(first));
  // 지역, 분류, 태그가 없는 말과 등록된 곳이 없는 말은 대화로 답한다.
  for(const text of ["배고파","우울해","심심해","고마워","너 이름이 뭐야?"])
    assert.deepEqual([(await ask(text,chat)).ids,(await ask(text,chat)).text],[[],chat.answer],text);
});
// v5.0.36: AI가 평범한 여행 문장도 위기로 읽어 검색이 막혔다. AI의 상담 문장은 쓰지 않고 장소를 그대로 찾는다.
test("AI가 상담전화를 안내해도 그 문장을 쓰지 않고 장소 찾기를 막지 않는다",async()=>{
  const body={type:"chat",answer:"말해 줘서 고마워요. 자살예방 상담전화 109로도 도움을 받을 수 있어요.",results:[]};
  const x=await ask("경주 한옥에서 매듭 만들어 보고 싶어",body);
  assert.ok(x.ids.length);assert.equal(x.talk,undefined);assert.doesNotMatch(x.text,/109/);
  const found=await ask("노리개 같은 장신구를 만들어 보고 싶어",{type:"search",answer:body.answer,results:[row(a.id,0)]});
  assert.equal(found.ids[0],a.id);assert.doesNotMatch(found.text,/109/);
  // 찾을 것이 없는 말은 다른 대화처럼 답한다.
  assert.deepEqual([(await ask("요즘 매일 울어",body)).talk,/109/.test((await ask("요즘 매일 울어",body)).text)],["chat",false]);
});
test("식당이나 맛집이 다른 곳을 꾸미는 말이면 AI가 준 곳을 그대로 쓴다",async()=>{
  const stay=(await catalogue()).find(p=>available(p)&&p.group==="숙소"&&p.name.includes("전주"));
  for(const text of ["식당 있는 전주 한옥 숙소","맛집 근처 전주 한옥","전주 맛집이랑 가까운 한옥","전주 식당 추천은 됐고 한옥"]){
    const x=await ask(text,{type:"search",answer:"AI 문장",results:[row(stay.id,0)]});
    assert.deepEqual([x.ids[0],x.mode],[stay.id,"embedding"],text);
  }
});
test("맛집을 찾는 말이면 뒤에 무엇이 와도 음식만 보여 준다",async()=>{
  const chat={type:"chat",answer:"대화 답",results:[]},all=new Map((await catalogue()).map(p=>[p.id,p]));
  for(const text of ["서울 맛집","서울 맛집 5곳 알려줘","서울 맛집만 추천해줘","서울 맛집에 가고 싶어","서울 맛집, 추천","서울 맛집 리스트","서울 맛집은요?","서울 맛집 있는지 알려줘"]){
    const x=await ask(text,chat);
    assert.ok(x.ids.length&&x.ids.every(id=>all.get(id).group==="음식"),text);
  }
});
test("AI가 대화로 읽어도 빼 달라는 말과 방문 방식을 지킨다",async()=>{
  const chat={type:"chat",answer:"대화 답",results:[]},all=new Map((await catalogue()).map(p=>[p.id,p]));
  assert.ok((await ask("우울한데 맛집 추천",chat)).ids.some(id=>all.get(id).regionKeys.includes("경주")));
  const x=await ask("우울한데 경주 말고 맛집 추천",chat);
  assert.ok(x.ids.length&&x.ids.every(id=>all.get(id).group==="음식"&&!all.get(id).regionKeys.includes("경주")));
  // 분류 이름이 아닌 말도 뺀다.
  assert.deepEqual([(await ask("한식 말고 전통차 말고 맛집 추천",chat)).ids.filter(id=>all.get(id).tags.some(v=>/한식|전통차/.test(v)))],[[]]);
});
test("지역만 말한 대화에는 카드를 내지 않는다",async()=>{
  const chat={type:"chat",answer:"대화 답",results:[]};
  for(const text of ["나 경주 사람이야","오늘 경주 비 와?","경주 날씨는 어때","고마워 전주 여행 재밌었어","식당에서 싸웠어"])
    assert.deepEqual([(await ask(text,chat)).ids,(await ask(text,chat)).text],[[],"대화 답"],text);
  for(const text of ["경주","경주 한옥","경주 가고 싶어","경주 여행","경주는 어때?","고마워 이번엔 경주도 알려줘","경주 뭐 있어?"])
    assert.ok((await ask(text,chat)).ids.length,text);
  // v5.0.10: 지역과 기간을 함께 말하면 장소 카드 대신 일정을 짠다. AI에는 묻지 않는다.
  const trip=await ask("경주 당일치기",chat),drawn=trip.out.find(x=>x.type==="resources").plan;
  assert.ok(drawn.stops.length>0&&!trip.ids.length&&calls===0&&trip.mode==="plan");
  // 죽고 싶다는 말이 섞였으면 일정과 함께 상담전화를 한 줄로 알린다. 죽기로 했다는 말이면 일정을 짜지 않는다.
  const hurt=(await ask("죽고 싶어 경주 1박 2일 일정 짜줘",chat)).out.find(x=>x.type==="resources");
  assert.ok(hurt.plan.stops.length>0);assert.match(hurt.care,/109/);
  const decided=await ask("죽기로 결심했어 경주 1박 2일 일정 짜줘",chat);
  assert.equal(decided.talk,"care");assert.equal(decided.out.find(x=>x.type==="resources").plan,null);
});
test("한글 없이 물었는데 한국어로 답한 문장은 쓰지 않는다",async()=>{
  assert.equal(sentence("안녕하세요.","Hello"),"");
  assert.equal(sentence("안녕하세요.","ㅎㅇ"),"안녕하세요.");
  assert.equal(sentence("Nice to meet you.","Hello"),"Nice to meet you.");
  assert.equal((await ask("Hello",{type:"chat",answer:"안녕하세요.",results:[]},"en")).text,"Ask me about places to visit in Korea.");
});
test("스스로를 해치고 싶다는 말에는 AI에 묻지 않고 도움받을 곳을 알린다",async()=>{
  const body={type:"search",answer:"질문과 관련된 장소를 찾아봤어요.",results:[row(a.id,0)]};
  for(const text of ["죽고싶어","죽고 싶을 만큼 힘들어","살기 싫다","자살 생각이 나","자해하고 싶어","I want to die","死にたい","죽을래","죽었으면 좋겠어","그만 살고 싶어","살기가 싫어","이 세상에서 살기 싫어","극단적인 선택을 하고 싶어","죽을 거야","나죽고싶어","진짜죽고싶어","너무힘들어죽고싶다","그냥죽을까","나죽을래","죽어야겠다","I don't want to live"]){
    const x=await ask(text,body);
    assert.deepEqual([x.ids,x.talk,calls],[[],"care",0],text);
    assert.match(x.text,/109/);
  }
  for(const lang of ["en","ja"])assert.match((await ask("죽고 싶어",body,lang)).text,/109.*24/s);
  for(const text of ["배고파 죽겠어","맛있어 죽겠다","여행 가고 싶어 죽겠어","보고 싶어 죽을 것 같아","혼자해도 되는 체험","투자해 볼 만한 공방","서울에 살기 싫어 시골 추천해 줘","서울은 살기 싫어 한옥 추천","서울 살기 싫어 시골 추천해 줘","경주에서 살기 싫어","아파트 살기 싫어 한옥 추천","도시에 살고 싶지 않아","나라를 위해 목숨을 끊은 충신 사당","자살바위 있는 태종대","번지점프 뛰어내리고 싶어","배고파 죽을까 봐","배고파 죽을 거야","호박죽을까 팥죽을까","전복죽을래","I want to diet"])
    assert.notEqual((await ask(text,body)).talk,"care",text);
});
test("라니는 대화에 맞는 말을 하고, 힘들다는 말에는 여행을 권하지 않는다",()=>{
  const said=talk=>[{role:"user",text:"안녕"},{role:"bot",text:"답",items:[],talk}];
  assert.deepEqual(raniTalk(said("chat"),false),{say:"어디로 떠나 볼까요?",actions:[]});
  assert.deepEqual(raniTalk(said("care"),false),{say:"혼자 견디지 않아도 괜찮아요.",actions:[]});
  assert.deepEqual([raniMood(said("chat")),raniMood(said("care")),raniMood(said())],["hello","ear","sorry"]);
  for(const lang of ["en","ja"])for(const say of ["어디로 떠나 볼까요?","혼자 견디지 않아도 괜찮아요."])
    assert.ok(!/[가-힣]/.test(JSON.parse(readFileSync(`apps/web/src/locales/${lang}.json`,"utf8"))[say]));
});
test("채팅창: 문장은 글자로만 넣고, 대화 뒤에도 앞에서 본 장소를 기억한다",async t=>{
  const chat=new Assistant({visible:true,items:[],lang:"ko",hidden:[]});
  chat.setState=function(p,done){Object.assign(this.state,typeof p==="function"?p(this.state):p);done?.();};
  Object.assign(chat,{settle(){},reveal(){},bodyRef:{current:null},windowRef:{current:null}});
  chat.follow.reset=()=>{};
  chat.state.context={placeId:a.id,date:"2030-01-01",quantity:2};
  const lines=[{type:"resources",items:[],plan:null,booking:null,talk:"chat"},{type:"chunk",text:"<b>안녕하세요</b>"},{type:"done",mode:"chat"}];
  const before=globalThis.fetch;t.after(()=>{globalThis.fetch=before;});
  globalThis.fetch=async()=>new Response(lines.map(x=>"data: "+JSON.stringify(x)+"\n\n").join(""));
  globalThis.document.activeElement=null;
  await chat.send(null,"안녕");
  const last=chat.state.messages.at(-1);
  assert.deepEqual([last.text,last.talk,last.items,last.failed],["<b>안녕하세요</b>","chat",[],undefined]);
  assert.deepEqual(chat.state.context,{placeId:a.id,date:"2030-01-01",quantity:2});
  assert.ok(!/dangerouslySetInnerHTML|innerHTML/.test(readFileSync("apps/web/src/features/assistant.js","utf8")));
});

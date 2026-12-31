// v5.0.37: "더 없어?", "서울은?"처럼 앞 질문에 이어 묻는 말을 알아듣는다.
import "./planner-env.js";
import test,{after} from "node:test";
import assert from "node:assert/strict";
const {answer}=await import("../apps/api/src/modules/assistant/index.js");
const {followUp}=await import("../apps/api/src/modules/assistant/follow.js");
const {metadata,catalogue}=await import("../apps/api/src/modules/content/index.js");
const {asksMore}=await import("../apps/web/src/shared/followUp.js");
const {raniTalk}=await import("../apps/web/src/features/raniTalk.js");
const usual=globalThis.fetch,meta=await metadata();
after(()=>{globalThis.fetch=usual;process.env.EMBEDDING_API_URL="";});
const POT="직접 도자기를 만들 수 있는 공방을 추천해 줘.";
const resolve=(said,q=POT,more={})=>followUp(said,{q,seen:["a"],...more},meta);
// 화면처럼 앞 답의 asked를 다음 질문과 함께 보낸다.
function talk(body){
  const sent=[];let context={};
  process.env.EMBEDDING_API_URL=body?"http://ai.test":"";
  globalThis.fetch=async(url,o)=>{const b=JSON.parse(o.body);sent.push(b);return {ok:true,status:200,json:async()=>typeof body==="function"?body(b):body};};
  return {sent,async ask(q,input={},lang="ko"){
    const out=[];await answer(q,new AbortController().signal,x=>out.push(x),lang,{...input,context});
    const r=out.find(x=>x.type==="resources");
    if(!r.talk)context={...r.booking,asked:r.asked};
    return {r,ids:r.items.map(p=>p.id),text:out.filter(x=>x.text).map(x=>x.text).join("")};
  }};
}
test("더 달라는 말과 새 질문을 가른다",()=>{
  for(const q of ["더없어?","더 추천해주라고","또 없어?","다른 데는?","다른 공방 없어?","공방 더 없어?","3곳 더 추천해 줘","여기 말고는?","또 다른 곳은 없어?","anything else?","他には?"])assert.equal(asksMore(q,POT),true,q);
  for(const q of ["서울은?","다른 양조장은?","더워","더 모먼트 알려 줘","경주 한옥 추천해 줘","다른 사람이랑 가기 좋은 곳","고마워"])assert.equal(asksMore(q,POT),false,q);
});
test("조건만 바꾼 말은 앞 질문에 이어 온전한 질문이 된다",()=>{
  assert.equal(resolve("서울은?").q,"서울 "+POT);
  assert.equal(resolve("서울은?","경주 근처 공방 찾아줘").q,"서울 공방 찾아줘");
  assert.equal(resolve("그럼 부산은 어때?","경주에서 도자기 만들 수 있는 곳").q,"부산 도자기 만들 수 있는 곳");
  assert.equal(resolve("양조장은?","경주 근처 공방 찾아줘").q,"경주 양조장 추천해 줘");
  assert.equal(resolve("더 조용한 데 없어?","경주 한옥 추천해 줘").q,"조용한 경주 한옥 추천해 줘");
  assert.equal(resolve("What about Seoul?","Find a pottery workshop in Gyeongju").q,"서울 Find a pottery workshop");
  assert.deepEqual(resolve("좀 더 싼 데"),{price:true});
  // 지역을 옮기면 본 곳을 잊고, 그 지역에서 더 달라고 하면 기억한다.
  assert.deepEqual([resolve("서울은?").seen,resolve("서울 다른 데는?").seen,resolve("다른 지역은?","경주 공방 추천해 줘").seen],[[],["a"],["a"]]);
  assert.deepEqual(resolve("다른 지역은?","경주 공방 추천해 줘").away,["경주"]);
  assert.deepEqual(resolve("다른 지역은?","공방 추천해 줘",{away:["경주"]}).away,["경주"]);
  for(const x of ["맛집은?","식당은?","체험은?","절은?","카페는?"])assert.equal(resolve(x,"전주 한옥 추천해 줘").q,"전주 "+x.slice(0,-2)+" 추천해 줘");
  // 새 질문과 이을 것이 없는 말은 그대로 둔다.
  for(const q of ["서울 추천해 줘","서울 한옥 추천해 줘","너는?","오늘은?","안녕"])assert.equal(resolve(q),null,q);
  for(const bad of [undefined,null,{},{q:""},{q:3},{q:"a".repeat(1001)}])assert.equal(followUp("더 없어?",bad,meta),null);
});
test("더 없어라고 하면 같은 질문으로 다시 찾고 보여 준 곳은 뺀다. 다 봤으면 억지로 채우지 않는다",async()=>{
  const c=talk(),seen=new Set();
  let x=await c.ask("도자기 공방 추천해 줘");
  const first=x.ids.length;assert.ok(first);
  for(let i=0;x.ids.length&&i<20;i++){
    for(const p of x.r.items){assert.ok(!seen.has(p.id),"두 번 나온 곳이 없다");seen.add(p.id);assert.match(JSON.stringify([p.name,p.category,p.tags,p.description]),/도자기|도예|공방/);}
    x=await c.ask(i%2?"더 추천해주라고":"더없어?");
    if(x.ids.length)assert.match(x.text,/이어서 찾은 곳/);
  }
  assert.equal(x.ids.length,0);assert.match(x.text,/더 찾은 곳이 없어요/);
});
test("AI에는 앞 질문을 온전히 보내고, 본 만큼 넉넉히 받는다",async()=>{
  const all=(await catalogue()).map(p=>({service_id:p.id,content_id:p.contentId??p.id}));
  const c=talk({type:"search",risk:"none",answer:"골라 봤어요.",results:[]});
  const a=await c.ask("도자기 공방 추천해 줘");
  await c.ask("더없어?");await c.ask("서울은?");
  assert.deepEqual(c.sent.map(x=>x.query),["도자기 공방 추천해 줘","도자기 공방 추천해 줘","서울 도자기 공방 추천해 줘"]);
  assert.ok(all.length&&a.ids.length);assert.ok(c.sent.every(x=>x.k<=30));
});
test("AI가 다른 공방까지 채워 주어도 이어 물을 때는 앞 질문의 도자기만 보여 준다 (v5.0.38)",async()=>{
  const all=(await catalogue()).filter(p=>p.category==="공방"),pots=all.filter(p=>p.tags.includes("도자기"));
  assert.ok(pots.length&&all.length>pots.length,"도자기와 다른 공방이 모두 있다");
  // 도자기를 먼저, 나머지를 뒤에 준다. 실제 AI가 그렇게 답했다.
  const rows=[...pots,...all.filter(p=>!pots.includes(p))].map((p,i)=>({service_id:p.id,content_id:i+1,score:.5}));
  const c=talk(b=>({type:"search",risk:"none",answer:"골라 봤어요.",results:rows.slice(0,b.k)}));
  let x=await c.ask("도자기 공방 추천해 줘");
  assert.ok(x.ids.includes(pots[0].id));
  for(let i=0;i<10&&x.ids.length;i++){
    x=await c.ask("더없어?");
    for(const p of x.r.items)assert.match(JSON.stringify([p.name,p.tags,p.description]),/도자기/,p.name);
  }
  assert.equal(x.ids.length,0);assert.match(x.text,/더 찾은 곳이 없어요/);
  const y=await talk(b=>({type:"search",risk:"none",answer:"골라 봤어요.",results:rows.slice(0,b.k)}));
  await y.ask("도자기 공방 추천해 줘");
  assert.ok((await y.ask("전주는?")).r.items.every(p=>/도자기/.test(JSON.stringify([p.name,p.tags,p.description]))),"전주에는 한지 공방뿐이다");
});
test("서울은이라고 하면 그 지역에서 찾고 날짜와 인원은 이어 쓴다",async()=>{
  const c=talk();
  await c.ask("내일 경주 공방 2명");
  const x=await c.ask("서울은?");
  assert.ok(x.r.items.every(p=>p.region.includes("서울")||p.region==="서울"));
  assert.equal(x.r.booking.quantity,2);assert.ok(x.r.booking.date);
});
test("다른 지역은이라고 하면 앞에서 물은 지역을 뺀다. 못 알아들은 말은 앞 질문을 지우지 않는다",async()=>{
  const c=talk();
  const a=await c.ask("경주 공방 추천해 줘");assert.ok(a.ids.length);
  assert.equal((await c.ask("고마워")).r.asked.q,"경주 공방 추천해 줘");
  const b=await c.ask("다른 지역은?");
  assert.ok(b.ids.length);assert.ok(b.r.items.every(p=>p.region!=="경주"));
  // 이어서 더 달라고 해도 뺀 지역은 돌아오지 않는다.
  for(const q of ["더 없어?","다른 지역은?"])assert.ok((await c.ask(q)).r.items.every(p=>p.region!=="경주"),q);
});
test("앞에서 물은 것이 없거나 일정을 되묻는 중이면 잇지 않는다",async()=>{
  const c=talk({type:"chat",risk:"concern",answer:"많이 힘드셨겠어요.",results:[]});
  assert.match((await c.ask("더없어?")).text,/가고 싶은 곳을 알려 주세요/);
  const out=[];await answer("서울은?",new AbortController().signal,x=>out.push(x),"ko",{context:{trip:"여행 일정 짜 줘",asked:{q:POT,seen:[]}}});
  assert.ok(out[0].plan,"일정의 지역으로 읽는다");
});
test("라니의 버튼도 이어 읽은 온전한 질문으로 만든다",()=>{
  const place=(id,region)=>({id,name:id,region,regionKeys:[region],category:"관광지",group:"관광지",tags:[]});
  const items=[place("a","경주"),place("b","서울")];
  const {actions}=raniTalk([{role:"user",text:"더없어?",ask:"더없어?",opts:{}},{role:"bot",text:"답",items,asked:{q:POT,seen:["a","b"],tags:[]}}],false,{items});
  assert.ok(actions.length);assert.ok(actions.every(x=>x.ask===POT));
});

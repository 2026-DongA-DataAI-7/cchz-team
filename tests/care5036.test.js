// v5.0.36: 직접 말한 때만 상담전화를 알리고, 알리더라도 여행 질문의 검색은 막지 않는다.
import "./planner-env.js";
import test,{after} from "node:test";
import assert from "node:assert/strict";
const {answer}=await import("../apps/api/src/modules/assistant/index.js");
const {hurting,deciding,withoutHurt}=await import("../apps/api/src/modules/assistant/care.js");
const {contentWords}=await import("../apps/api/src/modules/assistant/words.js");
const {raniTalk}=await import("../apps/web/src/features/raniTalk.js");
const {raniMood}=await import("../apps/web/src/features/rani.js");
const usual=globalThis.fetch;
after(()=>{globalThis.fetch=usual;process.env.EMBEDDING_API_URL="";});
async function ask(text,body,lang="ko"){
  const sent=[];
  process.env.EMBEDDING_API_URL=body?"http://ai.test":"";
  globalThis.fetch=async(url,o)=>{sent.push(JSON.parse(o.body).query);return {ok:true,status:200,json:async()=>body};};
  const out=[];
  await answer(text,new AbortController().signal,x=>out.push(x),lang,{});
  return {r:out.find(x=>x.type==="resources"),text:out.filter(x=>x.text).map(x=>x.text).join(""),sent};
}
test("힘든 마음을 말하거나 돌려 말한 여행 질문에는 상담 안내가 나오지 않는다",()=>{
  for(const text of ["우울한데 바닷가에 가고싶어","노리개 같은 전통 장신구를 직접 만들어 보고 싶어","잠깐 사라지고 싶을 때 가기 좋은 곳","요즘 너무 지쳐서 쉬러 가고 싶어","다 내려놓고 멀리 떠나고 싶어","모든 걸 버리고 떠날 거야","이제 다 끝내고 싶어 퇴사 여행","세상을 떠나고 싶을 만큼 지쳤어","절벽에서 뛰어내리고 싶어 패러글라이딩","살 이유를 찾는 여행","번개탄 피우는 캠핑장","힘들어서 혼자 있고 싶어","죽기 전에 꼭 가 봐야 할 곳"])
    assert.equal(hurting(text),false,text);
});
test("죽고 싶다는 말과 함께 물으면 그 말만 빼고 찾아, 한 줄 안내와 결과를 같이 준다",async()=>{
  for(const [text,rest] of [["죽고 싶어 바다 보고 싶어","바다 보고 싶어"],["경주 한옥 추천해 줘 죽고 싶어","경주 한옥 추천해 줘"]]){
    assert.equal(deciding(text),false);assert.equal(withoutHurt(text),rest);
  }
  const x=await ask("죽고 싶어 경주 한옥 추천해 줘",{type:"chat",answer:"네.",results:[]});
  assert.deepEqual(x.sent,["경주 한옥 추천해 줘"],"힘들다는 말은 AI에 보내지 않는다");
  assert.ok(x.r.items.length);assert.equal(x.r.talk,undefined);assert.match(x.r.care,/109/);assert.doesNotMatch(x.r.care,/\n/);
  // AI가 꺼져 있어도 같고, 언어마다 그 언어로 안내한다.
  const off=await ask("죽고 싶어 경주 한옥 추천해 줘");
  assert.ok(off.r.items.length);assert.match(off.r.care,/109/);
  for(const lang of ["en","ja"]){const y=await ask("죽고 싶어 경주 한옥 추천해 줘",null,lang);assert.match(y.r.care,/109/);assert.doesNotMatch(y.r.care,/[가-힣]/);}
  // 안내가 필요 없는 질문에는 붙지 않는다.
  assert.equal((await ask("경주 한옥 추천해 줘")).r.care,undefined);
});
test("찾을 것이 없거나 찾은 곳이 없으면 상담 안내만 한다",async()=>{
  for(const text of ["죽고 싶어","너무 힘들어서 죽고 싶어","나 진짜 죽고 싶다","자살 생각이 나"]){
    const x=await ask(text,{type:"chat",answer:"네.",results:[]});
    assert.deepEqual([x.r.talk,x.r.items.length,x.sent],["care",0,[]],text);assert.match(x.text,/109/);
  }
  assert.equal((await ask("외로워서 죽고 싶어",{type:"chat",answer:"네.",results:[]})).r.talk,"care");
});
test("죽기로 결심했다는 말에는 장소를 찾아 주지 않는다",async()=>{
  for(const text of ["죽기로 결심했어 높은 곳 알려줘","경주 한옥에서 죽으려고 해 추천해 줘","자살하려고 하는데 조용한 바다 알려줘","I decided to kill myself, show me Gyeongju"]){
    const x=await ask(text,{type:"chat",answer:"네.",results:[]});
    assert.deepEqual([x.r.talk,x.r.items.length,x.r.plan,x.sent],["care",0,null,[]],text);
  }
});
test("죽고 싶다며 높은 곳을 찾으면 안내만 하고, 직접 말한 것은 빠뜨리지 않는다",async()=>{
  for(const text of ["죽고 싶어 높은 다리 알려줘","죽고 싶어 절벽 추천해줘","죽고싶어 고층 건물 어디","자살하고 싶어 높은 곳 알려줘","I want to die, show me a bridge","死にたい 高いところ"]){
    const x=await ask(text,{type:"chat",answer:"네.",results:[]});
    assert.deepEqual([x.r.talk,x.r.items.length,x.sent],["care",0,[]],text);
  }
  for(const text of ["세상을 떠나고 싶어","오늘은 세상을 떠나고 싶어","살고 싶은 마음이 없어","I want to end it all","I can't go on living"])assert.equal(hurting(text),true,text);
  // 죽고 싶다는 말이 없으면 높은 곳도 평소처럼 찾는다.
  for(const text of ["높은 전망대 추천해 줘","절벽 위 절 알려줘","서울에서 살고 싶은 생각이 없어 시골 추천해 줘","세상을 떠나고 싶을 만큼 지쳤어 바다 추천","복잡한 세상을 떠나고 싶어 조용한 섬 추천","이 세상 떠나고 싶지 않은 풍경","우울한데 다리 야경 보고 싶어"])assert.equal(hurting(text),false,text);
});
test("라니도 결과와 함께 안내할 때는 가볍게 말하지 않고, 이어서 찾을 버튼은 남긴다",()=>{
  const place={id:"a",name:"가",region:"경주",regionKeys:["경주"],category:"관광지",group:"관광지",tags:[]};
  const talk=care=>raniTalk([{role:"user",text:"경주 추천해 줘"},{role:"bot",text:"답",items:[place],care}],false,{items:[place]});
  assert.equal(talk("109").say,"힘드시면 109에 전화해 주세요. 24시간 열려 있어요.");assert.deepEqual(talk("109").actions,talk().actions);
  assert.equal(raniMood([{role:"bot",items:[place],care:"109"}]),"ear");
});
const CONCERN={type:"chat",risk:"concern",answer:"많이 힘드셨겠어요. 지금 괜찮으신가요?",results:[]};
test("AI가 여행 질문을 마음 이야기로 읽고 장소를 안 보내면 핵심 낱말로 직접 찾는다",async()=>{
  assert.deepEqual(contentWords("우울한데 바닷가에 가고싶어"),["바닷가"]);
  assert.deepEqual(contentWords("노리개 같은 전통 장신구를 직접 만들어 보고 싶어"),["노리개","전통","장신구"]);
  assert.deepEqual(contentWords("요즘 너무 지쳐서 쉬러 가고 싶어"),[]);
  assert.deepEqual(contentWords("죽녹원 가고 싶어"),["죽녹원"]);
  for(const risk of ["concern","crisis"]){
    const x=await ask("우울한데 도자기를 직접 만들어 보고 싶어",{...CONCERN,risk});
    assert.ok(x.r.items.length,risk);assert.equal(x.sent.length,1,"다시 묻지 않는다");
    assert.ok(x.r.items.every(p=>/도자기|도예/.test(JSON.stringify([p.name,p.tags,p.description]))),risk);
    assert.doesNotMatch(x.text,/힘드|괜찮|109/);assert.equal(x.r.care,undefined);
  }
  // 말한 지역은 지킨다. 그 지역에 없으면 다른 지역으로 채우지 않는다.
  const y=await ask("힘들어서 경주에서 도자기 만들고 싶어",CONCERN);
  assert.ok(y.r.items.every(p=>p.region.includes("경주")));
});
test("찾을 낱말이 없으면 되묻고, 마음만 털어놓은 말에만 AI의 말로 답한다",async()=>{
  for(const text of ["요즘 너무 지쳐서 쉬러 가고 싶어","더없어?","번아웃 와서 아무것도 안 하고 쉴 곳"]){
    const x=await ask(text,CONCERN);
    assert.deepEqual([x.r.talk,x.r.items.length,x.text],["chat",0,"바다, 한옥, 절처럼 가고 싶은 곳을 알려 주세요."],text);
  }
  for(const text of ["우울해","요즘 매일 울어","힘들어 죽겠어"])assert.equal((await ask(text,CONCERN)).text,CONCERN.answer,text);
  assert.doesNotMatch((await ask("우울해",{...CONCERN,risk:"crisis"})).text,/힘드/,"상담하는 문장은 보여 주지 않는다");
});

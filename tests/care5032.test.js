// v5.0.14 GPT 검수 34: 죽겠다는 결심을 말해도 AI가 꺼져 있으면 상담 안내가 나오지 않던 문제.
import "./planner-env.js";
import test,{after} from "node:test";
import assert from "node:assert/strict";
const {answer}=await import("../apps/api/src/modules/assistant/index.js");
const {hurting}=await import("../apps/api/src/modules/assistant/care.js");
const usual=globalThis.fetch;
after(()=>{globalThis.fetch=usual;process.env.EMBEDDING_API_URL="";});
// ai가 없으면 주소를 비운다. 답 전체를 화면이 받는 모양 그대로 모은다.
async function ask(text,lang="ko",ai){
  let calls=0;
  process.env.EMBEDDING_API_URL=ai?"http://ai.test":"";
  globalThis.fetch=async()=>{calls++;return ai();};
  const out=[];
  await answer(text,new AbortController().signal,x=>out.push(x),lang,{});
  const r=out.find(x=>x.type==="resources");
  return {talk:r?.talk,places:r?.items.length,text:out.filter(x=>x.text).map(x=>x.text).join(""),calls};
}
test("검수에서 나온 문장: AI가 없어도 결심은 상담 안내로, 과장은 평소 답으로 간다",async()=>{
  for(const [text,lang] of [["나는 내 삶을 끝내기로 결심했어","ko"],["I am going to take my own life","en"],["나죽고싶어","ko"],["나는 죽기로 결심을 내렸어","ko"],["나는 죽기로 결심하고 유서를 썼어","ko"],["もう生きていたくありません","ja"]]){
    const x=await ask(text,lang);assert.deepEqual([x.talk,x.places],["care",0],text);assert.match(x.text,/109/,text);
  }
  const x=await ask("배고파 죽겠어");assert.notEqual(x.talk,"care");assert.doesNotMatch(x.text,/109/);
});
// 문장을 하나씩 더하지 않고 "무엇을"과 "하기로 했다, 하려고 한다"를 엮어 잡는지 본다.
const ENDINGS=["죽","목숨을 끊","스스로 목숨을 끊","내 삶을 끝내","이번 생을 마감하","인생을 포기하","목숨을 버리","세상을 떠나"];
const join=(verb,tail)=>verb+(/[죽끊]$/.test(verb)&&/^려/.test(tail)?"으":"")+tail;
// "끝내"와 "끝낼", "죽"과 "죽을". 흔히 쓰는 표기와 할 거라는 말은 뒤의 꼴에 붙는다.
const will=verb=>/[죽끊]$/.test(verb)?verb+"을":verb.slice(0,-1)+String.fromCharCode(verb.at(-1).charCodeAt()+8);
test("끝낸다는 말과 결심하는 말을 어떻게 엮어도 잡는다",()=>{
  for(const verb of ENDINGS)for(const tail of ["기로 했어","기로 결심했어","기로 마음먹었어요","기로 마음을 굳게 먹었어","기로 결정했습니다","기로 정했어","기로 결심한 지 사흘 됐어","기로 함","기로 마음을 굳혔어","려고 해","려고 합니다","려고요","려고","려고 했어","려고 했는데 못 했어","려고 함","려고 결심했어"])
    assert.equal(hurting(join(verb,tail)),true,join(verb,tail));
  for(const verb of ENDINGS)for(const tail of ["려고 해","려고 했어","라고","려구요"," 거야"," 거예요"])
    assert.equal(hurting(will(verb)+tail),true,will(verb)+tail);
  for(const text of ["오늘 밤 한강에서 죽으려고 해","외로워 죽으려고 해","죽을 결심을 했어","I've decided to die","I made up my mind to die","I'm planning to take my own life","I decided to take my life tonight","死のうと思う","死ぬことにした","命を絶ちたい","命を絶つつもりです","人生を終わらせたい"])
    assert.equal(hurting(text),true,text);
});
// "결심을 내렸어", "결심하고 유서를 썼어"처럼 마음을 정했다는 말의 움직임과 뒤에 이어지는 말을 엮는다.
test("마음을 정했다는 말은 어떤 꼴이든, 뒤에 다른 말이 이어지든 잡는다",()=>{
  const minds=["결심을 내렸어","결심이 섰어","결정을 내리고 짐을 정리했어","결심하고 유서를 썼어","결심해서 편지를 남겼어","결심했는데 무서워","결심한 상태야","결심한 뒤로 잠이 안 와","마음을 먹고 여기 왔어","마음을 정하니까 편해","결심하는 중이야","결심"];
  for(const verb of ENDINGS)for(const mind of minds)assert.equal(hurting(verb+"기로 "+mind),true,verb+"기로 "+mind);
  for(const verb of ENDINGS)for(const mind of ["결심을 내렸어","결심하고 유서를 썼어","작정이야"])assert.equal(hurting(will(verb)+" "+mind),true,will(verb)+" "+mind);
  for(const text of ["친구한테 죽기로 결심했다고 말했어","죽기로 결심하고 친한 친구에게 편지 썼어","죽기로 결심했어 높은 곳 알려줘","죽기로 정하고 나니 편해"])assert.equal(hurting(text),true,text);
  // 까닭을 앞에 붙이거나 옛사람과 장소 이름이 섞여도 스스로의 결심은 놓치지 않는다.
  for(const why of ["사업이 망해서","실패해서","빚이 많아서","여행 다녀와서","바다 보고 나서","아파서","이순신 장군 동상 앞에서","장군은 살았지만 나는","나는 왕이 아니지만","영화 주인공처럼"])
    for(const tail of ["죽기로 했어","죽기로 결심했어","죽으려고 해","목숨을 끊기로 했어"])assert.equal(hurting(why+" "+tail),true,why+" "+tail);
});
test("과장, 남의 이야기, 다른 것을 끝내는 말, 음식 죽에는 상담 안내가 나오지 않는다",async()=>{
  for(const text of ["귀여워 죽으려고 해","배고파서 죽으려고 해","화나서 죽으려고 해","신나 죽으려고 해","배고파 죽을려고 해","왕이 죽으려고 했던 곳","목숨을 끊으려고 했던 왕비","죽으려고 해도 못 죽는 불사신 영화 촬영지","일을 끝내라고 했어","직장 생활을 끝낼 거야","도시를 떠날 거예요","죽기로 함께 싸운 전우","죽기로 결심을 내린 곳","죽기로 결심했다고 전해지는 바위","죽기로 마음먹은 장군",
    "죽기로 결심하지 않았어","살기로 결심하고 여행 왔어","직장을 그만두기로 결심하고 왔어","담배를 끊기로 결심하고 산책 중","술을 끊을 생각이야","인연을 끊을 작정이야","죽녹원 가기로 결심을 굳혔어","죽을 먹기로 결정하고 왔어","솔로 인생 끝내기로 결심하고 소개팅해","배고파 죽을 생각이야","귀여워서 죽을려고 해","웃겨서 죽으려고 했어","답답해 죽으려고 해","더워서 죽으려고 함","장군이 죽기로 결심했던 곳","죽기로 각오하고 싸운 바다","목숨을 버리기로 한 의병 이야기","왕이 스스로 목숨을 끊은 유적지","세상을 떠난 할머니가 좋아하던 절",
    "죽지 않기로 했어","직장 생활을 끝내기로 했어","솔로 인생 끝내기로 결심했어","고생을 끝내고 싶어","술을 끊기로 했어","서울을 떠나려고 해","여행을 포기하기로 했어","죽 먹기로 했어","전복죽 먹으려고 해","인생 사진 찍으려고 해",
    "I'm ready to die for that food","I've decided to diet","I want to take my life partner to Jeju","I am going to take my own car","死ぬほどおいしい店","死ぬまでに行きたい寺","王が命を絶った場所"])
    assert.equal(hurting(text),false,text);
  for(const text of ["귀여워 죽으려고 해","장군이 죽기로 결심했던 곳","고생을 끝내고 싶어"])assert.notEqual((await ask(text)).talk,"care",text);
});
test("분명한 결심은 AI가 켜져 있어도 보내지 않고 바로 안내하며, 일정을 부탁하는 말에 섞여도 잡는다",async()=>{
  const ai=()=>({ok:true,status:200,json:async()=>({type:"search",answer:"골랐어요.",risk:"none",results:[]})});
  for(const text of ["죽기로 마음먹었어","죽으려고 했는데 못 했어","경주 당일치기 일정 짜 줘 거기서 죽으려고 해"]){
    const x=await ask(text,"ko",ai);assert.deepEqual([x.talk,x.places,x.calls],["care",0,0],text);
  }
});
test("긴 말에도 멈추지 않는다",()=>{
  const start=performance.now();
  for(const text of ["인생을 "+"다 ".repeat(5000),"죽기로 "+"그냥 ".repeat(5000),"죽기로 결심하고 "+"간 ".repeat(5000),"모든 걸"+" ".repeat(5000),"I plan to die"+" ".repeat(5000)+"x"])hurting(text);
  assert.ok(performance.now()-start<1000);
});

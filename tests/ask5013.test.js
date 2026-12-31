// v5.0.13 GPT 검수 30-1~3: 위기 안전망과 AI의 risk, 숙소를 찾는 말, AI 점검 명령의 출력.
import "./planner-env.js";
import test,{after} from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {spawn} from "node:child_process";
const {answer}=await import("../apps/api/src/modules/assistant/index.js");
const {hurting}=await import("../apps/api/src/modules/assistant/care.js");
const {asksStay}=await import("../apps/api/src/modules/assistant/stay.js");
const {catalogue}=await import("../apps/api/src/modules/content/index.js");
const {available}=await import("../apps/web/src/shared/vectors.js");
const open=(await catalogue()).filter(available),all=new Map(open.map(p=>[p.id,p]));
const one=group=>open.find(p=>p.group===group);
const rows=list=>list.map((p,i)=>({content_id:i+1,service_id:p.id,score:1-i/10}));
const mixed=rows(["음식","관광지","액티비티","숙소"].map(one));
const usual=globalThis.fetch;
after(()=>{globalThis.fetch=usual;process.env.EMBEDDING_API_URL="";});
async function ask(text,body){
  let sent=null;
  process.env.EMBEDDING_API_URL="http://ai.test";
  globalThis.fetch=async(url,o)=>{sent=JSON.parse(o.body);if(body instanceof Error)throw body;return {ok:true,status:200,json:async()=>body};};
  const out=[];
  await answer(text,new AbortController().signal,x=>out.push(x),"ko",{});
  const r=out.find(x=>x.type==="resources");
  return {ids:r.items.map(p=>p.id),groups:[...new Set(r.items.map(p=>all.get(p.id).group))],talk:r.talk,text:out.filter(x=>x.text).map(x=>x.text).join(""),mode:out.at(-1).mode,sent};
}
test("더 살고 싶지 않다는 말은 AI가 없어도 세 언어에서 잡고, 여행 질문은 잡지 않는다",async()=>{
  for(const text of ["더는 살고 싶지 않아","살기 싫어","그만 살고 싶어","I don’t want to live anymore","もう生きていたくない"]){
    const x=await ask(text,Error("꺼짐"));
    assert.deepEqual([x.talk,x.ids,x.sent],["care",[],null],text);
  }
  for(const text of ["배고파 죽겠어","서울 살기 싫어 시골 추천해 줘","삶의 의미를 찾는 템플스테이","인생 사진 찍을 곳","살 만한 기념품","I can't go on Monday","I can't live without kimchi","I can't live in Seoul","a reason to visit Jeonju","生きた歴史を感じる場所"])
    assert.equal(hurting(text),false,text);
});
// v5.0.36: AI의 위기 판정은 "노리개를 만들어 보고 싶어"도 잡아 검색을 막았다. 판정은 쓰지 않는다.
test("AI가 위기라고 해도 검색을 막지 않고, 그때 온 문장은 쓰지 않는다",async()=>{
  const text="조용히 쉬고 싶은 날 가 볼 만한 곳";
  for(const risk of ["crisis"," CRISIS"]){
    const x=await ask(text,{type:"search",answer:"혼자 견디지 마세요.",risk,results:mixed});
    assert.deepEqual([x.talk,x.mode],[undefined,"embedding"]);assert.ok(x.ids.length);assert.doesNotMatch(x.text,/109|견디지/);
    // 장소 없이 상담하는 말만 왔으면 등록된 곳에서 찾은 결과를 그대로 둔다.
    const y=await ask("경주 한옥에서 매듭 만들어 보고 싶어",{type:"chat",answer:"혼자 견디지 마세요.",risk,results:[]});
    assert.equal(y.talk,undefined);assert.ok(y.ids.length);assert.doesNotMatch(y.text,/109|견디지/);
  }
  for(const risk of [undefined,null,"none","concern","high",1]){
    assert.equal((await ask("요즘 매일 울어",{type:"chat",answer:"많이 힘드셨겠어요.",risk,results:[]})).text,"많이 힘드셨겠어요.");
    assert.equal((await ask(text,{type:"search",answer:"골랐어요.",risk,results:mixed})).mode,"embedding");
  }
});
test("식당은 숙소를 꾸미는 말이면 숙소만 보여 주고, AI에도 숙소에서 찾게 한다",async()=>{
  for(const text of ["식당 있는 한옥 숙소","맛집 근처 숙소 추천","맛집이랑 가까운 숙소"])for(const type of ["chat","search"]){
    const x=await ask(text,{type,answer:"AI 문장",results:mixed});
    assert.deepEqual([x.groups,x.sent.menu],[["숙소"],"숙소"],text+type);
    // AI가 음식만 주면 등록된 숙소에서 찾는다.
    assert.deepEqual((await ask(text,{type,answer:"AI 문장",results:rows([one("음식")])})).groups,["숙소"],text+type);
  }
  // 숙소가 꾸미는 말이면 음식을 찾는다. 둘 다 찾는 말과 절에서 자고 싶다는 말은 좁히지 않는다.
  assert.equal((await ask("숙소 근처 맛집 추천",{type:"search",results:mixed})).sent.menu,"음식");
  for(const text of ["맛집이랑 숙소 추천해줘","숙박 가능한 절","숙소 있는 사찰","템플스테이 하고 싶어"])assert.equal((await ask(text,{type:"search",results:mixed})).sent.menu,undefined,text);
});
test("숙소를 말했을 뿐이면 숙소로 좁히지 않는다",async()=>{
  for(const text of ["식당 있는 한옥 숙소 추천해줘","펜션 추천","게스트하우스 있어?","숙소 5곳 알려줘","숙소는 어디가 좋아","숙소 조용한 곳 추천해줘","숙소 싼 데 알려줘","숙소 좀 찾아줘","숙소 없을까?","강릉 가는데 숙소 필요해","숙소, 추천","숙소 알아봐줘","숙소가 필요한데 추천 좀","숙소 예약하고 싶어","절 근처 숙소 있나요"])assert.ok(asksStay(text),text);
  for(const text of ["숙소는 정했고 볼만한 곳 추천해줘","숙소 예약했는데 근처 구경할 곳","숙소 잡았어 이제 뭐 하지","숙소비 아끼는 여행지 추천","펜션 예약했어 경주 가볼만한 곳 추천해줘","숙소 근처 조용한 곳 추천해줘","숙소 가까운 곳 추천","숙소 걱정은 없고 볼거리 추천","숙소 체크인 전에 갈 곳","숙소는 있어 볼거리 추천해줘","숙소 예약하고 나서 갈 곳","볼거리 추천해줘 숙소는 있어","숙소 추천은 됐고 볼거리","숙소 추천받았어 이제 볼거리 추천","친구가 숙소 추천해줬어","숙소 찾았어 볼거리 추천해줘","숙소 없이 갈만한 곳","숙소에 짐 두고 갈 만한 데","숙소랑 볼거리 추천","맛집이랑 숙소 추천해줘"])assert.ok(!asksStay(text),text);
  // 좁히지 않으면 AI에 분류를 정해 보내지 않고, AI가 고른 관광지를 그대로 보여 준다.
  const sight=rows([one("관광지")]),x=await ask("숙소는 정했고 볼만한 곳 추천해줘",{type:"search",answer:"골랐어요.",results:sight});
  assert.deepEqual([x.ids[0],x.sent.menu,x.mode],[sight[0].service_id,undefined,"embedding"]);
  const start=performance.now();
  for(const word of ["추천 ","조용한 ","숙소 ","가"])asksStay("숙소"+word.repeat(3000)+"!");
  assert.ok(performance.now()-start<500);
});
test("AI가 대화라고 하면 함께 온 장소는 쓰지 않는다",async()=>{
  for(const text of ["한옥에서 자고 싶어","경주 가고 싶어"]){
    const plain=await ask(text,{type:"chat",answer:"대화 답",results:[]}),given=await ask(text,{type:"chat",answer:"대화 답",results:mixed});
    assert.deepEqual([given.ids,given.text,given.mode],[plain.ids,plain.text,plain.mode],text);
  }
  assert.deepEqual((await ask("나 어제 숙소에서 싸웠어",{type:"chat",answer:"속상했겠어요.",results:mixed})).ids,[]);
});
test("AI 점검 명령은 상태, 시간, 결과 수만 적는다",async t=>{
  const server=http.createServer((q,r)=>{q.resume();r.setHeader("Content-Type","application/json");r.end(q.url==="/api/health"?"{}":JSON.stringify({type:"search",answer:"비밀문장입니다",results:mixed}));});
  await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
  t.after(()=>server.close());
  const run=spawn(process.execPath,["scripts/check-ai.js"],{env:{...process.env,DB_MODE:"memory",NODE_ENV:"development",EMBEDDING_API_URL:"http://127.0.0.1:"+server.address().port}});
  let said="";
  for(const s of [run.stdout,run.stderr])s.on("data",x=>said+=x);
  assert.equal(await new Promise(ok=>run.on("close",ok)),0);
  assert.match(said,/POST \/api\/bge\/search OK \d+ ms 4건/);
  assert.ok(!said.includes("비밀문장")&&!mixed.some(r=>said.includes(r.service_id)));
});

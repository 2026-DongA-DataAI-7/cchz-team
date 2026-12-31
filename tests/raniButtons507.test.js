// v5.0.7 라니의 버튼을 실제 검색에 이어서 누른다. 버튼이 보낸 질문을 서버가 다르게 읽어 결과가 사라지지 않는지 본다.
import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
globalThis.document={documentElement:{}};
const {answer}=await import("../apps/api/src/modules/assistant/index.js");
const {catalogue}=await import("../apps/api/src/modules/content/index.js");
const {raniTalk,ANY}=await import("../apps/web/src/features/raniTalk.js");
const {setLocale}=await import("../apps/web/src/shared/locale.js");
const items=await catalogue();
const within=(p,region)=>{const own=items.find(x=>x.id===p.id);return p.region===region||!!own?.regionKeys?.includes(region);};
// 관리자가 실제 서버에 넣은 예상 질문 7개(2026-12-30)와 일반 추천, 지역과 분류를 섞은 질문.
const asked={
  ko:["직접 도자기를 만들 수 있는 공방을 추천해 줘.","전통주를 맛볼 수 있는 양조장을 찾아줘.","조용히 쉴 수 있는 한옥 숙소를 찾아줘.","서울에서 전통차를 마실 수 있는 찻집을 찾아줘.","아이와 함께 갈 만한 박물관을 추천해 줘.","부모님과 갈 조용한 사찰을 추천해 줘.","한지와 자개를 활용한 전통문화를 찾고 싶어.",
    ANY,"공방 추천해 줘","한옥","경주 공방","경주 추천해 줘","강원 숙소","제주 도자기","전주여행 계획해 줘","막걸리","우주선","경북 관광지","경주 말고 공방","내일 경주 도자기 체험 2명"],
  en:["Find a pottery workshop in Gyeongju.","Plan a cultural trip in Gyeongju.","Find makgeolli breweries.","Find a hanok stay.","Find a hanok stay in Jeju."],
  ja:["慶州で陶芸体験ができる工房を探して。","慶州の伝統文化旅行を計画して。","マッコリの醸造所を探して。","韓屋の宿を探して。"],
};
// 발견 화면의 추천받기는 조건을 함께 보낸다.
const picked=[{q:ANY,region:"전체",category:"전체",visit:"전체",tags:[]},{q:"숙소",region:"전체",category:"숙소",visit:"전체",tags:[]},{q:"경주 공방",region:"경주",category:"공방",visit:"전체",tags:[]}];
async function walk(lang){
  setLocale(lang);
  const ask=async(q,o)=>{
    const out=[];
    await answer(q,new AbortController().signal,x=>out.push(x),lang,{q,...o,tags:o.tags||[],hidden:[],context:{}});
    const r=out.find(x=>x.type==="resources");
    return {role:"bot",text:"답",items:r?.items||[],plan:r?.plan};
  };
  const wrong=[],seen=new Set();let pressed=0;
  const visit=async(q,o,shown,depth,trail)=>{
    const before=await ask(q,o);
    for(const a of raniTalk([{role:"user",text:shown,ask:q,opts:o},before],false,{items}).actions){
      if(a.locate)continue;
      const after=await ask(a.ask,a.opts),at=`${trail} > [${a.label}]`;pressed++;
      const narrowed=a.ask===q&&a.opts.region&&a.opts.region!==o.region;
      // v5.0.10: 일정을 부탁한 말에는 장소 대신 되묻는 버튼이나 일정이 온다.
      if(after.plan){if(!after.plan.ask&&!after.plan.stops.length)wrong.push(at+" 일정 없음");}
      else if(!after.items.length)wrong.push(at+" 결과 없음");
      else if(a.opts.region&&after.items.some(p=>!within(p,a.opts.region)))wrong.push(at+" 다른 지역이 섞임");
      else if(narrowed&&before.items.some(p=>within(p,a.opts.region)&&!after.items.some(x=>x.id===p.id)))wrong.push(at+" 보이던 곳이 빠짐");
      // 다른 지역을 찾는 버튼만 본다. 그 뒤에 지역으로 좁힌 질문에도 "제외"가 남아 있다.
      else if(a.ask!==q&&/제외/.test(a.ask)&&after.items.some(p=>before.items.some(x=>x.id===p.id)))wrong.push(at+" 같은 곳이 또 나옴");
      const key=a.ask+JSON.stringify(a.opts);
      if(depth<2&&!seen.has(key)){seen.add(key);await visit(a.ask,a.opts,a.label,depth+1,at);}
    }
  };
  for(const q of asked[lang])await visit(q,{},q,0,q);
  if(lang==="ko")for(const o of picked)await visit(o.q,o,"추천받기",0,"추천받기 "+o.q);
  setLocale("ko");
  return {wrong,pressed};
}
for(const [lang,least] of [["ko",100],["en",20],["ja",15]])
  test(`라니의 버튼(${lang}): 두 단계 뒤까지 눌러도 결과가 있고 고른 조건을 지킨다`,async()=>{
    const {wrong,pressed}=await walk(lang);
    assert.deepEqual(wrong,[]);
    assert.ok(pressed>=least,`누른 버튼 ${pressed}개`);
  });
test("일반 추천을 지역으로 좁히면 그 지역의 일반 추천과 같다",async()=>{
  const ask=async(q,o={})=>{const out=[];await answer(q,new AbortController().signal,x=>out.push(x),"ko",{q,...o,tags:[],hidden:[],context:{}});return out.find(x=>x.type==="resources").items;};
  const first=await ask(ANY);
  const {actions}=raniTalk([{role:"user",text:ANY},{role:"bot",text:"답",items:first}],false,{items});
  assert.ok(actions.length>1);
  for(const a of actions){
    const got=await ask(a.ask,a.opts);
    assert.deepEqual(got.map(p=>p.id),(await ask(ANY,{region:a.opts.region})).map(p=>p.id),a.label);
    assert.ok(got.length>0,a.label);
  }
});

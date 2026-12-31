// v5.0.41: 도자기나 한지 같은 공예를 물으면 첫 답부터 그 공예인 곳만 보여 준다.
import "./planner-env.js";
import test,{after} from "node:test";
import assert from "node:assert/strict";
const {answer}=await import("../apps/api/src/modules/assistant/index.js");
const {craftsIn,madeOf,placesOf}=await import("../apps/api/src/modules/assistant/craft.js");
const {catalogue}=await import("../apps/api/src/modules/content/index.js");
const usual=globalThis.fetch,all=await catalogue();
after(()=>{globalThis.fetch=usual;process.env.EMBEDDING_API_URL="";});
const shop=(name,tags,description="")=>({id:name,name,tags,description,category:"공방",group:"액티비티"});
const sight=(name,tags,description="")=>({id:name,name,tags,description,category:"관광지",group:"관광지"});
const places=[shop("흙집",["도자기","전통공예","가족여행"]),shop("종이집",["한지","전통공예"]),shop("끈집",["전통매듭","체험"]),shop("쪽빛",["천연염색"]),
  sight("산길",["가족여행","산책"]),sight("들길",["가족여행","산책"])];
// 실제 AI처럼 맞는 곳을 앞에 주고 부탁한 수를 다른 공방으로 채운다.
async function ask(q,first,context={}){
  const shops=all.filter(p=>p.category==="공방"),rows=[...shops.filter(first),...shops.filter(p=>!first(p))].map((p,i)=>({service_id:p.id,content_id:i+1,score:.5}));
  process.env.EMBEDDING_API_URL="http://ai.test";
  globalThis.fetch=async(url,o)=>({ok:true,status:200,json:async()=>({type:"search",risk:"none",answer:"골라 봤어요.",results:rows.slice(0,JSON.parse(o.body).k)})});
  const out=[];await answer(q,new AbortController().signal,x=>out.push(x),"ko",{context});
  return {items:out.find(x=>x.type==="resources").items,asked:out.find(x=>x.type==="resources").asked,text:out.filter(x=>x.text).map(x=>x.text).join("")};
}
test("질문에서 공예 이름만 읽는다",()=>{
  for(const [q,want] of [["한지 공예 체험할 수 있는 공방",["한지"]],["도자기 만들기",["도자기"]],["도예 원데이 클래스",["도자기"]],["매듭 배우고 싶어",["매듭","전통매듭"]],["염색 체험",["염색","천연염색"]]])
    assert.deepEqual(craftsIn(q,places),want,q);
  // 넓은 말, 공방이 아닌 곳에 더 많은 태그, 다른 말에 걸친 글자는 공예가 아니다.
  for(const q of ["공방 추천해 줘","전통 공예 체험","가족여행 가기 좋은 공방","아이랑 가기 편한지 알려 줘","자기 전에 산책할 곳"])assert.deepEqual(craftsIn(q,places),[],q);
});
test("소개에 걸친 글자는 그 공예로 세지 않는다",()=>{
  assert.ok(madeOf(shop("가",[],"한지공예를 배운다"),["한지"]));
  assert.ok(madeOf(shop("전주한지관",[]),["한지"]));
  assert.ok(!madeOf(shop("나",[],"돌이 얼마나 희귀한지 알려 준다"),["한지"]));
});
test("AI가 다른 공방으로 채워 주어도 첫 답부터 물어본 공예만 보여 준다",async()=>{
  for(const craft of ["도자기","한지"]){
    const has=p=>p.tags.includes(craft);
    assert.ok(all.some(p=>p.category==="공방"&&has(p))&&all.some(p=>p.category==="공방"&&!has(p)));
    const x=await ask(`${craft} 공예 체험할 수 있는 공방`,has);
    assert.ok(x.items.length,craft);
    for(const p of x.items)assert.match(JSON.stringify([p.name,p.tags,p.description]),new RegExp(craft),p.name);
    let context={asked:x.asked};
    for(let i=0;i<10;i++){const y=await ask("더 없어?",has,context);context={asked:y.asked};if(!y.items.length){assert.match(y.text,/더 찾은 곳이 없어요/);break;}
      for(const p of y.items)assert.match(JSON.stringify([p.name,p.tags,p.description]),new RegExp(craft),p.name);}
  }
});
test("AI가 그 공예인 곳을 하나도 주지 않아도 등록된 공방을 찾는다",async()=>{
  const lacquer=p=>madeOf(p,["나전칠기"]),rows=all.filter(p=>p.category==="공방"&&!lacquer(p)).map((p,i)=>({service_id:p.id,content_id:i+1,score:.5}));
  assert.ok(rows.length);
  process.env.EMBEDDING_API_URL="http://ai.test";
  globalThis.fetch=async()=>({ok:true,status:200,json:async()=>({type:"search",risk:"none",answer:"골라 봤어요.",results:rows})});
  // "칠기"만으로는 기존 검색도 찾지 못한다.
  const out=[];await answer("칠기 배우고 싶어",new AbortController().signal,x=>out.push(x),"ko",{});
  const {items}=out.find(x=>x.type==="resources");
  assert.ok(items.length);for(const p of items)assert.ok(lacquer(p),p.name);
  assert.deepEqual(placesOf([shop("소개만",[],"매듭을 배운다"),...places],["매듭"]).map(p=>p.name),["끈집","소개만"]);
});
test("공예를 말하지 않았으면 AI가 고른 순서를 그대로 쓴다",async()=>{
  const shops=all.filter(p=>p.category==="공방");
  assert.equal((await ask("공방 추천해 줘",()=>true)).items.length,Math.min(5,shops.length));
  // 식당을 찾는 말에 든 공예는 조건이 아니다.
  const food=all.filter(p=>p.group==="음식").map((p,i)=>({service_id:p.id,content_id:i+1,score:.5}));
  globalThis.fetch=async()=>({ok:true,status:200,json:async()=>({type:"search",risk:"none",answer:"골라 봤어요.",results:food})});
  const out=[];await answer("도자기 마을 근처 맛집",new AbortController().signal,x=>out.push(x),"ko",{});
  assert.ok(food.length);assert.deepEqual(out.find(x=>x.type==="resources").items.slice(0,food.length).map(p=>p.id),food.slice(0,5).map(x=>x.service_id));
});

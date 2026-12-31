import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const ctx=vm.createContext({console});
vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
globalThis.React=ctx.React;
const {hasPhoto,photoFirst,pictured}=await import("../apps/web/src/shared/placePolicy.js");
const {ordered,orderedByMatch,sorting}=await import("../apps/web/src/features/search/model.js");
const {nearbyRows}=await import("../apps/web/src/features/nearby.js");
const {MapExplore}=await import("../apps/web/src/features/mapExplore.js");
const {recommendations}=await import("../apps/web/src/features/search/banners/data.js");
const {linkedTrips}=await import("../apps/web/src/features/booking/recommend.js");
const {search}=await import("../apps/api/src/modules/search/index.js");
const {feed}=await import("../apps/api/src/modules/recommend/feed.js");
const {answer}=await import("../apps/api/src/modules/assistant/index.js");
const {snapshot}=await import("../apps/api/src/infrastructure/snapshot.js");
const {catalogue}=await import("../apps/api/src/modules/content/index.js");
const ids=list=>list.map(x=>x.id);
const place=(id,o={})=>({id,name:id,description:"",address:"경주",group:"관광지",category:"관광지",region:"경주",regionTags:["경북","경주시"],regionKeys:["경주"],regionIds:[1,2],tags:[],lat:35.8,lng:129.2,...o});
test("사진이 있는지는 대표 사진, 묶음 사진, 기본 이미지로 본다",()=>{
  for(const p of [{cover:"/a"},{image:"a"},{gallery:["/a"]},{photos:["/a"]}])assert.equal(hasPhoto(p),true);
  for(const p of [{},null,{cover:"",gallery:[],photos:[null]}])assert.equal(hasPhoto(p),false);
});
test("목록은 어떤 정렬이든 사진 없는 곳이 맨 아래이고 나머지 순서는 그대로다",()=>{
  const items=[place("a",{displayPrice:1}),place("b",{displayPrice:2,cover:"/b"}),place("c",{displayPrice:3}),place("d",{displayPrice:4,cover:"/d"})];
  for(const sort of sorting){
    const before=ordered(items,sort),after=photoFirst(before),want=yes=>ids(before.filter(p=>hasPhoto(p)===yes));
    assert.deepEqual(ids(after),[...want(true),...want(false)],sort);
  }
  assert.deepEqual(ids(photoFirst([{...items[0],named:true},items[2],items[1]])),["a","b","c"],"이름으로 찾은 곳은 제자리다");
  assert.deepEqual(ids(photoFirst([items[2],items[0]])),["c","a"]);
});
test("내 주변과 지도 목록도 가까운 사진 없는 곳을 아래로 보낸다",()=>{
  const items=[place("가까움"),place("멀리",{lat:35.81,cover:"/b"})],origin={lat:35.8,lng:129.2};
  for(const sort of ["distance","taste"])assert.deepEqual(nearbyRows(items,{origin,km:10,sort},{},[]).map(x=>x.p.id),["멀리","가까움"]);
  const map=new MapExplore({items});map.state={...map.state,origin,sort:"distance"};
  assert.deepEqual(ids(map.rows().rows),["멀리","가까움"]);
  map.state={...map.state,ids:["가까움","멀리"],named:new Set(["가까움"])};
  assert.deepEqual(ids(map.rows().rows),["가까움","멀리"]);
});
test("추천은 사진 없는 곳을 빼고, 묶음에 하나도 없으면 그대로 둔다",()=>{
  const rows=[place("a"),place("b",{cover:"/b"}),place("c",{group:"숙소"})];
  assert.deepEqual(ids(pictured(rows)),["b"]);
  assert.deepEqual(ids(pictured(rows,{by:x=>x.group})),["b","c"]);
  assert.deepEqual(ids(pictured(rows,{keep:p=>p.id==="a"})),["a","b"]);
  assert.deepEqual(ids(pictured([rows[0],rows[2]])),["a","c"]);
});
test("추천 여행 코스와 예약 뒤 추천에 사진 없는 곳이 없다",()=>{
  const items=[place("빈곳"),place("명소",{cover:"/a"}),place("빈밥집",{group:"음식",category:"음식"}),place("밥집",{group:"음식",category:"음식",cover:"/b"})];
  const out=recommendations({region:"전체",items,results:{results:items,conditions:{}}});
  assert.deepEqual(new Set(ids(out.stops)),new Set(["명소","밥집"]));
  const text=JSON.stringify(linkedTrips(place("예약",{cover:"/c"}),items,{},[],[]));
  assert.ok(text.includes("명소"));assert.ok(!text.includes("빈곳")&&!text.includes("빈밥집"));
});
test("검색, 발견, 여행 도우미가 같은 기준을 쓴다",async()=>{
  const bare=(await catalogue()).filter(p=>!hasPhoto(p)),raw=snapshot().items.filter(p=>p.active);
  assert.ok(bare.length&&bare.length<raw.length,"사진 있는 곳과 없는 곳이 모두 있어야 한다");
  const bottom=list=>{const i=list.findIndex(p=>!hasPhoto(p)&&!p.named);return i<0||list.slice(i).every(p=>!hasPhoto(p)&&!p.named);};
  for(const q of ["","한옥","경주"]){
    const {results}=await search({q,category:"전체",manual:false});
    assert.ok(results.length&&bottom(results),q);assert.ok(q!=="한옥"||results.every(p=>!p.named),"태그인 말은 이름이 아니다");
  }
  const target=bare[0],{results}=await search({q:target.name,category:"전체",manual:false});
  assert.equal(results[0].id,target.id);assert.equal(results[0].named,true);
  const f=await feed({tags:["한옥"]}),shown=new Set(f.sections.flatMap(s=>s.ids));
  assert.ok(shown.size&&!bare.some(p=>shown.has(p.id)));
  const told=async q=>{let items;await answer(q,new AbortController().signal,x=>{if(x.type==="resources")items=x.items;},"ko",{});return ids(items);};
  assert.ok((await told(target.name+" 알려줘")).includes(target.id));
  const advice=await told("한옥 추천해줘");assert.ok(advice.length&&!bare.some(p=>advice.includes(p.id)));
});
test("많이 맞는 순서 안내는 사진 없는 곳이 뒤로 가도 유지된다",()=>{
  const q={tags:["한옥"],q:"",sort:sorting[0],distance:false,answered:[1]};
  assert.equal(orderedByMatch({...q,items:[{matchPercent:50,cover:"/a"},{matchPercent:100}]}),true);
  assert.equal(orderedByMatch({...q,items:[{matchPercent:50,cover:"/a"},{matchPercent:100,cover:"/b"}]}),false);
});

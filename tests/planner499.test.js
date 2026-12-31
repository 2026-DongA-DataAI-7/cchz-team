// 응답이 늦거나 거꾸로 오고, 계산이나 저장 중에 조건이 바뀌거나 실패하는 상황만 모은다.
import test from "node:test";
import assert from "node:assert/strict";
import {forgetAccount,words,place,user,KEY,P,saved,items,open,settle,put,storage,reset,live} from "./planner-env.js";
test.beforeEach(reset);
const names=p=>words(p.render());
// 서버 응답을 하나씩 원하는 순서로 돌려준다. path로 끝나는 요청만 잡는다.
function gate(t,path){
  const old=globalThis.fetch,waiting=[];t.after(()=>{globalThis.fetch=old;});
  globalThis.fetch=(url,o)=>String(url).split("?")[0].endsWith(path)
    ?new Promise((ok,no)=>waiting.push({url,body:o?.body&&JSON.parse(o.body),ok:v=>ok(Response.json(v)),fail:()=>no(Error("offline"))})):old(url,o);
  return waiting;
}
const x={places:[place("x",36.02,{operation:"폐업"})]};

for(const [name,finish] of [["실패",w=>w.fail()],["빈 답",w=>w.ok({places:[]})]])
test("폐업 확인: 최신 확인이 "+name+"인 뒤에 도착한 옛 응답은 쓰지 않는다",async t=>{
  put({days:[["a","x"]]});const w=gate(t,"places/closed"),p=open();
  const first=p.loadClosed(),second=p.loadClosed(true);
  finish(w[1]);await settle();assert.doesNotMatch(names(p),/이름x/);
  w[0].ok(x);await Promise.all([first,second]);await settle();
  assert.doesNotMatch(names(p),/이름x/);
});

test("폐업 확인: 옛 요청이 끝나도 최신 요청의 시간 제한은 남는다",async t=>{
  put({days:[["a","x"]]});const w=gate(t,"places/closed"),p=open(),timers=new Map();let n=0;
  const {setTimeout:set,clearTimeout:clear}=globalThis;t.after(()=>Object.assign(globalThis,{setTimeout:set,clearTimeout:clear}));
  globalThis.setTimeout=(f,ms)=>{timers.set(++n,{f,ms});return n;};globalThis.clearTimeout=id=>timers.delete(id);
  p.state.closed=x.places;
  p.loadClosed();p.loadClosed(true);w[0].ok(x);await settle();
  const limit=[...timers.values()].filter(v=>v.ms===5000);assert.equal(limit.length,1);
  limit[0].f();await settle();assert.doesNotMatch(names(p),/이름x/);
  // 실패했으면 화면으로 돌아왔을 때 다시 확인한다.
  p.recheck();await settle();assert.equal(w.length,3);
});

const spot={lat:36.5,lng:127.5};
// v5.0.8: 기준 장소 칸을 없애 그 경우를 빼고, 내 주변의 반경을 넣었다.
for(const [name,patch,first] of [["내 주변 반경",{around:400},{region:"내 주변",origin:spot,around:300}],["출발 위치 사용",{useOrigin:true,origin:spot},{}],
  ["출발 위치",{origin:spot},{useOrigin:true,origin:{lat:36,lng:127}}],["예약",{records:[{placeId:"c",status:"confirmed",date:"2030-01-07",time:"10:00"}]},{}]])
test("추천 코스: 계산하는 동안 바뀐 조건을 지킨다 "+name,async t=>{
  put({length:"당일치기",days:[["a"]]});
  const p=open(),old=globalThis.fetch;p.setState(first);
  t.after(()=>{globalThis.fetch=old;});
  globalThis.fetch=async(...a)=>{if(a[0].endsWith("location/route"))p.setState(patch);return old(...a);};
  await p.suggest();await settle();
  assert.deepEqual(saved().days,[["a"]]);assert.match(p.state.message,/조건이 바뀌었어요/);
});

for(const [name,next,kept] of [["비공개",all=>all.filter(p=>p.id!=="b"),false],["폐업",all=>all.map(p=>p.id==="b"?{...p,operation:"폐업"}:p),false],
  ["무관한 장소",all=>all.filter(p=>p.id!=="far"),true]])
test("추천 코스: 저장하기 직전에 새로 고른 곳이 지금도 추천할 수 있는지 본다 "+name,async t=>{
  put({length:"당일치기",region:"경주",days:[["a"]]});
  const all=[...items,place("far",38,{region:"서울",regionKeys:["서울"]})],p=open({items:all}),old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old;});
  globalThis.fetch=async(...a)=>{if(a[0].endsWith("location/route"))p.props={...p.props,items:next(all)};return old(...a);};
  await p.suggest();await settle();
  if(kept)assert.ok(saved().days[0].includes("b"));
  else{assert.deepEqual(saved().days,[["a"]]);assert.match(p.state.message,/조건이 바뀌었어요/);}
});

test("추천 코스: 직접 담은 곳은 계산하는 동안 폐업해도 그대로 둔다",async t=>{
  put({length:"당일치기",days:[["a"]]});
  const p=open(),old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;});
  globalThis.fetch=async(...a)=>{if(a[0].endsWith("location/route"))p.props={...p.props,items:items.map(x=>x.id==="a"?{...x,operation:"폐업"}:x)};return old(...a);};
  await p.suggest();await settle();
  assert.ok(saved().days[0].includes("a")&&saved().days[0].length>1);
});

// 화면 전체(App)를 렌더링 없이 만든다.
let tree;globalThis.ReactDOM={render:v=>{tree=v;}};
Object.assign(globalThis,{location:{hash:"",pathname:"/"},innerWidth:1440});
globalThis.document.documentElement={};globalThis.document.getElementById=()=>({});
globalThis.window.dispatchEvent=()=>{};globalThis.history={state:null,replaceState(){},pushState(){}};
await import("../apps/web/src/app/main.js");
const {accountPage}=await import("../apps/web/src/app/accountPage.js");
const app=state=>{const a=live(new tree.type({}));Object.assign(a.state,{user,items,meta:{tagRegistry:{tags:[]}}},state);a.remember=()=>{};return a;};
const endButton=a=>{a.state.page="account";return accountPage(a).props.end;};

test("탈퇴: 차단 표시를 남기지 못하면 성공으로 알리지 않고, 삭제와 로그아웃은 끝까지 한다",async t=>{
  put({});storage.set(KEY+"-saved","[]");
  const set=localStorage.setItem;t.after(()=>{localStorage.setItem=set;});
  localStorage.setItem=(k,v)=>{if(k.endsWith("closedPlans"))throw Error("full");set(k,v);};
  const a=app({page:"account"});await endButton(a)(true);clearTimeout(a.toastTimer);
  assert.ok(!storage.has(KEY)&&!storage.has(KEY+"-saved"));assert.equal(a.state.user,null);
  assert.match(a.state.toast,/다른 창을 닫아/);
});
test("탈퇴: 표시를 남겼으면 안내하지 않는다",async()=>{
  put({});const a=app({page:"account"});await endButton(a)(true);clearTimeout(a.toastTimer);
  assert.equal(a.state.user,null);assert.doesNotMatch(a.state.toast,/다른 창/);assert.equal(await forgetAccount({id:"v"}),true);
});

test("동의: 켜는 요청의 답이 거절보다 늦게 와도 거절을 지킨다",async t=>{
  const w=gate(t,"preferences/consent"),a=app({prefs:{tags:[],enabled:false}});
  const on=a.choose(true),off=a.choose(false);await settle();
  while(w.length){w.pop().ok({});await settle();}
  await Promise.all([on,off]);
  assert.equal(JSON.parse(storage.get(P+"consent:u")),"off");assert.equal(a.state.prefs.enabled,false);
});

// 상세를 연 채로 태그와 목록을 새로 읽는다. 상세의 답이 가장 늦다.
const tags=[{name:"한옥",aliases:[]},{name:"한지",aliases:[]}];
function refresh(t){
  storage.set(P+"consent:u",JSON.stringify("on-3"));
  const old=globalThis.fetch;let release;const wait=new Promise(ok=>{release=ok;});t.after(()=>{globalThis.fetch=old;});
  globalThis.fetch=async(url,o)=>{
    if(url.endsWith("status"))return Response.json({tagRegistry:{tags}});
    if(url.endsWith("catalogue"))return Response.json(items);
    if(url.endsWith("api/preferences"))return Response.json({tags:["한옥"],enabled:true,answered:true});
    if(url.endsWith("places/a")){await wait;return Response.json({place:{id:"a"}});}
    return old(url,o);
  };
  const a=app({prefs:{tags:["한옥"],enabled:true},detail:{place:{id:"a"}}});
  return {a,task:a.refreshTags(),release};
}
test("동의: 태그를 새로 읽는 동안 거절하거나 취향을 바꾸면 옛 설정으로 되돌리지 않는다",async t=>{
  const {a,task,release}=refresh(t);await settle();
  await a.choose(false);a.savePreferences({tags:["한지"]});release();await task;
  assert.deepEqual(a.state.prefs,{tags:["한지"],enabled:false});
});
test("로그아웃: 회원의 취향이 늦게 도착해도 비회원 화면에 넣지 않는다",async t=>{
  const {a,task,release}=refresh(t);await settle();
  a.signedOut();release();await task;
  assert.deepEqual(a.state.prefs.tags,[]);
});

test("찜: 여러 곳을 빠르게 누를 때 답의 순서가 바뀌어도 모두 남는다",async t=>{
  const w=gate(t,"favorites"),a=app({favs:[]});
  const one=a.favorite("a"),two=a.favorite("b");await settle();
  w[1].ok(["a","b"]);await two;w[0].ok(["a"]);await one;
  assert.deepEqual(a.state.favs.slice().sort(),["a","b"]);
  const three=a.favorite("c");a.signedOut();w[2].ok(["a","b","c"]);await three;
  assert.deepEqual(a.state.favs,[],"로그아웃한 뒤에는 넣지 않는다");
});

const {Reviews}=await import("../apps/web/src/features/reviews.js");
const {Place}=await import("../apps/web/src/features/place.js");
const {Events}=await import("../apps/web/src/features/events.js");
const {Complete}=await import("../apps/web/src/features/booking/complete.js");
const {Transactions}=await import("../apps/web/src/features/booking/manage.js");
const {Assistant}=await import("../apps/web/src/features/assistant.js");
const {Tickets}=await import("../apps/web/src/features/help.js");
const cases=[
  ["리뷰",()=>new Reviews({place:"a",user:null}),"reviews",c=>c.load(),v=>[{id:v}],c=>c.state.list[0]?.id],
  ["장소 상세",()=>new Place({id:"a",seen(){}}),"places/a",c=>c.load(),v=>({place:{id:v}}),c=>c.state.place?.id],
  ["알림",()=>new Events({}),"notifications",c=>c.sync(),v=>({notifications:[{id:v}]}),c=>c.state.items[0]?.id],
  ["예약 내역",()=>new Transactions({user}),"transactions",c=>c.load(),v=>[{id:v}],c=>c.state.records?.[0]?.id],
  ["문의",()=>new Tickets({}),"inbox",c=>c.load(),v=>({tickets:[{id:v}]}),c=>c.state.tickets[0]?.id],
];
for(const [name,make,path,load,answer,read] of cases)test("늦은 응답: "+name+"은 마지막 요청의 답을 보여 준다",async t=>{
  const w=gate(t,path),c=live(make());c.componentDidUpdate=undefined;
  const one=load(c);await settle();const two=load(c);await settle();
  w[1].ok(answer("new"));await settle();w[0].ok(answer("old"));await Promise.all([one,two]);
  assert.equal(read(c),"new");
  const three=load(c),four=load(c);await settle();w[3].ok(answer("newer"));await settle();w[2].fail();await Promise.all([three,four]);
  assert.equal(read(c),"newer");assert.ok(!c.state.error);
});
test("늦은 응답: 함께 갈 곳은 옛 요청이 실패해도 지금 결과를 지우지 않는다",async t=>{
  const w=gate(t,"search"),p=place("a",36,{tags:["한옥"]}),c=live(new Complete({p,items}));c.componentDidUpdate=undefined;
  const one=c.rank(),two=c.rank();w[1].ok({results:[items[1]]});await settle();w[0].fail();await Promise.all([one,two]);
  assert.equal(c.state.searchRows.length,1);
});
test("늦은 응답: 여행 도우미의 날짜별 시간은 마지막에 고른 날짜를 따르고 장소마다 따로 확인한다",async t=>{
  const w=gate(t,"booking/availability"),c=live(new Assistant({items}));c.componentDidUpdate=undefined;
  c.state.messages=[{role:"bot",items:[{id:"a"},{id:"b"}]}];
  const all=[c.checkDate(0,"a","2030-01-01"),c.checkDate(0,"b","2030-01-03"),c.checkDate(0,"a","2030-01-02")];
  w[2].ok({slots:[]});await settle();w[0].ok({slots:[]});w[1].ok({slots:[]});await Promise.all(all);
  assert.deepEqual(c.state.messages[0].items.map(x=>x.date),["2030-01-02","2030-01-03"]);
});
test("태그: 새로 읽기가 오래 걸려도 다시 시작하느라 화면에 못 넣는 일이 없다",async t=>{
  const real=globalThis.setInterval,ticks=[];t.after(()=>{globalThis.setInterval=real;globalThis.fetch=old;});
  const old=globalThis.fetch;let status=[];
  globalThis.fetch=(url,o)=>url.endsWith("api/tags")?Promise.resolve(Response.json({revision:2})):
    url.endsWith("status")?new Promise(ok=>status.push(()=>ok(Response.json({tagRegistry:{revision:2,tags}})))):
    url.endsWith("catalogue")?Promise.resolve(Response.json(items)):old(url,o);
  const {watchCatalogue}=await import("../apps/web/src/app/catalogueWatch.js");
  globalThis.setInterval=(f,ms)=>{ticks.push([f,ms]);return 0;};
  const a=app({user:null,meta:{tagRegistry:{revision:1,tags:[]}}});watchCatalogue(a);
  const tick=ticks.find(([,ms])=>ms===5000)[0];
  tick();await settle();tick();await settle();
  assert.equal(status.length,1);status[0]();await settle();
  assert.equal(a.state.meta.tagRegistry.revision,2);
});

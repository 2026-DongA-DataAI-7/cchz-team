import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {createServer} from "node:http";
const {handler}=await import("../apps/api/src/server.js");
const {feed}=await import("../apps/api/src/modules/recommend/feed.js");
const {catalogue}=await import("../apps/api/src/modules/content/index.js");
const {currentVectors,change,publicTags}=await import("../apps/api/src/modules/tags/index.js");
const {validateFeed}=await import("../apps/api/src/modules/recommend/guard.js");
const {record}=await import("./setup.js");
const {expose,samples}=await import("../apps/api/src/modules/recommend/observations.js");
const ctx=vm.createContext({console});
vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
globalThis.React=ctx.React;
const realFetch=globalThis.fetch,storage=new Map();
globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
globalThis.sessionStorage={getItem:()=>null};
globalThis.window??={dispatchEvent(){}};
const {Feed,visited,renewFeed}=await import("../apps/web/src/features/feed.js");
const ago=days=>new Date(Date.now()-days*86400000).toISOString();
const many=(n,name="missing-")=>Array.from({length:n},(_,i)=>(name+i).padEnd(28,"x"));

function client(t,patch={}){
  storage.clear();storage.set("nadeuri-v1:consent:guest",'"on-3"');
  const sent=[];t.after(()=>{globalThis.fetch=realFetch;});
  globalThis.fetch=async(url,o)=>{sent.push(JSON.parse(o.body));return {ok:true,status:200,json:async()=>({sections:[],theme:null,plan:null})};};
  const f=new Feed({s:{items:[],recent:[],favs:[],prefs:{enabled:true,tags:[]},region:"전체",category:"전체",visit:"전체",detail:null,...patch}});
  f.setState=(v,cb)=>{f.state={...f.state,...(typeof v==="function"?v(f.state):v)};cb?.();};
  const next=async change=>{const old=f.props;f.props={s:{...old.s,...change}};f.componentDidUpdate(old);await new Promise(ok=>setTimeout(ok,5));};
  return {f,sent,next};
}
test("reopening the latest place on another day refreshes once",async t=>{
  const {f,sent,next}=client(t,{recent:["demo-g1","demo-g2"]});
  storage.set("nadeuri-v1:seenAt:guest",JSON.stringify({"demo-g1":ago(91),"demo-g2":ago(1)}));
  await f.load();
  const reopen=async()=>{await next({recent:visited(null,f.props.s.recent,"demo-g1"),detail:{}});await next({detail:null});};
  await reopen();assert.equal(sent.length,1);renewFeed();
  await reopen();
  assert.equal(sent.length,2);
  assert.equal(sent[1].seenAt["demo-g1"].slice(0,10),new Date().toISOString().slice(0,10));
  await reopen();assert.equal(sent.length,2);
});
test("members do not resend favorites and planned places are unique",async t=>{
  const {f,sent,next}=client(t,{user:{id:"m"},favs:many(3000)});
  storage.set("nadeuri-v1:journey-m",JSON.stringify({days:[["a","b"],["a"]]}));
  storage.set("nadeuri-v1:journey-m-saved",JSON.stringify([{days:[["b","c"],many(500)]}]));
  await f.load();
  assert.equal(sent[0].favs,undefined);
  assert.deepEqual(sent[0].planned.slice(0,3),["a","b","c"]);assert.equal(sent[0].planned.length,200);
  renewFeed();await next({favs:["z"]});assert.equal(sent.length,2);
  renewFeed();const guest=client(t,{favs:["g"]});await guest.f.load();assert.deepEqual(guest.sent[0].favs,["g"]);
});
test("nearby mode asks again only when the place or the radius changes",async t=>{
  const {f,sent}=client(t),tick=()=>new Promise(ok=>setTimeout(ok,5));
  await f.load();assert.equal(sent.length,1);assert.equal(sent[0].near,undefined);
  f.filterChange({origin:{lat:37,lng:127}});await tick();
  assert.deepEqual(sent[1].near,{lat:37,lng:127,km:10});
  f.filterChange({origin:{lat:37,lng:127,label:"다른 이름"}});await tick();assert.equal(sent.length,2);
  f.filterChange({km:5});await tick();assert.equal(sent[2].near.km,5);
  f.filterChange({origin:null});await tick();assert.equal(sent.length,4);assert.equal(sent[3].near,undefined);
  f.filterChange({km:10});await tick();assert.equal(sent.length,4,"위치가 없으면 반경은 추천을 바꾸지 않는다");
});
test("a malformed place or radius is refused",()=>{
  for(const near of [null,{},{lat:"37",lng:127,km:5},{lat:37,lng:127},{lat:37,lng:127,km:51},{lat:99,lng:127,km:5}])
    assert.throws(()=>validateFeed({near}),/형식/);
  validateFeed({near:{lat:37,lng:127,km:10}});
});
test("every hidden place is excluded and old favorites are not new places",async()=>{
  const items=await catalogue();
  const input={tags:["한옥"],hidden:[...many(3000),"demo-g1"]};
  const f=await feed(input);
  assert.ok(!f.analysis.some(x=>x.id==="demo-g1"));
  assert.ok(!f.plan?.stops.some(x=>x.id==="demo-g1"));
  const id=n=>publicTags().tags.find(t=>t.name===n).id;
  change({revision:publicTags().revision,action:"relation",from:id("도자기"),to:id("한옥"),type:"관련 개념"});
  const title="아직 경험하지 않은 전통문화",of=(r,...names)=>r.sections.filter(s=>names.includes(s.title)).flatMap(s=>s.ids);
  let shown=0;
  for(const p of items){
    const before=await feed({tags:["도자기"],favs:["demo-g2"]});
    if(!of(before,title,"새로운 취향 발견").includes(p.id))continue;
    shown++;
    const after=await feed({tags:["도자기"],favs:[p.id,...many(250),"demo-g2"]});
    assert.ok(!of(after,title,"새로운 취향 발견").includes(p.id),p.id);
  }
  assert.ok(shown>0);
});
test("long guest lists reach the feed while other requests keep the smaller limit",async t=>{
  const server=createServer(handler);await new Promise(ok=>server.listen(0,"127.0.0.1",ok));t.after(()=>server.close());
  const post=async(path,body)=>(await fetch("http://127.0.0.1:"+server.address().port+"/api/"+path,
    {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})).status;
  assert.equal(await post("feed",{favs:many(5000),hidden:many(5000),summary:true}),200);
  assert.equal(await post("feed",{hidden:many(20000)}),413);
  assert.equal(await post("search",{q:"가".repeat(65000)}),413);
});
test("outcomes inside one sample stay bounded with the latest kept",async()=>{
  expose("toggle",{analysis:[{id:"a"}],baseline:["a"],sections:[{title:"t",ids:["a"]}]});
  for(let i=0;i<3000;i++)await record("toggle","a",i%2?"favorite":"unfavorite");
  const {outcomes}=samples("toggle")[0];
  assert.equal(outcomes.length,20);assert.equal(outcomes.at(-1).action,"favorite");
});
test("search vectors follow text changed outside the app",async()=>{
  const items=await catalogue(),first=currentVectors(items);
  assert.equal(currentVectors(items),first);
  assert.equal(currentVectors([...items]),first);
  const changed=items.map((p,i)=>i?p:{...p,description:"새단어확인 "+p.description});
  const next=currentVectors(changed);
  assert.ok(next.vocabulary.includes("새단어확인"));assert.ok(!first.vocabulary.includes("새단어확인"));
  assert.ok(currentVectors(items.slice(1)).vectors[items[0].id]===undefined);
});

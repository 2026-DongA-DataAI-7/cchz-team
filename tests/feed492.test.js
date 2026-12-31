import "./fixture-env.js";
import {signupBody,verifyBody,record} from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import http from "node:http";
const {handler}=await import("../apps/api/src/server.js");
const {feed}=await import("../apps/api/src/modules/recommend/feed.js");
const {catalogue}=await import("../apps/api/src/modules/content/index.js");
const {currentVectors,change,publicTags}=await import("../apps/api/src/modules/tags/index.js");
const {gate,perMinute,validateFeed}=await import("../apps/api/src/modules/recommend/guard.js");
const {activityFor,expose,samples,sweep}=await import("../apps/api/src/modules/recommend/observations.js");
const ctx=vm.createContext({console});
vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
globalThis.React=ctx.React;
const realFetch=globalThis.fetch,storage=new Map(),tab=new Map();
const area=map=>({getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)});
globalThis.localStorage=area(storage);globalThis.sessionStorage=area(tab);
globalThis.window??={dispatchEvent(){}};
const ui=await import("../apps/web/src/shared/ui.js");
const {decide,effective,follow,forgetAccount}=await import("../apps/web/src/shared/consent.js");
const {Feed,visited,searched,renewFeed}=await import("../apps/web/src/features/feed.js");
const {Preferences}=await import("../apps/web/src/features/account.js");
const KEY="nadeuri-v1:",wait=()=>new Promise(ok=>setTimeout(ok,5));
const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n?.props?[n,...nodes(n.props.children)]:[];
const words=n=>Array.isArray(n)?n.map(words).join(""):n?.props?words(n.props.children):String(n??"");

function clock(t,start){
  const real=Date.now;let now=Date.parse(start);
  Date.now=()=>now;t.after(()=>{Date.now=real;});
  const Real=globalThis.Date;
  globalThis.Date=class extends Real{constructor(...a){super(...(a.length?a:[now]));}};
  t.after(()=>{globalThis.Date=Real;});
  return ms=>{now+=ms;};
}
function browser(t,answer=()=>({sections:[{title:"회원님을 위한 추천",ids:["a"]}],theme:null,plan:null})){
  storage.clear();tab.clear();storage.set(KEY+"consent:guest",'"on-3"');follow(null);
  const sent=[];t.after(()=>{globalThis.fetch=realFetch;});
  globalThis.fetch=async(url,o)=>{sent.push({url,headers:o.headers,body:o.body&&JSON.parse(o.body)});
    const r=answer(url);return r.status?{ok:false,status:r.status,json:async()=>({error:"x"})}:{ok:true,status:200,json:async()=>r};};
  const s={items:[{id:"a",name:"a",tags:[]}],recent:[],favs:[],hidden:[],prefs:{enabled:true,tags:[]},region:"전체",category:"전체",visit:"전체",detail:null};
  // 새 화면은 발견을 다시 누른 것과 같다.
  const page=(patch={})=>{
    renewFeed();
    const f=new Feed({s:{...s,...patch}});
    f.setState=(v,cb)=>{f.state={...f.state,...(typeof v==="function"?v(f.state):v)};cb?.();};
    f.next=async change=>{const old=f.props;f.props={s:{...old.s,...change}};f.componentDidUpdate(old);await wait();};
    return f;
  };
  return {sent,page};
}
test("a saved recommendation is reused for ten minutes and never refreshed by itself",async t=>{
  const {sent,page}=browser(t),pass=clock(t,"2026-12-23T01:00:00Z");
  await page().load();assert.equal(sent.length,1);
  const again=page();await again.load();
  assert.equal(sent.length,1);assert.deepEqual(again.state.sections[0].ids,["a"]);
  pass(599000);await page().load();assert.equal(sent.length,1);
  pass(1000);assert.equal(sent.length,1);
  await again.load();assert.equal(sent.length,1);
  await page().load();assert.equal(sent.length,2);
  const source=readFileSync("apps/web/src/features/feed.js","utf8");assert.ok(!/setInterval|setTimeout/.test(source));
});
test("any change that affects recommendations makes the saved one unusable",async t=>{
  const {sent,page}=browser(t);
  await page().load();
  const cases={
    taste:{prefs:{enabled:true,tags:["한지"]}},favorite:{favs:["a"]},hidden:{hidden:["b"]},
    closed:{items:[{id:"a",name:"a",tags:[],operation:"휴업"}]},price:{items:[{id:"a",name:"a",tags:[],price:1}]},
    removed:{items:[]},account:{user:{id:"m"}},consent:{prefs:{enabled:false,tags:[]}},
  };
  for(const [name,patch] of Object.entries(cases)){
    const n=sent.length;await page(patch).load();assert.equal(sent.length,n+1,name);
    await page().load();assert.equal(sent.length,n+2,name+" back");
  }
  for(const [path,body] of [["booking/pay",{id:1}],["transactions/action",{id:1}],["login",{}],["logout",{}]]){
    const n=sent.length;await ui.api(path,body);await page().load();assert.equal(sent.length,n+2,path);
  }
  const n=sent.length;await ui.api("booking/availability?id=a");await page().load();assert.equal(sent.length,n+1);
});
test("the Korean midnight starts a new recommendation and UTC midnight does not",async t=>{
  const {sent,page}=browser(t),pass=clock(t,"2026-12-23T14:58:00Z");
  await page().load();
  pass(60000);await page().load();assert.equal(sent.length,1);
  pass(120000);await page().load();assert.equal(sent.length,2);
  pass(9*3600000-240000);await page().load();assert.equal(sent.length,3); // 23:58 UTC
  pass(240000);await page().load();assert.equal(sent.length,3);
});
test("a refused request keeps the list on screen and the next change asks again",async t=>{
  let busy=false;
  const {sent,page}=browser(t,()=>busy?{status:429}:{sections:[{title:"s",ids:["a"]}],theme:null,plan:null});
  const f=page();await f.load();busy=true;renewFeed();await f.next({favs:["a"]});
  assert.equal(sent.length,2);assert.ok(f.state.error);assert.equal(f.state.sections.length,1);
  busy=false;await f.next({recent:["a"]});assert.equal(sent.length,3);assert.equal(f.state.error,"");
});
test("no taste record is made before consent or after refusal, and account data is kept apart",async t=>{
  const {sent,page}=browser(t);
  const keys=()=>[...storage.keys()].filter(k=>/recent|seenAt|search|impressions/.test(k));
  for(const answer of [null,"off"]){
    storage.clear();if(answer)storage.set(KEY+"consent:guest",JSON.stringify(answer));
    assert.deepEqual(visited(null,["b"],"a"),[]);searched(null,["한지"]);
    assert.deepEqual(keys(),[]);
    assert.equal(effective({enabled:true,tags:[]},null).enabled,false);
  }
  decide(null,true);visited(null,[],"a");searched(null,["한지"]);assert.equal(keys().length,4);
  await ui.api("me");assert.equal(sent.at(-1).headers["X-Personalization"],"on");
  await page().load();assert.ok(tab.has(KEY+"feed"));
  storage.set(KEY+"seenAt:m","{}");
  decide(null,false);
  assert.deepEqual(keys(),[KEY+"seenAt:m"]);assert.ok(!tab.has(KEY+"feed"));
  await ui.api("me");assert.equal(sent.at(-1).headers["X-Personalization"],"off");
  await page({recent:["a"],favs:["a"],prefs:{enabled:false,tags:["한지"]}}).load();
  const {body}=sent.at(-1);
  for(const k of ["recent","favs","planned","searches","seenAt","searchAt","impressions"])assert.equal(body[k],undefined,k);
  assert.deepEqual(body.tags,[]);
  decide({id:"m"},true);storage.set(KEY+"hidden:m","[]");forgetAccount({id:"m"});
  assert.ok(![...storage.keys()].some(k=>k.endsWith(":m")));
});
test("the consent box is not checked in advance",async t=>{
  browser(t);storage.set(KEY+"guest-prefs",JSON.stringify({tags:[],enabled:true}));
  for(const allowed of [false,true]){
    const p=new Preferences({guest:true,allowed,registry:{tags:[]}});
    p.setState=v=>Object.assign(p.state,v);
    assert.equal(p.state.enabled,false);await p.componentDidMount();assert.equal(p.state.enabled,allowed);
  }
});
test("hidden places are listed and each can be shown again",t=>{
  const {page}=browser(t),calls=[];
  const f=page({items:[{id:"a",name:"가",tags:[],region:"서울",group:"관광지"},{id:"b",name:"나",tags:[],region:"서울",group:"숙소"}],hidden:["b","gone"]});
  Object.assign(f.props,{hide:(...a)=>calls.push(a),showAll:()=>calls.push("all")});
  const box=nodes(f.render()).find(n=>n.props.className==="hidden49");
  assert.match(words(box),/숨긴 장소 1.*나서울/);
  for(const b of nodes(box).filter(n=>n.type==="button"))b.props.onClick();
  assert.deepEqual(calls,[["b",false],"all"]);
  assert.equal(nodes(page().render()).find(n=>n.props.className==="hidden49"),undefined);
});

test("running work, waiting work and one owner stay within their limits",async()=>{
  const run=gate({running:2,waiting:3}),open=[];let now=0,most=0;
  const job=()=>new Promise(ok=>{most=Math.max(most,++now);open.push(()=>{now--;ok("done");});});
  const jobs=["a","b","c","d","e"].map(o=>run(o,job));
  await assert.rejects(run("f",job),e=>e.status===429);
  assert.equal(open.length,2);
  while(open.length){open.shift()();await wait();}
  assert.deepEqual(await Promise.all(jobs),Array(5).fill("done"));assert.equal(most,2);
  await assert.rejects(run("a",async()=>{throw Error("broken");}),/broken/);
  await assert.rejects(run("a",async()=>{throw Error("broken");}),/broken/);
  assert.equal(await run("a",async()=>"free"),"free");
  const own=gate({running:9}),many=Array.from({length:4},()=>own("x",job));
  await assert.rejects(own("x",job),e=>e.status===429);
  const other=own("y",job);await wait();open.forEach(f=>f());await Promise.all([...many,other]);
});
test("the minute allowance is counted per person and returns",()=>{
  let now=0;const use=perMinute(3,()=>now);
  use("a");use("a");use("a");assert.throws(()=>use("a"),e=>e.status===429);use("b");
  now=60000;use("a");
});
test("wrong feed fields are refused and long lists from older pages are accepted",()=>{
  for(const bad of [{tags:"한지"},{tags:[1]},{tagIds:{includes:1}},{hidden:[null]},{recent:["x".repeat(101)]},{seenAt:[]},{seenAt:{a:1}},
    {impressions:{a:"1"}},{region:{}},{date:"2026-13-40"},{date:"2026-02-31"},{date:20261223},{time:"25:00"},{party:0},{party:[1]},{party:""},{enabled:"yes"},{enabled:""},{tagIds:""},{seenAt:null},{tags:null}])
    assert.throws(()=>validateFeed(bad),e=>e.status===400,JSON.stringify(bad));
  validateFeed({hidden:Array.from({length:5000},(_,i)=>"p"+i),date:"",time:"",region:"전체",party:"2",enabled:true,impressions:{a:3}});
});
test("samples stay at 60, live for a day and do not repeat",async t=>{
  const pass=clock(t,"2026-12-23T01:00:00Z");
  const ids=Array.from({length:40},(_,i)=>"p"+i),show=title=>expose("s",{analysis:ids.map(id=>({id})),baseline:ids,sections:[{title,ids}]});
  show("t");show("t");assert.equal(samples("s").length,40);
  await record("s","p0","click");show("t");
  assert.equal(samples("s").length,41);assert.equal(samples("s")[0].outcomes[0].action,"click");
  show("u");assert.equal(samples("s").length,60);
  pass(86400000);assert.equal(samples("s").length,0);
  sweep();assert.equal(activityFor("s").length,0);
});

test("search vectors follow every text change and are reused otherwise",async()=>{
  const items=await catalogue(),first=currentVectors(items),edit=(i,patch)=>items.map((p,n)=>n===i?{...p,...patch}:p);
  assert.equal(currentVectors(items.map(p=>({...p,price:1,operation:"휴업"}))),first);
  const text=currentVectors(edit(0,{description:"처음보는단어"}));
  assert.ok(text.vocabulary.includes("처음보는단어"));
  // Same number of places, different place.
  const swapped=currentVectors(edit(0,{id:"replaced"}));
  assert.ok(swapped.vectors.replaced);assert.equal(swapped.vectors[items[0].id],undefined);
  const tagged=currentVectors(edit(0,{tags:["한지"]}));assert.notDeepEqual(tagged.vectors[items[0].id],first.vectors[items[0].id]);
  assert.deepEqual(currentVectors(items).vectors,first.vectors);
  const before=currentVectors(items),id=n=>publicTags().tags.find(t=>t.name===n).id;
  change({revision:publicTags().revision,action:"relation",from:id("도자기"),to:id("한옥"),type:"관련 개념"});
  assert.notEqual(currentVectors(items),before);
});

async function service(t){
  const server=http.createServer(handler);await new Promise(ok=>server.listen(0,"127.0.0.1",ok));t.after(()=>server.close());
  globalThis.fetch=realFetch;
  const base="http://127.0.0.1:"+server.address().port+"/api/";
  const raw=(path,{body,method,cookie="",headers={}}={})=>fetch(base+path,{method:method||(body===undefined?"GET":"POST"),
    headers:{"Content-Type":"application/json",cookie,...headers},body:body===undefined?undefined:typeof body==="string"?body:JSON.stringify(body)});
  const member=async id=>{
    const user={id,password:"FeedCheck492",nickname:id,email:id+"@example.test",terms:true,privacy:true};
    const made=await (await raw("register",{body:await signupBody(base,user)})).json();
    await raw("verify",{body:verifyBody(made,user.password)});
    const r=await raw("login",{body:user}),cookie=r.headers.get("set-cookie").split(";")[0],me=await r.json();
    await raw("preferences/consent",{body:{enabled:true,version:3,base:(await raw("preferences",{cookie})).headers.get("x-consent-revision")},cookie});
    return {id:me.id,call:(path,body,o={})=>raw(path,{body,cookie,...o})};
  };
  return {raw,member,base};
}
test("broken input is answered with 400 on every route",async t=>{
  const {raw}=await service(t);
  for(const body of ["null","[]","1",'"a"',"{"])for(const path of ["feed","search","login","recovery/request"])
    assert.equal((await raw(path,{body})).status,400,path+body);
  assert.equal((await raw("feed",{body:{tagIds:{includes:1}}})).status,400);
  assert.equal((await raw("feed",{body:{hidden:["가".repeat(100)].concat(Array.from({length:1800},(_,i)=>(i+"가".repeat(95))))}})).status,413);
});
test("a member keeps hidden places on the account",async t=>{
  const {member}=await service(t),a=await member("hide492a"),b=await member("hide492b");
  const list=async(m,...x)=>(await (await m.call("hidden",...x)).json());
  assert.deepEqual(await (await a.call("feedback",{id:"demo-g1",hidden:true})).json(),{ok:true});
  assert.deepEqual(await list(a),["demo-g1"]);assert.deepEqual(await list(b),[]);
  const seen=async(m,body={})=>(await (await m.call("feed",body)).json()).analysis.map(x=>x.id);
  assert.ok(!(await seen(a)).includes("demo-g1"));assert.ok((await seen(b)).includes("demo-g1"));
  const both=await seen(a,{hidden:["demo-g2"]});assert.ok(!both.includes("demo-g1")&&!both.includes("demo-g2"));
  await a.call("feedback",{id:"demo-g1",hidden:false});assert.ok((await seen(a)).includes("demo-g1"));
  assert.deepEqual(await list(a,{ids:["demo-g1","demo-g2","missing"]}),["demo-g1","demo-g2"]);
  assert.deepEqual(await list(a,undefined,{method:"DELETE"}),[]);
  for(const ids of [undefined,[],"x",[1],Array(501).fill("a")])assert.equal((await a.call("hidden",{ids})).status,400);
  assert.equal((await a.call("me",undefined,{method:"DELETE"})).status,200);assert.equal((await a.call("hidden")).status,401);
});
test("without consent the server records nothing and recommends without history",async t=>{
  const {member}=await service(t),m=await member("quiet492"),off={headers:{"X-Personalization":"off"}},on={headers:{"X-Personalization":"on"}};
  await m.call("preferences",{tags:["한지"]});
  const use=async o=>{
    await m.call("places/demo-g1",undefined,o);await m.call("activity",{id:"demo-g1",action:"click"},o);
    await m.call("favorites",{id:"demo-g1",on:true},o);await m.call("feedback",{id:"demo-g2",hidden:true},o);
    const f=await (await m.call("feed",{},o)).json();
    await m.call("favorites",{id:"demo-g1",on:false},o);
    return f;
  };
  const plain=await use(off);
  assert.deepEqual(plain.tagIds,[]);assert.ok(plain.analysis.every(x=>x.behavior===null));
  assert.equal(activityFor(m.id).length,0);assert.equal(samples(m.id).length,0);
  assert.deepEqual(await (await m.call("hidden")).json(),["demo-g2"]);
  const used=await use(on);assert.ok(used.tagIds.length);
  assert.deepEqual(activityFor(m.id).map(x=>x.action),["view","click","favorite","not_interested","unfavorite"]);
  await m.call("preferences/consent",{enabled:false,version:3});await use(on);
  assert.equal(activityFor(m.id).length,0);
});
test("a member may ask 30 times a minute and another member is not affected",async t=>{
  const {member}=await service(t),a=await member("many492a"),b=await member("many492b");
  for(let i=0;i<30;i++)assert.equal((await a.call("feed",{summary:true})).status,200,String(i));
  const over=await a.call("feed",{summary:true});assert.equal(over.status,429);assert.ok((await over.json()).error);
  assert.equal((await b.call("feed",{summary:true})).status,200);
});
test("an unchanged catalogue is not sent twice and a changed one is",async t=>{
  const {base,member}=await service(t);
  const get=tag=>new Promise((ok,no)=>http.get(base+"catalogue",{headers:tag?{"If-None-Match":tag}:{}},r=>{
    const parts=[];r.on("data",d=>parts.push(d)).on("end",()=>ok({status:r.statusCode,headers:r.headers,size:Buffer.concat(parts).length}));}).on("error",no));
  const first=await get();assert.equal(first.status,200);assert.equal(first.headers["cache-control"],"private, no-cache");
  const same=await get(first.headers.etag);assert.equal(same.status,304);assert.equal(same.size,0);
  assert.equal((await get('W/"other"')).status,200);
  assert.ok(member);
});
test("home recommendations do not depend on list copies of hidden places",async()=>{
  const items=await catalogue(),ids=items.slice(0,5).map(p=>p.id);
  const a=await feed({hidden:ids}),b=await feed({hidden:[...ids,...ids]});
  assert.deepEqual(a.analysis,b.analysis);assert.ok(!a.analysis.some(x=>ids.includes(x.id)));
});

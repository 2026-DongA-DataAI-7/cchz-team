import "./fixture-env.js";
import {agree,signupBody,verifyBody} from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import http from "node:http";
import net from "node:net";
const {handler}=await import("../apps/api/src/server.js");
const {activityFor,begin,end,eraseSamples,expose,outcome,personal,samples}=await import("../apps/api/src/modules/recommend/observations.js");
const {favorites}=await import("../apps/api/src/modules/activity/index.js");
const {hiddenPlaces}=await import("../apps/api/src/modules/activity/hidden.js");
const ctx=vm.createContext({console});
vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
globalThis.React=ctx.React;
const realFetch=globalThis.fetch,storage=new Map(),tab=new Map();
const area=map=>({getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)});
globalThis.localStorage=area(storage);globalThis.sessionStorage=area(tab);
globalThis.window??={dispatchEvent(){}};
const ui=await import("../apps/web/src/shared/ui.js");
const {Feed,renewFeed}=await import("../apps/web/src/features/feed.js");
const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n?.props?[n,...nodes(n.props.children)]:[];
const words=n=>Array.isArray(n)?n.map(words).join(""):n?.props?words(n.props.children):String(n??"");
const ON={"X-Personalization":"on"},wait=ms=>new Promise(ok=>setTimeout(ok,ms));

async function service(t){
  globalThis.fetch=realFetch;
  const server=http.createServer(handler);await new Promise(ok=>server.listen(0,"127.0.0.1",ok));t.after(()=>server.close());
  const port=server.address().port,base="http://127.0.0.1:"+port+"/api/";
  const raw=(path,{body,method,headers={}}={})=>fetch(base+path,{method:method||(body===undefined?"GET":"POST"),
    headers:{"Content-Type":"application/json",...headers},body:body===undefined?undefined:JSON.stringify(body)});
  const member=async id=>{
    const user={id,password:"FeedCheck493",nickname:id,email:id+"@example.test",terms:true,privacy:true};
    const made=await (await raw("register",{body:await signupBody(base,user)})).json();
    await raw("verify",{body:verifyBody(made,user.password)});
    const r=await raw("login",{body:user}),cookie=r.headers.get("set-cookie").split(";")[0],me=await r.json();
    await raw("preferences/consent",{body:{enabled:true,version:3,base:(await raw("preferences",{headers:{cookie}})).headers.get("x-consent-revision")},headers:{cookie}});
    const call=(path,body,headers=ON,method)=>raw(path,{body,method,headers:{cookie,...headers}});
    // Sends the headers, runs `between`, then finishes the body.
    const slow=(path,body,between)=>new Promise((ok,no)=>{
      const text=JSON.stringify(body),s=net.connect(port,"127.0.0.1");let out="";
      s.on("data",d=>out+=d).on("error",no).on("close",()=>ok(Number(out.split(" ")[1])));
      s.write(`POST /api/${path} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nContent-Type: application/json\r\nX-Personalization: on\r\nCookie: ${cookie}\r\nConnection: close\r\nContent-Length: ${text.length}\r\n\r\n${text[0]}`);
      wait(40).then(between).then(()=>s.write(text.slice(1)),no);
    });
    return {id:me.id,call,slow};
  };
  return {raw,member};
}
test("only an explicit yes is recorded",async t=>{
  const {raw,member}=await service(t),m=await member("only493");
  const use=async h=>{await m.call("places/demo-g1",undefined,h);await m.call("activity",{id:"demo-g1",action:"click"},h);await m.call("feed",{},h);
    return [activityFor(m.id).length,samples(m.id).length>0];};
  for(const h of [{},{"X-Personalization":"off"},{"X-Personalization":"yes"},{"X-Personalization":""}])assert.deepEqual(await use(h),[0,false],JSON.stringify(h));
  assert.deepEqual(await use(ON),[2,true]);
  // A guest page cannot ask for personal results while saying no.
  const guest=async headers=>(await raw("feed",{body:{enabled:true,tags:["한지"],recent:["demo-g2"]},headers})).json();
  const refused=await guest({"X-Personalization":"off"});
  assert.deepEqual(refused.tagIds,[]);assert.ok(refused.analysis.every(x=>x.behavior===null));
  assert.ok((await guest(ON)).tagIds.length);
});
test("another person's request never becomes the owner's activity",async()=>{
  await agree("customer");
  const as=(who,on,owner)=>personal.run({on,owner:()=>who},()=>outcome(owner,"p","cancelled"));
  await outcome("customer","p","cancelled");await as("partner",true,"customer");await as("customer",false,"customer");
  assert.equal(activityFor("customer").length,0);
  await as("customer",true,"customer");assert.equal(activityFor("customer").length,1);
});
test("a request that ends after withdrawal leaves nothing behind",async t=>{
  const {member}=await service(t);
  for(const [i,[path,body]] of [["feed",{}],["favorites",{id:"demo-g1",on:true}],["activity",{id:"demo-g1",action:"click"}],["feedback",{id:"demo-g1",hidden:true}],["hidden",{ids:["demo-g1"]}]].entries()){
    const m=await member("gone493"+i);
    const status=await m.slow(path,body,async()=>assert.equal((await m.call("me",undefined,ON,"DELETE")).status,200));
    assert.equal(status,401,path);
    assert.deepEqual([samples(m.id).length,activityFor(m.id).length,(await favorites(m.id)).length,(await hiddenPlaces(m.id)).length],[0,0,0,0],path);
  }
});
test("refusal removes samples and stops a running request, even after a new yes",async t=>{
  const {member}=await service(t),m=await member("back493");
  await m.call("feed",{});assert.ok(samples(m.id).length);
  const save=async enabled=>m.call("preferences/consent",{enabled,version:3,...(enabled?{base:(await m.call("preferences")).headers.get("x-consent-revision")}:{})});
  await save(false);assert.equal(samples(m.id).length,0);
  await save(true);await m.call("feed",{});assert.ok(samples(m.id).length);
  const a=begin("x"),b=begin("x"),other=begin("y");
  eraseSamples("x");const later=begin("x");
  assert.deepEqual([a.valid,b.valid,other.valid,later.valid],[false,false,true,true]);
  const result={analysis:[{id:"p"}],baseline:["p"],sections:[{title:"t",ids:["p"]}]};
  assert.equal(expose("x",result,a),false);assert.equal(samples("x").length,0);
  assert.equal(expose("x",result,later),true);assert.equal(samples("x").length,1);
  for(const run of [a,b,later])end("x",run);end("y",other);
});
test("withdrawal or refusal among several feed requests leaves no samples",async t=>{
  const {member}=await service(t);
  for(const [name,stop] of [["calcgone493",m=>m.call("me",undefined,ON,"DELETE")],["calcoff493",m=>m.call("preferences/consent",{enabled:false,version:3})]]){
    const m=await member(name),jobs=[];
    for(let i=0;i<4;i++)jobs.push(m.call("feed",{}));
    jobs.push(stop(m));for(let i=0;i<4;i++)jobs.push(m.call("feed",{}));
    await Promise.all(jobs);
    assert.equal(samples(m.id).length,0,name);
  }
});

const place=(id,more={})=>({id,name:id,tags:[],region:"서울",group:"관광지",...more});
function page(t){
  storage.clear();tab.clear();storage.set("nadeuri-v1:consent:guest",'"on-3"');
  t.after(()=>{globalThis.fetch=realFetch;});
  const net={fail:false,sent:0,etag:"W/\"1\"",list:[place("a"),place("b")]};
  globalThis.fetch=async url=>{
    if(url==="/api/catalogue")return {ok:true,headers:new Headers(net.etag?{ETag:net.etag}:{}),json:async()=>structuredClone(net.list)};
    net.sent++;
    return net.fail?{ok:false,json:async()=>({error:"x"})}:{ok:true,json:async()=>({sections:[{title:"추천",ids:["a","b"]}],theme:{id:"a",tag:"한지"},
      plan:{date:"2026-12-24",region:"서울",duration:"",stops:[{id:"a",name:"가"},{id:"b",name:"나"}]}})};
  };
  const base={recent:[],favs:[],hidden:[],prefs:{enabled:true,tags:[]},region:"전체",category:"전체",visit:"전체",detail:null,meta:{tagRegistry:{revision:1,contentVersion:0}}};
  const open=async patch=>{
    renewFeed();
    const f=new Feed({s:{...base,items:await ui.api("catalogue"),...patch}});
    f.setState=(v,cb)=>{f.state={...f.state,...(typeof v==="function"?v(f.state):v)};cb?.();};
    f.next=async change=>{const old=f.props;f.props={s:{...old.s,...change}};f.componentDidUpdate(old);await wait(3);};
    await f.load();return f;
  };
  return {net,open};
}
const plan=f=>words(f.render()).includes("취향을 따라 떠나는 여행 플랜");
test("발견 화면에는 추천 장소 한 곳을 크게 소개하는 배너가 없다",async t=>{
  const {open}=page(t),f=await open(),links=nodes(f.render()).filter(n=>n.props.href==="/place/a"&&n.type==="a");
  assert.ok(words(f.render()).includes("취향 Zone"));
  assert.ok(!links.some(n=>/theme/.test(n.props.className||"")));assert.ok(!words(f.render()).includes("상세보기"));
});
test("the saved feed follows the server's list tag and the tag dictionary",async t=>{
  const {net,open}=page(t);
  await open();await open();assert.equal(net.sent,1);
  net.etag='W/"2"';await open();assert.equal(net.sent,2);await open();assert.equal(net.sent,2);
  await open({meta:{tagRegistry:{revision:2,contentVersion:0}}});assert.equal(net.sent,3);
  await open({meta:{tagRegistry:{revision:2,contentVersion:1}}});assert.equal(net.sent,4);
  net.etag=null;const f=await open();assert.equal(net.sent,5);await open();assert.equal(net.sent,6);
  // The same list object on one page is still the same list.
  await f.next({tags:[]});assert.equal(net.sent,6);
});
test("hidden, closed and suspended places leave the list and the draft plan at once",async t=>{
  const {net,open}=page(t),f=await open();assert.ok(plan(f));
  net.fail=true;
  for(const change of [{hidden:["a"]},{items:[place("a",{operation:"휴업"}),place("b")]},{items:[place("a",{suspended:true}),place("b")]},{items:[place("b")]}]){
    await f.next({hidden:[],items:[place("a"),place("b")]});assert.ok(plan(f));
    await f.next(change);assert.ok(!plan(f),JSON.stringify(change));
    const rows=nodes(f.render()).filter(n=>n.props.title==="추천").flatMap(n=>n.props.rows.map(p=>p.id));
    assert.deepEqual(rows,["b"]);
  }
});
test("refusal clears personal results even when the next request fails",async t=>{
  const {net,open}=page(t),f=await open();net.fail=true;
  await f.next({prefs:{enabled:false,tags:[]}});
  assert.equal(f.state.sections,null);assert.equal(f.state.plan,null);assert.ok(f.state.error);assert.ok(!plan(f));
  // An ordinary failure still keeps the list.
  net.fail=false;await f.next({region:"서울"});net.fail=true;await f.next({region:"부산"});assert.equal(f.state.sections.length,1);
});
test("the consent header follows an answer given in another tab",async t=>{
  page(t);const {follow}=await import("../apps/web/src/shared/consent.js");
  const seen=[];globalThis.fetch=async(url,o)=>{seen.push(o.headers["X-Personalization"]);return {ok:true,json:async()=>({})};};
  follow(null);await ui.api("me");
  storage.set("nadeuri-v1:consent:guest",'"off"');await ui.api("me");
  storage.delete("nadeuri-v1:consent:guest");await ui.api("me");
  assert.deepEqual(seen,["on","off","off"]);
});

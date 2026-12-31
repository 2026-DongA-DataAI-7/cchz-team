import "./fixture-env.js";
import {account,record,signupBody,verifyBody} from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
const {handler}=await import("../apps/api/src/server.js");
const {group,period}=await import("../apps/api/src/modules/insights/index.js");
const {eraseSamples}=await import("../apps/api/src/modules/recommend/observations.js");
async function service(t){
  const server=http.createServer(handler);await new Promise(ok=>server.listen(0,"127.0.0.1",ok));t.after(()=>server.close());
  const base="http://127.0.0.1:"+server.address().port+"/api/";
  const raw=(path,body,cookie="")=>fetch(base+path,{method:body?"POST":"GET",headers:{"Content-Type":"application/json",cookie},body:body&&JSON.stringify(body)});
  const login=async body=>{const r=await raw("login",body);assert.equal(r.status,200);return r.headers.get("set-cookie").split(";")[0];};
  return {base,raw,login};
}
test("the period is the last 30 finished Korean days",()=>{
  const at=s=>{const {from,to,start,end}=period(Date.parse(s));return [from,to,new Date(start).toISOString(),new Date(end).toISOString()];};
  const day=["2026-11-23","2026-12-22","2026-11-22T15:00:00.000Z","2026-12-22T15:00:00.000Z"];
  assert.deepEqual(at("2026-12-22T15:00:00Z"),day);assert.deepEqual(at("2026-12-23T14:59:59Z"),day);
  assert.equal(at("2026-12-23T15:00:00Z")[1],"2026-12-23");
});
test("groups under five people are left out and SQL text numbers are read",()=>{
  const rows=[["a","view","40","9"],["a","favorite","6","4"],["b","view","7","12"],["c","click","9","4"],["d","click",5,5]].map(([id,type,total,people])=>({id,name:id,type,total,people}));
  assert.deepEqual(group(rows),[{id:"b",name:"b",counts:{view:{total:7,people:12}}},{id:"a",name:"a",counts:{view:{total:40,people:9}}},{id:"d",name:"d",counts:{click:{total:5,people:5}}}]);
});
test("only an administrator reads it, and it names no member",async t=>{
  const {base,raw,login}=await service(t);
  const user={id:"stat494",password:"StatCheck494",nickname:"stat494",email:"stat494@example.test",terms:true,privacy:true};
  const made=await (await raw("register",await signupBody(base,user))).json();await raw("verify",verifyBody(made,user.password));
  assert.equal((await raw("insights/places")).status,403);
  assert.equal((await raw("insights/places",undefined,await login(user))).status,403);
  const admin=await login(account);
  for(let i=0;i<5;i++){await record("secret-member-"+i,"demo-g1","view");if(i<4)await record("secret-member-"+i,"demo-g2","view");}
  const r=await raw("insights/places",undefined,admin),text=await r.text(),data=JSON.parse(text);
  assert.equal(r.status,200);assert.ok(!text.includes("secret-member"));
  assert.deepEqual(data.places.map(p=>[p.id,p.counts]),[["demo-g1",{view:{total:5,people:5}}]]);
  assert.ok(data.places[0].name);assert.equal(data.minPeople,5);assert.equal(data.placeCount,1);
  eraseSamples("secret-member-0");
  assert.equal((await (await raw("insights/places",undefined,admin)).json()).placeCount,0);
  for(const n of ["0","501","x","1.5"])assert.equal((await raw("insights/places?limit="+n,undefined,admin)).status,400);
});
test("a yes given before statistics were mentioned asks again",async()=>{
  globalThis.React??={Component:class{}};
  const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  globalThis.sessionStorage=globalThis.localStorage;
  const {allowed,consent,decide}=await import("../apps/web/src/shared/consent.js");
  store.set("nadeuri-v1:consent:guest",'"on"');assert.equal(consent(null),null);assert.equal(allowed(null),false);
  store.set("nadeuri-v1:consent:guest",'"off"');assert.equal(consent(null),"off");
  decide(null,true);assert.equal(allowed(null),true);
});

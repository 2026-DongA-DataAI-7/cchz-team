import "./fixture-env.js";
import {signupBody,verifyBody} from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {readFileSync} from "node:fs";
// The page modules read these when they load.
globalThis.React??={Component:class{constructor(p){this.props=p;}}};
const {handler}=await import("../apps/api/src/server.js");
const {consentedSince,CONSENT_VERSION,STATS_VERSIONS}=await import("../apps/api/src/modules/activity/preferences.js");
const {activityFor,samples}=await import("../apps/api/src/modules/recommend/observations.js");
const {storeWeeks,WEEKLY_SQL}=await import("../apps/api/src/modules/insights/weekly.js");
const {COUNTED}=await import("../apps/api/src/modules/insights/index.js");
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const realFetch=globalThis.fetch;
async function member(t,id){
  const server=http.createServer(handler);await new Promise(ok=>server.listen(0,"127.0.0.1",ok));t.after(()=>server.close());
  const base="http://127.0.0.1:"+server.address().port+"/api/",user={id,password:"Consent496",nickname:id,email:id+"@example.test",terms:true,privacy:true};
  let cookie="";
  const call=async(path,body)=>{
    if(body?.enabled)body={...body,base:(await realFetch(base+"preferences",{headers:{cookie}})).headers.get("x-consent-revision")};
    const r=await realFetch(base+path,{method:body?"POST":"GET",headers:{"Content-Type":"application/json","X-Personalization":"on",cookie},body:body&&JSON.stringify(body)});
    if(path==="login")cookie=r.headers.get("set-cookie").split(";")[0];
    return {status:r.status,json:await r.json()};};
  await call("verify",verifyBody((await call("register",await signupBody(base,user))).json,user.password));
  return {id:(await call("login",user)).json.id,call};
}
const YES={enabled:true,version:3};
test("a new member has agreed to nothing and nothing is recorded",async t=>{
  const {id,call}=await member(t,"fresh496");
  assert.deepEqual((await call("preferences")).json,{tags:[],enabled:false,answered:false});
  await call("places/demo-g1");await call("feed",{});
  assert.deepEqual([activityFor(id).length,samples(id).length],[0,0]);
});
test("saving tags from any page keeps consent, records and samples",async t=>{
  const {id,call}=await member(t,"tags496");
  await call("preferences/consent",YES);await call("places/demo-g1");await call("feed",{});
  const before=[activityFor(id).length,samples(id).length];assert.ok(before.every(Boolean));
  const saved=await call("preferences",{tags:["한지"]});
  assert.deepEqual(saved.json,{tags:["한지"],enabled:true,answered:true});
  // An older page cannot say whether false is a refusal, so nothing at all is changed.
  for(const enabled of [false,true]){
    const old=await call("preferences",{tags:["도자기"],enabled});
    assert.equal(old.status,409);assert.match(old.json.error,/새로고침/);
  }
  assert.deepEqual((await call("preferences")).json,saved.json);
  assert.deepEqual([activityFor(id).length,samples(id).length],before);
});
test("refusal deletes records but not tags, and a new yes finds the tags again",async t=>{
  const {id,call}=await member(t,"again496");
  await call("preferences",{tags:["한지","도자기"]});await call("preferences/consent",YES);await call("places/demo-g1");
  assert.deepEqual((await call("preferences/consent",{enabled:false,version:3})).json,{tags:["한지","도자기"],enabled:false,answered:true});
  assert.deepEqual([activityFor(id).length,samples(id).length,consentedSince(id)],[0,0,null]);
  assert.deepEqual((await call("preferences/consent",YES)).json,{tags:["한지","도자기"],enabled:true,answered:true});
});
test("a repeated yes keeps its first time and a refusal never creates one",async t=>{
  const {id,call}=await member(t,"time496"),wait=()=>new Promise(ok=>setTimeout(ok,5));
  await call("preferences/consent",{enabled:false,version:3});assert.equal(consentedSince(id),null);
  await call("preferences/consent",YES);const first=consentedSince(id);assert.ok(first);
  await wait();await call("preferences/consent",YES);await call("preferences",{tags:["한지"]});assert.equal(consentedSince(id),first);
  await call("preferences/consent",{enabled:false,version:3});await wait();await call("preferences/consent",YES);assert.ok(consentedSince(id)>first);
});
test("a yes counts only for the current wording, a refusal always",async t=>{
  const {call}=await member(t,"version496");
  for(const version of [undefined,2,4,"3"])assert.equal((await call("preferences/consent",{enabled:true,version})).status,409,String(version));
  for(const enabled of [undefined,"false",0,null])assert.equal((await call("preferences/consent",{enabled,version:3})).status,400,String(enabled));
  await call("preferences/consent",YES);
  assert.deepEqual((await call("preferences/consent",{enabled:false})).json,{tags:[],enabled:false,answered:false});
});
test("page, server, statistics and schema agree on consent",async()=>{
  const {VERSION}=await import("../apps/web/src/shared/consent.js");
  assert.equal(VERSION,CONSENT_VERSION);assert.ok(STATS_VERSIONS.includes(CONSENT_VERSION));
  assert.ok(WEEKLY_SQL.includes(COUNTED));assert.ok(read("apps/api/src/modules/insights/index.js").includes("AND ${COUNTED}"));
  assert.match(COUNTED,/interest_version IN \(3\) AND e\.created_at>=m\.interest_consented_at/);
  const schema=read("database/nadeuri_v5.0.0_schema.sql"),move=read("database/history/migrations/migrate_v4.9.5_to_v4.9.6.sql");
  assert.match(schema,/`interest_enabled` BOOLEAN NOT NULL DEFAULT FALSE/);
  assert.ok(!/DELETE|TRUNCATE|activity_event|NOW\(/.test(move));assert.match(move,/SET `interest_enabled` = 0/);
  const check=/CONSTRAINT `ck_member_5` .*/;assert.equal(move.match(check)[0].replace(/;$/,""),schema.match(check)[0]);
});
test("weeks that are too old are logged only when real statistics were lost",async t=>{
  const seen=[],warn=console.warn;console.warn=(...a)=>seen.push(a.join(" "));t.after(()=>{console.warn=warn;});
  const now=Date.parse("2026-12-23T04:00:00Z");
  const run=(newest,weeks)=>{
    const c={query:async()=>[[]],execute:async()=>[[]],beginTransaction(){},commit(){},rollback(){},release(){}};
    return storeWeeks(now,{getConnection:async()=>c,query:async sql=>[[sql.includes("MAX(period_start)")?{newest}:{weeks}]]});
  };
  await run(null,"0");await run("2026-08-03","0");await run("2026-10-19","5");await run("2026-12-07","5");assert.deepEqual(seen,[]);
  await run("2026-08-03","5");assert.equal(seen.length,1);assert.match(seen[0],/5 finished week\(s\) before 2026-10-26/);
});
test("the page follows the account, asks again when needed and never sends tags with an answer",async t=>{
  const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  globalThis.sessionStorage=globalThis.localStorage;t.after(()=>{globalThis.fetch=realFetch;});
  const {consent,decide,settle}=await import("../apps/web/src/shared/consent.js"),{Preferences}=await import("../apps/web/src/features/account.js");
  const user={id:"m496"};
  decide(user,true);settle(user,{enabled:true,answered:true});assert.equal(consent(user),"on-3");
  settle(user,{enabled:false,answered:true});assert.equal(consent(user),"off");
  decide(user,true);settle(user,{enabled:false,answered:false});assert.equal(consent(user),null);
  settle(user,{enabled:true,answered:true});assert.equal(consent(user),null);
  decide(user,false);settle(user,{enabled:false,answered:false});assert.equal(consent(user),"off");
  settle(user,{enabled:true,answered:true});assert.equal(consent(user),null);
  const sent=[],answers=[];let server={tags:["한지"],enabled:true,answered:true};
  globalThis.fetch=async(url,o)=>{if(o.body){sent.push([url,JSON.parse(o.body)]);server={...server,...JSON.parse(o.body)};}return {ok:true,json:async()=>server};};
  const open=async allowed=>{const p=new Preferences({allowed,registry:{tags:[{name:"한지",aliases:[]}]},saved(){},consent:async on=>answers.push(on)});
    p.setState=v=>Object.assign(p.state,v);await p.componentDidMount();return p;};
  // The account said yes on another device and this browser was never asked. The box looks empty, but nobody touched it.
  let p=await open(false);assert.equal(p.state.enabled,false);await p.save();
  assert.deepEqual([sent,answers],[[["/api/preferences",{tags:["한지"]}]],[]]);
  p=await open(true);p.state.enabled=false;await p.save();await p.save();assert.deepEqual(answers,[false]);
});

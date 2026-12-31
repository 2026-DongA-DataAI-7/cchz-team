import "./fixture-env.js";
import {account} from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {readFileSync} from "node:fs";
const {handler}=await import("../apps/api/src/server.js");
const {lastWeek,storeWeeks,weeklyInsights,WEEKLY_SQL}=await import("../apps/api/src/modules/insights/weekly.js");
// Records each statement. Only MAX(period_start) needs an answer.
function fake(newest){
  const calls=[];
  const run=kind=>async(sql,args)=>{calls.push([kind,sql.replace(/\s+/g," ").trim(),args]);return [[{newest}]];};
  const c={query:run("query"),execute:run("execute"),beginTransaction:async()=>calls.push(["begin"]),commit:async()=>calls.push(["commit"]),rollback:async()=>calls.push(["rollback"]),release(){}};
  return {calls,pool:{query:run("pool"),getConnection:async()=>c}};
}
const written=calls=>calls.filter(c=>c[1]?.startsWith("INSERT INTO content_activity_stats"));
test("a week is stored one hour after it ends in Korea",()=>{
  const at=s=>lastWeek(Date.parse(s));
  assert.equal(at("2026-12-23T04:00:00Z"),"2026-12-14");
  assert.equal(at("2026-12-20T15:59:59Z"),"2026-12-07");
  assert.equal(at("2026-12-20T16:00:00Z"),"2026-12-14");
  assert.equal(at("2027-01-03T16:00:00Z"),"2026-12-28");
});
test("only the weeks after the newest stored one are calculated",async()=>{
  const now=Date.parse("2026-12-23T04:00:00Z");
  let f=fake("2026-12-14");assert.equal(await storeWeeks(now,f.pool),null);assert.equal(f.calls.length,1);
  f=fake("2026-11-30");assert.equal(await storeWeeks(now,f.pool),"2026-12-14");
  assert.deepEqual(written(f.calls)[0][2].map(d=>d.toISOString()),["2026-12-06T15:00:00.000Z","2026-12-20T15:00:00.000Z"]);
  assert.equal(f.calls.at(-1)[0],"query");assert.ok(f.calls.some(c=>c[0]==="commit"));
  // At most eight finished weeks: 2026-10-26 to 2026-12-20.
  for(const newest of [null,"2026-08-03"]){
    f=fake(newest);await storeWeeks(now,f.pool);assert.equal(written(f.calls)[0][2][0].toISOString(),"2026-10-25T15:00:00.000Z");
  }
});
test("the statement and the table keep no member and never add to a stored row",()=>{
  assert.match(WEEKLY_SQL,/HAVING COUNT\(DISTINCT e\.member_id\)>=5/);
  assert.match(WEEKLY_SQL,/ON DUPLICATE KEY UPDATE event_count=content_activity_stats\.event_count$/);
  assert.match(WEEKLY_SQL,/m\.interest_enabled=1/);
  const sql=readFileSync(new URL("../database/nadeuri_v5.0.0_schema.sql",import.meta.url),"utf8");
  const table=sql.split("CREATE TABLE `content_activity_stats`")[1].split(") ENGINE")[0];
  assert.deepEqual([...table.matchAll(/^  `(\w+)` /gm)].map(m=>m[1]),["content_id","period_start","event_type","event_count","member_count"]);
  assert.match(table,/member_count >= 5/);
});
test("only an administrator reads the weekly statistics",async t=>{
  const server=http.createServer(handler);await new Promise(ok=>server.listen(0,"127.0.0.1",ok));t.after(()=>server.close());
  const base="http://127.0.0.1:"+server.address().port+"/api/";
  const get=(path,cookie="")=>fetch(base+path,{headers:{cookie}});
  assert.equal((await get("insights/weekly?place=demo-g1")).status,403);
  const r=await fetch(base+"login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(account)});
  const admin=r.headers.get("set-cookie").split(";")[0];
  const data=await (await get("insights/weekly?place=demo-g1",admin)).json();
  assert.deepEqual([data.id,data.minPeople,data.weeks],["demo-g1",5,[]]);
  for(const q of ["","?place=","?place=demo-g1&weeks=0","?place=demo-g1&weeks=53","?place=demo-g1&weeks=x"])
    assert.equal((await get("insights/weekly"+q,admin)).status,400,q);
  await assert.rejects(weeklyInsights("x".repeat(101)));
});
test("a yes given before weekly statistics were kept asks again",async()=>{
  globalThis.React??={Component:class{}};
  const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  globalThis.sessionStorage=globalThis.localStorage;
  const {consent}=await import("../apps/web/src/shared/consent.js");
  store.set("nadeuri-v1:consent:guest",'"on-2"');assert.equal(consent(null),null);
});

import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {codeFor} from "../apps/web/src/features/phone-code.js";
import {aiSearch} from "../apps/api/src/modules/assistant/aiSearch.js";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("new schema matches every table and column in spec",()=>{
  const sql=read("database/nadeuri_v5.0.0_schema.sql"), spec=read("database/nadeuri_v5.0.0_table_spec.md");
  const tables=[...sql.matchAll(/^CREATE TABLE \x60(\w+)\x60 \(([\s\S]*?)^\) ENGINE/gm)];
  assert.equal(tables.length,47);
  for(const [,name,ddl] of tables){
    const section=spec.split(" · "+String.fromCharCode(96)+name+String.fromCharCode(96)+"\n")[1]?.split("\n## ")[0];
    assert.ok(section,name);
    assert.deepEqual([...section.matchAll(/^\|\x60(\w+)\x60\|/gm)].map(x=>x[1]),[...ddl.matchAll(/^  \x60(\w+)\x60 /gm)].map(x=>x[1]),name);
  }
  for(const file of ["history/migrations/migrate_v4.8.1_to_v4.8.2.sql","history/migrations/migrate_v4.8.2_to_v4.9.5.sql","history/migrations/migrate_v4.9.6_to_v4.9.14.sql","history/migrations/migrate_v4.9.14_to_v4.9.15.sql"])
    assert.ok(sql.includes(read("database/"+file).split("\n").slice(1).join("\n").trim()),file);
  // 5.0.0 이관은 다시 실행할 수 있게 IF NOT EXISTS와 확인 조회를 더 갖는다. 만드는 표는 글자까지 같아야 한다.
  const move=read("database/migrations/migrate_v4.9.15_to_v5.0.0.sql"),made=move.slice(move.indexOf("-- 전용 표가"),move.indexOf("-- 확인.")).replaceAll("IF NOT EXISTS ","").trim();
  assert.match(made,/app_record[\s\S]*app_photo/);
  assert.ok(sql.includes(made),"migrate_v4.9.15_to_v5.0.0.sql");
});
test("SMS payload and quiet zone",()=>{
 const qr=codeFor("가 &+");
 assert.equal(qr.link,"sms:16663538?body=%EA%B0%80%20%26%2B");
 assert.ok(qr.path.startsWith("M4 4") && qr.size>28);
});
test("localized source and generated dictionaries",async()=>{
 let keys;
 for(const lang of ["ko","en","ja"]){
 const base="apps/web/src/locales/"+lang, data=JSON.parse(read(base+".json"));
 assert.deepEqual((await import("../"+base+".js")).default,data);
 keys??=Object.keys(data).sort();assert.deepEqual(Object.keys(data).sort(),keys);
 }
});
test("malformed AI results are refused as a whole",async()=>{
 process.env.EMBEDDING_API_URL="http://localhost:8000";
 const row=(id,service_id,score=.5)=>({content_id:id,service_id,score});
 const ask=results=>aiSearch("서울",{},new AbortController().signal,async()=>({ok:true,json:async()=>({results})}));
 for(const bad of [undefined,{},[row(1,"a"),row(2,"a")],[row(0,"a")],[row("x","a")],[row(1,"")],[row(1,"a",null)],["a"],[null]])
 assert.equal(await ask(bad),null,JSON.stringify(bad));
 assert.deepEqual((await ask([row(2,"b"),row("1","a")])).ids,["b","a"]);
 assert.deepEqual((await ask([])).ids,[]);
});
test("empty memory mode excludes preview items and tags",async()=>{
 Object.assign(process.env,{LOCAL_CATALOG:"empty",DB_MODE:"memory",NADEURI_FIXTURE:"0",TAG_STORE_PATH:"tests/nonexistent-empty.json"});
 const {catalogue,metadata}=await import("../apps/api/src/modules/content/index.js");
 assert.equal((await catalogue()).length,0); assert.equal((await metadata()).tags.length,0);
});

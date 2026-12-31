// V21 rows are normalized once by pipelines/build.py. Dry run never opens a network connection.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import assert from "node:assert/strict";
const args=process.argv.slice(2);
assert(args.length<=1 && (!args.length||["--apply","--empty","--dry-run","--validate-stdin"].includes(args[0])),"Unknown mode");
const file=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const sql=file("database/nadeuri_v5.0.0_schema.sql");
const schema=new Map([...sql.matchAll(/CREATE TABLE `(\w+)` \(([\s\S]*?)\n\) ENGINE/g)].map(m=>[m[1],m[2]]));
assert.equal(schema.size,47);
const names="category source region tag_group tag tag_term tag_group_mapping content content_detail content_image content_item content_tag".split(" ");
const empty=args.includes("--empty"), apply=args.includes("--apply");
const raw=empty?"{}":args.includes("--validate-stdin")?readFileSync(0,"utf8"):file("data/processed/rows.json");
if(!empty&&!args.includes("--validate-stdin"))assert.equal(createHash("sha256").update(raw).digest("hex"),JSON.parse(file("data/processed/audit.json")).rowsHash);
const rows=JSON.parse(raw);
if(!empty)assert.deepEqual(Object.keys(rows),names);
const columns=new Map();
const quote=k=>"`"+k+"`";
const batch=(t,n)=>"INSERT INTO "+quote(t)+" ("+columns.get(t).map(quote).join(",")+") VALUES "+Array(n).fill("("+columns.get(t).map(()=>"?").join(",")+")").join(",");
function values(t,r){return columns.get(t).map(k=>k==="duplicate_of" ? null : r[k]);}
const links=(rows.content||[]).filter(x=>x.duplicate_of);
function checkRows(){
  // An ephemeral relational rehearsal for the loaded tables. No MySQL syntax or collation emulation.
  const temp=new DatabaseSync(":memory:");
  try{
    temp.exec("PRAGMA foreign_keys=ON; BEGIN");
    for(const t of [...names,"content_image_embedding"]){
      const def=schema.get(t);
      const fields=[...def.matchAll(/^  `(\w+)` ([^\n]+)/gm)];
      const keys=fields.map(m=>m[1]);columns.set(t,keys);
      const specs=fields.map(([,k,d])=>quote(k)+" "+(d.startsWith("BLOB")?"BLOB":"TEXT")+(d.includes("NOT NULL")?" NOT NULL":""));
      for(const [,type,cols] of def.matchAll(/(PRIMARY KEY|UNIQUE KEY [^\s]+) \(([^)]+)\)/g))
        specs.push((type==="PRIMARY KEY"?type:"UNIQUE")+" ("+cols+")");
      for(const [fk,,parent] of def.matchAll(/FOREIGN KEY \(([^)]+)\) REFERENCES `(\w+)` \([^)]+\)/g)){
        if(schema.has(parent)&&!names.includes(parent))continue;
        specs.push(fk);
      }
      temp.exec("CREATE TABLE "+quote(t)+" ("+specs.join(",")+")");
      const insert=temp.prepare(batch(t,1));
      for(const r of rows[t]||[]){
        assert.deepEqual(Object.keys(r),keys,t+" columns");
        for(const [,k,d] of fields){
          const v=r[k];if(v==null)continue;
          const length=d.match(/^VARCHAR\((\d+)\)/);
          if(length)assert([...v].length<=Number(length[1]),t+"."+k+" too long");
          if(d.startsWith("JSON"))JSON.parse(v);
          if(d.startsWith("BOOLEAN"))assert(["0","1"].includes(v));
          if(d.includes("INT UNSIGNED"))assert(/^\d+$/.test(v));
        }
        if(t==="content")assert(r.is_demo==="0"&&r.business_id===null);
        insert.run(...values(t,r));
      }
    }
    for(const r of links)temp.prepare("UPDATE content SET duplicate_of=? WHERE content_id=?").run(r.duplicate_of,r.content_id);
    assert.equal(temp.prepare("PRAGMA foreign_key_check").all().length,0);
    const result={};
    for(const t of columns.keys()){
      const n=temp.prepare("SELECT COUNT(*) AS n FROM "+quote(t)).get().n;
      assert.equal(n,rows[t]?.length||0);result[t]=n;
    }
    temp.exec("COMMIT");
    console.log("Local memory rehearsal",result,"total",Object.values(result).reduce((a,b)=>a+b,0));
  }finally{temp.close();}
}
checkRows();
if(apply){
  throw Error("UI demo edition: database import disabled. Use the full data release.");
  const {DB_NAME:database,DB_HOST:host,DB_USER:user,DB_PASSWORD:password,DB_PORT:port}=process.env;
  assert(["127.0.0.1","localhost"].includes(host)&&database==="nadeuri_v4915_test"&&user&&/^\d+$/.test(port||""),"Dedicated local nadeuri_v4915_test only");
  const mysql=await import("mysql2/promise");
  const conn=await mysql.createConnection({host,database,user,password,port:Number(port),timezone:"Z",charset:"utf8mb4",supportBigNumbers:true,bigNumberStrings:true});
  const query=async (q,p=[])=>(await conn.execute(q,p))[0];
  try{
    assert.equal((await query("SELECT DATABASE() AS db"))[0].db,database);
    await query("SET time_zone='+00:00'");
    const tables=await query("SELECT TABLE_NAME name, ENGINE engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE'");
    assert.equal(tables.length,schema.size);
    assert(tables.every(t=>schema.has(t.name)&&t.engine==="InnoDB"));
    await conn.beginTransaction();
    for(const t of schema.keys())assert.equal((await query("SELECT 1 FROM "+quote(t)+" LIMIT 1")).length,0,"Target not empty");
    for(const t of names)for(let i=0;i<rows[t].length;i+=100){
      const chunk=rows[t].slice(i,i+100);
      const result=await query(batch(t,chunk.length),chunk.flatMap(r=>values(t,r)));
      assert.equal(result.warningStatus,0,"Unexpected conversion warning");
    }
    for(const r of links)await query("UPDATE content SET duplicate_of=? WHERE content_id=?",[r.duplicate_of,r.content_id]);
    for(const t of schema.keys())assert.equal(Number((await query("SELECT COUNT(*) AS n FROM "+quote(t)))[0].n),rows[t]?.length||0,t);
    const expected=new Map(rows.content.map(r=>[r.service_id,r]));
    for(const r of await query("SELECT service_id,category_id,publication_status,recommend_yn,duplicate_of FROM content")){
      for(const k of Object.keys(r))assert.equal(r[k],expected.get(r.service_id)[k]);
    }
    await conn.commit();console.log("Committed",database);
  }catch(e){await conn.rollback();throw e;}finally{await conn.end();}
}

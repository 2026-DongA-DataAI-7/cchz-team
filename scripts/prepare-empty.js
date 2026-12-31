// MySQL client DELIMITER commands never reach the driver.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const sql=readFileSync(new URL("../database/nadeuri_v5.0.0_schema.sql",import.meta.url),"utf8");
const statements=[];
let delimiter=";",part="";
for(const line of sql.split(/\r?\n/)){
  const s=line.trim();
  if(!s||s.startsWith("--"))continue;
  if(s.startsWith("DELIMITER ")){assert(!part);delimiter=s.slice(10);continue;}
  part+=line+"\n";
  if(!s.endsWith(delimiter))continue;
  statements.push(part.trimEnd().slice(0,-delimiter.length));
  part="";
}
assert(!part);
assert(statements.every(s=>/^(SET time_zone|CREATE (TABLE|VIEW|TRIGGER)|SHOW VARIABLES|SELECT\s)/.test(s)));
const counts=["TABLE","VIEW","TRIGGER"].map(t=>statements.filter(s=>s.startsWith("CREATE "+t+" ")).length);
assert.deepEqual(counts,[47,6,5]);
assert.equal([...sql.matchAll(/^  `\w+` /gm)].length,351);
console.log("DDL verified",counts,"351 columns");
if(process.argv.length!==2){
  throw Error("UI demo edition: database creation disabled. Use the full data release.");
  assert.deepEqual(process.argv.slice(2),["--create-new"]);
  const {DB_HOST:host,DB_NAME:database,DB_USER:user,DB_PASSWORD:password,DB_PORT:port}=process.env;
  assert(["localhost","127.0.0.1"].includes(host)&&database==="nadeuri_v4915_test"&&user&&/^\d+$/.test(port||""));
  const mysql=await import("mysql2/promise");
  const c=await mysql.createConnection({host,port:Number(port),user,password,charset:"utf8mb4"});
  try{
    const [[{version}]]=await c.query("SELECT VERSION() AS version");
    const [major,minor,patch]=version.split(".").map(n=>parseInt(n,10));
    assert(!/mariadb/i.test(version)&&(major>8||major===8&&(minor>0||patch>=16)),"MySQL 8.0.16+ required");
    // Deliberately no IF NOT EXISTS. An existing schema must stop this operation.
    await c.query("CREATE DATABASE nadeuri_v4915_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci");
    await c.query("USE nadeuri_v4915_test");
    for(const s of statements)await c.query(s);
    const [[report]]=await c.query(statements.at(-1));
    assert.deepEqual([report.tables_cnt,report.views_cnt,report.triggers_cnt].map(Number),counts);
    console.log("Created empty schema",database,report);
  }finally{await c.end();}
}

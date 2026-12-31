import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
Object.assign(process.env,{NODE_ENV:"development",DB_MODE:"memory",LOCAL_CATALOG:"demo",NADEURI_FIXTURE:"0",NODE_TEST_CONTEXT:"ui-demo",TAG_STORE_PATH:"tests/nonexistent-ui-demo.json",EMBEDDING_API_URL:"",OCTOMO_API_KEY:"",SERVICE_URL:""});
process.argv.push("--local-accounts");
const {snapshot}=await import("../apps/api/src/infrastructure/snapshot.js");
const {createServer}=await import("../apps/api/src/server.js");
assert.equal(snapshot().items.length,15);
assert(snapshot().items.every(x=>x.demo&&x.id.startsWith("demo-")));
assert.equal(JSON.parse(readFileSync("data/processed/rows.json")).content.length,0);
const server=createServer();
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const base="http://127.0.0.1:"+server.address().port;
try{
 const res=await fetch(base+"/api/catalogue");
 assert.equal(res.status,200);
 const data=await res.json();
 const items=Array.isArray(data)?data:data.items;
 assert.equal(items.length,15);assert(items.every(x=>x.demo));
 const bannerRes=await fetch(base+"/api/banners");assert.equal(bannerRes.status,200);
 const banners=await bannerRes.json();assert.deepEqual(banners.map(b=>b.image),["hero","craft","stay"]);
 for(const file of ["hero.jpg","craft.jpg","stay.jpg",...Array.from({length:4},(_,i)=>"brew"+i+".jpg"),...Array.from({length:5},(_,i)=>"studio"+i+".png")]){
   const r=await fetch(base+"/assets/"+file);assert.equal(r.status,200,file);assert.match(r.headers.get("content-type"),/^image\//);
 }
 console.log("15 demo items, 0 real runtime rows, original local images HTTP 200");
}finally{server.closeAllConnections();server.close();}

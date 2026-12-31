// V21 regression. Do not load local credentials or connect to any database.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
Object.assign(process.env,{NODE_ENV:"test",NADEURI_FIXTURE:"0",NODE_TEST_CONTEXT:"real",DB_MODE:"memory",LOCAL_CATALOG:"v21",OCTOMO_API_KEY:"",EMBEDDING_API_URL:"",TAG_STORE_PATH:"tests/nonexistent-v21-state.json"});
const root="../apps/api/src/";
const {createServer}=await import(root+"server.js");
const {catalogue,metadata,getPlace}=await import(root+"modules/content/index.js");
const {search}=await import(root+"modules/search/index.js");
const {feed}=await import(root+"modules/recommend/feed.js");
const {offerFor}=await import(root+"modules/reservation/index.js");
const {answer}=await import(root+"modules/assistant/index.js");
const {point,nearby,estimatedLeg}=await import("../apps/web/src/shared/geo.js");
const {resolveAddress}=await import(root+"modules/tags/regions.js");
const {catalogueRows}=await import(root+"infrastructure/db.js");
const {resolvePlace}=await import(root+"modules/tags/index.js");
const {snapshot}=await import(root+"infrastructure/snapshot.js");
const timed=async(name,f)=>{const a=performance.now(),r=await f();console.log(name,(performance.now()-a).toFixed(1),"ms");return r;};
const all=await timed("catalogue",catalogue),meta=await metadata();
assert.equal(all.length,10702);assert.equal(new Set(all.map(p=>p.id)).size,10702);
assert.equal(meta.demo,0);assert.equal(meta.tags.length,38);
assert.equal(all.filter(p=>p.menus.length>1).length,42);
assert(all.every(p=>!p.demo&&!p.id.startsWith("demo-")&&!p.image&&!offerFor(p)&&!p.products?.length));
const discrepant=await getPlace("STAY-MA0101202511A0006773");
assert(discrepant.tags.includes("한옥"));
assert.deepEqual(discrepant.displayTags,[]);
assert(all.every(p=>p.displayTags.every(tag=>meta.tags.includes(tag))));
const rows=JSON.parse(readFileSync('data/processed/rows.json'));
const ids=new Set(all.map(p=>p.id)),held=rows.content.filter(r=>!ids.has(r.service_id));
const byContent=new Map();
for(const row of rows.content_image){
  const arr=byContent.get(row.content_id)||[];
  arr.push(row);byContent.set(row.content_id,arr);
}
const cid=new Map(rows.content.map(r=>[r.service_id,r.content_id]));
let photoPlaces=0,linkedRows=0;
for(const p of all){
  const originals=(byContent.get(cid.get(p.id))||[]).sort((a,b)=>Number(a.sort_order)-Number(b.sort_order)||Number(a.image_id)-Number(b.image_id));
  const expected=[...new Set(originals.map(r=>r.image_ref))];
  linkedRows+=originals.length;
  if(expected.length){
    photoPlaces++;
    assert.equal(p.cover,expected[0],p.id);
    assert.deepEqual(p.gallery,expected,p.id);
    assert(p.photoCredits.every(x=>x.reference));
    assert.deepEqual(p.photoCredits.map(x=>x.url),expected);
  }else assert(!p.cover&&!p.gallery?.length,p.id);
}
assert.equal(photoPlaces,4782);
assert.equal(rows.content_image.length,4909);
console.log("Reference photo mapping",photoPlaces,"places",linkedRows,"rows; original links retained");

assert.equal(held.length,1518);
assert(rows.content.every(p=>p.publication_status==="draft"&&p.is_demo==="0"));
assert.equal(rows.content.filter(p=>p.recommend_yn==="Y").length,38);
assert.equal(rows.content_item.filter(p=>p.price_krw==="0").length,6);
assert.equal(rows.content_item.filter(p=>p.price_krw===null).length,411);
for(const p of held)assert.equal(await getPlace(p.service_id),null);
assert.equal(await getPlace("demo-g1"),null);
const none=all.filter(p=>!point(p)),blank=all.filter(p=>!p.address);
assert.equal(none.length,55);assert.equal(blank.length,4);
assert.equal(point({lat:35,lng:null}),null);
assert.equal(nearby(none,all.find(point),10000).length,0);
assert.equal(estimatedLeg(none[0],all.find(point),"car"),null);
for(const p of [none[0],blank[0],all.find(p=>!p.tags.length),all.find(p=>!p.description)]){
  const detail=await getPlace(p.id);assert.equal(detail.id,p.id);
}
assert.notDeepEqual(resolveAddress("서울 중구"),resolveAddress("부산 중구"));
const counts={"관광지":6293,"액티비티":117,"숙소":2507,"음식":1770,"스토어":15};
for(const [category,n] of Object.entries(counts)){
  assert.equal(all.filter(p=>p.group===category).length,n);
  const list=(await search({category,manual:true})).results;
  assert.equal(list.length,all.filter(p=>p.menus.includes(category)).length);
}
assert.equal(all.filter(i=>i.subcategory==="한옥스테이").length,2413);
assert.equal(all.filter(i=>i.subcategory===null).length,3219);
for(let i=0;i<2;i++){
  const r=await timed("search "+i,()=>search({q:"두루미양조장"}));
  assert.match(r.results[0].name,/두루미양조장/);
}
await timed("1000 detail lookups",async()=>{for(const i of all.slice(0,1000))assert.equal((await getPlace(i.id)).id,i.id);});
const {draft}=await import(root+"modules/recommend/journey.js");
const trip=await draft(all,[],"2030-02-01",1);
assert(trip?.stops.length>=2 && trip.stops.every(s=>ids.has(s.id)&&!s.confirmed));
const {products,orders}=await import(root+"modules/order/catalog.js");
assert.equal(products.size+orders.size,0);
const events=[];
await answer("한옥스테이",new AbortController().signal,x=>events.push(x));
assert(events[0].items.length&&events[0].items.every(p=>ids.has(p.id)));
assert.equal(events.at(-1).mode,"fallback");
const sample=await timed("guest feed",()=>feed({}));
assert(sample.sections.length&&sample.sections.every(s=>s.ids.every(id=>ids.has(id))));
const taste=await timed("taste feed",()=>feed({tags:["한옥"]}));
assert(taste.sections.length);
const profiles=snapshot().items.slice(0,10);
const projected=await catalogueRows(false,{query:async sql=>{
  assert.match(sql,/JOIN category c/);
  return [profiles.map(p=>({...p,normalized:1}))];
}});
for(const p of projected)assert.deepEqual(resolvePlace(p).tags,(await getPlace(p.id)).tags);
const server=createServer();
await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
const base="http://127.0.0.1:"+server.address().port;
const original=globalThis.fetch;
const post=async(path,body)=>original(base+"/api/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
try{
  assert.equal((await original(base+"/phone-test.html")).status,200);
  assert.equal((await original(base+"/api/places/"+held[0].service_id)).status,404);
  const raw={mobileNum:"01000000000"};
  assert.equal((await post("phone/start",raw)).status,503);
  process.env.OCTOMO_API_KEY="stub-for-local-check";
  const previous=await (await post("phone/start",raw)).json();
  const challenge=await (await post("phone/start",raw)).json();
  assert.equal(challenge.demo,false);assert.equal(challenge.expiresAt-challenge.serverTime,300000);
  let called=0;
  globalThis.fetch=async(url,options)=>{
    assert.equal(url,"https://api.octoverse.kr/octomo/v1/public/message/exists");
    assert.equal(JSON.parse(options.body).text,challenge.text);
    called++;return Response.json({exists:true});
  };
  assert.equal((await post("phone/check",{...raw,challenge:previous.challenge})).status,403);
  assert.equal(called,0);
  const body={...raw,challenge:challenge.challenge};
  const verified=await (await post("phone/check",body)).json();
  assert(verified.proof);assert.equal(called,1);assert.equal((await post("phone/check",body)).status,403);
  const member={phoneProof:verified.proof,id:"v482probe",nickname:"검증",password:"MemoryTest482",terms:true,privacy:true,email:"v482@example.test"};
  assert.equal((await post("register",member)).status,201);
  console.log("API / signup · actual provider branch with mocked transport OK");
}finally{globalThis.fetch=original;server.close();}
const ctx=vm.createContext({console});
vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
let app;
Object.assign(globalThis,{React:ctx.React,ReactDOM:{render:x=>app=x},location:{hash:"",pathname:"/",search:""},document:{documentElement:{},getElementById:()=>({}),querySelector:()=>null},localStorage:{getItem:()=>null},sessionStorage:{getItem:()=>null},window:globalThis,scrollTo:()=>{},scrollY:0,history:{}});
await import("../apps/web/src/app/main.js");
const {Phone}=await import("../apps/web/src/features/phone.js");
const {codeFor}=await import("../apps/web/src/features/phone-code.js");
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x?.props?[x,...nodes(x.props.children)]:[];
for(const size of [390,1350]){
  globalThis.innerWidth=size;
  const ui=new app.type({});
  Object.assign(ui.state,{page:"home",items:all,meta});
  assert(nodes(ui.render()).length>10);
  const phone=new Phone({}),text="NAD-0123456789abcdef";
  phone.setState=p=>Object.assign(phone.state,p);
  Object.assign(phone.state,{pending:{code:codeFor(text),text},left:300});
  const n=nodes(phone.render());
  assert(n.some(x=>x.props.href==="sms:16663538?body="+text));
  assert(n.some(x=>x.type==="svg"&&x.props.viewBox));
  phone.state.pending.demo=true;
  assert(!nodes(phone.render()).some(x=>x.props.href||x.props.viewBox));
  phone.startClock({expiresAt:1,serverTime:0},performance.now()-100);
  assert.equal(phone.state.pending,null);
  phone.componentWillUnmount();
}
console.log("React home + phone tree OK, RSS MB",Math.round(process.memoryUsage().rss/1e6));

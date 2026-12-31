// v5.0.0 결제를 붙이기 전까지 새 예약을 막는지 본다.
process.env.BOOKING_OPEN="0";
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
await import("./fixture-env.js");
const {createServer}=await import("../apps/api/src/server.js");
const book=await import("../apps/api/src/modules/reservation/index.js");
const {settings,configured}=await import("../apps/api/src/modules/reservation/settings.js");
const {catalogue}=await import("../apps/api/src/modules/content/index.js");
const {eligibleOffer,demoOffer}=await import("../apps/api/src/modules/reservation/eligibility.js");
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("예약을 닫으면 서버가 새 예약과 가상 결제를 받지 않는다",async t=>{
  const server=createServer();
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  t.after(()=>{server.closeAllConnections();server.close();});
  const base="http://127.0.0.1:"+server.address().port+"/api/";
  const p=(await catalogue()).find(x=>x.demo&&eligibleOffer(x)&&demoOffer(x));
  assert.ok(p,"예약할 수 있던 시연 장소가 있어야 한다");
  assert.equal((await (await fetch(base+"status")).json()).booking,false);
  assert.ok((await (await fetch(base+"catalogue")).json()).every(x=>!x.nextSlot&&!x.priceUnit));
  assert.equal((await (await fetch(base+"places/"+p.id)).json()).offer,null);
  const closed={status:403,message:"온라인 예약은 준비 중이에요."};
  await assert.rejects(book.reserve("a",{placeId:p.id,date:"2099-01-01",time:"10:00",quantity:1,accept:true}),closed);
  assert.throws(()=>book.pay("a","x"),closed);
  await assert.rejects(book.configure(p.id,{},{id:"a"}),closed);
  // 정해 둔 설정은 지우지 않고, 조회와 취소는 막지 않는다.
  settings.set(p.id,{type:"person"});
  assert.equal(configured(p.id),false);
  assert.ok(settings.has(p.id));
  settings.delete(p.id);
  assert.deepEqual(book.list("a"),[]);
  assert.throws(()=>book.transition("a","none","cancel"),e=>e.status!==403);
});
test("설정하지 않은 서버는 예약을 닫고 1일 때만 연다",()=>{
  const run=value=>spawnSync(process.execPath,["--input-type=module","-e",`const s=await import("./apps/api/src/modules/reservation/settings.js");console.log(s.bookingOpen())`],
    {cwd:new URL("..",import.meta.url),encoding:"utf8",env:{...process.env,NODE_TEST_CONTEXT:"",BOOKING_OPEN:value}}).stdout.trim();
  assert.deepEqual(["","0","true","1"].map(run),["false","false","false","true"]);
});
test("예약을 닫은 화면에는 예약 버튼과 예약 조건이 없다",async()=>{
  const {takesBooking}=await import("../apps/web/src/shared/placePolicy.js");
  assert.deepEqual([{booking:false},{booking:true},{},null].map(takesBooking),[false,true,false,false],"열려 있다고 답하기 전에는 보여 주지 않는다");
  for(const [file,text] of [["app/miniPanel.js",'takesBooking(s.meta)&&btn(t("바로 예약")'],["app/topBar.js",'takesBooking(s.meta) && btn("예약 조회"'],
    ["app/searchPage.js",'takesBooking(s.meta) ? ["나들이 예약", "외부 사전 예약"]'],["app/searchPage.js",'takesBooking(s.meta)&&h("label",{className:"row"},h("input",{type:"checkbox",checked:!!s.bookable']])
    assert.ok(read("apps/web/src/"+file).includes(text),file);
});

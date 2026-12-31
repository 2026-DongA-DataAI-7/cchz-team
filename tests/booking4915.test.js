// 온라인 예약을 막아 둔 동안: 새 예약은 받지 않고, 이미 있는 예약은 조회하고 취소할 수 있다.
import {live,words} from "./planner-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {readFileSync} from "node:fs";
const {handler}=await import("../apps/api/src/server.js");
const book=await import("../apps/api/src/modules/reservation/index.js");
const sql=await import("../apps/api/src/infrastructure/booking.js");
const {catalogue}=await import("../apps/api/src/modules/content/index.js");
const {answer}=await import("../apps/api/src/modules/assistant/index.js");
const {listBanners}=await import("../apps/api/src/modules/content/banners.js");
const place=(await catalogue()).find(p=>book.offerFor(p)),times=book.offerFor(place).times;
const date=new Date(Date.now()+5*86400000).toISOString().slice(0,10);
const ask=n=>({placeId:place.id,date,time:times[n],quantity:1,accept:true,requestId:"booking-4915-"+n});
const off=t=>{process.env.BOOKING_OPEN="0";t.after(()=>{delete process.env.BOOKING_OPEN;});};
test("막기 전에 한 예약은 조회와 취소가 되고, 새 예약과 결제는 거절한다",async t=>{
  const done=book.pay("m",(await book.reserve("m",ask(0))).id),held=await book.reserve("m",ask(1));
  off(t);
  await assert.rejects(book.reserve("m",ask(2)),{status:403});
  assert.throws(()=>book.pay("m",held.id),/준비 중/);
  await assert.rejects(book.configure(place.id,{}),/준비 중/);
  assert.equal(book.release("m",held.id).ok,true);
  assert.deepEqual(book.list("m").map(x=>[x.id,x.status]),[[done.id,"confirmed"]]);
  assert.equal(book.transition("m",done.id,"cancel").status,"cancelled");
  assert.equal(book.offerFor(place),null);assert.equal(book.withPrice(place).nextSlot,undefined);
});
test("MySQL에서도 데이터베이스를 읽기 전에 막는다",async t=>{
  off(t);const items=[{id:"a"}];
  assert.equal(await sql.decorate(items),items);assert.equal(await sql.details("a"),null);
  assert.deepEqual(await sql.slots("a",date),[]);assert.equal((await sql.slotsOn(date)).size,0);
  await assert.rejects(sql.hold("m",ask(0)),{status:403});await assert.rejects(sql.change("m","x","pay"),{status:403});
});
test("API, 목록, 도우미가 모두 예약을 내놓지 않는다",async t=>{
  off(t);
  const server=http.createServer(handler);await new Promise(ok=>server.listen(0,"127.0.0.1",ok));t.after(()=>server.close());
  // planner-env가 fetch를 가짜로 바꾸므로 직접 요청한다.
  const call=(path,body)=>new Promise((ok,no)=>{
    const r=http.request({port:server.address().port,path:"/api/"+path,method:body?"POST":"GET",headers:{"Content-Type":"application/json"}},res=>{
      let text="";res.setEncoding("utf8").on("data",x=>text+=x).on("end",()=>ok({status:res.statusCode,json:()=>JSON.parse(text)}));});
    r.on("error",no).end(body&&JSON.stringify(body));
  });
  assert.equal((await (await call("status")).json()).booking,false);
  assert.notEqual((await call("slots?id="+place.id+"&date="+date)).status,200);
  assert.notEqual((await call("booking/availability?id="+place.id+"&date="+date)).status,200);
  assert.equal((await (await call("places/"+place.id)).json()).offer,null);
  const found=await (await call("search",{q:""})).json();assert.ok(found.results.length);assert.ok(found.results.every(p=>!p.nextSlot&&!p.priceUnit));
  const said=[];await answer(place.name+" 예약하고 싶어",new AbortController().signal,x=>said.push(x));
  assert.ok(said[0].items.every(x=>x.offer===null&&!x.slots.length));assert.match(said.find(x=>x.type==="fallback").text,/온라인 예약은 준비 중/);
  assert.ok((await listBanners()).every(x=>x.target.type!=="program"));
});
test("화면에서 예약 단추와 예약 조건을 빼고 안내를 보여 준다",async t=>{
  const {miniPanel}=await import("../apps/web/src/app/miniPanel.js"),{searchPage}=await import("../apps/web/src/app/searchPage.js");
  const {Place}=await import("../apps/web/src/features/place.js");
  const p={...place,lat:36,lng:127,rating:{count:0}};
  const app=booking=>({state:{items:[p],mini:p.id,favs:[],prefs:{tags:[]},meta:{booking},page:"explore",category:"전체",region:"전체",visit:"전체",tags:[],q:"",sort:"추천순",limit:12,bookable:true,
    results:{results:[p],asked:[],conditions:{tags:[],exclusions:[],region:"전체"}}},cards:x=>x.map(y=>y.name)});
  const text=(draw,on)=>words(draw(app(on)));
  assert.match(text(miniPanel,true),/바로 예약/);assert.doesNotMatch(text(miniPanel,false),/바로 예약/);
  assert.match(text(searchPage,true),/지금 예약 가능/);
  const closed=text(searchPage,false);assert.doesNotMatch(closed,/지금 예약 가능|나들이 예약/);assert.match(closed,/검색 결과 1개/,"예전에 켠 조건 때문에 빈 목록이 되지 않는다");
  const old=globalThis.location;globalThis.location={hash:"",search:"",origin:"http://localhost"};t.after(()=>{globalThis.location=old;});
  const page=(booking,offer)=>{const c=live(new Place({id:p.id,items:[p],prefs:{tags:[]},favs:[],booking}));c.state={...c.state,place:p,offer,photos:[]};return words(c.render());};
  assert.match(page(false,null),/온라인 예약은 준비 중이에요/);assert.doesNotMatch(page(true,null),/준비 중이에요/);
});
test("설정 예시 파일은 예약을 막아 둔 채로 둔다",()=>{
  assert.match(readFileSync(".env.example","utf8"),/^BOOKING_OPEN=0$/m);
});

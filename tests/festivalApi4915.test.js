// v4.9.15 축제·공연 관리 API의 권한과 사진 주소.
import "./fixture-env.js";
import {account} from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {todayInKorea} from "../apps/web/src/shared/festival.js";
import {createServer} from "../apps/api/src/server.js";
import {configure} from "../apps/api/src/modules/reservation/index.js";
const period=(startsOn,endsOn)=>({startsOn,endsOn,yearly:false,always:false,closedOn:"",noticeDays:0});
const body=o=>({kind:"축제",name:"확인용 등불 축제",address:"경상북도 경주시",description:"시험에만 쓰는 축제입니다.",hours:"",displayPrice:"",lat:"",lng:"",cover:"",
  revision:null,periods:[period(todayInKorea(),todayInKorea())],...o});
test("관리자만 올리고 삭제하며, 사진은 누구나 본다",async t=>{
  const server=createServer();await new Promise(ok=>server.listen(0,"127.0.0.1",ok));t.after(()=>server.close());
  const base="http://127.0.0.1:"+server.address().port;
  const post=(path,b,cookie="")=>fetch(base+"/api/"+path,{method:"POST",headers:{cookie,"Content-Type":"application/json"},body:JSON.stringify(b)});
  const cover="data:image/jpeg;base64,"+Buffer.from([0xff,0xd8,0xff,...Array(90000).fill(1),0xff,0xd9]).toString("base64");
  for(const path of ["admin/festivals","admin/festivals/delete"])assert.equal((await post(path,body())).status,403);
  assert.equal((await fetch(base+"/api/admin/festivals")).status,403);
  const cookie=(await post("login",account)).headers.get("set-cookie").split(";")[0];
  const saved=await post("admin/festivals",body({cover}),cookie);assert.equal(saved.status,200);
  const {id}=await saved.json(),{place}=await (await fetch(base+"/api/places/"+id)).json();
  const image=await fetch(base+place.cover);assert.deepEqual([image.status,image.headers.get("content-type"),(await image.arrayBuffer()).byteLength],[200,"image/jpeg",90005]);
  const row=(await (await fetch(base+"/api/admin/festivals",{headers:{cookie}})).json()).find(x=>x.id===id);
  assert.equal((await post("admin/festivals/delete",{id,revision:row.revision},cookie)).status,200);
  for(const path of ["/api/places/"+id,place.cover])assert.equal((await fetch(base+path)).status,404);
});
test("관리자가 기간을 줄이면 그 밖의 결제 대기가 풀린다",async t=>{
  const server=createServer();await new Promise(ok=>server.listen(0,"127.0.0.1",ok));t.after(()=>server.close());
  const base="http://127.0.0.1:"+server.address().port,id="demo-t3";
  const day=n=>new Date(Date.parse(todayInKorea())+n*86400000).toISOString().slice(0,10);
  const post=(path,b,cookie="")=>fetch(base+"/api/"+path,{method:"POST",headers:{cookie,"Content-Type":"application/json"},body:JSON.stringify(b)});
  const cookie=(await post("login",account)).headers.get("set-cookie").split(";")[0];
  const save=async o=>{
    const row=(await (await fetch(base+"/api/admin/festivals",{headers:{cookie}})).json()).find(x=>x.id===id);
    assert.equal((await post("admin/festivals",body({id,revision:row.revision,...o}),cookie)).status,200);
  };
  await save({periods:[{...period(day(1),day(5)),noticeDays:30}]});
  const {slots}=await (await fetch(base+`/api/booking/availability?id=${id}&date=${day(4)}`)).json();
  const hold=n=>post("booking/hold",{placeId:id,date:day(n),time:slots[0].time,quantity:1,accept:true,requestId:"request-http-"+n},cookie);
  const inside=await (await hold(2)).json(),outside=await (await hold(4)).json();assert.ok(inside.id&&outside.id);
  await save({periods:[{...period(day(1),day(3)),noticeDays:30}]});
  assert.equal((await post("booking/pay",{id:outside.id},cookie)).status,409);
  assert.equal((await post("booking/pay",{id:inside.id},cookie)).status,200);
  assert.equal((await hold(5)).status,409);
});
test("공개 전 축제는 상세, 사진, 도우미, 예약 어디에서도 나오지 않는다",async t=>{
  const server=createServer();await new Promise(ok=>server.listen(0,"127.0.0.1",ok));t.after(()=>server.close());
  const base="http://127.0.0.1:"+server.address().port,day=n=>new Date(Date.parse(todayInKorea())+n*86400000).toISOString().slice(0,10);
  const post=(path,b,cookie="")=>fetch(base+"/api/"+path,{method:"POST",headers:{cookie,"Content-Type":"application/json"},body:JSON.stringify(b)});
  const get=(path,cookie="")=>fetch(base+path,{headers:{cookie}});
  const cookie=(await post("login",account)).headers.get("set-cookie").split(";")[0];
  const rows=async()=>(await get("/api/admin/festivals",cookie)).json();
  const cover="data:image/jpeg;base64,"+Buffer.from([0xff,0xd8,0xff,...Array(39).fill(1),0xff,0xd9]).toString("base64");
  const far=[{...period(day(60),day(61)),noticeDays:0}],near=[{...period(day(5),day(6)),noticeDays:30}];
  // 준비 중일 때 잡은 결제 대기도 공개 전으로 바꾸면 풀린다.
  const set=async(id,periods)=>assert.equal((await post("admin/festivals",body({id,periods,revision:(await rows()).find(x=>x.id===id).revision}),cookie)).status,200);
  await set("demo-t3",near);
  const time=(await (await get(`/api/booking/availability?id=demo-t3&date=${day(5)}`)).json()).slots[0].time;
  const hold=n=>post("booking/hold",{placeId:"demo-t3",date:day(n),time,quantity:1,accept:true,requestId:"request-far-"+n},cookie);
  const waiting=await (await hold(5)).json();assert.ok(waiting.id);
  await set("demo-t3",[...near,...far].map(x=>({...x,noticeDays:0})));
  assert.equal((await post("booking/pay",{id:waiting.id},cookie)).status,409);
  assert.equal((await hold(60)).status,404);assert.equal((await get(`/api/booking/availability?id=demo-t3&date=${day(60)}`)).status,404);
  const {id}=await (await post("admin/festivals",body({name:"숨은 등불 축제",periods:far,cover}),cookie)).json(),row=(await rows()).find(x=>x.id===id);
  assert.equal((await get(row.cover)).status,404);const shown=await get(row.cover,cookie);assert.deepEqual([shown.status,shown.headers.get("cache-control")],[200,"no-store"]);
  for(const x of [id,"demo-t3"]){
    assert.equal((await get("/api/places/"+x)).status,404);
    const name=(await rows()).find(r=>r.id===x).name;
    assert.ok(!(await (await get("/api/catalogue")).text()).includes(name));
    assert.ok(!(await (await post("search",{q:name,manual:true,ended:true})).text()).includes('"id":"'+x));
    const answer=await post("assistant",{q:"이 장소 예약해 줘",context:{placeId:x}});assert.equal(answer.status,200);assert.ok(!(await answer.text()).includes(name));
    assert.deepEqual((await (await post("places/closed",{ids:[x]})).json()).places,[]);
    assert.equal((await post("activity",{action:"view",id:x})).status>=400,true);
  }
  await set(id,near);
  assert.equal((await get("/api/places/"+id)).status,200);assert.equal((await get((await rows()).find(x=>x.id===id).cover)).status,200);
});
test("예약 설정과 기록이 남은 축제도 공개 전이면 예약 시간을 알리지 않는다",async t=>{
  const server=createServer();await new Promise(ok=>server.listen(0,"127.0.0.1",ok));t.after(()=>server.close());
  const base="http://127.0.0.1:"+server.address().port,id="demo-t3",day=n=>new Date(Date.parse(todayInKorea())+n*86400000).toISOString().slice(0,10);
  const post=(path,b,cookie="")=>fetch(base+"/api/"+path,{method:"POST",headers:{cookie,"Content-Type":"application/json"},body:JSON.stringify(b)});
  const cookie=(await post("login",account)).headers.get("set-cookie").split(";")[0];
  const set=async noticeDays=>{
    const row=(await (await fetch(base+"/api/admin/festivals",{headers:{cookie}})).json()).find(x=>x.id===id);
    assert.equal((await post("admin/festivals",body({id,revision:row.revision,periods:[{...period(day(8),day(9)),noticeDays}]}),cookie)).status,200);
  };
  await set(30);
  await configure(id,{type:"person",capacity:7,unitPrice:10000,minMinutes:30,maxMinutes:60,prepMinutes:0,start:"09:00",end:"18:00",times:["10:00"]},{id:"x"});
  const held=await (await post("booking/hold",{placeId:id,date:day(8),time:"10:00",quantity:1,accept:true,requestId:"request-left"},cookie)).json();
  const paid=await (await post("booking/pay",{id:held.id},cookie)).json();assert.equal(paid.status,"confirmed");
  await set(0);
  for(const path of ["booking/availability","slots"]){
    const r=await fetch(`${base}/api/${path}?id=${id}&date=${day(8)}`);
    assert.equal(r.status,404,path);assert.deepEqual(Object.keys(await r.json()),["error"]);
  }
  assert.equal((await post("transactions/action",{id:paid.id,action:"cancel",reason:"확인"},cookie)).status,200);
});

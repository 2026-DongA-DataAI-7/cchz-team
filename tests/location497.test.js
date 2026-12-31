import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {budget} from "../apps/api/src/modules/location/budget.js";
import {directions} from "../apps/api/src/modules/location/index.js";
const real=globalThis.fetch;
const P=Array.from({length:5},(_,i)=>({lat:36+i*.01,lng:127}));
const section=(a,b)=>({distance:1000,duration:100,roads:[{vertexes:[127,a,127,b]}]});
// 카카오 자동차 길찾기 대신 쓰는 모의 응답. bad에 닿는 구간은 길이 없다.
const kakao=(bad,calls=[])=>Object.assign(async u=>{
  const at=k=>u.searchParams.get(k),ys=[at("origin"),...(at("waypoints")?.split("|")||[]),at("destination")].map(x=>Number(x.split(",")[1]));
  calls.push(ys);
  return Response.json({routes:[ys.includes(bad)?{result_code:104,result_msg:"길을 찾을 수 없음"}:
    {result_code:0,summary:{distance:1000,duration:100},sections:ys.slice(1).map((y,i)=>section(ys[i],y))}]});
},{calls});
process.env.KAKAO_REST_KEY="test-only-key";

test("묶음에 길이 없으면 자동으로 나누지 않고, 다시 시도할 때만 구간별로 묻는다",async()=>{
  const ends=Array.from({length:12},(_,i)=>({lat:36+i*.01,lng:127}));
  const all=[];const none=async u=>{all.push(u);return Response.json({routes:[{result_code:104}]});};
  const failed=await directions({mode:"car",points:ends},none);
  assert.equal(all.length,2,"묶음 2번만 묻는다");assert.ok(failed.legs.every(l=>l.fallback&&l.noRoute));
  const ask=kakao(36.02),first=await directions({mode:"car",points:P},ask);
  assert.equal(ask.calls.length,1);assert.ok(first.legs.every(l=>l.fallback));
  const again=kakao(36.02),r=await directions({mode:"car",points:P,split:true},again);
  assert.deepEqual(r.legs.map(l=>!!l.fallback),[false,true,true,false]);assert.equal(again.calls.length,4);
  // 경로는 왔지만 구간 수가 맞지 않아도 다시 시도할 때 구간별로 묻는다.
  const odd=async()=>Response.json({routes:[{result_code:0,summary:{distance:1000,duration:100},sections:[section(36,36.04)]}]});
  assert.ok((await directions({mode:"car",points:P},odd)).legs.every(l=>l.fallback&&l.noRoute));
  const ok=kakao(null);assert.equal((await directions({mode:"car",points:P},ok)).fallback,false);assert.equal(ok.calls.length,1);
});

test("한도 초과와 조회할 곳이 없는 이동수단을 알려 준다",async()=>{
  const r=await directions({mode:"car",points:P},async()=>new Response("{}",{status:429}));
  assert.ok(r.limited&&r.fallback);
  const old=process.env.OSRM_WALK_URL;delete process.env.OSRM_WALK_URL;
  const walk=await directions({mode:"walk",points:P},async()=>{throw Error("부르지 않는다");});
  if(old)process.env.OSRM_WALK_URL=old;
  assert.ok(walk.unavailable&&walk.fallback&&!walk.limited);
});

test("서버 전체 호출은 분당과 하루 한도를 넘지 않는다",()=>{
  let at=Date.parse("2026-12-23T00:00:00Z");
  const b=budget(()=>({daily:5,minute:3}),()=>at),take=n=>Array.from({length:n},()=>b.take()).filter(Boolean).length;
  assert.equal(take(10),3);at+=60000;assert.equal(take(10),2);at+=60000;assert.equal(take(10),0);
  at=Date.parse("2026-12-23T15:00:00Z");assert.equal(take(10),3,"한국 시각으로 날이 바뀌면 다시 센다");
});

test("HTTP: 회원별 제한, 동시에 온 같은 경로 합치기, 지도 검색, 영업을 마친 곳 조회",async t=>{
  const {createServer}=await import("../apps/api/src/server.js");
  const {catalogue}=await import("../apps/api/src/modules/content/index.js");
  const {snapshot}=await import("../apps/api/src/infrastructure/snapshot.js");
  const srv=createServer();await new Promise(ok=>srv.listen(0,"127.0.0.1",ok));
  t.after(()=>{globalThis.fetch=real;srv.close();});
  const base="http://127.0.0.1:"+srv.address().port+"/api/",out=[];
  let release;const gate=new Promise(ok=>{release=ok;});
  globalThis.fetch=async(u,o)=>{
    if(String(u).startsWith(base))return real(u,o);
    out.push(String(u));await gate;return kakao(null)(new URL(u));
  };
  const post=(path,b)=>fetch(base+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)});
  const same=Promise.all(Array.from({length:6},()=>post("location/route",{mode:"car",points:P}).then(r=>r.json())));
  await new Promise(ok=>setTimeout(ok,150));release();
  assert.ok((await same).every(r=>r.legs.length===4&&!r.fallback));assert.equal(out.length,1);
  const codes=await Promise.all(Array.from({length:60},()=>post("location/route",{mode:"walk",points:P}).then(r=>r.status)));
  assert.equal(codes.filter(s=>s===429).length,6,"비회원 주소 하나에 분당 60번");
  const full=await(await post("search",{q:"한옥",category:"전체",manual:false})).json();
  const brief=await(await post("search",{q:"한옥",category:"전체",manual:false,idsOnly:true})).json();
  assert.deepEqual(Object.keys(brief),["ids"]);assert.deepEqual(brief.ids,full.results.map(p=>p.id));
  assert.ok(full.results[0]?.name&&full.promotions,"기본 응답은 그대로다");
  // 공개된 채 문을 닫은 곳만 알려 준다.
  const raw=snapshot().items.filter(x=>x.active).slice(0,3),before=raw.map(x=>({operation:x.operation,suspended:x.suspended}));
  raw[0].operation="폐업";raw[1].operation="폐업";raw[1].suspended=true;
  t.after(()=>raw.forEach((x,i)=>Object.assign(x,before[i])));
  const {places}=await(await post("places/closed",{ids:[...raw.map(x=>x.id),"없는곳"]})).json();
  assert.deepEqual(places.map(p=>[p.id,p.operation]),[[raw[0].id,"폐업"]]);
  assert.equal((await post("places/closed",{ids:"x"})).status,400);
  assert.ok((await catalogue()).length);
  let limited=0;
  for(let i=0;i<250&&!limited;i++)limited+=(await post("search",{q:"",idsOnly:true})).status===429;
  assert.equal(limited,1,"비회원 검색에도 제한이 있다");
});

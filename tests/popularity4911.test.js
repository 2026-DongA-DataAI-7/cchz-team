// 태그 인기 집계와 순위, 태그 순서. 시계를 바꿔 가며 확인한다.
import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
const {createPopularity}=await import("../apps/api/src/modules/tags/popularity.js");
const {POPULARITY}=await import("../apps/api/src/modules/tags/popularityConfig.js");
const {byPopularity,collapsed,todays}=await import("../apps/web/src/features/search/tagOrder.js");
const at=text=>Date.parse(text+"+09:00"),HOUR=3600000,DAY=24*HOUR;
const A={id:1,name:"한옥"},B={id:2,name:"도자기"},C={id:3,name:"차"};
function make(start="2026-12-28T10:00:00"){
  const x={now:at(start),logs:[]};
  x.p=createPopularity({now:()=>x.now,log:m=>x.logs.push(m)});
  // 회원 n명이 같은 태그를 켠다. 주소는 서로 다르게 해 1분 제한과 섞이지 않게 한다.
  x.members=(tag,n)=>{for(let i=0;i<n;i++)x.p.count({tag,member:"m"+i,ip:"10.0."+(i>>8)+"."+(i&255)});};
  x.day=date=>x.p.state().days.get(date);
  return x;
}
test("오늘 5번, 내일 3번, 모레 1번 켜면 날짜별로 1이고 종합은 3이다",()=>{
  const x=make();
  for(const n of [5,3,1]){for(let i=0;i<n;i++)x.p.count({tag:A,guest:"g",ip:"1"});x.now+=DAY;}
  assert.deepEqual(["2026-12-28","2026-12-29","2026-12-30"].map(d=>x.day(d).get(1)),[1,1,1]);
  assert.equal(x.p.state().totals.get(1),3);
});
test("한국 시간 자정이 지나면 새 날짜로 세고 확인값을 버린다",()=>{
  const x=make("2026-12-28T23:59:59");
  assert.equal(x.p.count({tag:A,member:"m",ip:"1"}),true);
  x.now+=500;assert.equal(x.p.count({tag:A,member:"m",ip:"1"}),false);
  const old=[...x.p.state().seen][0];
  x.now+=500;x.p.sweep();assert.equal(x.p.state().seen.size,0,"요청이 없어도 버린다");
  assert.equal(x.p.count({tag:A,member:"m",ip:"1"}),true);
  assert.equal(x.day("2026-12-29").get(1),1);assert.notEqual([...x.p.state().seen][0],old,"매일 다른 값으로 해시한다");
});
test("비회원은 한 주소에서 하루 한도까지만 인정하고 회원은 따로 센다",()=>{
  const x=make(),n=POPULARITY.guestDaily;let ok=0;
  for(let i=0;i<n+10;i++){x.now+=4000;ok+=x.p.count({tag:A,guest:"g"+i,ip:"1"});}
  assert.equal(ok,n);assert.ok(n<POPULARITY.least);
  x.now+=60000;assert.equal(x.p.count({tag:A,member:"m",ip:"1"}),true);
  assert.equal(x.p.count({tag:A,guest:"z",ip:"2"}),true);
  x.now+=DAY;assert.equal(x.p.count({tag:A,guest:"z",ip:"1"}),true,"다음 날 다시 인정한다");
});
test("1분에 20번을 넘으면 그 주소만 10분 멈춘다",()=>{
  const x=make();let ok=0;
  for(let i=0;i<20;i++)ok+=x.p.count({tag:{id:100+i,name:"t"},member:"m",ip:"1"});
  assert.equal(ok,20);
  assert.equal(x.p.count({tag:A,member:"m",ip:"1"}),false);
  assert.equal(x.p.count({tag:A,member:"n",ip:"2"}),true);
  x.now+=10*60000-1;assert.equal(x.p.count({tag:A,member:"m",ip:"1"}),false);
  x.now+=1;assert.equal(x.p.count({tag:A,member:"m",ip:"1"}),true);
  x.now+=60000;x.p.sweep();assert.deepEqual([x.p.state().paused.size,x.p.state().recent.size],[0,0],"지난 주소는 버린다");
});
test("인정되지 않는 요청도 1분 20번에 들어간다",()=>{
  const x=make();
  for(let i=0;i<21;i++)x.p.count({tag:null,guest:"g",ip:"1"});
  assert.equal(x.p.count({tag:A,guest:"g",ip:"1"}),false);
});
// 직전 7일 동안 하루 base번, 오늘 n번.
function week(base,n,days=7){
  const x=make();
  for(let i=0;i<days;i++){x.members(A,base);x.now+=DAY;}
  x.members(A,n);return x;
}
test("의심: 100회 이상이면서 7일 평균의 5배를 넘을 때만이다",()=>{
  const flagged=x=>x.p.state().suspicious.size;
  assert.equal(flagged(week(10,99)),0,"99회");
  assert.equal(flagged(week(10,100)),1,"100회");
  assert.equal(flagged(week(20,100)),0,"정확히 5배");
  assert.equal(flagged(week(20,101)),1,"5배 초과");
  assert.equal(flagged(week(10,150,6)),0,"기록이 6일뿐이면 판정하지 않는다");
});
test("의심 날짜는 보존하지만 순위에서 빼고, 로그에는 태그·날짜·횟수만 남긴다",()=>{
  const x=week(10,150);
  assert.deepEqual(x.logs,["태그 집계 의심 · 한옥 · 2027-01-04 · 100회"]);
  assert.equal(x.day("2027-01-04").get(1),150);assert.equal(x.p.state().totals.get(1),220);
  x.now+=DAY;x.p.rank([1]);
  const [row]=x.p.report().rows;assert.deepEqual([row.recent,row.total,row.suspicious],[70,220,["2027-01-04"]]);
});
test("순위: 끝난 30일만 쓰고 5회 미만은 뺀다. 동률은 기존 순서다",()=>{
  const x=make();
  x.members(C,5);x.members(B,5);x.members(A,4);
  x.p.rank([1,2,3]);assert.deepEqual(x.p.popular(),[],"오늘은 아직 끝나지 않았다");
  x.now+=DAY;x.p.rank([1,2,3]);assert.deepEqual(x.p.popular(),[2,3]);
  x.now+=29*DAY;x.p.rank([1,2,3]);assert.deepEqual(x.p.popular(),[2,3],"30일째");
  x.now+=DAY;x.p.rank([1,2,3]);assert.deepEqual(x.p.popular(),[],"31일째");
  assert.equal(x.p.state().totals.get(2),5);assert.equal(x.day("2026-12-28").get(2),5,"30일이 지나도 지우지 않는다");
});
test("순위는 켤 때 한 번, 그 뒤 새벽 4시에 한 번만 계산한다",()=>{
  const x=make("2026-12-28T23:00:00");let asked=0;const ids=()=>{asked++;return [1];};
  assert.equal(x.p.rankIfDue(ids),true);x.members(A,5);
  assert.equal(x.p.rankIfDue(ids),false);
  x.now=at("2026-12-29T03:59:59");assert.equal(x.p.rankIfDue(ids),false);assert.deepEqual(x.p.popular(),[]);
  x.now=at("2026-12-29T04:00:00");assert.equal(x.p.rankIfDue(ids),true);assert.deepEqual(x.p.popular(),[1]);
  x.now=at("2026-12-29T15:00:00");assert.equal(x.p.rankIfDue(ids),false);
  for(let i=0;i<50;i++)x.p.popular();assert.equal(asked,2);
});
test("빠진 계산을 늦게 해도 계산할 04시를 기준으로 기간을 잡는다",()=>{
  // 29일 새벽 2시의 보충 계산은 28일 04시의 순위라 27일까지만 넣는다.
  const x=make("2026-12-27T22:00:00");x.members(B,5);
  x.now=at("2026-12-28T22:00:00");x.members(A,9);
  const ranked=time=>{x.now=at("2026-12-29T"+time);const done=x.p.rankIfDue(()=>[1,2]);return [done,x.p.popular()];};
  assert.deepEqual(ranked("02:00:00"),[true,[2]]);
  assert.deepEqual(ranked("03:59:59"),[false,[2]]);
  assert.deepEqual(ranked("04:00:00"),[true,[1,2]]);
  assert.deepEqual(ranked("15:00:00"),[false,[1,2]]);
});
test("집계에는 회원, 주소, 쿠키가 남지 않는다",()=>{
  const x=make();x.p.count({tag:A,member:"member-secret",ip:"203.0.113.9"});x.p.count({tag:A,guest:"cookie-secret",ip:"203.0.113.9"});
  const {totals,days,suspicious,seen,guests}=x.p.state(),dump=JSON.stringify([[...totals],[...days].map(([d,m])=>[d,[...m]]),[...suspicious],[...seen],[...guests],x.p.report()]);
  assert.doesNotMatch(dump,/secret|203\.0/);
});
test("태그 순서: 고른 순서대로 맨 앞, 나머지는 인기순, 풀면 제자리",()=>{
  const all=Array.from({length:30},(_,i)=>({id:i+1,name:"t"+(i+1)})),ordered=byPopularity(all,[9,4,99]);
  assert.deepEqual(ordered.slice(0,4).map(t=>t.id),[9,4,1,2]);
  const now=at("2026-12-28T10:00:00"),ids=(sel,t=now)=>collapsed(ordered,sel,16,t).map(x=>x.id),none=ids([]);
  assert.equal(none.length,16);assert.deepEqual(ids(["t20","t4"]).slice(0,3),[20,4,9]);assert.deepEqual(ids([]),none);
  const turn=none.slice(-2);
  for(let n=0;n<=20;n++){const list=ids(all.slice(0,n).map(t=>t.name).reverse());assert.equal(new Set(list).size,list.length);assert.equal(list.length,Math.max(16,n));}
  const mine=ids(["t"+turn[0]]);assert.equal(mine[0],turn[0]);assert.equal(mine.at(-1),turn[1]);
  assert.deepEqual(ids(["없는 태그"]),none,"목록에 없는 태그는 보이지 않는다");
});
test("오늘의 태그: 한국 날짜마다 바뀌고 낮은 순위를 모두 돌아간다",()=>{
  const all=Array.from({length:29},(_,i)=>({id:i+1,name:"t"+i})),pick=t=>todays(all,16,t).map(x=>x.id).join();
  assert.equal(pick(at("2026-12-28T00:00:00")),pick(at("2026-12-28T23:59:59")));
  assert.notEqual(pick(at("2026-12-28T23:59:59")),pick(at("2026-12-29T00:00:00")));
  const seen=new Set();for(let i=0;i<30;i++)for(const x of todays(all,16,at("2026-12-28T10:00:00")+i*DAY))seen.add(x.id);
  assert.deepEqual([...seen].sort((a,b)=>a-b),all.slice(14).map(x=>x.id));
  assert.equal(collapsed(all.slice(0,16),[],16).length,16);
});
// 실제 서버를 켜서 안내 문구로 확인한다. 켜지지 않으면 오류를 내고 끝난다.
let port=18911;
const start=(args,env={})=>new Promise(done=>{
  const child=spawn(process.execPath,["apps/api/src/server.js",...args],{env:{...process.env,NODE_TEST_CONTEXT:"",NODE_ENV:"development",DB_MODE:"memory",SERVICE_URL:"",PORT:String(port++),...env}});
  let out="";child.stdout.on("data",d=>{out+=d;if(out.includes("Open http"))setTimeout(()=>child.kill(),200);});child.on("close",()=>done(out));
});
test("가상 집계는 로컬 시연 옵션에서만 켜진다",async()=>{
  const sample=/가상 태그 집계/,local="--local-accounts",tags="--sample-tags";
  const [yes,no,alone,dist,prod]=await Promise.all([start([local,tags]),start([local]),start([tags]),start([local,tags,"--dist"]),start([local,tags],{NODE_ENV:"production"})]);
  assert.match(yes,sample);
  for(const out of [no,alone,dist])assert.match(out,/나들이 v/);
  for(const out of [no,alone,dist,prod])assert.doesNotMatch(out,sample);
  const x=make();assert.equal(x.p.report().sample,false);
  x.p.fillSample([1,2,3,4]);x.p.rank([1,2,3,4]);assert.equal(x.p.report().sample,true);assert.ok(x.p.popular().length);
});

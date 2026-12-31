// v4.9.15 관리자가 기간을 정하는 축제·공연: 자동 상태, 올리기와 삭제, 탭, 추천과 일정에서 빼기.
import "./fixture-env.js";
import {words} from "./planner-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {recommendations} from "../apps/web/src/features/search/banners/data.js";
import {execFileSync} from "node:child_process";
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {festivalRun,festivalState,heldOn,isClosed,isWaiting,yearsLater,isEnded,todayInKorea,byPeriod} from "../apps/web/src/shared/festival.js";
import {canRecommend,canShowOnMap} from "../apps/web/src/shared/placePolicy.js";
import {FestivalTabs,currentTab,inPeriodOrder,periodDetail,periodText,splitByState,stateText} from "../apps/web/src/features/festival.js";
import {closedOn,openInfo} from "../apps/web/src/features/openInfo.js";
import {broken} from "../apps/web/src/features/timeline.js";
import {courseConfig} from "../apps/web/src/features/courseConfig.js";
import {defaults,edit} from "../apps/web/src/features/search/model.js";
import {catalogue,getPlace,management} from "../apps/api/src/modules/content/index.js";
import {deleteFestival,festivalPhoto,listFestivals,saveFestival} from "../apps/api/src/modules/content/festivals.js";
import {search} from "../apps/api/src/modules/search/index.js";
import {draft} from "../apps/api/src/modules/recommend/journey.js";
import {offerFor,pay,ledger,releaseOffDays,reserve,slots,withPrice} from "../apps/api/src/modules/reservation/index.js";
import {feed} from "../apps/api/src/modules/recommend/feed.js";
import {audit} from "../apps/api/src/modules/identity/index.js";
const admin={id:"a4915",loginId:"a4915"},today=todayInKorea();
const plus=n=>new Date(Date.parse(today)+n*86400000).toISOString().slice(0,10);
// 기간 하나를 event 모양으로. 시험을 짧게 쓰려고 낱개 값을 받는다.
const one={startsOn:"",endsOn:"",yearly:false,always:false,closedOn:"",noticeDays:0};
const event=({kind="축제",...o})=>({kind,periods:[{...one,...o}]});
const flat=["startsOn","endsOn","yearly","always","closedOn","noticeDays"];
const body=o=>{
  const all={...base,...o},{periods}=all;
  const single=Object.fromEntries(flat.filter(k=>k in all).map(k=>[k,all[k]]));
  for(const k of flat)delete all[k];
  return {...all,periods:periods||[{...one,...single}]};
};
const base=({kind:"축제",name:"확인용 등불 축제",address:"경상북도 경주시",description:"시험에만 쓰는 축제입니다.",hours:"",displayPrice:"",lat:"",lng:"",cover:"",
  startsOn:plus(-2),endsOn:plus(3),revision:null});
const rowOf=async id=>listFestivals(await management()).find(x=>x.id===id);
const resave=async(id,o)=>{
  const {event,linked,...x}=await rowOf(id),b={...x,...event,...event.periods[0],periods:undefined,...o};
  return saveFestival(admin,body(b),(await management()).find(p=>p.id===id));
};
const found=async b=>(await search({category:"축제/공연",manual:true,...b})).results.map(p=>p.id);
test("상태는 한국 날짜로 정한다. 종료일까지는 진행 중이고 다음 날 0시부터 종료다",()=>{
  const dates={startsOn:"2026-12-20",endsOn:"2027-01-03"},e=event(dates);
  const at=iso=>festivalState(e,todayInKorea(Date.parse(iso)));
  assert.equal(at("2026-12-19T23:59:59+09:00"),"upcoming");assert.equal(at("2026-12-20T00:00:00+09:00"),"on");
  assert.equal(at("2027-01-03T23:59:59+09:00"),"on");assert.equal(at("2027-01-04T00:00:00+09:00"),"ended");
  assert.equal(festivalState(event({...dates,closedOn:"2026-12-22"}),"2026-12-25"),"ended");assert.equal(festivalState(null),"undated");
  assert.ok(!isEnded({subcategory:"축제/공연"}),"기간을 모르는 곳을 종료로 보지 않는다");
  assert.deepEqual([stateText(e,"2026-12-28"),stateText(e,"2027-01-03"),stateText(e,"2026-12-18"),stateText({...e,kind:"이벤트"},"2027-02-01")],
    ["진행 중 · 6일 남음","진행 중 · 오늘까지","2일 뒤 시작","종료된 이벤트"]);
  assert.equal(periodText(e),"2026.12.20 – 2027.01.03");assert.equal(periodText(event({startsOn:"2026-11-14",endsOn:"2026-11-14"})),"2026.11.14");
});
test("관리자가 올리면 바로 보이고, 끝나면 종료 탭에만 남고, 삭제하면 사라진다",async()=>{
  const before=(await catalogue()).length;
  const {id}=saveFestival(admin,body(),null);
  const p=await getPlace(id);
  assert.deepEqual([p.name,p.region,p.group,p.subcategory,p.demo,p.event.periods[0].endsOn],["확인용 등불 축제","경주","액티비티","축제/공연",false,plus(3)]);
  assert.equal((await catalogue()).length,before+1);assert.ok((await found()).includes(id));assert.ok(canRecommend(p)&&canShowOnMap(p));
  await resave(id,{startsOn:plus(-9),endsOn:plus(-1)});
  const old=await getPlace(id);
  assert.ok(isEnded(old)&&!canRecommend(old)&&!canShowOnMap(old));
  assert.ok(!(await found()).includes(id),"도우미처럼 따로 요청하지 않은 검색에는 없다");
  assert.ok((await found({ended:true})).includes(id));
  assert.ok(!(await found({ended:true,category:"액티비티"})).includes(id));
  assert.ok(!JSON.stringify(await feed({})).includes(id));
  await resave(id,{startsOn:plus(-1),endsOn:plus(1),closedOn:today});assert.ok(isEnded(await getPlace(id)),"일찍 끝낼 수 있다");
  const {revision}=await rowOf(id);
  deleteFestival(admin,{id,revision});
  assert.equal(await getPlace(id),null);assert.equal((await catalogue()).length,before);
  assert.throws(()=>deleteFestival(admin,{id,revision}),{status:404});
  assert.ok(audit.some(x=>x.action==="축제 삭제"&&x.target.includes(id)));
});
test("잘못된 값과 먼저 바뀐 축제는 저장하지 않는다",async()=>{
  for(const [o,why] of [[{endsOn:plus(-3)},/빠를 수 없/],[{startsOn:"2026-02-30"},/시작일/],[{endsOn:""},/종료일/],[{endsOn:20260101},/입력|종료일/],[{kind:"장터"},/종류/],
    [{name:" "},/이름/],[{address:"어딘가"},/주소/],[{description:""},/소개/],[{closedOn:"예"},/종료/],[{closedOn:plus(1)},/종료한 날/],[{periods:[]},/하나 이상/],[{yearly:"예"},/기간을 확인/],[{noticeDays:-1},/0~365/],[{noticeDays:"366"},/0~365/],[{noticeDays:""},/0~365/],
    [{yearly:true,endsOn:yearsLater(plus(-2),1)},/1년보다/],[{periods:[{...one,startsOn:plus(1),endsOn:plus(5)},{...one,startsOn:plus(5),endsOn:plus(6)}]},/겹쳐/],
    [{periods:[{...one,always:true},{...one,always:true}]},/상시 운영은 하나/],[{periods:Array(21).fill(one)},/20개/],[{lat:"91",lng:"0"},/범위/],[{displayPrice:"-1"},/범위/],[{cover:"https://x.test/a.jpg"},/사진/]])
    assert.throws(()=>saveFestival(admin,body(o),null),why,JSON.stringify(o));
  assert.throws(()=>saveFestival(admin,body({id:"festival-none"}),undefined),{status:404});
  const {id}=saveFestival(admin,body({displayPrice:"0"}),null),first=await rowOf(id);
  assert.equal(first.displayPrice,0);
  await resave(id,{displayPrice:"5000"});
  const price=audit.find(x=>x.action==="가격 변경"&&x.target===id);assert.deepEqual([price.before_price,price.after_price],[0,5000]);
  await assert.rejects(resave(id,{revision:first.revision}),{status:409});
  assert.throws(()=>deleteFestival(admin,{id,revision:first.revision}),{status:409});
  deleteFestival(admin,{id,revision:(await rowOf(id)).revision});
});
test("사진은 목록에 주소로만 싣고, 바꾸지 않은 저장에도 남는다",async()=>{
  const cover="data:image/jpeg;base64,"+Buffer.from([0xff,0xd8,0xff,...Array(39).fill(1),0xff,0xd9]).toString("base64");
  const {id}=saveFestival(admin,body({cover}),null);
  assert.match((await getPlace(id)).cover,/^\/api\/festivals\/photo\/festival-/);assert.equal(festivalPhoto(id).length,44);
  await resave(id,{name:"이름만 바꾼 축제"});assert.equal(festivalPhoto(id).length,44);
  await resave(id,{cover:""});assert.equal(festivalPhoto(id),null);assert.equal((await getPlace(id)).cover,"");
  deleteFestival(admin,{id,revision:(await rowOf(id)).revision});
});
test("원래 있던 축제에는 기간만 붙이고, 지우면 원래대로 돌아온다",async()=>{
  const place=async()=>(await management()).find(x=>x.id==="demo-t3"),before=await place();
  assert.deepEqual([(await rowOf("demo-t3")).linked,(await rowOf("demo-t3")).revision,before.event],[true,null,event({kind:"공연",always:true})],"시연용 공연은 상시 운영으로 본다");
  saveFestival(admin,body({id:"demo-t3",name:"바뀌면 안 되는 이름",endsOn:plus(-1)}),before);
  const after=await place();assert.equal(after.name,before.name);assert.ok(isEnded(after));
  deleteFestival(admin,{id:"demo-t3",revision:(await rowOf("demo-t3")).revision});
  assert.deepEqual(await place(),before);
  const other=(await management()).find(x=>x.group==="숙소");
  assert.throws(()=>saveFestival(admin,body({id:other.id}),other),/축제와 공연만/);
});
test("일정: 축제 기간 밖의 날에는 추천하지 않고, 직접 담은 곳은 알리기만 한다",()=>{
  const p={group:"액티비티",subcategory:"축제/공연",event:event({startsOn:"2026-12-20",endsOn:"2027-01-03"})};
  const info=openInfo(p,courseConfig),warn=date=>broken({info,start:600,end:660},{date,limit:1260,config:courseConfig});
  assert.equal(closedOn(info,"2027-01-04"),true);assert.equal(closedOn(info,"2027-01-03"),null);
  assert.deepEqual([warn("2027-01-04"),warn("2026-12-25")],[["축제 기간이 아니에요"],[]]);
  assert.ok(heldOn(undefined,"2027-01-04"));assert.ok(!heldOn(event({startsOn:"2026-12-20",endsOn:"2027-01-03",closedOn:"2026-12-21"}),"2026-12-25"));
});
test("탭은 진행 중, 준비 중, 종료 셋이고, 내용이 있는 첫 탭을 기간 순서로 연다",()=>{
  const p=(id,startsOn,endsOn,noticeDays=30)=>({id,event:event({startsOn,endsOn,noticeDays})}),day="2026-12-28";
  const all=[p("a","2026-12-01","2027-02-01"),{id:"always",event:event({always:true})},p("b","2026-12-20","2026-12-30"),p("c","2026-10-01","2026-10-02"),p("d","2026-11-01","2026-11-02"),
    p("soon","2027-01-20","2027-01-21"),p("sooner","2027-01-10","2027-01-11"),p("far","2027-06-01","2027-06-02"),p("quiet","2026-12-29","2026-12-30",0),{id:"none"},{id:"undated",event:{kind:"축제",periods:[]}}];
  const g=splitByState(all,day),ids=tab=>[...g[tab]].sort(byPeriod(tab,day)).map(x=>x.id);
  assert.deepEqual(Object.keys(g),["on","preparing","ended"]);
  assert.deepEqual([ids("on"),ids("preparing"),ids("ended")],[["b","a","always"],["sooner","soon"],["d","c"]]);
  assert.deepEqual(inPeriodOrder(g.on,"on","평점 높은 순"),g.on);
  assert.equal(currentTab(g,null),"on");assert.equal(currentTab(splitByState([all[3]],day),null),"ended");assert.equal(currentTab(g,"upcoming"),"on");assert.equal(currentTab(g,"preparing"),"preparing");
  assert.equal(words(FestivalTabs({groups:g,current:"on",change(){}})).replace(/[\s\d]/g,""),"진행중준비중종료");
  assert.deepEqual(["none","undated","far","quiet","soon","a"].map(id=>isWaiting({...all.find(x=>x.id===id),subcategory:"축제/공연"},day)),[true,true,true,true,false,false]);
  assert.equal(isWaiting({subcategory:"공방"},day),false);
  const s={...defaults(),items:[{id:"x",group:"액티비티",category:"축제/공연",subcategory:"축제/공연",tags:["등불"]}],tags:["등불"],festivalTab:"ended",draft:""};
  assert.deepEqual([edit(s,"category","축제/공연").tags,edit(s,"category","축제/공연").festivalTab],[[],null]);
});
test("서버를 다시 켜도 남고, 깨진 저장 파일은 덮어쓰지 않는다",()=>{
  const dir=mkdtempSync(join(tmpdir(),"nadeuri-festival-")),file=join(dir,"festivals.json");
  const run=code=>execFileSync(process.execPath,["--input-type=module","-e",
    `const m=await import(${JSON.stringify(new URL("../apps/api/src/modules/content/festivals.js",import.meta.url).href)});${code}`],
    {env:{...process.env,FESTIVAL_STORE_PATH:file},encoding:"utf8",stdio:["ignore","pipe","pipe"]});
  const save=`m.saveFestival({id:"a"},${JSON.stringify(body())},null)`;
  try{
    run(save);assert.ok(existsSync(file));assert.equal(run("console.log(m.festivalPlaces().length)").trim(),"1");
    writeFileSync(file,"{깨짐");
    assert.match(run(`try{${save}}catch(e){console.log(e.status)}`),/503/);assert.equal(readFileSync(file,"utf8"),"{깨짐");
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test("상시 운영: 날짜 없이 계속 열리고, 휴무일만 피하며, 관리자가 끝낼 때만 종료된다",async()=>{
  assert.throws(()=>saveFestival(admin,body({always:"예"}),null),/기간을 확인/);
  const {id}=saveFestival(admin,body({kind:"공연",name:"확인용 교대식",always:true,startsOn:"엉뚱한 값",endsOn:"",closedDays:"매주 화요일"}),null),p=await getPlace(id);
  assert.deepEqual(p.event,event({kind:"공연",always:true}));
  assert.deepEqual([festivalState(p.event,"2099-01-01"),stateText(p.event),periodText(p.event)],["always","상시 운영","상시 운영"]);
  assert.ok(canRecommend(p)&&canShowOnMap(p));assert.ok((await found()).includes(id));
  const info=openInfo(p,courseConfig);
  assert.deepEqual(["2026-12-29","2026-12-30"].map(d=>closedOn(info,d)),[true,false]);
  assert.deepEqual(broken({info,start:600,end:660},{date:"2026-12-29",limit:1260,config:courseConfig}),["휴무일이에요"]);
  const g=splitByState([p]);assert.deepEqual([g.on.length,currentTab(g,null)],[1,"on"]);
  assert.equal((await rowOf(id)).closedDays,"매주 화요일");
  await resave(id,{closedOn:today});
  const ended=await getPlace(id);assert.ok(isEnded(ended)&&!canRecommend(ended));assert.equal(stateText(ended.event),"종료된 공연");
  await resave(id,{closedOn:"",always:false,startsOn:plus(1),endsOn:plus(2)});assert.equal(await getPlace(id),null);assert.equal(festivalState((await management()).find(x=>x.id===id).event),"upcoming");
  deleteFestival(admin,{id,revision:(await rowOf(id)).revision});
});
test("예약: 끝난 축제와 기간 밖 날짜는 거절하고, 확정된 예약은 그대로 둔다",async()=>{
  const id="demo-t3",place=async()=>(await management()).find(x=>x.id===id),set=async o=>{
    const row=await rowOf(id);
    return saveFestival(admin,body({id,revision:row.revision,noticeDays:30,...o}),(await management()).find(x=>x.id===id));
  };
  const ask=(owner,date,time)=>reserve(owner,{placeId:id,date,time,quantity:1,accept:true,requestId:"request-"+owner});
  await set({startsOn:plus(1),endsOn:plus(2)});
  const open=await slots(id,plus(1)),time=open.find(x=>x.remaining>0).time;
  assert.ok((await slots(id,plus(3))).every(x=>x.remaining===0));
  await assert.rejects(ask("late",plus(3),time),{status:409,message:/축제 기간/});
  assert.ok([plus(1),plus(2)].includes(withPrice(await place()).nextSlot.date));
  const booked=pay("kept",(await ask("kept",plus(1),time)).id),waiting=await ask("waiting",plus(2),time);
  await set({startsOn:plus(1),endsOn:plus(1)});releaseOffDays(await place());
  assert.throws(()=>pay("waiting",waiting.id),{status:409});
  await set({startsOn:plus(-5),endsOn:plus(-1)});
  assert.equal(offerFor(await place()),null);assert.equal(withPrice(await place()).nextSlot,undefined);
  await assert.rejects(slots(id,plus(1)),{status:404});await assert.rejects(ask("new",plus(1),time),{status:404});
  await set({startsOn:plus(-1),endsOn:plus(9),closedOn:today});await assert.rejects(ask("new",plus(1),time),{status:404});
  assert.equal(ledger().find(x=>x.id===booked.id).status,"confirmed");
  await set({always:true});assert.ok((await slots(id,plus(20))).some(x=>x.remaining>0),"상시 운영은 날짜로 막지 않는다");
  deleteFestival(admin,{id,revision:(await rowOf(id)).revision});assert.ok(offerFor(await place()));
});
test("추천 일정: 날짜가 확정 예약일로 바뀌면 그날 열리지 않는 축제를 뺀다",async()=>{
  const p=(id,group,event)=>({id,name:id,group,region:"경주",regionIds:[1,2],lat:35.8,lng:129.2,visit:"상시",info:{},...(event?{event}:{})});
  const held=event({startsOn:plus(0),endsOn:plus(2)});
  const pool=[p("booked","관광지"),p("fest","액티비티",held),p("meal","음식")],none=async()=>[];
  const booking=placeId=>[{status:"confirmed",placeId,date:plus(7),time:"14:00",quantity:2,duration:{max:60}}];
  const ids=async(...a)=>(await draft(...a)).stops.map(x=>x.id);
  assert.ok((await ids(pool,[],plus(1),1,none)).includes("fest"));
  const later=await draft(pool,booking("booked"),plus(1),1,none);
  assert.deepEqual([later.date,later.stops.map(x=>x.id)],[plus(7),["booked","meal"]]);
  assert.ok((await ids(pool,booking("fest"),plus(1),1,none)).includes("fest"),"예약한 곳은 빼지 않는다");
});
test("여러 기간: 끝난 뒤에는 종료로 두고, 다음 기간의 준비 중이 되면 바꿔 보여 준다",()=>{
  const e={kind:"축제",periods:[{...one,startsOn:"2026-10-02",endsOn:"2026-10-11"},{...one,startsOn:"2027-10-01",endsOn:"2027-10-10",noticeDays:14}]};
  const at=day=>[festivalState(e,day),periodText(e,day)];
  assert.deepEqual(at("2026-10-05"),["on","2026.10.02 – 2026.10.11"]);
  assert.deepEqual(at("2026-10-12"),["ended","2026.10.02 – 2026.10.11"]);assert.equal(periodDetail(e,"2026-10-12"),"2026.10.02 – 2026.10.11 · 다음 일정 2027.10.01");
  assert.deepEqual([at("2027-09-16")[0],at("2027-09-17")[0]],["ended","preparing"]);
  assert.equal(stateText(e,"2027-09-17"),"준비 중 · 14일 뒤 시작");
  assert.deepEqual([festivalState(e,"2027-10-11"),periodDetail(e,"2027-10-11")],["ended","2027.10.01 – 2027.10.10 · 다음 일정 미정"]);
  assert.deepEqual(["2026-10-11","2026-12-01","2027-10-10"].map(d=>heldOn(e,d)),[true,false,true]);
  const none={kind:"축제",periods:[]};
  assert.deepEqual([festivalState(none),stateText(none),periodText(none),heldOn(none,today)],["undated","일정 미정","일정 미정",true]);
});
test("매년 반복: 다음 해에 저절로 열리고, 해를 넘기며, 정한 날수 전부터 준비 중이다",()=>{
  const summer=event({startsOn:"2026-05-01",endsOn:"2026-10-31",yearly:true,noticeDays:30}),state=day=>festivalState(summer,day);
  assert.deepEqual(["2026-03-31","2026-04-01","2026-05-01","2026-11-01","2030-03-31","2030-04-01","2030-10-31"].map(state),
    ["upcoming","preparing","on","ended","ended","preparing","on"]);
  assert.equal(heldOn(summer,"2025-06-01"),false,"처음 열리기 전 해는 아니다");
  assert.deepEqual([periodDetail(summer,"2026-11-01"),periodDetail(summer,"2027-05-01")],["2026.05.01 – 2026.10.31 · 다음 일정 2027.05.01","2027.05.01 – 2027.10.31 · 매년 열려요"]);
  assert.equal(festivalState(event({startsOn:"2026-05-01",endsOn:"2026-10-31",yearly:true}),"2026-04-30"),"upcoming","0이면 알리지 않는다");
  assert.equal(festivalState(event({startsOn:"2027-05-01",endsOn:"2027-10-31",yearly:true}),"2026-06-01"),"upcoming","처음 여는 해가 내년이어도 된다");
  const winter=event({startsOn:"2026-12-20",endsOn:"2027-02-10",yearly:true});
  assert.deepEqual(["2027-02-10","2027-02-11","2027-12-20","2028-01-15"].map(d=>festivalState(winter,d)),["on","ended","on","on"]);
  assert.deepEqual([yearsLater("2028-02-29",1),yearsLater("2028-02-29",4),yearsLater("2028-02-29",72)],["2029-02-28","2032-02-29","2100-02-28"]);
});
test("매년 반복을 일찍 끝내면 그 회차만 끝나고 다음 해에 다시 열린다",()=>{
  const x={startsOn:"2026-05-01",endsOn:"2026-10-31",yearly:true,closedOn:"2027-08-01"},e=event(x);
  assert.deepEqual(["2026-06-01","2027-05-05","2027-08-01","2028-05-01"].map(d=>heldOn(e,d)),[true,false,false,true]);
  assert.deepEqual([festivalRun(e,"2027-08-01").state,festivalRun(e,"2027-08-01").nextOn],["ended","2028-05-01"]);
  assert.deepEqual([isClosed(e.periods[0],"2027-08-02"),isClosed(e.periods[0],"2027-11-01")],[true,false]);
});
test("기간을 하나만 담던 저장 파일도 그대로 읽는다",()=>{
  const dir=mkdtempSync(join(tmpdir(),"nadeuri-festival-")),file=join(dir,"festivals.json");
  const old={id:"festival-old",kind:"축제",name:"옛 축제",address:"경상북도 경주시",description:"확인용",updatedAt:"2026-12-28T00:00:00.000Z",revision:"r"};
  writeFileSync(file,JSON.stringify([["a",{...old,startsOn:"2026-12-01",endsOn:"2027-01-05",closed:true,always:false}],["b",{...old,id:"festival-b",startsOn:"",endsOn:"",closed:false,always:true}]]));
  try{
    const out=JSON.parse(execFileSync(process.execPath,["--input-type=module","-e",
      `const m=await import(${JSON.stringify(new URL("../apps/api/src/modules/content/festivals.js",import.meta.url).href)});console.log(JSON.stringify(m.festivalPlaces().map(p=>p.event)))`],
      {env:{...process.env,FESTIVAL_STORE_PATH:file},encoding:"utf8"}));
    assert.deepEqual(out,[event({startsOn:"2026-12-01",endsOn:"2027-01-05",closedOn:"2026-12-28",noticeDays:30}),event({always:true})]);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test("준비 중이 되기 전과 일정 미정은 사용자 목록에 없고, 관리자 목록에만 있다",async()=>{
  const {id}=saveFestival(admin,body({startsOn:plus(20),endsOn:plus(21),noticeDays:10}),null),listed=async()=>(await catalogue()).some(x=>x.id===id);
  assert.deepEqual([await listed(),(await found({ended:true})).includes(id),!!await rowOf(id),!!await getPlace(id)],[false,false,true,false]);
  assert.ok(!JSON.stringify(await feed({})).includes(id));
  await resave(id,{noticeDays:20});assert.deepEqual([await listed(),(await found()).includes(id)],[true,true]);
  await resave(id,{periods:[{...one,startsOn:plus(-9),endsOn:plus(-8)},{...one,startsOn:plus(300),endsOn:plus(301),noticeDays:30}]});
  assert.ok(await listed());assert.ok((await found({ended:true})).includes(id),"다음 기간을 알리기 전까지 종료에 있다");
  deleteFestival(admin,{id,revision:(await rowOf(id)).revision});
});
test("준비 기간은 회차마다 따로 보고, 다음 회차를 미리 끝내도 그다음 일정을 알린다",()=>{
  const e={kind:"축제",periods:[{...one,startsOn:"2027-01-10",endsOn:"2027-01-11"},{...one,startsOn:"2027-01-20",endsOn:"2027-01-21",noticeDays:30}]};
  assert.deepEqual([festivalRun(e,"2026-12-31").state,festivalRun(e,"2026-12-31").startsOn],["preparing","2027-01-20"]);
  assert.equal(festivalRun(e,"2027-01-10").startsOn,"2027-01-10");
  const yearly=event({startsOn:"2026-01-02",endsOn:"2026-01-07",yearly:true,noticeDays:30,closedOn:"2027-12-20"});
  assert.deepEqual([festivalRun(yearly,"2027-12-21").state,festivalRun(yearly,"2027-12-21").nextOn],["ended","2029-01-02"]);
});
test("기간 계산은 하루씩 따진 값과 같다",()=>{
  // 씨앗을 고정한 무작위 값. 실패하면 같은 값으로 다시 나온다.
  let seed=4915;const pick=n=>(seed=(seed*1103515245+12345)%2147483648)%n;
  const day=n=>new Date(Date.parse("2026-01-01")+n*86400000).toISOString().slice(0,10),gap=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
  for(let k=0;k<4000;k++){
    const periods=Array.from({length:1+pick(3)},()=>{const s=pick(900);return {...one,startsOn:day(s),endsOn:day(s+pick(200)),yearly:!pick(2),closedOn:pick(4)?"":day(s+pick(1100)),noticeDays:[0,30,365,pick(100)][pick(4)]};});
    const now=day(pick(1500)),e={kind:"축제",periods};
    const all=periods.flatMap(p=>{
      const out=Array.from({length:p.yearly?9:1},(_,i)=>({s:yearsLater(p.startsOn,i),e:yearsLater(p.endsOn,i),notice:p.noticeDays}));
      const end=p.closedOn&&(p.yearly?out.find(x=>x.e>=p.closedOn):out[0]);if(end)end.closed=true;
      return out;
    });
    const open=all.filter(x=>!x.closed),on=open.some(x=>x.s<=now&&now<=x.e),later=open.filter(x=>x.s>now);
    const past=all.some(x=>x.s<=now&&(x.closed||x.e<now)),next=later.map(x=>x.s).sort()[0]||"";
    const want=on?"on":later.some(x=>gap(now,x.s)<=x.notice)?"preparing":past||!next?"ended":"upcoming",run=festivalRun(e,now);
    assert.deepEqual([run.state,heldOn(e,now),want==="ended"?run.nextOn:""],[want,on,want==="ended"?next:""],JSON.stringify({now,periods}));
  }
});
test("추천 여행 코스에는 오늘과 내일 모두 여는 축제만 들어간다",()=>{
  const p=(id,group,e)=>({id,name:id,group,category:group,region:"경주",regionTags:["경북","경주시"],regionKeys:["경주"],regionIds:[1,2],...(e?{event:e}:{})});
  const spots=[p("관광지","관광지"),p("음식","음식")],run=f=>recommendations({region:"전체",items:[...spots,f],results:{results:[f,...spots],conditions:{}}}).stops.map(x=>x.id);
  const fest=o=>p("축제","액티비티",event(o));
  assert.ok(run(fest({startsOn:plus(-1),endsOn:plus(3)})).includes("축제"));assert.ok(run(fest({always:true})).includes("축제"));
  for(const o of [{startsOn:plus(100),endsOn:plus(110),noticeDays:120},{startsOn:plus(1),endsOn:plus(3),noticeDays:30},{startsOn:plus(-3),endsOn:plus(0)},{startsOn:plus(-3),endsOn:plus(-1)}])
    assert.deepEqual(run(fest(o)),["관광지","음식"],JSON.stringify(o));
});

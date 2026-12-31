import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {course,courseWithRoutes} from "../apps/web/src/features/course.js";
import {addDays} from "../apps/web/src/shared/koreanDate.js";
import {courseConfig} from "../apps/web/src/features/courseConfig.js";
import {parseOpen,parseClosed,parseCheckin,openInfo,infoNotes,minutes} from "../apps/web/src/features/openInfo.js";
import {timeline} from "../apps/web/src/features/timeline.js";
import {estimatedLeg} from "../apps/web/src/shared/geo.js";
import {normalizePlan,storedPlan,daySettings} from "../apps/web/src/features/planModel.js";
import {plan as assistantPlan} from "../apps/api/src/modules/plans/index.js";

// 가상 장소 15곳에는 영업시간, 휴무일, 좌표가 없어 이 파일 안에서만 쓰는 장소를 만든다.
const start="2027-04-05"; // 월요일
const open="00:00~24:00",always={휴무일:"연중무휴"};
const make=(id,group,km=0,extra={})=>({id,name:id,group,region:"경주",tags:[],lat:36+km/111.195,lng:127,
  hours:open,info:always,...extra});
const food=(id,km,extra)=>make(id,"음식",km,{subcategory:"한식",...extra});
const inn=(id,km,extra)=>make(id,"숙소",km,{info:{...always,체크인:"15:00~23:00"},...extra});
const sight=(id,km,extra)=>make(id,"관광지",km,extra);
const craft=(id,km,tags,extra)=>make(id,"액티비티",km,{tags,...extra});
const world=()=>[
  ...Array.from({length:18},(_,i)=>sight("s"+i,i*.3)),
  ...Array.from({length:8},(_,i)=>food("f"+i,i*.4+.1)),
  inn("h0",1),inn("h1",2),
  ...["도자기","한지","목공","금속"].map((x,i)=>craft("w"+i,i*.5,["공예",x])),
];
// 화면과 같은 계산으로 시각을 읽는다.
function view(items,o,r=course({items,start,...o})){
  const by=new Map(items.map(p=>[p.id,p]));
  return r.days.map((ids,i)=>{
    const prev=(r.days[i-1]||[]).filter(id=>by.get(id).group==="숙소").pop();
    const points=[...(prev?[{...by.get(prev),id:"origin"}]:[]),...ids.map(id=>by.get(id))];
    return timeline(points,{departure:o.departure||"09:00",mode:o.mode||"car",date:addDays(start,i),records:o.records,
      stopSettings:r.settings[i],overnight:i<r.days.length-1,halfDay:o.halfDay,config:o.config})
      .map((x,j)=>({...x,id:ids[j],group:by.get(ids[j]).group,at:minutes(x.time)+x.offset*1440}));
  });
}
const role=(day,name)=>day.find(x=>x.role===name);
const clean=days=>assert.deepEqual(days.flat().flatMap(x=>[...x.warnings,...(x.conflict?["conflict"]:[])]),[]);
const booked=(placeId,time,date=start,more={})=>({placeId,time,date,status:"confirmed",...more});

test("hours, closed days and check-in are read only in exact forms",()=>{
  assert.deepEqual(parseOpen("10:00~18:00"),{from:600,to:1080});
  assert.deepEqual(parseOpen("10:00 ~ 24:00"),{from:600,to:1440});
  for(const x of ["10:00~18:00 (동절기 17:00)","10:00~20:00 브레이크 15:00~17:00","25:00~26:00","10:00~25:00","10:00~10:00",
    "18:00~02:00","9:00~18:00","10:60~18:00","10:00-18:00","매일 10:00~18:00","",null,"24:00~24:00"])assert.equal(parseOpen(x),null,String(x));
  assert.deepEqual(parseClosed("연중무휴"),[]);
  assert.deepEqual(parseClosed("월요일"),[1]);
  assert.deepEqual(parseClosed("매주 월요일"),[1]);
  assert.deepEqual(parseClosed("월요일, 화요일"),[1,2]);
  for(const x of ["둘째·넷째 월요일","월요일 (공휴일 제외)","월","공휴일","비정기 휴무","월요일, 공휴일","",null])assert.equal(parseClosed(x),null,String(x));
  assert.deepEqual(parseCheckin("15:00"),{from:900,to:null});
  assert.deepEqual(parseCheckin("15:00 이후"),{from:900,to:null});
  assert.deepEqual(parseCheckin("15:00~22:00"),{from:900,to:1320});
  for(const x of ["오후 3시","15:00 이후 문의","25:00","22:00~15:00","체크인 15:00","",null])assert.equal(parseCheckin(x),null,String(x));
});
test("notes name only what is unknown",()=>{
  const notes=(p)=>infoNotes(openInfo(p,courseConfig),start);
  assert.deepEqual(notes(sight("a",0)),[]);
  assert.deepEqual(notes(sight("a",0,{hours:null})),["영업시간 확인 필요"]);
  assert.deepEqual(notes(sight("a",0,{info:{}})),["휴무일 확인 필요"]);
  assert.deepEqual(notes(sight("a",0,{hours:"10시쯤",info:{}})),["영업시간·휴무일 확인 필요"]);
  assert.deepEqual(notes(inn("a",0,{info:{...always,체크인:"15:00"}})),["체크인 마감 확인 필요"]);
  assert.deepEqual(notes(inn("a",0,{info:always})),["체크인 시간 확인 필요"]);
});
test("three-day course keeps meals, breakfast, stay, end time and every rule",()=>{
  const items=world(),days=view(items,{days:3});
  clean(days);
  for(const [i,day] of days.entries()){
    const lunch=role(day,"lunch"),dinner=role(day,"dinner");
    assert.ok(lunch.at>=660&&lunch.at<=780);
    assert.ok(dinner.at>=1020&&dinner.at<=1200);
    assert.ok(day.length>4,"하루 장소 수가 고정되지 않는다");
    const last=day.at(-1);
    if(i<2){assert.equal(last.role,"stay");assert.ok(last.at<=1260);}
    else {assert.ok(!role(day,"stay"));assert.ok(last.at+last.duration<=1260);}
    if(i){
      const morning=role(day,"breakfast");
      assert.equal(day[0],morning);assert.equal(morning.time,"08:00");assert.ok(morning.travel>=0);assert.equal(morning.from,"origin");
      assert.ok(lunch.at-morning.at>=180);
    }else assert.ok(!role(day,"breakfast"));
    for(const x of day.slice(day.indexOf(dinner)+1))assert.equal(x.role,"stay");
  }
  assert.equal(days[0][0].time,"09:00");
  assert.equal(days[0].at(-1).id,days[1].at(-1).id);
  const rest=days.flat().filter(x=>x.role!=="stay").map(x=>x.id);
  assert.equal(new Set(rest).size,rest.length);
});
test("the same input gives the same course and never edits the input",()=>{
  const items=world(),before=JSON.stringify(items);
  assert.deepEqual(course({items,start,days:3}),course({items,start,days:3}));
  assert.deepEqual(course({items:items.slice().reverse(),start,days:2}).days,course({items,start,days:2}).days);
  assert.equal(JSON.stringify(items),before);
});
test("breakfast follows departure: too early and too late are skipped with a reason",()=>{
  const items=world();
  const at=(departure)=>{const r=course({items,start,days:2,departure});return [role(view(items,{days:2,departure},r)[1],"breakfast"),r.notices[1].find(x=>x.role==="breakfast")?.reason];};
  assert.equal(at("08:00")[0].time,"07:00");
  assert.equal(at("10:30")[0].time,"09:30");
  assert.equal(at("07:59")[0],undefined);assert.match(at("07:59")[1],/출발 전에/);
  const [edge]=at("11:30");assert.equal(edge.time,"09:30");assert.equal(edge.rest,60);
  assert.equal(at("11:31")[0],undefined);assert.match(at("11:31")[1],/오래 비어/);
  const lunch=role(view(items,{days:2,departure:"10:30"})[1],"lunch");
  assert.ok(lunch.at>=750);
});
test("cafes and bars are not lunch or dinner, a cafe may be breakfast, unknown kinds come last",()=>{
  const cafe=food("cafe",0,{subcategory:"디저트/카페"}),bar=food("bar",0,{tags:["주점"]}),tea=food("tea",0,{tags:["다실"]});
  const unknown=food("unknown",0,{subcategory:null}),far=food("far",9);
  const base=[sight("s",0),inn("h",0),cafe,bar,tea,unknown];
  let days=view([...base,far],{days:2});
  assert.equal(role(days[0],"lunch").id,"far");assert.equal(role(days[0],"dinner").id,"unknown");
  assert.equal(role(days[1],"breakfast").id,"cafe");
  // 이름은 판단에 쓰지 않는다.
  days=view([sight("s",0),food("a",0,{name:"카페 다실"})],{days:1});
  assert.equal(role(days[0],"lunch").id,"a");
});
test("closed days, closed operation and places closing during the visit are never recommended",()=>{
  const closed=["월요일","매주 월요일","일요일, 월요일"].map((x,i)=>sight("closed"+i,0,{info:{휴무일:x}}));
  const items=[...closed,sight("off",0,{operation:"휴업"}),sight("gone",0,{operation:"폐업"}),
    sight("early",0,{hours:"08:00~09:59"}),sight("late",0,{hours:"20:00~23:00"}),
    sight("edge",0,{hours:"09:00~10:00"}),food("f",0,{info:{휴무일:"월요일"}})];
  const r=course({items,start,days:1});
  assert.deepEqual(r.days,[["edge"]]);
  assert.match(r.notices[0].find(x=>x.role==="lunch").reason,/시간이 맞는 식당이 없어요/); // 바로 옆 식당이 월요일 휴무다. 등록된 식당이 없는 것이 아니다.
  assert.ok(course({items,start:addDays(start,1),days:1}).days[0].includes("f"));
});
test("boundary minutes: lunch at 13:00, dinner end and stay at 21:00 pass, one minute more fails",()=>{
  const items=[food("f",0),food("g",0)];
  const lunch=departure=>role(view(items,{days:1,departure})[0],"lunch");
  assert.equal(lunch("13:00").time,"13:00");assert.equal(lunch("13:01"),undefined);
  const dinner=departure=>role(view(items,{days:1,departure})[0],"dinner");
  assert.equal(dinner("20:00").time,"20:00");assert.equal(dinner("20:01"),undefined);
  const near=[food("f",0),inn("h",11.67)],travel=estimatedLeg(near[0],near[1],"car").estimatedMinutes;
  assert.ok(travel>=20);
  const day=x=>view(near,{days:2,departure:x})[0];
  const latest=1260-travel-60,clock=m=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
  assert.equal(role(day(clock(latest)),"stay").time,"21:00");
  assert.equal(role(day(clock(latest+1)),"dinner"),undefined);
  assert.equal(role(day(clock(latest+1)),"stay").id,"h","저녁이 없어도 숙소는 넣는다");
});
test("no dinner: the stay is still added and nothing new starts from 17:00",()=>{
  const items=[...Array.from({length:14},(_,i)=>sight("s"+i,i*.1)),inn("h",0)];
  const r=course({items,start,days:2}),[day]=view(items,{days:2},r);
  assert.equal(day.at(-1).role,"stay");
  assert.ok(day.filter(x=>!x.role).every(x=>x.at<1020));
  assert.ok(day.filter(x=>!x.role).at(-1).at>=960);
  assert.deepEqual(r.notices[0].map(x=>x.role),["lunch","dinner"]);
});
test("half day ends five hours after departure or at 21:00",()=>{
  const items=world();
  let [day]=view(items,{days:1,halfDay:true});clean([day]);
  assert.ok(day.at(-1).at+day.at(-1).duration<=840);assert.ok(role(day,"lunch"));assert.ok(!role(day,"dinner"));
  [day]=view(items,{days:1,halfDay:true,departure:"17:30"});clean([day]);
  assert.ok(role(day,"dinner"));assert.ok(day.at(-1).at+day.at(-1).duration<=1260);
});
test("late departure explains an empty day",()=>{
  const r=course({items:world(),start,days:1,departure:"20:30"});
  assert.deepEqual(r.days,[[]]);assert.match(r.notices[0][0].reason,/출발 시간이 늦어/);
});
test("few candidates: missing meal and stay each keep a reason",()=>{
  const r=course({items:[sight("s",0)],start,days:2});
  assert.deepEqual(r.days,[["s"],[]]);
  assert.deepEqual(r.notices[0].map(x=>x.role),["lunch","dinner","stay"]);
  assert.deepEqual(r.notices[1].map(x=>x.role),["breakfast","lunch","dinner"]);
});
test("bookings stay fixed, meals move around them, conflicts are only reported",()=>{
  const items=world();
  let records=[booked("w0","10:30",start,{duration:{max:165}})];
  let r=course({items,start,days:1,records}),[day]=view(items,{days:1,records},r);
  assert.equal(day.find(x=>x.id==="w0").time,"10:30");assert.ok(!role(day,"lunch"));
  assert.match(r.notices[0].find(x=>x.role==="lunch").reason,/겹쳐/);
  assert.ok(role(day,"dinner"));
  // 예약한 식당은 그 끼니가 된다.
  records=[booked("f3","12:10")];[day]=view(items,{days:1,records});
  assert.equal(role(day,"lunch").id,"f3");assert.equal(role(day,"lunch").time,"12:10");
  // 예약끼리 겹치면 둘 다 두고 사이에 넣지 않는다.
  records=[booked("w0","14:00"),booked("w1","14:30")];
  r=course({items,start,days:1,records});[day]=view(items,{days:1,records},r);
  const i=day.findIndex(x=>x.id==="w0");
  assert.equal(day[i+1].id,"w1");assert.equal(day[i+1].time,"14:30");assert.ok(day[i+1].conflict&&day[i+1].overlap);
});
test("times set by the user stay, overlap is reported and nothing is inserted between",()=>{
  const items=world(),keep=[[{id:"s7",setting:{time:"14:00"}},{id:"s0",setting:{time:"14:30"}},{id:"s3"}]];
  const [day]=view(items,{days:1,keep});
  const i=day.findIndex(x=>x.id==="s7");
  assert.equal(day[i].time,"14:00");assert.equal(day[i+1].id,"s0");assert.equal(day[i+1].time,"14:30");assert.ok(day[i+1].conflict);
  assert.ok(day.some(x=>x.id==="s3"));
});
test("places chosen by the user are kept even when they break a rule",()=>{
  const items=[...world(),sight("mon",0,{info:{휴무일:"월요일"}}),craft("w9",0,["도자기"])];
  const keep=[[{id:"mon"},{id:"w9"},{id:"w0"}]],[day]=view(items,{days:1,keep});
  for(const id of ["mon","w9","w0"])assert.ok(day.some(x=>x.id===id),id);
  assert.ok(day.find(x=>x.id==="mon").warnings.includes("휴무일이에요"));
});
test("one workshop per specific tag in the whole trip, for any theme",()=>{
  for(const tag of ["도자기","전통주","처음 보는 주제"]){
    const items=[...Array.from({length:6},(_,i)=>craft("same"+i,i*.1,["공예","체험",tag])),craft("other",.2,["공예","한지"]),
      ...Array.from({length:6},(_,i)=>food("f"+i,i*.1)),inn("h",0)];
    const ids=course({items,start,days:3}).days.flat();
    assert.equal(ids.filter(x=>x.startsWith("same")).length,1,tag);
    assert.ok(ids.includes("other"),"넓은 태그만 같으면 넣는다");
    // 사용자가 다른 날에 담은 체험도 센다.
    const next=course({items,start,days:3,keep:[[],[],[{id:"same5"}]]}).days.flat();
    assert.deepEqual(next.filter(x=>x.startsWith("same")),["same5"]);
  }
});
test("detours, distance limit, interest and similarity decide in that order",()=>{
  const between=[food("a",0,{hours:"11:00~12:00"}),food("b",20,{hours:"17:00~21:00"})];
  // b로 가는 길의 장소는 넣고, 되돌아가는 장소는 뺀다.
  let ids=course({items:[...between,sight("mid",10),sight("back",-8)],start,days:1,departure:"11:00"}).days[0];
  assert.ok(ids.indexOf("a")<ids.indexOf("mid")&&ids.indexOf("mid")<ids.indexOf("b"));
  assert.ok(!ids.includes("back")||ids.indexOf("mid")<ids.indexOf("back"));
  // 60분을 넘으면 식당과 숙소도 뺀다.
  const far=course({items:[sight("s",0),food("far",40),inn("hfar",40)],start,days:2,keep:[[{id:"s"}]]});
  assert.deepEqual(far.days,[["s"],[]]);
  // 10분 안이면 관심도가, 관심도가 같으면 비슷하지 않은 곳이 먼저다.
  const items=[sight("s",0),sight("near",1),sight("liked",3)];
  const first=o=>course({items,start,days:1,keep:[[{id:"s"}]],...o}).days[0].filter(x=>x!=="s")[0];
  const vectors=new Map([["s",new Map([["x",1]])],["near",new Map([["x",1]])],["liked",new Map([["y",1]])]]);
  assert.equal(first({vectors}),"liked");
  assert.equal(first({vectors,config:{...courseConfig,similarityPenalty:0}}),"near");
  assert.equal(first({vectors,taste:new Map([["y",1]]),config:{...courseConfig,similarityPenalty:0}}),"liked");
  assert.equal(first({vectors,config:{...courseConfig,detourTolerance:0}}),"near");
  // 유사도만으로는 빼지 않는다.
  assert.equal(course({items,start,days:1,vectors,keep:[[{id:"s"}]]}).days[0].length,3);
  assert.equal(first({score:p=>p.id==="near"?1:0}),"near","점수 함수만 바꿀 수 있다");
});
test("verified places first, unknown only when nothing else fits; same group is avoided but allowed",()=>{
  const r=course({items:[sight("unknown",0,{hours:null}),sight("known",9),food("f",0),food("g",0)],start,days:1}).days[0];
  assert.ok(r.indexOf("known")<r.indexOf("unknown"));
  const many=course({items:[...Array.from({length:6},(_,i)=>sight("s"+i,0)),craft("w",3,["한지"]),food("f",0),food("g",0)],start,days:1,keep:[[{id:"s0"}]]}).days[0];
  assert.ok(many.indexOf("w")<many.indexOf("s1"));assert.ok(many.filter(x=>x[0]==="s").length>1);
});
test("unknown travel reserves 30 minutes, is labelled, and never precedes a booking",()=>{
  const lost={lat:null,lng:null},items=[food("f",0),food("g",0),sight("s",0,lost)];
  const r=course({items,start,days:1}),[day]=view(items,{days:1},r),i=day.findIndex(x=>x.id==="s");
  assert.ok(i>=0);
  const next=day[i+1];
  assert.equal(next.travel,null);assert.ok(next.reserved);
  assert.ok(next.at>=day[i].at+day[i].duration+30);
  const records=[booked("w","10:30")],all=[sight("s",0,lost),craft("w",0,["한지"])];
  const ids=course({items:all,start,days:1,records}).days[0];
  assert.ok(ids.indexOf("s")!==ids.indexOf("w")-1);
});
test("free time is filled first, then shown once before the meal, never under ten minutes",()=>{
  const gap=hours=>{
    const items=[food("f",0,{hours}),sight("s",0,{hours:"09:00~10:00"})];
    return view(items,{days:1})[0];
  };
  let day=gap("11:00~12:00");
  assert.deepEqual(day.map(x=>[x.id,x.time,x.wait]),[["s","09:00",0],["f","11:00",60]]);
  assert.equal(day[0].duration,60,"체류시간에 나누어 더하지 않는다");
  const w=start=>timeline([sight("s",0),food("f",0)],{departure:"09:00",stopSettings:{s:{minutes:start},f:{role:"lunch"}},date:"2027-04-05"})[1];
  assert.equal(w(110).wait,10);assert.equal(w(111).wait,0);assert.equal(w(111).time,"11:00");assert.equal(w(120).wait,0);
  day=view([...world(),sight("x",0)],{days:1})[0];
  assert.ok(day.filter(x=>x.group==="관광지").length>1,"먼저 장소를 채운다");
});
test("settings change results without touching rules in code",()=>{
  const items=world(),{meals}=courseConfig;
  const run=change=>view(items,{days:2,config:{...courseConfig,...change}});
  const early=run({dayEnd:"19:00"});clean(early);assert.ok(early[0].at(-1).at<=1140);
  const lunch=role(run({meals:{...meals,lunch:{...meals.lunch,from:"12:30",to:"13:30"}}})[0],"lunch");
  assert.ok(lunch.at>=750&&lunch.at<=810);
  assert.ok(run({visitEnd:"10:00",meals:{...meals,dinner:{...meals.dinner,from:"22:00",to:"22:30"}}})[0].filter(x=>!x.role).every(x=>x.at<780));
  assert.equal(course({items,start,days:1,config:{...courseConfig,maxDetour:-1}}).days[0].length,0);
  const pots=[craft("a",0,["도자기"]),craft("b",0,["도자기"])];
  assert.equal(course({items:pots,start,days:1}).days[0].length,1);
  assert.equal(course({items:pots,start,days:1,config:{...courseConfig,broadTags:["도자기"]}}).days[0].length,2);
  assert.equal(course({items,start,days:1,config:{...courseConfig,maxAddsPerDay:0}}).days[0].length,2);
});
test("check-in: arrival waits for check-in and never passes its end",()=>{
  const items=[food("f",0),food("g",0),inn("h",0,{info:{...always,체크인:"19:00~20:00"}})];
  assert.equal(role(view(items,{days:2})[0],"stay").time,"19:00");
  assert.equal(role(view(items,{days:2,departure:"19:01"})[0],"stay")?.time,"19:01");
  assert.equal(role(view(items,{days:2,departure:"20:01"})[0],"stay"),undefined);
  const known=[inn("a",0,{info:always}),inn("b",.5,{info:{...always,체크인:"15:00"}}),inn("c",1)];
  assert.equal(course({items:known,start,days:2}).days[0][0],"c");
});
test("real routes: fixed order only, at most two retries a day, failure keeps estimates",async()=>{
  const items=world(),options={items,start,days:2};
  const ok=await courseWithRoutes(options,async({points,mode})=>({mode,legs:points.slice(1).map((_,i)=>({seconds:300,meters:900}))}));
  assert.equal(ok.stats.requests,2);
  assert.ok(ok.routes.every(x=>x.route&&!x.route.fallback));
  let calls=0;
  const slow=await courseWithRoutes(options,async({points,mode})=>{calls++;return {mode,legs:points.slice(1).map(()=>({seconds:5400,meters:900}))};});
  assert.ok(calls>2&&calls<=6,"하루 첫 조회 1번과 재조회 2번까지");
  assert.equal(slow.days.length,2);
  const down=await courseWithRoutes(options,async()=>{throw Error("offline");});
  assert.deepEqual(down.days,course(options).days);assert.ok(down.routes[0].route.fallback);
  // 한 구간만 막히면 다른 순서로 다시 맞춘다.
  const [a,b]=[items[0],items[1]],jam=await courseWithRoutes({...options,days:1},async({points,mode})=>({mode,
    legs:points.slice(1).map((p,i)=>({seconds:[a.lat,b.lat].includes(p.lat)?7200:120,meters:100}))}));
  assert.ok(jam.stats.requests<=3);
});
test("changing the date only updates warnings",()=>{
  const p=sight("s",0,{info:{휴무일:"화요일"}});
  const at=date=>timeline([p],{departure:"09:00",date})[0];
  assert.deepEqual(at(start).warnings,[]);assert.deepEqual(at(addDays(start,1)).warnings,["휴무일이에요"]);
  assert.equal(at(start).time,at(addDays(start,1)).time);
  assert.ok(timeline([sight("s",0,{hours:"10:00~18:00"})],{departure:"09:00",date:start})[0].warnings.includes("영업시간이 아니에요"));
});
test("stop settings are per day; the old form opens, saves and reopens without loss",()=>{
  const old={region:"경주",start,length:"1박 2일",days:[["a","h"],["b","h"]],stopSettings:{a:{time:"10:10"},h:{time:"19:00",minutes:30},gone:{time:"09:00"}}};
  const once=storedPlan(old),twice=storedPlan(JSON.parse(JSON.stringify(once)));
  assert.deepEqual(twice,once);assert.deepEqual(once.days,old.days);
  assert.ok(Array.isArray(once.stopSettings));
  assert.deepEqual(once.stopSettings,[{a:{time:"10:10"},h:{time:"19:00",minutes:30}},{h:{time:"19:00",minutes:30}}]);
  once.stopSettings[0].h.time="20:00";assert.equal(daySettings(once,1).h.time,"19:00");
  assert.equal(old.stopSettings.h.time,"19:00");
  const short=normalizePlan({...storedPlan(old),length:"당일치기"});
  assert.deepEqual(short.days,[["a","h","b"]]);
  const moved=normalizePlan({length:"당일치기",days:[["a"],["b"]],stopSettings:[{}, {b:{time:"15:00"}}]});
  assert.equal(moved.stopSettings[0].b.time,"15:00");
});
// v5.0.10: 사용자 결정으로 도우미 일정의 약속이 바뀌었다. 지역과 기간을 말해야 짜고(빠지면 되묻는다),
// 일정 화면의 추천 코스와 같은 기준으로 날짜별로 돌려준다. 그래서 질문에 지역을 넣고 기대하는 모양을 고쳤다.
const located=()=>world().map(p=>({...p,regionIds:["R/경북","R/경북/경주시"],regionKeys:["경북","경주","경북 경주시"]}));
test("assistant keeps its response form and uses the same rules",()=>{
  const items=located();
  for(const [q,nights] of [["경주 반나절 일정",0],["경주 당일치기 일정",0],["경주 1박 2일 일정",1],["경주 2박 3일 일정",2]]){
    const r=assistantPlan(q,items);
    assert.deepEqual(Object.keys(r),["duration","length","nights","region","days","settings","notices","stops"]);
    assert.ok(r.stops.length>1);
    // v5.0.14: 초안에 식당과 숙소를 표시하려고 kind가 붙는다.
    r.stops.forEach((x,i)=>assert.deepEqual(x,{id:x.id,name:x.id,order:i+1,day:x.day,kind:x.kind,travelMinutes:null}));
    assert.deepEqual(r.days,course({items,days:nights+1,halfDay:nights===0&&q.includes("반나절"),tidy:true}).days);
    assert.equal(r.days.filter(day=>day.some(id=>id[0]==="h")).length,nights);
  }
});

// 화면
const ctx=vm.createContext({console});
vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
const storage=new Map();
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x?.props?[x,...nodes(x.props.children)]:[];
const words=n=>Array.isArray(n)?n.map(words).join(""):n?.props?words(n.props.children):n===false||n==null?"":String(n);
async function planner(items,plan){
  Object.assign(globalThis,{React:ctx.React,sessionStorage:{getItem:()=>null},
    localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}});
  const {Planner}=await import("../apps/web/src/features/planner.js");
  const user={id:"rules"};
  storage.set("nadeuri-v1:journey-rules",JSON.stringify({region:"전체",start,party:2,...plan}));
  const p=new Planner({items,favs:[],prefs:{enabled:false,tags:[]},user});
  p.setState=(v,cb)=>{p.state={...p.state,...(typeof v==="function"?v(p.state):v)};cb?.();};
  p.alive=true;
  return p;
}
const saved=()=>JSON.parse(storage.get("nadeuri-v1:journey-rules"));
test("planner: free time stays out of numbers, routes and saved places; roles and reasons stay on screen",async t=>{
  const items=[sight("s",0,{hours:"09:00~10:00"}),food("f",0,{hours:"11:00~12:00"}),inn("h",1)];
  const p=await planner(items,{length:"1박 2일",days:[[],[]]});
  const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;});
  const sent=[];
  globalThis.fetch=async(_,o)=>{const {points,mode}=JSON.parse(o.body);sent.push(points.length);
    return Response.json({mode,legs:points.slice(1).map(()=>({seconds:60,meters:100}))});};
  await p.suggest();
  assert.deepEqual(saved().days,[["s","f","h"],["h"]].map((d,i)=>i?[]:d));
  assert.deepEqual(sent,[3]);
  p.syncRoute();assert.equal(sent.length,1,"추천할 때 조회한 경로를 다시 묻지 않는다");
  assert.ok(p.state.route);
  const tree=nodes(p.render()),text=words(p.render());
  assert.match(text,/자유시간 59분/);assert.match(text,/점심/);assert.match(text,/숙박/);assert.match(text,/저녁가까이에 등록된 식당이 없어요/);
  assert.equal(tree.filter(x=>x.type==="article").length,3);
  assert.deepEqual(tree.find(x=>x.type?.name==="KakaoMap").props.points.map(x=>x.order),[1,2,3]);
  assert.ok(!JSON.stringify(saved()).includes("자유시간"));
  assert.equal(tree.filter(x=>x.type==="select"&&nodes(x).some(o=>o.props.children==="60분")).length,2,"숙소에는 체류시간이 없다");
  // 메시지는 사라져도 이유는 남는다.
  p.setState({message:""});assert.match(words(p.render()),/저녁가까이에 등록된 식당이/);
  p.change({day:1});assert.match(words(p.render()),/점심/);
});
test("planner: repeated stay has separate times, date and travel changes keep user times",async()=>{
  const items=world(),r=course({items,start,days:3});
  const p=await planner(items,{length:"연박",nights:2,days:r.days,stopSettings:r.settings,notices:r.notices});
  const h=r.days[0].at(-1);
  p.updateStop(h,{time:"20:10"});
  assert.equal(saved().stopSettings[0][h].time,"20:10");assert.ok(!saved().stopSettings[1][h].time);
  assert.equal(p.routePoints()[0].id,r.days[0][0]);
  p.change({day:1});
  assert.equal(p.routePoints()[0].id,"origin");assert.equal(p.routePoints()[0].name,h);
  p.change({start:addDays(start,3),mode:"walk"});
  assert.deepEqual(saved().days,r.days);assert.equal(saved().stopSettings[0][h].time,"20:10");
  // 다른 날로 옮기면 정한 시각도 함께 간다.
  p.change({day:0});const first=r.days[0][0];
  p.updateStop(first,{time:"09:20"});p.moveDay(0,2);
  assert.equal(saved().stopSettings[2][first].time,"09:20");assert.ok(!saved().stopSettings[0][first]);
  assert.equal(saved().days[2].at(-1),first);
});
test("planner: a new course replaces recommended places and keeps the user's",async t=>{
  const items=world(),p=await planner(items,{length:"당일치기",days:[["s5","f0"]],stopSettings:{s5:{time:"15:00"}}});
  globalThis.fetch=async()=>{throw Error("offline");};
  // 확인 창에서 승인한 것으로 둔다.
  const before=globalThis.document;
  t.after(()=>{globalThis.document=before;});
  const element=tag=>({tag,dataset:{},children:[],setAttribute(){},prepend(){},remove(){},close(){},focus(){},
    append(x){this.children.push(x);},showModal(){this.children[0].onsubmit({preventDefault(){}});}});
  globalThis.document={createElement:element,body:element("body")};
  await p.suggest();
  const first=saved();
  assert.ok(first.days[0].includes("s5")&&first.days[0].includes("f0")&&first.days[0].length>4);
  assert.equal(first.stopSettings[0].s5.time,"15:00");assert.ok(!first.stopSettings[0].s5.auto&&!first.stopSettings[0].f0.auto);
  assert.ok(first.days[0].filter(id=>!["s5","f0"].includes(id)).every(id=>first.stopSettings[0][id].auto));
  p.change({departure:"12:30"});await p.suggest();
  const second=saved();
  assert.ok(second.days[0].includes("s5")&&second.days[0].includes("f0"));
  assert.notDeepEqual(second.days,first.days);
});
test("drafts from the assistant split at the stay and become meals",async()=>{
  const {splitDraft,acceptDraft}=await import("../apps/web/src/features/planner.js");
  const items=located().map(p=>({...p,hours:null}));
  assert.deepEqual(splitDraft(["s0","h0","s1","h0","s2"],3,items),[["s0","h0"],["s1","h0"],["s2"]]);
  assert.deepEqual(splitDraft(["a","b","c","d"],2,items),[["a","b"],["c","d"]]);
  const draft=assistantPlan("경주 1박 2일 일정",items),user={id:"draft"};
  assert.equal(await acceptDraft(draft,null,user,items),true);
  const plan=JSON.parse(storage.get("nadeuri-v1:journey-draft"));
  assert.deepEqual(plan.days.flat().sort(),draft.stops.map(x=>x.id).sort());
  assert.deepEqual(plan.days,draft.days); // 도우미가 나눈 날짜 그대로 담는다.
  assert.ok(Object.values(plan.stopSettings[0]).some(x=>x.role==="lunch"));
  // v5.0.14: 식당이나 숙소를 넣지 못한 이유도 일정에 담긴다.
  const noStay=items.filter(p=>p.group!=="숙소"),lacking=assistantPlan("경주 1박 2일 일정",noStay);
  assert.deepEqual(lacking.notices[0],[{role:"stay",reason:"추천할 숙소를 찾지 못했어요."}]);
  assert.equal(await acceptDraft(lacking,null,{id:"draft-lacking"},noStay),true);
  assert.deepEqual(JSON.parse(storage.get("nadeuri-v1:journey-draft-lacking")).notices,lacking.notices);
  // v5.0.17: 초안에서 고른 출발 시간이 일정에 담긴다. 없거나 이상하면 기본값이다.
  assert.equal(plan.departure,"09:00");
  assert.equal(await acceptDraft({...draft,departure:"10:30"},null,{id:"draft-late"},items),true);
  assert.equal(JSON.parse(storage.get("nadeuri-v1:journey-draft-late")).departure,"10:30");
  assert.equal(await acceptDraft({...draft,departure:"25:00"},null,{id:"draft-odd"},items),true);
  assert.equal(JSON.parse(storage.get("nadeuri-v1:journey-draft-odd")).departure,"09:00");
});
test("performance: 10,000 and 1,000 candidates",()=>{
  let seed=7;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const groups=["관광지","음식","액티비티","숙소","스토어"],tags=["도자기","한지","야경","사찰","전통주","바다","정원","목공","시장","한옥"];
  const items=Array.from({length:10000},(_,i)=>{
    const group=groups[i%5];
    return {id:"p"+i,name:"장소 "+i,group,category:group,region:"R"+Math.floor(i/5)%10,subcategory:group==="음식"?(i%3?"한식":"디저트/카페"):null,
      lat:34.5+rand()*3.5,lng:126.5+rand()*2.5,tags:[tags[Math.floor(rand()*10)],tags[Math.floor(rand()*10)],"공예"],
      description:"조용한 골목 "+tags[Math.floor(rand()*10)]+" 이야기 "+Math.floor(rand()*400),
      hours:rand()<.5?"09:00~21:00":null,info:rand()<.5?{휴무일:"월요일",체크인:"15:00"}:{}};
  });
  const report=[];
  for(const [name,pool] of [["전체 10,000곳",items],["한 지역 1,000곳",items.filter(p=>p.region==="R3")]])for(const days of [1,3,31]){
    globalThis.gc?.();
    const memory=process.memoryUsage().heapUsed,at=performance.now();
    const r=course({items,pool,start,days});
    report.push({name,days,ms:Math.round(performance.now()-at),heapMB:Math.round((process.memoryUsage().heapUsed-memory)/1048576),checked:r.stats.checked,stops:r.days.flat().length});
    assert.ok(r.days[0].length>3);
  }
  console.log("PERF "+JSON.stringify(report));
  assert.ok(report[1].ms<10000);
});

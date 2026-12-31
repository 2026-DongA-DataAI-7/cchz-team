// v5.0.10: 추천 코스의 하루 6곳 상한과 찜, 여행 도우미의 일정 되묻기.
import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {course} from "../apps/web/src/features/course.js";
import {courseConfig} from "../apps/web/src/features/courseConfig.js";
import {plan,isTrip,lengthOf,regionOf,readRegion} from "../apps/api/src/modules/plans/index.js";
import {areaOptions} from "../apps/web/src/shared/regions.js";
import {raniTalk,TRIP_LENGTHS} from "../apps/web/src/features/raniTalk.js";
import {answer} from "../apps/api/src/modules/assistant/index.js";

const open="00:00~24:00",always={휴무일:"연중무휴"};
const at=(city,ids)=>({region:city,regionIds:ids,regionKeys:[ids[1].split("/")[1],city,ids[1].split("/").slice(1).join(" ")]});
const GJ=at("경주",["R/경북","R/경북/경주시"]),JJ=at("전주",["R/전북","R/전북/전주시"]);
const make=(id,group,km,east=0,extra={})=>({id,name:id,group,tags:[],lat:36+km/111.195,lng:127+east/90,hours:open,info:always,...GJ,...extra});
const town=()=>[
  ...Array.from({length:40},(_,i)=>make("s"+i,"관광지",(i%8)*.4,Math.floor(i/8)*.4)),
  ...Array.from({length:8},(_,i)=>make("f"+i,"음식",i*.4+.1,.2,{subcategory:"한식"})),
  make("h0","숙소",1,.4,{info:{...always,체크인:"15:00~23:00"}}),
];
const visits=(r,items)=>r.days.map((ids,i)=>ids.filter(id=>!r.settings[i][id]?.role&&items.find(p=>p.id===id).group!=="숙소"));

// v5.0.14: 상한을 5곳으로 낮췄다. 값은 courseConfig 한 곳에만 있다.
test("추천 코스: 식사와 숙소를 뺀 방문지는 하루 상한까지만 넣는다",()=>{
  const items=town();
  for(const days of [1,2,3]){
    const r=course({items,days,tidy:true});
    for(const day of visits(r,items))assert.ok(day.length>0&&day.length<=courseConfig.maxVisitsPerDay,`${days}일 ${day.length}곳`);
  }
  assert.equal(courseConfig.maxVisitsPerDay,5);
  // 일정 화면 밖(예약 추천 등)에서 쓰는 기존 동작은 그대로다.
  assert.ok(visits(course({items,days:1}),items)[0].length>6);
});
test("추천 코스: 사용자가 담은 곳은 6곳이 넘어도 빼지 않고, 더 넣지도 않는다",()=>{
  const items=town(),mine=["s0","s1","s2","s3","s4","s5","s6","s7"];
  const r=course({items,days:1,tidy:true,keep:[mine.map(id=>({id}))]});
  for(const id of mine)assert.ok(r.days[0].includes(id),id);
  assert.deepEqual(visits(r,items)[0].slice().sort(),mine);
});
test("추천 코스: 찜은 동선 안에 있을 때만 먼저 넣고, 먼 찜은 넣지 않는다",()=>{
  const items=[...town(),make("far","관광지",300)];
  const plain=course({items,days:1,tidy:true}),chosen=new Set(plain.days[0]);
  const near=items.filter(p=>p.group==="관광지"&&p.id!=="far"&&!chosen.has(p.id)).slice(0,6).map(p=>p.id);
  const r=course({items,days:1,tidy:true,favs:[...near,"far"]});
  assert.ok(r.days[0].some(id=>near.includes(id)),"가까운 찜이 하나도 들지 않았다");
  assert.ok(!r.days[0].includes("far"));
  assert.ok(visits(r,items)[0].length<=6);
  // 찜은 일정 화면의 추천 코스에서만 본다.
  assert.deepEqual(course({items,days:1,favs:[...near,"far"]}).days,course({items,days:1}).days);
});
test("체류시간: 분류마다 기준값이 있다",()=>{
  for(const k of ["박물관/전시","디저트/카페","전통시장","사찰","일반 관광지","문화시설"])assert.ok(courseConfig.duration[k]>=30,k);
});
test("일정을 부탁하는 말만 일정으로 읽는다",()=>{
  for(const q of ["1박2일여행만들어야해","경주 1박 2일 일정 짜줘","여행 추천해줘","전주 당일치기 코스","서울 반나절 일정","여행 계획 세워줘"])assert.ok(isTrip(q),q);
  for(const q of ["조용한 카페 추천해줘","경주 여행지 추천해줘","한옥","막걸리 양조장 찾아줘","경주 공방"])assert.ok(!isTrip(q),q);
  assert.deepEqual(lengthOf("1박2일여행"),{length:"1박 2일",nights:1});
  assert.deepEqual(lengthOf("2박 3일"),{length:"연박",nights:2});
  assert.deepEqual(lengthOf("당일치기"),{length:"당일치기",nights:0});
  assert.deepEqual(lengthOf("반나절만"),{length:"반나절",nights:0});
  assert.equal(lengthOf("여행 추천해줘"),null);
});
test("장소를 찾는 말은 일정으로 읽지 않는다",()=>{
  for(const q of ["경주 숙소 1박 추천해줘","경주 1박 할 한옥스테이 추천해줘","축제 일정 알려줘","통영 공연 일정 알려줘","전주 한옥마을 산책 코스 알려줘","내일 경주 도자기 체험 2명 일정"])assert.ok(!isTrip(q),q);
  for(const q of ["템플스테이 넣어서 1박2일 일정 짜줘","축제 보러 가는 여행 계획 세워줘","경주 2박 3일 일정",
    "경주 맛집 위주로 1박2일 코스 추천해줘","1박2일 체험 여행 추천해줘","경주 1박2일 여행 추천해줘 숙소 포함"])assert.ok(isTrip(q),q);
});
test("기간은 하루, 이틀, 사흘, N일로도 읽고 날짜는 기간으로 읽지 않는다",()=>{
  assert.deepEqual(lengthOf("하루"),{length:"당일치기",nights:0});
  assert.deepEqual(lengthOf("이틀"),{length:"1박 2일",nights:1});
  assert.deepEqual(lengthOf("사흘 정도"),{length:"연박",nights:2});
  assert.deepEqual(lengthOf("2일"),{length:"1박 2일",nights:1});
  assert.deepEqual(lengthOf("3일 동안"),{length:"연박",nights:2});
  assert.equal(lengthOf("5월 3일 경주"),null);
});
test("지역: 뺀 곳, 보통 말과 같은 이름, 시도와 이름이 같은 시, 여러 곳",()=>{
  const spot=(id,city,ids)=>make(id,"관광지",0,0,at(city,ids));
  const items=[...town(),spot("b0","부산",["R/부산","R/부산/해운대구"]),spot("b1","부산",["R/부산","R/부산/해운대구"]),spot("y0","예산",["R/충남","R/충남/예산군"]),
    spot("k0","광주",["R/경기","R/경기/광주시"]),spot("g0","광주",["R/광주","R/광주/동구"]),spot("a0","안동",["R/경북","R/경북/안동시"])],areas=areaOptions(items);
  assert.equal(regionOf("예산 10만원으로 부산 1박2일 일정 짜줘",areas),"부산");
  assert.equal(regionOf("예산군 1박2일 일정",areas),"충남 예산군");
  assert.equal(regionOf("충남 예산 당일치기",areas),"충남 예산군");
  assert.equal(regionOf("경주 말고 부산 1박 2일 일정",areas),"부산");
  assert.equal(regionOf("경주말고 부산",areas),"부산");
  assert.equal(regionOf("경기도 광주 당일치기",areas),"경기 광주시");
  assert.equal(regionOf("광주 당일치기",areas),"광주");
  assert.deepEqual(readRegion("안동이나 경주 1박2일 일정",areas),{region:null,options:["경북 경주시","경북 안동시"]});
  assert.deepEqual(readRegion("경주에서 부산 1박2일",areas),{region:null,options:["경북 경주시","부산"]});
  assert.deepEqual(plan("경주랑 부산",items,{prior:"여행 일정 1박 2일"}).ask.regions,["경북 경주시","부산"]);
  assert.equal(regionOf("경북 경주 1박2일",areas),"경북 경주시");
  // 여러 곳을 말했으면 그 가운데서 고르게 묻는다.
  assert.deepEqual(plan("안동이나 경주 1박2일 일정",items).ask,{region:true,length:false,regions:["경북 경주시","경북 안동시"]});
  // 되물은 뒤의 답이 앞에서 말한 지역과 기간을 바꾼다.
  assert.equal(plan("아니 부산",items,{prior:"여행 일정 경북 경주시"}).q,"여행 일정 부산");
  assert.equal(plan("부산으로 바꿀래",items,{prior:"여행 일정 경북 경주시 1박 2일"}).region,"부산");
  assert.equal(plan("이틀",items,{prior:"여행 일정 경북 경주시"}).duration,"1박 2일");
  assert.equal(plan("하루",items,{prior:"여행 일정 경북 경주시"}).duration,"당일치기");
  assert.equal(plan("2일",items,{prior:"여행 일정 경북 경주시"}).duration,"1박 2일");
});
test("지역은 시군구, 줄인 이름, 시도 순서로 읽는다",()=>{
  const items=[...town(),make("j0","관광지",0,0,JJ),make("j1","음식",0,0,JJ)],areas=areaOptions(items);
  assert.equal(regionOf("경주시 일정",areas),"경북 경주시");
  assert.equal(regionOf("전주 1박2일",areas),"전북 전주시");
  assert.equal(regionOf("경상북도 여행 계획",areas),"경북");
  assert.equal(regionOf("여행 추천해줘",areas),null);
  // 줄인 이름은 낱말 첫머리에서만 읽는다.
  const yeoju=areaOptions([...items,make("y0","관광지",0,0,at("여주",["R/경기","R/경기/여주시"]))]);
  for(const q of ["1박 2일 코스 보여주는 거 있어?","죽여주는 일정 짜줘"])assert.equal(regionOf(q,yeoju),null,q);
  for(const q of ["여주 여행 보여줘","여주시 당일치기","1박2일 여주여행"])assert.equal(regionOf(q,yeoju),"경기 여주시",q);
  assert.equal(regionOf("전주여행 보여주는 일정",yeoju),"전북 전주시");
});
test("일정: 빠진 것만 되묻고, 둘 다 있으면 날짜별로 짠다",()=>{
  const items=town();
  assert.equal(plan("조용한 카페 추천해줘",items),null);
  const both=plan("여행 추천해줘",items);
  assert.deepEqual(both.ask,{region:true,length:true,regions:["경북 경주시"]});
  assert.equal(both.q,"여행 일정");
  // 되물은 뒤에 직접 친 짧은 답은 앞의 부탁에 붙여 읽는다. 긴 말이나 지역이 없는 말은 답으로 읽지 않는다.
  const typed=plan("경주로 갈래",items,{prior:"1박2일여행만들어야해"});
  assert.equal(typed.duration,"1박 2일");assert.equal(typed.region,"경북 경주시");
  assert.deepEqual(plan("경주",items,{prior:"여행 추천해줘"}).ask,{region:false,length:true,regions:[]});
  assert.equal(plan("경주",items,{prior:"여행 추천해줘"}).q,"여행 일정 경북 경주시");
  assert.equal(plan("1박2일여행만들어야해",items).q,"여행 일정 1박 2일");
  for(const q of ["조용한 카페","경주에 있는 조용한 카페 추천해줘","고마워","경주 공방","경주 맛집","갈래"])assert.equal(plan(q,items,{prior:"여행 추천해줘"}),null,q);
  assert.equal(plan("경주",items,{prior:"조용한 카페 추천해줘"}),null);
  assert.equal(plan("경주",items),null);
  assert.equal(plan("1박2일",items,{prior:"여행 추천해줘 경주"}).duration,"1박 2일");
  for(const q of ["1박 2일 정도요","당일치기로 갈래","2박 3일"])assert.ok(plan(q,items,{prior:"여행 추천해줘 경주"}).stops.length>1,q);
  for(const q of ["경주시","경북 경주시","경주로 가자","경주요"])assert.equal(plan(q,items,{prior:"1박2일여행만들어야해"}).region,"경북 경주시",q);
  assert.deepEqual(plan("여행 추천해줘",items,{prior:"여행 추천해줘 경주"}).ask.region,true);
  assert.deepEqual(both.stops,[]);
  assert.deepEqual(plan("1박2일여행만들어야해",items).ask,{region:true,length:false,regions:["경북 경주시"]});
  assert.deepEqual(plan("경주 여행 계획",items).ask,{region:false,length:true,regions:[]});
  const done=plan("1박2일여행만들어야해 경북 경주시",items);
  assert.equal(done.ask,undefined);
  assert.equal(done.duration,"1박 2일");assert.equal(done.region,"경북 경주시");assert.equal(done.days.length,2);
  assert.deepEqual(done.stops.map(x=>x.id),done.days.flat());
  assert.deepEqual(done.stops.map(x=>x.day),done.days.flatMap((d,i)=>d.map(()=>i+1)));
  assert.ok(done.days[0].includes("h0")&&!done.days[1].includes("h0"));
  // 관심 없음으로 숨긴 곳은 넣지 않는다.
  const hidden=[done.stops[0].id];
  assert.ok(!plan("경주 1박 2일 일정",items,{hidden}).stops.some(x=>x.id===hidden[0]));
  // 하루 방문지 수는 밖에서 값으로 넘길 수 있다.
  const few=plan("경주 당일치기 일정",items,{limits:{maxVisitsPerDay:2}});
  assert.equal(few.days[0].filter(id=>id[0]==="s").length,2);
  // 넣을 곳이 없으면 비워 둔다.
  assert.deepEqual(plan("경주 당일치기 일정",items,{hidden:items.map(p=>p.id)}).ask?.region,true);
});
test("라니: 빠진 지역과 기간을 버튼으로 묻고, 고른 말을 질문에 붙인다",()=>{
  const q="여행 추천해줘",said=ask=>[{role:"user",text:q,ask:q,opts:{}},{role:"bot",text:"답",items:[],plan:{ask,stops:[]}}];
  const region=raniTalk(said({region:true,length:true,regions:["경북 경주시","전북 전주시"]}),false,{items:[]});
  assert.equal(region.say,"어디로 떠나세요?");
  assert.deepEqual(region.actions.map(a=>[a.label,a.ask]),[["경북 경주시",q+" 경북 경주시"],["전북 전주시",q+" 전북 전주시"]]);
  const length=raniTalk(said({region:false,length:true,regions:[]}),false,{items:[]});
  assert.equal(length.say,"얼마나 다녀오세요?");
  assert.deepEqual(length.actions.map(a=>a.ask),TRIP_LENGTHS.map(x=>q+" "+x));
  assert.deepEqual(TRIP_LENGTHS,["반나절","당일치기","1박 2일","2박 3일"]);
  for(const x of TRIP_LENGTHS)assert.ok(lengthOf(q+" "+x),x);
  const done=raniTalk([{role:"user",text:q},{role:"bot",text:"답",items:[],plan:{duration:"1박 2일",stops:[{id:"a"}]}}],false,{items:[]});
  assert.deepEqual(done.actions,[]);
});
test("여행 도우미: 되묻는 버튼을 차례로 누르면 일정이 나오고, 장소를 찾는 말은 그대로 찾는다",async()=>{
  const ask=async q=>{const out=[];await answer(q,new AbortController().signal,x=>out.push(x),"ko",{q,tags:[],hidden:[],context:{}});
    const r=out.find(x=>x.type==="resources");return {role:"bot",text:"답",items:r.items,plan:r.plan,mode:out.at(-1).mode,said:out.filter(x=>x.text).length};};
  let q="1박2일여행만들어야해",m=await ask(q);
  assert.ok(m.plan.ask.region&&!m.plan.ask.length&&!m.items.length&&m.said===1);
  q=raniTalk([{role:"user",text:q,ask:q,opts:{}},m],false,{items:[]}).actions.find(a=>a.ask.includes("경주")).ask;m=await ask(q);
  assert.equal(m.plan.duration,"1박 2일");assert.equal(m.plan.region,"경북 경주시");assert.ok(m.plan.stops.length>1);assert.equal(m.mode,"plan");
  q="여행 추천해줘";m=await ask(q);
  q=raniTalk([{role:"user",text:q,ask:q,opts:{}},m],false,{items:[]}).actions[0].ask;m=await ask(q);
  assert.ok(m.plan.ask.length&&!m.plan.ask.region);
  q=raniTalk([{role:"user",text:q,ask:q,opts:{}},m],false,{items:[]}).actions[1].ask;m=await ask(q);
  assert.equal(m.plan.duration,"당일치기");assert.ok(m.plan.stops.length>0);
  const cafe=await ask("조용한 카페 추천해줘");
  assert.equal(cafe.plan,null);
  // 되물은 뒤에 직접 친 답.
  const out=[];await answer("경주",new AbortController().signal,x=>out.push(x),"ko",{q:"경주",tags:[],hidden:[],context:{trip:"1박2일여행만들어야해"}});
  assert.equal(out.find(x=>x.type==="resources").plan.region,"경북 경주시");
  const off=[];await answer("조용한 카페 추천해줘",new AbortController().signal,x=>off.push(x),"ko",{q:"x",tags:[],hidden:[],context:{trip:"1박2일여행만들어야해"}});
  assert.equal(off.find(x=>x.type==="resources").plan,null);
});

// 숙소와 식당의 거리. 12km쯤(자동차 직선 추정 20분)보다 멀면 넣지 않는다.
const km=(a,b)=>Math.hypot((a.lat-b.lat)*111.195,(a.lng-b.lng)*90);
test("추천 코스: 숙소는 그날 마지막 장소에서 가까운 곳을 고른다",()=>{
  const inn=(id,n,e,extra)=>make(id,"숙소",n,e,{info:{...always,체크인:"15:00~23:00"},...extra});
  const items=[...town().filter(p=>p.group!=="숙소"),inn("near",1,1),inn("far",30,0)],by=new Map(items.map(p=>[p.id,p]));
  const r=course({items,days:2,tidy:true}),day=r.days[0],stay=day.at(-1);
  assert.equal(stay,"near");
  assert.ok(km(by.get(day.at(-2)),by.get(stay))<12);
  // 다음 날은 묵은 곳 가까이에서 시작한다.
  assert.ok(km(by.get(stay),by.get(r.days[1][0]))<12);
});
test("추천 코스: 가까운 숙소가 없으면 멀리 넣지 않고 이유를 남긴다",()=>{
  const items=[...town().filter(p=>p.group!=="숙소"),make("far","숙소",25,0,{info:{...always,체크인:"15:00~23:00"}})];
  const r=course({items,days:2,tidy:true});
  assert.ok(!r.days.flat().includes("far"));
  assert.ok(r.notices[0].some(x=>x.role==="stay"),JSON.stringify(r.notices[0]));
  assert.ok(visits(r,items)[0].length>0,"숙소가 없어도 낮 일정은 짠다");
  // 일정 화면 밖에서 쓰는 기존 동작은 그대로다(1시간까지 넣는다).
  assert.ok(course({items,days:2}).days[0].includes("far"));
});
test("추천 코스: 사진 없는 숙소는 사진 있는 가까운 숙소가 없을 때만 고른다",()=>{
  const inn=(id,n,cover)=>make(id,"숙소",n,.4,{info:{...always,체크인:"15:00~23:00"},...(cover?{cover:"a.jpg"}:{})});
  const base=town().filter(p=>p.group!=="숙소");
  assert.equal(course({items:[...base,inn("plain",1,false),inn("shot",40,true)],days:2,tidy:true}).days[0].at(-1),"plain");
  assert.equal(course({items:[...base,inn("plain",1,false),inn("shot",2,true)],days:2,tidy:true}).days[0].at(-1),"shot");
});
test("추천 코스: 식당도 가까운 곳만 넣고, 없으면 비우고 이유를 남긴다",()=>{
  const sights=town().filter(p=>p.group==="관광지"),by=id=>items.find(p=>p.id===id);
  let items=[...sights,make("ff","음식",40,0,{subcategory:"한식"})];
  let r=course({items,days:1,tidy:true});
  assert.ok(!r.days[0].includes("ff"));
  assert.ok(r.notices[0].some(x=>x.role==="lunch"));
  items=town();r=course({items,days:1,tidy:true});
  r.days[0].forEach((id,i)=>{if(by(id).group==="음식"&&i)assert.ok(km(by(r.days[0][i-1]),by(id))<12,id);});
  assert.ok(r.days[0].some(id=>by(id).group==="음식"));
});
test("여행 도우미의 일정: 동의한 회원의 찜을 쓰고, 동의가 없으면 쓰지 않는다",()=>{
  const items=town(),q="경주 당일치기 일정",plain=plan(q,items),chosen=new Set(plain.days[0]);
  const favs=items.filter(p=>p.group==="관광지"&&!chosen.has(p.id)).slice(0,6).map(p=>p.id);
  const mine=plan(q,items,{personal:{enabled:true,tags:[],favs}});
  assert.ok(mine.days[0].some(id=>favs.includes(id)),"찜이 하나도 들지 않았다");
  assert.deepEqual(plan(q,items,{personal:{enabled:false,tags:[],favs}}).days,plain.days);
  assert.deepEqual(plan(q,items,{personal:null}).days,plain.days);
});
test("일정 화면과 서버가 찜과 취향을 추천 코스에 넘긴다",async()=>{
  const {readFileSync}=await import("node:fs"),read=f=>readFileSync(new URL(f,import.meta.url),"utf8");
  assert.match(read("../apps/web/src/features/planner.js"),/tidy:true,favs:prefs\.enabled\?favs:\[\]/);
  assert.match(read("../apps/web/src/features/planner.js"),/keep:x=>[^)]*\(prefs\.enabled&&favs\.includes\(x\.id\)\)/);
  assert.match(read("../apps/api/src/server.js"),/favs: await activity\.favorites\(member\.id\)/);
  assert.match(read("../apps/api/src/modules/assistant/index.js"),/personal: input\.personal, start: state\.date/);
});

test("여행 도우미의 일정: 말한 출발일에 쉬는 곳은 넣지 않는다",async()=>{
  const sights=town().filter(p=>p.group==="관광지").slice(0,3).map(p=>({...p,info:{휴무일:"매주 화요일"}}));
  const items=[...sights,...town().filter(p=>p.group==="음식")],q="경주 당일치기 일정 짜줘";
  assert.ok(plan(q,items).stops.some(x=>x.id[0]==="s"),"날짜를 말하지 않으면 넣는다");
  assert.ok(!plan(q,items,{start:"2027-01-05"}).stops.some(x=>x.id[0]==="s"),"2027-01-05는 화요일이다");
  assert.ok(plan(q,items,{start:"2027-01-06"}).stops.some(x=>x.id[0]==="s"));
  // 도우미가 읽은 날짜가 일정 계산까지 간다.
  const {catalogue}=await import("../apps/api/src/modules/content/index.js");
  const out=[],dated="2027-01-05 경주 당일치기 일정 짜줘";
  await answer(dated,new AbortController().signal,x=>out.push(x),"ko",{q:dated,tags:[],hidden:[],context:{}});
  const r=out.find(x=>x.type==="resources");
  assert.equal(r.booking.date,"2027-01-05");
  assert.deepEqual(r.plan.days,plan(dated,await catalogue(),{start:"2027-01-05"}).days);
});
test("지역: 이름 뒤에 다른 말이 붙었거나 보통 말로 쓴 이름은 읽지 않는다",()=>{
  const spot=(id,city,ids)=>make(id,"관광지",0,0,at(city,ids));
  const items=[...town(),spot("y0","영광",["R/전남","R/전남/영광군"]),spot("g0","고령",["R/경북","R/경북/고령군"]),spot("k0","공주",["R/충남","R/충남/공주시"])],areas=areaOptions(items);
  for(const q of ["영광스러운 1박 2일 일정","고령 부모님과 갈 1박 2일 여행","예산 10만원으로 1박2일 일정 짜줘","경주마 보러 가는 일정"])assert.equal(regionOf(q,areas),null,q);
  assert.equal(regionOf("영광 1박 2일 일정",areas),"전남 영광군");
  assert.equal(regionOf("공주 여행 계획",areas),"충남 공주시");
  assert.equal(regionOf("고령으로 당일치기",areas),"경북 고령군");
  assert.equal(regionOf("경주여행 일정",areas),"경북 경주시");
  assert.equal(regionOf("경주에서 1박",areas),"경북 경주시");
  // 되물었을 때 혼자 쓴 이름은 지역이다.
  assert.equal(plan("공주",items,{prior:"여행 일정 1박 2일"}).region,"충남 공주시");
  // "아무데나"는 장소가 가장 많은 곳이다.
  assert.equal(plan("아무데나",items,{prior:"여행 일정 1박 2일"}).region,"경북 경주시");
  assert.equal(plan("아무데나 좋아",items),null);
});
test("여행 도우미의 일정: 식당이나 숙소를 넣지 못한 이유를 함께 돌려준다",()=>{
  const items=town().filter(p=>p.group!=="숙소"),r=plan("경주 1박 2일 일정",items);
  assert.equal(r.notices.length,2);
  assert.deepEqual(r.notices[0],[{role:"stay",reason:"추천할 숙소를 찾지 못했어요."}]);
  assert.ok(r.notices.flat().every(x=>["lunch","dinner","stay"].includes(x.role)));
});
test("추천 코스: 사진 없는 식당은 사진 있는 가까운 식당이 없을 때만 고른다",()=>{
  const sights=town().filter(p=>p.group==="관광지"),food=(id,n,cover)=>make(id,"음식",n,.2,{subcategory:"한식",...(cover?{cover:"a.jpg"}:{})});
  const meals=r=>r.days[0].filter(id=>id[0]==="p"||id[0]==="c");
  assert.deepEqual(meals(course({items:[...sights,food("p0",1,false),food("p1",2,false),food("c0",40,true)],days:1,tidy:true})).sort(),["p0","p1"]);
  const near=meals(course({items:[...sights,food("p0",1,false),food("c0",1.2,true),food("c1",2,true)],days:1,tidy:true}));
  assert.ok(near.length>0&&near.every(id=>id[0]==="c"),JSON.stringify(near));
});

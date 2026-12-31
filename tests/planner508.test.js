// v5.0.8: 여행 지역을 시군구와 내 주변까지 고르고, 추천 코스의 순서를 정리하고, 일정 지도를 크게 본다.
import test from "node:test";
import assert from "node:assert/strict";
import {open,put,reset,place,nodes,words,saved,settle} from "./planner-env.js";
const {areaOptions,areaFor,inArea,shortArea,AROUND,RADII}=await import("../apps/web/src/shared/regions.js");
const {matches,areaLabel,AreaField,AreaSelect}=await import("../apps/web/src/features/areaPick.js");
const {hub}=await import("../apps/web/src/features/courseHub.js");
const {course}=await import("../apps/web/src/features/course.js");
const {courseConfig}=await import("../apps/web/src/features/courseConfig.js");
const {BigStops,keepInside,escapeBig,lockPage,BIG_CLASS}=await import("../apps/web/src/features/planMapBig.js");
const {BigPlace,SHOWN}=await import("../apps/web/src/features/planMapPlace.js");
const {timeline}=await import("../apps/web/src/features/timeline.js");
const {distance}=await import("../apps/web/src/shared/geo.js");

const at=(id,province,district,lat=36,more={})=>place(id,lat,{region:province,regionKeys:[province,province+" "+district],regionIds:["R/"+province,"R/"+province+"/"+district],...more});
const land=[at("g1","경북","경주시"),at("g2","경북","경주시",36.01),at("a1","경북","안동시",36.5),at("s1","서울","종로구",37.5),place("old",36,{region:"경북",regionKeys:["경북"]})];

test("여행 지역: 장소가 있는 시도와 시군구를 장소 수와 함께 준다",()=>{
  const rows=areaOptions(land);
  assert.deepEqual(rows.map(x=>[x.value,x.count]),[["서울",1],["서울 종로구",1],["경북",4],["경북 경주시",2],["경북 안동시",1]]);
  assert.ok(rows.find(x=>x.value==="경북 경주시").district);
  assert.deepEqual(areaOptions([]),[]);
});
test("여행 지역: 시군구 값은 그 시군구의 장소만 고르고, 시도와 전체는 전과 같다",()=>{
  const ids=region=>land.filter(inArea(region)).map(x=>x.id);
  assert.deepEqual(ids("경북 경주시"),["g1","g2"]);
  assert.deepEqual(ids("경북"),["g1","g2","a1","old"]);
  assert.equal(ids("전체").length,land.length);
});
test("내 주변: 정한 위치에서 반경 안의 곳만 고르고, 위치가 없으면 아무 곳도 고르지 않는다",()=>{
  const origin={lat:36,lng:127};
  const ids=(km,o=origin)=>land.filter(inArea(AROUND,{origin:o,km,distance})).map(x=>x.id);
  assert.deepEqual(ids(5),["g1","g2","old"]);
  assert.deepEqual(ids(1),["g1","old"]);
  assert.deepEqual(ids(30,null),[]);
  assert.ok(!inArea(AROUND,{origin,km:5,distance})({id:"x"}),"좌표가 없는 곳은 넣지 않는다");
});
test("저장된 지역: 내 주변과 있는 시군구는 그대로, 옛 지역 이름은 시도로 돌린다",()=>{
  assert.equal(areaFor(AROUND,land),AROUND);
  assert.equal(areaFor("경북 경주시",land),"경북 경주시");
  assert.equal(areaFor("경북 없는시",land),null,"없는 시군구는 화면이 전체로 돌린다");
  assert.equal(areaFor("경북",land),"경북");
  assert.equal(areaFor("경주",[...land,place("k",36,{region:"경주",regionKeys:["경주","경북"],regionIds:["R/경북","R/경북/경주시"]})]),"경북","옛 일정의 지역 이름은 그 시도로 돌린다");
});
test("지역 찾기: 글자가 없으면 시도만, 글자를 치면 그 글자가 든 시도와 시군구를 보여 준다",()=>{
  const rows=areaOptions(land);
  assert.deepEqual(matches(rows,"").map(x=>x.value),["서울","경북"]);
  assert.deepEqual(matches(rows," 경주 ").map(x=>x.value),["경북 경주시"]);
  assert.deepEqual(matches(rows,"경북").map(x=>x.value),["경북","경북 경주시","경북 안동시"]);
  assert.deepEqual(matches(rows,"없는곳"),[]);
  assert.equal(areaLabel(AROUND,20),"내 주변 · 20km");
  assert.equal(areaLabel("경북 경주시",10),"경북 경주시");
});
test("일정 화면: 기준 장소 칸이 없고 여행 지역 칸은 시군구와 반경을 받는다",()=>{
  reset();put({region:"경북 경주시",days:[[]]});
  const p=open({items:land}),all=nodes(p.render());
  assert.ok(!words(all.find(x=>x.props.className==="plan-config")).includes("기준 장소"));
  assert.equal(all.filter(x=>x.props.className==="planTime").length,1,"출발 시간 칸은 그대로 하나다");
  const field=all.find(x=>x.type===AreaField).props;
  assert.equal(field.value,"경북 경주시");assert.equal(field.km,10);assert.equal(field.total,land.length);
  assert.ok(field.options.some(x=>x.value==="경북 경주시"&&x.count===2));
  field.change("서울 종로구");assert.equal(p.state.region,"서울 종로구");
  field.changeKm(20);field.change(AROUND);
  assert.equal(p.state.region,AROUND);assert.equal(p.state.around,20);
});
test("내 주변 반경은 일정과 함께 저장되어 다시 열어도 그대로다",async()=>{
  reset();put({region:"경북 경주시",days:[["g0"]]});
  const p=open({items:land}),field=()=>nodes(p.render()).find(x=>x.type===AreaField).props;
  field().changeKm(30);field().change(AROUND);
  assert.equal(p.state.around,30);
  await settle();
  assert.equal(saved().around,30);
  const again=open({items:land});
  assert.equal(again.state.region,AROUND);
  assert.equal(again.state.around,30,"다시 열어도 30km다");
  assert.deepEqual(again.state.days,p.state.days,"담아 둔 장소도 그대로다");
  assert.equal(nodes(again.render()).find(x=>x.type===AreaField).props.km,30);
  // 반경만 바꿔도 저장된다. 옛 일정처럼 값이 없거나 이상하면 10km다.
  field().changeKm(5);
  await settle();
  assert.equal(open({items:land}).state.around,5);
  for(const around of [undefined,"30",0,-3,999]){reset();put({region:AROUND,days:[[]],around});assert.equal(open({items:land}).state.around,10,String(around));}
});
test("작은 창을 띄울 수 없는 브라우저에서는 기본 선택 칸으로 같은 값을 고른다",()=>{
  const got=[];
  const box=AreaSelect({value:AROUND,options:areaOptions(land),km:10,change:v=>got.push(v),changeKm:n=>got.push(n)});
  const select=nodes(box).find(x=>x.type==="select").props;
  assert.equal(select.value,AROUND+":10");
  const values=nodes(box).filter(x=>x.type==="option").map(x=>x.props.value);
  assert.deepEqual(values.slice(0,1+RADII.length),["전체",...RADII.map(n=>AROUND+":"+n)]);
  assert.ok(values.includes("경북 경주시"));
  select.onChange({target:{value:AROUND+":30"}});select.onChange({target:{value:"경북 경주시"}});
  assert.deepEqual(got,[30,AROUND,"경북 경주시"]);
});
test("내 주변인데 위치가 없으면 코스를 만들지 않고 알려 준다. 위치가 있으면 반경 안에서만 고른다",async()=>{
  reset();put({region:AROUND,days:[[]]});
  const spots=[...Array.from({length:6},(_,i)=>at("n"+i,"경북","경주시",36+i*.002,{hours:"00:00~24:00",info:{휴무일:"연중무휴"}})),
    at("far","경북","안동시",36.5,{hours:"00:00~24:00",info:{휴무일:"연중무휴"}})];
  const p=open({items:spots});p.setState({origin:null});
  await p.suggest();await settle();
  assert.equal(p.state.message,"지도에서 위치를 먼저 정해 주세요.");assert.deepEqual(p.state.days,[[]]);
  p.setState({origin:{lat:36,lng:127},around:5});
  await p.suggest();await settle();
  const got=p.state.days.flat();
  assert.ok(got.length>0);assert.ok(!got.includes("far"),"반경 밖의 곳은 넣지 않는다");
  assert.equal(saved().region,AROUND);
});

const open24="00:00~24:00",always={휴무일:"연중무휴"};
const spot=(id,group,x,y,more={})=>({id,name:id,group,region:"경주",tags:[],lat:36+y/111.195,lng:127+x/90,hours:open24,info:always,...more});
const path=(ids,by)=>ids.slice(1).reduce((sum,id,i)=>sum+distance(by.get(ids[i]),by.get(id)),0);
function town(seed){
  const next=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
  return [...Array.from({length:10},(_,i)=>spot("s"+i,"관광지",next()*8,next()*8)),
    ...Array.from({length:3},(_,i)=>spot("f"+i,"음식",next()*8,next()*8,{subcategory:"한식"}))];
}
test("순서 정리: 같은 장소로 이동 거리만 줄이고, 식사 자리와 시간은 그대로 지킨다",()=>{
  let shorter=0;
  for(const seed of Array.from({length:30},(_,i)=>i+1)){
    const items=town(seed),by=new Map(items.map(x=>[x.id,x])),start="2027-04-05";
    // 방문지가 많을수록 되돌아가는 길이 생기기 쉽다. 순서 정리만 보려고 하루 상한을 넉넉히 둔다.
    // v5.0.10: 순서 정리 뒤에 식사와 숙소를 다시 고르는 단계가 생겼다. 순서 정리만 견주려고 그 단계는 끈다.
    const many={...courseConfig,maxVisitsPerDay:10,resettle:false};
    const raw=course({items,start,days:1,tidy:true,config:{...many,maxTidy:0}}).days[0],tidy=course({items,start,days:1,tidy:true,config:many}).days[0];
    assert.deepEqual([...tidy].sort(),[...raw].sort(),"고른 장소는 바뀌지 않는다");
    assert.ok(path(tidy,by)<=path(raw,by)+1,"정리한 뒤에 더 멀어지지 않는다");
    if(path(tidy,by)<path(raw,by)-1)shorter++;
    const meals=list=>list.map((id,i)=>by.get(id).group==="음식"?id+"@"+i:null).filter(Boolean);
    assert.equal(meals(tidy).length,meals(raw).length);
    assert.equal(by.get(tidy.at(-1)).group,"음식","저녁은 하루의 끝에 그대로 있다");
  }
  assert.ok(shorter>=3,"되돌아가는 길이 실제로 줄어든다");
});
test("순서 정리: 사용자가 담은 곳과 정한 시각은 옮기지 않는다",()=>{
  const items=town(7),start="2027-04-05";
  const keep=[[{id:"s9"},{id:"s0",time:"15:00"}]];
  const r=course({items,start,days:1,keep,tidy:true}).days[0];
  assert.ok(r.indexOf("s9")<r.indexOf("s0"),"담은 순서를 뒤집지 않는다");
  const fixedOnly=course({items:items.filter(x=>["s9","s0"].includes(x.id)),start,days:1,keep,tidy:true}).days[0];
  assert.deepEqual(fixedOnly,["s9","s0"]);
});
test("출발지가 없으면 첫 장소를 후보가 몰린 곳에서 고른다",()=>{
  const cluster=Array.from({length:8},(_,i)=>spot("c"+i,"관광지",i*.2,0));
  const lone=[spot("z0","관광지",60,60),spot("z1","관광지",-60,40)];
  const center=hub([...lone,...cluster],courseConfig);
  assert.ok(Math.abs(center.lat-36)<.01&&Math.abs(center.lng-127.008)<.02);
  assert.equal(hub([],courseConfig),null);assert.equal(hub([{id:"x"}],courseConfig),null);
  const day=course({items:[...lone,...cluster],start:"2027-04-05",days:1,tidy:true}).days[0];
  assert.ok(day[0].startsWith("c"),"외딴 곳에서 시작하지 않는다");
});
test("넓은 지역: 식사와 숙소가 아닌 곳은 30분 넘게 돌아가면 넣지 않는다",()=>{
  // 한 동네 3곳과 차로 40분쯤 떨어진 곳 하나.
  const items=[spot("a","관광지",0,0),spot("b","관광지",1,0),spot("c","관광지",2,0),spot("away","관광지",0,30)];
  const run=config=>course({items,start:"2027-04-05",days:1,origin:{lat:36,lng:127},tidy:true,...config}).days[0];
  assert.ok(!run({}).includes("away"));
  assert.ok(run({tidy:false}).includes("away"),"도우미와 예약 추천의 코스는 전과 같다");
  assert.ok(run({config:{...courseConfig,maxVisitDetour:60}}).includes("away"),"기준값을 바꾸면 넣는다");
  assert.equal(courseConfig.maxVisitDetour,30);
});

test("지도 크게 보기: 단추를 누르면 같은 지도 칸이 커지고 그날의 방문 순서가 옆에 나온다",()=>{
  reset();put({days:[["a","b"],["c"]],length:"1박 2일",nights:1});
  const p=open(),chosen=[];p.props.select=x=>chosen.push(x.id);p.plot={pick:id=>chosen.push("pick:"+id),highlight(){}};
  const map=()=>nodes(p.render()).find(x=>String(x.props.className||"").startsWith("plan45-map"));
  assert.equal(map().props.className,"plan45-map");
  assert.ok(!nodes(map()).some(x=>x.type===BigStops));
  const openButton=nodes(map()).find(x=>x.props.className==="btn bigOpen");
  assert.equal(words(openButton),"크게 보기");
  p.setState({big:true});
  assert.equal(map().props.className,"plan45-map big");
  const list=nodes(map()).find(x=>x.type===BigStops).props;
  assert.deepEqual(list.rows.map(x=>[x.id,x.order,x.name]),[["a",1,"이름a"],["b",2,"이름b"]]);
  assert.ok(list.rows.every(x=>/^\d\d:\d\d$/.test(x.time)));
  assert.ok(nodes(map()).some(x=>x.props.className==="planDays46"),"큰 창에서도 날짜를 바꾼다");
  list.choose("b");assert.deepEqual(chosen,["pick:b","b"]);
  // 고른 곳은 옆 칸에 사진, 별점, 리뷰로 보여 준다. 지도의 핀을 눌러도 같다.
  const shown=nodes(map()).find(x=>x.type===BigPlace).props;
  assert.equal(shown.place.id,"b");assert.equal(shown.order,2);
  assert.ok(!nodes(map()).some(x=>x.type===BigStops));
  const pin=nodes(map()).find(x=>x.type?.name==="KakaoMap").props.onSelect;
  pin(p.props.items.find(x=>x.id==="a"));assert.equal(nodes(map()).find(x=>x.type===BigPlace).props.place.id,"a");
  shown.back();assert.ok(nodes(map()).some(x=>x.type===BigStops));
  p.setState({bigPick:"c"});assert.ok(!nodes(map()).some(x=>x.type===BigPlace),"이날에 없는 곳은 보여 주지 않는다");
  assert.ok(nodes(map()).some(x=>x.props.className==="btn bigClose"));
  assert.ok(!nodes(map()).some(x=>x.props.className==="btn bigOpen"));
  assert.equal(saved().big,undefined,"키운 상태는 저장하지 않는다");
  p.setState({big:false});
  assert.equal(nodes(map()).find(x=>x.type?.name==="KakaoMap").props.onSelect,p.props.select,"보통 지도에서는 전처럼 요약만 연다");
});
test("방문 순서 목록: 순번과 이름을 보여 주고, 커서와 초점을 지도에 알린다",()=>{
  const seen=[];
  const list=BigStops({rows:[{id:"a",order:1,time:"09:00",name:"가",kind:"사찰"},{id:"b",order:2,time:"",name:"나",kind:""}],point:id=>seen.push(id),choose:id=>seen.push("go:"+id)});
  const buttons=nodes(list).filter(x=>x.type==="button");
  assert.deepEqual(buttons.map(words),["1가09:00 · 사찰","2나"]);
  buttons[0].props.onMouseEnter();buttons[0].props.onMouseLeave();buttons[1].props.onFocus();buttons[1].props.onBlur();buttons[1].props.onClick();
  assert.deepEqual(seen,["a",null,"b",null,"go:b"]);
  assert.equal(words(BigStops({rows:[],point(){},choose(){}})),"이날 방문할 장소를 담아 주세요.");
});
test("큰 창: Esc는 장소 요약을 먼저, 그다음 큰 창을 닫는다. 확인 창이 열려 있으면 그쪽에 맡긴다",()=>{
  const doc=found=>({querySelector:q=>found[q]||null,activeElement:null});
  assert.equal(escapeBig({key:"Escape"},doc({})),"big");
  assert.equal(escapeBig({key:"Escape"},doc({".mini46":{}})),"mini");
  assert.equal(escapeBig({key:"Escape"},doc({".mini46":{},"dialog[open],:popover-open":{}})),null);
  assert.equal(escapeBig({key:"Enter"},doc({})),null);
  assert.equal(escapeBig({key:"Escape",defaultPrevented:true},doc({})),null);
  reset();put({days:[["a","b"]]});
  const done=[],p=open({closeMini:()=>done.push("mini")});p.setState({big:true});
  p.bigBox={querySelector:()=>({focus:()=>done.push("focus")}),contains:()=>false,querySelectorAll:()=>[]};
  const old=globalThis.document;
  try{
    globalThis.document={...old,querySelector:q=>q===".mini46"?{contains:()=>false,querySelectorAll:()=>[]}:null,body:{classList:{toggle(){}}}};
    p.bigKey({key:"Escape",preventDefault(){done.push("stop");}});
    assert.deepEqual(done,["stop","mini","focus"]);assert.equal(p.state.big,true,"요약만 닫는다");
    globalThis.document={...old,querySelector:()=>null,body:{classList:{toggle(){}}}};
    p.bigKey({key:"Escape",preventDefault(){}});
    assert.equal(p.state.big,false);
  }finally{globalThis.document=old;}
});
test("큰 창: Tab은 큰 창과 장소 요약을 이어서 돌고, 가려진 뒤 화면으로 나가지 않는다",()=>{
  const focused=[],item=name=>({name,tabIndex:0,getClientRects:()=>[1],focus(){focused.push(name);}});
  const a=item("a"),b=item("b"),hidden={...item("h"),getClientRects:()=>[]},off={...item("d"),disabled:true},m1=item("m1"),m2=item("m2");
  const box={contains:x=>[a,b,hidden,off].includes(x),querySelectorAll:()=>[a,hidden,off,b]};
  const mini={contains:x=>[m1,m2].includes(x),querySelectorAll:()=>[m1,m2]};
  const key=(boxes,active,shiftKey=false)=>{let stopped=false;const moved=keepInside({key:"Tab",shiftKey,preventDefault(){stopped=true;}},boxes,{activeElement:active});return [moved,stopped];};
  assert.deepEqual(key([box,null],b),[true,true]);assert.deepEqual(key([box,null],a,true),[true,true]);
  assert.deepEqual(focused.splice(0),["a","b"]);
  assert.deepEqual(key([box,null],a),[false,false],"가운데에서는 브라우저에 맡긴다");
  assert.deepEqual(key([box,null],{}),[false,false],"창 밖의 초점은 건드리지 않는다");
  // 요약이 열려 있으면 큰 창의 끝에서 요약으로, 요약의 끝에서 큰 창의 처음으로 간다.
  key([box,mini],b);key([box,mini],m1);key([box,mini],m2);key([box,mini],a,true);key([box,mini],m1,true);
  assert.deepEqual(focused,["m1","m2","a","m2","b"]);
  const names=[];lockPage(true,{body:{classList:{toggle:(name,on)=>names.push([name,on])}}});lockPage(false,{body:{classList:{toggle:(name,on)=>names.push([name,on])}}});
  assert.deepEqual(names,[[BIG_CLASS,true],[BIG_CLASS,false]]);
});
test("지역 찾기: 강원도, 서울시, 경상북도처럼 긴 이름으로도 찾는다",()=>{
  for(const [typed,short] of [["강원도","강원"],["강원특별자치도","강원"],["서울시","서울"],["서울특별시","서울"],["경상북도","경북"],["제주도","제주"],
    ["부산광역시","부산"],["전라북도","전북"],["전북특별자치도","전북"],["경기도","경기"],["충청남도","충남"],["세종시","세종"],["경상북도 경주","경북 경주"],["경상북","경북"]])
    assert.equal(shortArea(typed),short,typed);
  for(const same of ["경주","경북","광주시","제주시","강","경상",""])assert.equal(shortArea(same),same,same);
  const rows=areaOptions([...land,at("j1","제주","제주시",33.5),at("k1","경기","광주시",37.4),at("w1","강원","강릉시",37.7),at("gw","광주","동구",35.1)]);
  const found=q=>matches(rows,q).map(x=>x.value);
  assert.deepEqual(found("강원도"),["강원","강원 강릉시"]);
  assert.deepEqual(found("서울시"),["서울","서울 종로구"]);
  assert.deepEqual(found("경상북도"),["경북","경북 경주시","경북 안동시"]);
  assert.deepEqual(found("경상북도 경주"),["경북 경주시"]);
  assert.deepEqual(found("제주도"),["제주","제주 제주시"]);
  assert.deepEqual(found("제주시"),["제주 제주시"]);
  assert.deepEqual(found("광주시"),["경기 광주시"],"경기 광주시를 광주광역시로 바꾸지 않는다");
  assert.deepEqual(found("광주광역시"),["광주","광주 동구"]);
});
test("내 주변을 골랐는데 위치가 없으면 지도를 펴고 위치 설정 창을 바로 연다",()=>{
  reset();put({days:[[]]});
  const p=open({items:land}),asked=[];
  p.setState({origin:null,mapOpen:false});p.locator={start:()=>asked.push(p.state.mapOpen)};
  const field=()=>nodes(p.render()).find(x=>x.type===AreaField).props;
  field().change(AROUND);
  assert.deepEqual(asked,[true],"접어 둔 지도를 편 뒤에 연다");assert.equal(p.state.region,AROUND);
  const control=nodes(p.render()).find(x=>x.type?.name==="LocationControl");
  assert.equal(control.ref,p.bindLocation);
  p.setState({origin:{lat:36,lng:127}});field().change("경북");field().change(AROUND);
  assert.equal(asked.length,1,"위치가 있으면 묻지 않는다");
  field().change("경북");p.setState({origin:null});field().change("서울");
  assert.equal(asked.length,1,"다른 지역을 고를 때는 묻지 않는다");
});
test("고른 곳: 공개된 리뷰를 세 개까지 보여 주고, 없으면 지어내지 않는다",async()=>{
  const old=globalThis.fetch,asked=[];let answer;
  globalThis.fetch=async url=>{asked.push(String(url));if(answer instanceof Error)throw answer;return Response.json(answer);};
  try{
    const spot=place("a",36,{address:"경주시 교동 1",rating:{count:4,mean:4.5}});
    const make=()=>{const c=new BigPlace({place:spot,order:2,kind:"사찰",back(){},open(){}});c.setState=v=>{c.state={...c.state,...v};};return c;};
    answer=[1,2,3,4].map(i=>({id:"r"+i,score:5-i*.5,at:"2026-12-0"+i+"T01:00:00Z",text:"좋았어요 "+i}));
    let c=make();await c.load();
    assert.ok(asked[0].endsWith("reviews?place=a"));
    let text=words(c.render());
    assert.equal(nodes(c.render()).filter(x=>x.type==="li").length,SHOWN);
    assert.ok(text.includes("이름a")&&text.includes("사찰 · 경주시 교동 1")&&text.includes("좋았어요 1")&&text.includes("2026-12-01"));
    assert.ok(!text.includes("좋았어요 4"));
    answer=[];c=make();c.props.place={...spot,rating:null};await c.load();text=words(c.render());
    assert.ok(text.includes("리뷰 없음"));assert.equal(nodes(c.render()).filter(x=>x.type==="li").length,0);
    answer=new Error("down");c=make();await c.load();
    assert.ok(words(c.render()).includes("리뷰를 불러오지 못했어요."));
    // 늦게 온 답은 다른 곳을 고른 뒤에는 쓰지 않는다.
    let release;answer=[];c=make();globalThis.fetch=()=>new Promise(ok=>{release=()=>ok(Response.json([{id:"x",score:5,at:"2026-01-01",text:"늦은 답"}]));});
    const slow=c.load();c.componentWillUnmount();release();await slow;
    assert.equal(c.state.list,null);
  }finally{globalThis.fetch=old;}
});
// 순서 정리의 보호 조건. 하나라도 지우면 아래 세 테스트 가운데 하나가 실패한다.
const HOURS=["00:00~24:00","13:00~18:00","09:00~11:30","10:00~16:00","14:00~20:00"];
function guarded(seed){
  const next=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
  const items=[...Array.from({length:9},(_,i)=>spot("s"+i,"관광지",next()*10,next()*10,{hours:HOURS[Math.floor(next()*HOURS.length)]})),
    ...Array.from({length:3},(_,i)=>spot("f"+i,"음식",next()*10,next()*10,{subcategory:"한식"}))];
  const by=new Map(items.map(x=>[x.id,x])),start="2027-04-05",mine=["s0","s1"];
  const run=config=>{
    const r=course({items,start,days:1,keep:[mine.map(id=>({id}))],tidy:true,config});
    const rows=timeline(r.days[0].map(id=>by.get(id)),{departure:"09:00",mode:"car",date:start,stopSettings:r.settings[0],overnight:false,config});
    return {ids:r.days[0],rows};
  };
  // v5.0.10: 순서 정리만 견주려고, 그 뒤에 식사와 숙소를 다시 고르는 단계는 끈다. 그 단계는 trip5010 테스트가 본다.
  const only={...courseConfig,resettle:false};
  return {by,mine,raw:run({...only,maxTidy:0}),tidy:run(only)};
}
const SEEDS=Array.from({length:60},(_,i)=>i+1);
test("순서 정리: 사용자가 담은 곳과 식사는 서로의 순서가 그대로다",()=>{
  for(const seed of SEEDS){
    const {by,mine,raw,tidy}=guarded(seed),held=x=>x.ids.filter(id=>mine.includes(id)||by.get(id).group==="음식");
    assert.deepEqual(held(tidy),held(raw),"seed "+seed);
  }
});
test("순서 정리: 옮긴 뒤에도 추천한 곳은 영업시간과 마감 안에 간다",()=>{
  for(const seed of SEEDS){
    const {mine,tidy}=guarded(seed);
    const bad=tidy.rows.filter((x,i)=>!mine.includes(tidy.ids[i])&&(x.warnings.length||x.conflict));
    assert.deepEqual(bad.map(x=>x.warnings),[],"seed "+seed);
  }
});
test("순서 정리: 기다리는 빈 시간이 늘지 않는다",()=>{
  const wait=x=>x.rows.reduce((sum,r)=>sum+(r.wait||0),0);
  for(const seed of SEEDS){
    const {raw,tidy}=guarded(seed);
    assert.ok(wait(tidy)<=wait(raw),"seed "+seed);
  }
});

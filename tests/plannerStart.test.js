// 다음 날은 전날 묵은 숙소에서 출발한다. 좌표가 없는 곳은 주소로 찾는다.
import test from "node:test";
import assert from "node:assert/strict";
import {open,put,saved,place,nodes,words,settle,reset} from "./planner-env.js";
const {exactAddress,spotFinder}=await import("../apps/web/src/features/spots.js");
const {startTime}=await import("../apps/web/src/features/startRow.js");
const hotel=(id,more={})=>place(id,36.1,{group:"숙소",category:"숙소",...more});
const row=p=>nodes(p.render()).find(x=>x.props.className==="startRow");
const map=p=>nodes(p.render()).find(x=>x.type?.name==="KakaoMap").props;
const trip={length:"1박 2일",days:[["a","h"],["b","c"]],departure:"09:00",day:1};
const base=[place("a"),place("b",36.01),place("c",36.02)];

test("2일차 맨 위와 지도에 전날 숙소가 출발지로 보이고 순번과 저장에는 들어가지 않는다",async()=>{
  reset();put(trip);const p=open({items:[...base,hotel("h")]});
  assert.match(words(row(p)),/09:00전날 묵은 숙소에서 출발이름h바꾸기/);
  const tree=nodes(p.render());
  assert.deepEqual(tree.filter(x=>x.props.className==="stopOrder").map(words),["1","2"]);
  assert.match(words(p.render()),/숙소에서 이동시간/);assert.match(words(p.render()),/좌표 확인 2\/2곳/);
  assert.equal(map(p).origin.lat,36.1);assert.equal(map(p).originLabel,"출발");
  assert.deepEqual(map(p).points.map(x=>x.id),["b","c"]);
  assert.ok(p.times()[0].travel>0);
  p.change({mode:"walk"});await settle();assert.deepEqual(saved().days,trip.days);
  p.change({day:0});assert.equal(row(p),undefined,"첫날에는 없다");
});
test("전날 숙소가 여럿이면 마지막 숙소, 없거나 좌표를 모르면 표시하지 않는다",()=>{
  reset();put({...trip,days:[["h","a","g"],["b"]]});
  assert.match(words(row(open({items:[...base,hotel("h"),hotel("g")]}))),/이름g/);
  reset();put(trip);let p=open({items:[...base,hotel("h",{lat:null,lng:null})]});
  assert.equal(row(p),undefined);assert.equal(p.times()[0].time,"09:00");assert.equal(map(p).origin,null);
  reset();put({...trip,days:[["a"],["b"]]});assert.equal(row(open({items:base})),undefined);
});
test("출발지를 그날만 내 위치로 바꾸고 숙소로 되돌린다",()=>{
  reset();put(trip);const p=open({items:[...base,hotel("h")]});
  const press=label=>nodes(row(p)).find(x=>x.type==="button"&&words(x)===label).props.onClick();
  press("바꾸기");press("내 위치");
  assert.equal(p.state.startEdit,"locate","위치를 모르면 먼저 묻는다");
  const ask=nodes(row(p)).find(x=>x.type?.name==="LocationControl").props;
  ask.onChange(null);assert.equal(p.state.startEdit,"locate");
  ask.onChange({lat:36.5,lng:127.5,label:"경주역"});
  assert.match(words(row(p)),/내 위치에서 출발경주역/);assert.equal(map(p).origin.lat,36.5);assert.doesNotMatch(words(p.render()),/숙소에서 이동시간/);
  press("바꾸기");press("전날 숙소");assert.equal(map(p).origin.lat,36.1);
  press("바꾸기");press("내 위치");p.setState({origin:null});assert.equal(map(p).origin.lat,36.1,"위치를 끄면 숙소로 돌아간다");
});
test("출발 시각은 출발 시간보다 먼저 가는 아침 식사에 맞춘다",()=>{
  assert.equal(startTime("09:00",{time:"08:00",offset:0,travel:10}),"07:50");
  assert.equal(startTime("09:00",{time:"09:21",offset:0,travel:21}),"09:00");
  assert.equal(startTime("09:00",{time:"00:30",offset:1,travel:10}),"09:00");
  assert.equal(startTime("09:00",undefined),"09:00");
});
test("주소는 건물 번호까지 있는 것만 다듬어 묻는다",()=>{
  for(const [from,to] of [["전남 보성군 미력면 송재로 539 (도개리)","전남 보성군 미력면 송재로 539"],
    ["전북 전주시 덕진구 대지길 12-13 (덕진동1가) 방화선부채공예연구실","전북 전주시 덕진구 대지길 12-13"],
    ["경기도 하남시 미사강변중앙로7번안길 25 (풍산동) c동 412호","경기도 하남시 미사강변중앙로7번안길 25"],
    ["전북 전주시 덕진구 권삼득로 436(덕진동2가)","전북 전주시 덕진구 권삼득로 436"],
    ["경상북도 경주시 포석로1068번길 27-1","경상북도 경주시 포석로1068번길 27-1"],["부산 해운대구 반송로 911번길 59","부산 해운대구 반송로 911번길 59"],
    ["제주 제주시 1100로 2894-63","제주 제주시 1100로 2894-63"],["경상북도 경주시 인왕동387-1","경상북도 경주시 인왕동387-1"],
    ["경주 (시연용)",""],["경기 용인시 한국민속촌",""],["서울 중구 남산공원",""],[null,""]])assert.equal(exactAddress(from),to,from);
});
test("찾은 좌표는 다시 묻지 않고, 여러 답과 실패는 쓰지 않으며 5분 뒤에 다시 묻는다",async()=>{
  let at=0,reply=()=>({matches:[{lat:35.8,lng:129.2}]});const sent=[];
  const f=spotFinder({now:()=>at,request:async a=>{sent.push(a);return reply();}});
  const p={id:"x",lat:null,lng:null,address:"경주시 포석로 1"},q={...p,address:"경주시 포석로 2"};
  assert.equal(await f.find([p,p,null,place("a")]),true);assert.deepEqual(sent,[exactAddress(p.address)]);
  assert.equal(f.place(p).lat,35.8);assert.equal(p.lat,null,"받은 자료는 바꾸지 않는다");
  assert.equal(await f.find([p]),false);assert.equal(sent.length,1);
  reply=()=>({matches:[{lat:1,lng:1},{lat:2,lng:2}]});assert.equal(await f.find([q]),false);assert.equal(f.place(q).lat,null);
  await f.find([q]);assert.equal(sent.length,2);
  at=5*60000+1;reply=()=>{throw Error("503");};await f.find([q]);await f.find([q]);assert.equal(sent.length,3);
  at*=2;reply=()=>({matches:[{lat:35.9,lng:129.3}]});assert.equal(await f.find([q]),true);assert.equal(f.place(q).lat,35.9);
  const both=await Promise.all([f.find([{...p,address:"경주시 포석로 3"}]),f.find([{...p,address:"경주시 포석로 3"}])]);
  assert.deepEqual(both,[true,false]);assert.equal(sent.length,5,"묻는 중인 주소는 겹쳐 묻지 않는다");
});
test("좌표 없는 전날 숙소를 주소로 찾으면 출발지로 나타나고 좌표는 저장하지 않는다",async()=>{
  reset();put(trip);const before=globalThis.fetch;
  globalThis.fetch=async(url,o)=>url.endsWith("location/address")?Response.json({matches:[{lat:36.2,lng:127.1,address:"x"}]}):before(url,o);
  try{
    const p=open({items:[...base,hotel("h",{lat:null,lng:null,address:"경주시 첨성로 77"})]});
    assert.equal(row(p),undefined);
    await p.locate();await settle();
    assert.match(words(row(p)),/이름h/);assert.equal(map(p).origin.lat,36.2);
    p.change({mode:"walk"});await settle();assert.doesNotMatch(JSON.stringify(saved()),/36\.2/);
  }finally{globalThis.fetch=before;}
});
test("주소 하나를 찾다 실패해도 나머지는 찾고, 실패한 주소만 다시 묻는다",async()=>{
  let at=0;const sent=[],bad="경주시 첨성로 1",good="경주시 첨성로 2";
  const f=spotFinder({now:()=>at,request:async a=>{sent.push(a);if(a===bad&&at===0)throw Error("끊김");return {matches:[{lat:36,lng:128}]};}});
  const list=[{id:"a",address:bad},{id:"b",address:good}];
  assert.equal(await f.find(list),true);
  assert.deepEqual(sent,[bad,good]);
  assert.equal(f.place(list[0]).lat,undefined);assert.equal(f.place(list[1]).lat,36);
  assert.equal(await f.find(list),false);assert.equal(sent.length,2,"5분 안에는 다시 묻지 않는다");
  at=5*60000;
  assert.equal(await f.find(list),true);assert.deepEqual(sent.slice(2),[bad],"실패한 주소만 다시 묻는다");
  assert.equal(f.place(list[0]).lat,36);
});
test("주소가 없는 템플스테이는 따로 확인해 둔 주소로 찾고, 자료에 주소가 있으면 그 주소를 쓴다",async()=>{
  const {templeAddresses}=await import("../apps/web/src/features/templeAddresses.js");
  assert.equal(Object.keys(templeAddresses).length,18);
  for(const [id,address] of Object.entries(templeAddresses))assert.equal(exactAddress(address),address,id+" 주소는 건물 번호까지 있어야 한다");
  const sent=[],f=spotFinder({request:async a=>{sent.push(a);return {matches:[{lat:38.16,lng:128.37}]};}});
  const temple={id:"TS-W26-017",name:"백담사"},own={id:"TS-W26-004",address:"서울특별시 강북구 삼양로 1"};
  assert.equal(await f.find([temple,own,{id:"모르는 곳"}]),true);
  assert.deepEqual(sent,["강원특별자치도 인제군 북면 백담로 746","서울특별시 강북구 삼양로 1"]);
  assert.equal(f.place(temple).lat,38.16);assert.equal(f.place(temple).address,undefined,"주소는 장소 자료에 넣지 않는다");
});
const checks=p=>nodes(p.render()).filter(x=>x.props.className==="row sleepCheck").map(x=>nodes(x).find(y=>y.type==="input").props);
const fields=p=>nodes(p.render()).filter(x=>x.props.className==="timeField").map(x=>words(x).slice(0,3));
test("묵는 곳: 숙소는 저절로 체크되고 하루에 한 곳만 체크된다",async()=>{
  reset();put({...trip,days:[["a","h","g"],["b"]],day:0});
  const p=open({items:[...base,hotel("h"),hotel("g",{lng:128.2})]});
  assert.deepEqual(checks(p).map(x=>x.checked),[false,false,true],"숙소가 둘이면 마지막 숙소다");
  assert.deepEqual(fields(p),["방문","방문","체크인"]);
  checks(p)[1].onChange({target:{checked:true}});await settle();
  assert.deepEqual(saved().days[0],["a","g","h"],"체크한 곳이 그날의 맨 뒤로 간다");
  assert.deepEqual(checks(p).map(x=>x.checked),[false,false,true]);
  assert.equal(saved().stopSettings[0].h.sleep,true);
  checks(p)[0].onChange({target:{checked:true}});await settle();
  assert.deepEqual(saved().days[0],["g","h","a"]);
  assert.deepEqual(checks(p).map(x=>x.checked),[false,false,true],"숙소가 아닌 곳도 체크할 수 있다");
  assert.equal(saved().stopSettings[0].h.sleep,undefined,"다른 곳의 체크는 푼다");
  assert.deepEqual(fields(p),["방문","방문","체크인"]);
});
test("묵는 곳: 체크한 곳이 다음 날 출발지이고, 모두 풀면 출발지가 없다",async()=>{
  reset();put({...trip,days:[["a","h"],["b","c"]],day:0});
  const p=open({items:[...base,hotel("h")]});
  checks(p)[0].onChange({target:{checked:true}});await settle();
  p.setState({day:1});
  assert.match(words(row(p)),/전날 묵은 숙소에서 출발/);assert.equal(map(p).origin.name,base[0].name);
  assert.equal(checks(p).length,0,"마지막 날에는 묵지 않는다");
  p.setState({day:0});
  checks(p)[1].onChange({target:{checked:false}});await settle();
  assert.deepEqual(checks(p).map(x=>x.checked),[true,false],"체크를 푼 곳 대신 남은 숙소가 묵는 곳이다");
  checks(p)[0].onChange({target:{checked:false}});await settle();
  assert.deepEqual(checks(p).map(x=>x.checked),[false,false]);
  assert.deepEqual(fields(p),["방문","방문"]);
  p.setState({day:1});
  assert.equal(row(p),undefined);
});
test("카드에는 분류 글자와 확인 필요 문구를 적지 않고, 일정 아래에 한 번만 알린다",()=>{
  reset();put({length:"당일치기",days:[["a","b"]],departure:"10:00"});
  const p=open({items:base}),all=nodes(p.render());
  const cards=all.filter(x=>x.props.className?.split(" ").includes("stop45")).map(words).join(" ");
  assert.doesNotMatch(cards,/확인 필요/);
  const line=all.filter(x=>x.props.className==="stopNote planCheck");
  assert.equal(line.length,1);assert.equal(words(line[0]),"영업시간과 휴무일은 방문 전에 확인해 주세요.");
  assert.ok(p.times().every(x=>x.notes.length),"모르는 항목은 계산 결과에 그대로 남는다");
});
test("지도를 접어 둔 동안 위치가 지워져도 알아채고 출발지에서 뺀다",async()=>{
  const {setLocation,clearLocation}=await import("../apps/web/src/features/nearby.js");
  reset();put({...trip,days:[["a","h"],["b","c"]]});
  const p=open({items:[...base,hotel("h")]});
  p.componentDidMount();p.setState({mapOpen:false});
  setLocation({lat:36.5,lng:128.5,label:"집"});
  assert.equal(p.state.origin.label,"집");
  p.setState({away:{1:true}});
  assert.equal(p.routePoints()[0].name,"출발 위치");
  clearLocation();
  assert.equal(p.state.origin,null);
  assert.notEqual(p.routePoints()[0].name,"출발 위치","지워진 위치는 경로에 넣지 않는다");
  assert.ok(p.routePoints().every(x=>x.lat!==36.5));
  p.componentWillUnmount();setLocation({lat:36.5,lng:128.5,label:"집"});
  assert.equal(p.state.origin,null,"화면을 떠나면 더 듣지 않는다");
  clearLocation();
});
test("묵는 곳이 확정 예약 때문에 마지막이 아니면 그날 끝에 숙소로 돌아가는 길을 보여 준다",async()=>{
  const back=p=>nodes(p.render()).find(x=>x.props.className==="startRow backRow");
  reset();put({...trip,days:[["h","a"],["b","c"]],day:0,start:"2030-01-07"});
  const p=open({items:[...base,hotel("h")]});
  p.setState({records:[{date:"2030-01-07",placeId:"h",time:"12:00",status:"confirmed"},{date:"2030-01-07",placeId:"a",time:"15:00",status:"confirmed"}]});
  checks(p)[0].onChange({target:{checked:true}});await settle();
  assert.deepEqual(p.state.days[0],["h","a"],"확정 예약의 순서와 시각은 그대로다");
  assert.deepEqual(p.times().map(x=>x.time),["12:00","15:00"]);
  const text=words(back(p));
  assert.match(text,/숙소로 돌아가기/);assert.match(text,/이동시간 · 자동차 · \d+분 · 예상/);
  assert.match(words(nodes(back(p)).find(x=>x.type==="time")),/^\d\d:\d\d$/);
  assert.equal(nodes(p.render()).filter(x=>x.props.className==="stopOrder").length,2,"돌아가는 길은 순번에 넣지 않는다");
  assert.deepEqual(saved().days[0],["h","a"]);
  p.setState({day:1});
  assert.match(words(row(p)),/전날 묵은 숙소에서 출발/);assert.equal(back(p),undefined);
  p.setState({day:0,records:[]});await settle();
  checks(p)[0].onChange({target:{checked:true}});await settle();
  assert.deepEqual(p.state.days[0],["a","h"]);assert.equal(back(p),undefined,"숙소가 마지막이면 보여 주지 않는다");
});
test("숙소에 자정을 넘겨 도착하면 다음 날 표시를 붙인다",async()=>{
  const {wayBack,backRow}=await import("../apps/web/src/features/startRow.js");
  const stay=hotel("h"),last={...place("a"),lat:stay.lat,lng:stay.lng+0.1};
  const late=wayBack(stay,last,{time:"23:50",offset:0,duration:10},"car");
  assert.ok(late.leg.estimatedMinutes>0&&late.leg.estimatedMinutes<60);
  assert.equal(late.offset,1);assert.match(late.time,/^00:\d\d$/);
  assert.equal(words(nodes(backRow(late,"car")).find(x=>x.type==="time")),late.time+" +1");
  const day=wayBack(stay,last,{time:"15:00",offset:0,duration:60},"car");
  assert.equal(day.offset,0);assert.equal(words(nodes(backRow(day,"car")).find(x=>x.type==="time")),day.time);
  assert.equal(wayBack(stay,last,{time:"00:30",offset:1,duration:30},"car").offset,1,"이미 다음 날인 방문 뒤에도 하루만 센다");
});

import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import vm from "node:vm";
import {resolveLegs,batches} from "../apps/web/src/features/routeLegs.js";
import {timeline} from "../apps/web/src/features/timeline.js";
const ctx=vm.createContext({console});
vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
const storage=new Map();
Object.assign(globalThis,{React:ctx.React,matchMedia:()=>({matches:false}),
  sessionStorage:{getItem:()=>null},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
const {Feed,Strip}=await import("../apps/web/src/features/feed.js");
const {NearbyPanel,LocationControl,setLocation,clearLocation,requestLocation}=await import("../apps/web/src/features/nearby.js");
const {agreeLocation}=await import("../apps/web/src/features/locationConsent.js");
const {Planner}=await import("../apps/web/src/features/planner.js");
const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n?.props?[n,...nodes(n.props.children)]:[];
const words=n=>Array.isArray(n)?n.map(words).join(""):n?.props?words(n.props.children):String(n??"");
function mount(c){
  c.setState=(p,cb)=>{c.state={...c.state,...(typeof p==="function"?p(c.state):p)};cb?.();};
  return c;
}
const place=(id,lat)=>({id,name:id,lat,lng:127,tags:[id],group:"관광지",region:"서울"});
test("내 주변을 켜면 추천 줄은 그대로 두고 반경 안의 후보만 서버에서 받는다",async t=>{
  const items=[place("A",36.001),place("B",36.02),place("C",37),place("D",36),
    {...place("E",36),operation:"휴업"},place("F",null)];
  const s={items,prefs:{enabled:true,tags:["B"]},favs:[],recent:[],hidden:["D"],region:"전체",category:"전체",visit:"전체"};
  const sent=[],saved=[],old=[globalThis.fetch,globalThis.sessionStorage,globalThis.window];
  let answer=()=>[{title:"회원님을 위한 추천",ids:["B"]},{title:"지금 둘러볼 곳",ids:["A"]}];
  globalThis.fetch=async(_,o)=>{const body=JSON.parse(o.body);sent.push(body);return Response.json({sections:answer(body),plan:null});};
  globalThis.sessionStorage={getItem:()=>null,setItem:(k,v)=>saved.push(v),removeItem(){}};
  globalThis.window={dispatchEvent(){},addEventListener(){},removeEventListener(){}};
  const feed=mount(new Feed({s})),tick=()=>new Promise(ok=>setTimeout(ok,5));
  const strips=()=>nodes(feed.render()).filter(x=>x.type===Strip).map(x=>[x.props.title,x.props.rows.map(p=>p.id)]);
  const panel=()=>new NearbyPanel(nodes(feed.render()).find(x=>x.type===NearbyPanel).props).render();
  const control=mount(new LocationControl(nodes(panel()).find(x=>x.type===LocationControl).props));
  control.componentDidMount();
  const prev=Object.getOwnPropertyDescriptor(navigator,"geolocation");
  t.after(()=>{control.componentWillUnmount();clearLocation();[globalThis.fetch,globalThis.sessionStorage,globalThis.window]=old;if(prev)Object.defineProperty(navigator,"geolocation",prev);else delete navigator.geolocation;});
  Object.defineProperty(navigator,"geolocation",{configurable:true,value:{getCurrentPosition:ok=>ok({coords:{latitude:36,longitude:127,accuracy:29.6}})}});
  assert.equal(sent.length,0,"처음 알려 온 같은 위치로는 다시 받지 않는다");
  const art=nodes(panel()).find(x=>x.type==="img");
  assert.ok(existsSync("apps/web/public"+art.props.src),"그림 파일이 있다");assert.equal(art.props.alt,"","꾸밈 그림은 읽지 않는다");
  assert.equal(nodes(panel()).filter(x=>x.type==="select").length,0,"위치를 정하기 전에는 반경을 묻지 않는다");
  agreeLocation();requestLocation();await tick();
  assert.deepEqual(sent.at(-1).near,{lat:36,lng:127,km:10});
  assert.deepEqual(strips(),[["회원님을 위한 추천",["B"]],["지금 둘러볼 곳",["A"]]],"줄 이름을 바꾸지 않는다");
  assert.equal(saved.length,0,"위치로 고른 추천은 저장하지 않는다");
  assert.ok(nodes(feed.render()).find(x=>x.type===Strip).props.rows[0].distanceMeters>2000,"카드에 거리를 보여 준다");
  assert.match(words(panel()),/현재 위치.*검색 결과 2곳.*좌표 미확인 1곳/);
  assert.match(words(panel()),/정확도 약\s*30\s*m/,"내 위치의 정확도를 보여 준다");
  assert.match(words(feed.render()),/취향과 맞는 곳이 적어요/);
  // 먼저 보낸 요청의 답이 늦게 와도 뒤의 반경을 덮지 않는다.
  const held=[];globalThis.fetch=(_,o)=>new Promise(ok=>held.push([JSON.parse(o.body).near?.km,ids=>ok(Response.json({sections:[{title:"x",ids}],plan:null}))]));
  const radius=km=>nodes(panel()).find(x=>x.type==="select").props.onChange({target:{value:km}});
  radius("30");assert.deepEqual(strips(),[],"반경이 바뀌면 앞의 추천을 지운다");radius("1");
  assert.deepEqual(held.map(x=>x[0]),[30,1]);
  held[1][1](["A"]);await tick();held[0][1](["B"]);await tick();assert.deepEqual(strips(),[["x",["A"]]]);
  // 받지 못하면 반경 밖의 예전 추천을 보여 주지 않고 알린다.
  globalThis.fetch=async()=>Response.json({error:"잠시 후 다시 시도해 주세요."},{status:503});
  setLocation({lat:37,lng:127,label:"선택 지점"});await tick();
  assert.deepEqual(strips(),[]);assert.match(words(feed.render()),/잠시 후 다시/);assert.match(words(panel()),/선택 지점.*1km/);assert.doesNotMatch(words(panel()),/정확도/,"직접 지정한 위치에는 정확도가 없다");
  setLocation({lat:36,lng:127,label:"전라남도 순천시 연향동"});
  const tag=()=>nodes(panel()).find(x=>x.props?.className==="here411");
  assert.equal(words(tag()).trim(),"순천시 연향동","시·도를 뺀 이름을 보여 준다");
  globalThis.fetch=async(_,o)=>{sent.push(JSON.parse(o.body));return Response.json({sections:[{title:"기존",ids:["C"]}],plan:null});};
  nodes(tag()).find(x=>x.type==="button").props.onClick();await tick();
  assert.equal(tag(),undefined,"X를 누르면 이름표가 사라진다");
  assert.equal(sent.at(-1).near,undefined);assert.deepEqual(strips(),[["기존",["C"]]]);assert.equal(saved.length,1);
});
test("missing coordinates split requests without skipping other legs; long paths overlap once",async()=>{
  const stops=Array.from({length:16},(_,i)=>place(String(i),35+i*.01));
  stops[2].lat=null;
  assert.deepEqual(batches(stops).map(b=>[b.start,b.points.length]),[[0,2],[3,12],[14,2]]);
  const route=await resolveLegs(stops,"walk",async({points,mode})=>{
    if(points.length>2)throw Error("offline");
    return {mode,legs:[{seconds:601,meters:1500}]};
  });
  assert.ok(route.partial&&route.fallback);
  const times=timeline(stops,{route,mode:"walk",departure:"08:00"});
  assert.equal(times[1].time,"09:11");assert.equal(times[1].estimated,false);
  assert.deepEqual(times.slice(2,4).map(x=>x.travel),[null,null]);
  assert.ok(times[4].estimated&&times[4].travel>0);
  assert.equal(times[15].travel,11);
});
test("every mode estimates immediately and preserves confirmed times",async()=>{
  const points=[place("a",36),place("b",36.01),place("c",36.02)];
  const values=[];
  for(const mode of ["car","walk","publictraffic","bicycle"]){
    const opts={mode,date:"d",records:[{placeId:"c",date:"d",time:"13:00",status:"confirmed"}]};
    const before=timeline(points,opts);
    const route=await resolveLegs(points,mode,async()=>{throw Error("offline");});
    const after=timeline(points,{...opts,route});
    assert.deepEqual(after.map(x=>x.time),before.map(x=>x.time));
    assert.equal(after[2].time,"13:00");
    assert.ok(after.slice(1).every(x=>x.travel>0));
    values.push(after[1].travel);
  }
  assert.equal(new Set(values).size,4);
});
test("planner refreshes after insertion, move, removal, origin, day and coordinate edits",async t=>{
  globalThis.window??={addEventListener(){},removeEventListener(){}};
  globalThis.document??={addEventListener(){},removeEventListener(){}};
  const items=[place("a",36),place("b",36.01),place("c",36.02)];
  const p=mount(new Planner({items,favs:[]}));
  p.state.days=[["a","b"]];p.alive=true;
  const oldFetch=fetch,calls=[];
  t.after(()=>{p.componentWillUnmount();globalThis.fetch=oldFetch;});
  globalThis.fetch=async(_,opts)=>{
    const {points,mode}=JSON.parse(opts.body);calls.push(points.map(x=>x.lat));
    return Response.json({mode,legs:points.slice(1).map((_,i)=>({seconds:60*(i+1),meters:100}))});
  };
  const tick=async()=>{p.componentDidUpdate(p.props,p.state);await new Promise(ok=>setImmediate(ok));};
  await tick();await tick();assert.equal(calls.length,1);
  p.modify(d=>d.push("c"));await tick();
  assert.deepEqual(calls.at(-1),[36,36.01,36.02]);
  assert.deepEqual(nodes(p.render()).filter(x=>x.props.className==="stop45-leg").map(words),["이동시간 · 자동차 · 1분 · 경로 100m","이동시간 · 자동차 · 2분 · 경로 100m"]);
  p.modify(d=>d.reverse());await tick();assert.deepEqual(calls.at(-1),[36.02,36.01,36]);
  p.modify(d=>d.splice(1,1));await tick();assert.deepEqual(calls.at(-1),[36.02,36]);
  p.setState({useOrigin:true,origin:{lat:35,lng:127}});await tick();assert.deepEqual(calls.at(-1),[35,36.02,36]);
  p.setState({days:[["a"],["b","c"]],day:1,useOrigin:false});await tick();assert.deepEqual(calls.at(-1),[36.01,36.02]);
  items[1].lat=36.03;await tick();assert.deepEqual(calls.at(-1),[36.03,36.02]);
  items[1].lat=null;await tick();assert.equal(p.state.route,null);
  assert.match(words(p.render()),/이동시간 · 자동차 · 좌표 미확인/);
});
test("a failed public transport leg does not replace successful legs",async t=>{
  const {directions}=await import("../apps/api/src/modules/location/index.js");
  const key=process.env.ODSAY_KEY;
  t.after(()=>{if(key===undefined)delete process.env.ODSAY_KEY;else process.env.ODSAY_KEY=key;});
  process.env.ODSAY_KEY="fixture";
  let n=0;
  const points=[36,36.01,36.02].map(lat=>({lat,lng:127}));
  const r=await directions({mode:"publictraffic",points},async()=>{
    if(n++)throw Error("offline");
    return Response.json({result:{path:[{info:{totalTime:11,totalDistance:2000}}]}});
  });
  assert.equal(r.legs[0].seconds,660);
  assert.deepEqual(r.legs.map(l=>l.fallback),[false,true]);
});

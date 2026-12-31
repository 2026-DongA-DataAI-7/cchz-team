import test from "node:test";
import assert from "node:assert/strict";
import {addPlace,keepUnknown,SavedPlans,MapExplore,KakaoMap,routeCache,resolveLegs,policy,forgetAccount,nodes,words,place,user,KEY,P,saved,aside,live,items,calls,open,settle,put,storage,names,withLocks,ui,reset} from "./planner-env.js";
test.beforeEach(reset);

test("정책: 추천, 지도, 상태 판단은 따로 정한다",()=>{
  const {canRecommend,canShowOnMap}=policy,hidden=new Set(["h"]);
  const list=[place("ok"),place("h"),place("rest",36,{operation:"휴업"}),place("closed",36,{operation:"폐업"}),place("private",36,{suspended:true}),place("gone",36,{active:false})];
  assert.deepEqual(list.filter(p=>canRecommend(p,hidden)).map(p=>p.id),["ok"]);
  assert.deepEqual(list.filter(canShowOnMap).map(p=>p.id),["ok","h","rest"]);
});

test("일정: 휴업, 폐업, 비공개가 되어도 저장한 장소가 남고 비공개 정보는 다시 보이지 않는다",async()=>{
  put({days:[["a","b","c","x"]]});
  const p=open({items:[place("a"),place("b",36.01,{operation:"휴업"})]});
  ui.closed=[place("c",36.02,{operation:"폐업"})];
  p.change({party:3});await settle();ui.closed=[];
  assert.deepEqual(calls.find(([url])=>url.endsWith("places/closed"))[1],{ids:["c","x"]});
  assert.deepEqual(saved().days,[["a","b","c","x"]]);
  const text=words(p.render());
  assert.match(text,/휴업 중이에요/);assert.match(text,/폐업한 곳이에요/);assert.match(text,/현재 열람할 수 없는 장소/);
  assert.ok(!text.includes("이름x")&&!storage.get(KEY).includes("이름"),"이름을 저장하지 않는다");
  assert.deepEqual(p.routePoints().map(x=>x.lat??null),[36,36.01,36.02,null],"좌표를 모르는 곳만 경로에서 빠진다");
  p.skipRoute("c",true);
  assert.deepEqual(p.routePoints().map(x=>x.lat??null),[36,36.01,null,null],"폐업한 곳은 사용자가 경로에서 뺄 수 있다");
});

test("일정: 추천 코스를 다시 만들어도 볼 수 없는 장소가 제자리에 남는다",()=>{
  const result={days:[["n","a"]],settings:[{}]};
  keepUnknown(result,[[{id:"x",setting:{time:"10:00"}},{id:"a"}]],new Map([["a",1],["n",1]]));
  assert.deepEqual(result,{days:[["x","n","a"]],settings:[{x:{time:"10:00"}}]});
});

test("여러 창: 번호가 없는 옛 일정을 읽고 고치면 번호가 붙는다",async()=>{
  put({});const p=open();
  assert.equal(p.sync.base,"0@");
  p.change({party:5});await settle();
  assert.equal(saved().revision,1);assert.deepEqual(saved().days,[["a"]]);assert.deepEqual(ui.asked,[]);
});

test("여러 창: 고치지 않은 창은 묻지 않고 최신으로 맞추고, 보는 날짜는 그대로다",async()=>{
  put({length:"1박 2일",days:[["a"],[]]});
  const one=open();one.change({party:3});await settle();
  const two=open();two.change({day:1});await settle();
  assert.equal(saved().revision,1,"날짜만 넘긴 것은 수정이 아니다");
  one.modify(d=>d.push("b"));await settle();
  two.sync.changed({key:KEY});
  assert.deepEqual(two.state.days,[["a","b"],[]]);assert.equal(two.state.day,1);
  two.modify(d=>d.push("c"));await settle();
  assert.deepEqual(saved().days,[["a","b"],["c"]]);assert.deepEqual(ui.asked,[]);
});

for(const useMine of [true,false])test("여러 창: 양쪽 모두 고치면 묻고 고르지 않은 쪽을 보관한다 "+useMine,async()=>{
  put({});ui.answer=useMine;
  const one=open(),two=open();
  // 두 번째 창은 알림을 받지 못한 채로 고친다.
  one.modify(d=>d.push("b"));two.modify(d=>d.push("c"));await settle();
  assert.equal(ui.asked.length,1);assert.match(ui.asked[0],/다른 창에서도/);
  assert.deepEqual(saved().days,useMine?[["a","c"]]:[["a","b"]]);
  assert.deepEqual(two.state.days,saved().days);
  assert.deepEqual(aside()[0].days,useMine?[["a","b"]]:[["a","c"]]);
  assert.equal(two.sync.unsaved,null);
  two.change({party:7});await settle();assert.equal(saved().party,7);assert.equal(ui.asked.length,1);
});

test("여러 창: 고르는 동안 또 바뀌면 다시 묻는다",async()=>{
  put({});const one=open(),two=open();
  one.modify(d=>d.push("b"));await settle();
  let n=0;
  ui.answer=form=>{
    if(!n++){storage.set(KEY,JSON.stringify({...saved(),days:[["a","b","z"]],revision:9,updatedAt:"later"}));}
    form.onsubmit({preventDefault(){}});
  };
  two.modify(d=>d.push("c"));await settle();
  assert.equal(n,2);assert.deepEqual(saved().days,[["a","c"]]);assert.deepEqual(aside().map(p=>p.days),[[["a","b","z"]]]);
});

test("여러 창: 20번을 동시에 담아도 하나도 빠지지 않는다",async()=>{
  put({days:[[]]});
  const list=Array.from({length:20},(_,i)=>place("p"+i));
  await Promise.all(list.map(p=>addPlace(p,user)));
  assert.deepEqual(saved().days[0].slice().sort(),list.map(p=>p.id).sort());
  assert.ok(names.every(n=>n.startsWith(P+"journey-")));
});

test("잠금이 없는 브라우저: 바로 저장하고 번호 비교로 충돌을 알아낸다",async()=>{
  withLocks(false);put({});
  const one=open(),two=open();
  one.modify(d=>d.push("b"));assert.deepEqual(saved().days,[["a","b"]]);
  ui.answer=false;two.modify(d=>d.push("c"));await settle();
  assert.equal(ui.asked.length,1);assert.deepEqual(saved().days,[["a","b"]]);assert.deepEqual(aside()[0].days,[["a","c"]]);
});

test("저장 공간이 차면 알리고 고친 내용은 화면에 남는다",async()=>{
  put({});const p=open(),set=localStorage.setItem;
  localStorage.setItem=()=>{throw Error();};
  try{p.modify(d=>d.push("b"));await settle();}finally{localStorage.setItem=set;}
  assert.match(p.state.message,/저장 공간/);assert.deepEqual(p.state.days,[["a","b"]]);assert.deepEqual(saved().days,[["a"]]);
  p.change({party:4});await settle();assert.deepEqual(saved().days,[["a","b"]]);
});

test("불러오기: 담은 장소가 있으면 먼저 묻고, 취소하면 그대로 둔다",async()=>{
  put({});const p=open();
  ui.answer=false;await p.restore({name:"옛",days:[["c"]],region:"전체",length:"반나절"});
  assert.equal(ui.asked.length,1);assert.deepEqual(saved().days,[["a"]]);
  ui.answer=true;await p.restore({name:"옛",days:[["c"]],region:"전체",length:"반나절"});await settle();
  assert.deepEqual(saved().days,[["c"]]);
});

test("저장한 일정: 다른 창이 저장한 목록을 지우지 않는다",async()=>{
  put({});
  const make=()=>live(new SavedPlans({storage:"journey-u",plan:{days:[["a"]],region:"전체"},saved(){},restore(){}}));
  const one=make(),two=make();
  await one.persist(rows=>[{name:"하나",days:[]},...rows]);
  await two.persist(rows=>[{name:"둘",days:[]},...rows]);
  await one.persist(rows=>rows.filter(p=>p.name!=="없음"));
  assert.deepEqual(aside().map(p=>p.name),["둘","하나"]);
});

test("탈퇴하면 일정과 저장한 일정이 브라우저에서 지워진다",async()=>{
  put({});storage.set(KEY+"-saved","[]");storage.set(P+"journey-other","{}");
  await forgetAccount(user);
  assert.ok(!storage.has(KEY)&&!storage.has(KEY+"-saved")&&storage.has(P+"journey-other"));
});

test("추천 코스는 관심 없음을 빼고, 직접 담은 곳은 숨겨도 남는다",async()=>{
  put({length:"당일치기",days:[["a"]]});
  const many=[...items,...["d","e","f"].map((id,i)=>place(id,36.03+i*.01))];
  const p=open({items:many,hidden:["a","b","d"]});
  await p.suggest();await settle();
  const ids=saved().days.flat();
  assert.ok(ids.includes("a")&&!ids.includes("b")&&!ids.includes("d")&&ids.length>1,ids.join());
});

test("지도: 새로 검색하면 영역을 풀고 맞추며, 되살린 화면은 조건을 지킨다",async t=>{
  const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;});
  let sent;globalThis.fetch=async(_,o)=>{sent=JSON.parse(o.body);return Response.json({ids:["b"]});};
  let view;
  const map=live(new MapExplore({items:[...items,place("r",36,{operation:"휴업"}),place("z",36,{operation:"폐업"})],select(){},onView:v=>{view=v;}}));
  map.alive=true;map.setState({bounds:{south:0,north:1,west:0,east:1}});
  assert.equal(map.rows().rows.length,0);
  map.setState({q:"말"});const fit=map.state.fit;assert.ok(map.state.bounds);
  await map.search();
  assert.equal(sent.idsOnly,true);assert.equal(map.state.bounds,null);assert.equal(map.state.fit,fit+1);
  assert.deepEqual(map.rows().rows.map(p=>p.id),["b"]);
  assert.ok(!("origin" in view),"현재 위치는 기록에 남기지 않는다");
  const back=live(new MapExplore({items,select(){},view}));
  back.componentDidMount();await settle();
  assert.equal(back.state.q,"말");assert.deepEqual(back.rows().rows.map(p=>p.id),["b"]);
  map.reset();assert.deepEqual(map.rows().rows.map(p=>p.id),["a","b","c","r"]);
});

test("지도: 내용이 같은 새 배열로는 마커를 다시 만들지 않는다",()=>{
  let drawn=[];
  const update=(prev,next)=>{const m=new KakaoMap(next);m.map={};m.draw=f=>drawn.push(f);m.componentDidUpdate(prev);};
  const points=[place("a"),place("b",37)],copy=points.map(p=>({...p}));
  update({points},{points:copy});assert.deepEqual(drawn,[]);
  update({points},{points:[copy[1],copy[0]]});assert.deepEqual(drawn,[true]);
  const onArea=()=>{};
  update({points,onArea,fit:1},{points:[copy[0]],onArea,fit:1});assert.deepEqual(drawn,[true,false]);
  update({points,onArea,fit:1},{points:[copy[0]],onArea,fit:2});assert.deepEqual(drawn,[true,false,true]);
  update({points},{points:[{...copy[0],lat:35},copy[1]]});assert.equal(drawn.length,4);
});

test("일정: 후보는 60곳씩 보여 주고 조건을 바꾸면 처음부터 보여 준다",()=>{
  put({days:[[]]});
  const p=open({items:Array.from({length:150},(_,i)=>place("p"+i))});
  const list=()=>nodes(p.render()).find(x=>x.props.className==="candidate45-list");
  const count=()=>nodes(list().props.children).filter(x=>x.type?.name==="MiniPlace").length;
  const more=()=>nodes(list().props.children).find(x=>x.type==="button"&&words(x)==="더 보기");
  assert.equal(count(),60);more().props.onClick();assert.equal(count(),120);more().props.onClick();assert.equal(count(),150);assert.ok(!more());
  p.setState({query:"이름"});assert.equal(count(),60);
});

test("경로: 최근 결과를 잠깐 다시 쓰고, 다시 시도는 실패한 구간만 묻는다",async()=>{
  let at=0,sent=[],broken=true;
  const cache=routeCache({ttl:100,now:()=>at});
  const ask=async({points,mode})=>{
    sent.push(points.map(p=>p.lat));
    return {mode,legs:points.slice(1).map((p,i)=>broken&&p.lat===36.02?{fallback:true,seconds:9,meters:9}:{seconds:60,meters:100,lines:[[points[i],p]]})};
  };
  const stops=[...items,place("d",36.03)];
  const first=await cache.load(stops,"car",ask);
  assert.deepEqual(first.legs.map(l=>!!l.fallback),[false,true,false]);
  assert.ok(first.failed&&!first.limited);assert.equal(first.lines.length,2);
  assert.equal(await cache.load(stops,"car",ask),first);assert.equal(sent.length,1);
  broken=false;const second=await cache.load(stops,"car",ask,()=>true,{retry:true});
  assert.deepEqual(sent[1],[36.01,36.02]);assert.ok(!second.failed&&!second.fallback);
  at=101;await cache.load(stops,"car",ask);assert.equal(sent.length,3,"시간이 지나면 다시 묻는다");
});

test("경로: 한도 초과와 조회할 수 없는 이동수단을 구분한다",async()=>{
  const limited=await resolveLegs(items,"car",async()=>{throw Object.assign(Error(),{status:429});});
  assert.ok(limited.failed&&limited.limited&&limited.fallback);
  const none=await resolveLegs(items,"walk",async({points,mode})=>({mode,unavailable:true,legs:points.slice(1).map(()=>({fallback:true,seconds:9,meters:9}))}));
  assert.ok(none.fallback&&!none.failed,"다시 물어도 소용없으면 다시 시도를 권하지 않는다");
});

// 속도 수정 확인: 빠르게 바꾼 계산이 전과 같은 답을 주는지, 같은 목록과 핀을 다시 만들지 않는지 본다.
import {live,place,KakaoMap} from "./planner-env.js";
import test,{mock} from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
const {space,cosine,available}=await import("../apps/web/src/shared/vectors.js");
const {likeness,likenessReady,prepareLikeness}=await import("../apps/web/src/shared/likeness.js");
const {linkedSections}=await import("../apps/web/src/features/booking/recommend.js");
const {Linked}=await import("../apps/web/src/features/booking/linked.js");
const {askSearch}=await import("../apps/web/src/features/search/ask.js");
const {api,versionOf,listVersion}=await import("../apps/web/src/shared/ui.js");
const {handler}=await import("../apps/api/src/server.js");
const {App}=await (async()=>{
  let tree;globalThis.ReactDOM={render:v=>{tree=v;}};
  Object.assign(globalThis,{location:{hash:"",pathname:"/"},innerWidth:1440,scrollY:0,matchMedia:()=>({matches:true})});
  Object.assign(globalThis.document,{getElementById:()=>({}),querySelector:()=>null,documentElement:{}});
  globalThis.history={state:null,replaceState(){},pushState(){}};
  await import("../apps/web/src/app/main.js");
  return {App:tree.type};
})();
const settle=()=>new Promise(ok=>setImmediate(ok));
const server=http.createServer(handler);await new Promise(ok=>server.listen(0,"127.0.0.1",ok));server.unref();
const base=`http://127.0.0.1:${server.address().port}`;
const {request:real}=http;
// planner-env가 fetch를 바꿔 두므로 진짜 서버에는 http로 묻는다.
const ask=(path,body)=>new Promise((ok,no)=>{
  const r=real(base+"/api/"+path,{method:body?"POST":"GET",headers:{"Content-Type":"application/json"}},x=>{let s="";x.on("data",d=>s+=d);
    x.on("end",()=>ok({status:x.statusCode,etag:x.headers.etag,version:x.headers["x-list-version"],body:JSON.parse(s)}));});
  r.on("error",no);r.end(body&&JSON.stringify(body));
});
const text=["돌담 길을 걷는 오래된 고택","강가의 고택과 정원","정원 옆 찻집에서 마시는 차","오래된 사찰의 돌탑","사찰 음식과 차"];
const spots=Array.from({length:60},(_,i)=>place("p"+i,36+i/1000,{description:text[i%5]+" "+text[i%3]+" "+i+"번째",
  tags:[["고택"],["고택","정원"],["차"],["사찰"],[]][i%5],...(i===7?{operation:"휴업"}:{}),...(i===11?{tags:["하나뿐인 태그"]}:{})}));

test("닮은 정도는 장소마다 벡터를 만들어 견준 값과 끝자리까지 같다",()=>{
  const old=space(spots.filter(available)),now=likeness(spots);
  for(const base of [...spots,{id:"없는 곳"}]){
    const like=now.toPlace(base.id);
    // 자기 자신과는 견주지 않는다.
    for(const p of spots)if(p!==base)assert.equal(like(p.id),cosine(old.vectors.get(base.id),old.vectors.get(p.id))||0,base.id+p.id);
  }
  for(const tags of [[],["고택"],["사찰","차","사찰"],["하나뿐인 태그"],["없는 태그","정원"]]){
    const like=now.toTags(tags),taste=old.query(tags);
    for(const p of spots)assert.equal(like(p.id),cosine(taste,old.vectors.get(p.id))||0,tags+p.id);
  }
});
test("목록이나 날짜가 그대로면 다시 계산하지 않고, 바뀌면 새로 계산한다",()=>{
  mock.timers.enable({apis:["Date"],now:Date.parse("2026-12-30T03:00:00Z")});
  try{
    const prefs={enabled:false,tags:[]},first=linkedSections(spots[0],spots,prefs),made=likeness(spots);
    assert.ok(first.length);
    assert.equal(linkedSections(spots[0],spots,prefs),first);assert.equal(likeness(spots),made);
    assert.notEqual(linkedSections(spots[1],spots,prefs),first);
    assert.notEqual(linkedSections(spots[1],spots,{enabled:true,tags:["차"]}),linkedSections(spots[1],spots,prefs));
    assert.notEqual(likeness(spots.slice()),made);
    const today=likeness(spots);mock.timers.setTime(Date.parse("2026-12-30T16:00:00Z"));
    assert.notEqual(likeness(spots),today,"한국 날짜가 바뀌면 끝난 축제를 뺀다");
  }finally{mock.timers.reset();}
});
// 브라우저가 쉴 때 부르는 일을 테스트가 직접 하나씩 부른다.
const idle=async run=>{const had=globalThis.requestIdleCallback,queue=[];globalThis.requestIdleCallback=f=>queue.push(f);
  try{await run(queue);}finally{globalThis.requestIdleCallback=had;}};
test("미리 만들기는 나눠서 하고, 도중에 필요하면 이어서 끝내고, 목록이 바뀌면 그만둔다",()=>idle(async queue=>{
  const list=spots.slice(),ready=prepareLikeness(list);
  assert.equal(queue.length,1,"바로 계산하지 않는다");assert.equal(likenessReady(list),false);
  assert.equal(prepareLikeness(list),ready,"같은 목록을 두 번 만들지 않는다");assert.equal(queue.length,1);
  const now=likeness(list);queue.shift()();await ready;assert.equal(queue.length,0);assert.equal(likeness(list),now);
  const next=spots.slice(),dropped=prepareLikeness(next);likeness(spots);queue.shift()();await dropped;
  assert.equal(queue.length,0,"다른 목록으로 바뀌면 멈춘다");
  const last=spots.slice();prepareLikeness(last);while(queue.length)queue.shift()();
  assert.equal(likeness(last).toPlace("p0")("p5"),now.toPlace("p0")("p5"));
}));
test("함께 볼 곳: 준비되기 전에는 비워 두고, 준비하는 사이 목록이 바뀌면 새 목록으로 보여 준다",()=>idle(async queue=>{
  const old=spots.slice(),fresh=spots.slice(0,40),prefs={enabled:false,tags:[]};
  const c=new Linked({base:spots[0],items:old,prefs,show:x=>x});let drawn=0;
  c.forceUpdate=()=>{drawn++;c.componentDidUpdate();};
  assert.equal(c.render(),null);c.componentDidMount();assert.equal(queue.length,1);
  c.componentDidUpdate();assert.equal(queue.length,1,"다시 그려도 한 번만 준비한다");
  c.props={...c.props,items:fresh};c.render();c.componentDidUpdate();
  while(queue.length){queue.shift()();await settle();}
  assert.ok(drawn>=1);assert.deepEqual(c.render(),linkedSections(spots[0],fresh,prefs));
  assert.ok(c.render().flatMap(x=>x.rows).every(p=>fresh.includes(p)));
  const closed=new Linked({base:spots[0],items:spots.slice(),prefs,show:x=>x});closed.forceUpdate=()=>assert.fail("닫은 화면은 다시 그리지 않는다");
  closed.componentDidMount();closed.componentWillUnmount();while(queue.length){queue.shift()();await settle();}
}));
// 서버가 준 것처럼 번호가 붙은 목록을 받는다.
const numbered=async(rows,number)=>{
  const had=globalThis.fetch;globalThis.fetch=async()=>Response.json(rows,{headers:{"x-list-version":number}});
  try{return await api("catalogue");}finally{globalThis.fetch=had;}
};
const served=async()=>{const r=await ask("catalogue");return {rows:r.body,number:r.version};};
test("짧은 검색 답은 장소 목록과 합치면 전체 답과 같다",async()=>{
  const {rows,number}=await served(),items=await numbered(rows,number),cut=await numbered(rows.slice(1),number),had=globalThis.fetch,sent=[];
  globalThis.fetch=async(url,o)=>{const input=JSON.parse(o.body);sent.push(input);return Response.json((await ask("search",input)).body);};
  try{
    for(const input of [{scope:"travel",ended:true},{q:"경주 한옥"},{q:"경주",category:"숙소"},{manual:true,tags:["도자기"]},{q:"없는말없는말"}]){
      const full=(await ask("search",input)).body,mine=await askSearch(input,()=>items);
      assert.match(sent.at(-1).slim,/^\d+\/\d+$/);
      // 이유 문구는 화면이 쓰지 않아 짧은 답에서 뺀다.
      full.results=full.results.map(({reason,...p})=>p);
      const {slim,...rest}=JSON.parse(JSON.stringify(mine));
      assert.equal(slim,true);assert.deepEqual(rest,full,JSON.stringify(input));
    }
    // 화면의 목록에 없는 곳이 있으면 빠뜨리지 않고 전체 답을 받는다.
    sent.length=0;
    const all=(await ask("search",{})).body,mine=await askSearch({},()=>cut);
    assert.deepEqual(mine,all);assert.deepEqual(sent.map(x=>!!x.slim),[true,false]);
    // 목록이 아직 없으면 두 번 묻지 않는다.
    sent.length=0;assert.deepEqual(await askSearch({},()=>[]),all);assert.deepEqual(sent.map(x=>!!x.slim),[false]);
  }finally{globalThis.fetch=had;}
});
test("화면의 목록이 옛것이면 이름과 가격을 섞지 않고 전체 답을 쓴다",async()=>{
  const {rows,number}=await served(),items=await numbered(rows.map(p=>({...p,name:"옛 이름"})),number),had=globalThis.fetch,{invalidate}=await import("../apps/api/src/modules/tags/index.js");
  let sent=0;globalThis.fetch=async(url,o)=>{sent++;return Response.json((await ask("search",JSON.parse(o.body))).body);};
  try{
    assert.ok((await askSearch({},()=>items)).results.every(p=>p.name==="옛 이름"),"번호가 같으면 가진 목록을 쓴다");
    // 관리자가 장소를 고치면 번호가 바뀐다.
    invalidate();sent=0;
    const r=await askSearch({},()=>items);
    assert.ok(r.results.length&&r.results.every(p=>p.name!=="옛 이름"));assert.equal(sent,1,"한 번만 묻는다");
    assert.equal(r.slim,undefined);
  }finally{globalThis.fetch=had;}
});
test("검색을 기다리는 동안 목록이 바뀌면 옛 답과 새 목록을 섞지 않고 전체 답을 다시 받는다",async()=>{
  const had=globalThis.fetch,list=n=>numbered([place("a",36,{name:"이름"+n,price:n*10})],"1/"+n);
  let items=await list(2);const next=await list(3),sent=[];
  globalThis.fetch=async(url,o)=>{
    const input=JSON.parse(o.body);sent.push(input.slim);
    if(!input.slim)return Response.json({results:next});
    items=next;return Response.json({slim:true,results:[{id:"a",price:20}]});
  };
  try{
    const [p]=(await askSearch({},()=>items)).results;
    assert.deepEqual([p.name,p.price],["이름3",30]);assert.deepEqual(sent,["1/2",undefined]);
  }finally{globalThis.fetch=had;}
});
test("목록이 상태보다 먼저 만들어졌어도 목록의 번호로 묻고, 5초 확인에서 목록을 다시 읽는다",async()=>{
  const had=globalThis.fetch,setHad=globalThis.setInterval,{watchCatalogue}=await import("../apps/web/src/app/catalogueWatch.js");
  // 목록은 고치기 전(2번), 상태는 고친 뒤(3번)에 만들어졌다.
  let catalogue=2;const sent=[],ticks={},registry={revision:1,contentVersion:3,tags:[]};
  const row=n=>place("a",36,{name:"이름"+n,price:n*10});
  globalThis.fetch=async(url,o)=>{
    if(url.endsWith("catalogue"))return Response.json([row(catalogue)],{headers:{etag:"W/"+catalogue,"x-list-version":"1/"+catalogue}});
    if(url.endsWith("status"))return Response.json({tagRegistry:registry});
    if(url.endsWith("tags"))return Response.json(registry);
    if(url.endsWith("search")){
      const {slim}=JSON.parse(o.body);sent.push(slim);
      return Response.json({conditions:{tags:[],region:"전체",category:"전체",visit:"전체"},...(slim==="1/3"?{slim:true,results:[{id:"a",price:30}]}:{results:[row(3)]})});
    }
    return Response.json({});
  };
  try{
    const app=live(new App({}));app.state={...app.state,items:[],page:"explore",step:null};
    await app.refreshTags();assert.equal(app.state.items[0].name,"이름2");
    await app.run(false,{q:"가"});
    assert.equal(sent.at(-1),"1/2");let [p]=app.state.results.results;assert.deepEqual([p.name,p.price],["이름3",30]);
    // 상태의 번호는 이미 최신이라 전에는 목록이 옛것으로 남았다.
    globalThis.setInterval=(fn,ms)=>{ticks[ms]=fn;return 0;};watchCatalogue(app);globalThis.setInterval=setHad;globalThis.document.hidden=false;
    catalogue=3;await ticks[5000]();await settle();await settle();
    assert.equal(app.state.items[0].name,"이름3");
    // 1분마다 목록을 읽을 때도 보던 결과의 이름과 가격을 함께 바꾼다. 검색이 붙인 값은 남기고, 없어진 가격은 지운다.
    app.state.results={results:[{id:"a",name:"이름3",price:30,matchPercent:80}]};app.state.meta.mode="mysql";app.state.busy=false;
    catalogue=5;await ticks[60000]();[p]=app.state.results.results;assert.deepEqual([p.name,p.price,p.matchPercent],["이름5",50,80]);
    // 맞춰진 뒤에는 다시 읽지 않는다.
    catalogue=3;await app.refreshTags();
    const kept=app.state.items;catalogue=4;await ticks[5000]();assert.equal(app.state.items,kept);
  }finally{globalThis.fetch=had;globalThis.setInterval=setHad;}
});
test("내용이 그대로인 목록에 새 번호가 오면 같은 목록에 새 번호를 붙인다",async()=>{
  const had=globalThis.fetch;let number="1/1";
  globalThis.fetch=async()=>Response.json([{id:"a"}],{headers:{etag:"W/same","x-list-version":number}});
  try{
    const first=await api("catalogue");assert.equal(listVersion(first),"1/1");
    number="1/2";assert.equal(await api("catalogue"),first);assert.equal(listVersion(first),"1/2","옛 번호로 남으면 5초마다 다시 읽는다");
  }finally{globalThis.fetch=had;}
});
test("서버: 장소를 고친 뒤에는 옛 번호에 짧은 답을 주지 않고, 그대로인 목록에도 새 번호를 보낸다",async()=>{
  const {invalidate}=await import("../apps/api/src/modules/tags/index.js"),before=await served();
  invalidate();const after=await served();
  assert.notEqual(after.number,before.number);
  assert.equal((await ask("search",{q:"경주",slim:before.number})).body.slim,undefined);
  assert.equal((await ask("search",{q:"경주",slim:after.number})).body.slim,true);
  // 내용이 그대로여서 304로 답해도 새 번호를 알려 준다.
  const etag=(await ask("catalogue")).etag;
  const r=await new Promise((ok,no)=>{const q=real(base+"/api/catalogue",{headers:{"If-None-Match":etag}},x=>{x.resume();ok(x);});q.on("error",no);q.end();});
  assert.equal(r.statusCode,304);assert.equal(r.headers["x-list-version"],after.number);
});
test("예약 단가와 빈 시간은 화면의 옛 값이 아니라 서버의 답을 쓴다",async()=>{
  const had=globalThis.fetch,old=place("a",36,{price:1000,nextSlot:{date:"2026-12-30"}});
  const items=[old];let row={id:"a"};globalThis.fetch=async()=>Response.json({slim:true,results:[row]});
  try{
    let [p]=(await askSearch({},()=>items)).results;
    assert.equal(p.name,old.name);assert.equal(p.price,undefined);assert.equal(p.nextSlot,undefined);
    row={id:"a",price:2000};[p]=(await askSearch({},()=>items)).results;assert.equal(p.price,2000);
  }finally{globalThis.fetch=had;}
});
test("장소 목록은 바뀌었을 때만 새로 만든다",async()=>{
  const had=globalThis.fetch;let tag='W/"1"',status=200;
  globalThis.fetch=async()=>Response.json(status===200?[{id:"a"}]:{error:"x"},{status,headers:tag?{etag:tag}:{}});
  try{
    const first=await api("catalogue");
    assert.equal(await api("catalogue"),first);assert.equal(versionOf(first),tag);
    mock.timers.enable({apis:["Date"],now:Date.now()+86400000});
    try{const tomorrow=await api("catalogue");assert.notEqual(tomorrow,first,"날짜가 바뀌면 새로 만든다");assert.equal(await api("catalogue"),tomorrow);}finally{mock.timers.reset();}
    status=503;await assert.rejects(api("catalogue"));status=200;
    tag='W/"2"';const next=await api("catalogue");assert.notEqual(next,first);assert.equal(versionOf(next),tag);
    tag=null;const bare=await api("catalogue");assert.notEqual(await api("catalogue"),bare,"표시가 없으면 늘 새 목록으로 본다");
  }finally{globalThis.fetch=had;}
});
test("먼저 부탁한 목록과 검색이 늦게 와도 새 답이 남는다",async()=>{
  const had=globalThis.fetch,wait=[];globalThis.fetch=url=>new Promise(ok=>wait.push({url,ok}));
  const list=(tag,id)=>Response.json([{id}],{headers:{etag:tag}});
  try{
    const first=api("catalogue"),second=api("catalogue");
    wait[1].ok(list("v2","new"));assert.equal((await second)[0].id,"new");
    wait[0].ok(list("v1","old"));assert.equal((await first)[0].id,"old");
    const third=api("catalogue");wait[2].ok(list("v2","new"));assert.equal((await third)[0].id,"new","늦게 온 옛 목록을 새 목록으로 내주지 않는다");
    wait.length=0;
    const app=live(new App({}));app.state={...app.state,items:[place("a"),place("b")],page:"explore"};
    const one=app.run(false,{q:"하나"}),two=app.run(false,{q:"둘"});
    const answer=id=>Response.json({slim:true,conditions:{tags:[],region:"전체",category:"전체",visit:"전체"},results:[{id}]});
    wait[1].ok(answer("b"));await two;wait[0].ok(answer("a"));await one;
    assert.deepEqual(app.state.results.results.map(p=>p.name),["이름b"]);
  }finally{globalThis.fetch=had;}
});
test("지도: 보는 곳만 바뀌면 핀을 다시 만들지 않고, 장소가 바뀌면 다시 만든다",()=>{
  const made=[],moves=[];
  const m={LatLng:function(lat,lng){Object.assign(this,{lat,lng});},LatLngBounds:function(){this.extend=()=>{};},Marker:function(){made.push(this);this.setMap=()=>{};},
    CustomOverlay:function(){this.setMap=()=>{};},event:{addListener(){},removeListener(){}}};
  const points=[place("a",36),place("b",36.1)],k=new KakaoMap({points,onArea(){}});
  Object.assign(k,{alive:true,m,map:{setBounds:()=>moves.push("전체"),setCenter:c=>moves.push(c.lat),setLevel(){}}});
  const go=next=>{const prev=k.props;k.props={...prev,...next};k.componentDidUpdate(prev);};
  k.draw(true);assert.equal(made.length,2);
  go({focus:points[0],center:points[0]});assert.deepEqual(moves,["전체",36]);
  go({focus:null,center:null,fit:1});assert.deepEqual(moves,["전체",36,"전체"]);
  assert.equal(made.length,2,"핀은 그대로다");
  go({points:points.map(p=>({...p}))});assert.equal(made.length,2);
  go({points:points.slice(1),fit:2});assert.equal(made.length,3);assert.deepEqual(moves.slice(3),[36.1]);
});

// 발견 화면의 음식 추천 줄과 점수가 같은 곳의 순서.
import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
const {snapshot}=await import("../apps/api/src/infrastructure/snapshot.js");
const {feed}=await import("../apps/api/src/modules/recommend/feed.js");
const {catalogue}=await import("../apps/api/src/modules/content/index.js");
const base=(await catalogue()).find(p=>p.group==="음식"),raw=snapshot().items;
const spot=(id,lat,more={})=>({...raw.find(x=>x.id===base.id),id,name:id,description:"",tags:["한식"],cover:"/assets/"+id+".jpg",lat,lng:127,...more});
// 이름순으로 앞선 곳일수록 멀리 둔다.
const added=[...Array.from({length:20},(_,i)=>spot("가"+String(i).padStart(2,"0"),37.9-i*.05)),spot("하늘식당",35.01),spot("본 곳",35)];
// 사진 없는 문화 장소와 사진 있는 음식점만 있는 지역.
const here={region:"대구",address:"대구광역시 중구",regionKeys:["대구"]},culture=raw.find(x=>x.group==="액티비티"||x.category==="공방");
added.push(spot("대구 식당",34.88,here),{...culture,...here,id:"빈 공방",name:"빈 공방",cover:"",gallery:[],photos:[],image:"",products:[]});
// 위치로 거르는 시험에 쓰는 문화 장소. 멀리 있는 곳이 취향에는 더 맞는다.
const town={region:"춘천",address:"강원 춘천시",regionKeys:["춘천"]};
for(const [id,lat,tags] of [["앞 공방",38.5,["나전칠기"]],["옆 공방",38.52,["도자기"]],["먼 공방",38.9,["도자기"]]])
  added.push({...culture,...town,id,name:id,description:"",products:[],tags,cover:"/assets/"+id+".jpg",lat,lng:127});
raw.push(...added);test.after(()=>raw.splice(-added.length));
const all=new Map((await catalogue()).map(p=>[p.id,p]));
const shown=f=>f.sections.flatMap(s=>s.ids).map(id=>all.get(id));
const FOOD=["취향에 맞는 음식점","둘러볼 만한 음식점"];
test("음식점은 맨 아래 한 줄에만 나온다",async()=>{
  assert.ok(added.every(p=>all.has(p.id)),"시험 장소가 목록에 있다");
  for(const input of [{},{tags:["한옥"]},{recent:["본 곳"]},{tags:["한식"]}]){
    const f=await feed(input),last=f.sections.at(-1),at=JSON.stringify(input);
    assert.ok(FOOD.includes(last.title),at);assert.ok(f.sections.length>1,at+" 음식점만 남지 않는다");
    assert.ok(last.ids.every(id=>all.get(id).group==="음식"),at);
    assert.ok(shown({sections:f.sections.slice(0,-1)}).every(p=>p.group!=="음식"),at);
  }
  assert.equal((await feed({})).sections.at(-1).title,"둘러볼 만한 음식점");
  const f=await feed({recent:["본 곳"]});assert.equal(f.sections.at(-1).title,"취향에 맞는 음식점");
  assert.ok(!f.sections.at(-1).ids.includes("본 곳"),"이미 본 곳은 뺀다");
  assert.deepEqual((await feed({region:"없는 지역"})).sections,[]);
});
test("점수가 같으면 이름순이 아니라 본 곳에 가까운 곳이 먼저다",async()=>{
  const f=await feed({recent:["본 곳"]}),ids=f.analysis.map(x=>x.id).filter(id=>added.some(p=>p.id===id));
  assert.ok(ids.indexOf("하늘식당")<ids.indexOf("가00"),ids.join());
  const far=ids.filter(id=>id.startsWith("가"));assert.notDeepEqual(far,far.slice().sort());
});
test("같은 날에는 순서가 같고 날이 바뀌면 달라진다",async t=>{
  const order=async()=>(await feed({tags:["한식"]})).analysis.map(x=>x.id).join();
  t.mock.timers.enable({apis:["Date"],now:Date.parse("2030-01-02T00:00Z")});const a=await order();
  t.mock.timers.setTime(Date.parse("2030-01-02T14:00Z"));assert.equal(await order(),a);
  t.mock.timers.setTime(Date.parse("2030-01-02T15:00Z"));assert.notEqual(await order(),a,"한국 날짜로 바뀐다");
});
test("보던 추천은 뒤로 와도 그대로이고, 발견을 다시 누르면 본 것을 반영한다",async t=>{
  const store=new Map(),tab=new Map(),box=m=>({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),get length(){return m.size;},key:i=>[...m.keys()][i]});
  const saved=["React","window","localStorage","sessionStorage","fetch"].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]);
  t.after(()=>{for(const [k,d] of saved)d?Object.defineProperty(globalThis,k,d):delete globalThis[k];});
  const put=(k,value)=>Object.defineProperty(globalThis,k,{value,configurable:true,writable:true});
  put("React",{Component:class{constructor(p){this.props=p;}},createElement:(type,props,...children)=>({type,props,children})});
  put("window",{dispatchEvent(){}});put("localStorage",box(store));put("sessionStorage",box(tab));
  let n=0;put("fetch",async()=>{n++;return {ok:true,status:200,json:async()=>({sections:[{title:"s"+n,ids:["a"]}],plan:null})};});
  const {Feed,renewFeed}=await import("../apps/web/src/features/feed.js");
  const base={items:[],recent:[],favs:[],hidden:[],prefs:{enabled:true,tags:[]},region:"전체",category:"전체",visit:"전체",detail:null};
  const open=async patch=>{const f=new Feed({s:{...base,...patch}});f.setState=(v,cb)=>{f.state={...f.state,...v};cb?.();};await f.load();return f;};
  renewFeed();await open({});assert.equal(n,1);
  const back=await open({recent:["a"],favs:["b"],hidden:["c"]});assert.equal(n,1);assert.equal(back.state.sections[0].title,"s1");
  renewFeed();back.props={s:{...back.props.s}};back.componentDidUpdate({s:back.props.s});await new Promise(ok=>setTimeout(ok,5));
  assert.equal(n,2);assert.equal(back.state.sections[0].title,"s2");
  await open({recent:["a"],prefs:{enabled:true,tags:["한지"]}});assert.equal(n,3,"취향 설정은 바로 반영한다");
  const main=(await import("node:fs")).readFileSync("apps/web/src/app/main.js","utf8");
  assert.match(main,/if \(push && p === "taste"\) renewFeed\(\)/);
});
test("추천을 받지 못하면 한 번만 묻고, 조건을 바꾸거나 다시 시도할 때 새로 받는다",async t=>{
  const box=m=>({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),get length(){return m.size;},key:i=>[...m.keys()][i]});
  const saved=["React","window","localStorage","sessionStorage","fetch"].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]);
  t.after(()=>{for(const [k,d] of saved)d?Object.defineProperty(globalThis,k,d):delete globalThis[k];});
  const put=(k,value)=>Object.defineProperty(globalThis,k,{value,configurable:true,writable:true});
  put("React",{Component:class{constructor(p){this.props=p;}},createElement:(type,props,...children)=>({type,props,children})});
  put("window",{dispatchEvent(){}});put("localStorage",box(new Map()));put("sessionStorage",box(new Map()));
  let n=0,ok=false;put("fetch",async()=>{n++;return ok?Response.json({sections:[{title:"새 추천",ids:["a"]}],plan:null}):Response.json({error:"x"},{status:503});});
  const {Feed,renewFeed}=await import("../apps/web/src/features/feed.js");
  const s={items:[],recent:[],favs:[],hidden:[],prefs:{enabled:false,tags:[]},region:"전체",category:"전체",visit:"전체",detail:null};
  const f=new Feed({s});
  // 실제 화면처럼 상태가 바뀌면 componentDidUpdate까지 부른다.
  f.setState=(v,cb)=>{if(n>9)return;f.state={...f.state,...v};f.componentDidUpdate(f.props);cb?.();};
  const wait=()=>new Promise(r=>setTimeout(r,20)),change=async patch=>{const old=f.props;f.props={s:{...old.s,...patch}};f.componentDidUpdate(old);await wait();};
  renewFeed();await f.load();await wait();assert.equal(n,1);assert.ok(f.state.error);
  await change({region:"경주"});assert.equal(n,2);
  ok=true;await f.load(true);await wait();assert.equal(n,3);assert.equal(f.state.error,"");
  ok=false;renewFeed();await change({hidden:["a"]});assert.equal(n,4,"다시 누른 발견이 실패해도 한 번이다");
  assert.equal(f.state.sections[0].title,"새 추천","보던 추천은 남는다");
  ok=true;await change({hidden:["b"]});assert.equal(n,5,"다음 변경에서 새로 받는다");
});
test("사진 있는 음식점 때문에 사진 없는 문화 장소가 빠지지 않는다",async()=>{
  const ids=(await feed({region:"대구"})).sections.map(x=>x.ids);
  assert.deepEqual(ids,[["빈 공방"],["대구 식당"]]);
});
test("위치를 켜면 반경 안에서만 고르고 추천 줄의 이름은 그대로다",async()=>{
  const near={lat:38.5,lng:127,km:10},of=async input=>(await feed({near,...input})).sections;
  const taste=await of({tags:["도자기"]});
  assert.equal(taste[0].title,"회원님을 위한 추천");assert.deepEqual(taste[0].ids,["옆 공방"]);
  const plain=await of({enabled:false});
  assert.deepEqual(plain,[{title:"지금 둘러볼 곳",ids:["앞 공방","옆 공방"]}],"취향이 없으면 가까운 곳이 먼저다");
  const none=await of({tags:["한식"]});assert.equal(none[0].title,"지금 둘러볼 곳","맞는 곳이 없어도 둘러볼 곳은 보여 준다");
  assert.ok((await of({near:{...near,km:50},tags:["도자기"]})).flatMap(x=>x.ids).includes("먼 공방"));
  assert.deepEqual(await of({near:{lat:10,lng:10,km:50},tags:["도자기"]}),[]);
});
test("도우미에게 가까운 곳을 물으면 취향보다 거리가 먼저다",async()=>{
  const {answer}=await import("../apps/api/src/modules/assistant/index.js");
  const ask=async q=>{const out=[];await answer(q,new AbortController().signal,x=>out.push(x),"ko",
    {nearby:{origin:{lat:38.5,lng:127},km:10},personal:{enabled:true,tags:["도자기"]}});return out.find(x=>x.type==="resources").items.map(x=>x.id);};
  assert.deepEqual(await ask("내 주변 추천해 줘"),["앞 공방","옆 공방"]);
});

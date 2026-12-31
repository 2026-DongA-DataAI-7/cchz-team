import test from "node:test";
import assert from "node:assert/strict";
import {addPlace,routeCache,forgetAccount,nodes,words,place,user,KEY,P,saved,aside,items,calls,open,settle,put,storage,ui,reset,live,withLocks,SavedPlans} from "./planner-env.js";
import {course} from "../apps/web/src/features/course.js";
import {replacePlan,updateSaved,planKey} from "../apps/web/src/shared/planStore.js";
test.beforeEach(reset);
const start="2030-01-07";
const quiet=work=>Promise.resolve().then(work).catch(e=>e);
// 잠금 하나를 잡고 있다가 원할 때 놓는다.
const hold=()=>{let release;navigator.locks.request(P+planKey(user),()=>new Promise(ok=>{release=ok;}));return ()=>release();};

for(const locks of [true,false])test("탈퇴: 어느 저장 경로로도 일정과 저장한 일정이 다시 생기지 않는다 잠금 "+locks,async()=>{
  withLocks(locks);put({});
  const old=open();
  await forgetAccount(user);
  old.modify(d=>d.push("b"));
  await quiet(()=>replacePlan(planKey(user),()=>({days:[["x"]]})));
  await quiet(()=>updateSaved(planKey(user),()=>[{name:"y",days:[["y"]]}]));
  await quiet(()=>addPlace(items[2],user));
  await settle();
  assert.ok(!storage.has(KEY)&&!storage.has(KEY+"-saved"));
  assert.match(old.state.message,/탈퇴/);
  await addPlace(items[0],null);
  assert.ok(storage.has(P+"journey-guest"),"비회원 일정은 그대로 쓸 수 있다");
});

test("탈퇴: 먼저 잠금을 기다리던 저장도 삭제 뒤에 되살리지 못한다",async()=>{
  put({});const release=hold(),p=open();await settle();
  p.modify(d=>d.push("b"));const gone=forgetAccount(user);
  p.modify(d=>d.push("c"));
  await settle();release();await gone;await settle();
  assert.ok(!storage.has(KEY)&&!storage.has(KEY+"-saved"));
});

test("탈퇴: 충돌을 고르는 동안 탈퇴하면 어느 쪽도 저장하지 않는다",async()=>{
  put({});const one=open(),two=open();
  one.modify(d=>d.push("b"));await settle();
  ui.answer=async form=>{await forgetAccount(user);form.onsubmit({preventDefault(){}});};
  two.modify(d=>d.push("c"));await settle();
  assert.ok(!storage.has(KEY)&&!storage.has(KEY+"-saved"));
});

for(const useMine of [true,false])test("충돌: 고른 뒤 잠금을 기다리는 동안 더 고친 내용을 잃지 않는다 "+useMine,async()=>{
  put({});const one=open(),two=open();
  one.modify(d=>d.push("b"));await settle();
  let release;
  ui.answer=(form,box)=>{release=hold();useMine?form.onsubmit({preventDefault(){}}):box.oncancel({preventDefault(){}});};
  two.modify(d=>d.push("c"));await settle();
  two.modify(d=>d.push("late"));
  release();await settle();
  const mine=[["a","c","late"]],theirs=[["a","b"]];
  assert.deepEqual(saved().days,useMine?mine:theirs);
  assert.deepEqual(two.state.days,saved().days,"화면과 저장한 내용이 같다");
  assert.deepEqual(aside().map(p=>p.days),[useMine?theirs:mine]);
  assert.equal(two.sync.unsaved,null);assert.equal(ui.asked.length,1);
});

test("충돌: 고른 결과가 돌아오기 직전에 고친 내용도 이어서 저장한다",async()=>{
  put({});const one=open(),two=open();
  one.modify(d=>d.push("b"));await settle();
  // 잠금은 바로 넘어가고 결과만 늦게 돌아오는 브라우저를 흉내 낸다.
  let queue=Promise.resolve(),first=true;
  navigator.locks={request:(_,work)=>{
    const run=queue.then(work);queue=run.catch(()=>{});
    return run.then(async v=>{if(v?.ok&&first&&ui.asked.length){first=false;two.modify(d=>d.push("late"));await settle();}return v;});
  }};
  two.modify(d=>d.push("c"));await settle();await settle();await settle();
  assert.deepEqual(saved().days,[["a","c","late"]]);assert.equal(two.sync.unsaved,null);
});

test("충돌: 저장 공간이 차면 되풀이하지 않고 수정한 내용을 남긴다",async()=>{
  put({});const one=open(),two=open(),set=localStorage.setItem;let writes=0;
  one.modify(d=>d.push("b"));await settle();
  ui.answer=form=>{localStorage.setItem=()=>{writes++;throw Error();};form.onsubmit({preventDefault(){}});};
  try{two.modify(d=>d.push("c"));await settle();}finally{localStorage.setItem=set;}
  assert.ok(writes>0&&writes<4,"쓰기 "+writes);assert.match(two.state.message,/저장 공간/);
  assert.deepEqual(saved().days,[["a","b"]]);assert.deepEqual(two.state.days,[["a","c"]]);
  ui.answer=true;two.change({party:4});await settle();
  assert.deepEqual(saved().days,[["a","c"]]);assert.deepEqual(aside()[0].days,[["a","b"]]);
});

const booking={status:"confirmed",placeId:"a",date:"2030-01-08",time:"11:00",quantity:2,id:"r"};
test("추천 코스: 다른 날에 예약한 곳이라도 직접 담은 날에서 빼지 않는다",()=>{
  const inn=place("h",36.005,{group:"숙소",category:"숙소"});
  const r=course({items:[...items,inn],days:2,start,records:[booking],keep:[[{id:"a"},{id:"b",setting:{minutes:30}}],[]]});
  assert.ok(r.days[0].includes("a")&&r.days[1].includes("a"),JSON.stringify(r.days));
  assert.ok(r.days.every(d=>new Set(d).size===d.length),"하루에 같은 곳이 두 번 나오지 않는다");
  assert.equal(r.settings[0].b.minutes,30);assert.ok(!r.settings[0].a.auto);
  const same=course({items,days:2,start,records:[booking],keep:[[],[{id:"a"}]]});
  assert.equal(same.days.flat().filter(id=>id==="a").length,1,"같은 날이면 하나로 합친다");
});

test("일정: 다른 날에 예약한 곳은 안내만 한다",async()=>{
  put({length:"1박 2일",days:[["a"],["a"]],start});
  const p=open();p.setState({records:[booking]});
  assert.match(words(p.render()),/다른 날에 예약한 곳이에요/);
  p.change({day:1});assert.doesNotMatch(words(p.render()),/다른 날에 예약한 곳이에요/);
});

test("일정: 폐업한 곳이 비공개로 바뀌면 이름을 더 보여 주지 않는다",async()=>{
  put({days:[["a","x"]]});ui.closed=[place("x",36.02,{operation:"폐업"})];
  const p=open(),asks=()=>calls.filter(([u])=>u.endsWith("places/closed")).length;
  p.change({party:3});await p.loadClosed();await settle();
  assert.match(words(p.render()),/이름x/);const n=asks();
  await p.loadClosed();assert.equal(asks(),n,"바뀐 것이 없으면 다시 묻지 않는다");
  ui.closed=[];const prev=p.props;p.props={...p.props,items:items.slice()};
  p.componentDidUpdate(prev,p.state);await settle();
  assert.equal(asks(),n+1);assert.doesNotMatch(words(p.render()),/이름x/);
});

test("일정: 다시 확인하지 못하면 옛 상세 정보를 보여 주지 않는다",async t=>{
  put({days:[["a","x"]]});ui.closed=[place("x",36.02,{operation:"폐업"})];
  const p=open();await p.loadClosed();await settle();assert.match(words(p.render()),/이름x/);
  const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;});
  globalThis.fetch=async()=>{throw Error("offline");};
  const prev=p.props;p.props={...p.props,items:items.slice()};p.componentDidUpdate(prev,p.state);await settle();
  assert.doesNotMatch(words(p.render()),/이름x/);
});

const answerRoute=async({points,mode})=>({mode,legs:points.slice(1).map(()=>({seconds:60,meters:100,lines:[]}))});
test("경로: 지운 뒤에 도착한 응답은 캐시에 남지 않는다",async()=>{
  const cache=routeCache();let release;const gate=new Promise(ok=>{release=ok;});
  const wait=cache.load(items,"car",async b=>{await gate;return answerRoute(b);});
  cache.clear();release();await wait;
  assert.equal(cache.get(items,"car"),null);
  await cache.load(items,"car",answerRoute);assert.ok(cache.get(items,"car"),"그 뒤의 조회는 남는다");
});

test("경로: 5분이 지난 뒤의 다시 시도도 실패한 구간만 묻는다",async t=>{
  put({days:[["a","b","c","d"]]});
  const many=[...items,place("d",36.03)],now=Date.now,old=globalThis.fetch;let bad=true,sent=[];
  t.after(()=>{Date.now=now;globalThis.fetch=old;});
  globalThis.fetch=async(url,o)=>{
    if(!url.endsWith("location/route"))return old(url,o);
    const {points,mode}=JSON.parse(o.body);sent.push(points.map(x=>x.lat));
    return Response.json({mode,legs:points.slice(1).map(x=>bad&&x.lat===36.02?{fallback:true,seconds:9,meters:9}:{seconds:60,meters:100})});
  };
  const p=open({items:many});p.syncRoute();await settle();
  assert.ok(p.state.route.failed);
  bad=false;Date.now=()=>now()+6*60000;sent=[];
  nodes(p.render()).find(x=>x.type==="button"&&words(x)==="다시 시도").props.onClick();await settle();
  assert.deepEqual(sent,[[36.01,36.02]]);assert.ok(!p.state.route.failed);
});

for(const [name,change] of [["관심 없음",{hidden:["c"]}],["동의 철회",{prefs:{enabled:false,tags:["한옥"]}}]])
test("추천 코스: 계산하는 동안 바뀐 조건을 지킨다 "+name,async t=>{
  put({length:"당일치기",days:[["a"]]});
  const p=open({prefs:{enabled:true,tags:["한옥"]},hidden:[]}),old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old;});
  globalThis.fetch=async(...a)=>{if(a[0].endsWith("location/route"))p.props={...p.props,...change};return old(...a);};
  await p.suggest();await settle();
  assert.deepEqual(saved().days,[["a"]]);assert.match(p.state.message,/조건이 바뀌었어요/);
});

test("저장한 일정: 다른 창에서 바뀌면 열린 목록도 바뀐다",async()=>{
  const listeners={},was=window.addEventListener;window.addEventListener=(k,f)=>{listeners[k]=f;};
  const list=live(new SavedPlans({storage:"journey-u",plan:{days:[[]]},saved(){},restore(){}}));
  list.componentDidMount();window.addEventListener=was;
  await updateSaved("journey-u",()=>[{name:"새",days:[]}]);
  listeners.storage?.({key:KEY+"-saved"});
  assert.deepEqual(list.state.plans.map(p=>p.name),["새"]);
});

test("경로: 함께 조회한 묶음에 길이 없으면 다시 시도할 때 구간별로 묻는다",async()=>{
  const cache=routeCache(),sent=[];
  const ask=async({points,mode,split})=>{
    sent.push([points.length,!!split]);
    return {mode,legs:points.slice(1).map(p=>!split||p.lat===36.02?{fallback:true,noRoute:true,seconds:9,meters:9}:{seconds:60,meters:100})};
  };
  const first=await cache.load(items,"car",ask);
  assert.ok(first.failed&&first.together);
  const again=await cache.load(items,"car",ask,()=>true,{retry:true});
  assert.deepEqual(sent,[[3,false],[3,true]]);assert.deepEqual(again.legs.map(l=>!!l.fallback),[false,true]);
  assert.ok(again.failed&&!again.together);
});

test("탈퇴: 같은 회원 번호로 다시 로그인하면 일정을 쓸 수 있다",async()=>{
  const {allowPlans}=await import("../apps/web/src/shared/planStore.js");
  await forgetAccount(user);allowPlans({id:"other"});
  assert.ok(await addPlace(items[0],user).catch(()=>null)===null);
  allowPlans(user);assert.ok(await addPlace(items[0],user));assert.deepEqual(saved().days,[["a"]]);
});

// v5.0.0 일정을 서버와 맞추기: 합치는 규칙, 다른 기기의 수정, 저장 실패, 이름 충돌.
import test from "node:test";
import assert from "node:assert/strict";
const box=new Map(),{EventTarget}=globalThis,target=new EventTarget();
globalThis.localStorage={getItem:k=>box.get(k)??null,setItem:(k,v)=>box.set(k,String(v)),removeItem:k=>box.delete(k)};
globalThis.sessionStorage=globalThis.localStorage;
globalThis.window=target;
globalThis.React={Component:class{},createElement(){}};
globalThis.document=Object.assign(new EventTarget(),{visibilityState:"visible"});
target.StorageEvent=class extends Event{constructor(type,o){super(type);this.key=o.key;}};
const {marksOf,mergePlans,sameMarks,ordered}=await import("../apps/web/src/shared/planMerge.js");
const {startPlanCloud}=await import("../apps/web/src/shared/planCloud.js");
const S=await import("../apps/web/src/shared/planStore.js");
const {local,store}=await import("../apps/web/src/shared/ui.js");
const plan=(id,more={})=>({length:"당일치기",days:[[id]],stopSettings:[{}],...more});
const saved=(name,id,at="2026-12-01")=>({...plan(id),name,savedAt:at});
const names=x=>x.saved.map(p=>p.name+":"+p.days[0][0]).sort();
const wait=ms=>new Promise(r=>setTimeout(r,ms));
test("순서만 다른 일정은 같은 일정이다",()=>{
  assert.equal(ordered({b:1,a:{d:2,c:[{y:1,x:2}]}}),ordered({a:{c:[{x:2,y:1}],d:2},b:1}));
  assert.ok(sameMarks(marksOf({current:{...plan("a"),day:0,revision:3},saved:[]}),marksOf({current:{day:1,revision:9,...plan("a")},saved:[]})));
  assert.ok(!sameMarks(marksOf({current:plan("a"),saved:[]}),marksOf({current:plan("b"),saved:[]})));
});
test("한쪽만 고치거나 지운 것은 그쪽을 따르고, 양쪽에서 고친 것은 둘 다 남긴다",()=>{
  const was={current:plan("a"),saved:[saved("그대로","1"),saved("내가 지움","2"),saved("저쪽이 지움","3"),saved("둘 다 고침","4"),saved("나만 고침","5")]},base=marksOf(was);
  const mine={current:plan("a"),saved:[saved("그대로","1"),saved("저쪽이 지움","3"),saved("둘 다 고침","4m","2026-12-03"),saved("나만 고침","5m"),saved("내가 새로","6")]};
  const theirs={current:plan("t"),saved:[saved("그대로","1"),saved("내가 지움","2"),saved("둘 다 고침","4t","2026-12-02"),saved("나만 고침","5"),saved("저쪽이 새로","7")]};
  const out=mergePlans(mine,theirs,base,"보관한 일정");
  assert.deepEqual(names(out),["그대로:1","나만 고침:5m","내가 새로:6","둘 다 고침 (2):4t","둘 다 고침:4m","저쪽이 새로:7"]);
  assert.equal(out.current.days[0][0],"t");
  const both=mergePlans({current:plan("m",{updatedAt:"2"}),saved:[]},{current:plan("t",{updatedAt:"1"}),saved:[]},marksOf({current:plan("a"),saved:[]}),"보관한 일정");
  assert.deepEqual([both.current.days[0][0],names(both)],["m",["보관한 일정:t"]]);
  // 처음 로그인한 기기의 일정도 잃지 않는다.
  const first=mergePlans({current:null,saved:[saved("기기","9")]},{current:plan("t"),saved:[saved("서버","8")]},null,"보관한 일정");
  assert.deepEqual([first.current.days[0][0],names(first)],["t",["기기:9","서버:8"]]);
});
function fake(){
  const db={rev:0,current:null,saved:[],fail:null,posts:0};
  // 서버를 거치면 항목의 순서가 바뀐다.
  const sent=x=>JSON.parse(ordered(x));
  db.request=async(path,b)=>{
    assert.equal(path,"plans");
    if(db.fail)throw db.fail;
    if(!b)return sent({rev:db.rev,current:db.current,saved:db.saved});
    db.posts++;
    if(b.base!==db.rev)return sent({conflict:true,rev:db.rev,current:db.current,saved:db.saved});
    Object.assign(db,{rev:db.rev+1,current:b.current,saved:b.saved});
    return {rev:db.rev};
  };
  return db;
}
test("이 기기의 일정을 올리고, 고치면 다시 보내고, 다른 기기의 수정을 받는다",async t=>{
  box.clear();
  const user={id:"m1"},key=S.planKey(user),db=fake(),said=[],seen=[];
  target.addEventListener("storage",e=>seen.push(e.key));
  store(key,plan("a"));
  const stop=startPlanCloud(user,{live:()=>true,notify:x=>said.push(x),request:db.request});
  t.after(stop);
  await wait(20);
  assert.deepEqual([db.rev,db.current.days[0][0]],[1,"a"]);
  await S.updateSaved(key,rows=>[saved("새 일정","b"),...rows]);
  await wait(1300);
  assert.deepEqual([db.rev,names(db)],[2,["새 일정:b"]]);
  // 날짜만 넘겨 본 것은 보내지 않는다.
  S.commit(key,{...local(key,null),day:1},S.stamp(local(key,null)));
  await wait(1300);
  assert.equal(db.rev,2);
  // 다른 기기가 고친 뒤 이 기기에서도 다른 것을 고친다.
  Object.assign(db,{rev:3,current:plan("other",{revision:7,updatedAt:"2027"})});
  await S.updateSaved(key,rows=>[saved("또 하나","c"),...rows]);
  await wait(1300);
  assert.equal(local(key,null).days[0][0],"other");
  assert.deepEqual(names(db),["또 하나:c","새 일정:b"]);
  assert.ok(seen.includes("nadeuri-v1:"+key));
  assert.deepEqual(said,[]);
});
test("보내지 못하면 한 번만 알리고 이 기기의 일정은 그대로 둔다. 다음에 켜면 다시 보낸다",async()=>{
  box.clear();
  const user={id:"m2"},key=S.planKey(user),db=fake(),said=[];
  store(key,plan("a"));
  db.fail=Object.assign(Error("x"),{status:503});
  const run=()=>startPlanCloud(user,{live:()=>true,notify:x=>said.push(x),request:db.request});
  let stop=run();
  await wait(20);
  await S.updateSaved(key,rows=>[saved("일정","b"),...rows]);
  await wait(1300);
  stop();
  assert.equal(said.length,1);
  assert.equal(local(S.savedKey(key),[]).length,1);
  db.fail=null;
  stop=run();
  await wait(20);
  stop();
  assert.deepEqual([db.rev,names(db)],[1,["일정:b"]]);
});
test("서버 기록이 사라져도 이 기기의 일정을 지우지 않고, 탈퇴하면 아무것도 남기지 않는다",async()=>{
  box.clear();
  const user={id:"m3"},key=S.planKey(user),db=fake();
  store(key,plan("a"));
  store(S.syncKey(key),{rev:9,marks:marksOf({current:plan("a"),saved:[]})});
  let stop=startPlanCloud(user,{live:()=>true,notify(){},request:db.request});
  await wait(20);stop();
  assert.equal(local(key,null).days[0][0],"a");
  assert.equal(db.current.days[0][0],"a");
  await S.erasePlans(user);
  const posts=db.posts;
  stop=startPlanCloud(user,{live:()=>true,notify(){},request:db.request});
  await wait(20);stop();
  assert.equal(db.posts,posts);
  assert.equal(local(key,null),null);
  assert.equal(local(S.syncKey(key),null),null);
});
test("회원이 바뀌면 늦게 온 답을 쓰지 않는다",async()=>{
  box.clear();
  const user={id:"m4"},key=S.planKey(user);
  let live=true,answer;
  const stop=startPlanCloud(user,{live:()=>live,notify(){},request:()=>new Promise(r=>{answer=r;})});
  await wait(5);
  live=false;
  answer({rev:4,current:plan("x"),saved:[]});
  await wait(20);stop();
  assert.equal(local(key,null),null);
});

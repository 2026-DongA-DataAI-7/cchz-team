// v5.0.21: 비회원이 누른 도우미 초안을 회원가입으로 들어와도 이어서 담는다. 가입 인증 링크는 새 창에서 열린다.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const store=new Map();
let broken=false;
globalThis.localStorage={
  getItem:k=>{if(broken)throw Error("blocked");return store.has(k)?store.get(k):null;},
  setItem:(k,v)=>{if(broken)throw Error("blocked");store.set(k,String(v));},
  removeItem:k=>{if(broken)throw Error("blocked");store.delete(k);},
};
// 창마다 모듈을 따로 읽는다. 저장소는 함께 쓴다.
let tabs=0;
const tab=async hash=>{const m=await import("../apps/web/src/app/heldDraft.js?tab="+(++tabs));m.openDrafts(hash);return m;};
const {keepsDraft,HOLD_MS}=await import("../apps/web/src/app/heldDraft.js");
const KEY="nadeuri-v1:held-draft",T=1_800_000_000_000;
const draft={plan:{region:"경북 경주시",length:"1박 2일",nights:1,departure:"10:30",stops:[{id:"a",order:1}]},booking:{date:"2027-01-05",quantity:2,time:null}};
const other={plan:{region:"부산",length:"당일치기",nights:0,stops:[{id:"b",order:1}]},booking:{date:null,quantity:1,time:null}};

test("든 창: 들고, 30분이 지나면 없고, 떠나면 지운다",async()=>{
  store.clear();
  const a=await tab("#home");
  assert.equal(a.heldDraft(T),null);
  a.holdDraft(draft,T);
  assert.deepEqual(a.heldDraft(T+1000),draft);
  // 초안과 날짜, 인원만 적고 회원 정보는 없다.
  // v5.0.31: 창마다 이름표(id)를 붙여 목록으로 적는다.
  assert.deepEqual(JSON.parse(store.get(KEY)).map(x=>Object.keys(x).sort()),[["at","booking","id","plan"]]);
  assert.deepEqual(a.heldDraft(T+HOLD_MS-1),draft);
  assert.equal(a.heldDraft(T+HOLD_MS),null);
  assert.equal(store.has(KEY),false,"지난 것은 지운다");
  a.holdDraft(draft,T);
  a.dropDraft(T);
  assert.equal(a.heldDraft(T),null);
  assert.equal(store.has(KEY),false);
});
test("새 창: 로그인, 가입, 가입 인증, 일정 주소로 연 창만 이어받는다",async()=>{
  store.clear();
  const a=await tab("#home");
  a.holdDraft(draft,T);
  for(const hash of ["#account","#join","#planner","#verify=abc"])assert.deepEqual((await tab(hash)).heldDraft(T+1),draft,hash);
  // 다른 주소로 연 창은 읽지 않는다. 한참 뒤 홈으로 들어와 로그인한 사람에게 옛 초안이 끼어들지 않는다.
  for(const hash of ["","#home","#search","#accounting","#verify","#place-1",undefined]){
    assert.equal((await tab(hash)).heldDraft(T+1),null,String(hash));
    assert.equal(keepsDraft(hash),false,String(hash));
  }
  assert.equal(store.has(KEY),true,"읽지 않는 창이 지우지도 않는다");
});
test("다른 창: 홈을 새로 열거나 화면을 옮겨도 든 창의 초안은 남는다",async()=>{
  store.clear();
  const b=await tab("#home"),a=await tab("#home");
  a.holdDraft(draft,T);
  // (1) 다른 창에서 홈을 새로 연다. (2) 이미 열린 다른 창이 화면을 옮긴다.
  const c=await tab("#home");
  c.dropDraft(T+1);
  b.dropDraft(T+2);
  assert.deepEqual(a.heldDraft(T+3),draft);
  // 이어받은 창이 로그인 화면을 떠나도 든 창의 초안은 남고, 떠난 창은 더 읽지 않는다.
  const v=await tab("#verify=abc");
  assert.deepEqual(v.heldDraft(T+4),draft);
  v.dropDraft(T+5);
  assert.equal(v.heldDraft(T+6),null);
  assert.deepEqual(a.heldDraft(T+7),draft);
});
test("두 번 담지 않는다: 다른 창에서 담았으면 든 창에는 없다",async()=>{
  store.clear();
  const a=await tab("#home");
  a.holdDraft(draft,T);
  const v=await tab("#verify=abc");
  assert.deepEqual(v.heldDraft(T+1),draft);
  v.takeDraft();
  assert.equal(store.has(KEY),false);
  assert.equal(a.heldDraft(T+2),null);
  assert.equal(v.heldDraft(T+2),null);
  // 든 창에서 담아도 이어받은 창에는 없다.
  a.holdDraft(draft,T+3);
  const w=await tab("#account");
  a.takeDraft();
  assert.equal(w.heldDraft(T+4),null);
});
// v5.0.31: 검수에서 먼저 든 창이 나중 창의 초안을 읽고 지우는 것이 드러나, 창마다 제 초안을 읽고 제 것만 지우게 바꿨다.
test("초안 둘: 창마다 제 초안을 읽고, 한 창이 떠나거나 담아도 다른 창의 초안은 남는다",async()=>{
  store.clear();
  const a=await tab("#home"),b=await tab("#home");
  a.holdDraft(draft,T);
  b.holdDraft(other,T+10);
  assert.deepEqual(a.heldDraft(T+11),draft);
  assert.deepEqual(b.heldDraft(T+11),other);
  a.dropDraft(T+12);
  assert.equal(a.heldDraft(T+13),null);
  assert.deepEqual(b.heldDraft(T+13),other);
  // 담았을 때도 같다.
  const c=await tab("#home");
  c.holdDraft(draft,T+20);
  assert.deepEqual(c.heldDraft(T+21),draft);
  c.takeDraft(T+22);
  assert.equal(c.heldDraft(T+23),null);
  assert.deepEqual(b.heldDraft(T+23),other);
  b.takeDraft(T+24);
  assert.equal(store.has(KEY),false);
});
test("모양이 다르거나 시각이 앞선 것은 쓰지 않고 지운다",async()=>{
  const v=await tab("#account");
  for(const bad of ["{",JSON.stringify(null),JSON.stringify({at:T}),JSON.stringify({plan:{stops:"x"},at:T}),JSON.stringify({plan:{stops:[]},at:"x"}),JSON.stringify({plan:{stops:[]},at:T+60_000})]){
    store.set(KEY,bad);
    assert.equal(v.heldDraft(T),null,bad);
    assert.equal(store.has(KEY),false,bad);
  }
});
test("저장소를 못 쓰는 브라우저에서는 든 창에서만 이어진다",async()=>{
  store.clear();
  broken=true;
  const a=await tab("#home"),v=await tab("#account");
  a.holdDraft(draft,T);
  assert.deepEqual(a.heldDraft(T+1),draft);
  assert.equal(v.heldDraft(T+1),null);
  assert.equal(a.heldDraft(T+HOLD_MS),null);
  a.holdDraft(draft,T);
  a.takeDraft();
  assert.equal(a.heldDraft(T),null);
  a.holdDraft(draft,T);
  a.dropDraft(T);
  assert.equal(a.heldDraft(T),null);
  broken=false;
  assert.equal(store.size,0);
});
test("화면: 앱을 열 때 읽을지 정하고, 떠나면 내려놓고, 담은 뒤에 지운다",()=>{
  const main=readFileSync("apps/web/src/app/main.js","utf8");
  assert.match(main,/openFromAddress\(this\);\s*\/\/[^\n]*\n\s*openDrafts\(location\.hash\);/);
  assert.match(main,/set heldDraft\(draft\) \{ draft \? holdDraft\(draft\) : dropDraft\(\); \}/);
  // v5.0.31 재검수: 담기 전에 지우면 담지 못했을 때 초안이 사라진다. 담은 뒤에 지운다.
  const use=main.slice(main.indexOf("async usePlan("),main.indexOf("selectMap="));
  assert.ok(use.indexOf("await acceptDraft(")<use.indexOf("takeDraft();"));
  assert.equal(main.split("takeDraft()").length-1,1,"지우는 곳은 한 곳이다");
  // 가입 인증 링크는 새 창에서 열린다. 그래서 창이 달라도 이어져야 한다.
  assert.match(readFileSync("apps/web/src/features/join.js","utf8"),/href: devLink,\s*target: "_blank"/);
});

// v5.0.31 재검수(54-1~4). 창마다 sessionStorage가 따로다. 새로고침은 같은 sessionStorage로 모듈을 새로 읽는 것이다.
const win=()=>{
  const map=new Map(),session={getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>{map.set(k,String(v));},removeItem:k=>{map.delete(k);}};
  const inside=work=>{globalThis.sessionStorage=session;try{return work();}finally{delete globalThis.sessionStorage;}};
  return {map,open:async hash=>{
    const m=await import("../apps/web/src/app/heldDraft.js?tab="+(++tabs));
    inside(()=>m.openDrafts(hash));
    return Object.fromEntries(["holdDraft","heldDraft","ownDraft","dropDraft","takeDraft"].map(k=>[k,(...a)=>inside(()=>m[k](...a))]));
  }};
};
test("54-1 새로고침: 창은 제가 들던 초안을 다시 맡는다. 다른 창의 초안으로 바뀌지 않는다",async()=>{
  store.clear();
  const A=win(),B=win();
  let a=await A.open("#home"),b=await B.open("#home");
  a.holdDraft(draft,T);
  b.holdDraft(other,T+10);
  a=await A.open("#planner");
  assert.deepEqual(a.heldDraft(T+20),draft);
  assert.deepEqual(a.ownDraft(T+20),draft);
  assert.deepEqual(b.heldDraft(T+20),other);
  // 이어받은 창도 새로고침한 뒤 같은 것을 맡는다. 그 사이 더 새 초안이 생겨도 같다.
  const V=win();
  let v=await V.open("#verify=abc");
  assert.deepEqual(v.heldDraft(T+21),other);
  a.holdDraft(draft,T+30);
  v=await V.open("#join");
  assert.deepEqual(v.heldDraft(T+31),other);
  // 맡은 것이 없는 창은 ownDraft로 남의 것을 이어받지 않는다.
  const N=win(),n=await N.open("#planner");
  assert.equal(n.ownDraft(T+32),null);
  assert.equal(N.map.size,0);
  // 다른 주소로 다시 열면 맡지 않는다.
  a=await A.open("#home");
  assert.equal(a.heldDraft(T+33),null);
  assert.equal(A.map.size,0);
});
test("54-2 새로고침한 창에서 담으면 그 초안이 지워진다. 다음 로그인에 다시 나오지 않는다",async()=>{
  store.clear();
  const A=win();
  let a=await A.open("#home");
  a.holdDraft(draft,T);
  a=await A.open("#account");
  // 로그인: 읽고, 담은 뒤에 지운다. 읽은 뒤 내려놓지 않는다.
  assert.deepEqual(a.heldDraft(T+1),draft);
  a.takeDraft(T+2);
  assert.equal(store.has(KEY),false);
  assert.equal(A.map.size,0);
  assert.equal(a.heldDraft(T+3),null);
  assert.equal((await A.open("#account")).heldDraft(T+4),null);
  assert.equal((await win().open("#account")).heldDraft(T+4),null);
  const main=readFileSync("apps/web/src/app/main.js","utf8");
  assert.match(main,/const held=this\.heldDraft;\s*if\(held\)\{\s*this\.go\("planner"\);\s*return this\.usePlan\(held\.plan,held\.booking,user\);/);
});
test("54-3 담지 못하면 초안이 남는다. 새로고침한 뒤에도 이 창이 이어서 담는다",async()=>{
  store.clear();
  const A=win();
  let a=await A.open("#home");
  a.holdDraft(draft,T);
  // 로그인해서 담으려다 실패했다. takeDraft를 부르지 않았다.
  assert.deepEqual(a.heldDraft(T+1),draft);
  a=await A.open("#planner");
  assert.deepEqual(a.ownDraft(T+2),draft);
  assert.equal(a.ownDraft(T+HOLD_MS),null,"30분까지다");
  const main=readFileSync("apps/web/src/app/main.js","utf8");
  // 실패하면 지우지 않고 돌아간다.
  assert.match(main,/catch \(e\) \{[^}]*if \(await dialog\(\{[^}]*\}\)\) return this\.usePlan\(plan, booking\);\s*return;\s*\}[^}]*takeDraft\(\);/);
  // 앱을 열 때 회원이면 이 창이 들던 초안을 이어서 담는다.
  assert.match(main,/openDrafts\(location\.hash\);\s*\/\/[^\n]*\n\s*const held = this\.state\.user && ownDraft\(\);\s*if \(held\) this\.usePlan\(held\.plan, held\.booking\);/);
});
test("54-4 저장소에 쓰기만 실패하면 이 창이 들고 있는다",async()=>{
  store.clear();
  const set=localStorage.setItem;
  localStorage.setItem=()=>{throw Error("full");};
  try{
    const A=win(),a=await A.open("#home");
    a.holdDraft(draft,T);
    assert.equal(store.has(KEY),false);
    assert.deepEqual(a.heldDraft(T+1),draft);
    assert.equal((await win().open("#account")).heldDraft(T+1),null,"다른 창에는 없다");
    assert.equal(a.heldDraft(T+HOLD_MS),null);
    a.holdDraft(draft,T);
    a.takeDraft(T+1);
    assert.equal(a.heldDraft(T+2),null);
  }finally{localStorage.setItem=set;}
  // 적힌 초안은 다르다. 다른 창이 담아 지웠으면 든 창에도 없다.
  const A=win(),a=await A.open("#home");
  a.holdDraft(draft,T);
  const v=await win().open("#account");
  assert.deepEqual(v.heldDraft(T+1),draft);
  v.takeDraft(T+2);
  assert.equal(a.heldDraft(T+3),null);
});

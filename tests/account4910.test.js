// 계정 전환, 동의, 탈퇴의 순서 확인. 실제 메모리 서버(apps/api)와 실제 화면 코드(App)를 붙이고 요청이나 답의 도착만 늦춘다.
import {forgetAccount,KEY,P,saved,items,open,settle,put,storage,reset,live} from "./planner-env.js";
import {signupBody,verifyBody} from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {registerHooks} from "node:module";
import {account} from "./setup.js";
const {handler}=await import("../apps/api/src/server.js");
const {activityFor}=await import("../apps/api/src/modules/recommend/observations.js");
const server=http.createServer(handler);await new Promise(ok=>server.listen(0,"127.0.0.1",ok));server.unref();
const port=server.address().port,JSONTYPE={"Content-Type":"application/json"};
const raw=(path,o={},cookie="")=>new Promise((ok,no)=>{
  const r=http.request({host:"127.0.0.1",port,path,method:o.method||"GET",headers:{...o.headers,cookie}},x=>{let s="";x.on("data",d=>s+=d);
    x.on("end",()=>ok({status:x.statusCode,ok:x.statusCode<400,headers:{get:k=>x.headers[k]},json:async()=>JSON.parse(s),body:new Response(s).body}));});
  r.on("error",no);r.end(o.body);
});
// jar는 브라우저의 쿠키다. 창이 여럿이어도 하나를 함께 쓴다.
let jar="",holds=[],sent=[];
const stale=(re,o,url)=>re.test((o.method||"GET")+" "+url+" "+(o.body||""));
const net=async(path,o)=>{const r=await raw(path,o,jar);
for(const v of [].concat(r.headers.get("set-cookie")||[]))if(v.startsWith("nadeuri_session="))jar=v.split(";")[0];return r;};
const post=(path,b,cookie=jar)=>raw("/api/"+path,{method:"POST",headers:JSONTYPE,body:JSON.stringify(b)},cookie).then(r=>r.json());
const get=(path,cookie=jar)=>raw("/api/"+path,{},cookie).then(r=>r.json());
async function member(id){
  const u={id,password:"Consent496",nickname:id,email:id+"@example.test",terms:true,privacy:true},base="http://x/api/",old=globalThis.fetch;
  globalThis.fetch=(url,o)=>raw(new URL(url).pathname,o);
  await post("verify",verifyBody(await post("register",await signupBody(base,u)),u.password));globalThis.fetch=old;
  jar="";const r=await net("/api/login",{method:"POST",headers:JSONTYPE,body:JSON.stringify(u)});
  return {...u,user:await r.json(),cookie:jar};
}
let tree;globalThis.ReactDOM={render:v=>{tree=v;}};
Object.assign(globalThis,{location:{hash:"",pathname:"/"},innerWidth:1440,scrollY:0});
Object.assign(globalThis.document,{documentElement:{},getElementById:()=>({}),querySelector:()=>null});
Object.assign(globalThis.window,{dispatchEvent(){},scrollTo(){}});globalThis.history={state:null,replaceState(){},pushState(){}};
await import("../apps/web/src/app/main.js");
const ui=await import("../apps/web/src/shared/ui.js"),{follow}=await import("../apps/web/src/shared/consent.js");
const {erasePlans}=await import("../apps/web/src/shared/planStore.js"),{accountPage}=await import("../apps/web/src/app/accountPage.js");
const {Preferences}=await import("../apps/web/src/features/account.js");
const X=await member("memberx"),Y=await member("membery"),Z=await member("memberz"),W=await member("memberw"),ids=(await get("catalogue")).map(p=>p.id);
const app=(user,state)=>{
  const a=live(new tree.type({}));a.remember=a.go=()=>{};a.notify=m=>{a.said=m;};
  Object.assign(a.state,{user,items,favs:[],hidden:[],prefs:{tags:[],enabled:false},meta:{tagRegistry:{tags:[]}}},state);follow(user);return a;
};
// 실제 접속처럼 회원 정보를 읽고 시작한다.
const start=async(user,state)=>{const a=app(user);Object.assign(a.state,await a.memberData(user),state);return a;};
globalThis.fetch=async(url,o={})=>{
  url=String(url);sent.push({url,method:o.method||"GET",member:o.headers?.["X-Member"],body:o.body,personal:o.headers?.["X-Personalization"]});
  const h=holds.find(h=>!h.used&&stale(h.re,o,url));if(!h)return net(url,o);
  h.used=true;
  if(h.lost==="답"){await net(url,o);throw Error("offline");}
  if(h.lost)throw Error("offline");
  if(h.late==="요청"){await h.wait;return net(url,o);}
  const r=await net(url,o);await h.wait;return r;
};
// late가 "요청"이면 서버 도착을, "답"이면 화면 도착을 늦춘다. lost면 서버에 닿지 않고, lost가 "답"이면 저장은 됐는데 답만 사라진다.
const hold=(re,x)=>{const h={re,...x};h.wait=new Promise(ok=>h.release=ok);holds.push(h);return h;};
const wait=async()=>{await new Promise(ok=>setTimeout(ok,60));await settle();};
// 다른 기기에서 최신 상태를 읽고 켜거나 끈다.
const phone=async(u,enabled)=>{const base=(await raw("/api/preferences",{},u.cookie)).headers.get("x-consent-revision");return post("preferences/consent",{enabled,version:3,...(enabled&&base?{base}:{})},u.cookie);};
const consentOf=u=>get("preferences",u.cookie),stored=u=>JSON.parse(storage.get(P+"consent:"+u.user.id)||"null");
const three=async(a,u)=>({화면:a.state.prefs.enabled,브라우저:stored(u),서버:(await consentOf(u)).enabled});
const web=new URL("../apps/web",import.meta.url).href;
registerHooks({resolve:(name,from,next)=>next(name.startsWith("/src/")?web+name:name==="./console.js"?new URL("../shared/console.js",import.meta.url).href:name,from)});
const {orders}=await import("../apps/api/src/modules/order/catalog.js"),{drafts}=await import("../apps/api/src/modules/partners/listings.js"),{Assistant}=await import("../apps/web/src/features/assistant.js");
const admin=(await (async()=>{jar="";await net("/api/login",{method:"POST",headers:JSONTYPE,body:JSON.stringify(account)});return jar;})());
async function shop(id,number){
  const u={id,password:"Consent496",nickname:id,email:id+"@example.test",terms:true,privacy:true,kind:"partner",company:id,representative:"시연",opened:"2021-01-01",address:"경주",sector:"공방",number},old=globalThis.fetch;
  globalThis.fetch=(url,o)=>raw(new URL(url).pathname,o);const r=await post("register",await signupBody("http://x/api/",u));await post("verify",verifyBody(r,u.password));globalThis.fetch=old;
  await post("admin/decision",{id:r.request,action:"approve"},admin);jar="";const l=await net("/api/login",{method:"POST",headers:JSONTYPE,body:JSON.stringify({...u,area:"partner"})});return {user:await l.json(),cookie:jar};
}
const A=await shop("shopa","1234567890"),B=await shop("shopb","1234567891");
const consoles={};
const screen=async file=>{if(!consoles[file]){const old=tree;await import("../apps/"+file+"/main.js");consoles[file]=tree.type;tree=old;}const c=live(new consoles[file]({}));c.componentDidUpdate=undefined;return c;};
const entry={category:"공방",name:"A의 공방",description:"물레 체험",address:"경주",region:"경주",tags:["도자기"],products:[]};
const code=(path,h,cookie,o={})=>raw("/api/"+path,{...o,headers:{...JSONTYPE,...h}},cookie).then(async r=>({status:r.status,body:await r.json()}));

// 저장소가 가득 차면 쓰기가 실패한다.
let full=false;const disk={...globalThis.localStorage};
globalThis.localStorage={getItem:disk.getItem,setItem(k,v){if(full)throw Error("QuotaExceededError");disk.setItem(k,v);},removeItem:disk.removeItem};
test.beforeEach(async()=>{
  full=false;
  reset();holds=[];sent=[];jar=X.cookie;
  for(const m of [X,Y,Z,W])if((await get("me",m.cookie)).user){await post("preferences/consent",{enabled:false,version:3},m.cookie);await raw("/api/hidden",{method:"DELETE"},m.cookie);
    for(const id of await get("favorites",m.cookie))await post("favorites",{id,on:false},m.cookie);}
});

test("동의 1: 늦게 도착한 켜기가 거절을 뒤집지 않는다",async()=>{
  const a=await start(X.user),h=hold(/consent .*true/,{late:"요청"}),on=a.choose(true);await wait();const off=a.choose(false);
  await off;await wait();h.release();await on;await wait();const r=await three(a,X);
  assert.deepEqual(r,{화면:false,브라우저:"off",서버:false});
});
test("동의 2: 앞의 켜기가 멈춰 있어도 끄기는 바로 나간다",async()=>{
  const a=await start(X.user),h=hold(/consent .*true/,{late:"요청"});a.choose(true);await wait();a.choose(false);await wait();
  const out=sent.filter(s=>/consent/.test(s.url)).map(s=>JSON.parse(s.body).enabled);assert.ok(out.includes(false));h.release();await wait();
});
test("동의 3: 끈 뒤 바로 다시 켜면 켜진 것으로 끝난다",async()=>{
  const a=await start(X.user);await a.choose(true);assert.equal((await consentOf(X)).enabled,true);const h=hold(/consent .*false/,{late:"요청"}),off=a.choose(false),on=a.choose(true);
  await wait();h.release();await Promise.all([off,on]);await wait();const r=await three(a,X);
  assert.deepEqual(r,{화면:true,브라우저:"on-3",서버:true});
});
test("동의 4: 다른 창에서 거절한 뒤 도착한 옛 켜기 답을 쓰지 않는다 (storage 이벤트 없이)",async()=>{
  const a=await start(X.user),b=await start(X.user),h=hold(/consent .*true/,{late:"답"}),on=a.choose(true);await wait();assert.equal((await consentOf(X)).enabled,true);
  await b.choose(false);h.release();await on;await wait();const r=await three(a,X);
  assert.deepEqual(r,{화면:false,브라우저:"off",서버:false});
});
test("동의 5: B의 거절이 아직 저장 중일 때 A의 옛 답이 와도 켜지지 않는다",async()=>{
  const a=await start(X.user),b=await start(X.user),h=hold(/consent .*true/,{late:"답"}),on=a.choose(true);await wait();
  const g=hold(/consent .*false/,{late:"요청"}),off=b.choose(false);await wait();h.release();await on;await wait();
  const between=stored(X);g.release();await off;await wait();assert.equal(between,"off");
});
test("동의 6: 처음 쓰는 다른 기기의 거절도 적용된다",async()=>{
  const a=await start(X.user);await a.choose(true);await a.choose(false);await a.choose(true);
  storage.clear();const other=await start(X.user);await other.choose(false);const r=(await consentOf(X)).enabled;assert.equal(r,false);
});
test("동의 7: 거절이 서버에 닿지 않았으면 꺼진 채로 두고 다음 접속 때 한 번 다시 보낸다",async()=>{
  const a=await start(X.user);await a.choose(true);assert.equal((await consentOf(X)).enabled,true);hold(/consent .*false/,{lost:true});await a.choose(false);
  const now=await three(a,X);const next=await start(X.user);const later=await three(next,X);
  assert.deepEqual([now.브라우저,later],["off",{화면:false,브라우저:"off",서버:false}]);
});
test("동의 8: 닿지 않은 옛 거절이 그 뒤 다른 기기에서 새로 한 동의를 지우지 않는다",async()=>{
  const a=await start(X.user);await a.choose(true);assert.equal((await consentOf(X)).enabled,true);hold(/consent .*false/,{lost:true});await a.choose(false);
  await phone(X,false);await phone(X,true);
  const next=await start(X.user);const r=await three(next,X);
  assert.deepEqual(r,{화면:false,브라우저:null,서버:true},"서버의 새 동의는 두고 이 브라우저에서는 다시 묻는다");
});
test("동의 9: 다른 기기가 먼저 바꿨으면 켜기를 거절하고, 다시 누르면 켜진다",async()=>{
  const a=await start(X.user);await phone(X,false);await a.choose(true);const one=await three(a,X);await a.choose(true);const two=await three(a,X);
  assert.deepEqual([one.서버,two.서버,two.화면],[false,true,true]);
});
test("기록: 화면과 서버의 동의가 어긋난 동안에는 행동 기록이 쌓이지 않는다",async()=>{
  await phone(X,true);storage.set(P+"consent:"+X.user.id,'"off"');app(X.user);await ui.api("activity",{id:ids[0],action:"view"});
  await phone(X,false);storage.set(P+"consent:"+X.user.id,'"on-3"');await ui.api("activity",{id:ids[1],action:"view"});
  assert.equal(activityFor(X.user.id).length,0);
});
test("회원 1: 동의 답이 로그아웃 뒤에 와도 비회원의 설정을 켜지 않는다",async()=>{
  const a=await start(X.user);storage.set(P+"consent:guest",'"off"');const h=hold(/consent .*true/,{late:"답"}),on=a.choose(true);await wait();a.signedOut();h.release();await on;await wait();
  sent=[];await ui.api("tags");const r={화면:a.state.prefs.enabled,헤더:sent[0].personal,저장된_비회원_답:JSON.parse(storage.get(P+"consent:guest"))};
  assert.deepEqual(r,{화면:false,헤더:"off",저장된_비회원_답:"off"});
});
test("회원 2: 관심 없음과 프로필 저장의 늦은 답이 비회원 화면을 바꾸지 않는다",async()=>{
  const a=await start(X.user,{page:"account"}),{updated}=accountPage(a).props,h=hold(/feedback/,{late:"답"}),g=hold(/profile/,{late:"답"});
  const one=a.hide(ids[0],true),two=ui.api("profile",{nickname:"새이름"}).then(updated,()=>{});await wait();a.signedOut();h.release();g.release();await one;await two;await wait();
  const r={숨김:a.state.hidden.length,회원:a.state.user?.nickname??null};assert.deepEqual(r,{숨김:0,회원:null});
});
test("회원 3: 기기 정보를 합치는 중에 계정이 바뀌면 다음 계정에 저장하지 않는다",async()=>{
  const a=await start(X.user,{merge:{favs:ids.slice(0,3),prefs:{tags:[]},hidden:[ids[4]]}}),h=hold(/favorites/,{late:"답"}),m=a.mergeDevice();await wait();
  a.signedOut();jar=Y.cookie;h.release();await m;await wait();const r={Y찜:(await get("favorites",Y.cookie)).length,Y숨김:(await get("hidden",Y.cookie)).length};assert.deepEqual(r,{Y찜:0,Y숨김:0});
});
test("회원 4: 다른 창에서 계정이 바뀌었으면 옛 화면의 조작을 새 계정에 저장하지 않는다",async()=>{
  await phone(Y,true);const a=await start(X.user);jar=Y.cookie;await a.favorite(ids[0]);await a.hide(ids[1],true);await a.choose(false);
  const r={Y찜:(await get("favorites",Y.cookie)).length,Y숨김:(await get("hidden",Y.cookie)).length,Y동의:(await consentOf(Y)).enabled};assert.deepEqual(r,{Y찜:0,Y숨김:0,Y동의:true});
});
test("숨김 1: 전체 해제 뒤에 옛 숨김 답이 와도 화면과 서버가 같다",async()=>{
  const a=await start(X.user),h=hold(/feedback/,{late:"답"}),one=a.hide(ids[0],true);await wait();await a.showAll();h.release();await one;await wait();
  const r={화면:a.state.hidden.length,서버:(await get("hidden")).length};assert.equal(r.화면,r.서버);
});
test("숨김 2: 전체 해제 중에 새로 숨긴 곳이 화면에서 빠지지 않는다",async()=>{
  const a=await start(X.user,{hidden:[ids[0]]});await post("hidden",{ids:[ids[0]]});const h=hold(/DELETE .*hidden/,{late:"답"}),all=a.showAll();await wait();await a.hide(ids[1],true);h.release();await all;await wait();
  const r={화면:a.state.hidden.length,서버:(await get("hidden")).length};assert.equal(r.화면,r.서버);
});
test("찜: 저장 중인 곳을 다시 눌러도 요청은 하나다",async()=>{
  const a=await start(X.user);await Promise.all([a.favorite(ids[0]),a.favorite(ids[0])]);const n=sent.filter(s=>/favorites/.test(s.url)&&s.body).length;assert.equal(n,1);
});
test("탈퇴 1: 일정이나 다른 기록이 남으면 성공으로 보지 않는다",async t=>{
  put({});const rm=localStorage.removeItem;t.after(()=>{localStorage.removeItem=rm;});localStorage.removeItem=()=>{throw Error("x");};
  const r={결과:await erasePlans({id:"u"}),남은일정:storage.has(KEY)};assert.equal(r.결과,false);
});
const change={비공개:p=>null,휴업:p=>({...p,operation:"휴업"}),폐업:p=>({...p,operation:"폐업"})};
async function course(t,how,state={},props={},plan={}){
  put({length:"당일치기",days:[["a"]],...plan});const p=open(props);p.setState({anchor:"b",...state});const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;});
  globalThis.fetch=async(u,o)=>{
    if(u.endsWith("closed"))return Response.json({places:[]});if(!u.endsWith("location/route"))return Response.json([]);
    if(how)p.props={...p.props,items:items.map(x=>x.id==="b"?change[how](x):x).filter(Boolean)};
    const {points,mode}=JSON.parse(o.body);return Response.json({mode,legs:points.slice(1).map(()=>({seconds:60,meters:100}))});
  };
  await p.suggest();await settle();return saved().days;
}
for(const how of Object.keys(change))test("기준 장소: 계산 중 "+how+"(으)로 바뀐 새 기준 장소는 넣지 않는다",async t=>{const d=await course(t,how);assert.deepEqual(d,[["a"]]);});
// v5.0.8: 기준 장소 칸을 없앴다. 숨긴 곳을 기준 장소로 고르는 길이 없어져 그 테스트를 뺐다. 숨긴 곳은 이제 추천이 넣지 않는다.
test("추천 코스: 관심 없음으로 숨긴 곳은 넣지 않는다",async t=>{const d=await course(t,null,{},{hidden:["b"]});assert.ok(!d.flat().includes("b"));});
test("기준 장소: 확정 예약이 있으면 휴업이어도 멈추지 않는다",async t=>{
  const d=await course(t,"휴업",{records:[{id:"r",placeId:"b",status:"confirmed",date:"2030-01-07",time:"10:00"}]});assert.ok(d.flat().includes("b")&&d.flat().length>1);
});
const tagRows=(await get("tags")).tags,[t1,t2,t3]=tagRows.map(x=>x.name);
const form=a=>live(new Preferences({registry:{tags:tagRows},allowed:false,consent:on=>a.setConsent(on),saved(){}}));
for(const [name,x] of [["느릴",{late:"답"}],["실패했을",{lost:true}]])test("취향: 저장된 태그를 불러오기가 "+name+" 때 저장해도 기존 태그가 지워지지 않는다",async()=>{
  await post("preferences",{tags:[t1,t2]});const h=hold(/GET .*preferences/,x),p=form(app(X.user));p.componentDidMount();await wait();
  p.setState({tags:[...p.state.tags,t3]});await p.save();h.release();await wait();const r=(await consentOf(X)).tags;await post("preferences",{tags:[]});assert.ok(r.includes(t1)&&r.includes(t2));
});
// 여기부터 챗피가 추가로 찾은 5개와, 세 번째 행동이 끼어드는 순서다.
test("계정 1: 화면은 X, 쿠키는 Y일 때 Y의 회원 정보를 읽지 않는다",async()=>{
  await post("favorites",{id:ids[0],on:true},Y.cookie);await post("hidden",{ids:[ids[1]]},Y.cookie);app(X.user);jar=Y.cookie;const got={};
  for(const path of ["favorites","hidden","preferences","transactions","notifications","inbox","feed/export"])got[path]=await ui.api(path).then(()=>"Y의 답",e=>e.status);
  const open=await Promise.all(["me","tags","status","catalogue","places/"+ids[0]].map(p=>ui.api(p).then(()=>true,()=>false)));
  assert.ok(!Object.values(got).includes("Y의 답"));assert.ok(open.every(Boolean));
});
test("계정 2: 화면은 X, 쿠키는 Y일 때 추천은 Y의 숨김과 예약을 쓰지 않는다",async()=>{
  const all=(await get("catalogue")).map(p=>p.id);app(X.user);jar="";const guest=JSON.stringify(await post("feed",{},""));
  await post("hidden",{ids:all.slice(0,40)},Y.cookie);jar=Y.cookie;const mixed=JSON.stringify(await ui.api("feed",{}));assert.equal(guest===mixed,true);
});
test("탈퇴 3: 탈퇴한 뒤에 옛 켜기 답이 와도 동의 기록이 다시 생기지 않는다",async()=>{
  jar=Z.cookie;const a=await start(Z.user,{page:"account"});const h=hold(/consent .*true/,{late:"답"}),on=a.choose(true);await wait();await accountPage(a).props.end(true);assert.equal((await get("me",Z.cookie)).user,null);
  h.release();await on;await wait();const left=[...storage.keys()].filter(k=>k.includes(Z.user.id));assert.deepEqual(left,[]);
});
test("탈퇴 4: 다른 창에서 탈퇴했고 알림보다 답이 먼저 와도 기록이 다시 생기지 않는다",async()=>{
  jar=W.cookie;const a=await start(W.user),h=hold(/consent .*true/,{late:"답"}),on=a.choose(true);await wait();
  await raw("/api/me",{method:"DELETE"},W.cookie);await forgetAccount(W.user);h.release();await on;await wait();
  const left=[...storage.keys()].filter(k=>k.includes(W.user.id));assert.deepEqual(left,[]);
});
test("회원 5: 회원 정보를 읽는 중에 로그아웃하면 읽은 값을 저장하지 않는다",async()=>{
  await phone(X,true);const a=app(X.user);storage.set(P+"consent:"+X.user.id,'"off"');const h=hold(/GET .*preferences/,{late:"답"}),m=a.memberData(X.user);await wait();a.signedOut();
  h.release();await m;await wait();const r=stored(X);assert.equal(r,"off");
});
test("숨김 3: 다시 읽는 중에 새로 숨긴 곳이 화면에서 빠지지 않는다",async()=>{
  const a=await start(X.user),h=hold(/feedback/,{late:"답"}),one=a.hide(ids[0],true);await wait();const g=hold(/GET .*hidden/,{late:"답"});const all=a.showAll();await wait();h.release();await wait();
  await a.hide(ids[1],true);g.release();await Promise.all([one,all]);await wait();const r={화면:a.state.hidden,서버:await get("hidden")};assert.deepEqual(r.화면,r.서버);
});
test("숨김 4: 옛 재조회를 버린 뒤에도 처음 겹친 두 변경의 결과가 서버와 같다",async()=>{
  // 서버는 전체 해제, A 숨김 순서로 받고 화면은 A 숨김, 전체 해제 순서로 답을 받는다.
  const a=await start(X.user),h=hold(/DELETE .*hidden/,{late:"답"}),all=a.showAll();await wait();const g=hold(/GET .*hidden/,{late:"답"});const one=a.hide(ids[0],true);await wait();h.release();await wait();
  await a.hide(ids[1],true);g.release();await Promise.all([one,all]);await wait();const r={화면:a.state.hidden,서버:await get("hidden")};assert.deepEqual(r.화면,r.서버);
});
test("동의 10: 켜기 답이 늦는 동안 거절이 실패해도 다음 접속 때 서버까지 꺼진다",async()=>{
  const a=await start(X.user),h=hold(/consent .*true/,{late:"답"}),on=a.choose(true);await wait();hold(/consent .*false/,{lost:true});await a.choose(false);h.release();await on;await wait();
  const next=await start(X.user),r=await three(next,X);assert.deepEqual(r,{화면:false,브라우저:"off",서버:false});
});
test("동의 11: 켜기 답이 아예 사라지고 거절도 실패해도 다음 접속 때 꺼진다",async()=>{
  const a=await start(X.user);hold(/consent .*true/,{lost:"답"});await a.choose(true);assert.equal((await consentOf(X)).enabled,true);hold(/consent .*false/,{lost:true});await a.choose(false);
  const next=await start(X.user),r=await three(next,X);assert.deepEqual(r,{화면:false,브라우저:"off",서버:false});
});
test("동의 12: 다음 접속보다 더 늦게 도착한 옛 켜기도 적용되지 않는다",async()=>{
  const a=await start(X.user),h=hold(/consent .*true/,{late:"요청"}),on=a.choose(true);await wait();hold(/consent .*false/,{lost:true});await a.choose(false);
  const next=await start(X.user);h.release();await on;await wait();const r=await three(next,X);assert.deepEqual(r,{화면:false,브라우저:"off",서버:false});
});
test("동의 13: 거절이 실패한 뒤 다시 켜면 화면과 서버가 함께 켜진다",async()=>{
  const a=await start(X.user);await a.choose(true);hold(/consent .*false/,{lost:true});await a.choose(false);await a.choose(true);const r=await three(a,X);assert.deepEqual(r,{화면:true,브라우저:"on-3",서버:true});
});
test("동의 14: 거절한 뒤에 도착한 번호 없는 켜기는 서버가 받지 않는다",async()=>{
  await raw("/api/preferences/consent",{method:"POST",headers:JSONTYPE,body:JSON.stringify({enabled:true,version:3})},X.cookie);const r=(await consentOf(X)).enabled;assert.equal(r,false);
});
test("동의 15: 다시 보낸 거절이 처리된 뒤 처음 거절이 늦게 도착해도 새 동의를 지우지 않는다",async()=>{
  const a=await start(X.user);await a.choose(true);const h=hold(/consent .*false/,{late:"요청"});a.choose(false);await wait();await start(X.user);const one=(await consentOf(X)).enabled;
  await phone(X,true);h.release();await wait();const two=(await consentOf(X)).enabled;assert.deepEqual([one,two],[false,true]);
});
test("동의 16: 켜기가 앞의 끄기를 기다리는 동안 다른 창에서 거절하면 거절이 이긴다",async()=>{
  const a=await start(X.user),b=await start(X.user);await a.choose(true);const h=hold(/consent .*false/,{late:"답"});a.choose(false);await wait();const on=a.choose(true);await wait();
  await b.choose(false);h.release();await on;await wait();const r=await three(a,X);assert.deepEqual([r.화면,r.서버],[false,false]);
});
test("동의 17: 옛 거절과 옛 켜기가 순서대로 늦게 도착해도 마지막 거절이 이긴다",async()=>{
  const a=await start(X.user),b=await start(X.user);await a.choose(true);const h=hold(/consent .*false/,{late:"요청"}),g=hold(/consent .*true/,{late:"요청"});
  b.choose(false);await wait();a.refusing=null;const on=a.choose(true);await wait();await a.choose(false);h.release();await wait();g.release();await on;await wait();
  const r=(await consentOf(X)).enabled;assert.equal(r,false);
});
test("동의 19: 회원 정보를 읽는 중에 켜도 화면과 서버의 동의가 같다",async()=>{
  const a=app(X.user),k=hold(/GET .*preferences/,{late:"답"});const load=a.memberData(X.user).then(d=>a.setState(d));await wait();
  await a.choose(true);k.release();await load;await wait();const r=await three(a,X);assert.equal(r.화면,r.서버);
});
test("동의 18: 서버를 다시 켜서 번호가 처음부터 시작해도 켜고 끌 수 있다",async()=>{
  const a=await start(X.user);await a.choose(true);const key=[...storage.keys()].find(k=>/consent(Sync|Revision):/.test(k)),old=key&&JSON.parse(storage.get(key));
  if(key)storage.set(key,JSON.stringify(typeof old==="number"?old+3600000:{...old,seen:"before.99"}));await phone(X,false);
  const next=await start(X.user);const one=await three(next,X);await next.choose(true);await next.choose(true);const two=await three(next,X);
  assert.equal(one.브라우저,"off");assert.deepEqual(two,{화면:true,브라우저:"on-3",서버:true});
});
for(const [name,date,kept] of [["다른 달","2030-02-07",false],["여행 둘째 날","2030-01-08",true]])test("기준 장소: 휴업한 기준 장소에 "+name+" 확정 예약이 있을 때",async t=>{
  const records=[{id:"r",placeId:"b",status:"confirmed",date,time:"10:00"}];const d=await course(t,"휴업",{records},{},kept?{length:"1박 2일"}:{});assert.equal(d.flat().includes("b"),kept);
});
test("회원 6: 취향 저장이 동의 답을 기다리는 동안 계정이 바뀌면 태그를 새 계정에 저장하지 않는다",async()=>{
  await post("preferences",{tags:[t1]},Y.cookie);const a=await start(X.user),p=form(a);await p.componentDidMount();p.setState({tags:[t2],enabled:true});
  const h=hold(/consent .*true/,{late:"답"}),s=p.save();await wait();a.signedOut();jar=Y.cookie;follow(Y.user);h.release();await s;await wait();const r=(await consentOf(Y)).tags;await post("preferences",{tags:[]},Y.cookie);assert.deepEqual(r,[t1]);
});
test("회원 7: 이전 회원의 멈춘 요청이 다음 회원의 찜과 켜기를 막지 않는다",async()=>{
  const a=await start(X.user),h=hold(/favorites .*true/,{late:"답"}),g=hold(/consent .*false/,{late:"답"});a.favorite(ids[0]);a.choose(false);await wait();a.signedOut();jar=Y.cookie;follow(Y.user);a.setState({user:Y.user,...(await a.memberData(Y.user))});
  await a.favorite(ids[0]);a.choose(true);await wait();const r={Y찜:(await get("favorites",Y.cookie)).length,Y동의:(await consentOf(Y)).enabled};h.release();g.release();await wait();assert.deepEqual(r,{Y찜:1,Y동의:true});
});
test("탈퇴 2: 다른 창에서 계정이 바뀐 뒤 옛 화면에서 탈퇴를 눌러도 새 계정은 남는다",async()=>{
  const a=app(X.user,{page:"account"}),{end}=accountPage(a).props;jar=Y.cookie;await end(true).catch(()=>{});
  const r={X계정:!!(await get("me",X.cookie)).user,Y계정:!!(await get("me",Y.cookie)).user};assert.equal(r.Y계정,true);
});

test("계정 3: 화면은 X, 쿠키는 Y일 때 Y의 주문이 나오지 않는다",async()=>{
  orders.set("o4910",{id:"o4910",buyer:Y.user.id,owner:"s",productId:"p",title:"Y의 주문",price:1000,quantity:1,status:"requested",at:new Date().toISOString()});
  jar=Y.cookie;app(X.user);const wrong=(await ui.api("store")).orders.map(o=>o.title);app(Y.user);const right=(await ui.api("store")).orders.map(o=>o.title);orders.delete("o4910");
  assert.deepEqual([wrong,right],[[],["Y의 주문"]]);
});
test("계정 4: 모든 조회가 거절되거나 비회원과 같은 답을 준다",async()=>{
  await post("favorites",{id:ids[0],on:true},Y.cookie);await post("hidden",{ids:[ids[1]]},Y.cookie);await post("preferences",{tags:[t1]},Y.cookie);
  orders.set("o4910",{id:"o4910",buyer:Y.user.id,owner:"s",productId:"p",title:"Y",price:1000,quantity:1,status:"requested",at:new Date().toISOString()});
  const leaked=[];
  for(const path of ["store","favorites","hidden","preferences","transactions","notifications","inbox","mine","feed/export","review-options?place="+ids[0],"reviews?place="+ids[0],"catalogue","tags","status","banners","places/"+ids[0],"search?q=","partner/overview","partner/store","admin/overview","admin/store","admin/tags","admin/banners","insights/places","insights/weekly"]){
    const r=await code(path,{"X-Member":X.user.id},Y.cookie),guest=await code(path,{},"");
    if(![409,403].includes(r.status)&&JSON.stringify(r.body)!==JSON.stringify(guest.body))leaked.push(path);
  }
  orders.delete("o4910");await post("preferences",{tags:[]},Y.cookie);assert.deepEqual(leaked,[]);
});
test("계정 5: 쿠키만 보는 함수는 접속 확인에서만 쓴다",async()=>{
  const {readdirSync,readFileSync}=await import("node:fs"),root=new URL("../apps/api/src/",import.meta.url),used=[];
  for(const f of readdirSync(root,{recursive:true}).map(p=>p.replaceAll("\\","/")))if(f.endsWith(".js")&&!f.endsWith("identity/index.js"))for(const line of readFileSync(new URL(f,root),"utf8").split("\n"))if(/signedIn\(/.test(line))used.push(f+": "+line.trim());
  assert.equal(used.length,1);assert.match(used[0],/user: identity\.signedIn\(req\)/);
});
test("계정 7: 사업자 A의 화면에서 저장해도 쿠키가 바뀐 사업자 B에 저장되지 않는다",async()=>{
  follow(null);ui.enter("");jar=A.cookie;const c=await screen("partner");await c.load();const mine=c.state.me?.id===A.user.id;jar=B.cookie;await c.save("partner/entry",entry);
  const r={A화면:mine,B에저장:drafts.get(B.user.id)?.name||null,안내:c.state.error};
  drafts.delete(B.user.id);assert.deepEqual([r.A화면,r.B에저장],[true,null]);assert.match(r.안내,/로그인 계정이 바뀌었습니다/);
  jar=A.cookie;await c.save("partner/entry",entry);assert.equal(drafts.get(A.user.id)?.name,"A의 공방");drafts.delete(A.user.id);
});
test("계정 8: 사업자 A의 화면이 다시 읽어도 B의 매출과 예약을 보여 주지 않는다",async()=>{
  ui.enter("");jar=A.cookie;const c=await screen("partner");await c.load();jar=B.cookie;await c.load();
  const r={화면:c.state.data.biz.company,안내:c.state.error};assert.equal(r.화면,"shopa");
});
test("계정 9: 관리자 화면의 태그 요청도 화면의 계정을 함께 보내고, 다르면 거절한다",async()=>{
  ui.enter("");jar=admin;const c=await screen("admin");await c.load();const {TagAdmin}=await import("../apps/admin/tags.js"),g=live(new TagAdmin({changed(){},items:[]}));sent=[];await g.load();
  const member=sent.find(s=>/admin\/tags/.test(s.url))?.member,me=(await get("me",admin)).user.id;const wrong=await code("admin/tags",{"X-Member":"other"},admin),right=await code("admin/tags",{},admin);
  assert.deepEqual([member===me,wrong.status,right.status],[true,409,200]);
});
test("계정 6: 여행 도우미도 계정이 바뀐 화면을 비회원으로 본다",async()=>{
  const all=(await get("catalogue")).map(p=>p.id);await post("hidden",{ids:all},Y.cookie);
  const ask=async(u,cookie)=>{app(u);jar=cookie;const c=live(new Assistant({items,lang:"ko",visible:true}));c.componentDidUpdate=undefined;sent=[];await c.send(null,"한옥 추천해 줘");return (c.state.messages.at(-1).items||[]).length;};
  const guest=await ask(null,""),mixed=await ask(X.user,Y.cookie),own=await ask(Y.user,Y.cookie);
  assert.ok(guest>0);assert.equal(mixed,guest);assert.equal(own,0);
});
test("동의 20: 동의 요청의 규격마다 정한 대로 처리한다",async()=>{
  const V=await member("policy4910"),send=b=>code("preferences/consent",{},V.cookie,{method:"POST",body:JSON.stringify({version:3,...b})}),now=async()=>(await raw("/api/preferences",{},V.cookie)).headers.get("x-consent-revision"),on=async()=>(await get("preferences",V.cookie)).enabled;
  const r={},first=await now();r["처음부터 번호 없는 켜기"]=[(await send({enabled:true})).status,await on()];
  r["새 요청"]=[(await send({enabled:true,base:first,ask:"one"})).status,await on()];const n=await now();
  r["같은 요청 재전송"]=[(await send({enabled:true,base:first,ask:"one"})).status,await now()===n];
  r["번호 없는 끄기"]=[(await send({enabled:false})).status,await on()];
  r["번호 없는 켜기"]=[(await send({enabled:true})).status,await on()];
  r["오래된 번호"]=[(await send({enabled:true,base:first,ask:"two"})).status,await on()];
  r["서버를 다시 켜기 전 번호"]=[(await send({enabled:true,base:"before.0",ask:"three"})).status,await on()];
  assert.deepEqual(r,{"처음부터 번호 없는 켜기":[409,false],"새 요청":[200,true],"같은 요청 재전송":[200,true],"번호 없는 끄기":[200,false],"번호 없는 켜기":[409,false],"오래된 번호":[409,false],"서버를 다시 켜기 전 번호":[409,false]});
});
test("탈퇴 5: 탈퇴 표시가 지워졌거나 다른 기기에서 탈퇴해도 서버가 막는다",async()=>{
  const V=await member("gone4910");jar=V.cookie;const a=await start(V.user);await raw("/api/me",{method:"DELETE"},V.cookie);storage.clear();
  await a.choose(true);await a.favorite(ids[0]);await a.hide(ids[1],true);await ui.api("feed",{enabled:true,tags:[t1]}).catch(()=>{});
  const r={회원:(await get("me",V.cookie)).user,기록:activityFor(V.user.id).length,저장된표시:storage.has(P+"closedPlans"),화면:a.state.favs.length+a.state.hidden.length};assert.deepEqual([r.회원,r.기록,r.화면],[null,0,0]);
});
const flag=()=>{sent=[];return ui.api("tags").then(()=>sent[0].personal);};
test("저장소 1: 저장소에 쓰지 못해도 거절하면 화면, 요청, 다음 접속에서 멈춘다",async()=>{
  const a=await start(X.user);await a.choose(true);full=true;await a.choose(false);const r={...await three(a,X),요청:await flag()};
  const next=await start(X.user),again=next.state.prefs.enabled;
  assert.deepEqual(r,{화면:false,브라우저:null,서버:false,요청:"off"});assert.equal(again,false);
  full=false;await next.choose(true);await next.choose(true);const back=await three(next,X);assert.deepEqual(back,{화면:true,브라우저:"on-3",서버:true});
});
test("저장소 2: 다른 기기의 거절을 읽어 올 때도 저장 실패로 켜진 채 남지 않는다",async()=>{
  const a=await start(X.user);await a.choose(true);await phone(X,false);full=true;const next=await start(X.user),r={화면:next.state.prefs.enabled,요청:await flag()};assert.deepEqual(r,{화면:false,요청:"off"});
});
test("저장소 3: 저장과 전송이 함께 실패한 뒤 새로고침하면 켜지지 않고 다시 묻는다",async()=>{
  const a=await start(X.user);await a.choose(true);full=true;hold(/consent .*false/,{lost:true});await a.choose(false);
  // 새로고침: 화면의 메모리는 사라지고 저장소만 남는다. 모듈을 새로 불러와 확인한다.
  const {cpSync,mkdtempSync,rmSync}=await import("node:fs"),{tmpdir}=await import("node:os"),{pathToFileURL}=await import("node:url"),dir=mkdtempSync(tmpdir()+"/nadeuri-reload-");cpSync("apps/web/src",dir+"/src",{recursive:true});
  const fresh=await import(pathToFileURL(dir).href+"/src/shared/consent.js");const server=await get("preferences",X.cookie);fresh.settle(X.user,{...server,revision:"x.1"});const r={답:fresh.consent(X.user),켜짐:fresh.allowed(X.user),서버:server.enabled};rmSync(dir,{recursive:true,force:true});
  assert.deepEqual([r.답,r.켜짐],[null,false]);
});
test("저장소 4: 비회원도 저장소에 쓰지 못할 때 거절하면 멈춘다",async()=>{
  jar="";const a=app(null);await a.setConsent(true);full=true;await a.setConsent(false);const r={화면:a.state.prefs.enabled,요청:await flag()};assert.deepEqual(r,{화면:false,요청:"off"});
});
test("중복 요청: 로그인 버튼을 거듭 눌러도 요청은 하나다",async()=>{
  const old=globalThis.FormData;globalThis.FormData=class{*[Symbol.iterator](){yield ["id",X.id];yield ["password",X.password];}};
  jar="";const a=app(null),go=()=>a.auth({preventDefault(){},target:{}});await Promise.all([go(),go(),go()]);globalThis.FormData=old;
  const n=sent.filter(s=>/login/.test(s.url)).length;assert.deepEqual([n,a.state.user?.loginId],[1,X.id]);
});

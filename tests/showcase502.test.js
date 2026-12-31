// v5.0.2 이름 옆의 휘장과 칭호: 받은 것만 고르고, 조각이 바뀌면 따라가고, 저장에 실패하면 성공으로 보이지 않는다.
import {live,nodes,words} from "./planner-env.js";
import {signupBody,verifyBody} from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {existsSync,readFileSync} from "node:fs";
const {STEPS,RANKS,stepAt}=await import("../apps/web/src/features/scratch/ranks.js");
const {PROVINCES}=await import("../apps/web/src/features/scratch/provinces.js");
const {AREAS}=await import("../apps/web/src/features/scratch/areas.js");
const {HONORS,bestStep,faceFile,fit,frameFile,medalFile}=await import("../apps/web/src/features/scratch/honors.js");
const {Showcase,Names,Portrait}=await import("../apps/web/src/features/showcase.js");
const {handler}=await import("../apps/api/src/server.js");
const members=await import("../apps/api/src/infrastructure/tables/members.js");
const server=http.createServer(handler);await new Promise(ok=>server.listen(0,"127.0.0.1",ok));server.unref();
const base="http://127.0.0.1:"+server.address().port+"/api/",mocked=globalThis.fetch;
const net=(url,o={})=>new Promise((ok,no)=>{
  const r=http.request(url,{method:o.method||"GET",headers:o.headers},x=>{let s="";x.on("data",d=>{s+=d;});
    x.on("end",()=>ok({status:x.statusCode,ok:x.statusCode<400,headers:{get:k=>[].concat(x.headers[k]||[]).join()||null},json:async()=>JSON.parse(s)}));});
  r.on("error",no);r.end(o.body);
});
const call=async(path,cookie,body,method)=>{
  const r=await net(base+path,{method:method||(body===undefined?"GET":"POST"),headers:{"Content-Type":"application/json",cookie:cookie||""},body:body===undefined?undefined:JSON.stringify(body)});
  return {status:r.status,json:await r.json(),cookie:r.headers.get("set-cookie")?.split(";")[0]};
};
async function member(id){
  const u={id,password:"Showcase502",nickname:id,email:id+"@example.test",terms:true,privacy:true};
  globalThis.fetch=net;
  const joined=await call("register","",await signupBody(base,u));
  globalThis.fetch=mocked;
  await call("verify",joined.cookie,verifyBody(joined.json,u.password));
  const r=await call("login","",{id,password:u.password});
  return {user:r.json,cookie:r.cookie};
}
const gather=async(who,keys)=>{for(const key of keys)await call("areas",who.cookie,{key});};
const me=async who=>(await call("me",who.cookie)).json.user;
const wear=(who,badge,honor)=>call("showcase",who.cookie,{badge,honor});
const A=await member("showa"),B=await member("showb");
test.after(()=>{globalThis.fetch=mocked;});

test("휘장과 칭호마다 그림이 있고 이름이 겹치지 않는다",()=>{
  for(const s of STEPS)assert.ok(existsSync("apps/web/public"+frameFile(s)),frameFile(s));
  for(const p of HONORS)for(const f of [medalFile(p),faceFile(p)])assert.ok(existsSync("apps/web/public"+f),f);
  assert.equal(new Set(HONORS.map(p=>p.title)).size,7);assert.equal(new Set(HONORS.map(p=>p.art)).size,7);
});
test("조각 수에 맞춰 같은 계급 안에서만 급이 오르내리고, 자격이 없으면 내린다",()=>{
  const keys=AREAS.map(a=>a.key),third=STEPS.findIndex(s=>s.rank===1);
  assert.equal(bestStep(1,3),-1);
  assert.equal(bestStep(1,4),third);assert.equal(bestStep(1,167),third+2);
  assert.deepEqual(fit({badge:third,honor:null},keys.slice(0,8)),{badge:third+2,honor:null});
  assert.deepEqual(fit({badge:third+2,honor:null},keys.slice(0,3)),{badge:null,honor:null});
  assert.deepEqual(fit({badge:null,honor:"감귤 마스터"},["제주시"]),{badge:null,honor:null});
  assert.deepEqual(fit({badge:999,honor:"없는 칭호"},keys),{badge:null,honor:null});
  assert.deepEqual(fit({},keys),{badge:null,honor:null});
});
test("서버: 로그인한 회원이 받은 것만 고르고, 형식이 다르면 거절한다",async()=>{
  assert.equal((await call("showcase","",{badge:null,honor:null})).status,401);
  assert.equal((await wear(A,0,null)).status,403,"조각이 없으면 휘장도 없다");
  await gather(A,["제주시","서귀포시"]);
  for(const [badge,honor] of [[1,null],[null,"감자 대장군"]])assert.equal((await wear(A,badge,honor)).status,403);
  for(const [badge,honor] of [["0",null],[-1,null],[10,null],[.5,null],[undefined,null],[null,"아무개"],[null,7],[null,undefined]])
    assert.equal((await wear(A,badge,honor)).status,400,JSON.stringify([badge,honor]));
  assert.equal((await me(A)).badge,null,"거절한 요청은 아무것도 바꾸지 않는다");
  const r=await wear(A,0,"감귤 마스터");
  assert.equal(r.status,200);assert.equal(r.json.badge,stepAt(2));assert.equal(r.json.honor,"감귤 마스터");
  assert.equal(r.json.hash,undefined);
  assert.equal((await me(B)).badge,null,"다른 회원은 그대로다");
});
test("서버: 조각을 더 담으면 급이 오르고, 처음부터로 지우면 휘장과 칭호도 내린다",async()=>{
  await gather(A,["서울"]);
  assert.deepEqual([(await me(A)).badge,(await me(A)).honor],[stepAt(3),"감귤 마스터"]);
  await gather(A,["경주시"]);
  assert.equal(STEPS[(await me(A)).badge].rank,0,"새 계급은 직접 골라야 바뀐다");
  await call("areas",A.cookie,undefined,"DELETE");
  assert.deepEqual([(await me(A)).badge,(await me(A)).honor],[null,null]);
});
test("서버: 표시 안 함으로 되돌리고, 프로필을 바꿔도 고른 것은 남는다",async()=>{
  await gather(A,["제주시","서귀포시"]);await wear(A,0,"감귤 마스터");
  const r=await call("profile",A.cookie,{tint:"blue",badge:27,honor:"팔도 유람"});
  assert.deepEqual([r.json.badge,r.json.honor],[stepAt(2),"감귤 마스터"],"프로필 요청으로 자격을 건너뛸 수 없다");
  assert.deepEqual([(await wear(A,null,null)).json.badge,(await me(A)).honor],[null,null]);
});
test("MySQL: 고른 휘장과 칭호를 회원의 추가 정보에 담는다",async()=>{
  const sent=[],c={execute:async(sql,args)=>{sent.push([sql,args]);return [[]];}};
  await members.members.save(c,"m1",{id:"m1",loginId:"m1",nickname:"m",role:"member",status:"active",badge:4,honor:"감귤 마스터"},{});
  const [,args]=sent.find(([sql])=>sql.includes("app_record"));
  assert.deepEqual(JSON.parse(args[1]),{badge:4,honor:"감귤 마스터"});
});
const user={id:"u",nickname:"나들이",badge:null,honor:null};
const box=(props={})=>{
  const c=live(new Showcase({user,updated:u=>c.got.push(u),...props}));
  c.got=[];c.shut=0;c.box={showModal(){},close(){c.shut++;c.closed();}};
  return c;
};
const reply=(status,body)=>Response.json(body,{status});
const gamja=PROVINCES[1].keys;
test("창: 받은 것만 고를 수 있고, 미리보기는 고르는 즉시, 이름 옆은 저장한 뒤에 바뀐다",async()=>{
  const sent=[];
  globalThis.fetch=async(url,o={})=>{sent.push([url,o.body&&JSON.parse(o.body)]);return url.endsWith("areas")?reply(200,gamja):reply(200,{...user,badge:9,honor:"감자 대장군"});};
  const c=box();c.open();await new Promise(ok=>setImmediate(ok));await new Promise(ok=>setImmediate(ok));
  const items=()=>nodes(c.render()).filter(n=>n.type?.name==="Choice");
  assert.equal(items().length,11);
  assert.deepEqual(items().slice(1).map(x=>!x.props.locked),RANKS.map((r,i)=>bestStep(i,gamja.length)>=0));
  items()[4].props.pick();
  assert.equal(c.state.badge,bestStep(3,gamja.length));
  assert.ok(nodes(c.look()).some(n=>n.type===Portrait&&n.props.user.badge===c.state.badge));
  c.setState({tab:"honor"});
  assert.equal(items().length,8);
  assert.deepEqual(items().filter(x=>!x.props.locked).length,2,"표시 안 함과 감자 대장군");
  items()[1].props.pick();assert.equal(c.state.honor,"감자 대장군");
  assert.equal(c.got.length,0);
  await c.save();
  assert.deepEqual(sent.at(-1),["/api/showcase",{badge:3,honor:"감자 대장군"}]);
  assert.equal(c.got.length,1);assert.equal(c.shut,1);
});
test("창: 저장에 실패하면 닫지 않고 이유를 보여 주며 이름 옆을 바꾸지 않는다",async()=>{
  globalThis.fetch=async url=>url.endsWith("areas")?reply(200,gamja):reply(503,{error:"저장하지 못했어요. 잠시 후 다시 시도해 주세요."});
  const c=box();await c.load();c.setState({badge:0});await c.save();
  assert.equal(c.got.length,0);assert.equal(c.shut,0);assert.equal(c.state.busy,false);
  assert.match(words(c.render()),/저장하지 못했어요/);
});
test("창: 조각을 읽지 못하면 0개로 보이지 않고 저장도 막는다",async()=>{
  let sent=0;globalThis.fetch=async()=>{sent++;throw Error("offline");};
  const c=box();await c.load();
  assert.match(words(c.render()),/조각을 불러오지 못했어요/);
  await c.save();assert.equal(sent,1);
});
test("창: 닫았다 다시 열면 앞의 늦은 답은 버린다",async()=>{
  const wait=[];globalThis.fetch=()=>new Promise(ok=>wait.push(ok));
  const c=box(),old=c.load();c.closed();const now=c.load();
  wait[1](reply(200,gamja));await now;
  wait[0](reply(200,[]));await old;
  assert.equal(c.state.keys.length,gamja.length);
});
test("창: 저장하는 동안 두 번 눌러도 한 번만 보내고, 창을 닫았어도 저장된 값은 이름 옆에 쓴다",async()=>{
  const wait=[];globalThis.fetch=async url=>url.endsWith("areas")?reply(200,gamja):new Promise(ok=>wait.push(ok));
  const c=box();await c.load();c.setState({badge:0});
  const one=c.save(),two=c.save();c.box.close();const shut=c.shut;
  assert.equal(wait.length,1);wait[0](reply(200,{...user,badge:2}));await one;await two;
  assert.equal(c.got.length,1);assert.equal(c.shut,shut,"이미 닫은 창을 다시 닫지 않는다");
});
test("이름 옆: 고르지 않았거나 모르는 값이면 아무것도 더하지 않는다",()=>{
  assert.equal(Names({user}),null);assert.equal(Names({user:{badge:99,honor:"없음"}}),null);
  const shown=Names({user:{badge:stepAt(18),honor:"팔도 유람"}});
  assert.match(words(shown),/선비 2급팔도 유람/);
  assert.ok(nodes(Portrait({user:{badge:0}})).some(n=>n.props.className==="rim"));
  assert.ok(!nodes(Portrait({user})).some(n=>n.props.className==="rim"));
  assert.match(readFileSync("apps/web/src/features/reviews.js","utf8"),/h\(Names, \{ user: x \}\)/);
});
test("휘장과 칭호를 저장해도 인증 번호와 정지 표시가 함께 남는다",async()=>{
  const {members}=await import("../apps/api/src/infrastructure/tables/members.js");
  let kept;
  const c={execute:async(sql,values)=>{if(sql.startsWith("INSERT INTO app_record"))kept=JSON.parse(values[1]);return [[]];}};
  const before={id:"a",loginId:"a",status:"active",role:"member",auth:3,blocked:{at:"2026-12-30T00:00:00.000Z",by:"boss",reason:"확인"}};
  await members.save(c,"a",{...before,badge:1,honor:"감귤 마스터"},before);
  assert.deepEqual(kept,{auth:3,blocked:before.blocked,badge:1,honor:"감귤 마스터"});
  await members.save(c,"a",{...before,badge:1,honor:"감귤 마스터",auth:4,blocked:undefined},before);
  assert.deepEqual(kept,{auth:4,badge:1,honor:"감귤 마스터"});
});

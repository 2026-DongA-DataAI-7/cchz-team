// v4.9.11 서버 확인. 실제 메모리 서버에 요청을 보낸다: 비밀번호, 마케팅 동의, 알림 횟수 제한, 닉네임 6개월, 태그 집계 주소.
import "./fixture-env.js";
import {signupBody,verifyBody,account} from "./setup.js";
import test,{mock} from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
const {handler}=await import("../apps/api/src/server.js");
const {reopens,nicknameNext}=await import("../apps/api/src/modules/identity/nickname.js");
const {popularity}=await import("../apps/api/src/modules/tags/popularity.js");
const {tagOrder,change,adminTags,publicTags}=await import("../apps/api/src/modules/tags/index.js");
const {inbox,send}=await import("../apps/api/src/modules/notifications/events.js");
const {preferences}=await import("../apps/api/src/modules/activity/preferences.js");
const server=http.createServer(handler);await new Promise(ok=>server.listen(0,"127.0.0.1",ok));server.unref();
const port=server.address().port,host="127.0.0.1:"+port;
const raw=(path,body,cookie="",headers={},method=body===undefined?"GET":"POST")=>new Promise((ok,no)=>{
  const r=http.request({host:"127.0.0.1",port,path:"/api/"+path,method,headers:{"Content-Type":"application/json",cookie,...headers}},x=>{let s="";x.on("data",d=>s+=d);
    x.on("end",()=>ok({status:x.statusCode,cookies:x.headers["set-cookie"]||[],text:s,body:JSON.parse(s)}));});
  r.on("error",no);r.end(body===undefined?undefined:JSON.stringify(body));
});
const login=async(id,password,area)=>{const r=await raw("login",{id,password,area});return {...r,cookie:r.cookies[0]?.split(";")[0]};};
// 가입 요청에도 접속 주소별 1분 15번 제한이 있어 시험용 시계를 1분씩 옮긴다.
mock.timers.enable({apis:["Date"],now:Date.parse("2026-12-28T03:00:00Z")});
const minute=()=>mock.timers.setTime(Date.now()+61000);
let serial=0;
async function join(id,more={}){
  minute();
  const u=await signupBody("http://"+host+"/api/",{id,password:"Before4911",nickname:id,email:id+"@example.test",terms:true,privacy:true,...more});
  const r=await raw("register",u);assert.equal(r.status,201,r.text);
  await raw("verify",verifyBody(r.body,u.password));
  if(u.kind==="partner"){
    const admin=await login(account.id,account.password,"admin");
    assert.equal((await raw("admin/decision",{id:r.body.request,action:"approve"},admin.cookie)).status,200);
  }
  const device=r.cookies[0].split(";")[0],l=await login(id,u.password);
  return {id,email:u.email,device,cookie:l.cookie,user:l.body};
}
const partner=()=>({kind:"partner",company:"공방"+ ++serial,representative:"시연",opened:"2021-01-01",address:"경주",sector:"공방",number:String(1234500000+serial)});
const SAME="현재 비밀번호와 다른 비밀번호를 입력해 주세요.";

test("비밀번호 변경: 같은 비밀번호는 거절하고 비밀번호와 로그인을 그대로 둔다",async()=>{
  const m=await join("samepw"),other=await login(m.id,"Before4911");
  const no=await raw("profile",{current:"Before4911",password:"Before4911"},m.cookie);
  assert.deepEqual([no.status,no.body.error],[400,SAME]);
  assert.ok((await raw("me",undefined,m.cookie)).body.user);
  assert.ok((await raw("me",undefined,other.cookie)).body.user,"다른 기기의 로그인도 그대로다");
  assert.equal((await login(m.id,"Before4911")).status,200);
  assert.equal((await raw("profile",{current:"wrong4911",password:"Before4911"},m.cookie)).body.error,"현재 비밀번호를 확인하세요.");
  assert.equal((await raw("profile",{current:"Before4911",password:"After4911"},m.cookie)).status,200);
  assert.equal((await login(m.id,"After4911")).status,200);
  assert.equal((await login(m.id,"Before4911")).status,401);
  assert.equal((await raw("me",undefined,other.cookie)).body.user,null,"정상 변경은 다른 기기를 로그아웃한다");
});
test("비밀번호 찾기: 같은 비밀번호는 거절하고, 다른 비밀번호는 같은 인증으로 이어서 바꾼다",async()=>{
  const m=await join("findpw");
  const {token,demoCode:code}=(await raw("recovery/request",{kind:"password",id:m.id,email:m.email},m.device)).body;
  const no=await raw("recovery/finish",{token,code,password:"Before4911"},m.device);
  assert.deepEqual([no.status,no.body.error],[400,SAME]);
  assert.ok((await raw("me",undefined,m.cookie)).body.user);
  assert.equal((await login(m.id,"Before4911")).status,200);
  assert.notEqual((await raw("recovery/finish",{token,code:"000000",password:"Before4911"},m.device)).body.error,SAME,"인증번호가 틀리면 같은 비밀번호인지 알리지 않는다");
  assert.equal((await raw("recovery/finish",{token,code,password:"After4911"},m.device)).status,200);
  assert.equal((await login(m.id,"After4911")).status,200);
  assert.equal((await raw("me",undefined,m.cookie)).body.user,null);
});
test("마케팅: 기록이 없으면 날짜가 없고, 철회와 재동의는 새 날짜로 남는다",async()=>{
  const m=await join("market"),set=marketing=>raw("switches",{marketing},m.cookie).then(r=>r.body.marketing);
  assert.deepEqual(m.user.marketing,{on:false,at:null});
  const first=await set(true);assert.equal(first.on,true);
  minute();assert.deepEqual(await set(true),first,"이미 켜져 있으면 날짜를 바꾸지 않는다");
  minute();const off=await set(false);assert.equal(off.on,false);assert.ok(off.at>first.at);
  minute();const again=await set(true);assert.equal(again.on,true);assert.ok(again.at>off.at);
  assert.equal((await raw("switches",{marketing:"yes"},m.cookie)).status,400);
  assert.equal((await preferences(m.user.id)).enabled,false,"맞춤 추천 동의는 바뀌지 않는다");
  const yes=await join("market2",{marketing:true});
  assert.equal(yes.user.marketing.on,true);assert.ok(yes.user.marketing.at);
  assert.equal((await raw("profile",{withdraw:true},yes.cookie)).body.marketing.on,false,"예전 화면의 철회도 적용된다");
});
test("마케팅: 꺼도 이벤트 알림의 저장된 선택은 남고, 꺼진 동안에는 보내지 않는다",async()=>{
  const m=await join("promo"),set=b=>raw("switches",b,m.cookie).then(r=>r.body);
  const got=()=>inbox(m.user.id).length;
  await set({marketing:true,alertSettings:{promo:true}});send(m.user.id,"promo","a","행사",{});assert.equal(got(),1);
  assert.equal((await set({marketing:false})).alertSettings.promo,true);
  send(m.user.id,"promo","b","행사",{});assert.equal(got(),1);
  send(m.user.id,"booking","c","예약",{});assert.equal(got(),2,"예약 알림은 그대로 온다");
  assert.equal((await set({marketing:true})).alertSettings.promo,true);
});
test("알림: 회원과 사업자의 모든 스위치를 켜고 끌 수 있고, 비밀번호 요청 제한에 걸리지 않는다",async()=>{
  const kinds={member:["all","order","booking","cancel","schedule","review","reply","recommend","promo"],
    partner:["all","order","booking","cancel","schedule","pending","review","inquiry","approval","reply"]};
  const a=await join("alerta"),b=await join("alertb",partner());assert.equal(b.user.role,"partner");
  minute();
  for(const m of [a,b])for(const k of kinds[m.user.role])for(const on of [false,true]){
    const r=await raw("switches",{alertSettings:{[k]:on}},m.cookie);
    assert.deepEqual([r.status,r.body.alertSettings[k]],[200,on],m.id+" "+k);
  }
});
test("알림: 계정마다 1분 120번이고, 비밀번호 요청의 1분 15번은 그대로다",async()=>{
  const a=await join("limita"),b=await join("limitb");minute();
  for(let i=0;i<120;i++)assert.equal((await raw("switches",{alertSettings:{all:i%2===0}},a.cookie)).status,200);
  assert.equal((await raw("switches",{alertSettings:{all:true}},a.cookie)).status,429);
  assert.equal((await raw("switches",{alertSettings:{all:true}},b.cookie)).status,200,"같은 PC의 다른 계정은 막히지 않는다");
  for(let i=0;i<15;i++)assert.equal((await raw("profile",{current:"wrong4911",password:"After4911"},a.cookie)).status,400);
  assert.equal((await raw("profile",{current:"wrong4911",password:"After4911"},a.cookie)).status,429);
  assert.equal((await raw("switches",{alertSettings:{all:true}})).status,401);
});
test("닉네임: 6개월 계산은 한국 날짜이고 월말은 그달의 마지막 날로 한다",()=>{
  const day=at=>new Date(Date.parse(reopens(at))+9*3600000).toISOString();
  assert.equal(day("2026-12-28T03:00:00Z"),"2027-06-28T00:00:00.000Z");
  assert.equal(day("2026-12-28T15:00:00Z"),"2027-06-29T00:00:00.000Z","한국은 이미 29일이다");
  assert.equal(day("2026-08-31T03:00:00Z"),"2027-02-28T00:00:00.000Z");
  assert.equal(day("2027-08-31T03:00:00Z"),"2028-02-29T00:00:00.000Z");
  for(const role of ["admin","root"])assert.equal(nicknameNext({role,nicknameAt:new Date().toISOString()}),null);
});
test("닉네임: 첫 변경은 바로 되고 6개월 직전까지 막히며 지나면 다시 된다",async()=>{
  for(const m of [await join("nick"),await join("nickshop",partner())]){
    const start=Date.now(),save=async(nickname,more={})=>{const {cookie}=await login(m.id,"Before4911");return raw("profile",{nickname,...more},cookie);};
    assert.equal(m.user.nicknameNext,null);
    assert.equal((await save(" "+m.id+" ")).body.nicknameNext,null,"같은 닉네임은 세지 않는다");
    assert.equal((await save("실패"+m.id,{current:"wrong4911",password:"After4911"})).status,400);
    const kept=(await login(m.id,"Before4911")).body;assert.deepEqual([kept.nickname,kept.nicknameNext],[m.id,null],"실패한 저장은 적용하지도 세지도 않는다");
    minute();
    const one=await save("하나"+m.id),next=Date.parse(one.body.nicknameNext);
    assert.equal(one.status,200);assert.equal(one.body.nicknameNext,"2027-06-27T15:00:00.000Z");
    mock.timers.setTime(next-1000);
    const no=await save("둘"+m.id);assert.deepEqual([no.status,no.body.error],[409,"2027년 6월 28일부터 바꿀 수 있어요."]);
    assert.equal((await save("하나"+m.id)).status,200,"막힌 동안에도 같은 닉네임 저장은 오류가 아니다");
    mock.timers.setTime(next);
    assert.equal((await save("둘"+m.id)).body.nickname,"둘"+m.id);
    mock.timers.setTime(start);
  }
});
test("태그 집계 주소: 하루 한 번만 세고 횟수를 알리지 않는다",async()=>{
  minute();
  const [tag,other]=tagOrder(),total=id=>popularity.state().totals.get(id)||0,base=total(tag);
  const one=await raw("tags/select",{id:tag});
  assert.deepEqual(one.body,{ok:true});
  const cookie=one.cookies[0];assert.match(cookie,/^nadeuri_tag=[0-9a-f]{32}; Path=\/api\/tags; HttpOnly; SameSite=Strict; Max-Age=\d+$/);
  assert.ok(Number(cookie.match(/Max-Age=(\d+)/)[1])<=86400);
  const guest=cookie.split(";")[0];
  for(let i=0;i<4;i++)assert.deepEqual((await raw("tags/select",{id:tag},guest)).body,{ok:true});
  assert.equal(total(tag),base+1);
  const m=await join("tagger");
  for(let i=0;i<2;i++)assert.equal((await raw("tags/select",{id:tag},m.cookie)).cookies.length,0);
  assert.equal(total(tag),base+2,"회원은 계정으로 센다");
  // 두 탭: A 화면에서 고른 태그가 기다리는 동안 다른 탭에서 다른 계정으로 로그인하거나 로그아웃했다.
  const screen={"X-Member":"account-a"},before=total(other);
  for(const now of [m.cookie,guest,""]){
    const late=await raw("tags/select",{id:other},now,screen);
    assert.deepEqual([late.status,late.body,late.cookies.length],[200,{ok:true},0]);
  }
  assert.equal(total(other),before,"계정이 다른 화면의 선택은 비회원으로도 세지 않는다");
  assert.equal((await raw("tags/select",{id:tag},m.cookie,{"X-Member":m.user.id})).status,200);
  // 다른 사이트에서 온 요청
  for(const h of [{"Sec-Fetch-Site":"cross-site"},{Origin:"https://evil.example"}])
    assert.equal((await raw("tags/select",{id:other},guest,h)).status,403);
  assert.equal(total(other),0);
  minute();
  for(const id of [999999,"1",null,[tag]])assert.deepEqual((await raw("tags/select",{id},guest)).body,{ok:true});
  assert.equal(popularity.state().totals.size,1,"등록되지 않은 태그는 세지 않는다");
  const id=tagOrder().at(-1);
  change({action:"toggle",id,active:false,revision:adminTags().revision});
  await raw("tags/select",{id},guest);assert.equal(total(id),0,"비활성 태그는 세지 않는다");
  change({action:"toggle",id,active:true,revision:adminTags().revision});
});
test("태그 집계: 공개 API에는 순서만 있고 횟수는 관리자만 본다",async()=>{
  const open=(await raw("tags")).body,m=await join("viewer"),shop=await join("viewshop",partner());
  assert.deepEqual(Object.keys(open).sort(),["contentVersion","groups","popular","questions","regionGroup","relations","revision","tags"]);
  assert.ok(open.popular.every(Number.isInteger));
  assert.deepEqual(open.popular,publicTags().popular);
  for(const c of ["",m.cookie,shop.cookie])assert.equal((await raw("admin/tags/popularity",undefined,c)).status,403);
  const admin=await login(account.id,account.password,"admin"),r=await raw("admin/tags/popularity",undefined,admin.cookie);
  assert.equal(r.status,200);assert.equal(r.body.sample,false);
  assert.deepEqual(Object.keys(r.body.rows[0]).sort(),["active","id","name","rank","recent","suspicious","today","total"]);
});

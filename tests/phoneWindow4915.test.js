// 리뷰 휴대폰 인증을 새 창에서 받는 흐름. 창과 서버 응답은 흉내 낸다.
import test from "node:test";
import assert from "node:assert/strict";
import {get} from "node:http";
import {live,nodes,settle,words} from "./planner-env.js";
const {openPhoneWindow}=await import("../apps/web/src/features/phoneCheck.js");
const {Reviews}=await import("../apps/web/src/features/reviews.js");
const {MemberApp}=await import("../apps/web/src/app/memberApp.js");
const {createServer}=await import("../apps/api/src/server.js");
const {enter}=await import("../apps/web/src/shared/ui.js");
function browser(t,blocked=false){
  const opened=[],{open}=globalThis.window;t.after(()=>{globalThis.window.open=open;});
  t.mock.timers.enable({apis:["setInterval"]});
  globalThis.window.open=(url,name,size)=>{if(blocked)return null;const w={url,name,size,closed:false,focus(){w.focused=true;}};opened.push(w);return w;};
  return opened;
}
test("작은 새 창을 열고 닫히면 한 번만 알린다",t=>{
  const opened=browser(t);let count=0;
  const stop=openPhoneWindow("회원/1",()=>++count),[w]=opened;
  assert.equal(w.url,"/phone#"+encodeURIComponent("회원/1"));assert.match(w.size,/^popup,width=460,height=/);assert.ok(w.focused);
  t.mock.timers.tick(2000);assert.equal(count,0);
  w.closed=true;t.mock.timers.tick(2000);assert.equal(count,1);
  openPhoneWindow("a",()=>++count)();opened[1].closed=true;t.mock.timers.tick(2000);assert.equal(count,1,"그만두면 알리지 않는다");
  stop();
});
test("리뷰 칸에는 버튼만 있고, 막힌 창은 안내하고, 인증한 뒤 작성 칸으로 간다",async t=>{
  const opened=browser(t),user={id:"u",role:"member",phoneVerified:false};let result=false,focused=0;
  const r=live(new Reviews({place:"a",user,checkPhone:async()=>{if(result instanceof Error)throw result;return result;}}));r.componentDidUpdate=undefined;
  r.editor={querySelector:()=>({focus:()=>++focused})};
  const all=nodes(r.render()),go=all.find(x=>x.type==="button"&&words(x)==="리뷰 쓰기");
  assert.ok(go);assert.ok(!all.some(x=>x.type==="textarea"||x.type==="input"));
  const close=async()=>{opened.at(-1).closed=true;t.mock.timers.tick(500);await settle();};
  r.verifyPhone();await close();assert.equal(focused,0,"닫기만 하면 그대로다");
  r.verifyPhone();r.verifyPhone();result=true;await close();assert.equal(focused,1);
  result=Error("연결 실패");r.verifyPhone();await close();assert.match(words(r.render()),/연결 실패/);
  r.verifyPhone();r.componentWillUnmount();await close();assert.equal(focused,1);
  globalThis.window.open=()=>null;r.verifyPhone();assert.match(words(r.render()),/팝업 차단을 풀고/);
});
test("인증 결과는 서버에 물어서 정하고, 바뀐 계정의 답은 쓰지 않는다",async t=>{
  const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;});
  let answer;globalThis.fetch=async()=>Response.json({user:answer});
  const app=live(new MemberApp({}));app.state={user:{id:"u",nickname:"그대로"}};enter("u");
  answer={id:"u",phoneVerified:false};assert.equal(await app.checkPhone(),false);assert.ok(!app.state.user.phoneVerified);
  answer={id:"다른 회원",phoneVerified:true};await assert.rejects(app.checkPhone(),/로그인 계정이 바뀌었습니다/);
  answer=null;await assert.rejects(app.checkPhone(),/로그인 계정이 바뀌었습니다/);
  answer={id:"u",phoneVerified:true};const late=app.checkPhone();enter("v");assert.equal(await late,false);assert.ok(!app.state.user.phoneVerified);
  enter("u");assert.equal(await app.checkPhone(),true);assert.equal(app.state.user.phoneVerified,true);assert.equal(app.state.user.nickname,"그대로");
});
test("/phone은 인증 창만 불러온다",async t=>{
  const server=createServer();await new Promise(ok=>server.listen(0,"127.0.0.1",ok));t.after(()=>server.close());
  // 가짜 브라우저의 fetch를 거치지 않고 실제로 요청한다.
  const {status,headers,text}=await new Promise((ok,no)=>get("http://127.0.0.1:"+server.address().port+"/phone",r=>{let text="";r.setEncoding("utf8").on("data",x=>{text+=x;}).on("end",()=>ok({status:r.statusCode,headers:r.headers,text}));}).on("error",no));
  assert.equal(status,200);assert.match(headers["cache-control"],/no-store/);
  assert.match(text,/src\/app\/phoneWindow\.js/);assert.doesNotMatch(text,/src\/app\/main\.js/);
});

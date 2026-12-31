// 검색이 실패했을 때: 영어 오류나 "0개" 대신 이유와 다시 시도 버튼을 보여 주는지 확인한다.
import {live,nodes,words,settle} from "./planner-env.js";
import test,{beforeEach} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const UNREACHED="연결하지 못했어요. 인터넷을 확인하고 다시 시도해 주세요.",UNREAD="응답을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.";
let tree,urls=[],reloads=0;globalThis.ReactDOM={render:v=>{tree=v;}};
Object.assign(globalThis,{location:{hash:"",pathname:"/",href:"/",reload:()=>{reloads++;}},innerWidth:1440,scrollY:0,matchMedia:()=>({matches:true})});
Object.assign(globalThis.document,{documentElement:{},getElementById:()=>({scrollIntoView(){}}),querySelector:()=>null});
Object.assign(globalThis.window,{dispatchEvent(){},scrollTo(){}});
globalThis.history={state:null,replaceState(s){this.state=s;},pushState(s,_,url){this.state=s;urls.push(url);}};
await import("../apps/web/src/app/main.js");
const {api}=await import("../apps/web/src/shared/ui.js");
const {searchPage}=await import("../apps/web/src/app/searchPage.js");
const {pageBody}=await import("../apps/web/src/app/pages.js");
const {restore}=await import("../apps/web/src/app/history.js");

const spot=id=>({id,name:"이름"+id,group:"관광지",category:"관광지",region:"경주",regionKeys:["경주"],tags:[],lat:36,lng:127});
const conditions={tags:[],region:"전체",category:"전체",visit:"전체",exclusions:[]};
const found=(...ids)=>Response.json({conditions,results:ids.map(spot)});
const offline=()=>{throw new TypeError("Failed to fetch");};
const answer=reply=>{globalThis.fetch=async(...a)=>reply(...a);};
const app=state=>{const a=live(new tree.type({}));Object.assign(a.state,{page:"explore",meta:{tagRegistry:{tags:[],groups:[]}},items:[spot("a"),spot("b")]},state);return a;};
const seen=a=>words(searchPage(a)),again=page=>nodes(page).find(n=>n.type==="button"&&words(n)==="다시 시도");
const ids=a=>a.state.results?.results.map(p=>p.id);
beforeEach(()=>{urls=[];reloads=0;globalThis.history.state=null;});

test("api: 연결 실패, 읽을 수 없는 답, 이유 없는 오류를 쉬운 문구로 바꾸고 상태 번호는 지킨다",async()=>{
  const why=()=>api("search",{}).then(()=>assert.fail("성공하면 안 된다"),e=>[e.message,e.status]);
  answer(offline);assert.deepEqual(await why(),[UNREACHED,undefined]);
  answer(()=>new Response("<html>Bad Gateway</html>",{status:502}));assert.deepEqual(await why(),[UNREAD,502]);
  answer(()=>new Response("",{status:200}));assert.deepEqual(await why(),[UNREAD,200]);
  for(const body of [{},null]){answer(()=>Response.json(body,{status:500}));assert.deepEqual(await why(),[UNREAD,500]);}
  answer(()=>Response.json({error:"요청이 많아요."},{status:429}));assert.deepEqual(await why(),["요청이 많아요.",429],"서버가 준 이유는 그대로 쓴다");
});
test("검색 실패: 0개라고 하지 않고 이유와 다시 시도를 보여 주며, 다시 누르면 결과가 나온다",async()=>{
  for(const [reply,text] of [[offline,UNREACHED],[()=>new Response("<html>",{status:502}),UNREAD]]){
    const a=app();answer(reply);await a.run(false);
    assert.ok(seen(a).includes(text));assert.doesNotMatch(seen(a),/검색 결과|Failed|Unexpected/);assert.equal(a.state.busy,false);
    assert.equal(nodes(searchPage(a)).filter(n=>n.props.role==="alert").length,1);
    assert.ok(!nodes(a.render()).some(n=>n.props.className==="notice"),"같은 안내를 위에 또 띄우지 않는다");
    answer(()=>found("a","b"));again(searchPage(a)).props.onClick();await settle();await settle();
    assert.match(seen(a),/검색 결과 2개/);assert.equal(again(searchPage(a)),undefined);
  }
});
test("정말 결과가 없으면 전처럼 없다고 알린다",async()=>{
  const a=app();answer(()=>found());await a.run(false);
  assert.match(seen(a),/검색 결과 0개/);assert.match(seen(a),/검색 결과가 없어요/);assert.equal(again(searchPage(a)),undefined);
});
test("다른 화면에서 찾다 실패해도 검색 주소를 한 번만 남겨 뒤로 가면 보던 화면이다",async()=>{
  const a=app({page:"home"});answer(offline);await a.run(true,{q:"한옥"});
  assert.deepEqual(urls,["/#search"]);assert.equal(a.state.page,"search");
  answer(()=>found("a"));await a.run(false);
  assert.deepEqual(urls,["/#search"],"다시 시도는 방문 기록을 늘리지 않는다");assert.equal(history.state.nadeuri.q,"한옥");
});
test("늦게 온 실패는 새 검색의 결과를 지우지 않고, 늦게 온 성공은 새 실패를 가리지 않는다",async()=>{
  const waits=[];globalThis.fetch=()=>new Promise((ok,no)=>waits.push({ok,no}));
  const a=app(),one=a.run(false,{region:"경주"}),two=a.run(false,{region:"서울"});await settle();
  waits[1].ok(found("b"));await two;waits[0].no(new TypeError("Failed to fetch"));await one;
  assert.deepEqual(ids(a),["b"]);assert.equal(a.state.failed,"");
  const three=a.run(false,{region:"경주"}),four=a.run(false,{region:"서울"});await settle();
  waits[3].no(new TypeError("Failed to fetch"));await four;waits[2].ok(found("a"));await three;
  assert.equal(a.state.results,null);assert.equal(a.state.failed,UNREACHED);
});
test("뒤에서 다시 읽다 실패하면 보던 결과를 두고 없어진 장소만 뺀다",async()=>{
  const a=app();answer(()=>found("a","b"));await a.run(false);
  a.state.items=[spot("b")];answer(offline);await a.run(false,{},true);
  assert.deepEqual(ids(a),["b"]);assert.match(seen(a),/검색 결과 1개/);assert.equal(again(searchPage(a)),undefined);
  // 이미 실패를 보여 주고 있었으면 그대로 두고, 뒤에서 성공하면 결과로 바꾼다.
  await a.run(false);assert.ok(seen(a).includes(UNREACHED));
  await a.run(false,{},true);assert.ok(seen(a).includes(UNREACHED));assert.doesNotMatch(seen(a),/검색 결과/);
  answer(()=>found("b"));await a.run(false,{},true);assert.match(seen(a),/검색 결과 1개/);
});
test("새로고침이나 뒤로 가기로 검색 화면을 되살리다 실패해도 그 화면에서 다시 시도할 수 있다",async()=>{
  const a=app({page:"home"});history.state={nadeuri:{page:"explore",q:"",manual:true,tags:[],region:"경주",category:"전체",visit:"전체"}};
  a.openSeq=0;answer(offline);await restore(a);
  assert.equal(a.state.page,"explore");assert.equal(a.state.region,"경주");assert.ok(seen(a).includes(UNREACHED));
  answer(()=>found("a"));await restore(a);assert.match(seen(a),/검색 결과 1개/);assert.equal(a.state.failed,"");
});
test("처음에 장소를 받지 못하면 어느 화면에서든 이유와 다시 시도를 보여 준다",async()=>{
  const a=app({meta:null,items:[],unloaded:UNREACHED,error:UNREACHED});
  for(const page of ["home","explore","map","planner"]){
    Object.assign(a.state,{page,error:page==="home"?UNREACHED:""});
    const body=pageBody(a);assert.ok(words(body).includes(UNREACHED),page);again(body).props.onClick();
    assert.ok(!nodes(a.render()).some(n=>n.props.className==="notice"));
  }
  assert.equal(reloads,4);
  a.state.unloaded="";assert.match(words(pageBody(a)),/불러오는 중/);
});
test("서버도 내부 표현 대신 같은 문구로 답하고, 영어와 일본어 번역이 있다",async()=>{
  assert.ok(readFileSync("apps/api/src/server.js","utf8").includes(UNREAD));
  for(const l of ["ko","en","ja"]){
    const d=JSON.parse(readFileSync(`apps/web/src/locales/${l}.json`,"utf8"));
    for(const s of [UNREACHED,UNREAD])assert.ok(l==="ko"?d[s]===s:d[s]&&!/[가-힣]/.test(d[s]),l+s);
  }
});

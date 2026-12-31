// v4.9.11 화면 확인: 안내창, 스위치 저장 순서, 마케팅 동의, 닉네임 안내, 매칭도.
import {live,nodes,words,ui,reset,settle,storage,P} from "./planner-env.js";
import test,{mock} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
let tree;globalThis.ReactDOM={render:v=>{tree=v;}};
Object.assign(globalThis,{location:{hash:"",pathname:"/"},innerWidth:1440,scrollY:0,matchMedia:()=>({matches:true})});
Object.assign(globalThis.document,{documentElement:{},getElementById:()=>({scrollIntoView(){}}),querySelector:()=>null});
Object.assign(globalThis.window,{dispatchEvent(){},scrollTo(){}});globalThis.history={state:null,replaceState(){},pushState(){}};
await import("../apps/web/src/app/main.js");
const {Toast,TOAST_MS}=await import("../apps/web/src/shared/toast.js");
const {follow}=await import("../apps/web/src/shared/consent.js");
const {Switches}=await import("../apps/web/src/features/events.js");
const {Marketing,NicknameForm,marketingText}=await import("../apps/web/src/features/settings.js");
const {withChoices}=await import("../apps/web/src/shared/switches.js");
const {accountPage}=await import("../apps/web/src/app/accountPage.js");
const {Match,matchOf}=await import("../apps/web/src/features/match.js");
const {Card}=await import("../apps/web/src/features/cards.js");
const {orderedByMatch}=await import("../apps/web/src/features/search/model.js");
const {searchPage}=await import("../apps/web/src/app/searchPage.js");
const {countTag}=await import("../apps/web/src/features/search/tagCount.js");
const {enter}=await import("../apps/web/src/shared/ui.js");
const {Sidebar}=await import("../apps/web/src/features/search/sidebar.js");
const {toggled}=await import("../apps/web/src/features/tags.js");
const {Preferences}=await import("../apps/web/src/features/account.js");
const {setLocale,t}=await import("../apps/web/src/shared/locale.js");
const draw=v=>typeof v?.type==="function"&&!v.type.prototype?.render?v.type(v.props):v;
// 함수로 된 부품까지 펼쳐 찾는다.
const all=v=>nodes(v).flatMap(n=>typeof n.type==="function"&&!n.type.prototype?.render?[n,...all(draw(n))]:[n]);
const switchesIn=v=>all(v).filter(n=>n.props.role==="switch");

// 서버 흉내. hold를 켜면 답을 직접 풀어 준다.
let server,sent,held,hold,lost;
const member={id:"m",role:"member",nickname:"나들",nicknameNext:null};
const reply=v=>Response.json(structuredClone(v));
globalThis.fetch=async(url,o={})=>{
  if(url.endsWith("/me"))return reply({user:server});
  if(url.endsWith("/search")){
    const {tags}=JSON.parse(o.body),active=tags.filter(x=>x!=="비활성");
    if(hold)await new Promise(ok=>held.push(ok));
    return reply({conditions:{tags:active,exclusions:[],region:"전체",category:JSON.parse(o.body).category||"전체",visit:"전체"},
      results:[{...place(active.length?100:null,active),region:"경주",category:"숙소"}]});
  }
  if(url.endsWith("/tags/select")){
    sent.push({...JSON.parse(o.body),member:o.headers["X-Member"]});
    if(hold&&await new Promise(ok=>held.push(ok)))throw Error("offline");
    return reply({ok:true});
  }
  if(!url.endsWith("/switches"))return reply([]);
  const b=JSON.parse(o.body);sent.push(b);
  let fail=false;
  if(hold)fail=await new Promise(ok=>held.push(ok));
  if(fail)return Response.json({error:"잠시 후 다시 시도해 주세요."},{status:503});
  Object.assign(server.alertSettings,b.alertSettings);
  if(b.marketing!==undefined)server.marketing={on:b.marketing,at:"2026-12-28T03:00:00Z"};
  if(lost)throw Error("offline");
  return reply(server);
};
const release=async(fail=false)=>{held.shift()(fail);await settle();};
function open(more={}){
  reset();sent=[];held=[];hold=false;lost=false;
  server={...member,alertSettings:{},marketing:{on:false,at:null},...more};
  const a=live(new tree.type({}));a.remember=()=>{};a.said=[];a.notify=(text,type)=>a.said.push([text,type]);
  Object.assign(a.state,{user:structuredClone(server),page:"account",accountTab:"security"});follow(a.state.user);return a;
}
const seen=a=>withChoices(a.state.user,a.state.choosing);

test("안내창: 유형은 부르는 쪽이 정하고 5초 뒤 사라진다",()=>{
  mock.timers.enable({apis:["setTimeout"]});
  try{
    const a=live(new tree.type({}));
    a.notify("저장하지 못했어요. 오류","info");
    assert.equal(a.state.toastType,"info","문구로 유형을 추측하지 않는다");
    mock.timers.tick(3000);a.notify("일정에 담았어요.","warn");
    mock.timers.tick(4999);assert.equal(a.state.toast,"일정에 담았어요.");
    mock.timers.tick(1);assert.equal(a.state.toast,"");assert.equal(TOAST_MS,5000);
  }finally{mock.timers.reset();}
  const warn=Toast({text:"가",type:"warn"}),info=Toast({text:"가",type:"info"});
  assert.equal(warn.props.className,"toast warn on");assert.ok(all(warn).some(n=>n.props["data-icon"]==="alert-triangle"));
  assert.equal(info.props.className,"toast on");assert.ok(!all(info).some(n=>n.type==="svg"));
});
test("안내창: 모든 호출이 유형을 함께 넘긴다",()=>{
  const dir="apps/web/src/",calls=readdirSync(dir,{recursive:true}).filter(f=>f.endsWith(".js")&&!f.endsWith("planSync.js"))
    .flatMap(f=>readFileSync(dir+f,"utf8").split("\n").filter(l=>/\.notify\(/.test(l)));
  assert.ok(calls.length>=14);
  for(const line of calls)assert.match(line,/, ?("info"|"warn"|type)\)/,line);
});
test("스위치: 바로 움직이고, 저장에 실패하면 되돌리고 경고한다",async()=>{
  const a=open();hold=true;a.flip({order:false});await settle();
  assert.equal(seen(a).alertSettings.order,false);assert.equal(a.state.user.alertSettings.order,undefined);
  await release(true);
  assert.equal(seen(a).alertSettings.order,undefined);assert.deepEqual(a.said,[["잠시 후 다시 시도해 주세요.","warn"]]);
});
test("스위치: 빠르게 여러 번 누르면 한 번에 한 요청만 보내고 마지막 선택으로 끝난다",async()=>{
  const a=open();hold=true;
  for(const on of [false,true,false,true,false])a.flip({order:on});
  await settle();assert.equal(sent.length,1);assert.equal(seen(a).alertSettings.order,false);
  a.flip({review:false});await release();assert.equal(sent.length,2);
  assert.deepEqual(sent[1],{alertSettings:{order:false,review:false}});
  assert.equal(seen(a).alertSettings.order,false);await release();
  assert.deepEqual([server.alertSettings,seen(a).alertSettings],[{order:false,review:false},{order:false,review:false}]);
});
test("스위치: 앞 요청이 실패해도 그 뒤의 선택은 저장되고, 덮인 실패는 알리지 않는다",async()=>{
  const a=open();hold=true;a.flip({order:false});await settle();a.flip({order:true});
  await release(true);assert.equal(seen(a).alertSettings.order,true);assert.deepEqual(a.said,[]);
  await release();assert.equal(server.alertSettings.order,true);assert.equal(seen(a).alertSettings.order,true);
});
test("스위치: 저장은 됐는데 답만 사라졌으면 서버의 값을 다시 읽는다",async()=>{
  const a=open();lost=true;await a.flip({order:false});
  assert.equal(server.alertSettings.order,false);assert.equal(seen(a).alertSettings.order,false);assert.equal(a.said[0][1],"warn");
});
test("스위치: 로그아웃하면 남은 선택을 보내지 않고 늦은 답도 쓰지 않는다",async()=>{
  const a=open();hold=true;a.flip({order:false});await settle();a.flip({review:false});
  a.signedOut();await release();
  assert.equal(sent.length,1);assert.equal(a.state.user,null);assert.deepEqual(a.state.choosing,{});
});
test("스위치: 늦게 온 프로필 답이 최신 선택을 옛 값으로 덮지 않는다",async()=>{
  const a=open(),old=structuredClone(a.state.user);await a.flip({order:false});
  accountPage(a).props.updated({...old,nickname:"새이름"});
  assert.equal(a.state.user.nickname,"새이름");assert.equal(a.state.user.alertSettings.order,false);
});
test("알림: 전체를 끄면 아래가 모두 꺼지고, 다시 켜면 저장된 선택이 돌아온다",async()=>{
  const a=open({alertSettings:{review:false},marketing:{on:true,at:"2026-12-01T00:00:00Z"}});
  const view=()=>switchesIn(Switches({user:seen(a),flip:p=>a.flip(p)}));
  view()[0].props.onChange({target:{checked:false}});await settle();
  assert.ok(view().every(n=>!n.props.checked));assert.ok(view().slice(1).every(n=>n.props.disabled));
  assert.deepEqual(sent,[{alertSettings:{all:false}}]);
  view()[0].props.onChange({target:{checked:true}});await settle();
  assert.deepEqual(view().map(n=>n.props.checked),[true,true,true,true,true,false,true,false,false]);
});
test("알림: 마케팅 동의가 꺼져 있으면 이벤트 알림은 꺼져 보이고 저장된 선택은 그대로다",()=>{
  const flags={promo:true},view=on=>switchesIn(Switches({user:{role:"member",alertSettings:flags,marketing:{on}},flip(){}})).at(-1).props;
  assert.deepEqual([view(false).checked,view(false).disabled],[false,true]);
  assert.deepEqual([view(true).checked,view(true).disabled],[true,false]);assert.deepEqual(flags,{promo:true});
});
test("마케팅: 확인한 뒤에만 꺼지고, 다시 켤 때는 묻지 않는다",async()=>{
  const a=open({marketing:{on:true,at:"2026-12-01T00:00:00Z"}});
  const press=on=>switchesIn(Marketing({user:seen(a),flip:p=>a.flip(p)}))[0].props.onChange({target:{checked:on}});
  ui.answer=false;await press(false);assert.equal(seen(a).marketing.on,true);assert.equal(sent.length,0);
  assert.match(ui.asked[0],/이벤트·혜택 안내를 더 이상 받지 않아요\. 예약 알림은 그대로 받아요\./);
  ui.answer=true;await press(false);await settle();
  assert.equal(a.state.user.marketing.on,false);assert.deepEqual(a.said,[["마케팅 동의를 철회했습니다.","info"]]);
  assert.equal(marketingText(seen(a).marketing),"철회함 · 2026년 12월 28일");
  await press(true);await settle();assert.equal(ui.asked.length,2);assert.equal(marketingText(seen(a).marketing),"동의함 · 2026년 12월 28일");
  assert.equal(marketingText({on:false,at:null}),"동의하지 않음");
  assert.equal(storage.get(P+"consent:m"),undefined,"맞춤 추천 동의는 건드리지 않는다");
});
test("맞춤 추천: 스위치 모양이고 저장을 눌러야 반영된다",async()=>{
  let asked=0;const p=live(new Preferences({embedded:true,allowed:false,registry:{tags:[]},saved(){},consent:async()=>{asked++;}}));
  p.state.ready=true;p.answer=false;
  switchesIn(p.render())[0].props.onChange({target:{checked:true}});await settle();
  assert.equal(switchesIn(p.render())[0].props.checked,true);assert.equal(asked,0);
  await p.save();assert.equal(asked,1);
});
test("닉네임: 평소 안내, 저장 전 확인, 바꿀 수 있는 날짜가 보인다",async()=>{
  reset();const saves=[],save=async b=>saves.push(b);
  const form=NicknameForm({user:member,save}),press=(f,v)=>f.props.onSubmit({preventDefault(){},target:{elements:{nickname:{value:v}}}});
  assert.match(words(form),/닉네임은 6개월에 한 번만 바꿀 수 있어요\./);
  ui.answer=false;await press(form,"새이름");assert.equal(saves.length,0);
  assert.match(ui.asked[0],/새이름 · 닉네임을 바꾸면 6개월 동안 다시 바꿀 수 없어요\./);
  ui.answer=true;await press(form," 새이름 ");await press(form,"나들");
  assert.deepEqual(saves,[{nickname:"새이름"},{nickname:"나들"}]);assert.equal(ui.asked.length,2,"같은 닉네임은 묻지 않는다");
  const locked=NicknameForm({user:{...member,nicknameNext:"2999-06-27T15:00:00.000Z"},save});
  assert.match(words(locked),/6개월에 한 번만.*2999년 6월 28일부터 바꿀 수 있어요\./);
  assert.ok(all(locked).filter(n=>["input","button"].includes(n.type)).every(n=>n.props.disabled));
  assert.ok(!all(NicknameForm({user:{...member,nicknameNext:"2020-01-01T00:00:00Z"},save})).some(n=>n.props.disabled));
  setLocale("en");assert.equal(t("2027년 6월 28일부터 바꿀 수 있어요."),"You can change it from June 28, 2027.");
  setLocale("ja");assert.equal(t("2027년 6월 28일부터 바꿀 수 있어요."),"2027年6月28日から変更できます。");setLocale("ko");
});
const place=(matchPercent,matchedTags=[],relatedTags=[])=>({id:"p",name:"곳",tags:[],matchPercent,matchedTags,relatedTags});
test("매칭도: 0개면 숨기고, 맞은 태그부터 8개까지 보이고 나머지는 줄인다",()=>{
  assert.equal(matchOf(place(null),[]),null);
  assert.ok(!all(Card({item:{...place(null),region:"경주",category:"숙소"},tags:[]})).some(n=>n.props.className==="match411"));
  assert.equal(words(Match({item:place(100,["한옥"]),tags:["한옥"]})),"100%태그 매칭도#한옥");
  const three=matchOf(place(33,["c"]),["A","B","C"]);
  assert.deepEqual(three.chips.map(c=>[c.name,c.kind]),[["C","hit"],["A","miss"],["B","miss"]]);assert.equal(three.more,0);
  const many=[..."abcdefgh"],eight=Match({item:place(25,["g","h"]),tags:many});
  assert.equal(words(eight),"25%태그 매칭도#g#h#a#b#c#d#e#f");
  const ten=Match({item:place(20,["i","j"]),tags:[...many,"i","j"]});
  assert.equal(words(ten),"20%태그 매칭도#i#j#a#b#c#d#e#f+2");
  assert.equal(ten.props["aria-label"],"태그 매칭도 20% · 맞은 태그 i, j · 맞지 않은 태그 a, b, c, d, e, f, g, h");
  assert.equal(all(ten).filter(n=>n.props["data-icon"]==="check").length,2);
});
test("매칭도: 연관 태그만 맞으면 0% 대신 연관으로 보인다",()=>{
  const v=Match({item:place(0,[],["고택","궁궐"]),tags:["한옥"]});
  assert.equal(words(v),"연관연관 태그만 맞아요#고택#궁궐");assert.match(v.props["aria-label"],/^연관 태그만 맞아요/);assert.doesNotMatch(v.props["aria-label"],/%/);
  assert.ok(all(v).some(n=>n.props.className==="gauge411 near"));
});
test("많이 맞는 순서 안내는 태그, 빈 검색어, 추천순, 실제 순서가 모두 맞을 때만 나온다",()=>{
  const ok={tags:["a"],q:"",sort:"추천순",distance:false,answered:["a"],items:[place(100),place(50),place(0)]};
  assert.equal(orderedByMatch(ok),true);
  for(const x of [{tags:[]},{q:"한옥"},{sort:"평점 높은 순"},{sort:"유사도순"},{distance:true},{answered:[]},{items:[]},{items:[place(50),place(100)]},{items:[place(0,[],["b"])]}])
    assert.equal(orderedByMatch({...ok,...x}),false,JSON.stringify(x));
});
// 실제 검색 흐름으로 확인한다. hold를 켜면 검색 답을 직접 풀어 준다.
function explore(tags){
  const a=open({alertSettings:{}});
  Object.assign(a.state,{page:"explore",manual:true,tags,q:"",meta:{tagRegistry:{tags:[],groups:[]}}});
  a.shown=()=>all(searchPage(a)).filter(n=>n.type===Card).map(n=>n.props.tags);
  a.hint=()=>/많이 맞는 순서예요/.test(words(searchPage(a)));
  return a;
}
const pick=(a,tags)=>{a.setFilter("tags",tags);return settle();};
test("여행 탐색: 태그를 바꾸면 그 태그의 답이 올 때까지 매칭도와 순서 안내를 숨긴다",async()=>{
  const a=explore([]);
  await pick(a,["한옥"]);assert.deepEqual([a.shown(),a.hint()],[[["한옥"]],true]);
  hold=true;
  await pick(a,["한옥","도자기"]);
  assert.deepEqual([a.shown(),a.hint()],[[[]],false],"옛 카드는 남지만 옛 매칭도는 없다");
  await release();assert.deepEqual([a.shown(),a.hint()],[[["한옥","도자기"]],true]);
  // 빠르게 바꿨다가 되돌리면 카드와 선택이 다시 맞으므로 그대로 보여 준다.
  a.setFilter("tags",["한옥"]);a.setFilter("tags",["도자기","한옥"]);await settle();
  assert.deepEqual(a.shown(),[["한옥","도자기"]]);
  await release();assert.deepEqual(a.shown(),[["한옥","도자기"]],"늦게 온 앞의 답은 쓰지 않는다");await release();
  await pick(a,[]);assert.deepEqual([a.shown(),a.hint()],[[[]],false]);
  await release();
});
test("여행 탐색: 목록을 새로 읽는 요청이 끼어들어도 옛 매칭도를 보이지 않는다",async()=>{
  const a=explore([]);await pick(a,["한옥"]);hold=true;
  a.setFilter("tags",["도자기"]);a.run(false,{},true);await settle();
  assert.equal(a.state.busy,false);assert.deepEqual([a.shown(),a.hint()],[[[]],false]);
  await release();await release();assert.deepEqual(a.shown(),[["도자기"]]);
});
test("여행 탐색: 서버가 비활성 태그를 빼고 답해도 남은 태그의 매칭도를 보여 준다",async()=>{
  const a=explore([]);await pick(a,["한옥","비활성"]);
  assert.deepEqual([a.shown(),a.hint()],[[["한옥"]],true]);
});
test("태그 집계: 기다리는 동안 계정이 바뀌면 남은 태그를 보내지 않는다",async()=>{
  open();hold=true;enter("a");
  countTag(1);countTag(2);await settle();
  assert.deepEqual(sent,[{id:1,member:"a"}]);
  enter("b");countTag(3);await release();
  assert.deepEqual(sent,[{id:1,member:"a"},{id:3,member:"b"}],"앞 계정의 2번은 버리고 새 계정의 선택은 보낸다");
  countTag(4);enter("");await release(true);assert.equal(sent.length,2,"로그아웃해도 버린다");
  hold=false;enter("a");await countTag(5);assert.deepEqual(sent.at(-1),{id:5,member:"a"},"앞 요청이 실패해도 이어서 보낸다");
});
test("왼쪽 메뉴: 고른 분류를 다시 누르면 검색 없이 접고 편다",async()=>{
  const a=explore([]),asked=[],run=a.run.bind(a);a.run=(...x)=>{asked.push(x[1].category);return run(...x);};a.state.expanded=true;
  const menu=()=>all(Sidebar(nodes(a.render()).find(n=>n.type===Sidebar).props)),kids=()=>menu().filter(n=>/category-child$/.test(n.props.className)).length;
  const press=async name=>{menu().find(n=>n.type==="button"&&words(n)===name).props.onClick();await settle();return [kids(),asked.length];};
  const expanded=()=>menu().find(n=>n.type==="button"&&words(n)==="관광지").props["aria-expanded"];
  assert.deepEqual(await press("관광지"),[6,1]);assert.equal(expanded(),true);
  assert.deepEqual(await press("관광지"),[0,1],"접을 때는 검색하지 않는다");assert.equal(expanded(),false);assert.equal(a.state.category,"관광지");
  assert.deepEqual(await press("관광지"),[6,1]);
  await press("사찰");assert.deepEqual([await press("관광지"),a.state.category],[[6,3],"관광지"],"세부 분류에서는 분류 전체로 돌아간다");
  await press("관광지");assert.deepEqual(await press("숙소"),[2,4]);assert.deepEqual(await press("관광지"),[6,5],"다른 분류를 다녀오면 펼친다");
});
test("찜 하트: 둥근 버튼에 기본 안쪽 여백이 없어 그림이 밀리지 않는다",()=>{
  const css=readFileSync("apps/web/src/shared/v4.css","utf8"),rule=css.match(/\.save4 \{([^}]*)\}/)[1];
  assert.match(rule,/padding: 0;/);assert.match(rule,/place-items: center;/);
});
test("태그 고르기: 켤 때만 세고, 30개가 넘으면 세지 않는다",()=>{
  const tags=Array.from({length:31},(_,i)=>({id:i+1,name:"t"+i,groups:[],aliases:[],translations:{}})),picked=[];
  const press=(tag,selected)=>toggled(tag,{selected,change(){},picked:id=>picked.push(id)});
  press(tags[0],[]);press(tags[0],["t0"]);press(tags[30],tags.slice(0,30).map(x=>x.name));
  assert.deepEqual(picked,[1]);
});
test("사전 여섯 개의 키와 값이 같다",async()=>{
  const dicts=await Promise.all(["ko","en","ja"].map(async l=>[JSON.parse(readFileSync(`apps/web/src/locales/${l}.json`)),(await import(`../apps/web/src/locales/${l}.js`)).default]));
  for(const [json,js] of dicts){assert.deepEqual(json,js);assert.deepEqual(Object.keys(json),Object.keys(dicts[0][0]));}
});

// 여행 탐색의 결과 화면: 검색어로 찾은 결과가 다시 읽어도 줄지 않는지, 메뉴와 "처음으로", 지역 칸이 맞게 움직이는지 확인한다.
import {live,nodes,words,settle} from "./planner-env.js";
import test,{beforeEach} from "node:test";
import assert from "node:assert/strict";
import {setLocale} from "../apps/web/src/shared/locale.js";
// 함수로 만든 조각까지 펼친다.
const deep=x=>nodes(x).flatMap(n=>typeof n.type==="function"&&!n.type.prototype?.render?deep(n.type(n.props)):[n]);
let tree;globalThis.ReactDOM={render:v=>{tree=v;}};
Object.assign(globalThis,{location:{hash:"",pathname:"/",href:"/"},innerWidth:1440,scrollY:0,scrollTo(){},matchMedia:()=>({matches:true})});
Object.assign(globalThis.document,{documentElement:{},getElementById:()=>({scrollIntoView(){}}),querySelector:()=>null});
Object.assign(globalThis.window,{dispatchEvent(){},scrollTo(){}});
const kept=new Map();globalThis.sessionStorage={getItem:k=>kept.get(k)??null,setItem:(k,v)=>kept.set(k,v),removeItem:k=>kept.delete(k)};
globalThis.history={state:null,replaceState(s){this.state=s;},pushState(s){this.state=s;}};
await import("../apps/web/src/app/main.js");
const {searchPage}=await import("../apps/web/src/app/searchPage.js");
const {restore}=await import("../apps/web/src/app/history.js");
const {Restart,Guide}=await import("../apps/web/src/features/search/picker.js");
const {AreaField,AreaPick,AreaSelect}=await import("../apps/web/src/features/areaPick.js");
const at=(id,province,district)=>({id,name:"이름"+id,group:"관광지",category:"관광지",region:province,regionIds:["R/"+province,`R/${province}/${district}`],regionKeys:[province,district,province+" "+district],tags:["한옥"],lat:36,lng:127});
const items=[at("a","경북","경주시"),at("b","경북","안동시"),at("c","경기","용인시")];
let sent=[];
// 서버는 검색어에서 태그와 지역을 뽑아 함께 돌려준다.
globalThis.fetch=async(_,o)=>{const q=JSON.parse(o.body);sent.push(q);
  return Response.json({conditions:{tags:q.manual||q.tags.length?q.tags:["한옥"],region:q.q.includes("경북")?"경북":q.region,category:q.category,visit:q.visit,exclusions:[]},results:items});};
const app=state=>{const a=live(new tree.type({}));a.openSeq=0;Object.assign(a.state,{page:"explore",meta:{tagRegistry:{tags:[],groups:[]}},items},state);return a;};
const asked=()=>{const {q,manual,tags,region}=sent.at(-1);return {q,manual,tags,region};};
beforeEach(()=>{kept.clear();sent=[];globalThis.history.state=null;});

test("검색어: 서버가 뽑아 준 태그와 지역은 화면에만 쓰고, 다시 읽거나 뒤로 가도 처음 보낸 조건으로 찾는다",async()=>{
  const a=app({page:"home"});await a.run(true,{q:"경북 한옥"});
  const first=asked();assert.deepEqual(first,{q:"경북 한옥",manual:false,tags:[],region:"전체"});
  assert.deepEqual(a.state.tags,["한옥"]);assert.equal(a.state.region,"경북");
  await a.run(false,{},true);assert.deepEqual(asked(),first,"뒤에서 다시 읽기");
  await a.run(false);assert.deepEqual(asked(),first,"다시 시도");
  a.remember();const route=JSON.parse(JSON.stringify(history.state));
  const b=app({page:"home"});history.state=route;sent=[];await restore(b);await settle();assert.deepEqual(asked(),first,"뒤로 가기");
  assert.deepEqual(b.state.tags,["한옥"],"화면의 태그는 그대로 되살린다");
  await b.run(false,{},true);assert.deepEqual(asked(),first,"돌아온 뒤 다시 읽기");
});
test("검색어: 사용자가 조건을 고치면 화면에 보이는 조건으로 찾고, 새로 검색하면 앞의 조건을 끌고 오지 않는다",async()=>{
  const a=app();await a.run(false,{q:"경북 한옥"});
  a.setFilter("region","경기");await settle();assert.deepEqual(asked(),{q:"경북 한옥",manual:true,tags:["한옥"],region:"경기"});
  assert.equal(a.state.sent,null);await a.run(false,{},true);assert.deepEqual(asked().tags,["한옥"]);
  await a.run(false,{q:"탑",tags:[],region:"전체",manual:false});assert.deepEqual(asked(),{q:"탑",manual:false,tags:[],region:"전체"});
});
test("메뉴: 지역을 고른 적이 없거나 처음으로를 누른 뒤에도 분류를 누르면 전국의 결과가 나온다",async()=>{
  const a=app({page:"home"});a.chooseCategory("액티비티");await settle();
  assert.equal(a.state.step,null);assert.equal(asked().region,"전체");assert.equal(sent.at(-1).category,"액티비티");
  nodes(searchPage(a)).find(x=>x.type===Restart).props.again();assert.equal(a.state.step,"region");
  a.chooseCategory("관광지");await settle();assert.equal(a.state.step,null);assert.equal(asked().region,"전체");
  kept.set("nadeuri-area","경기");nodes(searchPage(a)).find(x=>x.type===Restart).props.again();
  a.setState({region:"경기"});kept.set("nadeuri-area","경기");a.chooseCategory("숙소");await settle();assert.equal(asked().region,"경기","지도에서 고른 지역을 먼저 쓴다");
});
test("결과 화면: 고른 지역을 되풀이하는 줄이 없고 처음으로는 여행 탐색에만 있다",async()=>{
  const a=app();await a.run(false);
  assert.ok(!nodes(searchPage(a)).some(x=>x.props?.className==="rg-crumb"));
  const button=Restart({again(){}});assert.equal(words(button),"처음으로");assert.match(button.props.className,/rg-restart/);
  a.setState({page:"store",category:"스토어"});assert.ok(!nodes(searchPage(a)).some(x=>x.type===Restart));
});
test("지역 칸: 기본은 전국이고, 시·군까지 이름으로 찾아 있는 곳만 고른다",async()=>{
  const a=app({region:"경북 경주시"});const field=()=>nodes(searchPage(a)).find(x=>x.type===AreaField).props;
  assert.equal(field().value,"경북 경주시","지도에서 고른 시·군이 그대로 보인다");
  a.setState({region:"전체"});assert.equal(field().value,"전체");
  assert.deepEqual(field().options.map(x=>x.value),["경기","경기 용인시","경북","경북 안동시","경북 경주시"].sort((x,y)=>field().options.findIndex(o=>o.value===x)-field().options.findIndex(o=>o.value===y)));
  const pick=live(new AreaPick(field()));assert.match(words(pick.render()),/^전국/);
  pick.setState({open:true,query:"용"});assert.match(words(pick.render()),/경기 용인시/);assert.doesNotMatch(words(pick.render()),/경북|내 주변/);
  pick.setState({query:"없는곳"});assert.match(words(pick.render()),/찾는 지역이 없어요/);
  pick.setState({query:""});assert.doesNotMatch(words(pick.render()),/내 주변|곳$/);
  assert.doesNotMatch(words(AreaSelect(field())),/내 주변/);assert.match(words(AreaSelect(field())),/^전국/);
  field().change("경기 용인시");await settle();assert.equal(asked().region,"경기 용인시");assert.equal(kept.get("nadeuri-area"),"경기 용인시");
});
test("시·군 단추: 영어에서는 맨 앞에만 places를 적고 나머지는 숫자만 적는다",()=>{
  const small=lang=>{setLocale(lang);const guide=live(new Guide({items,region:"경북",category:"전체",step:"district",next:null,go(){},setRegion(){},setCategory(){}}));
    return deep(guide.render()).filter(x=>x.type==="small").map(words);};
  assert.deepEqual(small("ko"),["2곳","1곳","1곳"]);assert.deepEqual(small("en"),["2 places","1","1"]);setLocale("ko");
});

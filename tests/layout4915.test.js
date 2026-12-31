// v4.9.15 화면 밀림과 어긋남: 배너 자리, 일정 칸 높이, 카카오 지도가 없을 때의 묶음 지도.
import {live,nodes,words} from "./planner-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
globalThis.matchMedia??=()=>({matches:false});
const {Banner}=await import("../apps/web/src/features/banner.js");
const {KakaoMap}=await import("../apps/web/src/features/map.js");
const {SketchCluster,clusters}=await import("../apps/web/src/features/sketchCluster.js");
const {point}=await import("../apps/web/src/shared/geo.js");
const at=(id,lat,lng)=>({id,name:"장소"+id,lat,lng});
const pins=c=>nodes(c.render()).filter(n=>n.type==="button"&&n.props.className==="pin46");
const total=c=>pins(c).reduce((n,p)=>n+Number(words(p)),0);

test("홈 배너: 답이 오기 전에는 자리만 잡고, 빈 목록이거나 실패하면 없앤다",()=>{
  const b=live(new Banner({go(){}})),root=()=>b.render();
  assert.equal(root().props.style.visibility,"hidden","숨긴 동안에는 초점도 가지 않는다");
  assert.ok(!root().props.hidden&&root().props.style.display===undefined,"자리는 차지한다");
  b.setState({rows:[{id:1,image:"a",title:"가",text:"나"}],index:0});
  assert.equal(root().props.style,undefined);
  b.setState({rows:[],index:0});
  assert.equal(root(),null);
});
test("일정 계획: 선택 칸과 날짜 칸의 높이가 같다",()=>{
  assert.match(readFileSync("apps/web/src/shared/travel.css","utf8"),/\.plan-config :is\(select, input\) \{\s*height: 48px;/);
});
test("묶음 지도: 장소가 많아도 단추는 50개 이하이고 빠지는 곳이 없다",()=>{
  const points=Array.from({length:9000},(_,i)=>at(i,33+(i*37%5000)/1000,126+(i*91%3500)/1000));
  const c=live(new SketchCluster({points}));
  assert.ok(pins(c).length<=50);assert.equal(total(c),9000);
  const spots=clusters(points.map(p=>({p,c:point(p)}))).groups.map(g=>g.left+"/"+g.top);
  assert.equal(new Set(spots).size,spots.length,"같은 자리에 겹쳐 놓지 않는다");
});
test("묶음 지도: 묶음을 누르면 좁혀지고, 한 곳은 바로 고르고, 전체로 돌아온다",()=>{
  const picked=[],points=[at(1,37,127),at(2,37.001,127.001),at(3,33,126),at(4,33,126)];
  const c=live(new SketchCluster({points,onSelect:p=>picked.push(p.id)}));
  const press=n=>pins(c).find(p=>words(p)===String(n)).props.onClick();
  assert.deepEqual(pins(c).map(words).sort(),["2","2"]);
  pins(c)[0].props.onClick();
  assert.deepEqual(pins(c).map(words),["1","1"],"가까운 두 곳이 나뉜다");
  press(1);assert.equal(picked.length,1);
  nodes(c.render()).find(n=>words(n)==="전체 보기"&&n.type==="button").props.onClick();
  assert.equal(total(c),4);
  // 좌표가 같은 두 곳은 더 나눌 수 없으므로 이름으로 고른다.
  pins(c).at(-1).props.onClick();
  assert.equal(pins(c).length,0);
  const list=nodes(c.render()).filter(n=>n.type==="button"&&n.props.className==="btn");
  assert.deepEqual(list.map(words),["장소3","장소4"]);
  list[1].props.onClick();assert.equal(picked.at(-1),4);
});
test("묶음 지도: 조건이 바뀌면 좁힌 범위를 풀고, 같은 결과면 그대로 둔다",()=>{
  const points=[at(1,37,127),at(2,37.001,127.001),at(3,33,126)],c=live(new SketchCluster({points,fit:0}));
  const next=props=>{const p={...c.props,...props};c.componentWillReceiveProps(p);c.props=p;};
  const narrow=()=>pins(c).find(p=>words(p)==="2").props.onClick();
  narrow();next({points:points.map(p=>({...p}))});assert.ok(c.state.within,"다시 그리기만 했으면 유지한다");
  next({points:points.slice(0,2)});assert.equal(c.state.within,null);
  next({points});narrow();next({fit:1});assert.equal(c.state.within,null);
});
test("일정과 상세의 대체 지도는 묶지 않고, 좌표가 하나도 없으면 안내를 보여 준다",()=>{
  const kind=props=>nodes(new KakaoMap({points:[at(1,37,127)],...props}).render()).find(n=>typeof n.type==="function"&&/^Sketch/.test(n.type.name)).type.name;
  assert.equal(kind({cluster:true}),"SketchCluster");
  assert.equal(kind({}),"Sketch");
  assert.equal(kind({cluster:true,points:[{id:1}]}),"Sketch");
});

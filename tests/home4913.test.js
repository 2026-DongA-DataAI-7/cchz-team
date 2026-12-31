// v4.9.13 홈의 내 주변 찾기: 위치를 정하기 전에도 반경을 고르고, 이름표의 X로 위치를 끈다.
import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import vm from "node:vm";
const ctx=vm.createContext({console});
vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
Object.assign(globalThis,{React:ctx.React,matchMedia:()=>({matches:false}),
  sessionStorage:{getItem:()=>null},localStorage:{getItem:()=>null,setItem(){}}});
const {homePage}=await import("../apps/web/src/app/homePage.js");
const {NearbyPanel,LocationControl,MiniPlace,setLocation,clearLocation,currentLocation}=await import("../apps/web/src/features/nearby.js");
const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n?.props?[n,...nodes(n.props.children)]:[];
const words=n=>Array.isArray(n)?n.map(words).join(""):n?.props?words(n.props.children):typeof n==="boolean"?"":String(n??"");
const place=(id,lat)=>({id,name:id,lat,lng:127,tags:[id],group:"관광지",region:"서울"});
function home(prefs){
  const items=[place("A",36.01),place("B",36.2)];
  const app={state:{items,prefs,favs:[],meta:{tags:[]}},activeTags:x=>x,cards:()=>null};
  const found=nodes(homePage(app)).find(x=>x.type===NearbyPanel);
  const panel=new NearbyPanel(found.props);
  panel.setState=p=>{panel.state={...panel.state,...p};};
  return panel;
}
test("홈의 지도판은 반경을 먼저 고르고 위치를 켜고 끌 수 있다",t=>{
  t.after(clearLocation);clearLocation();
  const panel=home({enabled:false,tags:[]}),all=()=>nodes(panel.render());
  const radius=()=>all().filter(x=>x.type==="button"&&/^\d+km$/.test(words(x)));
  const near=()=>all().filter(x=>x.type===MiniPlace).map(x=>x.props.p.id);
  const art=all().find(x=>x.type==="img");
  assert.ok(existsSync("apps/web/public"+art.props.src));assert.equal(art.props.alt,"");
  assert.deepEqual(radius().map(words),["1km","3km","5km","10km","30km","50km"]);
  assert.deepEqual(radius().filter(x=>x.props["aria-pressed"]).map(words),["10km"]);
  assert.equal(all().filter(x=>x.type==="select").length,0,"정렬 선택이 없다");
  const control=all().find(x=>x.type===LocationControl);
  assert.equal(control.props.noClear,true,"위치 해제는 이름표에만 있다");
  radius()[4].props.onClick();
  assert.deepEqual(radius().filter(x=>x.props["aria-pressed"]).map(words),["30km"]);
  assert.deepEqual(near(),[],"위치가 없으면 목록도 없다");
  setLocation({lat:36,lng:127,label:"전라남도 순천시 연향동"});
  control.props.onChange(currentLocation());
  assert.deepEqual(near(),["A","B"],"미리 고른 30km를 쓴다");
  radius()[1].props.onClick();assert.deepEqual(near(),["A"]);
  const tag=()=>all().find(x=>x.props.className==="here411");
  assert.equal(words(tag()).trim(),"순천시 연향동");
  const status=()=>words(all().find(x=>x.props.role==="status"));
  assert.match(status(),/^전라남도 순천시 연향동 · 3km/,"줄인 주소의 전체 내용을 글자로 보여 준다");
  control.props.onChange({lat:36,lng:127,accuracy:30,label:"현재 위치"});
  assert.match(status(),/^정확도 약 30m · 3km/,"내 위치에는 주소가 없다");
  nodes(tag()).find(x=>x.type==="button").props.onClick();control.props.onChange(null);
  assert.equal(tag(),undefined);assert.deepEqual(near(),[]);
});
test("맞춤 추천을 켰는지에 따라 정렬이 정해진다",()=>{
  assert.equal(home({enabled:true,tags:["A"]}).state.sort,"taste");
  assert.equal(home({enabled:false,tags:["A"]}).state.sort,"distance");
});
test("지도판의 배경 그림 파일이 모두 있다",()=>{
  const css=readFileSync("apps/web/src/shared/controls.css","utf8");
  const files=[...new Set([...css.matchAll(/url\("(\/assets\/nearby-[^"]+)"\)/g)].map(m=>m[1]))];
  assert.equal(files.length,4);
  for(const file of files)assert.ok(existsSync("apps/web/public"+file),file);
});

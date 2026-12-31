// 시각 칸, 겹치는 순번, 돌아왔을 때의 장소 추가 조건과 목록 위치, 핀에 커서를 올려 보는 정보.
import test from "node:test";
import assert from "node:assert/strict";
import {open,put,reset,place,nodes,KakaoMap} from "./planner-env.js";
const {spread,lead,nudge}=await import("../apps/web/src/features/mapLabels.js");
const {remember}=await import("../apps/web/src/app/history.js");
const hit=(a,b,w=30,h=30)=>Math.abs(a.x-b.x)<w&&Math.abs(a.y-b.y)<h;
const moved=(spots,out)=>spots.map((p,i)=>({x:p.x+out[i].dx,y:p.y+out[i].dy}));
const clash=list=>list.some((a,i)=>list.some((b,j)=>j>i&&hit(a,b)));

test("겹치는 순번만 옆으로 벌리고 떨어진 순번은 그대로 둔다",()=>{
  const spots=[{x:100,y:100},{x:300,y:300},{x:104,y:96},{x:110,y:108},{x:96,y:104}];
  assert.ok(clash(spots));
  const out=spread(spots),after=moved(spots,out);
  assert.ok(!clash(after),"모든 순번이 보인다");
  assert.deepEqual(out[1],{dx:0,dy:0});
  assert.deepEqual([4,0,2,3].map(i=>after[i].x).sort((a,b)=>a-b),[4,0,2,3].map(i=>after[i].x),"왼쪽에 있는 핀의 순번을 왼쪽에 놓는다");
  assert.equal(new Set([0,2,3,4].map(i=>after[i].y)).size,1,"한 줄로 놓는다");
  assert.deepEqual(spots[0],{x:100,y:100},"받은 좌표를 바꾸지 않는다");
});
test("벌린 줄이 옆 순번을 가리면 함께 벌리고, 많으면 여러 줄로 쌓는다",()=>{
  const near=[{x:100,y:100},{x:102,y:100},{x:104,y:100},{x:150,y:100}];
  assert.ok(!clash(moved(near,spread(near))));
  const many=Array.from({length:9},(_,i)=>({x:200+i,y:200}));
  const after=moved(many,spread(many));
  assert.ok(!clash(after));assert.equal(new Set(after.map(p=>p.y)).size,2);
  assert.deepEqual(spread([]),[]);assert.deepEqual(spread([{x:1,y:1}]),[{dx:0,dy:0}]);
});

// 카카오 지도를 흉내 낸다. 화면 좌표는 위도와 경도에 배율을 곱한 값이다.
function fakeMap(scale){
  const listeners=[],made=[];
  const m={LatLng:function(lat,lng){this.lat=lat;this.lng=lng;},LatLngBounds:function(){this.extend=()=>{};},
    Marker:function(o){Object.assign(this,o);this.setMap=()=>{};made.push(this);},
    CustomOverlay:function(o){Object.assign(this,o);this.setMap=()=>{};this.setZIndex=z=>{this.z=z;};},Polyline:function(){this.setMap=()=>{};},
    event:{addListener:(target,event,fn)=>listeners.push({target,event,fn}),removeListener:(target,event,fn)=>{
      const i=listeners.findIndex(x=>x.target===target&&x.event===event&&x.fn===fn);if(i>=0)listeners.splice(i,1);}}};
  const map={scale,setBounds(){},setCenter(){},setLevel(){},
    getProjection:()=>({containerPointFromCoords:c=>({x:c.lng*map.scale,y:-c.lat*map.scale})})};
  return {m,map,listeners,made};
}
const spotsOf=[place("a",36,{lng:127}),place("b",36.001,{lng:127.001}),place("c",36.5,{lng:127.5})];
function mount(props,scale=1000){
  const f=fakeMap(scale),k=new KakaoMap({points:spotsOf,...props});
  k.alive=true;k.m=f.m;k.map=f.map;
  return {...f,k};
}
test("일정 지도: 가까운 순번은 벌리고, 확대해서 떨어지면 제자리로 돌린다",()=>{
  const had=globalThis.document;
  globalThis.document={createElement:tag=>({tag,style:{},offsetWidth:30,offsetHeight:30,append(){}})};
  try{
    const {k,map}=mount({numbered:true});
    k.draw(true);
    const [a,b,c]=k.numbers.map(x=>x.el.style.transform);
    assert.match(a,/^translate\(-?\d+px,-?\d+px\)$/);assert.match(b,/^translate/);assert.equal(c||"","");
    const lines=k.numbers.map(x=>x.line.style);
    assert.equal(lines[0].display,"block");assert.match(lines[0].width,/^\d+px$/);assert.match(lines[0].transform,/^rotate\(-?\d+deg\)$/);
    assert.equal(lines[2].display,"none","옮기지 않은 순번에는 선을 긋지 않는다");
    map.scale=100000;k.arrange();
    assert.deepEqual(k.numbers.map(x=>x.el.style.transform),["","",""]);
    assert.deepEqual(k.numbers.map(x=>x.line.style.display),["none","none","none"]);
    k.clear();assert.equal(k.numbers.length,0);
  }finally{globalThis.document=had;}
});
test("지도 탐색: 핀에 커서를 잠깐 올리면 정보를 열고, 지나가기만 하면 열지 않는다",async()=>{
  const had=globalThis.matchMedia,seen=[];
  const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
  try{
    globalThis.matchMedia=q=>({matches:q==="(hover: hover)"});
    const {k,listeners,made}=mount({onSelect:()=>{},onHover:p=>seen.push(p.id)});
    k.draw(false);
    const on=(marker,event)=>listeners.find(x=>x.target===marker&&x.event===event).fn();
    on(made[0],"mouseover");on(made[0],"mouseout");await wait(220);
    assert.deepEqual(seen,[],"지나가기만 하면 열지 않는다");
    on(made[1],"mouseover");await wait(220);
    assert.deepEqual(seen,["b"]);
    assert.ok(listeners.some(x=>x.event==="click"),"누르는 동작은 그대로다");
    on(made[2],"mouseover");k.clear();await wait(220);
    assert.deepEqual(seen,["b"],"핀을 다시 그리면 기다리던 것을 버린다");
    assert.equal(listeners.length,0);
    globalThis.matchMedia=()=>({matches:false});
    const touch=mount({onSelect:()=>{},onHover:()=>{}});touch.k.draw(false);
    assert.ok(!touch.listeners.some(x=>x.event==="mouseover"),"손가락으로 쓰는 기기에는 달지 않는다");
    const plain=mount({onSelect:()=>{}});plain.k.draw(false);
    assert.ok(!plain.listeners.some(x=>x.event==="mouseover"),"일정 지도에는 달지 않는다");
  }finally{globalThis.matchMedia=had;}
});

const many=Array.from({length:40},(_,i)=>place("p"+i,36+i/1000));
const list=p=>nodes(p.render()).find(x=>x.props.className==="candidate45-list");
const filters=p=>{const box=nodes(p.render()).find(x=>x.props.className==="place-filter");return {select:nodes(box).find(x=>x.type==="select").props,input:nodes(box).find(x=>x.type==="input").props};};
test("장소 추가: 떠날 때 검색어, 분류, 목록 위치를 남기고 돌아오면 되살린다",()=>{
  reset();put({days:[["a"]]});
  let kept=null,left=0;
  const p=open({items:many,onView:v=>{kept=v;},leave:()=>{left++;}});
  filters(p).input.onChange({target:{value:"이름p1"}});
  filters(p).select.onChange({target:{value:"관광지"}});
  list(p).props.onScroll({currentTarget:{scrollTop:420}});
  assert.deepEqual({...kept,shown:undefined},{filter:"관광지",query:"이름p1",shown:undefined,scroll:420});
  const had=globalThis.location,went=[];
  globalThis.location={assign:u=>went.push(u)};
  try{
    const name=nodes(list(p)).find(x=>x.type?.name==="MiniPlace").props;
    name.open("p1 /?");
  }finally{globalThis.location=had;}
  assert.equal(left,1,"떠나기 전에 방문 기록에 남긴다");assert.deepEqual(went,["/place/p1%20%2F%3F"]);

  const back=open({items:many,view:kept});
  assert.equal(filters(back).input.value,"이름p1");assert.equal(filters(back).select.value,"관광지");
  const el={scrollTop:0,scrollHeight:300,clientHeight:300};
  list(back).ref(el);
  assert.equal(el.scrollTop,0,"목록이 채워지기 전에는 옮기지 않는다");
  el.scrollHeight=4000;back.settle();
  assert.equal(el.scrollTop,420);
  el.scrollTop=50;back.settle();
  assert.equal(el.scrollTop,50,"한 번 되돌린 뒤에는 사용자가 움직인 자리를 따른다");
});
test("장소 추가: 검색어나 분류를 바꾸면 목록을 처음부터 보여 준다",()=>{
  reset();put({days:[["a"]]});
  const p=open({items:many,view:{filter:"전체",query:"",scroll:900}}),el={scrollTop:0,scrollHeight:300,clientHeight:300};
  list(p).ref(el);
  filters(p).input.onChange({target:{value:"이름"}});
  el.scrollHeight=4000;p.settle();
  assert.equal(el.scrollTop,0);assert.equal(p.view().scroll,0);
});
test("방문 기록에는 일정 계획 화면의 장소 추가 모습만 남긴다",()=>{
  const had=[globalThis.history,globalThis.location,globalThis.window,globalThis.document],saved=[];
  globalThis.history={replaceState:s=>saved.push(s.nadeuri),pushState(){}};
  globalThis.location={href:"http://x/#planner"};
  globalThis.window={scrollY:12};globalThis.document={querySelector:()=>null};
  try{
    const view={filter:"음식",query:"찻집",scroll:300};
    remember({state:{page:"planner"},planView:view,mapView:{q:"x"}});
    remember({state:{page:"home"},planView:view});
    assert.deepEqual(saved[0].planView,view);assert.equal(saved[0].mapView,null);
    assert.equal(saved[1].planView,null);
  }finally{[globalThis.history,globalThis.location,globalThis.window,globalThis.document]=had;}
});
test("출발 시간도 칸 전체가 버튼인 선택 창으로 고르고, 고른 시각을 저장한다",async()=>{
  const {saved,settle}=await import("./planner-env.js");
  reset();put({days:[["a"]],departure:"09:00"});
  const p=open({items:many}),box=nodes(p.render()).find(x=>x.props.className==="planTime");
  const field=nodes(box).find(x=>x.type?.name==="TimeField").props;
  assert.equal(field.value,"09:00");
  assert.ok(!nodes(p.render()).some(x=>x.type==="input"&&x.props.type==="time"),"시계 그림만 눌리는 기본 칸을 쓰지 않는다");
  field.change("10:30");await settle();
  assert.equal(saved().departure,"10:30");
});
test("옮긴 순번에서 제 핀까지 긋는 선은 순번 아래에서 핀 끝에 닿는다",()=>{
  assert.equal(lead({dx:0,dy:0},27),null);
  assert.deepEqual(lead({dx:0,dy:-30},27),{length:57,angle:90,up:false});
  assert.deepEqual(lead({dx:-40,dy:0},27),{length:48,angle:34,up:false});
  assert.deepEqual(lead({dx:40,dy:0},27),{length:48,angle:146,up:false});
  for(const d of [{dx:33,dy:-12},{dx:-70,dy:-64}]){
    const {length,angle}=lead(d,27),r=angle*Math.PI/180;
    assert.ok(Math.abs(length*Math.cos(r)+d.dx)<=1&&Math.abs(length*Math.sin(r)-(27-d.dy))<=1,"선의 끝이 핀의 자리다");
  }
});
test("일정 지도: 커서를 올리거나 일정 카드가 고른 순번만 맨 앞으로 올리고 이름을 보여 준다",()=>{
  const had=globalThis.document,media=globalThis.matchMedia;
  globalThis.document={createElement:tag=>({tag,style:{},offsetWidth:30,offsetHeight:30,append(){}})};
  globalThis.matchMedia=q=>({matches:q==="(hover: hover)"});
  try{
    const {k,listeners,made}=mount({numbered:true});
    k.draw(true);
    const state=()=>k.numbers.map(x=>[x.el.className,x.overlay.z??x.overlay.zIndex]);
    const rest=["map45-number",1],front=["map45-number on",1000];
    assert.deepEqual(state(),[rest,rest,rest]);
    k.highlight("b");assert.deepEqual(state(),[rest,front,rest],"일정 카드가 부르면 그 순번만 올린다");
    k.highlight("c");assert.deepEqual(state(),[rest,rest,front],"다른 곳을 고르면 앞의 것은 되돌린다");
    k.highlight(null);assert.deepEqual(state(),[rest,rest,rest]);
    const mouse={pointerType:"mouse"},finger={pointerType:"touch"};
    k.numbers[0].el.onpointerenter(mouse);assert.deepEqual(state()[0],front,"순번에 커서를 올린다");
    k.numbers[0].el.onpointerleave(mouse);assert.deepEqual(state()[0],rest);
    k.numbers[0].el.onpointerenter(finger);assert.deepEqual(state()[0],rest,"손가락이 닿을 때 따라오는 커서 이벤트는 받지 않는다");
    k.numbers[1].el.onfocus();assert.deepEqual(state()[1],front,"키보드 초점도 같다");
    k.numbers[1].el.onblur();assert.deepEqual(state()[1],rest);
    const on=(marker,event)=>listeners.filter(x=>x.target===marker&&x.event===event).forEach(x=>x.fn());
    on(made[2],"mouseover");assert.deepEqual(state()[2],front,"핀에 커서를 올린다");
    on(made[2],"mouseout");assert.deepEqual(state()[2],rest);
    const name=k.numbers[0].el;assert.equal(name.className,"map45-number");
    k.highlight("없는 곳");assert.deepEqual(state(),[rest,rest,rest]);
    k.clear();k.highlight("a");assert.equal(listeners.length,0,"지울 때 핀의 이벤트도 뗀다");
    globalThis.matchMedia=()=>({matches:false});
    const touch=mount({numbered:true});touch.k.draw(true);
    assert.equal(touch.listeners.length,0,"손가락으로 쓰는 기기의 핀에는 달지 않는다");
    // 휴대폰에서 누르면 초점, 누름, 커서 떠남이 차례로 온다. 그 뒤에도 고른 순번이 남아야 한다.
    const tapped=touch.k.numbers[0].el;
    tapped.onpointerenter({pointerType:"touch"});tapped.onfocus();tapped.onclick();tapped.onpointerleave({pointerType:"touch"});
    assert.equal(tapped.className,"map45-number on","누른 순번은 켜진 채로 남는다");
    tapped.onblur();assert.equal(tapped.className,"map45-number on","초점이 떠나도 남는다");
    touch.k.numbers[1].el.onclick();
    assert.deepEqual(touch.k.numbers.map(x=>x.el.className),["map45-number","map45-number on","map45-number"],"다른 곳을 고르면 옮겨 간다");
    touch.k.highlight("c");assert.equal(touch.k.numbers[2].el.className,"map45-number on","커서가 닿은 곳이 고른 곳보다 먼저다");
    touch.k.highlight(null);assert.equal(touch.k.numbers[1].el.className,"map45-number on","커서를 떼면 고른 곳으로 돌아온다");
    touch.k.draw(true);assert.equal(touch.k.numbers[1].el.className,"map45-number on","지도를 다시 그려도 고른 곳은 남는다");
    assert.equal(touch.k.numbers[0].el.title,undefined,"기본 말풍선으로 이름을 한 번 더 띄우지 않는다");
    assert.equal(touch.k.numbers[0].el.ariaLabel,"1 이름a");
  }finally{globalThis.document=had;globalThis.matchMedia=media;}
});
test("일정 카드에 커서나 초점이 닿거나 카드를 누르면 지도에 그 곳을 알린다",()=>{
  reset();put({days:[["p1","p2"]]});
  const p=open({items:many}),seen=[],picked=[];
  const map=nodes(p.render()).find(x=>x.type===KakaoMap);
  assert.ok(map,"일정 지도가 있어야 한다");map.ref({highlight:id=>seen.push(id),pick:id=>picked.push(id)});
  const cards=nodes(p.render()).filter(x=>x.type==="article"&&/stop45/.test(x.props.className||""));
  assert.equal(cards.length,2);
  const inside={},card={contains:x=>x===inside};
  // 내장한 React 16.0은 포인터 이벤트를 모른다. 커서는 마우스 이벤트로 받는다.
  assert.ok(Object.keys(cards[1].props).every(k=>!k.startsWith("onPointer")));
  cards[1].props.onMouseEnter();cards[1].props.onMouseLeave();
  assert.deepEqual(seen,["p2",null]);
  cards[0].props.onFocus();cards[0].props.onBlur({currentTarget:card,relatedTarget:inside});
  assert.deepEqual(seen,["p2",null,"p1"],"카드 안에서 초점이 옮겨 가면 그대로 둔다");
  cards[0].props.onBlur({currentTarget:card,relatedTarget:null});
  assert.deepEqual(seen,["p2",null,"p1",null],"초점이 카드 밖으로 나가면 되돌린다");
  cards[0].props.onClick();assert.deepEqual(picked,["p1"],"누르면 고른 채로 남긴다");
  map.ref(null);cards[0].props.onMouseEnter();cards[0].props.onClick();
  assert.equal(seen.length+picked.length,5,"지도를 접었으면 아무 일도 하지 않는다");
});
test("이름표가 지도 틀 밖으로 나가면 안으로 밀고, 위가 모자라면 아래에 둔다",()=>{
  const frame={left:0,right:400,top:0};
  assert.deepEqual(nudge({left:100,right:200,top:50},frame),{dx:0,under:false});
  assert.deepEqual(nudge({left:-51,right:49,top:50},frame),{dx:55,under:false});
  assert.deepEqual(nudge({left:351,right:451,top:50},frame),{dx:-55,under:false});
  assert.deepEqual(nudge({left:100,right:200,top:-29},frame),{dx:0,under:true});
  const had=globalThis.document;
  const rect=r=>()=>r;
  globalThis.document={createElement:tag=>({tag,style:{},offsetWidth:30,offsetHeight:30,append(){},getBoundingClientRect:rect({left:-51,right:49,top:-29})})};
  try{
    const {k}=mount({numbered:true});k.el={getBoundingClientRect:rect(frame)};
    k.draw(true);k.highlight("a");
    const name=k.numbers[0].name;
    assert.equal(name.className,"map45-name under");assert.equal(name.style.transform,"translateX(calc(-50% + 55px))");
  }finally{globalThis.document=had;}
});
test("순번을 감싼 상자가 벌린 순번을 가로막지 않는다",async()=>{
  const css=await (await import("node:fs/promises")).readFile(new URL("../apps/web/src/shared/v46.css",import.meta.url),"utf8");
  assert.match(css,/div:has\(> \.map45-number\) \{pointer-events:none\}/);
  assert.match(css,/body \.map45-number \{pointer-events:auto\}/);
});
test("순번이 핀보다 아래에 놓이면 선을 순번 위쪽에서 긋는다",()=>{
  // 순번 높이 30, 핀 끝은 순번 아래 27. 순번을 90 내리면 핀 끝은 순번 위쪽 가운데에서 33 위에 있다.
  assert.deepEqual(lead({dx:0,dy:90},27,30),{length:33,angle:-90,up:true});
  assert.equal(lead({dx:20,dy:40},27,30).up,false,"핀이 순번 옆에 걸치면 아래쪽에서 긋는다");
});
// 순번 30x30, 간격 2. 순번 가운데에서 핀 끝까지 42.
const FIT={w:30,h:30,gap:2,drop:42};
const boxes=(spots,out)=>spots.map((p,i)=>({left:p.x+out[i].dx-15,right:p.x+out[i].dx+15,top:p.y+out[i].dy-15,bottom:p.y+out[i].dy+15}));
const inside=(b,frame)=>b.left>=0&&b.right<=frame.width&&b.top>=0&&b.bottom<=frame.height;
const apart=bs=>bs.every((a,i)=>bs.every((b,j)=>j<=i||a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top));
test("지도 왼쪽과 오른쪽 끝에서 벌린 순번이 틀 밖으로 나가지 않는다",()=>{
  const frame={width:382,height:452};
  // 검수에서 나온 조건: 가까운 여섯 곳의 가운데가 왼쪽 끝에서 50px.
  const left=Array.from({length:6},(_,i)=>({x:48+i,y:200}));
  assert.ok(boxes(left,spread(left,FIT)).some(b=>b.left<0),"틀을 모르면 왼쪽으로 나간다");
  for(const spots of [left,left.map(p=>({x:frame.width-p.x,y:p.y}))]){
    const bs=boxes(spots,spread(spots,{...FIT,frame}));
    assert.ok(bs.every(b=>inside(b,frame)),"모두 틀 안에 있다");assert.ok(apart(bs),"서로 가리지 않는다");
  }
  const far=[{x:200,y:200},{x:300,y:300}];
  assert.deepEqual(spread(far,{...FIT,frame}),[{dx:0,dy:0},{dx:0,dy:0}],"틀 안에 떨어져 있는 순번은 그대로 둔다");
});
test("지도 위쪽 끝에서는 묶음을 핀 밑에 두고, 혼자 있는 순번도 틀 안에 넣는다",()=>{
  const frame={width:382,height:452};
  const top=Array.from({length:4},(_,i)=>({x:190+i,y:-20+i}));
  const out=spread(top,{...FIT,frame}),bs=boxes(top,out);
  assert.ok(bs.every(b=>inside(b,frame)));assert.ok(apart(bs));
  const pins=top.map(p=>p.y+42);
  assert.ok(bs.every(b=>b.top>=Math.max(...pins)),"가장 아래 핀보다 밑에 둔다");
  assert.ok(out.every(d=>lead(d,27,30).up),"선은 순번 위쪽에서 긋는다");
  const one=[{x:200,y:-10}],moved=spread(one,{...FIT,frame});
  assert.ok(inside(boxes(one,moved)[0],frame),"혼자 있는 순번도 넣는다");assert.ok(lead(moved[0],27,30));
  // 아래에도 자리가 없는 낮은 지도에서는 위쪽 끝에 붙인다.
  const low={width:382,height:60},stuck=boxes(top,spread(top,{...FIT,frame:low}));
  assert.ok(stuck.every(b=>b.top>=0&&b.left>=0&&b.right<=low.width));
});
test("지도가 좁으면 한 줄 수를 줄여 쌓고, 지도 밖의 핀은 묶음에 넣지 않는다",()=>{
  const narrow={width:100,height:400},nine=Array.from({length:9},(_,i)=>({x:50+i%3,y:300}));
  const bs=boxes(nine,spread(nine,{...FIT,frame:narrow}));
  assert.ok(bs.every(b=>inside(b,narrow)));assert.ok(apart(bs));
  assert.equal(new Set(bs.map(b=>b.top)).size,3,"세 개씩 세 줄");
  const frame={width:382,height:452},mixed=[{x:100,y:200},{x:102,y:200},{x:-200,y:200},{x:104,y:900}];
  const out=spread(mixed,{...FIT,frame});
  assert.deepEqual(out.slice(2),[{dx:0,dy:0},{dx:0,dy:0}],"지도 밖의 순번은 건드리지 않는다");
  assert.ok(apart(boxes(mixed.slice(0,2),out)));
  assert.ok(Math.abs(out[0].dx+out[1].dx)<=1,"밖의 핀이 묶음을 끌고 가지 않는다");
});
test("안으로 넣은 묶음이 옆 순번을 가리면 함께 벌린다",()=>{
  const frame={width:382,height:452};
  // 왼쪽 끝의 세 곳을 안으로 넣으면 x=80에 혼자 있던 순번과 겹친다.
  const spots=[{x:2,y:200},{x:4,y:200},{x:6,y:200},{x:80,y:200}];
  const out=spread(spots,{...FIT,frame}),bs=boxes(spots,out);
  assert.ok(bs.every(b=>inside(b,frame)));assert.ok(apart(bs));
  assert.notDeepEqual(out[3],{dx:0,dy:0},"옆 순번도 묶음에 들어간다");
});
test("일정 지도: 지도 틀 크기를 재서 순번을 틀 안에 넣는다",()=>{
  const had=globalThis.document;
  globalThis.document={createElement:tag=>({tag,style:{},offsetWidth:30,offsetHeight:30,append(){}})};
  try{
    // 배율 1000이면 a와 b의 핀은 x=127000 근처라 틀을 옮겨 왼쪽 끝에 오게 한다.
    const {k,map}=mount({numbered:true});
    const base=map.getProjection().containerPointFromCoords;
    map.getProjection=()=>({containerPointFromCoords:c=>{const p=base(c);return {x:p.x-126990,y:p.y+36200};}});
    k.el={clientWidth:382,clientHeight:452};
    k.draw(true);
    const at=x=>{const p=map.getProjection().containerPointFromCoords(x.position),m=/translate\((-?\d+)px,(-?\d+)px\)/.exec(x.el.style.transform)||[0,0,0];return p.x+Number(m[1])-15;};
    assert.ok(k.numbers.slice(0,2).every(x=>at(x)>=0),"왼쪽 끝의 순번이 틀 안에 있다");
    k.el={clientWidth:0,clientHeight:0};k.arrange();
    assert.ok(k.numbers.slice(0,2).some(x=>at(x)<0),"틀 크기를 모르면 예전처럼 벌리기만 한다");
  }finally{globalThis.document=had;}
});

test("일정 카드를 누르기만 하면 포인터를 잡지 않아 누름이 카드로 가고, 끌기 시작하면 잡는다",async()=>{
  const {bindReorder}=await import("../apps/web/src/features/reorder.js");
  const events={},moves=[],caught=[];
  const rows=[0,1,2].map(i=>({classList:{add(){},remove(){}},style:{setProperty(){},removeProperty(){}},getBoundingClientRect:()=>({top:100*i,height:100})}));
  const list={scrollTop:0,querySelectorAll:()=>rows,hasPointerCapture:()=>false,setPointerCapture:id=>caught.push(id),releasePointerCapture(){},
    addEventListener:(k,v)=>events[k]=v,removeEventListener:k=>delete events[k]};
  const keep=["addEventListener","removeEventListener","requestAnimationFrame","cancelAnimationFrame"].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]);
  Object.assign(globalThis,{addEventListener(){},removeEventListener(){},requestAnimationFrame:()=>1,cancelAnimationFrame(){}});
  try{
    const unbind=bindReorder(list,(...a)=>moves.push(a));
    const press=()=>events.pointerdown({pointerId:1,button:0,isPrimary:true,pointerType:"mouse",clientY:10,target:{closest:s=>s===".stop45"?rows[0]:null}});
    press();events.pointerup({pointerId:1});
    assert.deepEqual(caught,[],"누르기만 하면 잡지 않는다");assert.deepEqual(moves,[]);
    // 누른 채 목록 밖에서 뗀 뒤, 버튼을 뗀 마우스가 돌아와도 카드를 들지 않는다.
    press();events.pointermove({pointerId:1,pointerType:"mouse",buttons:0,clientY:225});
    assert.deepEqual(caught,[]);
    press();events.pointermove({pointerId:1,pointerType:"mouse",buttons:1,clientY:225});
    assert.deepEqual(caught,[1],"끌기 시작하면 잡는다");
    events.pointerup({pointerId:1});assert.deepEqual(moves,[[0,2]]);
    unbind();
  }finally{for(const [k,d] of keep)d?Object.defineProperty(globalThis,k,d):delete globalThis[k];}
});

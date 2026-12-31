import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {MapExplore,nodes,words,place,live,settle,reset} from "./planner-env.js";
import {separate} from "../apps/web/src/features/mapLabels.js";
import {layerFor,PINS} from "../apps/web/src/features/mapAreas.js";
import {OUTLINES} from "../apps/web/src/features/region/outlines.js";
import {provinces} from "../apps/web/src/shared/regions.js";
import {regionName,PICTURE,GroupButtons} from "../apps/web/src/features/region/pick.js";
import {shapeOf,wholeOf,outlineOf,groupLand} from "../apps/web/src/features/region/shapes.js";
import {KoreaArt,LandArt} from "../apps/web/src/features/region/draw.js";
import {setLocale} from "../apps/web/src/shared/locale.js";
import {RegionMap} from "../apps/web/src/features/region/map.js";
import {between,ease} from "../apps/web/src/features/region/camera.js";
import {LANDS,RATIO} from "../apps/web/src/features/region/lands.js";
import {Restart,Guide,placesIn,stepsFor,subsHere,districtsHere,gridFor} from "../apps/web/src/features/search/picker.js";
import {groupsOf,groupFor} from "../apps/web/src/features/region/groups.js";
import {firstStep,mapStep,goStep,exploreSteps,startOver} from "../apps/web/src/app/exploreSteps.js";
import {remember,restore} from "../apps/web/src/app/history.js";
import {setLocation,clearLocation,NearbyFilter} from "../apps/web/src/features/nearby.js";
const kept=new Map();
globalThis.sessionStorage={getItem:k=>kept.get(k)??null,setItem:(k,v)=>kept.set(k,v),removeItem:k=>kept.delete(k)};
globalThis.scrollTo=()=>{};window.scrollTo=()=>{};window.scrollY=0;document.querySelector=()=>null;
test.beforeEach(()=>{reset();kept.clear();});
const at=(id,province,district,more={})=>place(id,35,{region:province,regionIds:["R/"+province,...(district?[`R/${province}/${district}`]:[])],
  regionKeys:[province,...(district?[district,province+" "+district]:[])],...more});
const fill=(n,province,district)=>Array.from({length:n},(_,i)=>at(`${province}${district}${i}`,province,district));
const many=[...fill(150,"전남","보성군"),...fill(100,"전남","순천시"),...fill(100,"경북","경주시"),...fill(20,"세종")];
const open=(props={})=>{const m=live(new MapExplore({items:many,select(){},...props}));m.componentDidMount();return m;};
const map=m=>nodes(m.render()).find(x=>x.type?.name==="KakaoMap").props;

test("지도: 처음에는 핀 없이 시도 이름만, 시도를 고르면 시·군 이름, 시·군을 고르면 핀을 그린다",()=>{
  const m=open();m.alive=true;
  assert.deepEqual(map(m).points,[]);assert.deepEqual(map(m).areas.map(a=>a.key),["세종","전남","경북"]);
  assert.match(words(m.render()),/지역을 선택해 주세요/);
  map(m).onArrive("전남");
  assert.deepEqual(map(m).points,[]);assert.deepEqual(map(m).areas.map(a=>a.key),["전남 보성군","전남 순천시"]);
  assert.match(words(m.render()),/검색 결과 250곳/,"목록은 시도만 골라도 나온다");
  map(m).onArrive("전남 보성군");
  assert.equal(map(m).areas,null);assert.equal(map(m).points.length,150);
  map(m).onArrive("세종");
  assert.equal(map(m).points.length,20,"시·군이 없는 곳은 바로 핀을 그린다");
});
test("지도: 고른 지역은 창 안에서 이어지고 초기화하면 지운다",()=>{
  const first=open();first.enter("경북");
  assert.equal(open().state.region,"경북");
  assert.equal(open({view:{q:"",region:"전체"}}).state.region,"전체","뒤로 돌아온 화면은 그때의 지역을 쓴다");
  first.reset();assert.equal(open().state.region,"전체");
  kept.set("nadeuri-area","없는 곳");assert.equal(open().state.region,"전체");
});
test("지도: 장소가 적은 목록(찜한 곳, 시연 자료)은 지금처럼 핀을 모두 보여 준다",()=>{
  kept.set("nadeuri-area","경북");
  const m=open({items:many.slice(0,40)});
  assert.equal(m.state.region,"전체");assert.equal(map(m).areas,null);assert.equal(map(m).points.length,40);
  assert.doesNotMatch(words(m.render()),/지역을 선택해 주세요/);
});
test("지도: 검색 결과가 적으면 바로 핀을, 고른 지역에 없으면 전국에서 보여 준다",async()=>{
  globalThis.fetch=async()=>Response.json({ids:["경북경주시1","경북경주시2"]});
  const m=open();m.enter("전남");m.setState({q:"경주"});await m.search();
  assert.equal(m.state.region,"전체");assert.deepEqual(map(m).points.map(p=>p.id),["경북경주시1","경북경주시2"]);
  m.enter("경북");await m.search();assert.equal(m.state.region,"경북","그 지역에 있으면 지역을 유지한다");
  globalThis.fetch=async()=>Response.json({ids:[]});
  await m.search();assert.equal(m.state.region,"경북");
  // 설명에만 나온 곳이 고른 지역에 있어도 이름이 맞는 곳이 다른 지역에만 있으면 넓힌다.
  globalThis.fetch=async()=>Response.json({ids:["경북경주시1","전남보성군1"],named:["경북경주시1"]});
  m.enter("전남");await m.search();assert.equal(m.state.region,"전체");
  m.enter("경북");await m.search();assert.equal(m.state.region,"경북");
});
test("지도: 답을 기다리는 동안 지역을 바꿔도 새 지역을 되돌리지 않는다",async()=>{
  let answer;globalThis.fetch=()=>new Promise(ok=>{answer=()=>ok(Response.json({ids:["경북경주시1"]}));});
  const m=open();m.enter("전남");const wait=m.search();m.enter("경북");answer();await wait;
  assert.equal(m.state.region,"경북");
  globalThis.fetch=async()=>Response.json({error:"x"},{status:500});
  await m.search();assert.equal(m.state.region,"경북");assert.ok(m.state.error);
});
test("지도: 위치를 켜면 가까운 곳만 보고, 반경과 지역은 함께 쓰지 않는다",()=>{
  const m=open();m.enter("전남");m.locate({lat:35,lng:127});
  assert.equal(m.state.region,"전체");assert.equal(m.state.km,10);assert.equal(map(m).points.length,many.length);
  m.enter("경북");assert.equal(m.state.km,0);m.changeKm(5);assert.equal(m.state.region,"전체");
});
test("지도: 한 번에 그리는 핀의 수를 넘으면 이름으로 보여 준다",()=>{
  const located=fill(PINS+1,"전남","보성군"),base={guided:true,region:"전체",narrowed:true};
  assert.deepEqual(layerFor({...base,located}).map(a=>a.key),["전남"]);
  assert.equal(layerFor({...base,located:located.slice(1)}),null);
  assert.equal(layerFor({...base,region:"전남 보성군",located}),null);
});
test("이름표: 겹치지 않게 벌리고 지도 밖으로 나가지 않는다",()=>{
  const frame={width:320,height:380},boxes=Array.from({length:17},(_,i)=>({x:150+i%4*9,y:120+(i>>2)*11,w:46,h:30}));
  const moved=separate(boxes,frame).map((d,i)=>({x:boxes[i].x+d.dx,y:boxes[i].y+d.dy}));
  for(const [i,a] of moved.entries()){
    assert.ok(a.x>=23&&a.x<=297&&a.y>=15&&a.y<=365);
    for(const b of moved.slice(i+1))assert.ok(Math.abs(a.x-b.x)>=46||Math.abs(a.y-b.y)>=30,"겹침");
  }
  assert.deepEqual(separate([{x:-50,y:9,w:40,h:30}],frame),[{dx:0,dy:0}]);
  assert.equal(separate([{x:50,y:50,w:40,h:30},{x:50,y:50,w:40,h:30}],frame).filter(d=>d.dx||d.dy).length,2);
});
test("지역 그림: 시도 17곳에 그림과 바깥선이 있고 두 고성군을 가른다",()=>{
  assert.deepEqual(Object.keys(PICTURE).sort(),[...provinces].sort());assert.deepEqual(Object.keys(OUTLINES).sort(),[...provinces].sort());
  assert.notEqual(shapeOf("강원 고성군"),shapeOf("경남 고성군"));
  assert.ok(shapeOf("전남 보성군"));assert.notDeepEqual(shapeOf("서울 중구").box,shapeOf("부산 중구").box,"이름이 같은 구는 도시로 가른다");assert.equal(shapeOf("대구 중구"),undefined,"구 지도는 서울과 부산에만 있다");assert.equal(shapeOf("대구 달성군"),undefined);
  assert.equal(regionName("전남 보성군"),"전남 보성군");assert.equal(regionName("전체"),"전국");
});

// 여행 탐색의 단계
const tag=(id,name)=>({id,name,aliases:[],translations:{},groups:[],active:true});
const registry={tags:[tag(1,"사찰"),tag(2,"고택"),tag(3,"한옥"),tag(4,"온천")]};
const spots=[at("a","전남","보성군",{tags:["사찰","고택"]}),at("b","전남","순천시",{tags:["사찰"]}),at("c","경북","경주시",{tags:["한옥"]}),
  at("d","전남","순천시",{tags:["한옥"],group:"스토어",category:"소장거리"}),at("e","전남","순천시",{tags:["한옥"],group:"음식",category:"음식"})];
function fakeApp(state={}){
  const app={seq:0,openSeq:0,runs:[],state:{page:"home",region:"전체",category:"전체",tags:[],pickerId:0,items:spots,meta:{tagRegistry:registry},prefs:{enabled:false,tags:[]},user:null,...state},
    setState(p,cb){app.state={...app.state,...(typeof p==="function"?p(app.state):p)};cb?.();},
    remember(...a){remember(app,...a);},run(move,patch){app.runs.push(patch);app.setState({step:null,...patch});},go(){},activeTags:x=>x,notify(){}};
  return app;
}
const step=app=>nodes(exploreSteps(app)).find(x=>x.type===Guide);
const body=(app,name)=>nodes(live(new Guide(step(app).props)).render()).find(x=>x.type?.name===name);
const button=app=>words(live(new Guide(step(app).props)).render()).match(/(이전)?((\d+곳 )?탐색 개시|다음)$/)?.[2];
const stack=[];
globalThis.location={href:"/",hash:""};
globalThis.history={pushState:s=>{stack.push(s);history.state=s;},replaceState:s=>{stack[stack.length-1]=s;history.state=s;}};

test("탐색: 지역, 시·군, 분류, 종류를 차례로 묻고 탐색 개시로 끝나며, 뒤로 가기는 한 단계씩 돌아온다",async()=>{
  stack.length=0;stack.push(null);
  const app=fakeApp();goStep(app,"region");
  assert.equal(step(app).props.region,"전체","처음에는 전국이 골라져 있다");
  const next=()=>nodes(live(new Guide(step(app).props)).render()).filter(x=>x.type==="button"&&/primary/.test(x.props.className)).at(-1).props;
  assert.equal(next().disabled,false,"고르지 않아도 전국으로 넘어간다");
  step(app).props.setRegion("전남");assert.equal(app.state.step,"region","고르기만 해서는 넘어가지 않는다");
  assert.equal(next().disabled,false);next().onClick();
  assert.equal(app.state.step,"district");step(app).props.setRegion("전남 순천시");next().onClick();
  assert.equal(app.state.step,"kind");step(app).props.setCategory("관광지");next().onClick();
  assert.equal(app.state.step,"sub");assert.equal(app.runs.length,0,"고르는 동안에는 검색하지 않는다");
  assert.equal(button(app),"탐색 개시","단추에 장소 수를 적지 않는다");
  app.setState({tags:["사찰"]});next().onClick();
  assert.equal(app.runs[0].manual,true);assert.deepEqual(app.state.tags,[],"전에 고른 태그는 비우고 찾는다");assert.equal(app.state.step,null);assert.ok(!("launch" in app.state),"장면 없이 바로 결과를 연다");
  assert.deepEqual(stack.map(x=>x?.nadeuri.step),[undefined,"region","district","kind","sub",null],"답을 기다리지 않고 결과의 방문 기록을 남긴다");
  let asked=0;globalThis.fetch=async()=>{asked++;return Response.json({});};
  history.state=stack[4];await restore(app);assert.equal(app.state.step,"sub");assert.equal(app.state.category,"관광지");
  step(app).props.back();assert.equal(app.state.step,"kind");step(app).props.go("region");assert.equal(app.state.step,"region");
  history.state=stack[1];await restore(app);assert.equal(app.state.step,"region");assert.equal(asked,0);
});
test("지도: 탐색 단추와 같은 수를 보여 주고, 스토어는 분류로 고르거나 찾을 때만 나온다",()=>{
  const items=[...many,at("shop","경북","경주시",{group:"스토어",category:"소장거리"}),at("both","경북","경주시",{group:"관광지",menus:["숙소"]}),at("copy","경북","경주시",{duplicateOf:"both"})];
  const m=open({items});m.enter("경북");
  const count=()=>m.rows().rows.length;
  assert.equal(count(),placesIn(items,"경북","2030-01-01").length);assert.equal(count(),101);
  m.setState({group:"숙소"});assert.equal(count(),1,"두 메뉴에 나오는 곳은 지도에서도 두 분류에 나온다");
  m.setState({group:"스토어"});assert.equal(count(),1);
  m.setState({group:"전체",ids:["shop"],named:new Set()});assert.equal(count(),1,"이름으로 찾은 스토어는 보여 준다");
  const few=live(new MapExplore({items:items.slice(-3),select(){}}));assert.equal(few.rows().rows.length,2,"찜한 곳처럼 적은 목록에서는 스토어를 빼지 않는다");
});
test("지도: 전국을 고른 사람에게 지역을 다시 묻지 않는다",()=>{
  const m=open();assert.match(words(m.render()),/지역을 선택해 주세요/);
  m.enter("전체");assert.doesNotMatch(words(m.render()),/지역을 선택해 주세요/);assert.match(words(m.render()),/검색 결과 370곳/);
  m.reset();assert.match(words(m.render()),/지역을 선택해 주세요/);
});
test("탐색 개시를 누르면 장면 없이 바로 결과를 열고, 모든 단계가 같은 모양이다",()=>{
  assert.ok(!existsSync("apps/web/src/features/region/launch.js"));
  const css=readFileSync("apps/web/src/shared/region.css","utf8"),main=readFileSync("apps/web/src/app/main.js","utf8"),picker=readFileSync("apps/web/src/features/search/picker.js","utf8");
  assert.doesNotMatch(css,/rg-launch|rg-ticket|rg-voyage/);assert.doesNotMatch(main,/Launch|launch/);
  assert.doesNotMatch(css,/\.at-(region|kind|sub|district) \.rg-pick/,"단계마다 배치를 달리하지 않는다");assert.doesNotMatch(css+picker,/rg-options\.big|big:true/,"분류 단추만 크게 그리지 않는다");
  assert.match(css,/\.rg-pick \{display:grid;grid-template-columns:auto minmax\(0,1fr\)/);
});
test("탐색: 전국과 세종은 시·군을 묻지 않고, 없는 분류와 종류는 보이지 않는다",()=>{
  const items=[...spots,at("s","세종"),at("s2","세종")];
  assert.deepEqual(stepsFor(items,"세종",null,"음식"),["region","kind","sub"]);assert.deepEqual(stepsFor(items,"전체",null,"음식"),["region","kind","sub"]);assert.deepEqual(stepsFor(items,"전남",null,"음식"),["region","district","kind","sub"]);
  assert.deepEqual(stepsFor(items,"전남",null,"전체"),["region","district","kind"]);
  assert.ok(stepsFor(items,"세종","district").includes("district"),"보던 단계는 남는다");
  const kinds=body(fakeApp({step:"kind",region:"경북",items}),"KindStep");
  assert.doesNotMatch(words(kinds.type(kinds.props)),/음식|액티비티|0곳/);
  assert.ok(subsHere(placesIn(items,"경북","2030-01-01"),"관광지").every(x=>x.n>0));
});
test("지도 탐색: 장소가 많으면 같은 순서로 묻고 마지막에 고른 조건으로 지도를 연다",()=>{
  assert.deepEqual(mapStep(spots),{},"시연 자료처럼 적으면 묻지 않는다");assert.equal(mapStep(many).step,"region");
  const app=fakeApp({page:"map",items:many});goStep(app,"region");assert.equal(app.state.page,"map");
  step(app).props.setRegion("전남 보성군");step(app).props.setCategory("관광지");goStep(app,"sub");step(app).props.next(150);
  assert.equal(app.runs.length,0);assert.equal(app.state.step,null);assert.equal(stack.at(-1).nadeuri.page,"map");
  const m=open({view:app.mapView,again(){}});assert.equal(map(m).points.length,150);assert.equal(m.state.region,"전남 보성군");assert.ok(nodes(m.render()).some(x=>x.type===Restart));
  startOver(app);assert.equal(app.state.page,"map");assert.equal(app.state.step,"region");
  step(app).props.nearby({lat:35,lng:127});assert.equal(app.mapView.km,10);assert.equal(app.mapView.region,"전체");
});
test("지도: 고른 태그는 열자마자 서버에서 찾고, 초기화하면 태그도 지운다",async()=>{
  const sent=[];globalThis.fetch=async(_,o)=>{sent.push(JSON.parse(o.body));return Response.json({ids:["전남보성군1"]});};
  const m=open({view:{q:"",group:"관광지",tags:["사찰"],region:"전남",bounds:null,km:0}});await settle();
  assert.deepEqual([sent[0].tags,sent[0].category,sent[0].manual,sent[0].scope],[["사찰"],"관광지",true,"travel"]);
  assert.deepEqual(map(m).points.map(p=>p.id),["전남보성군1"]);
  m.reset();assert.deepEqual(m.state.tags,[]);assert.equal(m.state.ids,null);
});
const plates=tree=>nodes(tree.props.children.find(x=>x?.key==="names")).filter(x=>x.type?.name==="Plate").map(x=>x.props);
test("전국 지도: 단추와 같은 17곳을 하나씩 고르고, 도를 골라도 그 안의 광역시는 덮지 않는다",()=>{
  const chose=[],korea=KoreaArt({value:"경기",choose:v=>chose.push(v)}),list=plates(korea);
  assert.deepEqual(list.map(x=>x.text).sort(),[...provinces].sort());assert.ok(list.every(x=>!x.text.includes("·")));
  assert.equal(list.at(-1).text,"경기","고른 곳의 이름을 맨 위에 그린다");assert.deepEqual(list.filter(x=>x.on).map(x=>x.text),["경기"]);
  assert.equal(korea.props.children.find(x=>x.key==="sod경기").props.shape.d,outlineOf("경기").d);
  const spots=korea.props.children.filter(x=>x?.type?.name==="Spot");assert.ok(spots.findIndex(x=>x.key==="서울")>spots.findIndex(x=>x.key==="경기"),"서울이 경기에 가리지 않는다");
  spots.find(x=>x.key==="서울").props.onClick();list.find(x=>x.text==="세종").onClick();assert.deepEqual(chose,["서울","세종"]);
  assert.deepEqual(plates(KoreaArt({regions:["전남","경북"],choose(){}})).map(x=>x.text).sort(),["경북","전남"],"장소가 있는 곳만 고른다");
});
test("이름표: 어느 언어에서도 전국 지도의 이름이 서로 겹치지 않는다",()=>{
  globalThis.document.documentElement??={};
  for(const lang of ["ko","en","ja"]){
    setLocale(lang);
    const box=plates(KoreaArt({choose(){}})).map(x=>({...x,w:(x.text.length*(/[a-z]/i.test(x.text)?.6:.94)+1.1)*x.size,h:x.size*1.6}));
    box.forEach((a,i)=>box.slice(i+1).forEach(b=>assert.ok(Math.abs(a.x-b.x)>=(a.w+b.w)/2-3||Math.abs(a.y-b.y)>=(a.h+b.h)/2-3,lang+" "+a.text+" "+b.text)));
  }
  setLocale("ko");
});
test("이름표: 지도가 작아 읽을 수 없으면 고른 곳의 이름만 읽을 수 있는 크기로 적는다",()=>{
  const m=new RegionMap({value:"경기 용인시",level:1}),marks={},box=LANDS.경기.box;
  const size=LandArt({province:"경기",districts:["경기 용인시"],value:"경기 용인시",choose(){}}).props.children.find(x=>x.key==="names").props["data-size"];
  m.land={querySelector:()=>({dataset:{size}}),classList:{toggle(k,v){marks[k]=v;}}};
  const at=px=>{const w=px/size*box[2];m.readable([w,w/RATIO]);return marks.few;};
  assert.equal(at(7.5),true);assert.equal(at(8.5),false);
});
test("시도 지도: 시·군과 서울·부산의 구를 고르고, 그 밖의 광역시는 도시 하나로 그린다",()=>{
  const chose=[],districts=["전남 보성군","전남 순천시"],land=value=>LandArt({province:"전남",districts,value,choose:v=>chose.push(v)});
  assert.ok(land("전남").props.children[0].key==="sod");assert.equal(land("전남 순천시").props.children[0].key,"sod전남 순천시");
  const size=Object.fromEntries(plates(land("전남")).map(x=>[x.text,x.size]));assert.ok(size.순천>size.보성);
  plates(land("전남"))[0].onClick();assert.deepEqual(chose,["전남 보성군"]);
  assert.match(words(land("전남")),/광주/,"붙어 있는 광역시는 이름만 적는다");assert.ok(!plates(land("전남")).some(x=>x.text==="광주"));
  const seoul=LandArt({province:"서울",districts:["서울 종로구","서울 중구"],value:"서울 중구",choose(){}});
  assert.deepEqual(plates(seoul).map(x=>[x.text,x.on]),[["종로구",false],["중구",true]]);assert.equal((wholeOf("서울",[]).d.match(/M/g)||[]).length>=25,true,"서울 전체는 모든 구를 덮는다");
  assert.deepEqual(plates(LandArt({province:"대구",districts:["대구 중구","대구 달성군"],value:"대구 중구",choose(){}})).map(x=>x.text),["대구"]);
  assert.deepEqual(plates(LandArt({province:"세종",districts:[],value:"세종",choose(){}})).map(x=>x.text),["세종"]);
});
test("지도 그림: 17곳의 파일이 있고 가로세로 비율이 같으며, 고를 땅이 그림 안에 있다",()=>{
  assert.deepEqual(Object.keys(LANDS).sort(),[...provinces].sort());
  for(const [name,{file,box}] of Object.entries(LANDS)){
    assert.ok(existsSync(`apps/web/public/assets/region/${file}.webp`),file);assert.ok(Math.abs(box[2]/box[3]-RATIO)<.01,name);
    const [x0,y0,x1,y1]=outlineOf(name).box;assert.ok(x0>=box[0]&&y0>=box[1]&&x1<=box[0]+box[2]&&y1<=box[1]+box[3],name);
  }
  for(const file of ["korea","grass","edge"])assert.ok(existsSync(`apps/web/public/assets/region/${file}.webp`),file);
});
test("카메라: 시·군을 고르면 반쯤, 다음 단계에서 끝까지 다가가고 그림 밖은 보이지 않는다",()=>{
  const f=[600,Math.round(600/RATIO)],at=(value,level)=>Object.assign(new RegionMap({value,level}),{}).camera(f);
  const far=at("경기",0),whole=at("경기",1),half=at("경기 용인시",1),full=at("경기 용인시",2);
  assert.equal(far.mix,0);assert.equal(whole.mix,1);assert.ok(Math.abs((half.s-whole.s)/(full.s-whole.s)-.5)<1e-6);
  assert.equal(at("전체",2).mix,0,"전국은 다가가지 않는다");assert.equal(at("대구 중구",2).s,at("대구",2).s,"구 그림이 없으면 도시 전체를 본다");
  for(const name of ["경기 연천군","경북 울릉군","전남 신안군","서울 강서구","부산 기장군"])for(const level of [1,2]){
    const c=at(name,level),[x,y,w,h]=LANDS[name.split(" ")[0]].box,e=1e-6;
    assert.ok(c.x-f[0]/c.s/2>=x-e&&c.x+f[0]/c.s/2<=x+w+e&&c.y-f[1]/c.s/2>=y-e&&c.y+f[1]/c.s/2<=y+h+e,name);
  }
});
test("카메라: 처음과 끝이 정확하고 가운데가 한쪽으로 튀지 않으며, 같은 배율에서는 옆으로만 옮긴다",()=>{
  const a={x:600,y:900,s:.35,f:[330,480]},b={x:365,y:390,s:2.1,f:[600,472]};
  assert.ok(ease(0)===0&&ease(1)===1);
  for(const [e,c] of [[0,a],[1,b]])for(const k of ["x","y","s"])assert.ok(Math.abs(between(a,b,e)[k]-c[k])<1e-9,k+e);
  let last=a.x;for(let e=.05;e<=1;e+=.05){const c=between(a,b,e);assert.ok(c.x<=last+1e-9);last=c.x;}
  assert.equal(between(a,{...a,x:700},.5).x,650);
});
test("시와 구가 붙은 값은 시·군 목록에 따로 세우지 않는다",()=>{
  const odd=at("x","전북","전주시완산구"),items=[odd,at("y","전북","전주시"),at("z","전북","남원시")];
  assert.deepEqual(districtsHere(items,"전북").map(x=>x.value).sort(),["전북 남원시","전북 전주시"]);assert.equal(placesIn(items,"전북","2030-01-01").length,3);
});
test("탐색: 내 주변에서 찾으면 반경으로 결과를 연다",()=>{
  const app=fakeApp({step:"region"});step(app).props.nearby({lat:35,lng:127});
  assert.equal(app.state.nearbyFilter.km,10);
});
test("탐색: 분류를 고르지 않으면 종류를 묻지 않고 분류 단계에서 탐색 개시가 나온다",()=>{
  const app=fakeApp({step:"kind",region:"전남"});
  assert.equal(button(app),"탐색 개시");assert.equal(step(app).props.next.length,0);
  step(app).props.setCategory("관광지");assert.equal(button(app),"다음");
  step(app).props.setCategory("전체");step(app).props.next();assert.equal(app.state.step,null);assert.equal(app.runs.length,1);
  const odd=fakeApp({step:"sub",region:"전남"});assert.equal(step(odd).props.step,"kind","분류 없이 종류 단계로 돌아오면 분류를 묻는다");
});
test("탐색: 메뉴에서 분류를 누르면 지역을 고르지 않았어도 바로 결과를 보여 준다",()=>{
  assert.deepEqual(firstStep("음식",spots),{step:null,region:"전체"});
  const app=fakeApp({step:"region",category:"음식"});step(app).props.setRegion("전남");assert.equal(app.state.category,"음식");
  step(app).props.setRegion("경북");assert.equal(app.state.category,"전체","그 지역에 없는 분류는 남기지 않는다");step(app).props.setRegion("전남");
  assert.deepEqual(firstStep("음식",spots),{step:null,region:"전남"});assert.deepEqual(firstStep("전체",spots),{step:"kind",region:"전남"});
  startOver(app);assert.equal(app.state.step,"region");assert.deepEqual(firstStep("전체",spots),{step:"region"});assert.deepEqual(firstStep("음식",spots),{step:null,region:"전체"},"처음으로를 누른 뒤에도 메뉴는 결과를 연다");
  step(app).props.setRegion("전체");assert.equal(step(app).props.region,"전체");
  assert.deepEqual(firstStep("음식",spots),{step:null,region:"전체"});assert.deepEqual(firstStep("전체",spots),{step:"region"});
});
test("탐색: 스토어와 다른 지역은 세지 않는다",()=>{
  const here=placesIn(spots,"전남","2030-01-01");
  assert.deepEqual(here.map(p=>p.id),["a","b","e"]);
});
test("새 화면 문구는 세 언어에 있고 새 CSS는 규칙을 지킨다",()=>{
  const css=readFileSync("apps/web/src/shared/region.css","utf8");
  assert.doesNotMatch(css,/!important|linear-gradient|box-shadow|@layer/);
  assert.match(readFileSync("apps/web/index.html","utf8"),/shared\/region\.css/);
  const files=["features/search/picker.js","features/mapExplore.js","features/region/pick.js","features/region/draw.js"].map(f=>readFileSync("apps/web/src/"+f,"utf8")).join("\n");
  const used=[...files.matchAll(/\b(?:t|title)\("([^"]*[가-힣][^"]*)"\)/g)].map(m=>m[1]);assert.ok(used.length>15);
  for(const l of ["ko","en","ja"]){const d=JSON.parse(readFileSync(`apps/web/src/locales/${l}.json`,"utf8"));assert.deepEqual(used.filter(k=>!(k in d)),[],l);}
});
test("지도: 한 그림 안의 조각은 key가 겹치지 않아, 다른 곳을 고르면 앞의 잔디가 지워진다",()=>{
  const once=(view,name)=>{const k=view.props.children.filter(Boolean).map(x=>x.key);assert.equal(new Set(k).size,k.length,name);};
  for(const name of ["전남","서울","세종",null])once(KoreaArt({value:name,choose(){}}),"전국 "+name);
  for(const value of ["전남 순천시","전남"])once(LandArt({province:"전남",districts:["전남 순천시","전남 보성군"],value,choose(){}}),"시·군 "+value);
});
test("탐색: 고른 곳을 한 번 더 누르면 고르기를 푼다",()=>{
  const app=fakeApp({step:"region"});step(app).props.setRegion("전남");assert.equal(step(app).props.region,"전남");
  step(app).props.setRegion("전남");assert.equal(step(app).props.region,"전체","지역 단계에서는 기본값인 전국으로 돌아간다");
  assert.match(words(live(new Guide(step(app).props)).render()),/다음$/);
  step(app).props.setRegion("경북");assert.equal(step(app).props.region,"경북","다른 곳을 누르면 그곳으로 바뀐다");
  const town=fakeApp({step:"district",region:"전남 순천시"});step(town).props.setRegion("전남 순천시");assert.equal(step(town).props.region,"전남","시·군은 도 전체로 돌아간다");
  step(town).props.setRegion("전남");assert.equal(step(town).props.region,"전남","시·군 단계에서 도 전체는 그대로 둔다");
});
test("탐색: 여행 탐색과 지도 탐색은 고른 지역을 따로 기억한다",async()=>{
  const {areaNow,keepArea}=await import("../apps/web/src/features/region/area.js");
  const app=fakeApp({step:"region"});step(app).props.setRegion("전남");
  assert.equal(areaNow(),"전남");assert.equal(areaNow("map"),null,"여행 탐색에서 고른 지역이 지도 탐색에 따라가지 않는다");
  assert.equal(mapStep(many).step,"region","지도 탐색은 처음부터 묻는다");assert.equal(firstStep("전체",many).step,"kind");
  const map=fakeApp({step:"region",page:"map"});step(map).props.setRegion("경북");assert.equal(areaNow("map"),"경북");assert.equal(areaNow(),"전남");
  startOver(map);assert.equal(areaNow("map"),null);assert.equal(areaNow(),"전남","지도 탐색에서 다시 골라도 여행 탐색의 지역은 남는다");
  keepArea(null);assert.equal(open().state.region,"전체");keepArea("전남");assert.equal(open().state.region,"전체","지도 탐색 화면도 여행 탐색의 지역을 쓰지 않는다");
  keepArea("경북","map");assert.equal(open().state.region,"경북");
});
test("지역 고르기 화면: 이전·다음 단추는 고를 것 바로 뒤에 있고, 아래 안내 줄은 이 화면에서만 뺀다",()=>{
  const view=live(new Guide(step(fakeApp({step:"region"})).props)).render(),pick=view.props.children.find(x=>x?.props?.className==="rg-pick"),body=pick.props.children.at(-1);
  assert.equal(body.props.className,"rg-body");assert.equal(body.props.children.at(-1).props.className,"rg-foot");assert.ok(!view.props.children.some(x=>x?.props?.className==="rg-foot"));
  const main=readFileSync("apps/web/src/app/main.js","utf8"),css=readFileSync("apps/web/src/shared/region.css","utf8");
  assert.match(main,/!\(s\.step && \["explore", "map"\]\.includes\(s\.page\)\) && h\(\s*"footer"/);
  assert.match(css,/\.at-region \.rg-buttons \{--pic:[^;]+;grid-template-columns:repeat\(5,/,"묶음 아홉과 전국을 두 줄로 놓는다");assert.doesNotMatch(css,/!important/);
});
test("지역 고르기 화면: 화면 제목은 읽기 도구용으로만 남고, 넓은 화면은 스크롤 없이 들어오게 여백을 줄인다",()=>{
  for(const [page,name] of [["explore","여행 탐색"],["map","지도 탐색"]]){
    const top=exploreSteps(fakeApp({step:"region",page})).props.children[0];
    assert.equal(top.type,"h1");assert.equal(top.props.className,"rg-title");assert.equal(top.props.children,name);
  }
  const css=readFileSync("apps/web/src/shared/region.css","utf8");
  assert.match(css,/\.rg-title \{position:absolute;width:1px;height:1px/);
  assert.match(css,/@media \(min-width:769px\) \{[^@]*\.app\.integrated:has\(\.rg-guide\) \.content \{min-height:0\}/);
  assert.match(css,/@media \(max-width:768px\) \{[^@]*\.rg-body \{display:contents\}/,"아래 탭이 있는 화면에서는 단추가 화면 밑에 붙는다");
});
test("지역 고르기 화면: 제목 아래에 같은 말을 되풀이하는 안내 문장을 두지 않는다",()=>{
  for(const s of ["region","district","kind"]){
    const body=nodes(live(new Guide(step(fakeApp({step:s,region:s==="region"?"전체":"전남"})).props)).render()).filter(x=>x.type==="p");
    assert.equal(body.length,0,s);
  }
  const src=readFileSync("apps/web/src/features/search/picker.js","utf8");assert.doesNotMatch(src,/지도나 이름을 눌러 주세요|고르지 않으면 전체에서 찾아요/);
  for(const l of ["ko","en","ja"])assert.ok(!("고르지 않으면 전체에서 찾아요." in JSON.parse(readFileSync(`apps/web/src/locales/${l}.json`,"utf8"))),l);
});
test("지역 고르기 화면: 고를 것의 수에 맞춰 칸 수를 정해 넓은 화면의 남는 자리를 채운다",()=>{
  for(const [n,cols,rows] of [[1,2,1],[3,2,2],[4,2,2],[5,3,2],[9,3,3],[16,4,4],[19,5,4],[21,6,4],[30,6,5],[34,7,5]])assert.deepEqual({...gridFor(n)},{cols,rows},String(n));
  const css=readFileSync("apps/web/src/shared/region.css","utf8"),src=readFileSync("apps/web/src/features/search/picker.js","utf8");
  assert.match(src,/className:"rg-options c"\+grid\.cols,style:\{"--cols":grid\.cols,"--rows":grid\.rows\}/);
  assert.match(css,/\.rg-guide \{[^}]*display:flex;flex-direction:column;box-sizing:border-box;min-height:calc\(100dvh - var\(--top\) - 45px\)\}/);
  assert.match(css,/\.rg-pick:has\(\.c7\) \{--room:34vw\}/);
});
test("지역 고르기 화면: 단계가 바뀌어도 지도 칸, 제목, 이전과 다음 단추가 같은 자리에 있다",()=>{
  const css=readFileSync("apps/web/src/shared/region.css","utf8");
  // 시·군, 분류, 종류 단계는 지도 칸의 너비가 같아 오른쪽 칸이 같은 자리에서 시작한다.
  assert.match(css,/\.rg-pick \{--room:44vw\}/);
  assert.match(css,/\.rg-pick:has\(\.rg-options\) \{grid-template-columns:calc\(var\(--room\) \+ 14px\) minmax\(0,1fr\)\}/);
  // 이전과 다음은 너비와 글씨가 정해져 있고, 다음은 이전이 있든 없든 칸의 한가운데에 있다.
  assert.match(css,/\.rg-foot \.btn \{flex:none;box-sizing:border-box;width:var\(--back\);min-width:0;padding:0 8px;font-size:18px\}/);
  assert.match(css,/\.rg-foot \.primary,\.rg-foot \.fin \{width:240px\}/);
  assert.match(css,/\.rg-foot \.btn:not\(\.primary\) \{margin-left:calc\(-12px - var\(--back\)\)\}/);
  // 지도와 고를 것 아래에 자기 줄이 있어 지도와 시·군 이름을 가리지 않고, 창이 낮으면 화면 밑에 붙는다.
  assert.match(css,/@media \(min-width:769px\) \{[^@]*\.rg-body \{display:contents\}[^@]*\.rg-foot \{--back:112px;grid-column:1\/-1;bottom:0;/);
  assert.match(css,/\.rg-foot \{position:sticky;/);assert.doesNotMatch(css,/\.rg-foot \{position:(static|absolute)/);
  // 순서 줄의 양쪽 여백이 같다.
  assert.match(css,/\.rg-path \{padding-left:15\.5%;padding-right:15\.5%\}/);assert.match(css,/\.rg-path li:last-child \{flex:none\}/);
});
test("제주 그림: 회색 돌하르방이고 모자, 눈, 코, 배에 얹은 두 손, 돌 구멍이 있다",async()=>{
  const {ART}=await import("../apps/web/src/features/scratch/art.js"),a=ART.hareubang;
  assert.equal((a.match(/<ellipse /g)||[]).length,2);assert.ok((a.match(/<circle /g)||[]).length>=10);assert.match(a,/fill:#a7acb4/);assert.doesNotMatch(a,/class=/);
});
test("내 주변 검색: 뒤로 가면 반경은 돌아오고, 위치는 방문 기록에 적지 않는다",async()=>{
  const had=globalThis.history;let saved;
  globalThis.history={state:null,replaceState(s){saved=JSON.parse(JSON.stringify(s));},pushState(s){saved=JSON.parse(JSON.stringify(s));}};
  globalThis.fetch=async()=>Response.json({results:[],conditions:{}});
  const said=[],make=(state)=>({state,openSeq:0,seq:0,notify:x=>said.push(x),setState(patch,done){Object.assign(this.state,patch);done?.();}});
  try{
    setLocation({lat:35.123456,lng:129.654321});
    const {currentLocation}=await import("../apps/web/src/features/nearby.js"),base={page:"explore",region:"전체",category:"전체",tags:[],items:many,sort:"가까운 순"};
    const a=make({...base,nearbyFilter:{origin:currentLocation(),km:10}});
    remember(a);const near=saved;
    assert.equal(near.nadeuri.nearKm,10);assert.doesNotMatch(JSON.stringify(near),/35\.12|129\.65/);
    // 홈에 갔다가 돌아오면 그대로다.
    const back=async(app,route)=>{globalThis.history.state=route;await restore(app);return app.state;};
    let s=await back(make({page:"home",items:many,nearbyFilter:null}),near);
    assert.deepEqual(s.nearbyFilter,{origin:currentLocation(),km:10});assert.equal(s.sort,"가까운 순");assert.equal("nearKm" in s,false);assert.deepEqual(said,[]);
    // 켜지 않았던 화면으로 돌아가면 같은 화면이어도 끈다.
    const off=make(base);delete off.state.nearbyFilter;off.state.sort="추천순";remember(off);
    s=await back(make({...base,nearbyFilter:{origin:currentLocation(),km:10}}),saved);assert.equal(s.nearbyFilter,null);
    // 상세 화면의 기록에는 적지 않는다. 새로고침해도 엉뚱한 안내가 뜨지 않는다.
    remember(make({...base,page:"place",nearbyFilter:{origin:currentLocation(),km:10}}));assert.equal(saved.nadeuri.nearKm,undefined);
    // 새로고침으로 위치를 잊었으면 조건과 정렬을 풀고 알린다.
    clearLocation();
    s=await back(make({page:"home",items:many,nearbyFilter:null}),near);
    assert.equal(s.nearbyFilter,null);assert.notEqual(s.sort,"가까운 순");assert.equal(said.length,1);
  }finally{globalThis.history=had;clearLocation();}
});
test("내 주변 검색: 밖에서 조건이 돌아오면 버튼과 반경이 맞는다",()=>{
  const value={origin:{lat:35,lng:129},km:30},f=live(new NearbyFilter({value:null,onChange(){}}));
  assert.equal(f.state.enabled,false);
  const prev=f.props;f.props={...prev,value};f.componentDidUpdate(prev);
  assert.equal(f.state.enabled,true);assert.equal(f.state.km,30);assert.equal(f.state.origin,value.origin);
});
test("지도: 필터를 초기화하거나 검색어 없이 분류를 바꾸면 실패 문구도 지운다",async()=>{
  globalThis.fetch=async()=>Response.json({error:"잠시 후 다시"},{status:503});
  const m=open();m.alive=true;m.setState({q:"한옥"});await m.search();assert.equal(m.state.error,"잠시 후 다시");
  m.reset();assert.equal(m.state.error,"");
  m.setState({q:"한옥"});await m.search();m.setState({q:""});m.changeGroup("숙소");assert.equal(m.state.error,"");
});
test("지도 탐색 결과: 넓은 화면에서는 화면 높이에 맞추고 목록만 안에서 넘긴다. 지도 높이는 CSS가 정한다",()=>{
  const css=readFileSync("apps/web/src/shared/region.css","utf8"),src=readFileSync("apps/web/src/features/mapExplore.js","utf8"),main=readFileSync("apps/web/src/app/main.js","utf8");
  assert.match(src,/height:'var\(--map-h,540px\)'/,"좁은 화면과 CSS가 없는 곳에서는 전과 같은 540px다");
  const wide=css.slice(css.indexOf("/* 지도 탐색의 결과 화면."));
  assert.match(wide,/^[^{]*\n@media \(min-width:1101px\) \{/);
  assert.match(wide,/\.app\.integrated:has\(\.map45-explore\) \.content \{[^}]*height:calc\(100dvh - var\(--top\) - 45px\)/);assert.match(wide,/\.content > \.map45-explore \{flex:1;min-height:0\}/);assert.match(wide,/\.map45-explore \{[^}]*--map-h:auto;/);
  assert.match(wide,/\.map45-explore \.map45-results \{max-height:none;/);assert.match(wide,/\.map45-explore \.map45-canvas \{flex:1;min-height:0\}/);
  assert.doesNotMatch(wide,/grid-template-columns:[^;]*fr[^;]*fr[^;]*;[^}]*\}\s*\.map45-explore \.map45-layout/,"목록과 지도의 가로 비율은 바꾸지 않는다");
  assert.doesNotMatch(css,/\.footer[^{}]*\{[^}]*display:none/,"약관과 사진 제공 안내는 감추지 않는다");assert.match(wide,/:has\(> \.footer details\[open\]\) \{height:auto\}/,"약관을 펼치면 페이지가 길어진다");assert.ok(main.length>0);
  const m=open();const view=m.render(),h1=nodes(view).find(x=>x.type==="h1");assert.ok(h1,"화면 제목은 읽기 도구를 위해 남긴다");
});
const NINE=["서울·경기","강원","충북","대전·충남","전북","광주·전남","대구·경북","부산·경남","제주"];
test("첫 화면: 지도와 단추가 같은 묶음 아홉이고, 이름에 없는 시도는 단추에 덧붙인다",()=>{
  const groups=groupsOf(provinces),chose=[];
  assert.deepEqual(groups.map(g=>g.value),NINE);assert.deepEqual(groups.flatMap(g=>g.parts).sort(),[...provinces].sort(),"17곳이 한 번씩 들어 있다");
  const korea=KoreaArt({grouped:true,regions:provinces,value:"인천",choose:v=>chose.push(v)}),list=plates(korea);
  assert.deepEqual(list.map(x=>x.text).sort(),[...NINE].sort());assert.deepEqual(list.filter(x=>x.on).map(x=>x.text),["서울·경기"],"안의 시도를 골라 두었어도 묶음이 눌려 있다");
  assert.equal(korea.props.children.find(x=>x.key==="sod서울·경기").props.shape.d,groupLand("경기").d);
  list.find(x=>x.text==="부산·경남").onClick();assert.deepEqual(chose,["부산·경남"]);
  const buttons=nodes(GroupButtons({groups,value:"서울·경기",choose:v=>chose.push(v)})).filter(x=>x.type==="button");
  assert.deepEqual(buttons.map(x=>words(x).replace(/\s/g,"")),["서울·경기+인천","강원","충북","대전·충남+세종","전북","광주·전남","대구·경북","부산·경남+울산","제주"]);
  assert.deepEqual(buttons.map(x=>x.props["aria-pressed"]),NINE.map(x=>x==="서울·경기"));
  assert.deepEqual(groupsOf(["서울","전남"]).map(g=>g.value),["서울","전남"],"장소가 있는 시도가 하나면 그 이름을 쓴다");
  assert.equal(groupFor(groups,"경기 수원시").value,"서울·경기");
});
test("묶음 안의 지도: 그 안의 시도만 고르고, 고르기 전에는 묶음 전체가 잔디다",()=>{
  const chose=[],group=groupsOf(provinces)[0],inside=KoreaArt({grouped:true,group,regions:provinces,value:"서울·경기",choose:v=>chose.push(v)});
  assert.deepEqual(plates(inside).map(x=>x.text).sort(),["경기","서울","인천"]);assert.ok(plates(inside).every(x=>!x.on));
  assert.ok(inside.props.children.some(x=>x?.key==="sod"));assert.ok(inside.props.over==="korea-parts","시도를 나눈 그림을 겹친다");
  plates(inside).find(x=>x.text==="인천").onClick();assert.deepEqual(chose,["인천"]);
  assert.deepEqual(plates(KoreaArt({grouped:true,group,regions:provinces,value:"인천",choose(){}})).filter(x=>x.on).map(x=>x.text),["인천"]);
  assert.ok(existsSync("apps/web/public/assets/region/korea-parts.webp"));
});
test("탐색: 묶음을 고르면 그 안의 시도를 묻고, 고르기 전에는 다음으로 가지 못한다",()=>{
  const items=[["서울","종로구","중구"],["인천","중구","연수구"],["경기","수원시","용인시"],["강원","강릉시","속초시"]].flatMap(([a,b,c])=>[...fill(3,a,b),...fill(3,a,c)]),app=fakeApp({items,category:"관광지"});
  assert.deepEqual(stepsFor(items,"서울·경기",null,"전체"),["region","part","district","kind"]);assert.deepEqual(stepsFor(items,"강원",null,"전체"),["region","district","kind"]);
  goStep(app,"region");step(app).props.setRegion("서울·경기");
  assert.equal(app.state.category,"관광지","묶음만 고른 동안에는 분류를 바꾸지 않는다");assert.deepEqual(firstStep("전체",items),{step:"region"},"묶음은 고른 지역으로 기억하지 않는다");
  const next=()=>nodes(live(new Guide(step(app).props)).render()).filter(x=>x.type==="button"&&/primary/.test(x.props.className)).at(-1).props;
  next().onClick();assert.equal(app.state.step,"part");assert.equal(next().disabled,true);
  step(app).props.setRegion("인천");assert.equal(next().disabled,false);
  step(app).props.setRegion("인천");assert.equal(app.state.region,"서울·경기","한 번 더 누르면 묶음으로 돌아간다");
  step(app).props.setRegion("서울");next().onClick();assert.equal(app.state.step,"district");
  step(app).props.back();step(app).props.back();assert.equal(app.state.step,"region");assert.equal(app.state.region,"서울");
  step(app).props.setRegion("서울·경기");assert.equal(app.state.region,"전체","눌려 있는 묶음을 누르면 전국으로 돌아간다");
});
test("지도 칸: 창 크기가 그대로여도 칸의 크기가 달라지면 그림을 다시 맞춘다",()=>{
  const m=live(new RegionMap({choose(){}}));let times=0;m.settle=()=>times++;
  m.side={clientWidth:300,clientHeight:400};m.edge=[300,400];m.resized();assert.equal(times,0,"단계가 바뀌며 이미 재 둔 크기면 움직임을 끊지 않는다");
  m.side.clientWidth=280;m.resized();assert.equal(times,1);
});

// 위치 설정과 추천 동의를 모달로 받는 흐름.
import test from "node:test";
import assert from "node:assert/strict";
import {live,nodes,settle,words} from "./planner-env.js";
const {LocationControl,NearbyFilter,NearbyPanel,setLocation,clearLocation,currentLocation}=await import("../apps/web/src/features/nearby.js");
const {locationAgreed,agreeLocation,refuseLocation,LocationConsent}=await import("../apps/web/src/features/locationConsent.js");
const {PlaceMap}=await import("../apps/web/src/features/map.js");
const {LocationUse}=await import("../apps/web/src/features/settings.js");
const {Modal}=await import("../apps/web/src/shared/modal.js");
const {ConsentPrompt}=await import("../apps/web/src/app/memberPrompts.js");
const button=(all,name)=>all.find(x=>x.type==="button"&&words(x)===name);
const modal=c=>nodes(c.render()).find(x=>x.type===Modal);
function control(t,props={}){
  const c=live(new LocationControl(props));c.componentDidMount();
  t.after(()=>{c.componentWillUnmount();clearLocation();});
  return c;
}
test("화면에는 버튼 하나만 있고 허용은 모달에서 눌러야 묻는다",async t=>{
  let asked=0,answer;
  const old=Object.getOwnPropertyDescriptor(navigator,"geolocation");
  t.after(()=>old?Object.defineProperty(navigator,"geolocation",old):delete navigator.geolocation);
  Object.defineProperty(navigator,"geolocation",{configurable:true,value:{getCurrentPosition:(ok,no)=>{++asked;answer={ok,no};}}});
  const c=control(t,{label:"내 주변 찾기"}),all=()=>nodes(c.render());
  assert.deepEqual(all().filter(x=>x.type==="button").map(words),["내 주변 찾기"]);assert.ok(!all().some(x=>x.type==="input"));
  await button(all(),"내 주변 찾기").props.onClick();assert.ok(modal(c));assert.equal(asked,0);assert.match(words(nodes(modal(c)).filter(x=>x.type?.name==="LocationTerms").map(x=>x.type())),/저장하지 않아요.*카카오모빌리티/);
  button(all(),"동의하고 현재 위치 사용").props.onClick();assert.equal(locationAgreed(),true);assert.equal(asked,1);assert.ok(all().filter(x=>x.type==="button"&&words(x)==="위치 확인 중…").every(x=>x.props.disabled),"찾는 동안 두 번 묻지 않는다");
  answer.no({code:1});assert.ok(modal(c),"거부하면 주소로 찾게 그대로 둔다");assert.match(words(c.render()),/거부됐어요/);
  button(all(),"현재 위치 사용").props.onClick();answer.ok({coords:{latitude:36,longitude:127,accuracy:12}});
  assert.equal(modal(c),undefined);assert.equal(currentLocation().lat,36);assert.ok(button(all(),"위치 변경"));
  await button(all(),"위치 변경").props.onClick();modal(c).props.close();assert.equal(modal(c),undefined);assert.equal(currentLocation().lat,36,"닫아도 정한 위치는 남는다");
});
test("이미 허용한 브라우저에서는 모달 없이 바로 찾고, 실패했을 때만 모달을 띄운다",async t=>{
  let asked=0,answer;
  const old=["geolocation","permissions"].map(k=>[k,Object.getOwnPropertyDescriptor(navigator,k)]);
  t.after(()=>old.forEach(([k,v])=>v?Object.defineProperty(navigator,k,v):delete navigator[k]));
  const put=(k,value)=>Object.defineProperty(navigator,k,{configurable:true,value});
  put("geolocation",{getCurrentPosition:(ok,no)=>{++asked;answer={ok,no};}});put("permissions",{query:async()=>({state:"granted"})});
  const c=control(t),other=control(t);refuseLocation();
  await c.start();assert.equal(asked,0,"브라우저가 허용했어도 우리 동의가 먼저다");assert.ok(modal(c));c.close();agreeLocation();
  await c.start();assert.equal(asked,1);assert.equal(modal(c),undefined);
  answer.no({code:3});assert.ok(modal(c));assert.equal(modal(other),undefined,"누르지 않은 쪽은 뜨지 않는다");
  c.close();await c.start();answer.ok({coords:{latitude:36,longitude:127,accuracy:9}});assert.equal(modal(c),undefined);assert.equal(currentLocation().lat,36);
  await c.start();assert.ok(modal(c),"위치 변경은 고를 수 있게 모달을 띄운다");
  clearLocation();c.close();put("permissions",{query:async()=>({state:"prompt"})});await c.start();assert.ok(modal(c));assert.equal(asked,2);
});
test("주소로 찾기는 늦은 답을 쓰지 않고, 고르면 닫힌다",async t=>{
  const old=globalThis.fetch,wait=[];t.after(()=>{globalThis.fetch=old;});
  globalThis.fetch=()=>new Promise(ok=>wait.push(matches=>ok(Response.json({matches}))));
  const c=control(t);c.setState({open:true,address:"경주"});
  const input=()=>nodes(c.render()).find(x=>x.type==="input");
  input().props.onKeyDown({key:"Enter",nativeEvent:{isComposing:true},preventDefault(){}});assert.equal(wait.length,0,"한글 조합 중의 Enter는 검색하지 않는다");
  input().props.onKeyDown({key:"Enter",preventDefault(){}});assert.equal(wait.length,1);
  input().props.onChange({target:{value:"전주"}});wait[0]([{address:"경주",lat:35,lng:129}]);await settle();assert.equal(c.state.matches.length,0);
  c.lookup();wait[1]([]);await settle();assert.match(words(c.render()),/주소를 찾지 못했어요/);
  c.lookup();wait[2]([{address:"전주시",lat:35.8,lng:127.1}]);await settle();
  button(nodes(c.render()),"전주시").props.onClick();assert.equal(modal(c),undefined);assert.equal(currentLocation().label,"전주시");
});
test("내 주변 검색을 켜면 정한 위치가 없을 때만 바로 묻는다",async t=>{
  const f=live(new NearbyFilter({onChange(){}}));f.setState({enabled:true});
  const props=nodes(f.render()).find(x=>x.type===LocationControl).props;assert.equal(props.ask,true);
  const c=control(t,props);await settle();modal(c).props.close();assert.equal(f.state.enabled,false,"정하지 않고 닫으면 검색도 꺼서 비슷한 버튼을 남기지 않는다");
  setLocation({lat:36,lng:127});const d=control(t,props);await settle();assert.equal(modal(d),undefined);
});
test("동의를 거두면 위치도 지우고, 길찾기도 동의한 뒤에만 위치를 묻는다",async t=>{
  let asked=0;const old=Object.getOwnPropertyDescriptor(navigator,"geolocation"),fetch=globalThis.fetch;
  t.after(()=>{old?Object.defineProperty(navigator,"geolocation",old):delete navigator.geolocation;globalThis.fetch=fetch;clearLocation();});
  Object.defineProperty(navigator,"geolocation",{configurable:true,value:{getCurrentPosition:ok=>{++asked;ok({coords:{latitude:36,longitude:127}});}}});
  globalThis.fetch=async()=>Response.json({meters:10,estimatedMinutes:1,lines:[]});
  agreeLocation();setLocation({lat:36,lng:127});
  const use=live(new LocationUse({}));assert.equal(use.state.on,true);use.change(false);
  assert.equal(currentLocation(),null);assert.equal(locationAgreed(),false);
  const map=live(new PlaceMap({place:{lat:36.1,lng:127}})),ask=()=>nodes(map.render()).find(x=>x.type===LocationConsent);
  await map.route({lat:36.1,lng:127});assert.equal(asked,0);
  ask().props.close();assert.equal(ask(),undefined);assert.equal(asked,0);
  await map.route({lat:36.1,lng:127});
  button(nodes(new LocationConsent(ask().props).render()),"동의하고 사용").props.onClick();await settle();
  assert.equal(asked,1);assert.equal(ask(),undefined);
});
test("추천 동의는 답을 저장하고, 닫으면 정하지 않은 채로 두고 다시 묻지 않는다",()=>{
  const chosen=[],app=id=>({state:{user:id&&{id}},choose:on=>chosen.push(on)});
  const open=id=>live(new ConsentPrompt({app:app(id)}));
  for(const [name,on] of [["사용",true],["사용 안 함",false]]){const c=open("m"+on);button(nodes(c.render()),name).props.onClick();assert.equal(c.render(),null);assert.equal(chosen.at(-1),on);}
  const a=open("a");modal(a).props.close();assert.equal(chosen.length,2,"닫기는 답이 아니다");
  assert.equal(open("a").render(),null);assert.ok(open("b").render(),"다른 회원에게는 묻는다");
});
test("안에서 글자를 끌다가 밖에서 손을 떼면 닫지 않고, 바깥을 누르면 닫는다",()=>{
  let closed=0;const box=new Modal({title:"x",close:()=>closed++}).render().props,out={},inside={};
  box.onMouseDown({target:inside,currentTarget:out});box.onClick({target:out,currentTarget:out});assert.equal(closed,0);
  box.onMouseDown({target:out,currentTarget:out});box.onClick({target:inside,currentTarget:out});assert.equal(closed,0);
  box.onMouseDown({target:out,currentTarget:out});box.onClick({target:out,currentTarget:out});assert.equal(closed,1);
});
test("조건 초기화는 내 주변 검색도 끄고, 위치만 해제하면 다시 정할 수 있다",t=>{
  t.after(clearLocation);setLocation({lat:36,lng:127});
  const seen=[],f=live(new NearbyFilter({reset:0,onChange:v=>{seen.push(v);const old=f.props;f.props={...old,value:v};f.componentDidUpdate(old);}}));
  const outside=patch=>{const old=f.props;f.props={...old,...patch};f.componentDidUpdate(old);};
  f.send({enabled:true});assert.equal(seen.at(-1).km,10);
  nodes(f.render()).find(x=>x.type===LocationControl).props.onChange(currentLocation());assert.equal(seen.length,1,"같은 위치는 변경이 아니다");
  outside({value:null,reset:1});assert.equal(f.state.enabled,false);
  f.send({enabled:true});clearLocation();f.send({origin:null});assert.equal(f.state.enabled,true);
  outside({reset:2});assert.equal(f.state.enabled,false);
  setLocation({lat:36,lng:127});assert.equal(new NearbyFilter({value:{km:3},onChange(){}}).state.enabled,true,"돌아온 화면에서도 켜진 것으로 보인다");
});
test("검색 결과의 순서는 정렬 하나가 정한다",async()=>{
  const {sorting,NEAREST,sortWith,sortable}=await import("../apps/web/src/features/search/model.js");
  assert.equal(sortWith("추천순",null,{}),NEAREST);assert.equal(sortWith("평점 높은 순",null,{}),"평점 높은 순");
  assert.equal(sortWith("추천순",{},{}),"추천순","반경만 바꾸면 고른 정렬을 지킨다");assert.equal(sortWith(NEAREST,{},null),"추천순");
  const bare=[{name:"a"}];assert.deepEqual(sorting.filter(x=>!sortable(bare,x)),["평점 높은 순","리뷰 많은 순","가격 낮은 순","가격 높은 순"]);
  assert.ok(sortable([{displayPrice:0}],"가격 낮은 순"));assert.ok(sortable([{rating:{count:1}}],"리뷰 많은 순"));
});
test("취향과 맞는 곳이 없으면 거리순이라고 적고 이유를 알린다",()=>{
  const items=[{id:"a",name:"a",tags:["한옥"],lat:36,lng:127,region:"서울",group:"숙소",category:"한옥스테이"}],origin={lat:36,lng:127};
  const draw=(tags,favs=[])=>words(new NearbyPanel({anchor:{id:"x",...origin},items,prefs:{enabled:true,tags},favs,taste:true}).render());
  assert.match(draw(["한옥"]),/취향 일치순 · 검색 결과/);assert.doesNotMatch(draw(["한옥"]),/가까운 순으로/);
  assert.match(draw(["도자기"]),/가까운 거리순 · 검색 결과.*취향과 맞는 곳이 없어/);assert.match(draw([]),/취향을 고르면/);
});

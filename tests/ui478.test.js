import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {bindReorder} from "../apps/web/src/features/reorder.js";
import {classify,matchesCategory} from "../apps/web/src/shared/categories.js";

const ctx=vm.createContext({console});
vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
let root,modal;
const data=new Map();
const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
function element(tag){
  return {tag,children:[],dataset:{},prepend(child){this.children.unshift(child);},append(child){this.children.push(child);},
    setAttribute(){},showModal(){modal=this;},close(){modal=null;},remove(){},focus(){}};
}
Object.assign(globalThis,{React:ctx.React,ReactDOM:{render:x=>root=x},innerWidth:1440,
  window:globalThis,localStorage:storage,sessionStorage:storage,location:{hash:"",pathname:"/"},
  document:{body:element("body"),documentElement:{},getElementById:()=>({}),querySelector:()=>null,createElement:element},
  addEventListener(){},removeEventListener(){},requestAnimationFrame(){},cancelAnimationFrame(){}});
await import("../apps/web/src/app/main.js");
const {SavedPlans,savedDate}=await import("../apps/web/src/features/savedPlans.js");
const {Strip}=await import("../apps/web/src/features/feed.js");
const sync=c=>{
  c.setState=(patch,cb)=>{Object.assign(c.state,typeof patch==="function"?patch(c.state):patch);cb?.();};
  return c;
};
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x?.props?[x,...nodes(x.props.children)]:[];
const clickSubmit=()=>modal.children[0].onsubmit({preventDefault(){}});

test("temple stays use accommodation fallback without changing temples or explicit classification",()=>{
  for(const fields of [{tags:["한옥","템플스테이"]},{name:"한옥 사찰 체험"},{name:"산사 템플스테이"}]){
    const item={category:"숙소",...fields};
    assert.equal(classify(item),"템플스테이");
    assert.ok(matchesCategory(item,"숙소")&&!matchesCategory(item,"사찰"));
    assert.equal(classify({...item,subcategory:"일반 숙소"}),"일반 숙소");
  }
  assert.equal(classify({category:"관광지",tags:["사찰"],name:"사찰 체험"}),"사찰");
});

test("pressing controls skips reorder, moving a card previews then commits, cancellation restores",()=>{
  const events={},moves=[];
  const rows=[0,1,2].map(i=>({classList:new Set(),style:{setProperty(k,v){this[k]=v;},removeProperty(k){delete this[k];}},
    getBoundingClientRect:()=>({top:100*i,height:100})}));
  for(const row of rows)row.classList.remove=row.classList.delete;
  const list={scrollTop:0,querySelectorAll:()=>rows,hasPointerCapture:()=>false,setPointerCapture(){},
    addEventListener:(k,v)=>events[k]=v,removeEventListener:k=>delete events[k]};
  const unbind=bindReorder(list,(...args)=>moves.push(args));
  const press=control=>events.pointerdown({pointerId:1,button:0,isPrimary:true,clientY:10,target:{closest:s=>s===".stop45"?rows[0]:control}});
  const move=()=>events.pointermove({pointerId:1,clientY:225});
  press(true);move();events.pointerup({pointerId:1});assert.deepEqual(moves,[]);
  press(false);move();assert.equal(rows[1].style["--shift"],"-100px");
  events.pointercancel();assert.deepEqual(moves,[]);
  press(false);move();events.pointerup({pointerId:1});assert.deepEqual(moves,[[0,2]]);
  unbind();assert.deepEqual(events,{});
});

test("named plan save, immediate restore, delete cancellation and confirmed deletion",async()=>{
  let loaded;
  const archive=sync(new SavedPlans({storage:"plans",plan:{days:[["a"]],region:"서울"},saved(){},restore:p=>loaded=p}));
  const save=archive.save();
  modal.children[0].children.find(n=>n.tag==="label").children[0].value="  내계획  ";
  await clickSubmit();await save;
  assert.equal(archive.state.plans[0].name,"내계획");
  assert.match(savedDate(archive.state.plans[0].savedAt),/^\d{4}\/\d{2}\/\d{2}$/);
  assert.equal(savedDate(null),"저장일 미상");
  archive.state.open=true;
  const click=cls=>nodes(archive.render()).find(n=>n.props.className===cls).props.onClick();
  click("loadPlan");assert.deepEqual(loaded.days,[["a"]]);assert.equal(archive.state.open,false);
  archive.state.open=true;
  const pending=click("deleteAction");assert.equal(archive.state.plans.length,1);
  modal.oncancel({preventDefault(){}});await pending;assert.equal(archive.state.plans.length,1);
  const again=click("deleteAction");await clickSubmit();await again;
  assert.equal(archive.state.plans.length,0);
});

test("planner gate, home refresh, discovery previews share a single history entry",async()=>{
  const app=sync(new root.type({})),stack=[],requests=[];
  app.openSeq=0;
  Object.assign(app.state,{meta:{tags:[]},page:"planner"});
  const rendered=()=>nodes(app.render());
  assert.ok(rendered().some(n=>n.props.className==="panel plannerLogin"));
  assert.ok(!rendered().some(n=>n.type.name==="Planner"));
  app.state.user={id:"m"};
  assert.ok(rendered().some(n=>n.type.name==="Planner"));
  globalThis.history={pushState:x=>stack.push(x),replaceState:x=>stack[stack.length-1]=x,back:()=>stack.pop()};
  globalThis.fetch=async path=>{requests.push(path);return Response.json(path.endsWith("catalogue")?[]:{place:{id:path.split("/").pop()},tags:[]});};
  globalThis.scrollY=550;globalThis.scrollTo=({top})=>globalThis.scrollY=top;
  app.go("home");app.go("home");assert.equal(scrollY,0);
  assert.equal(requests.filter(x=>x.endsWith("catalogue")).length,2);
  app.go("taste");const count=stack.length;
  const strip=Strip({title:"test",rows:[{name:"test",id:"a"}],favs:[],open:id=>app.open(id)});
  await nodes(strip).find(n=>n.props.className==="trip-link").props.onClick();
  await app.open("b");assert.equal(stack.length,count+1);
  assert.equal(stack.at(-1).nadeuri.place,"b");
  app.close();assert.equal(app.state.detail,null);assert.equal(stack.at(-1).nadeuri.page,"taste");
});

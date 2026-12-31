import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const ctx=vm.createContext({console});
vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
let root,url;
Object.assign(globalThis,{React:ctx.React,ReactDOM:{render:x=>root=x},location:{hash:"#account",pathname:"/"},
  innerWidth:1440,scrollY:0,scrollTo(){},window:globalThis,document:{documentElement:{},getElementById:()=>null,querySelector:()=>null},
  history:{replaceState(s,t,u){url=u},pushState(s,t,u){url=u}},localStorage:{getItem:()=>null},sessionStorage:{getItem:()=>null}});
await import("../apps/web/src/app/main.js");
const {Sidebar}=await import("../apps/web/src/features/search/sidebar.js");
const {loginDestination}=await import("../apps/web/src/features/account.js");
const {tree,exploreTree,matchesCategory,SUB_ICON,travelParents}=await import("../apps/web/src/shared/categories.js");
const {icon,categoryIcon}=await import("../apps/web/src/shared/ui.js");
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x?.props?[x,...nodes(x.props.children)]:[];
test("all visible submenus render local outline icons and retain the pagoda",()=>{
  for(const category of travelParents){
    const side=Sidebar({s:{page:"explore",expanded:true,category,items:[]},navs:[["explore","여행 탐색","compass"]]});
    const buttons=nodes(side).filter(x=>x.props.className==="subnav-btn category-child");
    assert.deepEqual(buttons.map(x=>x.props.children[1].props.children),exploreTree[category]);
    for(const b of buttons){
      const [svg,label]=b.props.children;
      assert.equal(svg.props["data-icon"],SUB_ICON[label.props.children]);
      assert.equal(svg.props.strokeWidth,1.75);
      assert.equal(svg.props.children[0].type,"path");
    }
  }
  assert.equal(SUB_ICON.사찰,SUB_ICON.템플스테이);
  assert.equal(icon(SUB_ICON.사찰).props.children[0].props.d,"M12 2v3M3 10l9-5 9 5H3ZM7 10v3m10-3v3M3 16l4-3h10l4 3H3Zm3 0v5h12v-5m-8 5v-4h4v4");
  assert.equal(SUB_ICON.한식,"bowl-chopsticks");
  assert(Object.values(categoryIcon).every(k=>icon(k)));
});
test("hidden accommodation stays in the parent category and editing options",()=>{
  assert(tree.숙소.includes("일반 숙소"));
  assert.deepEqual(exploreTree.숙소,["한옥스테이","템플스테이"]);
  const p={category:"숙소",subcategory:"일반 숙소",normalized:true};
  assert(matchesCategory(p,"숙소"));assert(!exploreTree.숙소.some(k=>matchesCategory(p,k)));
});
test("normal login replaces account URL with home and preserves interrupted routes",async()=>{
  const app=new root.type({});
  app.setState=(p,cb)=>{Object.assign(app.state,p);cb?.()};
  app.state.page="account";app.notify=()=>{};
  const old=fetch;
  globalThis.fetch=async path=>Response.json(({"/api/login":{id:"abc"},"/api/preferences":{tags:[]},"/api/status":{}})[path]||[]);
  try{
    await app.auth({preventDefault(){},target:undefined});
    assert.equal(app.state.authError,"");
    assert.equal(app.state.user.id,"abc");
    assert.equal(app.state.page,"home");assert.equal(url,"/#home");
    assert.equal(loginDestination({planner:true}).page,"planner");
    assert.deepEqual(loginDestination({product:"a"}),{page:"store",id:"a"});
    assert.deepEqual(loginDestination({checkout:"b"}),{page:"checkout",id:"b"});
  }finally{globalThis.fetch=old;}
});
test("desktop rail inherits the original stacked 120px menu with 1rem labels and 22px icons",()=>{
  const css=file=>readFileSync(new URL("../apps/web/src/shared/"+file,import.meta.url),"utf8");
  const base=css("styles.css");
  assert.match(base,/--side:\s*120px/);
  assert.match(base,/\.navbtn\{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;padding:11px 4px/);
  assert.match(base,/\.sidebar \.navbtn,[^{}]+\{ font-size: var\(--body\)/);
  assert.match(base,/\.navbtn \.ico\{width:22px;height:22px/);
  const overrides=css("v46.css");
  assert.doesNotMatch(overrides,/--side:\s*[1-9]|\.sidebar \.navbtn(?: \.ti-icon)?\s*\{[^}]*?(?:font-size|flex-direction|width|padding):/);
});

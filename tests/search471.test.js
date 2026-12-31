import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {search} from "../apps/api/src/modules/search/index.js";
import {metadata,catalogue} from "../apps/api/src/modules/content/index.js";
import {keywords,textBoost} from "../apps/web/src/shared/searchText.js";
import {edit,ordered,scopedRegistry} from "../apps/web/src/features/search/model.js";

test("compound names outrank broad tags without bypassing manual constraints",async()=>{
  const q="두루미양조장찾아줘";
  for(const input of [{q},{q,category:"양조장",tags:["양조장"]},{q,manual:true,category:"전통주",tags:["#양조장"]},
    {q:"두루미 양조장을 찾아 주세요!",category:"액티비티",tags:["양조장"]}]){
    const {results}=await search(input);
    assert.ok(results.length>10);
    for(const sort of ["추천순","유사도순"])assert.match(ordered(results,sort)[0].name,/두루미양조장/);
  }
  for(const filter of [{category:"관광지"},{region:"제주"},{tags:["한옥"]}]){
    const r=await search({q,manual:true,...filter});
    assert.ok(!r.results.some(x=>x.name.includes("두루미양조장")));
  }
  assert.equal((await search({q:"서울 통영 자개"})).conditions.needsConfirmation,true);
});
test("all public titles lead compact natural-language queries across categories",async()=>{
  const items=await catalogue();
  assert.ok(items.length>0);
  for(const p of items){
    const q=p.name.replace(/\s/g,"")+"찾아줘";
    const {results}=await search({q});
    assert.equal(results[0]?.name,p.name,q);
    assert.equal(ordered(results,"유사도순")[0]?.name,p.name,q);
  }
});
test("new titles and descriptions use generic tiers, ties keep existing rank",()=>{
  const keys=keywords("별빛유리공예를 보여 줘");
  const items=[{}, {description:"체험 별빛 유리공예 교실"}, {description:"별빛 유리 공예"},
    {name:"새벽(별빛유리공예)"},{content_name:"별빛 유리공예"}].map((p,i)=>({...p,price:i,similarity:1-i/5,textBoost:textBoost(p,keys)}));
  assert.deepEqual(items.map(x=>x.textBoost),[0,1,2,3,4]);
  for(const sort of ["추천순","유사도순"])assert.equal(ordered(items,sort)[0].price,4);
  assert.equal(ordered(items,"가격 낮은 순")[0].price,0);
  assert.equal(textBoost({name:"ＡＢ 공방"},keywords("ab공방을 알려주세요")),4);
});
test("category registry limits all five groups and subcategories without losing shared tags",async()=>{
  const items=await catalogue(),{tagRegistry:r}=await metadata();
  assert.equal(scopedRegistry(r,items,"전체"),r);
  for(const cat of ["관광지","액티비티","공방","전통주","숙소","음식","스토어"]){
    const scoped=scopedRegistry(r,items,cat);
    const used=new Set(items.filter(p=>p.group===cat||p.category===cat).flatMap(p=>p.tags));
    assert.deepEqual(new Set(scoped.tags.map(t=>t.name)),used);
    assert.deepEqual(scoped.groups.map(g=>g.name),[["공방","전통주"].includes(cat)?"액티비티":cat]);
  }
  const s={items,tags:["한옥","고택"],q:"",category:"관광지"};
  assert.deepEqual(edit(s,"category","숙소").tags,["한옥"]);
  assert.deepEqual(edit(s,"category","음식").tags,[]);
  const next=edit({...s,q:"두루미양조장찾아줘",category:"액티비티",tags:["양조장"]},"category","전통주");
  assert.equal(next.q,undefined);
  assert.deepEqual(next.tags,["양조장"]);
});
test("React sidebar, dropdown and reset share actual outgoing filters and picker scope",async()=>{
  const ctx=vm.createContext({console});
  vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
  let root,request;
  Object.assign(globalThis,{React:ctx.React,ReactDOM:{render:x=>root=x},location:{hash:"",pathname:"/"},innerWidth:1440,scrollY:0,scrollTo(){},
    history:{replaceState(){},pushState(){}},document:{documentElement:{},getElementById:()=>null,querySelector:()=>null},
    localStorage:{getItem:()=>null},sessionStorage:{getItem:()=>null},window:globalThis});
  await import("../apps/web/src/app/main.js");
  const {searchPage}=await import("../apps/web/src/app/searchPage.js");
  const {Sidebar}=await import("../apps/web/src/features/search/sidebar.js");
  const {TagStrip}=await import("../apps/web/src/features/search/tagStrip.js");
  const {Guide}=await import("../apps/web/src/features/search/picker.js");
  const app=new root.type({}),meta=await metadata(),items=await catalogue();
  app.setState=(p,cb)=>{Object.assign(app.state,p);cb?.();};
  Object.assign(app.state,{meta,items,page:"explore",expanded:true,category:"전통주",tags:["양조장"]});
  const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x?.props?[x,...nodes(x.props.children)]:[];
  const original=fetch;
  globalThis.fetch=async(path,opt)=>{
    request=JSON.parse(opt.body);
    return Response.json(await search(request));
  };
  try{
    let pending;
    const run=app.run.bind(app);app.run=(...args)=>pending=run(...args);
    const sidebar=()=>nodes(Sidebar(nodes(app.render()).find(x=>x.type===Sidebar).props));
    const picker=()=>nodes(searchPage(app)).find(x=>x.type===TagStrip);
    sidebar().find(x=>x.props.children==="관광지").props.onClick();await pending;
    assert.equal(request.category,"관광지");assert.deepEqual(request.tags,[]);
    assert.ok(app.state.results.results.length);
    const children=()=>sidebar().filter(x=>x.props.className==="subnav-btn category-child");
    assert.equal(children().length,6);
    children().find(x=>x.props.children[1].props.children==="전통시장").props.onClick();await pending;
    assert.equal(request.category,"전통시장");
    assert.equal(app.state.results.results[0].subcategory,"전통시장");
    sidebar().find(x=>x.props.children==="관광지").props.onClick();await pending;
    const old=picker();assert.ok(!old.props.registry.tags.some(x=>x.name==="양조장"));
    const widget=new TagStrip(old.props);widget.state.more=true;
    assert.ok(!nodes(widget.render()).some(x=>x.props.children==="#양조장"));
    app.setFilter("category","숙소");await pending;
    assert.deepEqual(children().map(x=>x.props.children[1].props.children),["한옥스테이","템플스테이"]);
    for(const width of [320,390,768,769,950,1280]){
      globalThis.innerWidth=width;
      const options=nodes(searchPage(app)).filter(x=>x.type==="option").map(x=>x.props.value);
      assert(options.includes("한옥스테이")&&options.includes("템플스테이"));
      assert(!options.includes("일반 숙소"));
    }
    globalThis.innerWidth=1440;
    assert.notEqual(picker().key,old.key);
    assert.deepEqual(picker().props.registry.groups.map(g=>g.name),["숙소"]);
    // 여행 탐색에 처음 들어오면 지역부터 묻는다. 전국을 고르고 끝까지 가면 결과가 나온다.
    const guide=()=>nodes(searchPage(app)).find(x=>x.type===Guide).props;
    const nationwide=()=>{guide().setRegion("전체");while(app.state.step)guide().next();};
    const before=pending;sidebar().find(x=>x.props.children==="전체 탐색").props.onClick();
    assert.equal(pending,before,"지역을 고르기 전에는 검색하지 않는다");
    nationwide();await pending;
    assert.ok(!picker().props.registry.groups.some(g=>g.name==="스토어"));
    assert.ok(app.state.results.results.every(p=>p.group!=="스토어"));
    const parentTabs=sidebar().filter(x=>x.props.className?.startsWith("navbtn "));
    assert.deepEqual(parentTabs.map(x=>x.key),["home","taste","explore","store","map","planner","scratch"]);
    assert.ok(!sidebar().some(x=>x.props.children==="굿즈"));
    parentTabs[3].props.onClick();await pending;
    assert.equal(app.state.page,"store");
    const {Store}=await import("../apps/web/src/features/store.js");
    assert.ok(nodes(app.render()).some(x=>x.type===Store));
    assert.equal(app.state.results,null);
    sidebar().find(x=>x.key==="explore").props.onClick();nationwide();await pending;
    assert.equal(request.scope,"travel");assert.deepEqual(request.tags,[]);
    assert.ok(app.state.results.results.every(p=>p.group!=="스토어"));
    for(const key of ["scratch","map","planner","taste","home","store","explore"]){
      sidebar().find(x=>x.key===key).props.onClick();await pending;
      assert.equal(app.state.page,key);
      assert.ok(app.render());
    }
  }finally{globalThis.fetch=original;}
});

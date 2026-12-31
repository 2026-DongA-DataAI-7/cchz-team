import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {tree,travelParents,classify} from "../apps/web/src/shared/categories.js";
import {search} from "../apps/api/src/modules/search/index.js";
import {catalogue,metadata} from "../apps/api/src/modules/content/index.js";
import {save,publish} from "../apps/api/src/modules/partners/listings.js";
import {adminEntries,ratings} from "../apps/api/src/modules/reviews/index.js";
const read=f=>readFileSync(f,"utf8");
test("schema, specification, compatibility view, read priority and seed",()=>{
  const sql=read("database/history/nadeuri_v4.7.4_schema.sql"),spec=read("database/history/nadeuri_v4.7.4_table_spec.md");
  const tables=[...sql.matchAll(/CREATE TABLE `(\w+)` \(([\s\S]*?)\n\) ENGINE/g)];
  assert.equal(tables.length,39);
  let total=0;
  for(const [,name,body] of tables){
    const fields=[...body.matchAll(/^  `(\w+)` /gm)].map(m=>m[1]);
    total+=fields.length;
    const section=spec.split(" · `"+name+"`\n")[1].split("\n## ")[0];
    assert.deepEqual([...section.matchAll(/^\|`(\w+)`\|/gm)].map(m=>m[1]),fields);
  }
  assert.equal(total,299);
  assert.match(sql,/`subcategory` VARCHAR\(50\) NULL/);
  assert.match(sql,/KEY `ix_content_category_subcategory` \(`category_id`, `subcategory`\)/);
  assert.match(read("database/history/migrations/migrate_v4.7.3_to_v4.7.4.sql"),/CREATE OR REPLACE VIEW public_recommendable_content/);
  assert.match(read("apps/api/src/infrastructure/db.js"),/COALESCE\(p.subcategory,JSON_UNQUOTE/);
  assert.match(read("scripts/seed.js"),/original_category,subcategory,region_text/);
  assert.doesNotMatch(read("scripts/seed.js"),/extra_detail/);
});
test("travel and store partition all public records; aliases and tags resolve to current groups",async()=>{
  assert.deepEqual(travelParents,["관광지","액티비티","숙소","음식"]);
  assert.deepEqual(tree.관광지,["일반 관광지","사찰","박물관/전시","문화시설","국보","전통시장"]);
  assert.equal(classify({category:"즐길거리"}),"일반 관광지");
  assert.equal(classify({category:"관광지",subcategory:"박물관·전시"}),"박물관/전시");
  assert.equal(classify({category:"관광지",subcategory:"박물관"}),"박물관/전시");
  assert.equal(classify({category:"전통주",subcategory:"전통주·양조장"}),"전통주/양조장");
  assert.equal(classify({category:"음식",subcategory:"떡·한과·전통차"}),"디저트/카페");
  assert.equal(classify({category:"음식",subcategory:"한식",info:{"세부 분류":"음식점"}}),"한식");
  const all=await catalogue(),travel=(await search({scope:"travel"})).results,store=(await search({scope:"store"})).results;
  assert.ok(store.length&&travel.length);
  assert.ok(all.every(x=>x.category!=="즐길거리"&&tree[x.group].includes(x.subcategory)));
  assert.deepEqual([...travel,...store].map(p=>p.id).sort(),all.map(p=>p.id).sort());
  assert.equal((await metadata()).tagRegistry.groups.find(g=>g.id===6).name,"스토어");
  for(const q of ["스토어","굿즈","소장거리·관광기념품"])assert.deepEqual((await search({q})).results.map(p=>p.id),store.map(p=>p.id));
});
test("partner approval and search by current subcategory",async()=>{
  for(const [category,subcategory] of [["관광지","박물관/전시"],["음식","디저트/카페"],["액티비티","전통주/양조장"],["스토어","소장거리·관광기념품"]]){
    const u={id:"u-"+category};
    const p=save(u,{category,subcategory,submit:true,name:"검증 "+category,address:"서울특별시 종로구",description:"분류 연계 확인용입니다."});
    publish({id:"reviewer"},{owner:u.id,review:p.reviewId,approve:true});
    const row=(await search({q:subcategory})).results.find(x=>x.id===p.id);
    assert.equal(row?.subcategory,subcategory);
    assert.equal(row.group,category);
  }
});
test("admin cards, report history including hidden rows and completed transaction filter",async()=>{
  let root;
  const ctx=vm.createContext({console});
  vm.runInContext(read("apps/web/public/vendor/react.production.min.js"),ctx);
  Object.assign(globalThis,{React:ctx.React,ReactDOM:{render:x=>root=x},window:{scrollTo(){}},document:{getElementById:()=>null}});
  function url(file){
    const source=read(file).replace(/"\/src\/([^"]+)"/g,(_,s)=>JSON.stringify(new URL("../apps/web/src/"+s,import.meta.url).href))
      .replace(/"\.\/(\w+\.js)"/g,(_,s)=>JSON.stringify(url((s==="console.js"?"shared/":"apps/admin/")+s)));
    return "data:text/javascript;base64,"+Buffer.from(source).toString("base64");
  }
  await import(url("apps/admin/main.js"));
  const app=new root.type({});
  app.setState=p=>Object.assign(app.state,p);
  const kept=[...ratings];
  ratings.clear();
  for(const x of [{id:"a",reports:["one","two"],hidden:true},{id:"b",reports:[],verified:true},{id:"c",reports:["three"]}])ratings.set(x.id,x);
  const reviews=adminEntries();
  ratings.clear();
  for(const [id,x] of kept)ratings.set(id,x);
  const d={members:[],entries:[],audit:[],reviews,records:[{status:"completed",name:"예약완료"},{status:"confirmed",name:"예약중"},{status:"completed",name:"주문완료"}]};
  app.table=rows=>rows.map(r=>r.name||r.id);
  const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n?.props?[n,...nodes(n.props.children)]:[];
  const text=n=>Array.isArray(n)?n.map(text).join(""):n?.props?text(n.props.children):String(n??"");
  const buttons=i=>nodes(app.page(d,i)).filter(x=>x.type==="button");
  const click=(i,label)=>buttons(i).find(x=>text(x)===label).props.onClick();
  click(0,"신고 리뷰2");assert.equal(app.state.tab,5);
  assert.deepEqual(app.page(d,5).props.children.at(-1),["a","c"]);
  click(5,"전체 리뷰 (3)");assert.equal(app.page(d,5).props.children.at(-1).length,3);
  app.go(5);assert.equal(app.page(d,5).props.children.at(-1).length,2);
  click(0,"이용 확인 완료2");assert.equal(app.state.tab,6);
  assert.deepEqual(app.page(d,6).props.children.at(-1),["예약완료","주문완료"]);
  app.go(6);assert.equal(app.page(d,6).props.children.at(-1).length,3);
});

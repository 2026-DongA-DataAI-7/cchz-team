import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {search} from "../apps/api/src/modules/search/index.js";
import {catalogue} from "../apps/api/src/modules/content/index.js";
import {save,publish} from "../apps/api/src/modules/partners/listings.js";
import {reviseInfo} from "../apps/api/src/modules/content/quality.js";
import {tree,classify,optionsFor} from "../apps/web/src/shared/categories.js";
import {scopedRegistry} from "../apps/web/src/features/search/model.js";
const ids=items=>items.map(x=>x.id).sort();
test("category queries return every public ID, including untagged names",async()=>{
  const items=await catalogue();
  for(const [parent,children] of Object.entries(tree)){
    const expected=items.filter(x=>x.group===parent);
    for(const q of [parent,parent+"를 찾아줘"]){
      assert.deepEqual(ids((await search({q})).results),ids(expected),q);
    }
    const reached=new Set();
    for(const child of children){
      const filtered=(await search({category:child,manual:true})).results;
      assert.deepEqual(ids((await search({q:child})).results),ids(filtered),child);
      for(const p of filtered){assert.equal(p.group,parent);reached.add(p.id);}
    }
    assert.deepEqual([...reached].sort(),ids(expected));
  }
  for(const q of ["숙소 추천","숙소 찾아줘","숙소 추천해 줘","한옥 숙소"])
    assert.equal((await search({q})).results.length,2,q);
  assert.equal((await search({q:"경주 숙소"})).results.length,1);
  assert.equal((await search({q:"숙소",region:"서울"})).results.length,0);
});
test("explicit subcategories override fallback, and tag scope follows the selected child",()=>{
  const items=[{category:"숙소",name:"한옥",tags:["한옥"],info:{"세부 분류":"일반 숙소"}},{category:"숙소",name:"한옥",tags:["휴식"]}];
  const tags=["한옥","휴식"].map(name=>({name,groups:[1]}));
  assert.equal(classify(items[0]),"일반 숙소");
  assert.deepEqual(scopedRegistry({tags,groups:[{id:1,name:"숙소"}]},items,"한옥스테이").tags,[tags[1]]);
  for(const category of ["소장거리","관광지","공방","전통주","숙소","음식"])
    for(const child of optionsFor(category))assert.equal(classify({category,info:{"세부 분류":child}}),child);
});
test("partner submission, approval, admin correction and category search stay consistent",async()=>{
  const u={id:"owner472"},actor={id:"admin472"};
  const body={category:"숙소",name:"푸른 별관",description:"정원이 있는 별관입니다.",address:"서울특별시 종로구",submit:true};
  const info=child=>({"세부 분류":child});
  assert.throws(()=>save(u,{...body,info:info("사찰")}));
  const p=save(u,{...body,subcategory:"일반 숙소"});
  assert.equal(p.subcategory,"일반 숙소");assert.ok(!("세부 분류" in p.info));
  const found=async q=>(await search({q})).results.some(x=>x.id===p.id);
  assert.equal(await found("숙소"),false);
  publish(actor,{owner:u.id,review:p.reviewId,approve:true});
  assert.ok(await found("숙소")&&await found("일반 숙소"));
  assert.throws(()=>reviseInfo(actor,p,{reason:"확인",info:info("한식")}));
  await reviseInfo(actor,p,{reason:"유형 정정",subcategory:"한옥스테이"});
  assert.ok(await found("숙소")&&await found("한옥스테이"));
  assert.equal(await found("일반 숙소"),false);
});

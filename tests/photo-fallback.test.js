import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const ctx=vm.createContext({console});
vm.runInContext(readFileSync("apps/web/public/vendor/react.production.min.js","utf8"),ctx);
Object.assign(globalThis,{React:ctx.React,location:{hash:"",pathname:"/"},window:globalThis,localStorage:{getItem:()=>null},sessionStorage:{getItem:()=>null}});
const {SafeImage,photo,photoFallback}=await import("../apps/web/src/shared/ui.js");
const {picture}=await import("../apps/web/src/features/booking/summary.js");
const {Card}=await import("../apps/web/src/features/cards.js");
const {Products}=await import("../apps/web/src/features/products.js");
const {photo:productPhoto}=await import("../apps/web/src/features/store.js");
// Renders SafeImage in place and leaves every other component alone.
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):!x?.props?[]:x.type===SafeImage?nodes(new SafeImage(x.props).render()):[x,...nodes(x.props.children)];
const find=(x,type,cls)=>nodes(x).filter(n=>n.type===type&&(!cls||n.props.className===cls));
const fail=x=>{
  const safe=(function look(n){return Array.isArray(n)?n.map(look).find(Boolean):n?.type===SafeImage?n:n?.props&&look(n.props.children);})(x);
  const view=new SafeImage(safe.props);view.forceUpdate=()=>{};
  find(view.render(),"img")[0].props.onError();
};
const art=x=>find(x,"div","art");
test("missing and failed photos share one placeholder with the category icon and name",()=>{
  for(const [group,key] of [["숙소","bed"],["음식","tools-kitchen-2"],["액티비티","palette"],["관광지","building-monument"],["스토어","shopping-bag"]]){
    const none=photo({group}),broken=photo({group,cover:"/broken-"+key});
    assert.equal(art(broken).length,0);
    fail(broken);
    for(const view of [none,broken]){
      assert.equal(find(view,"div","photo").length,1);
      assert.equal(find(view,"img").length,0);
      assert.equal(find(view,"svg")[0].props["data-icon"],key);
      assert.deepEqual(find(view,"span").map(n=>n.props.children),[group]);
    }
  }
});
test("a source category without a group still gets its parent icon",()=>{
  assert.equal(find(photoFallback({category:"전통주"}),"svg")[0].props["data-icon"],"palette");
});
test("empty addresses never reach the browser",()=>{
  for(const p of [{cover:""},{photos:[""]},{gallery:[""]},{image:null}]){
    const view=picture({group:"숙소",...p});
    assert.equal(find(view,"img").length,0);assert.equal(art(view).length,1);
  }
});
test("a failed address is not requested again, a different one is",()=>{
  const p={group:"숙소",name:"a",photos:["/first.jpg"]};
  fail(photo(p));
  assert.equal(find(photo(p),"img").length,0);
  const next=find(photo({...p,photos:["/second.jpg"]}),"img");
  assert.equal(next[0].props.src,"/second.jpg");
});
test("the reference label is shown only together with its photo",()=>{
  const p={group:"관광지",image:"label-check"};
  assert.equal(find(photo(p),"span","picture-label").length,1);
  fail(photo(p));
  assert.equal(find(photo(p),"span","picture-label").length,0);
  const g={group:"관광지",name:"g",gallery:["/gallery-check.png"]};
  assert.equal(find(picture(g),"span","picture-label").length,1);
  fail(picture(g));
  assert.equal(find(picture(g),"span","picture-label").length,0);
  assert.equal(art(picture(g)).length,1);
});
test("list cards always keep the photo area",()=>{
  const base={id:"x",name:"x",group:"음식",rating:{count:0}};
  for(const item of [base,{...base,image:"hero"}])
    assert.equal(find(Card({item,onOpen(){},onFavorite(){}}),"button","photo-link").length,1);
});
test("product photos fall back in the store and in place details",()=>{
  assert.equal(find(productPhoto("","a"),"svg")[0].props["data-icon"],"shopping-bag");
  const broken=productPhoto("/product.jpg","a");
  assert.equal(find(broken,"img").length,1);fail(broken);assert.equal(art(broken).length,1);
  const rows=[{title:"a"},{title:"b",storeId:"s"}];
  assert.deepEqual(find(Products({rows,category:"공방"}),"svg").map(n=>n.props["data-icon"]),["palette","shopping-bag"]);
});

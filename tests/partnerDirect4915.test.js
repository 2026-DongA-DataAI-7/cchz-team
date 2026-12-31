// 게시된 사업장은 승인 없이 바로 고치고, 상호와 주소만 관리자가 확인한다.
import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const listings=await import("../apps/api/src/modules/partners/listings.js"),{published,drafts}=listings;
// 화면처럼 지금 읽은 내용의 번호를 함께 보낸다. 번호를 직접 주면 그 값을 쓴다.
const save=(u,b)=>listings.save(u,{revision:drafts.get(u.id)?.revision,...b});
const publish=(a,b)=>listings.publish(a,{review:drafts.get(b.owner)?.reviewId,...b});
const {products}=await import("../apps/api/src/modules/order/catalog.js");
const {audit}=await import("../apps/api/src/modules/identity/index.js");
const {getPlace}=await import("../apps/api/src/modules/content/index.js");
const {revise,overlay}=await import("../apps/api/src/modules/content/quality.js");
const admin={id:"admin4915",loginId:"admin4915"};
const body=(b={})=>({category:"음식",subcategory:"한식",name:"가람식당",address:"서울특별시 종로구",description:"칼국수를 파는 곳이에요.",submit:true,
  products:[{type:"메뉴",title:"칼국수",price:9000},{type:"메뉴",title:"만두",price:6000}],...b});
const shop=(id,b)=>{const u={id,loginId:id};save(u,body(b));publish(admin,{owner:id,approve:true});return u;};
test("첫 게시는 승인을 받고, 그 뒤 수정은 바로 공개된다",()=>{
  const u={id:"first4915",loginId:"first4915"};
  assert.equal(save(u,body()).state,"검토 중");assert.ok(!published.has(u.id));
  assert.throws(()=>save(u,body()),/이미 검토/);
  publish(admin,{owner:u.id,approve:true});audit.length=0;
  const [noodle,dumpling]=listings.current(u.id).products;
  const e=save(u,body({hours:"10:00~20:00",description:"새 소개예요.",products:[{...noodle,price:10000},{...dumpling,title:"왕만두",price:7000},{type:"메뉴",title:"수육",price:30000}]}));
  assert.equal(e.state,"게시 승인");
  const live=published.get(u.id);assert.equal(live.hours,"10:00~20:00");assert.equal(live.description,"새 소개예요.");assert.equal(live.products.length,3);
  assert.throws(()=>publish(admin,{owner:u.id,approve:true}),/검토 요청이 없/);
  const priced=audit.filter(x=>"before_price" in x).map(x=>[x.action,x.before_price,x.after_price,x.actor_id]).sort();
  assert.deepEqual(priced,[["가격 변경 · 왕만두",6000,7000,u.id],["가격 변경 · 칼국수",9000,10000,u.id]]);
  assert.match(audit[0].action,/^사업자 바로 수정 · .*소개.*운영 시간.*메뉴와 항목/);
});
test("상호나 주소를 바꾸면 그 부분만 승인을 기다리고 나머지는 공개된다",()=>{
  const u=shop("move4915"),e=save(u,body({name:"새가람식당",address:"부산광역시 해운대구",lat:35.1,lng:129.1,hours:"11:00~21:00"}));
  assert.equal(e.state,"검토 중");let live=published.get(u.id);
  assert.deepEqual([live.name,live.address,live.region,live.lat,live.hours],["가람식당","서울특별시 종로구","종로",null,"11:00~21:00"]);
  save(u,body({name:"새가람식당",address:"부산광역시 해운대구",lat:35.1,lng:129.1,hours:"12:00~21:00"}));
  assert.equal(published.get(u.id).hours,"12:00~21:00","기다리는 동안에도 다른 항목은 고친다");
  assert.throws(()=>save(u,body({name:"또다른식당",address:"부산광역시 해운대구",lat:35.1,lng:129.1})),/검토가 끝난 뒤/);
  assert.throws(()=>save(u,body({submit:false})),/이미 검토/);
  publish(admin,{owner:u.id,approve:true});live=published.get(u.id);
  assert.deepEqual([live.name,live.region,live.lat,live.hours],["새가람식당","해운대",35.1,"12:00~21:00"]);
});
test("반려하면 공개된 상호로 돌아가고 다음 수정은 다시 바로 된다",()=>{
  const u=shop("no4915");save(u,body({name:"다른 식당",hours:"11:00~21:00"}));publish(admin,{owner:u.id,approve:false});
  assert.deepEqual([drafts.get(u.id).name,drafts.get(u.id).state,published.get(u.id).name,published.get(u.id).hours],["가람식당","반려","가람식당","11:00~21:00"]);
  assert.equal(save(u,body({hours:"09:00~18:00"})).state,"게시 승인");
});
test("임시 저장은 공개하지 않고, 오래된 창의 저장은 거절한다",()=>{
  const u=shop("tab4915"),old=drafts.get(u.id).revision;
  save(u,body({description:"쓰는 중",submit:false}));assert.equal(published.get(u.id).description,"칼국수를 파는 곳이에요.");
  assert.throws(()=>save(u,body({revision:old,description:"옛 내용"})),e=>e.status===409);
  assert.equal(published.get(u.id).description,"칼국수를 파는 곳이에요.");
});
test("관리자가 숨긴 곳은 사업자가 고쳐도 숨겨져 있고, 새 스토어 상품은 승인을 기다린다",async()=>{
  const u=shop("hide4915"),id=published.get(u.id).id,p=await getPlace(id);
  await revise(admin,p,{...p,reason:"확인",operation:"정상 영업",suspended:true},null);
  save(u,body({description:"숨긴 뒤 고친 소개",products:[{type:"상품",title:"김치",price:5000,stock:3}]}));
  assert.equal(overlay(published.get(u.id)).suspended,true);
  assert.equal([...products.values()].find(x=>x.placeId===id).state,"pending");
});
test("사업자 화면은 게시된 곳에 바로 게시 버튼을 보여 준다",()=>{
  const s=readFileSync("apps/partner/entry.js","utf8");
  assert.match(s,/a\.live\?t\("저장하고 게시"\):"게시 승인 요청"/);assert.match(s,/locked = reviewing && !a\.live/);
});
test("오래 열어 둔 관리자 화면은 그 뒤에 낸 다른 요청을 결정하지 못한다",()=>{
  const u=shop("late4915"),first=save(u,body({name:"첫 상호"})).reviewId;
  save(u,body({name:"첫 상호",hours:"10:00~20:00"}));assert.equal(drafts.get(u.id).reviewId,first,"다른 항목만 고치면 같은 요청이다");
  publish(admin,{owner:u.id,approve:false});save(u,body({name:"둘째 상호"}));
  for(const approve of [true,false])for(const review of [first,undefined])assert.throws(()=>publish(admin,{owner:u.id,review,approve}),{status:409});
  assert.equal(published.get(u.id).name,"가람식당");assert.equal(drafts.get(u.id).state,"검토 중");
  publish(admin,{owner:u.id,approve:true});assert.equal(published.get(u.id).name,"둘째 상호");
  assert.match(readFileSync("apps/admin/contentreview.js","utf8"),/review:x\.reviewId/);
});
test("지도 위치만 옮겨도 승인을 기다리고, 나머지는 바로 공개된다",()=>{
  const u=shop("pin4915"),e=save(u,body({lat:35.1,lng:129.1,hours:"10:00~20:00"})),live=published.get(u.id);
  assert.equal(e.state,"검토 중");assert.deepEqual([live.lat,live.lng,live.hours],[null,null,"10:00~20:00"]);
  assert.throws(()=>save(u,body({lat:36,lng:129.1})),/검토가 끝난 뒤/);
  publish(admin,{owner:u.id,approve:true});assert.equal(published.get(u.id).lat,35.1);
  assert.equal(save(u,body({lat:"35.1",lng:"129.1"})).state,"게시 승인","같은 위치는 다시 묻지 않는다");
});
test("번호 없는 저장은 게시된 내용도, 첫 등록의 임시 저장도 덮지 못한다",()=>{
  const u=shop("norev4915");save(u,body({hours:"10:00~20:00"}));
  assert.throws(()=>save(u,body({revision:undefined})),{status:409});assert.equal(published.get(u.id).hours,"10:00~20:00");
  const n={id:"new4915",loginId:"new4915"},d=save(n,body({submit:false}));save(n,body({submit:false,description:"새 글"}));
  for(const revision of [undefined,d.revision])assert.throws(()=>save(n,body({submit:false,description:"옛 글",revision})),{status:409});
  assert.equal(drafts.get(n.id).description,"새 글");
});
test("이름이 같거나 순서와 이름을 바꾼 메뉴도 제 가격으로 기록한다",()=>{
  const M=(title,price)=>({type:"메뉴",title,price}),priced=()=>audit.filter(x=>"before_price" in x).map(x=>[x.before_price,x.after_price]);
  const u=shop("same4915",{products:[M("정식",1000),M("정식",2000)]});
  let [a,b]=published.get(u.id).products;assert.ok(a.id&&b.id&&a.id!==b.id);
  audit.length=0;save(u,body({products:[a,{...b,price:2500}]}));assert.deepEqual(priced(),[[2000,2500]]);
  audit.length=0;save(u,body({products:[{...b,price:2500},{...a,title:"새 정식",price:1500}]}));assert.deepEqual(priced(),[[1000,1500]]);
  audit.length=0;save(u,body({products:[{...b,price:2500},{id:"pnew",...M("새 메뉴",9000)}]}));assert.deepEqual(priced(),[],"지우고 새로 넣은 메뉴는 가격 변경이 아니다");
  save(u,body({products:[...published.get(u.id).products,{...b}]}));const ids=published.get(u.id).products.map(x=>x.id);assert.equal(new Set(ids).size,3,"번호는 겹치지 않는다");
});
test("번호가 없던 옛 메뉴도 지우거나 고칠 때 실제 가격 변경만 기록한다",()=>{
  const M=(title,price)=>({type:"메뉴",title,price}),priced=()=>audit.filter(x=>"before_price" in x).map(x=>[x.before_price,x.after_price]);
  const old=(id,...rows)=>{const u=shop(id,{products:rows});for(const x of [...published.get(id).products,...drafts.get(id).products])delete x.id;audit.length=0;return u;};
  let u=old("legacy4915",M("정식",1000),M("정식",2000)),rows=listings.current(u.id).products;
  assert.ok(rows.every(x=>x.id));assert.deepEqual(rows.map(x=>x.id),published.get(u.id).products.map(x=>x.id),"화면과 공개된 항목의 번호가 같다");
  save(u,body({products:[rows[1]]}));assert.deepEqual(priced(),[],"하나를 지운 것은 가격 변경이 아니다");
  save(u,body({products:[{...rows[1],price:2500}]}));assert.deepEqual(priced(),[[2000,2500]]);
  // 새로고침하지 않은 옛 화면은 번호를 보내지 않는다.
  u=old("legacy4915b",M("정식",1000),M("정식",2000));
  assert.throws(()=>save(u,body({products:[M("정식",2000)]})),{status:409});assert.deepEqual(priced(),[]);assert.equal(published.get(u.id).products.length,2);
  u=old("legacy4915c",M("국수",1000),M("만두",2000));
  assert.throws(()=>save(u,body({products:[M("국수",1000),M("왕만두",2500)]})),{status:409},"이름을 바꾼 것인지 새것인지 알 수 없다");
  save(u,body({products:[M("만두",2500),M("국수",1000),M("전골",9000)]}));assert.deepEqual(priced(),[[2000,2500]],"이름이 하나뿐이면 같은 메뉴다");
  audit.length=0;save(u,body({products:[{id:"p1",...M("만두",3000)}]}));assert.deepEqual(priced(),[[2500,3000]],"지우고 같은 이름으로 다시 넣어도 가격 변경을 남긴다");
});
test("임시 저장한 항목과 공개된 항목의 번호가 어긋나지 않는다",()=>{
  const u=shop("mix4915");save(u,body({submit:false,description:"쓰는 중"}));
  for(const x of [...published.get(u.id).products,...drafts.get(u.id).products])delete x.id;
  assert.deepEqual(listings.current(u.id).products.map(x=>x.id),published.get(u.id).products.map(x=>x.id));
  assert.equal(listings.current("없음"),undefined);
});

// 음식점 메뉴 탭: 분류, 대표, 품절, 빈 상태와 사업자 입력.
import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
globalThis.React={Component:class{constructor(p){this.props=p;}setState(v){this.state={...this.state,...v};}},createElement:(type,props,...children)=>({type,props:props||{},children}),Fragment:"fragment"};
globalThis.window??=globalThis;globalThis.document??={documentElement:{lang:"ko"}};
const {details,MENU_LIMIT}=await import("../apps/api/src/modules/content/fields.js");
const {MenuBoard,menuGroups}=await import("../apps/web/src/features/menuBoard.js");
const menu=(title,more={})=>({type:"메뉴",title,...more});
const draw=n=>Array.isArray(n)?n.flatMap(draw):n==null||typeof n!=="object"?(typeof n==="string"?[n]:[]):typeof n.type==="function"&&!n.type.prototype?.render?draw(n.type({...n.props,children:n.children})):draw(n.children);
const board=rows=>{const c=new MenuBoard({rows});return draw(c.render());};
test("서버는 메뉴의 분류·대표·품절을 저장하고 다른 항목에는 넣지 않는다",()=>{
  const {products}=details({products:[menu("비빔밥",{group:" 식사 ",best:true,soldOut:"yes",price:"12000"}),{type:"상품",title:"고추장",best:true}]});
  assert.equal(products[0].group,"식사");assert.equal(products[0].best,true);assert.equal(products[0].soldOut,false,"참이라고 보낸 것만 받는다");assert.equal(products[0].price,12000);
  assert.ok(!("best" in products[1]));
  assert.throws(()=>details({products:[menu("가",{group:"가".repeat(21)})]}));
});
test("메뉴는 100개까지, 나머지 항목은 20개까지 따로 센다",()=>{
  const many=n=>Array.from({length:n},(_,i)=>menu("메뉴"+i)),goods=n=>Array.from({length:n},(_,i)=>({type:"상품",title:"상품"+i}));
  assert.equal(details({products:[...many(MENU_LIMIT),...goods(20)]}).products.length,MENU_LIMIT+20);
  assert.throws(()=>details({products:many(MENU_LIMIT+1)}),/메뉴는 최대/);
  assert.throws(()=>details({products:goods(21)}),/최대 20개/);
});
test("등록한 분류 순서대로 묶고 대표 메뉴를 먼저 보여 준다",()=>{
  const rows=[menu("칼국수",{group:"식사"}),menu("식혜",{group:"음료",soldOut:true,price:0}),menu("비빔밥",{group:"식사",best:true,price:12000}),menu("주먹밥")];
  assert.deepEqual(menuGroups(rows).map(g=>[g.name,g.list.map(x=>x.title)]),[["식사",["비빔밥","칼국수"]],["음료",["식혜"]],["",["주먹밥"]]]);
  const text=board(rows);
  assert.ok(text.includes("대표 메뉴")&&text.includes("품절")&&text.includes("기타 메뉴")&&text.some(x=>x.includes("12,000")),text.join());
  assert.equal(text.filter(x=>x.includes("원")).length,2,"가격을 모르면 쓰지 않는다");
});
test("메뉴가 없으면 없다고 알린다",()=>{
  assert.deepEqual(board([]),["등록된 메뉴가 없어요."]);
  const place=readFileSync("apps/web/src/features/place.js","utf8");
  assert.ok(place.indexOf('tabs.push(["items-메뉴"')<place.indexOf('tabs.push(["program"'),"업체 소개 바로 다음 탭이다");
  assert.match(place,/p\.group === "음식" \|\| menus\.length/);
});
test("전에 넣은 본문 사진과 서식은 그대로 보이고, 글자만 있으면 설명을 쓴다",async()=>{
  const {Post}=await import("../apps/web/src/features/postEditor.js"),{isRich}=await import("../apps/web/src/shared/post.js");
  const plain=menu("국수",{description:"맑은 국물",blocks:[{text:"맑은 국물"}]}),photo=menu("전골",{description:"버섯",blocks:[{text:"버섯"},{src:"/assets/a.jpg",text:""}]}),bold=menu("찜",{description:"매움",blocks:[{text:"매움",bold:true}]});
  assert.deepEqual([plain,photo,bold,menu("밥")].map(isRich),[false,true,true,false]);
  assert.equal(isRich(details({products:[plain]}).products[0]),false,"서버를 거쳐도 같다");
  const items=n=>Array.isArray(n)?n.flatMap(items):n?.type?[n,...items(typeof n.type==="function"&&!n.type.prototype?.render&&n.type!==Post?n.type({...n.props,children:n.children}):n.children)]:[];
  const posts=rows=>items(new MenuBoard({rows}).render()).filter(x=>x.type===Post).length;
  assert.equal(posts([photo,bold]),2);assert.equal(posts([plain]),0);
  assert.match(readFileSync("apps/partner/entry.js","utf8"),/type==="메뉴"&&!isRich\(x\)/,"고칠 때도 본문 편집기를 써서 지우지 않는다");
});

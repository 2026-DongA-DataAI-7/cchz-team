// v5.0.15 화면 오른쪽 위의 프로필과 메뉴: 마이페이지와 같은 휘장 그림을 쓰고, 달지 않은 것은 보이지 않는다.
import {nodes,words} from "./planner-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {MemberMenu}=await import("../apps/web/src/features/profile4.js");
const {Portrait}=await import("../apps/web/src/features/showcase.js");
const {STEPS,stepName}=await import("../apps/web/src/features/scratch/ranks.js");
const {frameFile}=await import("../apps/web/src/features/scratch/honors.js");
const all=(tree,name)=>nodes(tree).filter(x=>String(x.props.className||"").split(" ").includes(name));
// 함수로 된 조각(Portrait, Avatar, Names)을 끝까지 그린다.
const draw=x=>Array.isArray(x)?x.map(draw):!x?.props?x:typeof x.type==="function"&&!x.type.prototype?.render?draw(x.type(x.props)):{...x,props:{...x.props,children:draw(x.props.children)}};
function show(user,open=true){
  const menu=new MemberMenu({user:{id:"m1",nickname:"나그네",tag:"5538",...user}});
  menu.state={...menu.state,open};
  return draw(menu.render());
}
const rims=tree=>all(tree,"rim").map(x=>x.props.src);
test("휘장을 달면 위의 사진과 메뉴의 사진이 마이페이지와 같은 그림을 두른다",()=>{
  for(const [badge,step] of STEPS.entries()){
    const mine=rims(draw(Portrait({user:{badge}})));
    assert.deepEqual(mine,[frameFile(step)]);
    assert.deepEqual(rims(show({badge})),[mine[0],mine[0]]);
    assert.deepEqual(rims(show({badge},false)),mine,"메뉴를 닫아도 위의 사진에는 남는다");
  }
});
test("메뉴에는 단 것만 이름이 나온다",()=>{
  const names=user=>all(show(user),"wornNames").map(words);
  const step=STEPS.findIndex(s=>s.rank===3);
  const both=names({badge:step,honor:"감자 대장군"});
  assert.equal(both.length,1);assert.match(both[0],/감자 대장군/);assert.ok(both[0].includes(stepName(STEPS[step])));
  assert.doesNotMatch(names({badge:step,honor:null})[0],/대장군/);
  const honor=show({badge:null,honor:"감귤 마스터"});
  assert.match(words(all(honor,"wornNames")[0]),/감귤 마스터/);assert.deepEqual(rims(honor),[]);
  for(const user of [{},{badge:null,honor:null},{badge:999,honor:"없는 칭호"}]){
    const none=show(user);
    assert.deepEqual([rims(none).length,all(none,"wornNames").length,all(none,"face4").length],[0,0,2],JSON.stringify(user));
  }
});
test("휘장의 구멍에 사진을 맞추는 자리는 한 곳에서만 정한다",()=>{
  // 다른 화면의 사진 크기 규칙이 테두리 안의 사진에 닿으면 그림과 어긋난다.
  for(const f of ["member","zone"])for(const [rule] of readFileSync(`apps/web/src/shared/${f}.css`,"utf8").matchAll(/[^{};]*(?:head-account|menuWho42)[^{};]*\.face4\s*\{/g))
    assert.match(rule,/> \.face4\s*\{$/,rule.trim());
  assert.equal(readFileSync("apps/web/src/shared/showcase.css","utf8").match(/\.framed[^{}]*\.face4[^{]*\{[^}]*left:/g).length,1);
});
test("화면이 낮아도 메뉴의 끝까지 스크롤할 수 있고 휴대폰에서는 탭바 위에서 끝난다",()=>{
  const rules=[...readFileSync("apps/web/src/shared/zone.css","utf8").matchAll(/\.account42 nav \{([^}]*max-height[^}]*)\}/g)].map(m=>m[1]);
  assert.equal(rules.length,2);
  assert.match(rules[0],/max-height:calc\(100dvh - var\(--top\)[^;]*;overflow-y:auto/);
  assert.match(rules[1],/78px - env\(safe-area-inset-bottom\)/);
});
test("휘장 그림 28장은 크기가 같고 배경이 비어 있는 새 파일이다",()=>{
  const files=STEPS.map(frameFile);
  assert.equal(new Set(files).size,28);
  for(const f of files){
    assert.match(f,/\/rim\d+-[123]\.webp$/);
    const b=readFileSync("apps/web/public"+f);
    assert.equal(b.toString("latin1",12,16),"VP8X",f);
    assert.ok(b[20]&16,f+" 투명도");
    assert.deepEqual([b.readUIntLE(24,3)+1,b.readUIntLE(27,3)+1],[440,440],f);
  }
});
test("위쪽 휘장은 검색창 바로 아래에 오는 너비에서 줄이고 내린다",()=>{
  const css=readFileSync("apps/web/src/shared/showcase.css","utf8");
  assert.match(css,/@media screen and \(max-width:1150px\) \{\s*\.head-account \.framed \{--rim:54px;top:5px;/);
  assert.equal(css.match(/\.head-account \.framed \{--rim:/g).length,2,"크기는 넓은 화면과 1150px 이하 두 곳에서만 정한다");
});
test("메뉴가 열린 동안에만 떠 있는 두 단추를 숨긴다",()=>{
  const rule=readFileSync("apps/web/src/shared/zone.css","utf8").match(/body:has\(([^)]*)\) :is\(([^)]*)\) \{visibility:hidden\}/);
  assert.equal(rule[1],".account42 nav");
  assert.deepEqual(rule[2].split(","),[".assistant-button",".backToTop"]);
  // nav는 메뉴가 열렸을 때만 있다. 늘 있으면 단추가 사라진 채로 남는다.
  const navs=tree=>nodes(tree).filter(x=>x.type==="nav").length;
  assert.deepEqual([navs(show({},true)),navs(show({},false))],[1,0]);
});

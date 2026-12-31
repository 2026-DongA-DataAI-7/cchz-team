// v5.0.34: 넓은 화면에서 일정 계획의 고르는 칸을 한 줄로 줄이고, 남는 높이를 일정과 지도에 준다.
// v5.0.40: 기준을 1800px에서 1500px로 낮췄다. 배율 125%인 1920px 화면(1536px)에서 한 줄이 나오지 않았다.
// 높이 기준도 한 줄일 때는 700px에서 600px로 낮췄다. 600px에서 세 칸 높이(442px)와 지도(168px)가 두 줄 배치 700px(429px, 155px)보다 크다.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const css=readFileSync(new URL("../apps/web/src/shared/planFill.css",import.meta.url),"utf8");
const wide=css.slice(css.indexOf("@media (min-width:1500px)"));

test("한 줄 배치는 1500px 이상에서만이다. 그보다 좁으면 두 줄 배치 그대로다",()=>{
  assert.match(wide,/^@media \(min-width:1500px\) and \(min-height:600px\) \{/);
  const first=css.slice(0,css.indexOf("@media (min-width:1500px)"));
  // 두 줄 배치의 규칙은 건드리지 않았다.
  assert.match(first,/grid-template-rows:auto auto minmax\(0,1fr\)/);
  assert.match(first,/\.planner45 > \.plan-config \{grid-column:1\/-1;/);
});
test("제목, 기간, 고르는 칸, 단추가 한 줄이고 세 칸이 그 아래를 다 쓴다",()=>{
  assert.match(wide,/\.planner45 \{grid-template-columns:auto auto minmax\(0,1fr\);grid-template-rows:auto minmax\(0,1fr\);/);
  assert.match(wide,/\.planner45 > \.plan-config \{grid-column:3;grid-row:1;display:flex;/);
  // 페이지 높이는 위아래 여백(8px + 10px)을 뺀 만큼이다. 페이지 스크롤이 생기지 않는다.
  assert.match(wide,/\.app\.integrated:has\(\.planner45\) \{padding:calc\(var\(--top\) \+ 8px\) 16px 10px\}/);
  assert.match(wide,/height:calc\(100dvh - var\(--top\) - 18px\)/);
});
test("칸은 줄 끝까지 늘어나 단추와 붙고, 좁아져도 넘치지 않는다",()=>{
  // 남는 폭은 내용 길이에 맞춰 나눈다. 날짜 칸은 140px 아래로 줄지 않고 지역 이름 칸은 줄이지 않는다(영어 이름이 잘렸다).
  assert.match(wide,/\.plan-config > :is\(label,\.planTime\) \{display:flex;flex:1 1 auto;[^}]*min-width:0;/);
  assert.match(wide,/\.plan-config input\[type=date\] \{width:140px;min-width:140px\}/);
  assert.match(wide,/\.plan-config > \.planArea \{flex-shrink:0\}/);
  assert.match(wide,/\.plan-config :is\(\.timePickBtn,\.areaPickBtn,input\) \{flex:1;width:auto;min-width:0;/);
  assert.match(wide,/\.plan-config > \.btn \{flex:0 0 160px;/);
});
test("글씨 크기는 앞의 규칙과 같은 꼴이고, 금지된 꾸밈이 없다",()=>{
  const sizes=[...wide.matchAll(/font-size:([^;}]+)/g)].map(x=>x[1]);
  assert.ok(sizes.length>=3&&sizes.every(v=>/^calc\(\d+px \+ var\(--f\)(\*[\d.]+)?\)$/.test(v)),sizes.join(" | "));
  assert.ok(!/!important|gradient|box-shadow/.test(css));
  // 장소 칸을 좁히고 일정과 지도를 넓힌다.
  assert.match(wide,/grid-template-columns:minmax\(430px,1\.12fr\) minmax\(300px,\.68fr\) minmax\(0,1\.5fr\)/);
});
test("이름표의 작은 글씨가 칸에서 여는 창까지 내려가지 않는다",()=>{
  // 이름표 글씨는 칸 묶음에 준다. 그 안의 지역 창과 시간 창은 두 줄 배치의 값(15px, 굵게, 줄바꿈)으로 되돌린다.
  const first=css.slice(0,css.indexOf("@media (min-width:1500px)"));
  assert.match(first,/\.plan-config :is\(\.planTime,label\) \{font-size:calc\(15px \+ var\(--f\)\)\}/);
  assert.match(wide,/\.plan-config :is\(\.areaPop,\.timePop\) \{font-size:calc\(15px \+ var\(--f\)\);font-weight:600;white-space:normal\}/);
});
test("영어는 1920px보다 좁으면 이름표를 칸 위에 올린다",()=>{
  // 영어 이름표를 옆에 두면 1536px에서 연박의 네 칸이 들어가지 않아 시간 단추의 글이 잘렸다.
  const en=css.slice(css.indexOf("@media (min-width:1500px) and (max-width:1919px)"));
  assert.match(en,/^@media \(min-width:1500px\) and \(max-width:1919px\) and \(min-height:600px\) \{/);
  assert.match(en,/\.planner45:lang\(en\) > \.plan-config > :is\(label,\.planTime\) \{flex-direction:column;align-items:stretch;/);
  // 다른 언어의 규칙은 넣지 않았다.
  assert.equal(en.match(/:lang\(/g).length,2);
  assert.ok(!/:lang\((?!en\))/.test(css));
});

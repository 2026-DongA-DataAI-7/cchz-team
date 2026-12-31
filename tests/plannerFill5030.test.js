// v5.0.30: 일정 계획을 넓은 화면에서 스크롤 없이 꽉 채우고, 글씨와 지도를 화면 높이에 맞춰 키운다.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const css=read("apps/web/src/shared/planFill.css"),page=read("apps/web/index.html"),planner=read("apps/web/src/features/planner.js");

test("넓은 화면에서만 바꾼다. 세 칸이 나란한 폭(1251px 이상)과 충분한 높이일 때다",()=>{
  const rules=css.replace(/\/\*[\s\S]*?\*\//g,"").trim();
  // v5.0.40: 한 줄 배치가 되는 1500px 이상은 높이 600px부터다. 그보다 좁은 화면은 700px 그대로다.
  assert.match(rules,/^@media \(min-width:1251px\) and \(min-height:700px\), \(min-width:1500px\) and \(min-height:600px\) \{/,"모든 규칙이 한 조건 안에 있다");
  // v5.0.34: 더 넓은 화면의 한 줄 배치가 둘째 조건으로 더해졌다. v5.0.40: 그 기준이 1500px이고, 영어 이름표를 올리는 셋째 조건이 있다.
  assert.deepEqual(rules.match(/@media[^{]+/g).map(x=>x.trim()),["@media (min-width:1251px) and (min-height:700px), (min-width:1500px) and (min-height:600px)","@media (min-width:1500px) and (min-height:600px)","@media (min-width:1500px) and (max-width:1919px) and (min-height:600px)"]);
  // 두 칸으로 바뀌는 기존 기준(1250px 이하)과 맞닿아 있다.
  assert.match(read("apps/web/src/shared/location45.css"),/@media\(max-width:1250px\)\{\.planner45 \.planning45/);
});
test("페이지 스크롤 없이 화면 높이를 다 쓰고, 양옆 여백을 줄인다",()=>{
  assert.match(css,/\.app\.integrated:has\(\.planner45\) \{padding:calc\(var\(--top\) \+ 14px\) 20px 14px\}/);
  assert.match(css,/\.app\.integrated:has\(\.planner45\) \.content \{max-width:none;min-height:0\}/);
  assert.match(css,/height:calc\(100dvh - var\(--top\) - 28px\)/);
  assert.match(css,/grid-template-rows:auto auto minmax\(0,1fr\)/);
  // 지도 칸이 가장 넓다.
  assert.match(css,/grid-template-columns:minmax\(410px,1\.06fr\) minmax\(310px,\.8fr\) minmax\(0,1\.4fr\)/);
});
test("글씨와 사진은 화면 높이가 768px보다 큰 만큼만 커진다",()=>{
  assert.match(css,/--up:clamp\(0px,100vh - 768px,500px\)/);
  assert.match(css,/--f:calc\(var\(--up\)\*\.011\)/);
  // 크기는 모두 기본값에 --f를 더한 꼴이다. 768px에서는 기본값 그대로다.
  const sizes=[...css.matchAll(/font-size:([^;}]+)/g)].map(x=>x[1]);
  assert.ok(sizes.length>=10);
  assert.ok(sizes.every(v=>/^calc\(\d+px \+ var\(--f\)(\*[\d.]+)?\)$/.test(v)),sizes.join(" | "));
});
test("크게 본 지도와 다른 화면은 건드리지 않는다",()=>{
  // 지도 칸의 규칙은 크게 본 지도(.big)를 뺀다.
  const map=[...css.matchAll(/\.plan45-map([^ {,]*)/g)].map(x=>x[1]);
  assert.ok(map.length>=6&&map.every(v=>v===":not(.big)"),map.join(" "));
  // 모든 선택자가 일정 계획 화면 안이다.
  const rules=css.replace(/\/\*[\s\S]*?\*\//g,"").trim().replace(/@media[^{]+\{/g,"");
  for(const sel of [...rules.matchAll(/(?:^|\})\s*([^{}]+)\{/g)].map(x=>x[1].trim()).filter(Boolean))
    assert.match(sel,/\.planner45/,sel);
});
test("제목 아래 설명과 이동수단 제목은 화면 읽기 도구에 남긴다",()=>{
  // 숨기는 규칙은 한 번만 적고 두 곳이 같이 쓴다.
  assert.match(css,/:is\(\.planner45 > h1 \+ p,\.planner45 > \.planning45 \.plan45-map:not\(\.big\) > \.transport462 legend\) \{position:absolute;width:1px;height:1px;/);
  assert.equal(css.split("clip-path").length-1,1);
  assert.match(planner,/h\("h1", null, t\("일정 계획"\)\)/);
  assert.ok(!/display:none/.test(css.replace(/\.footer \{display:none\}/,"")),"안내 줄 말고는 지우지 않는다");
});
test("금지한 꾸밈을 쓰지 않고, 화면이 새 CSS를 읽는다",()=>{
  assert.ok(!/!important|linear-gradient|box-shadow|@layer/.test(css));
  assert.match(page,/<link rel="stylesheet" href="\/src\/shared\/planFill\.css">/);
  // 여행 도우미 단추 자리를 비운다.
  assert.match(css,/\.plan45-map:not\(\.big\) > \.btn\.primary \{width:calc\(100% - 168px\);margin-right:168px\}/);
  // 아래 안쪽 여백으로는 가운데 줄이 단추 밑에 올 수 있다. 목록 상자를 단추(58px) 위에서 끝낸다.
  assert.match(css,/\.map-closed \.candidate45-list \{margin-bottom:62px\}/);
  assert.ok(!css.includes("padding-bottom:76px"));
});

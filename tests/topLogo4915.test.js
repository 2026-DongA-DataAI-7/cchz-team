// 로고는 위쪽 줄에 하나만 있고, 왼쪽 메뉴는 그 아래에서 시작한다.
import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,statSync} from "node:fs";
globalThis.React={Component:class{constructor(p){this.props=p;}},createElement:(type,props,...children)=>({type,props:props||{},children})};
globalThis.localStorage??={getItem:()=>null,setItem(){},removeItem(){}};globalThis.sessionStorage??=globalThis.localStorage;
const {topBar}=await import("../apps/web/src/app/topBar.js");
const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n?.type?[n,...nodes(n.children)]:[];
test("위쪽 줄 맨 앞의 로고를 누르면 홈으로 간다",()=>{
  const went=[],bar=topBar({state:{draft:"",favs:[],recent:[],lang:"ko",currency:"KRW"},go:p=>went.push(p)}),logo=bar.children[0];
  assert.equal(logo.props.className,"logo");assert.equal(logo.props["aria-label"],"나들이 홈");logo.props.onClick();assert.deepEqual(went,["home"]);
  const img=nodes(logo).find(x=>x.type==="img");assert.ok(statSync("apps/web/public"+img.props.src).size<40000);
  assert.ok(!/className: "logo"/.test(readFileSync("apps/web/src/features/search/sidebar.js","utf8")));
});

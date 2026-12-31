// 검색창은 치는 동안 화면 전체를 다시 그리지 않고, 큰 목록은 압축해서 한 번만 준비한다.
import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {brotliDecompressSync,gunzipSync} from "node:zlib";
import {get} from "node:http";
globalThis.React={Component:class{constructor(p){this.props=p;}},createElement:(type,props,...children)=>({type,props:props||{},children})};
const {SearchBox}=await import("../apps/web/src/app/searchBox.js"),{memoLast}=await import("../apps/web/src/shared/memo.js");
const box=(draft="")=>{
  const calls=[],b=new SearchBox({draft,change:v=>calls.push(["change",v]),search:v=>calls.push(["search",v])});
  b.setState=v=>{b.state={...b.state,...v};};
  const input=()=>b.render().children.find(x=>x.type==="input").props;
  return {b,calls,input,type:v=>input().onChange({target:{value:v}}),draft:v=>{const old=b.props;b.props={...old,draft:v};b.componentDidUpdate(old);}};
};
test("글자를 치는 동안에는 알리지 않고, 검색하거나 벗어날 때 한 번 알린다",()=>{
  const x=box();for(const v of ["경","경복","경복궁"])x.type(v);
  assert.equal(x.input().value,"경복궁");assert.deepEqual(x.calls,[]);
  x.input().onBlur();assert.deepEqual(x.calls,[["change","경복궁"]]);
  x.draft("경복궁");x.input().onBlur();assert.equal(x.calls.length,1,"그대로면 다시 알리지 않는다");
  x.b.render().props.onSubmit({preventDefault(){}});assert.deepEqual(x.calls.at(-1),["search","경복궁"]);
});
test("조건 초기화나 뒤로 가기로 검색어가 바뀌면 따라간다",()=>{
  const x=box("한옥");x.draft("");assert.equal(x.input().value,"");x.draft("공방");assert.equal(x.input().value,"공방");
  x.type("공방 체험");x.draft("공방");assert.equal(x.input().value,"공방 체험","다른 화면 갱신이 치던 글자를 지우지 않는다");
});
test("값이 그대로일 때만 앞선 계산을 다시 쓴다",()=>{
  let n=0;const run=memoLast((...a)=>{n++;return a.length;}),list=[];
  run(list,1);run(list,1);assert.equal(n,1);run([],1);run([],1);assert.equal(n,3);run(list,NaN);run(list,NaN);assert.equal(n,4);
  let fail=true;const once=memoLast(()=>{if(fail)throw Error("x");return "ok";});assert.throws(()=>once(1));fail=false;assert.equal(once(1),"ok");
});
test("큰 목록을 훑는 계산은 기억해 둔 것을 쓴다",()=>{
  const page=readFileSync("apps/web/src/app/searchPage.js","utf8").split("export function searchPage")[1];
  for(const name of ["recommendations(","scopedRegistry(","tagSections(","provinceOptions(","provinceFor("])assert.ok(!page.includes(name),name);
});
test("장소 목록은 br과 gzip으로 같은 내용을 보내고, 받지 못하는 곳에는 그대로 보낸다",async t=>{
  const {createServer}=await import("../apps/api/src/server.js"),server=createServer();
  await new Promise(ok=>server.listen(0,"127.0.0.1",ok));t.after(()=>new Promise(ok=>server.close(ok)));
  const ask=(encoding,extra={})=>new Promise((ok,no)=>get({port:server.address().port,host:"127.0.0.1",path:"/api/catalogue",agent:false,headers:{"accept-encoding":encoding,...extra}},r=>{
    const parts=[];r.on("data",d=>parts.push(d)).on("end",()=>ok({status:r.statusCode,h:r.headers,body:Buffer.concat(parts)}));}).on("error",no));
  const [plain,gz,br,br2,off]=await Promise.all([ask("identity"),ask("gzip"),ask("gzip, deflate, br"),ask("br"),ask("gzip, br;q=0")]);
  assert.equal(plain.h["content-encoding"],undefined);assert.equal(gz.h["content-encoding"],"gzip");assert.equal(br.h["content-encoding"],"br");assert.equal(off.h["content-encoding"],"gzip");
  assert.ok(gunzipSync(gz.body).equals(plain.body));assert.ok(brotliDecompressSync(br.body).equals(plain.body));assert.ok(br2.body.equals(br.body));
  assert.equal(br.h.vary,"Accept-Encoding");assert.equal((await ask("br",{"if-none-match":br.h.etag})).status,304);
  const again=await ask("identity",{"if-none-match":br.h.etag});assert.equal(again.status,304);assert.equal(again.h.vary,"Accept-Encoding");assert.equal(plain.h.vary,"Accept-Encoding");
  const sent=async x=>(await ask(x)).h["content-encoding"];
  assert.deepEqual(await Promise.all(["gzip;q=0","gzip;q=0.0, br; q=0","","*","br;q=0, *","GZIP;q=0.5","br;q=0.1, gzip;q=1","identity, gzip;q=0.5","identity;q=0, gzip;q=0.1"].map(sent)),[undefined,undefined,undefined,"br","gzip","gzip","gzip",undefined,"gzip"]);
  for(const all of ["identity;q=0, br;q=0, gzip;q=0","*;q=0"]){const no=await ask(all,{"if-none-match":br.h.etag});assert.equal(no.status,406);assert.equal(no.h["content-encoding"],undefined);assert.equal(no.h.vary,"Accept-Encoding");}
  assert.equal((await ask("*;q=0, identity")).status,200);
});

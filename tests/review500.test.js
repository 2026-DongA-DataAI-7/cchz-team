// v5.0.0 병합 전 검수에서 나온 문제가 다시 생기지 않는지 본다. DB가 필요한 것은 mysql500.test.js에 있다.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {approvedIds,codeOf,compare,publish,recommend} from "../scripts/publish.js";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
function browser(works=true){
  const box=new Map(),heard=[];
  globalThis.localStorage={getItem:k=>box.get(k)??null,setItem:(k,v)=>{if(!works)throw Error("막힘");box.set(k,v);},removeItem:k=>box.delete(k)};
  globalThis.sessionStorage={getItem:()=>null};
  globalThis.window={addEventListener:(name,work)=>name==="storage"&&heard.push(work)};
  // 다른 탭이 저장소를 고치면 이 탭에는 storage 이벤트가 온다.
  return {box,refuse(){consent.refuseLocation();},other(key){box.delete(key);for(const work of heard)work({key});},agree(key){box.set(key,JSON.stringify({version:1,at:"2026-12-29T00:00:00.000Z"}));for(const work of heard)work({key});}};
}
const KEY="nadeuri-v1:locationConsent",tab=browser();
let answer;
Object.defineProperty(globalThis,"navigator",{configurable:true,value:{geolocation:{getCurrentPosition:ok=>{answer=ok;}}}});
const {readFile}=await import("node:fs/promises"),vm=await import("node:vm"),context=vm.createContext({console});
vm.runInContext(await readFile(new URL("../apps/web/public/vendor/react.production.min.js",import.meta.url),"utf8"),context);
globalThis.React=context.React;
const near=await import("../apps/web/src/features/nearby.js"),consent=await import("../apps/web/src/features/locationConsent.js");
const here={coords:{latitude:36,longitude:127,accuracy:10}};
test("다른 탭에서 위치 동의를 거두면 이 탭도 따르고 찾던 위치를 버린다",()=>{
  consent.agreeLocation();
  near.requestLocation();
  answer(here);
  assert.ok(near.currentLocation());
  near.requestLocation();
  tab.other(KEY);
  assert.equal(consent.locationAgreed(),false);
  answer(here);
  assert.equal(near.currentLocation(),null);
  answer=undefined;
  near.requestLocation();
  assert.equal(answer,undefined,"다시 동의하기 전에는 브라우저에 묻지 않는다");
});
test("다른 탭의 철회는 주소로 정한 위치를 지우지 않는다",()=>{
  consent.agreeLocation();
  near.setLocation({lat:36,lng:127,label:"경주"});
  tab.other(null);
  assert.equal(near.currentLocation().label,"경주");
  near.clearLocation();
});
test("설정의 위치 스위치는 다른 탭에서 바꾼 동의를 따라간다",async()=>{
  const {LocationUse}=await import("../apps/web/src/features/settings.js");
  consent.agreeLocation();
  const use=new LocationUse({});
  use.setState=patch=>Object.assign(use.state,patch);
  assert.equal(use.state.on,true);
  use.componentDidMount();
  tab.other(KEY);
  assert.equal(use.state.on,false,"다른 탭에서 끄면 꺼진 것으로 보인다");
  tab.agree(KEY);
  assert.equal(use.state.on,true,"다른 탭에서 켜면 켜진 것으로 보인다");
  use.componentWillUnmount();
  tab.other(KEY);
  assert.equal(use.state.on,true,"화면을 떠난 뒤에는 듣지 않는다");
});
test("길찾기가 위치나 경로를 기다리는 사이 동의를 거두면 좌표를 보내지도 그리지도 않는다",async t=>{
  const {PlaceMap}=await import("../apps/web/src/features/map.js"),old=globalThis.fetch,c=new PlaceMap({place:{lat:36.1,lng:127}});
  c.setState=p=>{c.state={...c.state,...p};};
  c.componentDidMount();
  t.after(()=>{globalThis.fetch=old;c.componentWillUnmount();});
  let sent=0,arrive;
  globalThis.fetch=()=>{sent++;return new Promise(ok=>{arrive=()=>ok(Response.json({meters:10,estimatedMinutes:1,lines:[]}));});};
  const settle=()=>new Promise(ok=>setTimeout(ok,5)),off=[()=>tab.other(KEY),()=>tab.refuse()];
  for(const refuse of off){
    consent.agreeLocation();
    const waiting=c.route({lat:36.1,lng:127});
    refuse();answer(here);await waiting;
    assert.equal(sent,0,"위치를 받기 전에 거두면 보내지 않는다");
    assert.equal(c.state.busy,false);
  }
  for(const refuse of off){
    consent.agreeLocation();
    const before=sent,waiting=c.route({lat:36.1,lng:127});
    answer(here);await settle();
    assert.equal(sent,before+1);
    refuse();arrive();await waiting;
    assert.deepEqual([c.state.route,c.state.origin,c.state.busy],[null,null,false]);
  }
  consent.agreeLocation();
  const drawn=c.route({lat:36.1,lng:127});
  answer(here);await settle();arrive();await drawn;
  assert.ok(c.state.route&&c.state.origin);
  tab.other(KEY);
  assert.deepEqual([c.state.route,c.state.origin],[null,null],"그려 둔 경로도 지운다");
  consent.agreeLocation();
  const count=sent,left=c.route({lat:36.1,lng:127});
  c.componentWillUnmount();answer(here);await left;
  assert.equal(sent,count,"화면을 닫은 뒤에는 보내지 않는다");
});
test("저장소를 쓸 수 없는 브라우저는 이 화면에서만 동의를 기억한다",()=>{
  browser(false);
  consent.agreeLocation();
  assert.equal(consent.locationAgreed(),true);
  consent.refuseLocation();
  assert.equal(consent.locationAgreed(),false);
});
test("승인 목록은 첫 칸만 읽고, 비었거나 겹치면 거절한다",()=>{
  assert.deepEqual(approvedIds('\uFEFFservice_id,이름\r\n"A-1","가, 나"\r\nB-2\r\n'),["A-1","B-2"]);
  assert.throws(()=>approvedIds("service_id\n"),/비어/);
  assert.throws(()=>approvedIds("A\nB\nA"),/두 번/);
  assert.equal(codeOf(["b","a"]),codeOf(["a","b"]));
  assert.notEqual(codeOf(["a","b"]),codeOf(["a","c"]));
  assert.notEqual(codeOf(["a"],"공개"),codeOf(["a"],"추천"));
  assert.notEqual(codeOf(["a"],"공개","서버1/db"),codeOf(["a"],"공개","서버2/host/3306/db"),"다른 DB에서는 번호가 다르다");
  assert.notEqual(codeOf(["a","b"],"공개","서버1/db",["a"]),codeOf(["a","b"],"공개","서버1/db",["a","b"]),"바꿀 곳이 달라지면 번호가 다르다");
});
test("승인 목록에 공개할 수 없는 곳이 있으면 하나도 바꾸지 않는다",async()=>{
  const rows=[{id:1,place:"a",status:"draft",ready:1,recommend:"N",festival:0},{id:2,place:"b",status:"draft",ready:1,recommend:"N",festival:1},{id:3,place:"c",status:"draft",ready:0},{id:4,place:"d",status:"public",ready:0}],changed=[];
  const at="서버1/host/3306/db",c={query:async(sql,args)=>{
    if(sql.includes("@@server_uuid"))return [[{server:"서버1",host:"host",port:3306,name:"db"}]];
    if(sql.startsWith("SELECT"))return [rows];
    if(sql.startsWith("INSERT"))return [{}];
    changed.push(...args[0]);
    for(const r of rows)if(args[0].includes(r.id))r.status="public";
    return [{affectedRows:args[0].length}];
  }};
  assert.deepEqual((await compare(c,["a","b"])).hidden,["a"]);
  const seen=await compare(c,["a","c","none"]);
  assert.deepEqual([seen.open.map(r=>r.place),seen.hidden,seen.wrong,seen.unlisted],[["a"],["a"],["c","none"],["d"]]);
  await assert.rejects(publish(work=>work(c),["a","c"],codeOf(["a","c"],"공개",at,["a"])),/하나도/);
  // 다른 DB에서 받은 번호나, 받은 뒤에 바꿀 곳이 달라진 번호로는 바꾸지 않는다.
  await assert.rejects(publish(work=>work(c),["a","d"],codeOf(["a","d"],"공개","서버2/host/3306/db",["a"])),/확인 번호/);
  await assert.rejects(publish(work=>work(c),["a","d"],codeOf(["a","d"],"공개",at,[])),/확인 번호/);
  await assert.rejects(publish(work=>work(c),["a","d"]),/확인 번호/);
  assert.deepEqual(changed,[]);
  assert.deepEqual(await publish(work=>work(c),["a","d"],codeOf(["a","d"],"공개",at,["a"])),{opened:1,already:1});
  assert.deepEqual(changed,[1]);
});
test("추천 허용은 공개된 장소만 따로 켜고 축제는 그대로 둔다",async()=>{
  const rows=[{id:1,place:"a",ready:1,recommend:"N",festival:0},{id:2,place:"b",ready:1,recommend:"Y",festival:0},{id:3,place:"f",ready:1,recommend:"N",festival:1},{id:4,place:"d",ready:0,recommend:"N",festival:0}],changed=[];
  const at="서버1/host/3306/db",c={query:async(sql,args)=>{
    if(sql.includes("@@server_uuid"))return [[{server:"서버1",host:"host",port:3306,name:"db"}]];
    if(sql.startsWith("SELECT"))return [rows];
    if(sql.startsWith("UPDATE"))changed.push(...args[0]);
    return [{affectedRows:args[0].length}];
  }};
  await assert.rejects(recommend(work=>work(c),["a","d"],codeOf(["a","d"],"추천",at,["a"])),/하나도/);
  await assert.rejects(recommend(work=>work(c),["a","b","f"],codeOf(["a","b","f"],"추천","서버2/host/3306/db",["a"])),/확인 번호/);
  await assert.rejects(recommend(work=>work(c),["a","b","f"],codeOf(["a","b","f"],"공개",at,["a"])),/확인 번호/);
  assert.deepEqual(changed,[]);
  assert.deepEqual(await recommend(work=>work(c),["a","b","f"],codeOf(["a","b","f"],"추천",at,["a"])),{turned:1,already:1,festivals:1});
  assert.deepEqual(changed,[1]);
});
test("공개한 곳은 500곳씩 나눠 기록한다",async()=>{
  // 9천 곳을 한 줄에 적으면 그 줄이 MySQL의 정렬 메모리보다 커진다.
  const rows=Array.from({length:1200},(_,i)=>({id:i+1,place:"p"+i,status:"draft",ready:1,recommend:"N",festival:0})),ids=rows.map(r=>r.place),notes=[];
  const c={query:async(sql,args)=>{
    if(sql.includes("@@server_uuid"))return [[{server:"서버1",host:"host",port:3306,name:"db"}]];
    if(sql.startsWith("SELECT"))return [rows];
    if(sql.startsWith("INSERT"))return notes.push(args),[{}];
    for(const r of rows)if(args[0].includes(r.id)){if(sql.includes("recommend_yn"))r.recommend="Y";else{r.status="public";r.ready=0;}}
    return [{affectedRows:args[0].length}];
  }};
  const code=codeOf(ids,"공개","서버1/host/3306/db",ids);
  assert.deepEqual(await publish(work=>work(c),ids,code),{opened:1200,already:0});
  assert.deepEqual(notes.map(([action,ref,data])=>[action,ref,JSON.parse(data).places.length]),[["장소 공개",code,500],["장소 공개",code,500],["장소 공개",code,200]]);
  assert.deepEqual(notes.flatMap(x=>JSON.parse(x[2]).places),ids);
});
test("좁은 휴대폰에서 상세의 버튼 줄과 태그 찾기 줄이 화면 밖으로 밀리지 않는다",()=>{
  // 리뷰 점수가 붙으면 주소와 버튼이 한 줄에 들어가지 않는다. 넘치는 줄은 아래로 내린다.
  assert.match(read("apps/web/src/shared/travel.css"),/@media \(max-width: 700px\) \{[^@]*\.venue-meta \{[^}]*flex-wrap: wrap;/);
  // 칸 너비를 내용에 맞추면 태그 찾기 줄이 줄바꿈하지 못하고 320px 화면을 넘는다.
  const css=read("apps/web/src/shared/styles.css");
  assert.ok(css.includes(".tag-picker{display:grid;grid-template-columns:minmax(0,1fr);"));
  assert.ok(css.includes(".tag-picker>.row:first-child input{flex:1 1 120px;"));
});
test("이관 파일은 다시 실행할 수 있고 새 설치 파일과 같은 표를 만든다",()=>{
  const tables=text=>[...text.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?`(app_\w+)` \(([\s\S]*?)\n\)/g)].map(x=>[x[1],x[2]]);
  const move=read("database/migrations/migrate_v4.9.15_to_v5.0.0.sql");
  assert.equal(move.match(/CREATE TABLE IF NOT EXISTS/g).length,2);
  assert.doesNotMatch(move,/CREATE TABLE `|DROP|DELETE|ALTER/);
  assert.deepEqual(tables(move).sort(),tables(read("database/nadeuri_v5.0.0_schema.sql")).sort());
});

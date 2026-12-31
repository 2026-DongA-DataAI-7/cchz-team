// v4.9.14 나들이 지도: 지역 목록, 계급, 비회원 안내, 회원의 기록, 저장 실패, 메뉴와 문구.
import {live,nodes,words as texts,storage,ui,P} from "./planner-env.js";
import {account,signupBody,verifyBody} from "./setup.js";
import test,{beforeEach} from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {existsSync,readdirSync,readFileSync} from "node:fs";
const {AREAS}=await import("../apps/web/src/features/scratch/areas.js");
const {ART}=await import("../apps/web/src/features/scratch/art.js");
const {areaName,artName}=await import("../apps/web/src/features/scratch/areaNames.js");
const {RANKS,STEPS,stepAt,stepName,badgeFile}=await import("../apps/web/src/features/scratch/ranks.js");
const {ScratchMap}=await import("../apps/web/src/features/scratchMap.js");
const {handler}=await import("../apps/api/src/server.js");
// 앞 판에서 비회원이 연 조각이 남아 있던 자리다. 이제 읽지도 쓰지도 않는다.
const OLD=P+"scratch:guest";
beforeEach(()=>{storage.clear();ui.answer=true;ui.asked.length=0;});
// 창과 캔버스가 필요한 부분은 브라우저에서 확인하고, 여기서는 상태와 저장만 본다.
const open=(user=null,notices=[],login=()=>{})=>{
  const c=live(new ScratchMap({user,lang:"ko",login,notify:(...n)=>notices.push(n)}));
  c.turn=c.lay=()=>{};
  c.effects={burst(){},stop(){}};
  c.stage={firstChild:{focus(){}},getBoundingClientRect:()=>({left:0,top:0,width:1,height:1})};
  c.box={open:true};
  return c;
};
const area=key=>AREAS.find(a=>a.key===key);
// 회원 쪽은 실제 메모리 서버에 붙인다.
const server=http.createServer(handler);await new Promise(ok=>server.listen(0,"127.0.0.1",ok));server.unref();
const base="http://127.0.0.1:"+server.address().port+"/api/";
// planner-env가 fetch를 가짜로 바꾸므로 서버에는 직접 요청한다.
const net=(url,o={})=>new Promise((ok,no)=>{
  const r=http.request(url,{method:o.method||"GET",headers:o.headers},x=>{let s="";x.on("data",d=>{s+=d;});
    x.on("end",()=>ok({status:x.statusCode,ok:x.statusCode<400,headers:{get:k=>[].concat(x.headers[k]||[]).join()||null},json:async()=>JSON.parse(s)}));});
  r.on("error",no);r.end(o.body);
});
const mocked=globalThis.fetch;
const call=async(path,cookie,body,method)=>{
  const r=await net(base+path,{method:method||(body===undefined?"GET":"POST"),headers:{"Content-Type":"application/json",cookie:cookie||""},body:body===undefined?undefined:JSON.stringify(body)});
  return {status:r.status,json:await r.json(),cookie:r.headers.get("set-cookie")?.split(";")[0]};
};
async function member(id){
  const u={id,password:"Scratch4914",nickname:id,email:id+"@example.test",terms:true,privacy:true};
  globalThis.fetch=net;
  const joined=await call("register","",await signupBody(base,u));
  globalThis.fetch=mocked;
  await call("verify",joined.cookie,verifyBody(joined.json,u.password));
  const r=await call("login","",{id,password:u.password});
  assert.equal(r.status,200);
  return {user:r.json,cookie:r.cookie};
}
const A=await member("scratcha"),B=await member("scratchb");
// 화면이 보내는 요청에 이 회원의 쿠키를 붙인다. broken이면 서버에 닿지 않는다.
const as=(who,state={})=>{
  globalThis.fetch=async(url,o={})=>{
    if(state.wait)await state.wait;
    if(state.broken)throw Error("offline");
    return net(new URL(url,base),{...o,headers:{...o.headers,cookie:who.cookie}});
  };
  return state;
};
test.after(()=>{globalThis.fetch=mocked;});

test("지역은 167개이고 이름, 그림, 위치가 모두 있다",()=>{
  assert.equal(AREAS.length,167);
  assert.equal(new Set(AREAS.map(a=>a.key)).size,167);
  for(const a of AREAS){
    assert.ok(ART[a.art],a.key);
    assert.ok(a.d.startsWith("M")||a.d.startsWith("m"),a.key);
    assert.ok(a.c.every(Number.isFinite)&&a.b.every(Number.isFinite),a.key);
    assert.ok(areaName(a)&&artName(a),a.key);
  }
});
test("계급은 10개, 단계는 28개이고 기준 수에서 한 칸씩 오른다",()=>{
  assert.equal(RANKS.length,10);
  assert.equal(STEPS.length,28);
  assert.equal(stepAt(0),-1);
  STEPS.forEach((s,i)=>{
    assert.equal(stepAt(s.need),i);
    assert.equal(stepAt(s.need-1),i-1);
    assert.ok(existsSync("apps/web/public"+badgeFile(s)),badgeFile(s));
  });
  assert.equal(STEPS.at(-1).need,AREAS.length);
  assert.equal(stepName(STEPS[0]),"나그네 3급");
  assert.equal(stepName(STEPS.at(-1)),"임금");
});
test("모든 조각은 도 하나에만 들고, 그 도를 다 모은 순간에만 칭호를 준다",async()=>{
  const {PROVINCES,finished}=await import("../apps/web/src/features/scratch/provinces.js");
  assert.deepEqual(PROVINCES.map(p=>p.keys.length),[35,18,28,37,47,2]);
  assert.deepEqual(PROVINCES.flatMap(p=>p.keys).sort(),AREAS.map(a=>a.key).sort());
  assert.ok(PROVINCES.every(p=>!finished(p,new Set())));
  as(A);const c=open(A.user);await c.reload();
  c.pick(area("제주시"));await c.gain();
  assert.equal(c.state.title,null);
  c.pick(area("서귀포시"));await c.gain();
  assert.equal(c.state.title,"감귤 마스터");
  assert.ok(c.words()[1].includes("감귤 마스터"));
  c.setState({keys:AREAS.map(a=>a.key).filter(k=>k!=="서울")});
  globalThis.fetch=async()=>({ok:true,status:200,headers:{get:()=>null},json:async()=>AREAS.map(a=>a.key)});
  c.pick(area("서울"));await c.gain();
  assert.equal(c.state.title,"팔도 유람");
  assert.equal(STEPS[c.state.rise].need,167);
  c.pick(area("서귀포시"));
  assert.equal(c.state.title,null);
  await call("areas",A.cookie,undefined,"DELETE");
});
test("비회원: 0조각에서 시작하고 조각을 누르면 로그인만 안내한다",async()=>{
  storage.set(OLD,JSON.stringify({examples:true,opened:["경주시"]}));
  const before=storage.get(OLD);let sent=0,went=0;
  globalThis.fetch=async()=>{sent++;throw Error("비회원 요청");};
  const c=open(null,[],()=>went++);
  c.canvas={getContext:()=>({})};c.componentDidMount();
  assert.deepEqual(c.state.keys,[]);
  const said=texts(c.render());
  assert.ok(said.includes("로그인하면 조각을 모을 수 있어요."));
  assert.ok(!said.includes("처음부터")&&!said.includes("미리보기"));
  let action="";
  ui.answer=(form,box)=>{action=form.children.at(-1).children[1].textContent;box.oncancel({preventDefault(){}});};
  await c.pick(area("경주시"));
  assert.equal(action,"로그인하기");
  assert.equal(went,0);
  ui.answer=true;await c.pick(area("서울"));
  assert.equal(went,1);
  assert.equal(ui.asked.length,2);
  assert.ok(ui.asked[0].includes("로그인하면 조각을 모을 수 있어요."));
  assert.equal(c.state.view,null);
  assert.deepEqual(c.state.keys,[]);
  assert.equal(sent,0);
  assert.equal(storage.size,1);assert.equal(storage.get(OLD),before);
});
test("비회원: 다 모은 모습에서는 조각을 돌려 보고 모으지는 않는다",async()=>{
  const c=open();
  c.setState({all:true});await c.pick(area("경주시"));
  assert.equal(c.state.view,"piece");
  assert.equal(ui.asked.length,0);
  c.setState({all:false});
  assert.equal(c.opened().size,0);
  assert.equal(storage.size,0);
});
test("로그인: 지도 조각은 합칠지 묻지 않고 찜, 취향, 숨긴 장소만 묻는다",async()=>{
  const {mergePrompt}=await import("../apps/web/src/app/memberPrompts.js");
  const said=texts(mergePrompt({state:{merge:{favs:["a"],prefs:{tags:["b"]},hidden:["c"]}}}));
  for(const name of ["찜","취향","숨긴 장소"])assert.ok(said.includes(name+" 1"),name);
  assert.ok(!said.includes("지도 조각"));
  for(const file of ["main.js","memberApp.js"])assert.ok(!/areas/i.test(readFileSync("apps/web/src/app/"+file,"utf8")),file);
});
test("처음부터는 묻고, 그만두거나 지우지 못하면 그대로 둔다",async()=>{
  const line=as(A),notices=[],c=open(A.user,notices);await c.reload();
  c.pick(area("경주시"));await c.gain();
  ui.answer=false;await c.restart();
  assert.deepEqual(c.state.keys,["경주시"]);
  ui.answer=true;line.broken=true;await c.restart();
  assert.deepEqual(c.state.keys,["경주시"]);
  assert.deepEqual(notices,[["조각을 지우지 못했어요.","warn"]]);
  line.broken=false;await c.restart();
  assert.deepEqual(c.state.keys,[]);
  assert.equal(ui.asked.length,3);
});
test("지도 조각은 SVG가 알아듣는 tabindex를 하나만 0으로 둬 Tab으로 들어가게 한다",async()=>{
  const {ReliefMap}=await import("../apps/web/src/features/scratch/board.js");
  const paths=nodes(new ReliefMap({open:new Set(),lang:"ko",pick(){}}).render()).filter(n=>n.props["data-area"]);
  assert.equal(paths.length,AREAS.length);
  assert.ok(paths.every(n=>!("tabIndex" in n.props)));
  assert.equal(paths.filter(n=>n.props.tabindex===0).length,1);
});
test("연 조각은 저마다 제 그림만 덧그려, 하나를 열 때 지도 전체를 다시 칠하지 않는다",async()=>{
  const {ReliefMap}=await import("../apps/web/src/features/scratch/board.js");
  const drawn=nodes(new ReliefMap({open:new Set(["서울","경주시"]),lang:"ko",pick(){}}).render());
  const clips=drawn.filter(n=>n.type==="clipPath"),tops=drawn.filter(n=>n.type==="image"&&n.props.clipPath);
  assert.equal(clips.length,2);
  assert.deepEqual(tops.map(n=>n.props.clipPath).sort(),clips.map(n=>`url(#${n.props.id})`).sort());
});
test("조각을 열거나 다 모은 모습으로 바꿔도 지도의 누르는 자리와 경계선을 새로 만들지 않아 초점이 남는다",async()=>{
  const {ReliefMap}=await import("../apps/web/src/features/scratch/board.js");
  // React는 key가 있으면 key로, 없으면 형제 사이의 순서로 같은 요소인지 정한다.
  const same=open=>{
    const kids=new ReliefMap({open:new Set(open),lang:"ko",pick(){}}).render().props.children;
    const place=has=>{const i=kids.findIndex(has);assert.ok(i>=0);return kids[i].key??i;};
    return [place(k=>k.props.className==="scratch-lines"),place(k=>nodes(k).some(n=>n.props["data-area"]))];
  };
  const before=same([]);
  for(const open of [["서울"],["서울","경주시"],AREAS.map(a=>a.key)])assert.deepEqual(same(open),before);
});
test("카드는 장면 시각이 거꾸로 와도 한 번에 튀지 않는다",async()=>{
  const {spin}=await import("../apps/web/src/features/scratch/spin.js");let next;
  const keep=["matchMedia","requestAnimationFrame","cancelAnimationFrame","addEventListener","removeEventListener"].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]);
  Object.assign(globalThis,{matchMedia:()=>({matches:false}),requestAnimationFrame:f=>{next=f;return 1;},cancelAnimationFrame(){},addEventListener(){},removeEventListener(){}});
  const card={style:{setProperty(){}}},box={setAttribute(){},firstChild:{style:{},firstChild:card}};
  const turn=()=>Number(/rotateY\((-?[\d.]+)/.exec(card.style.transform)[1]);
  try{
    const piece=spin({clientWidth:360,firstChild:box,replaceChildren(){}},"","경주시",true),from=performance.now();
    assert.equal(turn(),-360);
    next(from-140);
    assert.equal(turn(),-360);
    for(let i=1,was=turn();i<200;i++){next(from-140+i*17);assert.ok(Math.abs(turn()-was)<60);was=turn();}
    assert.ok(Math.abs(turn())<20);
    piece.stop();
  }finally{for(const [k,d] of keep)d?Object.defineProperty(globalThis,k,d):delete globalThis[k];}
});
test("빛 효과는 장면 시각이 거꾸로 와도 멈추지 않고, 화면 전체를 하얗게 칠하지 않는다",async()=>{
  const {Effects}=await import("../apps/web/src/features/scratch/effects.js"),wide=[];let next;
  const keep=["innerWidth","innerHeight","matchMedia","requestAnimationFrame","cancelAnimationFrame"].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]);
  Object.assign(globalThis,{innerWidth:1000,innerHeight:800,matchMedia:()=>({matches:false}),requestAnimationFrame:f=>{next=f;return 1;},cancelAnimationFrame(){}});
  const c=new Proxy({canvas:{},createLinearGradient:()=>({addColorStop(){}}),
    arc(x,y,r){if(r<0)throw new RangeError("negative radius");},fillRect(x,y,w){if(w>=1000)wide.push(w);}},{get:(o,k)=>k in o?o[k]:()=>{},set:(o,k,v)=>{o[k]=v;return true;}});
  try{
    const e=new Effects({getContext:()=>c});
    e.burst(500,400);
    const from=performance.now();
    next(from-300);next(from-200);
    for(let i=0;i<30;i++)next(from+i*17);
    assert.ok(e.beam>0&&e.beam<1);
    for(let i=30;i<400;i++)next(from+i*17);
    assert.equal(e.frame,0);
    assert.deepEqual(wide,[]);
  }finally{for(const [k,d] of keep)d?Object.defineProperty(globalThis,k,d):delete globalThis[k];}
});
test("다 모은 모습은 저장하지 않는다",()=>{
  const c=open();
  c.setState({all:true});
  assert.equal(c.opened().size,AREAS.length);
  assert.ok(nodes(c.render()).length);
  assert.equal(storage.size,0);
});
test("서버: 로그인한 회원만 자기 조각을 읽고 바꾼다",async()=>{
  assert.equal((await call("areas")).status,401);
  assert.equal((await call("areas","",{key:"서울"})).status,401);
  assert.equal((await call("areas","",undefined,"DELETE")).status,401);
  assert.deepEqual((await call("areas",A.cookie)).json,[]);
  assert.deepEqual((await call("areas",A.cookie,{key:"경주시"})).json,["경주시"]);
  assert.deepEqual((await call("areas",A.cookie,{key:"서울"})).json,["경주시","서울"]);
  assert.deepEqual((await call("areas",B.cookie)).json,[]);
  await call("areas",B.cookie,{key:"부산"});
  assert.deepEqual((await call("areas",A.cookie,undefined,"DELETE")).json,[]);
  assert.deepEqual((await call("areas",B.cookie)).json,["부산"]);
  await call("areas",B.cookie,undefined,"DELETE");
});
test("서버: 한 번에 하나만 받고, 목록에 없는 지역과 잘못된 형식은 저장하지 않는다",async()=>{
  for(const body of [{},{key:""},{key:"없는곳"},{key:1},{key:null},{key:["서울"]},{keys:["서울"]},{keys:["서울","부산"]}])
    assert.equal((await call("areas",A.cookie,body)).status,400,JSON.stringify(body));
  assert.deepEqual((await call("areas",A.cookie)).json,[]);
  // 다른 값이 함께 와도 key 하나만 저장한다.
  assert.deepEqual((await call("areas",A.cookie,{key:"서울",keys:["서울","부산"]})).json,["서울"]);
  await call("areas",A.cookie,undefined,"DELETE");
});
test("회원: 서버 조각을 읽고 담으며 이 브라우저에 남은 옛 기록은 섞지 않는다",async()=>{
  as(A);storage.set(OLD,JSON.stringify({examples:false,opened:["목포시"]}));
  const c=open(A.user);
  assert.equal(c.state.keys,null);
  assert.ok(texts(c.render()).includes("조각을 불러오는 중…"));
  c.pick(area("경주시"));
  assert.equal(c.state.area,null);
  await c.reload();
  assert.deepEqual(c.state.keys,[]);
  c.pick(area("경주시"));await c.gain();
  assert.deepEqual(c.state.keys,["경주시"]);
  assert.equal(STEPS[c.state.rise].need,1);
  assert.deepEqual((await call("areas",A.cookie)).json,["경주시"]);
  await c.restart();
  assert.deepEqual((await call("areas",A.cookie)).json,[]);
});
test("회원: 서버에 닿지 못하면 0조각으로 보이지 않고, 담았다고 하지도 않는다",async()=>{
  const line=as(A,{broken:true}),notices=[],c=open(A.user,notices);
  await c.reload();
  assert.equal(c.state.keys,null);
  assert.ok(texts(c.render()).includes("조각을 불러오지 못했어요."));
  line.broken=false;await c.reload();
  c.pick(area("경주시"));line.broken=true;await c.gain();
  assert.equal(c.state.view,"cover");
  assert.deepEqual(c.state.keys,[]);
  assert.deepEqual(notices,[["조각을 저장하지 못했어요.","warn"]]);
});
test("회원: 거듭 눌러도 한 번만 보내고, 저장 중에 닫으면 창을 다시 열지 않는다",async()=>{
  let go,sent=0;const line=as(A),c=open(A.user);await c.reload();
  line.wait=new Promise(ok=>{go=ok;});
  const real=globalThis.fetch;globalThis.fetch=(...x)=>{sent++;return real(...x);};
  c.pick(area("경주시"));const first=c.gain();await c.gain();
  assert.equal(sent,1);
  c.stage.replaceChildren=()=>{};c.clean=()=>{};c.closed();
  go();await first;
  assert.equal(c.state.view,null);
  assert.deepEqual(c.state.keys,["경주시"]);
  await c.restart();
});
test("회원: 화면을 떠난 뒤에 온 답은 쓰지 않는다",async()=>{
  let go;const notices=[],state=as(A),c=open(A.user,notices);
  state.wait=new Promise(ok=>{go=ok;});
  const reading=c.reload();c.gone=true;go();await reading;
  assert.equal(c.state.keys,null);
});
test("기록: 담고 지운 시각과 방법이 남고, 비워도 지워지지 않으며 관리자만 본다",async()=>{
  const C=await member("scratchc"),admin=(await call("login","",account)).cookie,path="admin/areas?member="+encodeURIComponent(C.user.id);
  const from=Date.now();
  await call("areas",C.cookie,{key:"경주시"});await call("areas",C.cookie,{key:"경주시"});
  await call("areas",C.cookie,{key:"없는곳"});
  await call("areas",C.cookie,{key:"서울"});await call("areas",C.cookie,undefined,"DELETE");await call("areas",C.cookie,undefined,"DELETE");
  for(const who of ["",C.cookie])assert.equal((await call(path,who)).status,403);
  const {status,json}=await call(path,admin);
  assert.equal(status,200);assert.equal(json.more,false);
  assert.deepEqual(json.rows.map(r=>r.action+" "+r.area),["clear 서울","clear 경주시","open 서울","open 경주시"]);
  for(const r of json.rows){
    assert.deepEqual(Object.keys(r).sort(),["action","area","at","method"]);
    assert.equal(r.method,"preview");
    assert.ok(Date.parse(r.at)>=from&&Date.parse(r.at)<=Date.now());
  }
  assert.equal((await call("admin/areas?member=none",admin)).status,404);
  const {audit}=(await call("admin/overview",admin)).json;
  assert.ok(audit.some(x=>x.action==="지도 조각 기록 조회"&&x.target==="scratchc"));
  for(const method of ["POST","DELETE"])assert.ok((await call(path,admin,method==="POST"?{}:undefined,method)).status>=400);
  assert.equal((await call(path,admin)).json.rows.length,4);
  await call("me",C.cookie,undefined,"DELETE");
  const {areaLog}=await import("../apps/api/src/modules/activity/areas.js");
  assert.deepEqual((await areaLog(C.user.id)).rows,[]);
});
test("탈퇴하면 서버의 조각을 지운다",async()=>{
  await call("areas",B.cookie,{key:"부산"});
  assert.equal((await call("me",B.cookie,undefined,"DELETE")).status,200);
  assert.equal((await call("areas",B.cookie)).status,401);
  const {openedAreas}=await import("../apps/api/src/modules/activity/areas.js");
  assert.deepEqual(await openedAreas(B.user.id),[]);
  // MySQL에서도 탈퇴와 같은 저장에서 두 표를 지운다.
  const {members}=await import("../apps/api/src/infrastructure/tables/members.js"),ran=[];
  await members.remove({execute:async sql=>{ran.push(sql);return [[{id:1}]];}},"left",{status:"active"});
  for(const table of ["member_area","member_area_log","favorite"])assert.ok(ran.includes(`DELETE FROM ${table} WHERE member_id=?`),table);
});
test("DB: 이전 SQL은 빈 표 두 개만 더하고 기존 표를 건드리지 않는다",()=>{
  const move=readFileSync("database/history/migrations/migrate_v4.9.6_to_v4.9.14.sql","utf8").replace(/^--.*$/gm,"");
  assert.equal(move.match(/;/g).length,2);
  assert.ok(!/ALTER|DROP|DELETE|UPDATE|INSERT/.test(move));
  const longest=Math.max(...AREAS.map(a=>a.key.length));
  assert.ok(longest<=Number(move.match(/`area_key` VARCHAR\((\d+)\)/)[1]));
});
test("긁기와 돌리기는 중간에 끊겨도 다음 움직임에서 이어진다",async()=>{
  const {drag}=await import("../apps/web/src/features/scratch/drag.js"),log=[];
  const el={setPointerCapture(){}};
  drag(el,{start:()=>log.push("start"),move:()=>log.push("move"),end:()=>log.push("end")});
  const on=(name,e={})=>el["on"+name]({pointerId:1,button:0,buttons:1,...e});
  const said=()=>log.splice(0).join(" ");
  on("pointerdown");on("pointermove");on("pointerup",{buttons:0});on("lostpointercapture",{buttons:0});
  assert.equal(said(),"start move end");
  on("pointermove",{buttons:0});assert.equal(said(),"");
  on("pointerdown");on("pointercancel");on("pointermove");on("pointermove");on("pointerup",{buttons:0});
  assert.equal(said(),"start end start move end");
  on("pointermove");on("pointermove");on("pointermove",{buttons:0});
  assert.equal(said(),"start move end");
  on("pointerdown");on("pointerdown",{pointerId:2});on("pointermove",{pointerId:2});on("pointerup",{pointerId:2});on("pointermove");on("pointerup");
  assert.equal(said(),"start move end");
  on("pointerdown",{button:2,buttons:2});on("pointermove",{buttons:2});assert.equal(said(),"");
  let stopped=0;el.ondragstart({preventDefault(){stopped++;}});assert.equal(stopped,1);
  assert.match(readFileSync("apps/web/src/shared/scratch.css","utf8"),/\.scratch-dialog \{[^}]*;user-select:none/);
});
test("화면 문구는 세 언어에 모두 있다",async()=>{
  const files=["scratchMap.js","scratch/board.js","scratch/ranks.js","scratch/provinces.js"].map(f=>readFileSync("apps/web/src/features/"+f,"utf8")).join("\n")+readFileSync("apps/admin/arealog.js","utf8");
  const words=new Set([...files.replace(/\/\/.*$/gm,"").replace(/keys:"[^"]*"/g,"").matchAll(/"([^"\n]*[가-힣][^"\n]*)"/g)].map(m=>m[1]));
  assert.ok(words.size>50);
  for(const lang of ["ko","en","ja"]){
    const json=JSON.parse(readFileSync(`apps/web/src/locales/${lang}.json`,"utf8")),js=(await import(`../apps/web/src/locales/${lang}.js`)).default;
    for(const w of words){
      assert.ok(json[w],lang+" "+w);
      assert.equal(js[w],json[w]);
      assert.deepEqual((json[w].match(/\{\w+\}/g)||[]).sort(),(w.match(/\{\w+\}/g)||[]).sort(),lang+" "+w);
    }
  }
});
test("도 바깥선은 그 도의 조각을 빠짐없이 담고 다른 도의 조각은 담지 않는다",async()=>{
  const {PROVINCES,NATION}=await import("../apps/web/src/features/scratch/provinces.js"),{LINES}=await import("../apps/web/src/features/scratch/provinceLines.js");
  const all=[...PROVINCES,NATION];
  assert.equal(LINES.length,all.length);
  const rings=LINES.map(l=>l.d.slice(1,-1).split("ZM").map(r=>r.split("L").map(p=>p.split(" ").map(Number))));
  const within=([x,y],ring)=>ring.reduce((on,[ax,ay],i)=>{const [bx,by]=ring.at(i-1);return (ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax?!on:on;},false);
  all.forEach((p,i)=>{for(const a of AREAS)assert.equal(rings[i].some(r=>within(a.c,r)),p.keys.includes(a.key),p.title+" "+a.key);});
});
test("움직임 줄이기에서는 바다와 금빛이 멈추고 겹친 빛은 누르기를 막지 않는다",()=>{
  const css=readFileSync("apps/web/src/shared/scratch.css","utf8"),calm=css.slice(css.indexOf("prefers-reduced-motion"));
  for(const name of [":has(.scratch)::before",".scratch-halo",".scratch-sky"])assert.ok(calm.includes(name),name);
  assert.match(css,/\.scratch-layer \{[^}]*pointer-events:none/);
  assert.match(css,/\.scratch-lines \{[^}]*pointer-events:none/);
});
test("서버는 소문자로 된 콘솔 파일만 내보내므로 이름이 그 형식을 지킨다",()=>{
  for(const area of ["admin","partner"])for(const file of readdirSync("apps/"+area))assert.match(file,/^[a-z]+\.js$/);
});
test("화면에 쓰는 그림이 있고 새 CSS는 규칙을 지킨다",()=>{
  const css=readFileSync("apps/web/src/shared/scratch.css","utf8"),code=css+readFileSync("apps/web/src/features/scratch/board.js","utf8");
  assert.ok(!css.includes("!important"));
  for(const [file] of code.matchAll(/\/assets\/scratch\/[\w-]+\.webp/g))assert.ok(existsSync("apps/web/public"+file),file);
  for(const name of ["map0","map1","sea","cloud","boat"])assert.ok(existsSync(`apps/web/public/assets/scratch/${name}.webp`));
  assert.ok(readFileSync("apps/web/index.html","utf8").includes("/src/shared/scratch.css"));
});

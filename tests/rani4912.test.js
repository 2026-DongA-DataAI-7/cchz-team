// v4.9.12 여행 도우미 라니: 대화 상태에 맞는 동작, 10초마다 귀 쫑긋, 누르면 반응, 동작 줄이기, 휴대폰 버튼.
import {live,nodes,words} from "./planner-env.js";
import test,{mock} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
const {Rani,raniMood,restMotions,tapMotions,keyframes,REST_MS}=await import("../apps/web/src/features/rani.js");
const {raniFrames}=await import("../apps/web/src/features/raniFrames.js");
const {Assistant}=await import("../apps/web/src/features/assistant.js");
const tick=()=>new Promise(ok=>setImmediate(ok));
const settle=async()=>{for(let i=0;i<5;i++)await tick();};

let reduced=false,broken=false,played=[];
const watching=new Set();
globalThis.matchMedia=()=>({get matches(){return reduced;},addEventListener:(_,f)=>watching.add(f),removeEventListener:(_,f)=>watching.delete(f)});
const setReduced=on=>{reduced=on;for(const f of watching)f();};
globalThis.Image=class{async decode(){if(broken)throw Error("no image");}};
const start=(props)=>{
  played=[];
  const c=live(new Rani(props));
  c.setNode({style:{},animate(){
    const m={};m.finished=new Promise((ok,no)=>{m.end=ok;m.cancel=()=>{m.cancelled=true;no(Error("cancelled"));};});
    m.name=this.style.backgroundImage.match(/rani\/(\w+)/)[1];played.push(m);return m;
  }});
  c.componentDidMount();return c;
};
const change=(c,props)=>{const old=c.props;c.props={...old,...props};c.componentDidUpdate(old);};
const seen=()=>played.map(m=>m.name);

test("라니: 대화 상태에 맞는 동작을 고른다",()=>{
  const me={role:"user",text:"질문"},bot=x=>[me,{role:"bot",text:"답",items:[],...x}];
  assert.equal(raniMood([],false),"hello");
  assert.equal(raniMood(bot({}),true),"look");
  assert.equal(raniMood(bot({items:[{id:"a"}]}),false),"found");
  assert.equal(raniMood(bot({confirmation:{id:"a"}}),false),"found");
  assert.equal(raniMood(bot({}),false),"sorry");
  assert.equal(raniMood(bot({failed:true,items:[{id:"a"}]}),false),"sorry");
  assert.equal(raniMood(bot({stopped:true}),false),"ear");
});
test("라니: 가만히 있으면 10초마다 움직이고, 대부분 귀를 쫑긋한다",async t=>{
  mock.timers.enable({apis:["setTimeout"]});t.after(()=>mock.timers.reset());
  const c=start({mood:"hello"});await settle();
  for(const name of restMotions){
    played.at(-1).end();await settle();
    const before=played.length;
    mock.timers.tick(REST_MS-1);await settle();assert.equal(played.length,before);
    mock.timers.tick(1);await settle();assert.equal(seen().at(-1),name);
  }
  assert.equal(REST_MS,10000);
  assert.ok(restMotions.filter(x=>x==="ear").length>restMotions.length/2&&restMotions.includes("spin"));
  c.componentWillUnmount();const count=played.length;mock.timers.tick(60000);await settle();
  assert.equal(played.length,count,"창을 닫은 뒤에도 움직였다");
});
test("라니: 누르면 차례로 반응하고, 답을 찾는 동안에는 두리번거리기를 끊지 않는다",async()=>{
  const c=start({mood:"found"});await settle();
  for(const name of tapMotions){c.tap();await settle();assert.equal(seen().at(-1),name);}
  change(c,{mood:"look"});await settle();const count=played.length;
  c.tap();await settle();assert.equal(played.length,count);
  change(c,{mood:"sorry"});await settle();assert.equal(seen().at(-1),"sorry");
  c.componentWillUnmount();
});
test("라니: 늦게 받은 그림은 바뀐 동작을 덮지 않는다",async()=>{
  const real=globalThis.Image,wait=[];
  globalThis.Image=class{decode(){return new Promise(ok=>wait.push(ok));}};
  const c=start({mood:"look"});change(c,{mood:"sorry"});
  wait[1]();await settle();wait[0]();await settle();
  globalThis.Image=real;assert.deepEqual(seen(),["sorry"]);c.componentWillUnmount();
});
test("라니: 동작 줄이기를 켰거나 그림을 못 받으면 멈춘 그림으로 남는다",async t=>{
  t.after(()=>{reduced=broken=false;});
  reduced=true;const a=start({mood:"hello"});a.tap();await settle();assert.deepEqual(seen(),[]);a.componentWillUnmount();
  reduced=false;broken=true;const b=start({mood:"hello"});await settle();assert.deepEqual(seen(),[]);b.componentWillUnmount();
});
test("라니: 움직이는 중에 동작 줄이기를 켜면 바로 멈추고, 끄면 다시 움직인다",async t=>{
  mock.timers.enable({apis:["setTimeout"]});t.after(()=>{mock.timers.reset();reduced=false;});
  const c=start({mood:"look"});await settle();
  setReduced(true);await settle();
  assert.ok(played[0].cancelled);assert.match(c.node.style.backgroundImage,/ear/);
  mock.timers.tick(60000);await settle();assert.equal(played.length,1);
  setReduced(false);mock.timers.tick(300);await settle();assert.deepEqual(seen(),["look","look"]);
  c.componentWillUnmount();assert.equal(watching.size,0);
});
test("라니: 그림을 받는 동안 동작 줄이기를 켜면 움직이지 않는다",async t=>{
  const real=globalThis.Image;t.after(()=>{globalThis.Image=real;reduced=false;});
  for(const announce of [true,false]){
    let ready;globalThis.Image=class{decode(){return new Promise(ok=>{ready=ok;});}};
    reduced=false;const c=start({mood:"hello"});
    if(announce)setReduced(true);else reduced=true;
    ready();await settle();assert.deepEqual(seen(),[]);c.componentWillUnmount();
  }
});
test("라니: 동작마다 그림이 있고 칸이 그림 안에 있다",()=>{
  for(const name of new Set(["hello","look","found","sorry",...restMotions,...tapMotions])){
    assert.ok(existsSync(`apps/web/public/assets/rani/${name}.webp`),name);
    const k=keyframes(name);
    assert.equal(k.length,raniFrames[name]+1);assert.equal(k[0].backgroundPosition,"0% 0%");assert.equal(k.at(-1).offset,1);
    assert.ok(k.every(x=>x.backgroundPosition.split(" ").every(v=>parseFloat(v)>=0&&parseFloat(v)<=100)));
  }
});
test("여행 도우미: 첫 화면에서 라니가 인사하고, 실패와 중지를 구분한다",async t=>{
  const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;});
  const c=live(new Assistant({visible:true,items:[],lang:"ko"}));c.componentDidUpdate=undefined;
  const mood=()=>nodes(c.render()).find(n=>n.type===Rani)?.props.mood;
  assert.match(words(c.render()),/안녕하세요, 나들이 길잡이 라니예요\.어디로 떠나 볼까요\?/);
  assert.equal(mood(),"hello");
  globalThis.fetch=async()=>{throw Error("offline");};
  const failing=c.send(null,"질문");assert.equal(mood(),"look");await failing;assert.equal(mood(),"sorry");
  globalThis.fetch=(_,o)=>new Promise((_,no)=>o.signal.addEventListener("abort",()=>no(Object.assign(Error("stop"),{name:"AbortError"}))));
  const stopping=c.send(null,"질문");c.controller.abort();await stopping;
  assert.equal(mood(),"ear");assert.equal(c.state.messages.at(-1).text,"답변을 멈췄어요.");
});
test("Esc: 한 번에 창 하나만 닫고, 한글 조합 중에는 닫지 않는다",async t=>{
  const {escapeTarget}=await import("../apps/web/src/app/escapeKey.js");
  const old=[document.querySelector,document.activeElement];t.after(()=>{[document.querySelector,document.activeElement]=old;});
  let top=null,inChat=false;
  document.querySelector=()=>top;document.activeElement={closest:()=>inChat?{}:null};
  const esc={key:"Escape"},detail={id:"a"};
  assert.equal(escapeTarget(esc,{chat:true}),"chat");
  assert.equal(escapeTarget(esc,{chat:true,detail}),"detail");
  assert.equal(escapeTarget(esc,{chat:false,detail}),"detail");
  assert.equal(escapeTarget(esc,{chat:false}),null);
  inChat=true;
  assert.equal(escapeTarget(esc,{chat:true,detail}),"chat");
  assert.equal(escapeTarget({...esc,isComposing:true},{chat:true}),null);
  assert.equal(escapeTarget({...esc,keyCode:229},{chat:true}),null);
  assert.equal(escapeTarget({key:"Enter"},{chat:true}),null);
  top={};assert.equal(escapeTarget(esc,{chat:true,detail}),null);
});
test("Esc: 상세 창을 둔 채 키보드로 도우미를 열고 바로 누르면 도우미부터 닫는다",async t=>{
  const {escapeTarget}=await import("../apps/web/src/app/escapeKey.js");
  const old=[document.querySelector,document.activeElement];t.after(()=>{[document.querySelector,document.activeElement]=old;});
  document.querySelector=()=>null;document.activeElement={closest:()=>null}; // 초점은 여는 버튼에 있다.
  const detail={id:"a"},c=live(new Assistant({visible:false,detail,items:[]}));
  const box={closest:s=>s===".ai-window"?box:null,focus(){document.activeElement=box;}};
  c.setWindowRef(box);
  c.props={...c.props,visible:true};c.componentDidUpdate({...c.props,visible:false},c.state);
  assert.equal(escapeTarget({key:"Escape"},{chat:true,detail}),"chat");
  // 열려 있는 동안 다시 그려도 초점을 빼앗지 않는다.
  document.activeElement={closest:()=>null};c.componentDidUpdate(c.props,c.state);
  assert.equal(escapeTarget({key:"Escape"},{chat:true,detail}),"detail");
});
test("휴대폰: 상세 창이 닫혀 있으면 여행 도우미 버튼을 숨기지 않는다",()=>{
  const css=readFileSync("apps/web/src/shared/v46.css","utf8");
  const rule=css.match(/body:has\(([^)]*)\) \.assistant-button\{visibility:hidden\}/)[1].split(",");
  assert.ok(rule.includes(".drawer.on")&&!rule.includes(".drawer"));
});
test("도우미 창: 옮긴 자리는 창을 줄였다 키워도 돌아오고, 좁은 화면에서는 정해진 자리에 뜬다",()=>{
  const had=[globalThis.window.innerWidth,globalThis.window.innerHeight],c=new Assistant({visible:true});
  c.windowRef={current:{getBoundingClientRect:()=>({width:560,height:700})}};
  const at=(w,h)=>{Object.assign(globalThis.window,{innerWidth:w,innerHeight:h});return c.place();};
  try{
    assert.deepEqual(at(1900,950),{},"옮기지 않았으면 CSS 자리다");
    c.state.pos={x:1001,y:122};
    const first=at(1900,950);assert.equal(first.left,1001);assert.equal(first.top,122);
    assert.equal(at(900,950).left,900-560-8,"화면 안으로 맞춘다");
    assert.deepEqual(at(390,700),{});
    assert.deepEqual(at(1900,950),first);
  }finally{[globalThis.window.innerWidth,globalThis.window.innerHeight]=had;}
});

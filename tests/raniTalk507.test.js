// v5.0.7 라니의 말풍선: 답에 맞는 말과, 누르면 실제로 결과가 나오는 이어 찾기 버튼.
import {live,nodes,words} from "./planner-env.js";
import test,{after} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {raniTalk,splitRegion,ANY}=await import("../apps/web/src/features/raniTalk.js");
const {Follow,STEP_MS,revealTime}=await import("../apps/web/src/features/reveal.js");
const {Assistant}=await import("../apps/web/src/features/assistant.js");
globalThis.document.documentElement={};
const {setLocale}=await import("../apps/web/src/shared/locale.js");
after(()=>setLocale("ko"));
const place=(id,region,group,category=group,more={})=>({id,name:id,region,regionKeys:[region,region+"시"],group,category,active:true,tags:[],...more});
const items=[
  place("물레","경주","액티비티","공방"),place("자개","서울","액티비티","공방"),
  place("한옥","경주","숙소"),place("밥상","경주","음식"),place("쉼터","전주","숙소",undefined,{operation:"휴업"}),
];
const by=id=>items.find(p=>p.id===id);
const talk=(text,bot,more={})=>raniTalk([{role:"user",text,...more.user},{role:"bot",text:"답",items:[],...bot}],false,{items,hidden:more.hidden});
const labels=x=>x.actions.map(a=>a.label);

test("찾는 중에는 말만 하고, 멈춤과 실패에는 같은 질문을 다시 묻는다",()=>{
  assert.deepEqual(raniTalk([{role:"user",text:"공방"}],true,{items}),{say:"어울리는 곳을 찾고 있어요.",actions:[]});
  const opts={region:"경주",category:"숙소"};
  for(const [bot,label] of [[{stopped:true},"다시 찾기"],[{failed:true},"다시 시도"]]){
    const x=talk("경주 숙소 보기",bot,{user:{ask:"경주 숙소 추천해 줘",opts}});
    assert.deepEqual(x.actions,[{label,shown:"경주 숙소 보기",ask:"경주 숙소 추천해 줘",opts}]);
  }
});
test("찾았을 때: 지역을 말했으면 다른 지역과 그 지역의 숙소, 음식으로 잇는다",()=>{
  const x=talk("경주 공방 추천",{items:[by("물레")]});
  assert.deepEqual(labels(x),["다른 지역 공방 보기","경주 숙소 보기","경주 음식 보기"]);
  // 질문 문장을 고쳐 보내지 않는다. 찾은 곳의 분류를 다른 지역에서 찾는다.
  assert.deepEqual([x.actions[0].ask,x.actions[0].opts],["공방 추천해 줘 경주 제외",{category:"공방"}]);
  assert.deepEqual(x.actions[1].opts,{region:"경주",category:"숙소"});
  assert.deepEqual(labels(talk("경주 공방 추천",{items:[by("물레")]},{hidden:["한옥","자개"]})),["경주 음식 보기"]);
  // 분류가 섞였으면 분류 없이 찾는다.
  const mixed=talk("경주 추천해 줘",{items:[by("물레"),by("한옥"),by("밥상")]}).actions[0];
  assert.deepEqual([mixed.label,mixed.ask,mixed.opts],["다른 지역에서 찾기","추천해 줘 경주 제외",{}]);
  // 다른 지역에 같은 분류가 없으면 만들지 않는다.
  assert.deepEqual(labels(talk("경주 음식",{items:[by("밥상")]})),["경주 숙소 보기"]);
});
test("찾았을 때: 여러 지역이 섞이면 나온 지역으로 좁힌다",()=>{
  const x=talk("공방 추천",{items:[by("물레"),by("자개")]});
  assert.equal(x.say,"지역을 고르면 더 좁혀 드려요.");
  assert.deepEqual(x.actions.map(a=>[a.label,a.ask,a.opts.region]),[["경주에서 찾기","공방 추천","경주"],["서울에서 찾기","공방 추천","서울"]]);
  // 일반 추천은 문장이 그대로여야 서버가 알아본다. 추천받기의 조건도 지킨다.
  const any=talk("추천받기",{items:[by("물레"),by("자개")]},{user:{ask:ANY,opts:{category:"공방",tags:[]}}});
  assert.deepEqual(any.actions.map(a=>[a.ask,a.opts]),[[ANY,{category:"공방",tags:[],region:"경주"}],[ANY,{category:"공방",tags:[],region:"서울"}]]);
});
test("서버가 지역으로 읽지 않은 질문, 장소 이름, 내 주변에는 다른 지역 버튼을 만들지 않는다",()=>{
  // 질문에 제주가 있어도 결과가 제주가 아니면 서버는 지역으로 읽지 않은 것이다.
  assert.ok(!labels(talk("제주 공방",{items:[by("물레")]})).some(l=>/다른 지역/.test(l)));
  assert.deepEqual(labels(talk("제주 공방",{items:[by("물레"),by("자개")]})),["경주에서 찾기","서울에서 찾기"]);
  for(const [q,bot] of [["공방 추천해 줘 경주 제외",{items:[by("자개")]}],["경주 물레에 대해 알려줘.",{items:[by("물레")]}],["내 주변 경주 공방",{items:[{...by("물레"),distanceMeters:10}]}]])
    assert.ok(!labels(talk(q,bot)).some(l=>/에서 찾기|다른 지역/.test(l)),q);
});
test("못 찾았을 때: 말한 지역만 빼고, 지역이 없으면 추천 장소를 보여 준다",()=>{
  const x=talk("제주도 도자기 공방 찾아줘",{});
  assert.deepEqual(x.actions,[{label:"지역 빼고 다시 찾기",ask:"도자기 공방 찾아줘",opts:{region:undefined}}]);
  assert.equal(talk("제주 추천해 줘",{}).actions[0].ask,ANY);
  assert.deepEqual(labels(talk("우주선",{})),["추천 장소 보기"]);
  assert.deepEqual(talk(ANY,{}).actions,[]);
  assert.deepEqual(raniTalk([{role:"user",text:"우주선"},{role:"bot",items:[]}],false,{items:[]}).actions,[]);
});
test("지역 이름은 낱말일 때만 빼고, 영어와 일본어 질문에서도 읽는다",()=>{
  assert.deepEqual(splitRegion("전주여행 숙소",items),{regions:["전주"],rest:"숙소"});
  assert.deepEqual(splitRegion("서울대입구 공방",items),{regions:[],rest:"서울대입구 공방"});
  setLocale("en");
  assert.deepEqual(splitRegion("Find a pottery workshop in Gyeongju.",items),{regions:["경주"],rest:"Find a pottery workshop."});
  setLocale("ja");
  assert.deepEqual(splitRegion("慶州で陶芸体験を探して。",items),{regions:["경주"],rest:"陶芸体験を探して。"});
  setLocale("ko");
});
test("도우미: 버튼을 누르면 화면에는 버튼 말을, 서버에는 조건을 담은 질문을 보낸다",async t=>{
  const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;});
  const c=live(new Assistant({visible:true,items,lang:"ko"}));c.componentDidUpdate=undefined;
  const sent=[];
  globalThis.fetch=async(_,o)=>{const b=JSON.parse(o.body);sent.push(b);
    const found=b.category==="숙소"?[by("한옥")]:[by("물레")];
    return new Response([{type:"resources",items:found,booking:{}},{type:"fallback",text:"찾았어요"}].map(x=>JSON.stringify(x)).join("\n"));};
  const button=label=>nodes(c.render()).find(n=>n.type==="button"&&words(n)===label);
  const first=c.send(null,"경주 공방 추천");
  assert.match(words(c.render()),/어울리는 곳을 찾고 있어요\./);assert.doesNotMatch(words(c.render()),/답변 준비 중/);
  await first;c.settle();
  button("경주 숙소 보기").props.onClick();await new Promise(r=>setTimeout(r,20));
  assert.deepEqual([sent[1].q,sent[1].region,sent[1].category],["경주 숙소 추천해 줘","경주","숙소"]);
  assert.equal(c.state.messages.at(-2).text,"경주 숙소 보기");
  assert.equal(c.state.messages.at(-1).items[0].id,"한옥");c.settle();
  assert.ok(!button("경주 숙소 보기"));
});
test("도우미: 위치가 없으면 위치 설정을 열어 준다",async t=>{
  const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;});
  const c=live(new Assistant({visible:true,items,lang:"ko"}));c.componentDidUpdate=undefined;
  globalThis.fetch=async()=>new Response(JSON.stringify({type:"resources",items:[],booking:{}}));
  await c.send(null,"내 주변 공방");
  let focused=false;const box={open:false,scrollIntoView(){},querySelector:()=>({focus(){focused=true;}})};
  c.bodyRef.current={querySelector:()=>box};
  nodes(c.render()).find(n=>n.type==="button"&&words(n)==="위치 정하기").props.onClick();
  assert.ok(box.open&&focused);
});
const answering=async(t,{found=[by("물레"),by("자개")],props={}}={})=>{
  const old=globalThis.fetch,media=globalThis.matchMedia;
  t.after(()=>{globalThis.fetch=old;globalThis.matchMedia=media;});
  globalThis.matchMedia=q=>({matches:/reduced-motion/.test(q)&&!!props.calm});
  globalThis.fetch=async()=>new Response(JSON.stringify({type:"resources",items:found,booking:{}}));
  const c=live(new Assistant({visible:true,items,lang:"ko",...props}));
  await c.send(null,"공방 추천");return c;
};
const drops=c=>nodes(c.render()).filter(n=>/^ai-drop/.test(n.props?.className||""));
const falling=c=>drops(c).filter(n=>/ drop$/.test(n.props.className)).length;
test("결과: 카드를 차례로 보여 주고, 다 나온 뒤에 라니가 버튼을 낸다",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const c=await answering(t);
  assert.deepEqual(drops(c).map(n=>n.props.style.animationDelay),["0ms",STEP_MS+"ms"]);
  assert.match(words(c.render()),/어울리는 곳을 찾고 있어요/);assert.doesNotMatch(words(c.render()),/경주에서 찾기/);
  t.mock.timers.tick(revealTime(2));
  assert.equal(falling(c),0);assert.equal(drops(c).length,2);assert.match(words(c.render()),/경주에서 찾기/);
});
test("결과: 나오는 중에 새로 묻거나 창을 닫으면 바로 다 보이고, 동작 줄이기에서는 한 번에 나온다",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const c=await answering(t);assert.equal(falling(c),2);
  globalThis.fetch=()=>new Promise(()=>{});c.send(null,"다른 질문");
  assert.equal(falling(c),0);assert.equal(drops(c).length,2);
  t.mock.timers.tick(5000);assert.match(words(c.render()),/찾고 있어요/);
  const d=await answering(t);const old=d.props;d.props={...old,visible:false};d.componentDidUpdate(old,d.state);
  assert.equal(d.state.fresh,-1);
  const e=await answering(t,{props:{calm:true}});
  assert.equal(falling(e),0);assert.match(words(e.render()),/경주에서 찾기/);
  assert.equal((await answering(t,{found:[{...by("물레"),id:"숨김"}]})).state.fresh,-1);
});
test("스크롤: 사용자가 위로 올리면 따라가지 않고, 맨 아래로 돌아오면 다시 따라간다",()=>{
  const f=new Follow(),box={at:0,scrollHeight:900,clientHeight:400,get scrollTop(){return this.at;},set scrollTop(v){this.at=Math.min(v,this.scrollHeight-this.clientHeight);}};
  f.down(box);assert.equal(box.scrollTop,500);
  box.scrollTop=300;f.scrolled(box);box.scrollHeight=1000;f.down(box);assert.equal(box.scrollTop,300);
  box.scrollTop=600;f.scrolled(box);box.scrollHeight=1100;f.down(box);assert.equal(box.scrollTop,700);
});
test("스크롤: 손가락을 대면 바로 멈추고, 1px씩 천천히 올려도 다시 끌려 내려가지 않는다",()=>{
  const make=()=>({at:0,scrollHeight:900,clientHeight:400,get scrollTop(){return this.at;},set scrollTop(v){this.at=Math.max(0,Math.min(v,this.scrollHeight-this.clientHeight));}});
  let f=new Follow(),box=make();
  f.down(box);f.touch(box);
  for(let i=1;i<=3;i++){box.scrollTop=500-i;f.scrolled(box);box.scrollHeight+=40;f.down(box);assert.equal(box.scrollTop,500-i);}
  f.release(box);f.down(box);assert.equal(box.scrollTop,497);
  // 카드가 나오는 중에 누르기만 했으면 떼고 나서 다시 따라간다.
  f=new Follow();box=make();f.down(box);f.touch(box);box.scrollHeight+=40;f.down(box);assert.equal(box.scrollTop,500);
  f.release(box);f.down(box);assert.equal(box.scrollTop,540);
  // 이미 위로 올려 둔 사람이 누르기만 했으면 그대로 멈춰 있다.
  box.scrollTop=100;f.scrolled(box);f.touch(box);f.release(box);box.scrollHeight+=40;f.down(box);assert.equal(box.scrollTop,100);
  // 휠을 위로 조금만 굴려도 멈추고, 맨 아래로 돌아오면 다시 따라간다.
  f=new Follow();box=make();f.down(box);f.wheel(box);box.scrollTop=497;f.scrolled(box);box.scrollHeight+=40;f.down(box);assert.equal(box.scrollTop,497);
  box.scrollTop=box.scrollHeight;f.scrolled(box);box.scrollHeight+=40;f.down(box);assert.equal(box.scrollTop,580);
  // 올라갈 곳이 없을 때 굴린 휠은 따라가기를 멈추지 않는다.
  f=new Follow();box=make();box.scrollHeight=300;f.wheel(box);box.scrollHeight=900;f.down(box);assert.equal(box.scrollTop,500);
});
test("새 문구는 세 언어에 있고 지역 자리를 지킨다",()=>{
  const source=readFileSync(new URL("../apps/web/src/features/raniTalk.js",import.meta.url),"utf8");
  const said=[...source.matchAll(/"([^"\n]*[가-힣][^"\n]*[.?기]|\{지역\}[^"\n]+)"/g)].map(x=>x[1]).filter(x=>x!==ANY);
  assert.ok(said.length>=16);
  for(const l of ["ko","en","ja"]){
    const d=JSON.parse(readFileSync(new URL(`../apps/web/src/locales/${l}.json`,import.meta.url),"utf8"));
    for(const k of said){assert.ok(d[k],l+" "+k);for(const slot of ["{지역}","{분류}"])assert.equal(d[k].includes(slot),k.includes(slot),k);}
  }
});

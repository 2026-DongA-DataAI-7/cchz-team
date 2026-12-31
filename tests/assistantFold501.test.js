// v5.0.1 여행 도우미를 접으면 라니 얼굴만 남고, 다시 열면 하던 대화가 이어진다.
import {live,nodes,words} from "./planner-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {Assistant}=await import("../apps/web/src/features/assistant.js");
const {AssistantButton}=await import("../apps/web/src/app/assistantButton.js");
const main=readFileSync("apps/web/src/app/main.js","utf8");

test("도우미 접기: 창을 접어도 대화가 남고, 다시 열면 이어진다",()=>{
  const c=live(new Assistant({visible:true,items:[],lang:"ko",fold(){c.props={...c.props,visible:false};}}));
  c.state.messages=[{role:"user",text:"경주 가 볼 곳"},{role:"bot",text:"불국사는 어때요?",items:[]}];
  nodes(c.render()).find(n=>n.props["aria-label"]==="도우미 접기").props.onClick();
  assert.equal(c.render(),null,"접힌 창이 막대로 남지 않는다");
  c.props={...c.props,visible:true};
  assert.match(words(c.render()),/불국사는 어때요\?/);
});
test("도우미 접기: 접으면 동그란 버튼, 닫거나 새로 열면 원래 버튼이다",()=>{
  const shown=folded=>new AssistantButton({folded}).render();
  assert.match(shown(true).props.className,/ folded/);
  assert.doesNotMatch(shown(false).props.className,/ folded/);
  assert.equal(shown(true).props["aria-label"],"여행 도우미","글자를 숨겨도 이름은 읽힌다");
  assert.match(main,/fold: \(\) => this\.closeChat\(true\)/);
  assert.match(main,/close: \(\) => this\.closeChat\(false\)/);
  // 버튼은 열린 창 바로 앞에 있어야 CSS가 겹치지 않게 숨긴다.
  assert.match(main,/h\(AssistantButton,[^\n]*\n\s*h\(Assistant,/);
});
test("도우미 버튼: 내려 읽으면 비키고, 올리거나 맨 위에 오거나 창을 닫으면 돌아온다",()=>{
  const c=live(new AssistantButton({open:false})),had=globalThis.window.scrollY;
  const at=y=>{globalThis.window.scrollY=y;c.scroll();return c.state.away;};
  try{
    globalThis.window.scrollY=0;c.componentDidMount();
    assert.equal(at(50),false,"맨 위 근처에서는 비키지 않는다");
    assert.equal(at(300),true);
    assert.equal(at(295),true,"조금 떨린 것은 올린 것이 아니다");
    assert.equal(at(250),false);
    assert.equal(at(500),true);
    assert.equal(at(0),false);
    at(500);const old=c.props;c.props={open:false};c.componentDidUpdate({open:true});
    assert.equal(c.state.away,false,"창을 닫았으면 돌아갈 버튼이 보인다");c.props=old;
  }finally{globalThis.window.scrollY=had;}
});
test("도우미 버튼: 천천히 내려도 조금씩 쌓인 거리를 센다",()=>{
  const c=live(new AssistantButton({open:false})),had=globalThis.window.scrollY;
  try{
    globalThis.window.scrollY=200;c.componentDidMount();
    for(let y=205;y<=230;y+=5){globalThis.window.scrollY=y;c.scroll();}
    assert.equal(c.state.away,true);
  }finally{globalThis.window.scrollY=had;}
});

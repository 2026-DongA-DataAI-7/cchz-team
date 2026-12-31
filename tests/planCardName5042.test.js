// v5.0.42: 일정 카드의 링크는 이름 글자에만 건다. 평점과 옆의 빈 곳은 카드를 잡아 끄는 자리다.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {open,put,reset,nodes,words} from "./planner-env.js";

test("링크 안에는 이름만 있고 평점은 링크 밖에 있다",()=>{
  reset();put({days:[["a","b"]]});
  const p=open();
  const cards=nodes(p.render()).filter(x=>x.type==="article"&&/stop45/.test(x.props.className||""));
  assert.equal(cards.length,2);
  for(const [i,card] of cards.entries()){
    const body=[].concat(card.props.children).flat().filter(x=>x?.type==="div").at(-1);
    const kids=[].concat(body.props.children).flat().filter(Boolean);
    const link=kids.find(x=>x.type==="a"&&/^\/place\//.test(x.props.href));
    assert.equal(words(link),"이름"+"ab"[i],"링크의 글은 이름뿐이다");
    assert.equal(nodes(link).filter(x=>/score39/.test(x.props.className||"")).length,0);
    const score=kids.find(x=>/score39/.test(x.props?.className||""));
    assert.ok(score,"평점은 카드에 그대로 있다");
    assert.ok(kids.indexOf(score)===kids.indexOf(link)+1,"이름 바로 아래다");
  }
});
test("이름 링크는 글자 폭만 차지하고, 링크에서는 끌기가 시작되지 않는다",()=>{
  const css=readFileSync(new URL("../apps/web/src/shared/v46.css",import.meta.url),"utf8");
  assert.match(css,/\.planner45 \.stop45 > div > a \{width:fit-content;max-width:100%\}/);
  assert.match(css,/\.planner45 \.stop45 > div > \.score39 \{display:block\}/);
  const reorder=readFileSync(new URL("../apps/web/src/features/reorder.js",import.meta.url),"utf8");
  // 링크, 칸, 단추, 이름표에서 누르면 끌지 않는다. 평점(span)과 빈 곳은 여기에 없다.
  assert.match(reorder,/const controls = "input,button,select,option,textarea,label,a,\[contenteditable\],\.timePop";/);
});

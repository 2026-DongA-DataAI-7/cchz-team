// v5.0.16: 비회원이 누른 도우미 초안을 로그인한 뒤 이어서 일정에 담는다.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const main=readFileSync("apps/web/src/app/main.js","utf8"),pages=readFileSync("apps/web/src/app/pages.js","utf8");
const KEY="로그인하면 이 일정을 담아 드려요.";
test("비회원이 누른 초안은 들고 있다가 로그인하면 담는다",()=>{
  // 비회원: 초안을 들고 로그인 안내로 간다.
  assert.match(main,/if \(!user\) \{\s*this\.heldDraft = \{ plan, booking \};\s*this\.go\("planner"\);\s*return this\.notify\("로그인하면 이 일정을 담아 드려요\.", "info"\);/);
  // 로그인 성공: 초안을 들고 있으면 어느 단추로 로그인했든 일정으로 가서, 방금 로그인한 회원으로 담는다.
  // v5.0.31 재검수: 읽자마자 내려놓으면 담은 뒤에 지울 초안을 잃는다. 담은 뒤에 usePlan이 지운다.
  assert.match(main,/const held=this\.heldDraft;\s*if\(held\)\{\s*this\.go\("planner"\);\s*return this\.usePlan\(held\.plan,held\.booking,user\);/);
  assert.match(main,/saved = await acceptDraft\(plan, booking, user, this\.state\.items\);/);
  // 로그인 화면과 일정 화면을 떠나면 버린다. 화면이 바뀐 것을 보고 버리므로 뒤로 가기도 같다.
  assert.match(main,/if \(old\.page !== this\.state\.page && !\["account", "planner"\]\.includes\(this\.state\.page\)\) this\.heldDraft = null;/);
  // v5.0.21: 가입 인증을 새 창에서 마쳐도 이어지도록 heldDraft.js가 30분만 적어 둔다. main.js는 저장소를 직접 쓰지 않는다.
  assert.ok(!/setItem\([^)]*heldDraft|heldDraft[^;]*localStorage/.test(main));
  assert.match(main,/get heldDraft\(\) \{ return heldDraft\(\); \}/);
  assert.match(main,/set heldDraft\(draft\) \{ draft \? holdDraft\(draft\) : dropDraft\(\); \}/);
});
test("안내 문구는 세 언어에 있고 로그인 안내 화면에도 나온다",()=>{
  assert.ok(pages.includes(`t(app.heldDraft?"${KEY}":"일정 계획은 로그인 후 이용할 수 있어요.")`));
  for(const lang of ["ko","en","ja"]){
    const json=JSON.parse(readFileSync(`apps/web/src/locales/${lang}.json`,"utf8"));
    assert.ok(json[KEY],lang);
    assert.ok(readFileSync(`apps/web/src/locales/${lang}.js`,"utf8").includes(JSON.stringify(KEY)+": "+JSON.stringify(json[KEY])),lang+".js");
  }
});

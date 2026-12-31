import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import { feed, weights } from "../apps/api/src/modules/recommend/feed.js";
import { catalogue } from "../apps/api/src/modules/content/index.js";
import { visits } from "../apps/web/src/features/memberModel.js";
import * as book from "../apps/api/src/modules/reservation/index.js";
import { t, setLocale } from "../apps/web/src/shared/locale.js";
const order = async (input) =>
  (await feed(input)).sections.flatMap((s) => s.ids);
test("direct interests change ranking, hard filters and hidden IDs survive", async () => {
  const items = await catalogue(),
    ids = await order({ tags: ["도자기"], favs: ["demo-g1"] });
  assert.equal(ids[0], "demo-g2");
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(weights, [0.5, 0.3, 0.15, 0.05]);
  assert.notEqual((await order({ tags: ["한옥"] }))[0], ids[0]);
  const limited = await order({
    tags: ["한옥"],
    hidden: ["demo-g2"],
    region: "경주",
    visit: "나들이 예약",
  });
  assert.ok(limited.length);
  assert.ok(!limited.includes("demo-g2"));
  assert.ok(
    limited.every(
      (id) =>
        items.find((p) => p.id === id).region === "경주" &&
        book.offerFor(items.find((p) => p.id === id)),
    ),
  );
  assert.deepEqual(
    await order({ region: "경주", category: "숙소", visit: "나들이 예약" }),
    [],
  );
});
test("activity only affects opted-in results; cancelled stays out of behavior", async () => {
  const a = await order({}),
    b = await order({ favs: ["demo-g1"] });
  assert.notDeepEqual(a, b);
  assert.deepEqual(
    a,
    await order({ enabled: false, favs: ["demo-g1"], recent: ["demo-g1"] }),
  );
  const rec = { placeId: "demo-g1", status: "cancelled" };
  assert.deepEqual(await feed({}), await feed({}, [rec]));
  assert.notDeepEqual(
    await feed({}),
    await feed({}, [{ ...rec, status: "completed" }]),
  );
});
test("Seoul boundary, previous day review, no-show correction and cancellation guard", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2030-01-02T00:00:00Z"),
  });
  const id = "demo-g2",
    date = "2030-01-02",
    owner = "demo-v4";
  const params = {
    date,
    placeId: id,
    quantity: 1,
    accept: true,
    time: "10:00",
    requestId: "v4-record-test",
  };
  const hold = await book.reserve(owner, params);
  const r = book.pay(owner, hold.id);
  const unpaid = await book.reserve("other", params);
  assert.throws(() =>
    book.partnerComplete(id, { id: r.id, status: "completed" }),
  );
  t.mock.timers.setTime(Date.parse("2030-01-02T01:00:00Z"));
  assert.equal(visits([r]).waiting.length, 1);
  assert.throws(() => book.transition(owner, r.id, "cancel", "취소"));
  assert.throws(() => book.pay("other", unpaid.id));
  t.mock.timers.setTime(Date.parse("2030-01-03T01:00:00Z"));
  const old = await book.partnerDay(id, date);
  assert.ok(old.slots.every((x) => x.past && x.remaining === 0));
  await assert.rejects(
    book.adjust(id, { date, time: "10:00", action: "block", quantity: 1 }),
  );
  assert.equal(visits(old.reservations).active.length, 1);
  book.partnerComplete(id, { id: r.id, status: "no_show" });
  assert.equal(visits(book.list(owner)).active.length, 0);
  assert.throws(() =>
    book.partnerComplete(id, { id: r.id, status: "completed" }),
  );
  const result = book.partnerComplete(
    id,
    {
      id: r.id,
      status: "completed",
      correction: true,
      reason: "방문 증빙 확인",
    },
    { id: "test-admin", role: "admin" },
  );
  assert.equal(result.status, "completed");
  assert.equal(visits(book.list(owner)).active.length, 0);
  assert.throws(() =>
    book.partnerComplete(id, { id: r.id, status: "no_show" }),
  );
});
test("localized feed and profile controls", () => {
  globalThis.document = { documentElement: {} };
  for (const lang of ["en", "ja"]) {
    setLocale(lang, "KRW");
    for (const text of [
      "발견",
      "나만의 나들이",
      "조건 선택",
      "알림 수신 설정",
      "이용 확인 대기",
      "관심 없음",
      "숨김 초기화",
      "프로필 사진",
    ])
      assert.doesNotMatch(t(text), /[가-힣]/);
  }
});

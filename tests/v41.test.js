import "./fixture-env.js";
import {signupBody} from "./setup.js";
import { account, verifyBody } from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { visits } from "../apps/web/src/features/memberModel.js";
import { cosine, space } from "../apps/web/src/shared/vectors.js";
process.env.TAG_STORE_PATH = join(
  dirname(process.env.ADMIN_CREDENTIAL_FILE),
  "isolated.json",
);
delete process.env.NTS_SERVICE_KEY;
const { createServer } = await import("../apps/api/src/server.js");
const { feed } = await import("../apps/api/src/modules/recommend/feed.js");
const tags = await import("../apps/api/src/modules/tags/index.js");
const { timing } =
  await import("../apps/api/src/modules/notifications/events.js");
const ids = (x) => x.sections.flatMap((s) => s.ids);
const log = (name, f) =>
  console.log(
    "EVIDENCE",
    name,
    JSON.stringify({
      hero: f.theme,
      rows: f.sections.map((s) => [s.title, s.ids.slice(0, 3)]),
      plan: f.plan?.stops.map((s) => s.id),
      scores: f.analysis
        .slice(0, 3)
        .map((x) => [x.id, x.score.toFixed(4), x.baseline.toFixed(4)]),
    }),
  );
test("normalized vectors and distinct missing data", () => {
  const { vectors, query } = space([
    { id: "a", tags: ["공예"] },
    { id: "b", tags: ["공예", "단청", "차"] },
  ]);
  assert.ok(
    cosine(query(["공예"]), vectors.get("a")) >
      cosine(query(["공예"]), vectors.get("b")),
  );
  assert.equal(cosine(null, vectors.get("b")), null);
  assert.equal(cosine(query(["차"]), vectors.get("a")), 0);
  assert.equal(timing({ date: "2020-01-01", time: "12:00" }).canFinish, false);
});
test("related links, disabled tags, duplicate views, cold start and scarcity", async () => {
  const T = (n) => tags.publicTags().tags.find((t) => t.name === n).id;
  const from = T("도자기"),
    to = T("자개");
  const change = (b) =>
    tags.change({ ...b, revision: tags.publicTags().revision });
  const a = await feed({ tagIds: [from] });
  log("pottery", a);
  change({ action: "relation", from, to, type: "관련 개념" });
  const b = await feed({ tags: ["도자기"] });
  log("relation", b);
  assert.ok(
    b.sections.some(
      (r) => r.title === "새로운 취향 발견" && r.ids.includes("demo-t1"),
    ),
  );
  change({ action: "unlink", from, to, type: "관련 개념" });
  assert.deepEqual(ids(a), ids(await feed({ tags: ["도자기"] })));
  change({ action: "toggle", id: from, active: false });
  assert.deepEqual((await feed({ tags: ["도자기"] })).tagIds, []);
  change({ action: "toggle", id: from, active: true });
  const one = await feed({ recent: ["demo-g2"] }),
    other = await feed({ recent: ["demo-g1"] });
  log("view-pottery", one);
  log("view-stay", other);
  assert.notDeepEqual(ids(one), ids(other));
  assert.deepEqual(one, await feed({ recent: ["demo-g2", "demo-g2"] }));
  const empty = await feed({});
  assert.ok(ids(empty).length);
  const reserved = await feed({}, [
    { placeId: "demo-g2", status: "confirmed" },
  ]);
  const cancelled = await feed({}, [
    { placeId: "demo-g2", status: "cancelled" },
  ]);
  log("cold", empty);
  log("confirmed", reserved);
  log("cancelled", cancelled);
  assert.deepEqual(ids(empty), ids(cancelled));
  assert.notDeepEqual(ids(reserved), ids(empty));
  const added = await feed({ planned: ["demo-g4"] });
  assert.notDeepEqual(ids(added), ids(empty));
  assert.deepEqual(ids(await feed({ planned: [] })), ids(empty));
  const stale = await feed({
    recent: ["demo-g2", "demo-g1"],
    seenAt: { "demo-g2": "2010-01-01" },
  });
  assert.equal(stale.theme.id, "demo-g1");
  const search = await feed({ searches: ["한지"] });
  assert.ok(ids(search).includes("demo-j2"));
  assert.deepEqual(
    (await feed({ tags: ["한지"], enabled: false })).theme,
    null,
  );
  assert.equal(
    ids(
      await feed({ region: "경주", category: "굿즈", requireAvailable: true }),
    ).length,
    0,
  );
  const plan = await feed({ tags: ["한옥", "도자기", "향토음식"] });
  log("draft", plan);
  assert.ok(plan.plan?.stops.some((x) => x.id === "demo-g2"));
});
test("isolated identities, settings, real HTTP events, eligibility, history and booking clock", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2030-01-02T00:00Z"),
  });
  const server = createServer();
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => server.close());
  async function call(cookie, path, body, status = 200) {
    const r = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/" + path,
      {
        method: body ? "POST" : "GET",
        headers: { cookie, "Content-Type": "application/json", "X-Personalization": "on" },
        body: body ? JSON.stringify(path==="register"?await signupBody("http://127.0.0.1:"+server.address().port+"/api/",body):body) : undefined,
      },
    );
    const x = await r.json();
    assert.equal(r.status, status, path + " " + (x.error || ""));
    if (r.headers.has("set-cookie"))
      x.cookie = r.headers.get("set-cookie").split(";")[0];
    return x;
  }
  const admin = (await call("", "login", account)).cookie;
  async function create(id, number) {
    const data = {
      id,
      email: id + "@example.test",
      password: "TestSafe401",
      nickname: id,
      terms: true,
      privacy: true,
      marketing: true,
      ...(number
        ? {
            kind: "partner",
            company: id,
            representative: "시연",
            opened: "2021-01-01",
            address: "경주",
            sector: "공방",
            number,
          }
        : {}),
    };
    const r = await call("", "register", data, 201);
    await call("", "verify", verifyBody(r, data.password));
    if (number)
      await call(admin, "admin/decision", { id: r.request, action: "approve" });
    return call("", "login", data);
  }
  const me = (await create("user41")).cookie,
    other = (await create("peer41")).cookie,
    shop = await create("store41", "1234567890"),
    a = shop.cookie,
    b = (await create("store42", "1234567891")).cookie;
  const notices = async (c) => (await call(c, "notifications")).notifications;
  const set = (c, alertSettings) => call(c, "profile", { alertSettings });
  await set(me, { promo: true, recommend: true });
  const entry = await call(a, "partner/entry", {
    category: "공방",
    name: "테스트공방",
    description: "물레 체험",
    address: "경주",
    region: "경주",
    submit: true,
    tags: ["도자기"],
    cover: "data:image/jpeg;base64," + readFileSync("apps/web/public/assets/craft.jpg").toString("base64"),
    products: [{ type: "행사", title: "개방 행사" }],
  });
  const place = entry.id;
  await call(admin, "admin/publish", { owner: shop.id, review: entry.reviewId, approve: true });
  assert.ok(
    (await notices(admin)).filter((x) => x.type === "approval").length >= 3,
  );
  assert.equal(
    (await notices(a)).filter((x) => x.type === "approval").length,
    2,
  );
  assert.ok((await notices(me)).some((x) => x.type === "promo"));
  assert.equal((await notices(other)).length, 0);
  const prefs = async (c, tags, enabled = true) => {
    const { preferences } = await import("../apps/api/src/modules/activity/preferences.js");
    const { revision } = await preferences((await call(c, "me")).user.id);
    await call(c, "preferences/consent", { enabled, version: 3, ...(enabled ? { base: revision } : {}) });
    return call(c, "preferences", { tags });
  };
  await prefs(me, ["한옥"]);
  await prefs(other, ["도자기"]);
  const discover = (c, input = {}) => call(c, "feed", input);
  const x = await discover(me),
    y = await discover(other);
  log("member-A", x);
  log("member-B", y);
  assert.notDeepEqual(ids(x), ids(y));
  await prefs(me, ["도자기"]);
  assert.deepEqual(ids(await discover(me)), ids(y));
  await prefs(me, ["도자기"], false);
  assert.equal((await discover(me)).theme, null);
  await prefs(me, []);
  const cold = await discover(me);
  await call(me, "favorites", { id: "demo-g1", on: true });
  const fav = await discover(me);
  log("favorite", fav);
  assert.notDeepEqual(ids(cold), ids(fav));
  await call(me, "favorites", { id: "demo-g1", on: false });
  assert.deepEqual(ids(cold), ids(await discover(me)));
  assert.ok((await notices(me)).some((x) => x.type === "recommend"));
  await call(a, "partner/settings", {
    type: "person",
    capacity: 1,
    unitPrice: 9000,
    minMinutes: 40,
    maxMinutes: 50,
    prepMinutes: 10,
    start: "09:00",
    end: "18:00",
    times: ["10:00", "13:00", "15:00"],
  });
  const date = "2030-01-02";
  async function book(time) {
    const h = await call(
      me,
      "booking/hold",
      {
        date,
        time,
        quantity: 1,
        placeId: place,
        accept: true,
        requestId: "reserve41" + time.replace(":", ""),
      },
      201,
    );
    return call(me, "booking/pay", { id: h.id });
  }
  // Refusing earlier removed the samples, so show the place again.
  await discover(me, { requireAvailable: true, date, time: "10:00" });
  const r = await book("10:00"),
    s = await book("13:00");
  const afterBooking = await discover(me);
  log("booked", afterBooking);
  assert.ok(afterBooking.analysis.find((x) => x.id === place).behavior > 0.99);
  const personalHistory = await call(me, "feed/export");
  assert.ok(
    personalHistory.some((x) =>
      x.outcomes.some((o) => o.action === "favorite"),
    ),
  );
  assert.ok(
    personalHistory.some((x) =>
      x.outcomes.some((o) => o.action === "confirmed"),
    ),
  );
  assert.ok(
    !(await call(other, "feed/export")).some((x) =>
      x.outcomes.some((o) => o.action === "confirmed"),
    ),
  );
  const replay = await call(me, "booking/pay", { id: r.holdId });
  assert.equal(replay.id, r.id);
  assert.equal(
    (await notices(a)).filter((x) => x.type === "booking").length,
    2,
  );
  assert.equal(
    (await notices(b)).filter((x) => x.type === "booking").length,
    0,
  );
  assert.equal(
    (await notices(me)).filter((x) => x.type === "schedule").length,
    2,
  );
  const personal = (await notices(me))[0];
  await call(other, "notifications/read", { id: personal.id }, 404);
  await call(me, "notifications/read", { id: personal.id });
  assert.ok((await notices(me)).find((x) => x.id === personal.id).readAt);
  await call(me, "notifications/read", { all: true });
  assert.ok((await notices(me)).every((x) => x.readAt));
  assert.ok(
    !(
      await discover(me, { requireAvailable: true, date, time: "10:00" })
    ).analysis.some((x) => x.id === place),
  );
  const count = async () =>
    visits(await call(me, "transactions")).active.length;
  assert.equal(await count(), 2);
  const action = { id: r.id, status: "completed", reason: "방문 확인" };
  await call(b, "partner/complete", action, 403);
  await call(other, "transactions/action", { id: s.id, action: "cancel" }, 404);
  t.mock.timers.setTime(Date.parse("2030-01-02T01:49Z"));
  await call(a, "partner/complete", action, 409);
  await call(a, "partner/complete", { ...action, status: "no_show" }, 409);
  t.mock.timers.setTime(Date.parse("2030-01-02T01:50Z"));
  assert.ok((await notices(a)).some((x) => x.type === "pending"));
  await call(a, "partner/complete", action);
  assert.equal(await count(), 1);
  await call(me, "transactions/action", {
    id: s.id,
    action: "cancel",
    reason: "변경",
  });
  assert.equal(await count(), 0);
  assert.equal((await call(me, "transactions")).length, 2);
  assert.ok((await notices(a)).some((x) => x.type === "cancel"));
  assert.ok((await notices(me)).some((x) => x.type === "cancel"));
  assert.ok(
    (await call(admin, "admin/overview")).records
      .find((x) => x.id === r.id)
      .history.at(-1).actor === shop.id,
  );
  await call(me, "reviews", {
    action: "save",
    place,
    score: 5,
    text: "방문 리뷰 장소를 둘러보고 남기는 이용 후기입니다.",
    recordId: r.id,
  });
  assert.ok((await notices(a)).some((x) => x.type === "review"));
  const review = (await call(me, "reviews?place=" + place))[0];
  await call(a, "reviews", { action: "reply", id: review.id, text: "답변" });
  await call(other, "reviews", {
    action: "report",
    id: review.id,
    reason: "검토",
  });
  assert.ok((await notices(admin)).some((x) => x.type === "report"));
  assert.ok((await notices(me)).some((x) => x.type === "review"));
  await set(me, { reply: false });
  await set(me, { all: false, reply: false });
  const before = (await notices(me)).length;
  await call(me, "inbox", {
    type: "정보 수정",
    placeId: place,
    text: "위치 확인",
  });
  assert.ok((await notices(a)).some((x) => x.type === "inquiry"));
  const ticket = (await call(me, "inbox")).tickets[0];
  await call(admin, "admin/answer", { id: ticket.id, text: "처리" });
  assert.equal((await notices(me)).length, before);
  assert.equal((await call(me, "inbox")).tickets[0].answer, "처리");
  await set(me, { all: true });
  assert.equal((await call(me, "me")).user.alertSettings.reply, false);
  await call(me, "admin/overview", null, 403);
  const late = await book("15:00");
  t.mock.timers.setTime(Date.parse("2030-01-02T06:50Z"));
  await call(a, "partner/complete", {
    id: late.id,
    status: "no_show",
    reason: "미방문 확인",
  });
  const correction = {
    id: late.id,
    status: "completed",
    reason: "현장 확인",
    correction: true,
  };
  await call(a, "partner/complete", correction, 409);
  await call(a, "admin/correct", correction, 403);
  await call(admin, "admin/correct", correction);
  const history = (await call(admin, "admin/overview")).records.find(
    (x) => x.id === late.id,
  ).history;
  assert.deepEqual(
    history.slice(-2).map((x) => x.status),
    ["no_show", "completed"],
  );
  assert.notEqual(history.at(-1).actor, shop.id);
  for (const patch of [
    { suspended: true, operation: "정상 영업" },
    { operation: "폐업" },
    { operation: "휴업" },
  ]) {
    await call(admin, "admin/quality", {
      id: place,
      name: entry.name,
      address: "경주",
      description: "물레 체험",
      reason: "검증",
      ...patch,
    });
    assert.ok(!(await discover(me)).analysis.some((x) => x.id === place));
  }
});
test("region survives conflicting history, hidden feedback and cancellations", async () => {
  const limited = await feed({
    region: "경주",
    tags: ["한옥"],
    recent: ["demo-j1"],
  });
  assert.ok(ids(limited).includes("demo-g1"));
  assert.ok(!limited.analysis.some((x) => x.id === "demo-j1"));
  assert.equal(new Set(ids(limited)).size, ids(limited).length);
  const hidden = await feed({ tags: ["도자기"], hidden: ["demo-g2"] });
  assert.ok(!ids(hidden).includes("demo-g2"));
  const active = { placeId: "demo-g1", status: "confirmed" };
  const once = await feed({}, [active]);
  const twice = await feed({}, [active, { ...active, status: "completed" }]);
  assert.deepEqual(once.analysis, twice.analysis);
  assert.equal(
    (await feed({}, [{ ...active, status: "no_show" }])).theme,
    null,
  );
});

import "./fixture-env.js";
import {signupBody} from "./setup.js";
import { account as rootAccount, verifyBody } from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../apps/api/src/server.js";
import { search } from "../apps/api/src/modules/search/index.js";
test("English and Japanese supported aliases resolve to common Korean tags", async () => {
  for (const q of ["Gyeongju pottery", "慶州 陶芸"]) {
    const r = await search({ q });
    assert.equal(r.conditions.region, "경주");
    assert.deepEqual(
      r.results.map((x) => x.id),
      ["demo-g2"],
    );
  }
});
test("guest, partner rights, capacity, holds, immediate confirmation, refunds and schedule validation", async (t) => {
  const server = createServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port + "/api/";
  async function req(path, b, headers = {}, expect = 200) {
    const r = await fetch(base + path, {
      method: b === undefined ? "GET" : "POST",
      headers: {
        ...headers,
        ...(b === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: b === undefined ? undefined : JSON.stringify(path==="register"?await signupBody(base,b):b),
    });
    const j = await r.json();
    assert.equal(r.status, expect, JSON.stringify(j));
    return { j, c: r.headers.get("set-cookie")?.split(";")[0] };
  }
  const date = new Date(Date.now() + 2 * 86400000).toLocaleDateString("sv-SE", {
    timeZone: "Asia/Seoul",
  });
  const b = {
    placeId: "demo-g2",
    date,
    time: "10:00",
    quantity: 3,
    accept: true,
    requestId: "hold-first-1",
  };
  await req("booking/hold", b, {}, 401);
  await req("partner/day?date=" + date, undefined, {}, 403);
  await req("partner/demo-login", {}, {}, 403);
  const info = {
    id: "shop1",
    password: "secret123",
    nickname: "studio",
    email: "shop@example.test",
    kind: "partner",
    terms: true,
    privacy: true,
    number: "1234567890",
    company: "studio",
    opened: "2020-01-01",
    address: "경주",
    sector: "공방",
    representative: "test",
  };
  const apply = (await req("register", info, {}, 201)).j;
  await req("verify", verifyBody(apply, info.password));
  await req("login", info, {}, 403);
  const admin = { Cookie: (await req("login", rootAccount)).c };
  await req("admin/decision", { id: apply.request, action: "approve" }, admin);
  const partner = {
    Cookie: (await req("login", { ...info, area: "partner" })).c,
  };
  await req("admin/overview", undefined, partner, 403);
  const draft = (
    await req(
      "partner/entry",
      {
        name: "studio",
        category: "공방",
        description: "도자기",
        region: "경주",
        address: "경주",
        submit: true,
      },
      partner,
    )
  ).j;
  await req("partner/day?date=" + date, undefined, partner, 403);
  await req("admin/publish", { owner: apply.request, review: draft.reviewId, approve: true }, admin);
  const q = "slots?id=" + draft.id + "&date=" + date;
  b.placeId = draft.id;
  assert.equal((await req("places/" + draft.id)).j.offer, null);
  await req(
    "partner/settings",
    {
      type: "person",
      unitPrice: 35000,
      capacity: 10,
      start: "09:00",
      end: "18:00",
      times: ["10:00", "13:00", "15:00"],
      minMinutes: 60,
      maxMinutes: 80,
      prepMinutes: 10,
    },
    partner,
  );
  const data = (await req("partner/day?date=" + date, undefined, partner)).j;
  assert.equal(data.slots[0].remaining, 10);
  const cfg = {
    ...data.offer,
    minMinutes: 70,
    maxMinutes: 85,
    prepMinutes: 10,
  };
  await req(
    "partner/settings",
    { ...cfg, times: ["10:00", "11:00"] },
    partner,
    400,
  );
  await req("partner/settings", cfg, partner);
  assert.equal((await req("places/" + draft.id)).j.offer.minMinutes, 70);
  await req(
    "partner/adjust",
    { date, time: "10:00", action: "block", quantity: 2 },
    partner,
  );
  assert.equal((await req(q)).j[0].remaining, 8);
  async function guest(email) {
    const ch = (await req("guest/request", { email })).j;
    await req("guest/verify", { token: ch.token, code: "bad" }, {}, 401);
    return {
      "X-Guest-Token": (
        await req("guest/verify", { token: ch.token, code: ch.demoCode })
      ).j.token,
    };
  }
  const a = await guest("a@example.test"),
    c = await guest("b@example.test");
  const h = (await req("booking/hold", b, a, 201)).j;
  assert.equal((await req(q)).j[0].remaining, 5);
  assert.equal((await req("booking/hold", b, a, 201)).j.id, h.id);
  await req(
    "booking/hold",
    { ...b, quantity: 6, requestId: "hold-other-1" },
    c,
    409,
  );
  await req(
    "partner/adjust",
    { date, time: "10:00", action: "capacity", quantity: 4 },
    partner,
    409,
  );
  await req(
    "partner/adjust",
    { date, time: "10:00", action: "block", quantity: 6 },
    partner,
    409,
  );
  await req("booking/pay", { id: h.id }, c, 409);
  const r = (await req("booking/pay", { id: h.id }, a)).j;
  assert.equal(r.status, "confirmed");
  assert.equal(r.amount, 105000);
  assert.equal((await req("booking/pay", { id: h.id }, a)).j.id, r.id);
  assert.equal((await req("transactions", undefined, c)).j.length, 0);
  assert.equal((await req("transactions", undefined, a)).j[0].id, r.id);
  await req("transactions/action", { id: r.id, action: "cancel" }, c, 404);
  await req(
    "partner/settings",
    { ...cfg, times: ["13:00", "15:00"] },
    partner,
    409,
  );
  await req(
    "partner/adjust",
    { date, time: "10:00", action: "block", quantity: 5 },
    partner,
  );
  assert.equal((await req(q)).j[0].remaining, 0);
  await req(
    "partner/adjust",
    { date, time: "10:00", action: "unblock", quantity: 7 },
    partner,
  );
  assert.equal((await req(q)).j[0].remaining, 7);
  await req("transactions/action", { id: r.id, action: "cancel" }, a);
  assert.equal((await req(q)).j[0].remaining, 10);
  const hold = (
    await req("booking/hold", { ...b, requestId: "release-first-1" }, a, 201)
  ).j;
  await req("booking/release", { id: hold.id }, a);
  assert.equal((await req(q)).j[0].remaining, 10);
  await req("booking/pay", { id: hold.id }, a, 409);
  await req(
    "partner/settings",
    { ...cfg, type: "exclusive", capacity: 6 },
    partner,
  );
  const h2 = (
    await req(
      "booking/hold",
      { ...b, quantity: 2, requestId: "exclusive-1" },
      a,
      201,
    )
  ).j;
  assert.equal(h2.amount, 35000);
  assert.equal((await req(q)).j[0].remaining, 0);
  await req("booking/release", { id: h2.id }, a);
  assert.equal((await req(q)).j[0].remaining, 6);
  assert.equal((await req("places/BR0001")).j.offer, null);
  const registration = await req(
    "register",
    {
      terms: true,
      privacy: true,
      id: "v3user",
      password: "pass12345",
      nickname: "test",
      email: "v3@example.test",
    },
    {},
    201,
  );
  const account = registration.j;
  await req("verify", verifyBody(account, "pass12345"));
  assert.notEqual(account.request, "v3user");
  const auth = await req("login", { id: "v3user", password: "pass12345" });
  assert.equal(auth.j.id, account.request);
  const code = (
    await req(
      "recovery/request",
      { kind: "id", email: "v3@example.test" },
      { Cookie: registration.c },
    )
  ).j;
  assert.equal(
    (await req("recovery/finish", { token: code.token, code: code.demoCode })).j
      .id,
    "v3user",
  );
});

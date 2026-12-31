import "./fixture-env.js";
import {signupBody} from "./setup.js";
import { account, verifyBody } from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../apps/api/src/server.js";

test("private bundles, email pending/verification, unique display tags, role and ownership boundaries, reviews and inquiries", async (t) => {
  const server = createServer();
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  async function req(path, body, cookie = "", status = 200) {
    const res = await fetch(base + "/api/" + path, {
      method: body ? "POST" : "GET",
      headers: { cookie, "Content-Type": "application/json" },
      body: body ? JSON.stringify(path==="register"?await signupBody(base+"/api/",body):body) : undefined,
    });
    const data = await res.json();
    assert.equal(res.status, status, path + " " + (data.error || ""));
    return { ...data, c: res.headers.get("set-cookie")?.split(";")[0] };
  }
  for (const path of ["/partner/main.js", "/admin/tags.js", "/admin/main.js"])
    assert.equal((await fetch(base + path)).status, 403);
  const admin = (await req("login", account)).c;
  assert.equal(
    (await fetch(base + "/admin/main.js", { headers: { cookie: admin } }))
      .status,
    200,
  );
  async function create(id, number) {
    const d = {
      id,
      password: "safeTest123",
      nickname: "새벽",
      terms: true,
      privacy: true,
      email: id + "@example.test",
      ...(number
        ? {
            kind: "partner",
            company: id,
            representative: "테스트",
            opened: "2022-12-15",
            sector: "공방",
            address: "서울",
            number,
          }
        : {}),
    };
    const r = await req("register", d, "", 201);
    await req("check", { id }, "", 409);
    await req(
      "pending",
      { request: r.request, password: d.password, action: "resend" },
      "",
      400,
    );
    await req("verify", verifyBody(r, d.password));
    if (number)
      await req("admin/decision", { id: r.request, action: "approve" }, admin);
    return await req("login", d);
  }
  const x = await create("first"),
    y = await create("second"),
    a = await create("shopa", "1234567890"),
    b = await create("shopb", "0234567890");
  assert.notEqual(x.tag, y.tag);
  await req("admin/overview", null, x.c, 403);
  await req("partner/overview", null, x.c, 403);
  const entry = await req(
    "partner/entry",
    {
      category: "공방",
      name: "시연공방",
      region: "서울",
      address: "서울",
      description: "체험",
      submit: true,
    },
    a.c,
  );
  await req("places/" + entry.id, null, "", 404);
  await req("admin/publish", { owner: a.id, review: entry.reviewId, approve: true }, admin);
  const place = entry.id;
  await req(
    "reviews",
    { place, action: "save", score: 5, text: "만족 장소를 둘러보고 남기는 이용 후기입니다.", verified: true },
    x.c,
  );
  const review = (await req("reviews?place=" + place))[0];
  assert.equal(review.verified, false);
  const id = review.id;
  await req(
    "reviews",
    { place, action: "save", score: 1, text: "타인", id },
    y.c,
    403,
  );
  await req("reviews", { action: "reply", text: "다른 사업자", id }, b.c, 403);
  await req("reviews", { action: "reply", text: "감사합니다", id }, a.c);
  await req("reviews", { action: "report", reason: "신고", id }, y.c);
  assert.equal((await req("places/" + place)).place.rating.avg, "5.0");
  await req("reviews", { action: "moderate", reason: "시연", id }, admin);
  const reported=(await req("admin/overview",null,admin)).reviews.find(r=>r.id===id);
  assert.equal(reported.reportCount,1);
  assert.ok(reported.hidden);
  assert.equal((await req("places/" + place)).place.rating.count, 0);
  await req("inbox", { type: "서비스 문의", text: "문의" }, x.c);
  assert.equal((await req("inbox", null, y.c)).tickets.length, 0);
  const ticket = (await req("inbox", null, x.c)).tickets[0];
  await req("admin/answer", { id: ticket.id, text: "안내" }, admin);
  assert.equal((await req("inbox", null, x.c)).alerts.length, 1);
  await req("logout", {}, admin);
  await req("admin/overview", null, admin, 403);
});

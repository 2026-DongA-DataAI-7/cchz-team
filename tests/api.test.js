import "./fixture-env.js";
import {signupBody} from "./setup.js";
import { verifyBody } from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import { search } from "../apps/api/src/modules/search/index.js";
import { rank } from "../apps/api/src/modules/recommend/index.js";
import {
  snapshot,
  loadSnapshot,
} from "../apps/api/src/infrastructure/snapshot.js";
import { promotions } from "../apps/api/src/modules/promotion/index.js";
import { createServer } from "../apps/api/src/server.js";
test("snapshot version, vector coordinates, source provenance", () => {
  const s = loadSnapshot();
  assert.equal(s.items.length, 73);
  assert.equal(s.items.filter((i) => !i.demo).length, 58);
  assert.equal(s.items.filter((i) => i.demo).length, 15);
  assert.equal(s.vocabulary.length, s.idf.length);
  for (const v of Object.values(s.vectors))
    assert.ok(Math.abs(Math.hypot(...Object.values(v)) - 1) < 1e-7);
});
test("direct match deduplicates tags and preserves unknown denominator", () => {
  const s = snapshot();
  const a = rank(
    s.items.filter((i) => i.id === "demo-g2"),
    ["도자기", " 도자기 ", "한옥", "없는태그"],
    s,
  )[0];
  assert.equal(a.matchPercent, 33);
  assert.deepEqual(a.matchedTags, ["도자기"]);
});
test("explicit exclusions and visit constraints do not silently widen", async () => {
  let r = await search({ q: "경주 한옥 빼고 도자기" });
  assert.deepEqual(
    r.results.map((x) => x.id),
    ["demo-g2"],
  );
  r = await search({ q: "경주 도자기 예약 없이" });
  assert.equal(r.results.length, 0);
  assert.equal(r.conditions.region, "경주");
});
test("ads are separate and preserve real match score", async () => {
  const r = await search({ q: "경주 도자기 한옥" }),
    ids = r.results.map((x) => x.id),
    ad = promotions(r.results);
  assert.equal(ad.length, 1);
  assert.equal(ad[0].matchPercent, 50);
  assert.deepEqual(
    ids,
    r.results.map((x) => x.id),
  );
});
test("HTTP end-to-end registration/login/session/favorites and deletion", async (t) => {
  const server = createServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  const req = async (path, method = "GET", body, cookie) =>
    fetch(base + "/api/" + path, {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body ? JSON.stringify(path==="register"?await signupBody(base+"/api/",body):body) : undefined,
    });
  let r = await req("favorites");
  assert.equal(r.status, 401);
  r = await req("status");
  assert.equal((await r.json()).demo, 15);
  r = await req("register", "POST", {
    id: "test123",
    nickname: "테스터",
    email: "t@example.test",
    terms: true,
    privacy: true,
    password: "testpass123",
  });
  assert.equal(r.status, 201);
  const v = verifyBody(await r.json(), "testpass123");
  assert.equal(
    (await req("login", "POST", { id: "test123", password: "testpass123" }))
      .status,
    403,
  );
  assert.equal((await req("verify", "POST", v)).status, 200);
  assert.equal((await req("verify", "POST", v)).status, 400);
  r = await req("login", "POST", { id: "test123", password: "bad" });
  assert.equal(r.status, 401);
  r = await req("login", "POST", { id: "test123", password: "testpass123" });
  assert.equal(r.status, 200);
  const c = r.headers.get("set-cookie").split(";")[0];
  r = await req("favorites", "POST", { id: "BR0001", on: true }, c);
  assert.deepEqual(await r.json(), ["BR0001"]);
  r = await req("favorites", "GET", undefined, c);
  assert.deepEqual(await r.json(), ["BR0001"]);
  r = await req("places/BR0001");
  assert.equal((await r.json()).place.demo, false);
  r = await req("search", "POST", { q: "경주 도자기" });
  assert.equal((await r.json()).results[0].id, "demo-g2");
  r = await req("me", "DELETE", undefined, c);
  assert.equal(r.status, 200);
  r = await req("favorites", "GET", undefined, c);
  assert.equal(r.status, 401);
});

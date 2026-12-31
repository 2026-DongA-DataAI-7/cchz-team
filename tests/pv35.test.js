import "./fixture-env.js";
import {signupBody} from "./setup.js";
import { account as rootAccount, verifyBody } from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import http from "node:http";
const dir = await mkdtemp(join(tmpdir(), "nadeuri-test-"));
process.env.TAG_STORE_PATH = join(dir, "tags.json");
const { createServer } = await import("../apps/api/src/server.js");
const listen = (server) => new Promise((r) => server.listen(0, "127.0.0.1", r));
test("tag registry: admin authorization, group sharing, assignment, rename, soft delete, restored saved preference and links", async (t) => {
  const server = createServer();
  await listen(server);
  t.after(async () => {
    server.close();
    await rm(dir, { recursive: true, force: true });
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api/";
  async function request(path, b, headers = {}, status = 200) {
    const r = await fetch(base + path, {
      method: b === undefined ? "GET" : "POST",
      headers: {
        ...headers,
        ...(b === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: b === undefined ? undefined : JSON.stringify(path==="register"?await signupBody(base,b):b),
    });
    const j = await r.json();
    assert.equal(r.status, status, JSON.stringify(j));
    return { j, cookie: r.headers.get("set-cookie")?.split(";")[0] };
  }
  await request("admin/tags", undefined, {}, 403);
  await request("admin/login", { key: "wrong" }, {}, 403);
  const admin = { Cookie: (await request("login", rootAccount)).cookie };
  let d = (await request("admin/tags", undefined, admin)).j;
  const change = async (b) => {
    d = (await request("admin/tags", { revision: d.revision, ...b }, admin)).j;
    return d;
  };
  await change({ action: "group", name: "제작기법" });
  const gid = d.groups.at(-1).id;
  await change({
    action: "save",
    name: "테스트물레",
    groups: [2, 6, gid],
    translations: { en: "Test wheel", ja: "テストろくろ" },
    aliases: [],
  });
  const id = d.tags.at(-1).id;
  await change({ action: "assign", id, placeId: "demo-g2", on: true });
  assert.ok((await request("status")).j.tags.includes("테스트물레"));
  assert.ok(
    (await request("places/demo-g2")).j.place.tags.includes("테스트물레"),
  );
  assert.equal(
    (await request("search", { tags: ["테스트물레"] })).j.results[0].id,
    "demo-g2",
  );
  const signup = await request(
    "register",
    {
      terms: true,
      privacy: true,
      id: "pv35tester",
      nickname: "Tester",
      password: "testpass123",
      email: "pv35@example.test",
    },
    {},
    201,
  );
  await request("verify", verifyBody(signup.j, "testpass123"));
  const login = await request("login", {
      id: "pv35tester",
      password: "testpass123",
    }),
    user = { Cookie: login.cookie };
  await request(
    "preferences",
    { tags: ["테스트물레", "도자기"] },
    user,
  );
  await change({
    action: "save",
    id,
    name: "테스트물레수정",
    groups: [2, 6, gid],
    translations: { en: "Test wheel", ja: "テストろくろ" },
    aliases: [],
  });
  assert.ok(
    (await request("preferences", undefined, user)).j.tags.includes(
      "테스트물레수정",
    ),
  );
  await change({ action: "toggle", id, active: false });
  assert.ok(!(await request("status")).j.tags.includes("테스트물레수정"));
  assert.ok(
    !(await request("places/demo-g2")).j.place.tags.includes("테스트물레수정"),
  );
  assert.equal(
    (await request("search", { tags: ["테스트물레수정"] })).j.results.length,
    0,
  );
  assert.deepEqual((await request("preferences", undefined, user)).j.tags, [
    "도자기",
  ]);
  await request("preferences", { tags: ["도자기"] }, user);
  await change({ action: "toggle", id, active: true });
  assert.ok(
    (await request("preferences", undefined, user)).j.tags.includes(
      "테스트물레수정",
    ),
  );
  assert.ok(
    (await request("places/demo-g2")).j.place.tags.includes("테스트물레수정"),
  );
  const saved = JSON.parse(await readFile(process.env.TAG_STORE_PATH, "utf8"));
  assert.equal(saved.tags.find((t) => t.id === id).active, true);
  assert.equal(saved.tags.find((t) => t.id === id).groups.length, 3);
  await change({
    action: "question",
    category: "공방",
    lang: "ko",
    text: "물레를 체험하고 싶어",
  });
  assert.ok(
    (await request("tags")).j.questions.some(
      (q) => q.text === "물레를 체험하고 싶어",
    ),
  );
});
test("assistant streaming: actual backend resource IDs, dates, slots, local model protocol, and fallback", async (t) => {
  const embedding = http.createServer(async (req, res) => {
    let raw = "";
    for await (const x of req) raw += x;
    const b = JSON.parse(raw);
    assert.equal(req.url,"/api/bge/search");
    assert.ok(b.query && b.k===5 && !("candidates" in b));
    res.writeHead(200,{"Content-Type":"application/json"});
    res.end(JSON.stringify({results:[{content_id:1,service_id:"demo-g2",score:.9}]}));
  });
  await listen(embedding);
  process.env.EMBEDDING_API_URL = "http://127.0.0.1:" + embedding.address().port;
  const server = createServer();
  await listen(server);
  t.after(() => {
    server.close();
    embedding.close();
  });
  const date = new Date(Date.now() + 86400000).toLocaleDateString("sv-SE", {
    timeZone: "Asia/Seoul",
  });
  async function ask(b) {
    const r = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/assistant",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(b),
      },
    );
    assert.equal(r.status, 200);
    return (await r.text()).trim().split("\n").map(JSON.parse);
  }
  let a = await ask({ q: "경주 도자기 " + date + " 두 명 예약 가능" }),
    r = a.find((x) => x.type === "resources");
  assert.equal(r.items[0].id, "demo-g2");
  assert.equal(r.booking.quantity, 2);
  assert.equal(r.booking.date, date);
  assert.ok(r.items[0].slots.length);
  assert.ok(a.some((x) => x.type === "chunk"));
  assert.equal(a.at(-1).mode, "embedding");
  a = await ask({
    q: "13:00에 두 명 예약해 줘",
    context: { placeId: "demo-g2", date, quantity: 2 },
  });
  r = a.find((x) => x.type === "resources");
  assert.equal(r.items[0].id, "demo-g2");
  assert.equal(r.booking.time, "13:00");
  process.env.EMBEDDING_API_URL = "http://127.0.0.1:1";
  a = await ask({ q: "경주 도자기" });
  assert.ok(a.some((x) => x.type === "fallback"));
  assert.equal(a.at(-1).mode, "fallback");
});

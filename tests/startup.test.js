import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { startLocal } from "../apps/api/src/server.js";

test("startup detects occupied port and finds a free one, serves page and API", async () => {
  const occupied = http.createServer((req, res) => res.end("occupied"));
  await new Promise((ok, no) => {
    occupied.once("error", no);
    occupied.listen(0, "127.0.0.1", ok);
  });
  const port = occupied.address().port;
  let running;
  try {
    await assert.rejects(startLocal({ port }), { code: "EADDRINUSE" });
    running = await startLocal({ port, autoPort: true, maxAttempts: 21 });
    assert.ok(running.port > port);
    const base = `http://127.0.0.1:${running.port}`;
    const r = await fetch(base + "/");
    assert.equal(r.status, 200);
    assert.match(await r.text(), /id="root"/);
    const info = await fetch(base + "/api/status");
    assert.equal(info.status, 200);
    assert.equal((await info.json()).count, 73);
    for (const path of [
      "/src/app/main.js",
      "/src/shared/styles.css",
      "/vendor/react.production.min.js",
      "/vendor/react-dom.production.min.js",
      "/api/catalogue",
      "/api/tags",
    ]) {
      const r = await fetch(base + path);
      assert.equal(r.status, 200, path);
      await r.arrayBuffer();
    }
    await assert.rejects(startLocal({ port: 0 }), /PORT/);
  } finally {
    if (running) await new Promise((ok) => running.server.close(ok));
    await new Promise((ok) => occupied.close(ok));
  }
});

test("Windows가 예약한 포트(EACCES)는 건너뛰고 다음 포트로 켠다", async (t) => {
  const listen = http.Server.prototype.listen;
  let refused = 0;
  // 첫 포트만 예약된 포트처럼 거절한다.
  t.mock.method(http.Server.prototype, "listen", function (...args) {
    if (refused++) return listen.apply(this, args);
    queueMicrotask(() => this.emit("error", Object.assign(Error("permission denied"), { code: "EACCES" })));
    return this;
  });
  const free = http.createServer();
  await new Promise((ok) => listen.call(free, 0, "127.0.0.1", ok));
  const port = free.address().port;
  await new Promise((ok) => free.close(ok));
  refused = 0;
  await assert.rejects(startLocal({ port }), { code: "EACCES" });
  refused = 0;
  const running = await startLocal({ port, autoPort: true });
  t.after(() => running.server.close());
  assert.equal(running.port, port + 1);
});

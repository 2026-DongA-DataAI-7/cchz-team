import "./fixture-env.js";
import {signupBody} from "./setup.js";
import { account, verifyBody } from "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { join, dirname } from "node:path";
process.env.TAG_STORE_PATH = join(
  dirname(process.env.ADMIN_CREDENTIAL_FILE),
  "tags.json",
);
delete process.env.NTS_SERVICE_KEY;
const { createServer } = await import("../apps/api/src/server.js");
const { checkNts } = await import("../apps/api/src/modules/partners/nts.js");
const { search } = await import("../apps/api/src/modules/search/index.js");
const { review, summary, visible } =
  await import("../apps/api/src/modules/reviews/index.js");
test("NTS validation + status, encoded key, fail closed on error", async () => {
  const biz = {
      number: "1234567890",
      company: "로컬",
      representative: "테스트",
      opened: "2020-01-02",
    },
    calls = [];
  const mock = async (url, opt) => {
    calls.push(url.pathname.split("/").pop());
    assert.equal(url.searchParams.get("serviceKey"), "abc+/=");
    const body = JSON.parse(opt.body);
    if (calls.length === 1)
      assert.deepEqual(body.businesses[0], {
        b_no: biz.number,
        b_nm: biz.company,
        p_nm: biz.representative,
        start_dt: "20200102",
      });
    else assert.deepEqual(body.b_no, [biz.number]);
    return {
      ok: true,
      json: async () => ({
        status_code: "OK",
        data: [{ b_no: biz.number, valid: "01", b_stt_cd: "01" }],
      }),
    };
  };
  const result = await checkNts(biz, mock, "abc%2B%2F%3D");
  assert.equal(result.matches, true);
  assert.equal(result.code, "01");
  assert.deepEqual(calls, ["validate", "status"]);
  await assert.rejects(
    checkNts(biz, async () => ({ ok: false }), "fake"),
    /조회/,
  );
});
test("regional aliases and homonyms constrain search", async () => {
  for (const [q, region] of Object.entries({
    "경주 도자기": "경주",
    "전남 전통음식": "전남",
    "전주 한옥": "전주",
    "부산 전통주": "부산",
    "부산 중구": "부산 중구",
    "경기도 광주시": "경기 광주시",
  })) {
    const r = await search({ q });
    assert.equal(r.conditions.region, region);
    assert.ok(
      r.results.every(
        (x) => x.region === region || x.regionKeys.includes(region),
      ),
    );
  }
  assert.equal(
    (await search({ q: "중구" })).conditions.needsConfirmation,
    true,
  );
});
test("one review per visit or completed transaction, immutable proof, exact aggregate, unique report", () => {
  const p = { id: "test-r", name: "공방" },
    u = { id: "u", role: "member", phoneVerified:true,nickname: "봄", tag: "0001" },
    b = { action: "save", score: 4, text: "후기 장소를 둘러보고 남기는 이용 후기입니다." },
    transactions = ["reservation", "order"].map((kind) => ({
      id: kind,
      kind,
      status: "completed",
      placeId: p.id,
    }));
  const save = (body) => review(u, { ...b, ...body }, p, transactions);
  save({});
  assert.throws(() => save({}), /일반 방문/);
  assert.throws(() => save({ recordId: "bogus" }), /완료된/);
  for (const r of transactions) {
    save({ recordId: r.id, score: 5 });
    assert.throws(() => save({ recordId: r.id }), /이미/);
  }
  const rows = visible(p.id, u);
  assert.deepEqual(
    rows.map((x) => x.kind),
    ["구매 인증", "예약 인증", "일반 방문"],
  );
  assert.equal(summary(p.id).mean, 14 / 3);
  const report = () =>
    review(
      { id: "v", role: "member" },
      { action: "report", id: rows[0].id, reason: "신고" },
      p,
      [],
    );
  report();
  assert.throws(report, /이미 신고/);
  assert.throws(
    () => save({ id: rows[0].id, images: Array(6).fill("") }),
    /5장/,
  );
});
test("signup, publish without offers, assign, unlink, restore, update address, suspend, restore and preserve feedback", async (t) => {
  const server = createServer();
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => server.close());
  async function req(path, body, cookie = "", status = 200) {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/" + path,
      {
        method: body ? "POST" : "GET",
        headers: { cookie, "content-type": "application/json" },
        body: body ? JSON.stringify(path==="register"?await signupBody("http://127.0.0.1:"+server.address().port+"/api/",body):body) : undefined,
      },
    );
    const r = await res.json();
    assert.equal(res.status, status, path + " " + (r.error || ""));
    return path === "login" ? res.headers.get("set-cookie").split(";")[0] : r;
  }
  const admin = await req("login", account);
  const d = {
    id: "shop39",
    email: "test+shop@naver.com",
    terms: true,
    privacy: true,
    nickname: "달",
    password: "testpw123",
    number: "1112233333",
    opened: "2021-01-01",
    address: "전라남도 순천시",
    kind: "partner",
    sector: "공방",
    company: "공방",
    representative: "예시",
  };
  const r = await req("register", d, "", 201);
  assert.match(
    (await req("register", { ...d, id: "other39" }, "", 409)).error,
    /이메일/,
  );
  assert.match(
    (
      await req(
        "register",
        { ...d, id: "other39", email: "test@gmail.com" },
        "",
        409,
      )
    ).error,
    /등록번호/,
  );
  await req("verify", verifyBody(r, d.password));
  await req("admin/decision", { id: r.request, action: "approve" }, admin);
  const c = await req("login", { ...d, area: "partner" });
  assert.equal((await req("partner/overview", null, c)).biz.number, d.number);
  const entry = await req(
    "partner/entry",
    {
      category: "공방",
      region: "순천",
      address: d.address,
      name: "신규 공방",
      description: "소개",
      tags: ["도자기"],
      submit: true,
      products: [{ title: "작은 접시", type: "상품", price: 7000 }],
    },
    c,
  );
  const id = entry.id,
    path = "places/" + id;
  await req(path, null, "", 404);
  await req("admin/publish", { owner: r.request, review: entry.reviewId, approve: true }, admin);
  const detail = await req(path);
  assert.equal(detail.offer, null);
  assert.equal(detail.place.products[0].price, 7000);
  assert.ok(
    (await search({ q: "순천 공방" })).results.some((p) => p.id === id),
  );
  let data = await req("admin/tags", null, admin);
  for (const [name, on] of [
    ["도자기", false],
    ["도자기", true],
    ["한옥", true],
  ]) {
    data = await req(
      "admin/tags",
      {
        action: "assign",
        placeId: id,
        id: data.tags.find((t) => t.name === name).id,
        on,
        revision: data.revision,
      },
      admin,
    );
    assert.equal((await req(path)).place.tags.includes(name), on);
  }
  const save = (b) =>
    req(
      "admin/quality",
      {
        ...detail.place,
        operation: "정상 영업",
        reason: "테스트",
        address: "경상북도 경주시",
        ...b,
      },
      admin,
    );
  await save({});
  assert.deepEqual((await req(path)).place.regionTags, ["경상북도", "경주시"]);
  const user = {
    id: "member39",
    nickname: "회원",
    email: "sample@domain.co.kr",
    terms: true,
    privacy: true,
    password: d.password,
  };
  await req(
    "verify",
    verifyBody(await req("register", user, "", 201), user.password),
  );
  const member = await req("login", user);
  await req(
    "reviews",
    { place: id, action: "save", score: 4, text: "테스트 장소를 둘러보고 남기는 이용 후기입니다." },
    member,
  );
  await save({ suspended: true });
  await req(path, null, "", 404);
  assert.ok(
    !(await search({ q: "경주 도자기" })).results.some((x) => x.id === id),
  );
  await save({ suspended: false });
  assert.equal((await req(path)).place.rating.mean, 4);
});

import "./fixture-env.js";
import "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
  ordered,
  sorting,
  edit,
  defaults,
  activePage,
} from "../apps/web/src/features/search/model.js";
import { recommendations } from "../apps/web/src/features/search/banners/data.js";
import { search } from "../apps/api/src/modules/search/index.js";
import { offerFor } from "../apps/api/src/modules/reservation/index.js";
import {
  overlay,
  revise,
  reconcile,
} from "../apps/api/src/modules/content/quality.js";
test("sort all before slicing, stable ties, distinguish free and unknown", () => {
  const a = [
    { rating: { count: 0, mean: null } },
    { price: 200, rating: { count: 2, mean: 4.432 } },
    { displayPrice: 0, rating: { count: 20, mean: 4.431 } },
    { price: 200, rating: { count: 1, mean: 4 } },
  ];
  const order = (i) => ordered(a, sorting[i]).map((x) => a.indexOf(x));
  assert.deepEqual(order(1), [1, 2, 3, 0]);
  assert.deepEqual(order(2), [2, 1, 3, 0]);
  assert.deepEqual(order(3), [2, 1, 3, 0]);
  assert.deepEqual(order(4), [1, 3, 2, 0]);
  assert.deepEqual(order(0), [0, 1, 2, 3]);
  const list = Array.from({ length: 24 }, (_, i) => ({ price: i }));
  assert.equal(ordered(list, sorting[4])[0].price, 23);
});
test("origin and manual choices supersede inferred filters", async () => {
  assert.equal(activePage({ page: "search" }), "explore");
  assert.equal(activePage({ page: "search", origin: "taste" }), "taste");
  const q = "경주 도자기 공방";
  const { conditions: c } = await search({ q });
  assert.equal(c.region, "경주");
  assert.equal(c.category, "공방");
  const r = await search({ ...defaults(), q, manual: true, region: "부산" });
  assert.equal(r.conditions.region, "부산");
  assert.deepEqual(r.conditions.tags, []);
  assert.equal(r.conditions.category, "전체");
  const s = {
    ...c,
    draft: "작성 중",
    items: [{ group: "숙소", tags: ["한옥"] }],
  };
  const next = { ...s, ...edit(s, "category", "숙소") };
  assert.equal(next.region, "경주");
  assert.deepEqual(next.tags, []);
  assert.equal(next.draft, "작성 중");
});
test("booking methods and suggestions respect current listings", async () => {
  for (const visit of ["나들이 예약", "외부 사전 예약"]) {
    const { results } = await search({ visit });
    assert.ok(results.length);
    assert.ok(
      results.every((x) => !!offerFor(x) === (visit === "나들이 예약")),
    );
  }
  const r = await search({ q: "경주 도자기" });
  const b = recommendations({
    region: "경주",
    results: r,
    items: (await search({})).results,
  });
  assert.ok(b.stops.length >= 2);
  assert.ok(b.stops.every((x) => x.regionKeys.includes("경주")));
  assert.deepEqual(recommendations({ results: { results: [] } }), {});
});
test("new partner hours supersede old hours while retaining moderation and unrelated edits", async () => {
  const x = {
    id: "sample-391",
    address: "경주",
    name: "공방",
    description: "등록",
    hours: "10-16",
  };
  await revise({ loginId: "test" }, x, {
    ...x,
    operation: "휴업",
    suspended: true,
    reason: "점검",
    description: "관리자",
    hours: "10-17",
  });
  const n = { ...x, hours: "09-18" };
  reconcile(x, n);
  const result = overlay(n);
  assert.equal(result.description, "관리자");
  assert.equal(result.hours, "09-18");
  assert.equal(result.operation, "휴업");
  assert.equal(result.suspended, true);
});

import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
  linkedTrips,
  bookingPlan,
  durations,
} from "../apps/web/src/features/booking/recommend.js";
const base = {
  id: "studio",
  tags: ["공예"],
  region: "경주",
  regionIds: ["R/경북", "R/경북/경주시"],
  group: "액티비티",
};
const make = (id, group, extra = {}) => ({
  ...base,
  id,
  group,
  tags: [],
  ...extra,
});
const list = [
  base,
  make("s", "관광지"),
  make("h", "숙소"),
  make("f", "음식"),
  make("gift", "굿즈"),
  make("work", "액티비티"),
  make("more", "관광지"),
];
const booking = { date: "2027-04-10", time: "15:00", quantity: 2 };
test("suggestions avoid false social proof, suspended items, self and duplicates", () => {
  const { sections, local } = linkedTrips(
    base,
    [
      ...list,
      make("x", "관광지", { operation: "휴업" }),
      make("y", "공방", { suspended: true, tags: ["공예"] }),
    ],
    {},
    [{ source: "demo", otherUsers: 12, id: "work" }],
  );
  assert.ok(!sections.some((x) => x.title === "함께 예약한 체험"));
  const ids = sections.flatMap((x) => x.rows.map((r) => r.id));
  assert.equal(ids.length, new Set(ids).size);
  assert.deepEqual(
    ids.sort(),
    list
      .slice(1)
      .map((x) => x.id)
      .sort(),
  );
  assert.equal(local.length, list.length - 1);
});
test("region IDs, optional coordinates and server tag ranking", () => {
  const pool = [
    make("a", "음식", { lat: 36, lng: 129 }),
    make("b", "음식", { lat: 35.1, lng: 129 }),
    make("c", "음식", { regionIds: ["R/경북", "R/경북/다른시"] }),
  ];
  const result = linkedTrips({ ...base, lat: 35, lng: 129 }, pool);
  assert.deepEqual(
    result.local.map((x) => x.id),
    ["b", "a"],
  );
  assert.equal(
    linkedTrips(
      base,
      pool,
      {},
      [],
      [{ id: "c", relatedTags: ["한지"] }],
    ).sections.at(-1).rows[0].id,
    "c",
  );
});
test("planning keeps the booked day, party, no duplicate or invented stops", () => {
  for (const duration of durations) {
    const x = bookingPlan(booking, base, list, duration);
    assert.equal(
      x.days.length,
      { 반나절: 1, 당일치기: 1, "1박 2일": 2, "2박 3일": 3 }[duration],
    );
    assert.equal(x.start, booking.date);
    assert.equal(x.party, 2);
    assert.ok(x.days[0].includes(base.id));
    assert.equal(x.days.flat().filter((x) => x === base.id).length, 1);
    assert.ok(!x.days.flat().includes("gift"));
    assert.equal(x.days.flat().includes("h"), x.days.length > 1);
  }
  assert.deepEqual(bookingPlan(booking, base, [], "2박 3일").days, [
    [base.id],
    [],
    [],
  ]);
});
test("merge into correct trip day without changing original plan", () => {
  const old = {
    region: "경주",
    start: "2027-04-09",
    days: [["s"], ["f"]],
    length: "1박 2일",
    party: 3,
  };
  const result = bookingPlan(booking, base, list, null, old);
  assert.equal(result.day, 1);
  assert.deepEqual(result.days, [["s"], ["f", "studio"]]);
  assert.deepEqual(
    bookingPlan(booking, base, list, null, result).days,
    result.days,
  );
  assert.equal(old.days[1].length, 1);
});

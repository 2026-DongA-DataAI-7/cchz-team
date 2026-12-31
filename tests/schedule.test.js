import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
  adjust,
  configure,
  partnerDay,
  slots,
} from "../apps/api/src/modules/reservation/index.js";

test("Adding 11:00 retains nine blocked seats and protects occupied slots", async () => {
  const id = "demo-g2";
  const date = "2099-12-11";
  const initial = await partnerDay(id, date);
  await adjust(id, { date, time: "10:00", action: "block", quantity: 9 });
  const settings = {
    ...initial.offer,
    minMinutes: 40,
    maxMinutes: 50,
    prepMinutes: 10,
    times: ["10:00", "11:00", "13:00", "15:00"],
  };
  await configure(id, settings);
  const day = await partnerDay(id, date);
  assert.deepEqual(
    day.slots.map((x) => x.remaining),
    [1, 10, 10, 10],
  );
  assert.deepEqual(day.slots, await slots(id, date));
  await assert.rejects(configure(id, { ...settings, capacity: 8 }));
  await assert.rejects(
    configure(id, { ...settings, times: settings.times.slice(1) }),
  );
  assert.deepEqual(await slots(id, date), day.slots);
});

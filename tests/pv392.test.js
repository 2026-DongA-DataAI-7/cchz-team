import "./fixture-env.js";
import test from "node:test";
import assert from "node:assert/strict";
import { visits, resolvePlaces } from "../apps/web/src/features/memberModel.js";
import { t, setLocale } from "../apps/web/src/shared/locale.js";
test("overview uses Seoul local time, confirmed visits and no orders", () => {
  const r = {
    date: "2026-12-16",
    time: "00:02",
    status: "confirmed",
    kind: "reservation",
  };
  const rows = [
    { ...r, time: "15:00" },
    r,
    { ...r, time: "00:00" },
    { ...r, status: "cancelled" },
    { ...r, kind: "order" },
    { ...r, status: "completed" },
  ];
  const x = visits(rows, new Date("2026-12-15T15:01:00Z"));
  assert.equal(x.bookings.length, 5);
  assert.deepEqual(
    x.upcoming.map((x) => x.time),
    ["00:02", "15:00"],
  );
  assert.equal(visits([]).upcoming.length, 0);
});
test("member links follow saved order, ignore hidden content and duplicates", () => {
  const a = { id: "a" },
    b = { id: "b" };
  assert.deepEqual(resolvePlaces(["b", "x", "a", "b"], [a, b]), [b, a]);
});
test("switch languages for navigation, banner, summary and ratings", () => {
  globalThis.document = { documentElement: {} };
  try {
    for (const lang of ["en", "ja"]) {
      setLocale(lang, "KRW");
      for (const key of [
        "액티비티",
        "마이페이지",
        "가격 낮은 순",
        "태그 더보기 (40)",
        "경주 여행 코스",
        "경주 흙과 물레 공방",
        " · 리뷰 1,200+개",
        "1명",
        "시연용 참고 이미지 · 5장",
        "예약·구매 내역",
        "나의 관심 태그",
        "10:00 · 예약 확정",
        "전주 (시연용)",
      ]) {
        assert.doesNotMatch(t(key), /[가-힣]/, lang + " " + key);
      }
    }
    setLocale("ko", "KRW");
    assert.equal(t("1명"), "1명");
  } finally {
    delete globalThis.document;
  }
});

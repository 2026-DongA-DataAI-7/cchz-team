// 정리하면서 한곳으로 모은 도우미와 새로 채운 번역을 지킨다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { addDays, koreanMoment, todayInKorea } from "../apps/web/src/shared/koreanDate.js";
import { isWide } from "../apps/web/src/shared/regions.js";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const files = (dir) => readdirSync(new URL("../" + dir, import.meta.url), { recursive: true }).filter((x) => x.endsWith(".js")).map((x) => dir + "/" + x.replaceAll("\\", "/"));

test("한국 날짜 계산은 달과 해를 넘기고 읽을 수 없는 날짜는 비운다", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2027-03-01", -1), "2027-02-28");
  assert.equal(addDays("날짜 없음", 1), "");
  // 협정 세계시 15시는 한국의 다음 날 0시다.
  assert.equal(todayInKorea(Date.parse("2026-12-31T14:59:59Z")), "2026-12-31");
  assert.equal(todayInKorea(Date.parse("2026-12-31T15:00:00Z")), "2027-01-01");
  assert.deepEqual(koreanMoment(new Date("2026-12-31T15:05:00Z")), { date: "2027-01-01", time: "00:05" });
});

test("도 단위와 도시 단위 지역을 한곳에서 나눈다", () => {
  for (const x of ["경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"]) assert.equal(isWide(x), true, x);
  for (const x of ["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "전체", ""]) assert.equal(isWide(x), false, x);
});

test("날짜 계산과 도 단위 목록을 다시 따로 적지 않는다", () => {
  const all = [...files("apps/api/src"), ...files("apps/web/src")];
  const wide = all.filter((x) => /"경기",\s*"강원",\s*"충북"/.test(read(x)) && /\.includes\(|new Set/.test(read(x)) && !x.endsWith("shared/regions.js"));
  assert.deepEqual(wide, []);
  const today = all.filter((x) => !x.endsWith("shared/koreanDate.js") && /(?:const|function) (?:todayInKorea|tomorrowInKorea|addDays)\b/.test(read(x)));
  assert.deepEqual(today, []);
});

test("영어와 일본어 화면에 남아 있던 한국어 문구를 번역한다", async () => {
  globalThis.document ??= { documentElement: {}, title: "" };
  const { t, setLocale } = await import("../apps/web/src/shared/locale.js");
  const lines = ["3박 4일", "연박", "지도", "숙박 기간", "출발 위치 포함", "좌표 확인 3/5곳", "검색 결과 397곳",
    "지도 표시 12곳 · 위치 미확인 3곳", "이 지도 영역에서 다시 검색", "저장됨", "즐겨찾기", "가격 미확인", " · 1.2km (직선)",
    " · 직선 850m", "기준 위치에서 직선 1.2km", "알림 3", "알림 99+", "알림 바로가기 · 읽지 않은 알림 3개",
    "주변 장소 추천 · 위치 설정", "예: 내 주변 5km 이내 도자기 공방 추천해줘.", "진행 중인 예약이 없어요.",
    "줄어드는 일차의 장소를 마지막 일차에 옮길까요? 기존 장소는 삭제되지 않습니다."];
  try {
    for (const l of ["en", "ja"]) {
      setLocale(l);
      for (const x of lines) assert.doesNotMatch(t(x), /[가-힣]/, l + " " + x);
      // 장소 이름은 옮기지 않는다.
      assert.match(t("신라고택 주소 확인"), /신라고택/);
      assert.doesNotMatch(t("신라고택 주소 확인"), /주소/);
    }
  } finally { setLocale("ko"); }
  for (const x of lines) assert.equal(t(x), x);
});

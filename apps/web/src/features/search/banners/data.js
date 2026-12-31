import { isPaused, pictured } from "../../../shared/placePolicy.js";
import { heldOn, isEnded, todayInKorea } from "../../../shared/festival.js";
import { isWide } from "../../../shared/regions.js";
import { tomorrowInKorea } from "../../../shared/koreanDate.js";
// Editorial links only. No invented events, venues or reviews.
export const themes = [
  {
    months: [12, 1, 2],
    label: "겨울 실내 여행",
    title: "손으로 만드는 공예",
    category: "공방",
    image: "hero",
  },
  {
    months: [3, 4, 5, 9, 10, 11],
    label: "계절 산책",
    title: "천천히 걷는 여행",
    category: "관광지",
    image: "hero",
  },
  {
    months: [6, 7, 8],
    label: "여름 여행",
    title: "한옥에서 쉬어가기",
    category: "숙소",
    image: "hero",
  },
  {
    label: "전통주 여행",
    title: "지역 양조장 둘러보기",
    category: "전통주",
    image: "hero",
  },
  {
    label: "공예 여행",
    title: "공방 둘러보기",
    category: "공방",
    image: "hero",
  },
  {
    label: "한옥 여행",
    title: "머물 곳 둘러보기",
    category: "숙소",
    image: "hero",
  },
];
export function recommendations(s) {
  // 담은 코스는 내일 일정이 된다. 축제는 오늘 열려 있고 내일도 여는 곳만 넣는다.
  const days = [todayInKorea(), tomorrowInKorea()];
  const open = (p) => !isPaused(p) && !isEnded(p) && days.every((day) => heldOn(p.event, day));
  const rows = s.results?.results || [];
  if (!rows.length || s.results.conditions.needsConfirmation) return {};
  const allowed = pictured(s.items.filter(
    (p) =>
      open(p) &&
      (s.region === "전체" ||
        p.region === s.region ||
        p.regionKeys.includes(s.region)),
  ));
  const shown = new Set(allowed.map((p) => p.id));
  const month = new Date().getMonth() + 1;
  const theme = themes.find(
    (t) =>
      (!t.months || t.months.includes(month)) &&
      allowed.some(
        (p) => p.category === t.category || p.group === t.category,
      ) &&
      !rows.every((x) => x.category === t.category || x.group === t.category),
  );
  // A province alone is too broad for a short course. Prefer matching city IDs.
  let course;
  for (const first of rows) {
    if (
      !shown.has(first.id) ||
      !first.regionIds?.length ||
      (first.regionIds.length === 1 &&
        isWide(first.region)) ||
      first.group === "숙소"
    )
      continue;
    const same = allowed.filter(
      (x) =>
        x.regionIds.at(-1) === first.regionIds.at(-1) &&
        x.id !== first.id &&
        x.group !== "숙소",
    );
    if (!same.length) continue;
    const rest = same.filter((x) => x.group !== first.group);
    const stops = [
      first,
      ...rest,
      ...same.filter((x) => x.group === first.group),
    ].slice(0, 4);
    const region =
      first.regionTags.length > 1
        ? first.regionTags.at(-1).replace(/[시군]$/, "")
        : first.region;
    if (!course || stops.length > course.stops.length)
      course = { theme, region, stops };
    if (stops.length >= 4) break;
  }
  return course || { theme };
}

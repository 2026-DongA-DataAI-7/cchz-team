import { canRecommend, pictured } from "../../shared/placePolicy.js";
import {parentOf} from "../../shared/categories.js";
import {course} from "../course.js";
// Inputs come from the public catalogue, already filtered by the central tag registry.
// Verified associations must come from a future server-side aggregate, never from simulation records.
import { likeness } from "../../shared/likeness.js";
import { memoLast } from "../../shared/memo.js";
import { todayInKorea } from "../../shared/koreanDate.js";
import { distance } from "../../shared/geo.js";
import { isWide } from "../../shared/regions.js";
export const durations = ["반나절", "당일치기", "1박 2일", "2박 3일"];
function sameArea(a, b) {
  const left = a.regionIds?.at(-1),
    right = b.regionIds?.at(-1);
  if (left && right)
    return (
      left === right &&
      (a.regionIds.length > 1 ||
        !isWide(a.region))
    );
  return (
    !!a.region &&
    a.region !== "전체" &&
    a.region === b.region &&
    !isWide(a.region)
  );
}
export function linkedTrips(
  base,
  items,
  prefs = {},
  associations = [],
  searchRows = [],
) {
  // Retain the central search rank (tag matches, related tags and TF-IDF) within each group.
  const known = likeness(items),
    toBase = known.toPlace(base.id),
    toTaste = known.toTags(prefs.enabled ? prefs.tags : []);
  const similarity = (p) => toBase(p.id) + toTaste(p.id);
  const priority = new Map(
    searchRows
      .filter((x) => x.matchedTags?.length || x.relatedTags?.length)
      .map((x, i) => [x.id, searchRows.length - i]),
  );
  const seen = new Set([base.id]),
    interest = new Set([
      ...(base.tags || []),
      ...(prefs.enabled ? prefs.tags || [] : []),
    ]);
  const ranked = pictured(items
    .filter(
      (x) =>
        !seen.has(x.id) &&
        canRecommend(x),
    )
    .map((p) => ({
      p,
      group: parentOf(p.group||p.category),
      near: sameArea(base, p),
      priority: (priority.get(p.id) || 0) + similarity(p),
      match: (p.tags || []).filter((tag) => interest.has(tag)).length,
      d: distance(base, p) ?? Infinity,
    }))
    .sort(
      (a, b) =>
        b.priority - a.priority ||
        b.match - a.match ||
        a.d - b.d ||
        (b.p.rating?.mean != null && a.p.rating?.mean != null
          ? b.p.rating.mean - a.p.rating.mean
          : 0),
    ), { of: (x) => x.p, by: (x) => x.near + x.group });
  const local = ranked.filter((x) => x.near);
  const sections = [];
  function section(title, list, max = 3) {
    const rows = [];
    for (const x of list) {
      if (x && !seen.has(x.p.id)) {
        rows.push(x.p);
        seen.add(x.p.id);
      }
      if (rows.length === max) break;
    }
    if (rows.length) sections.push({ title, rows });
  }
  section(
    "함께 예약한 체험",
    associations
      .filter((x) => x.source === "verified" && x.otherUsers > 0)
      .map((a) => ranked.find((x) => x.p.id === a.id)),
  );
  const nearest = local
    .filter((x) => Number.isFinite(x.d) && x.d <= 5000)
    .sort((a, b) => a.d - b.d);
  section("이 체험과 함께 즐기기 좋은 곳", [
    local.find((x) => x.group === "액티비티"),
    local.find((x) => x.group === "음식"),
    local.find((x) => x.group === "관광지"),
  ]);
  section(
    "주변 여행지도 함께 둘러보세요",
    ["관광지", "음식", "숙소"].flatMap((g) =>
      nearest.filter((x) => x.group === g && !seen.has(x.p.id)).slice(0, 2),
    ),
    6,
  );
  section(
    "같은 지역에서 더 둘러보기",
    local.filter((x) => ["관광지", "음식", "숙소"].includes(x.group)),
    6,
  );
  section(
    "관련 스토어",
    ranked.filter(
      (x) => x.group === "스토어" && (x.near || x.match || x.priority),
    ),
  );
  section(
    "취향이 비슷한 콘텐츠",
    ranked.filter((x) => x.group !== "스토어" && (x.priority || x.match)),
  );
  return { sections, local: local.map((x) => x.p) };
}
// 화면을 다시 그릴 때마다 전체 장소를 다시 견주지 않게 마지막 결과를 기억한다. 날짜가 바뀌면 끝난 축제가 빠진다.
const remembered = memoLast((base, items, prefs) => linkedTrips(base, items, prefs).sections);
export const linkedSections = (base, items, prefs) => remembered(base, items, prefs, todayInKorea());
export function bookingPlan(r, base, local, length, old) {
  const daysCount = [1, 1, 2, 3][durations.indexOf(length)];
  if (
    !length &&
    old?.days?.flat().length &&
    old.region
  ) {
    const i = (Date.parse(r.date) - Date.parse(old.start)) / 86400000;
    if (Number.isInteger(i) && old.days[i]) {
      const days = old.days.map((d) => d.slice());
      if (!days[i].includes(base.id)) days[i].push(base.id);
      return { ...old, region:old.region===base.region||base.regionKeys?.includes(old.region)?old.region:"전체",day: i, days, merge: true };
    }
  }
  const days = Array.from({ length: daysCount || 1 }, () => []);
  days[0].push(base.id);
  let result;
  if (length) {
    const pool=local.filter(x=>x.id!==base.id&&parentOf(x.group)!=="스토어");
    // 예약한 시각은 그대로 두고 그 앞뒤에만 추천을 넣는다.
    result=course({items:[base,...pool],pool,days:days.length,start:r.date,halfDay:length==="반나절",
      keep:[[{id:base.id}]],records:[{...r,placeId:base.id,status:"confirmed"}]});
  }
  return {
    region: base.region,
    start: r.date,
    party: r.quantity,
    length: length || durations[0],
    days: result?.days || days,
    ...(result ? { stopSettings: result.settings, notices: result.notices } : {}),
    day: 0,
  };
}

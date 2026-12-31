import { koreanDate } from "../../shared/koreanDate.js";
// 여행 탐색의 태그 순서. 고른 태그가 고른 순서대로 맨 앞이고, 나머지는 인기순이다. 순위가 없는 태그는 기존 순서로 뒤에 온다.
export const chosen = (all, selected) => selected.map((name) => all.find((t) => t.name === name)).filter(Boolean);
export function byPopularity(all, popular = []) {
  const known = new Map(all.map((t) => [t.id, t])), ranked = popular.map((id) => known.get(id)).filter(Boolean);
  const first = new Set(ranked);
  return [...ranked, ...all.filter((t) => !first.has(t))];
}
// 한 메뉴에서 보여 줄 태그. 인기순이고, 순위가 없으면 장소가 많은 순이다.
// 태그가 많은 메뉴에서만 장소가 적은 태그를 뺀다. 적은 메뉴에서 빼면 고를 태그가 남지 않는다.
export const TOP_TAGS = 30, MIN_PLACES = 3;
export function rankTags(all, counts, popular) {
  const used = all.filter((t) => counts.get(t.name));
  const enough = used.length > TOP_TAGS ? used.filter((t) => counts.get(t.name) >= MIN_PLACES) : used;
  return byPopularity([...enough].sort((a, b) => counts.get(b.name) - counts.get(a.name)), popular).slice(0, TOP_TAGS);
}
// 순위가 낮아 접힌 목록에 못 드는 태그에서 매일 두 개씩 차례로 고른다.
const TURNS = 2;
export function todays(ordered, count, now = Date.now()) {
  const low = ordered.slice(Math.max(0, count - TURNS)), day = Date.parse(koreanDate(now)) / 86400000;
  if (low.length <= TURNS) return low;
  return Array.from({ length: TURNS }, (_, i) => low[(day * TURNS + i) % low.length]);
}
// 접힌 목록. 고른 태그는 자리가 모자라도 모두 보이고, 남은 자리의 끝 두 칸이 오늘의 태그다.
export function collapsed(ordered, selected, count, now) {
  const mine = chosen(ordered, selected), left = Math.max(0, count - mine.length);
  const turn = ordered.length > count ? todays(ordered, count, now).filter((t) => !mine.includes(t)).slice(0, left) : [];
  const rest = ordered.filter((t) => !mine.includes(t) && !turn.includes(t)).slice(0, left - turn.length);
  return [...mine, ...rest, ...turn];
}

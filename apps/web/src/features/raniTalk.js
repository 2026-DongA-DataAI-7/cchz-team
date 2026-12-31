// 답 아래에서 라니가 하는 말과 이어서 물을 버튼.
// 좁히기는 질문을 그대로 두고 조건만 더하고, 나머지는 장소 목록에 답할 곳이 있을 때만 만든다.
import { escapeRegExp } from "../shared/searchText.js";
import { language, t } from "../shared/locale.js";
import { displayKey, matchesCategory } from "../shared/categories.js";
import { canRecommend } from "../shared/placePolicy.js";
import { provinces } from "../shared/regions.js";
import { durations } from "./planModel.js";

export const ANY = "등록된 전통문화 콘텐츠 추천해 줘";
// 일정을 되물을 때 고르게 하는 기간. 일정 화면과 같은 목록이고 서버(plans/index.js)가 읽는 말 그대로다. 연박은 2박 3일로 묻는다.
export const TRIP_LENGTHS = Object.keys(durations).map((x) => (x === "연박" ? "2박 3일" : x));
const areaName = (value) => value.split(" ").map((x, i) => (i ? x : t(x))).join(" ");
const isIn = (p, region) => p.region === region || !!p.regionKeys?.includes(region);
const fill = (text, region) => t(text).replace("{지역}", t(region));

// 장소 목록이나 언어가 바뀔 때만 지역 이름을 다시 모은다.
let known = {};
function regionNames(items) {
  if (known.items !== items || known.lang !== language()) {
    const keys = new Set([...provinces, ...items.flatMap((p) => [p.region, ...(p.regionKeys || [])])]);
    const names = [...keys].filter((k) => k?.length > 1)
      .flatMap((key) => [...new Set([key, t(key)])].map((name) => ({ key, name })))
      .sort((a, b) => b.name.length - a.name.length);
    known = { items, lang: language(), names };
  }
  return known.names;
}
function pattern(name) {
  const word = escapeRegExp(name);
  if (/[가-힣]/.test(name)) return new RegExp(`(?<![가-힣])${word}(?:도|시)?(?:여행)?(?:에서|으로|까지|에|의|로|\\s*(?:근처|주변))?(?![가-힣])`, "g");
  if (/[a-z]/i.test(name)) return new RegExp(`(?:\\b(?:in|near|around|from)\\s+)?\\b${word}\\b`, "gi");
  return new RegExp(`${word}(?:で|の|から|に)?`, "g");
}
// 질문에 나온 지역과, 그 지역을 뺀 질문.
export function splitRegion(question, items) {
  let rest = question;
  const regions = [];
  for (const { key, name } of regionNames(items)) {
    if (!rest.toLowerCase().includes(name.toLowerCase())) continue;
    const next = rest.replace(pattern(name), " ");
    if (next !== rest) regions.push(key);
    rest = next;
  }
  return { regions, rest: rest.replace(/\s+/g, " ").replace(/\s+([.?!])/g, "$1").trim() };
}
const wordless = (q) => !q.replace(/추천|찾아|알려|보여|해\s*줘|줘|주세요|[\s.?!]/g, "");

// 다른 지역에서도 서버가 답할 곳. 서버는 제외한 말이 이름, 분류, 태그에 든 곳도 뺀다.
const outside = (p, regions) => !regions.some((r) => isIn(p, r) || [p.name, p.category, ...(p.tags || [])].some((x) => String(x).includes(r)));
function foundTalk(m, asked, places) {
  const { question, opts, items, hidden } = asked;
  const said = opts.region && opts.region !== "전체" ? [opts.region] : splitRegion(question, items).regions;
  // 서버도 그 지역으로 읽었는지는 결과로 확인한다.
  const mine = said.filter((r) => places.every((p) => isIn(p, r)));
  const near = places.some((p) => p.distanceMeters != null);
  const named = places.some((p) => question.includes(p.name));
  const free = !near && !named && !m.plan;
  const seen = [...new Set(places.map((p) => p.region).filter(Boolean))];
  // 같은 질문에 지역 조건만 더한다. 문장을 바꾸면 서버가 다르게 읽는다.
  if (!mine.length && free && seen.length > 1)
    return {
      say: "지역을 고르면 더 좁혀 드려요.",
      actions: seen.slice(0, 3).map((region) => ({ label: fill("{지역}에서 찾기", region), ask: question, opts: { ...opts, region } })),
    };
  const others = items.filter((p) => canRecommend(p, hidden));
  const actions = [];
  const kind = places.every((p) => p.category === places[0].category) ? places[0].category : null;
  // 서버는 '제외' 바로 앞의 한 낱말을 읽고 끝의 조사를 뗀다. 그렇게 읽어도 같은 이름일 때만 만든다.
  if (mine.length && free && mine.every((r) => !/\s|[은는을를]$/.test(r)) &&
    others.some((p) => outside(p, mine) && (!kind || matchesCategory(p, kind))))
    actions.push({
      // 질문의 자세한 말은 잇지 않고, 찾은 곳과 같은 분류를 다른 지역에서 찾는다.
      label: kind ? t("다른 지역 {분류} 보기").replace("{분류}", t(displayKey(kind))) : t("다른 지역에서 찾기"),
      ask: [kind, "추천해 줘", ...mine.map((r) => r + " 제외")].filter(Boolean).join(" "),
      opts: kind ? { category: kind } : {},
    });
  const shown = new Set(places.map((p) => p.id));
  for (const [group, label] of [["숙소", "{지역} 숙소 보기"], ["음식", "{지역} 음식 보기"]]) {
    if (places.some((p) => matchesCategory(p, group))) continue;
    const region = [...(seen.length === 1 ? seen : []), ...mine]
      .find((r) => others.some((p) => !shown.has(p.id) && isIn(p, r) && matchesCategory(p, group)));
    if (region) actions.push({ label: fill(label, region), ask: `${region} ${group} 추천해 줘`, opts: { region, category: group } });
  }
  return { say: actions.length ? "마음에 드는 곳이 있나요? 이어서 찾아볼게요." : "마음에 드는 곳이 있나요?", actions };
}

const CARE = "혼자 견디지 않아도 괜찮아요.";
// 결과와 함께 상담전화를 알릴 때는 라니도 번호를 말한다. 답이 길면 맨 위의 안내 줄이 보이는 칸 밖에 있다.
export function raniTalk(messages, busy, places) {
  const talk = talkOf(messages, busy, places);
  return !busy && messages.at(-1)?.care ? { ...talk, say: "힘드시면 109에 전화해 주세요. 24시간 열려 있어요." } : talk;
}
function talkOf(messages, busy, { items = [], hidden = [] } = {}) {
  if (busy) return { say: "어울리는 곳을 찾고 있어요.", actions: [] };
  const m = messages.at(-1), user = messages.findLast((x) => x.role === "user");
  if (!m || !user) return { say: "", actions: [] };
  if (m.confirmation) return { say: "예약 내용이 맞는지 확인해 주세요.", actions: [] };
  // 앞 질문에 이어 물은 말이면 서버가 읽은 온전한 질문으로 버튼을 만든다. 다시 시도는 친 말 그대로 보낸다.
  const full = m.asked, question = full?.q || user.ask || user.text;
  const opts = full ? { ...user.opts, tags: full.tags, region: full.region, category: full.category, visit: full.visit } : user.opts || {};
  const again = (label) => [{ label: t(label), shown: user.text, ask: user.ask || user.text, opts: user.opts || {} }];
  if (m.stopped) return { say: "궁금하면 다시 찾아볼게요.", actions: again("다시 찾기") };
  if (m.failed) return { say: "잠시 후 다시 시도해 주세요.", actions: again("다시 시도") };
  // 장소를 찾지 않고 말만 한 답. 힘들다는 말에는 여행을 권하지 않는다.
  if (m.talk) return { say: m.talk === "care" ? CARE : "어디로 떠나 볼까요?", actions: [] };
  if (m.noPlace) return { say: "위치를 정하면 가까운 곳을 찾아요.", actions: [{ label: t("위치 정하기"), locate: true }] };
  // 일정을 부탁했는데 지역이나 기간이 빠졌으면 빠진 것만 묻는다. 고른 말을 질문 뒤에 붙여 다시 보낸다.
  // 초안을 고치는 말이 애매하면 초안에 대해 되묻는다. 버튼은 서버가 읽는 말을 그대로 보낸다.
  if (m.plan?.ask?.edit) {
    const fill = (text, vars) => Object.entries(vars || {}).reduce((s, [k, v]) => s.replace("{" + k + "}", v), t(text));
    const { say, vars, options } = m.plan.ask.edit;
    return { say: fill(say, vars), actions: (options || []).map((x) => ({ label: fill(x.label, x.vars), ask: x.ask, opts: {} })) };
  }
  if (m.plan?.ask) {
    const pick = (label) => ({ label: t(label), shown: t(label), ask: (m.plan.q || question) + " " + label, opts });
    return m.plan.ask.region
      ? { say: "어디로 떠나세요?", actions: m.plan.ask.regions.map((region) => ({ ...pick(region), label: areaName(region), shown: areaName(region) })) }
      : { say: "얼마나 다녀오세요?", actions: TRIP_LENGTHS.map(pick) };
  }
  // 말로 고친 일정은 되돌릴 수 있다. 고친 초안은 앞의 답에 있고, 이 답에는 고쳤다는 표시(edit)만 있다.
  const SPEAK = "'3번 빼줘'처럼 말로 고칠 수 있어요.";
  if (m.edit) return { say: m.edit.back ? "마음에 안 들면 되돌릴 수 있어요." : SPEAK, actions: m.edit.back ? [{ label: t("되돌리기"), ask: "되돌리기", opts: {} }] : [] };
  if (m.plan?.edited && m.plan.stops.length) return { say: m.plan.back ? "마음에 안 들면 되돌릴 수 있어요." : SPEAK, actions: m.plan.back ? [{ label: t("되돌리기"), ask: "되돌리기", opts: {} }] : [] };
  if (m.plan) return m.plan.stops.length ? { say: SPEAK, actions: [] } : { say: "지역이나 기간을 바꿔 볼까요?", actions: [] };
  const open = new Map(items.map((p) => [p.id, p]));
  const places = (m.items || []).filter((p) => open.has(p.id)).map((p) => ({ ...p, ...open.get(p.id) }));
  if (places.length) {
    return foundTalk(m, { question, opts, items, hidden: new Set(hidden) }, places);
  }
  const { regions, rest } = splitRegion(question, items);
  const actions = [];
  if (regions.length || (opts.region && opts.region !== "전체"))
    actions.push({ label: t("지역 빼고 다시 찾기"), ask: wordless(rest) ? ANY : rest, opts: { ...opts, region: undefined } });
  else if (question !== ANY && items.some((p) => canRecommend(p, new Set(hidden)))) actions.push({ label: t("추천 장소 보기"), ask: ANY, opts: {} });
  return { say: "지역이나 종류를 바꿔 볼까요?", actions };
}

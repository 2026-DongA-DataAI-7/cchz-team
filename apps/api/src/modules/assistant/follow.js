// 앞 질문에 이어 묻는 말을 온전한 질문으로 바꾼다. "더 없어?", "서울은?"만 보내면 AI도 기존 검색도 무엇을 찾는지 모른다.
// 앞 질문과 보여 준 장소는 화면이 대화창 안에서만 들고 있다가 함께 보낸다. 서버는 저장하지 않는다.
import { asksMore, askedTone } from "../../../../web/src/shared/followUp.js";
import { escapeRegExp } from "../../../../web/src/shared/searchText.js";
import { matchesQuery } from "../tags/regions.js";
import { localeAliases } from "../tags/search-terms.js";
import { interpret } from "../search/index.js";
const MAX_SEEN = 200, MAX_AWAY = 20, MAX_Q = 1000;
const PARTICLE = /(?:에서는|에서|에는|쪽은|쪽|으로|은|는|도|로|에|이|가)$/;
const ASK = /^(?:(?:없|있)(?:어|나|니|을까|냐)|어때|추천|보여|알려|찾아|바꿔|부탁|줘)[가-힣\s]*$/;
const EVERYWHERE = /^(?:전국|전체|아무데나|다른지역|타지역)$/;
// 분류나 태그 이름은 아니지만 찾는 종류를 가리키는 말.
const TOPIC = /^(?:맛집|식당|밥집|술집|찻집|먹거리|볼거리|놀거리|체험|절|숙박)$/;
const NEAR = /내\s*주변|현재\s*위치|(?:이\s*(?:장소|곳|공방)\s*)?(?:근처|주변)|가까운|\d+(?:\.\d+)?\s*km\s*(?:이내|반경)?/gi;
const text = (value) => (typeof value === "string" ? value : undefined);
const list = (value) => (Array.isArray(value) ? value.filter((x) => typeof x === "string") : []);
export function readAsked(value) {
  if (!value || typeof value.q !== "string" || !value.q.trim() || value.q.length > MAX_Q) return null;
  return { q: value.q, seen: list(value.seen).slice(-MAX_SEEN), tags: list(value.tags), region: text(value.region), category: text(value.category), visit: text(value.visit), near: value.near === true, away: list(value.away).slice(-MAX_AWAY) };
}
// 낱말 하나가 가리키는 지역. 영어와 일본어 이름은 우리말로 바꿔 읽는다.
function regionIn(word) {
  const same = Object.entries(localeAliases).find(([, names]) => names.some((x) => x.toLowerCase() === word.toLowerCase()))?.[0];
  const hits = matchesQuery(same || word);
  return hits.length === 1 ? hits[0] : null;
}
// 질문에서 지역을 뺀다. "경주 근처 공방"은 "공방"이 된다.
function withoutRegion(q) {
  let rest = q;
  for (const [key, names] of Object.entries(localeAliases)) if (matchesQuery(key).length)
    for (const name of names) rest = rest.replace(new RegExp(`(?:\\b(?:in|near|around)\\s+)?${escapeRegExp(name)}(?:での|で|の|から)?`, "gi"), " ");
  const words = rest.split(/\s+/).filter(Boolean);
  const kept = words.filter((w, i) => !regionIn(w.replace(PARTICLE, "")) && !(/^(?:근처|주변)/.test(w) && i && regionIn(words[i - 1].replace(PARTICLE, ""))));
  return kept.join(" ");
}
// 이어 묻는 말이면 {q, seen, more, near…}를, 새 질문이면 null을 준다.
export function followUp(said, value, meta) {
  const asked = readAsked(value), q = said.trim().replace(/[\s?？!.~…。]+$/, "");
  if (!asked || !q) return null;
  if (asksMore(q, asked.q)) return { ...asked, more: true };
  const tone = askedTone(q);
  if (tone) return /싼|저렴|비싼/.test(tone) ? { price: true } : { ...asked, q: `${tone} ${asked.q}`.slice(0, MAX_Q), more: true };
  // "서울은?", "경주에서", "그럼 부산은 어때?", "what about Seoul"
  const body = q.replace(/^(?:그럼|그러면|혹시|아니|근데|그런데)\s*/, "").replace(/^(?:and|what about|how about)\s+(?:in\s+)?/i, "").replace(/(?:では|は|だと)$/, "");
  const [first, ...others] = body.split(/\s+/), pair = [first, others[0]].join(" ");
  const bare = (x) => x.replace(PARTICLE, "");
  const two = others.length && regionIn(bare(others[0])) && regionIn(bare(pair));
  const name = two ? pair : first, tail = others.slice(two ? 1 : 0).join(" ");
  const where = () => (asked.region && asked.region !== "전체" ? asked.region : interpret({ q: asked.q }, meta).region);
  const all = EVERYWHERE.test(bare(name)) || /^다른\s*지역/.test(body);
  const region = all ? "" : regionIn(bare(name)) || regionIn(name);
  const marked = bare(name) !== name;
  const on = !!tail && asksMore(tail, asked.q);
  if (region !== null && (all || on || !tail || (marked && ASK.test(tail)))) {
    // 지역을 옮겼다가 돌아오면 그 지역에서 본 곳을 다시 보여 준다. 더 달라고 했을 때만 뺀다.
    const more = all || on;
    const rest = withoutRegion(asked.q).replace(asked.near ? NEAR : /$^/, " ").replace(/\s+/g, " ").trim();
    return { ...asked, q: [region, rest || "추천해 줘"].filter(Boolean).join(" ").slice(0, MAX_Q), seen: more ? asked.seen : [], region: undefined, near: false, more, away: all && /^(?:다른|타)/.test(body) ? [...new Set([...asked.away, where()])].filter((x) => x !== "전체") : [] };
  }
  // "양조장은?"처럼 종류만 바꾸면 앞에서 물은 지역에서 그 종류를 찾는다.
  if (!marked || (tail && !ASK.test(tail))) return null;
  const topic = interpret({ q: bare(name) }, meta);
  if (!topic.categoryQuery && !topic.tags.length && !TOPIC.test(bare(name))) return null;
  const area = where();
  return { q: [area === "전체" ? "" : area, bare(name), "추천해 줘"].filter(Boolean).join(" "), seen: [], tags: [], near: false, away: [] };
}

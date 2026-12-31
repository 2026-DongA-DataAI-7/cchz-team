import { createHash } from "node:crypto";
import {
  space,
  cosine,
  mean,
  available,
} from "../../../../web/src/shared/vectors.js";
import { distance } from "../../../../web/src/shared/geo.js";
import { todayInKorea } from "../../../../web/src/shared/koreanDate.js";
import { isFood, picturedApart } from "../../../../web/src/shared/placePolicy.js";
import {
  activePrefs,
  publicTags, activeRegistry,
  relatedNames,
  inactiveTerms,
  tagIds,
} from "../tags/index.js";
import { search } from "../search/index.js";
import { catalogue } from "../content/index.js";
import {mode} from "../../infrastructure/db.js";
import * as sqlBooking from "../../infrastructure/booking.js";
import { offerFor, slots } from "../reservation/index.js";
import { draft } from "./journey.js";
export const weights = [0.5, 0.3, 0.15, 0.05];
const ids = (v) =>
  Array.isArray(v)
    ? [...new Set(v.filter((x) => typeof x === "string"))].slice(0, 200)
    : [];
// Exclusions use the whole list. Only taste calculations are limited to the newest 200.
const every = (v) =>
  Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === "string"))] : [];
const maxSim = (v, vs) =>
  vs.length && v ? Math.max(...vs.map((x) => cosine(v, x) || 0)) : null;
const kindOf = (p) => p.subcategory || p.group;
// 태그가 같아 점수가 비슷한 곳의 순서. 관심을 보인 곳에 가까운 곳을 먼저, 거리도 비슷하면 날마다 다르게 섞는다.
// 취향 점수를 뒤집지 않도록 합이 0.05를 넘지 않는다.
const NEAR = 0.035, SHUFFLE = 0.015, FAR = 50000;
function tieBreak(p, places, day, far = FAR) {
  const d = Math.min(...places.map((x) => distance(x, p) ?? Infinity));
  const dice = createHash("sha1").update(day + p.id).digest().readUInt32BE() / 2 ** 32;
  return NEAR * Math.exp(-d / far) + SHUFFLE * dice;
}
const image = (p) => p.cover || p.gallery?.[0] || p.image;
// Maximal marginal relevance with additional penalties for repeated visual assets.
function rerank(pool, n, score, images) {
  const out = [];
  while (pool.length && out.length < n) {
    let best = -Infinity,
      idx = 0;
    pool.forEach((r, i) => {
      const redundancy = out.reduce(
        (max, b) => Math.max(max, cosine(b.v, r.v) || 0),
        0,
      );
      const repeat = out.filter(
        (b) => b.p.group === r.p.group && b.p.region === r.p.region,
      ).length;
      const value =
        score(r) -
        0.18 * redundancy -
        0.035 * repeat -
        // 한식만, 카페만 이어지지 않게 한다. 여러 번 나와도 취향보다 크게 보지 않는다.
        0.03 * Math.min(4, out.filter((b) => kindOf(b.p) === kindOf(r.p)).length) -
        (image(r.p) && images.has(image(r.p)) ? 0.16 : 0);
      if (value > best) {
        best = value;
        idx = i;
      }
    });
    const [pick] = pool.splice(idx, 1);
    out.push(pick);
    if (image(pick.p)) images.add(image(pick.p));
  }
  return out;
}
const spaces=new WeakMap();
let latest;
// SQL mode returns new objects on every read, so reuse vectors while the taste text is unchanged.
// Operation, booking and price stay out of the key because they never enter taste space.
function tasteSpace(baseItems,items){
  if(spaces.has(baseItems))return spaces.get(baseItems);
  const registry=activeRegistry(),banned=inactiveTerms();
  const key=createHash("sha1").update(JSON.stringify([registry,banned,items.map(p=>[
    p.id,p.tags,p.category,p.description,
    ["소재","문양","제작기법","세부 유형","주종"].map(k=>p.info?.[k]),
    p.products?.map(x=>[x.type,x.title,x.description]),
  ])])).digest("hex");
  if(latest?.key!==key)latest={key,value:space(items,registry,banned)};
  spaces.set(baseItems,latest.value);
  return latest.value;
}
const DAY=86400000, HISTORY_DAYS=90;
// Records without a time stay valid. Older clients did not save one.
const current=time=>{
  const ms=Date.parse(time);
  return !Number.isFinite(ms) || Date.now()-ms<=HISTORY_DAYS*DAY;
};
export async function feed(input = {}, records = []) {
  const baseItems=await catalogue(), items=baseItems.filter(available),
    all = new Map(items.map((p) => [p.id, p]));
  const { region, category, visit, q, date, time } = input,
    party = Number(input.party || 1);
  const filtered = await search({
    region,
    category,
    visit,
    q,
    manual: !q,
    tags: [],
  },baseItems);
  const hidden = new Set(every(input.hidden)),
    enabled = input.enabled !== false;
  const registry = publicTags().tags;
  const chosen = enabled
    ? activePrefs([
        ...ids(input.tags),
        ...registry
          .filter((t) => input.tagIds?.includes?.(t.id))
          .map((t) => t.name),
      ])
    : [];
  const useTaste=enabled && (chosen.length || records.some(r=>["confirmed","completed"].includes(r.status)) || ["recent","favs","planned","searches","hidden"].some(k=>input[k]?.length));
  const {vectors,query}=useTaste?tasteSpace(baseItems,items):{vectors:new Map(),query:()=>null};
  const direct = query(chosen);
  const get = (id) => vectors.get(id);
  const active = enabled
    ? records.filter((r) => ["completed", "confirmed"].includes(r.status))
    : [];
  const booked = new Set(active.map((r) => r.placeId));
  const views = enabled ? ids(input.recent).filter(get) : [],
    favorites = enabled ? every(input.favs).slice(-200).filter(get) : [];
  const recent = [...new Set([...views.filter(id=>current(input.seenAt?.[id])).slice(0, 4), ...favorites.slice(-4)])];
  const viewed = new Set([...views, ...(enabled ? every(input.favs) : []), ...booked]);
  const observed = new Map();
  const decay = (time, i) => {
    const ms = Date.parse(time);
    return Number.isFinite(ms)
      ? Math.pow(0.5, Math.max(0, Date.now() - ms) / 2592000000)
      : 1 / (1 + i);
  };
  function observe(id, w) {
    if (get(id)) observed.set(id, Math.max(w, observed.get(id) || 0));
  }
  views.forEach((id, i) => {
    if(current(input.seenAt?.[id]))observe(id, decay(input.seenAt?.[id], i));
  });
  favorites.forEach((id) => observe(id, 1));
  if (enabled) ids(input.planned).forEach((id) => observe(id, 1));
  active.forEach((r) =>
    observe(r.placeId, r.status === "completed" ? decay(r.date, 0) : 1),
  );
  const queries = enabled
    ? activePrefs(ids(input.searches)).filter(t=>current(input.searchAt?.[t])).map((t, i) => [
        query([t]),
        decay(input.searchAt?.[t], i),
      ])
    : [];
  const behavior = mean(
    [...observed].map(([id, w]) => [get(id), w]).concat(queries),
  );
  const negative = enabled ? mean([...hidden].slice(-200).map((id) => [get(id), 1])) : null;
  const adjacent = relatedNames([
    ...chosen,
    ...recent.flatMap((id) => all.get(id)?.tags || []),
  ]).filter((t) => !chosen.includes(t));
  const rel = query(adjacent),
    seeds = recent.map(get);
  let rows = [];
  const today = todayInKorea(),
    liked = [...new Set([...recent, ...booked])].map((id) => all.get(id)).filter(Boolean);
  const required = visit === "나들이 예약" || input.requireAvailable === true;
  const days=new Map();
  const slotsFor=async(id,day)=>{
    if(mode!=="mysql")return slots(id,day);
    if(!days.has(day))days.set(day,sqlBooking.slotsOn(day));
    return (await days.get(day)).get(id)||[];
  };
  const checkDate =
    date || new Date(Date.now() + 33 * 3600000).toISOString().slice(0, 10);
  // 위치를 켜면 반경 밖은 후보에서 뺀다. 줄의 구성과 취향 계산은 그대로다.
  const around = input.near ? { lat: input.near.lat, lng: input.near.lng } : null,
    reach = around ? input.near.km * 1000 : Infinity;
  for (const p of filtered.results) {
    if (!all.has(p.id) || hidden.has(p.id)) continue;
    if (around && !((distance(around, p) ?? Infinity) <= reach)) continue;
    if (required) {
      if (!offerFor(p) || !Number.isInteger(party) || party < 1) continue;
      try {
        if (
          !(await slotsFor(p.id,checkDate)).some(
            (x) => (!time || x.time === time) && x.remaining >= party,
          )
        )
          continue;
      } catch {
        continue;
      }
    }
    const v = get(p.id),
      a = cosine(v, direct),
      b = cosine(v, behavior),
      c = cosine(v, rel),
      near = maxSim(v, seeds),
      avoid = cosine(v, negative) || 0;
    const hits = p.tags.filter((t) => chosen.includes(t)),
      links = p.tags.filter((t) => adjacent.includes(t));
    const quality = p.rating?.count ? p.rating.mean / 5 : null;
    const base = weights.reduce(
      (s, w, i) => s + w * ([a, b, c, quality][i] || 0),
      0,
    );
    const fit = direct ? (a || 0) + (b || 0) / (1 + chosen.length + 1) : b || 0;
    const score = fit * (1 - avoid);
    rows.push({
      p,
      v,
      a,
      b,
      c,
      near,
      links,
      hits,
      quality,
      base,
      score,
      avoid,
    });
  }
  // 사진 없는 곳은 추천하지 않는다. 취향에 맞는 곳이 모두 사진이 없으면 그대로 두고,
  // 예약한 곳은 일정 초안에 필요해서 둔다.
  rows = picturedApart(rows, { of: (r) => r.p, by: (r) => r.hits.length > 0 || r.score > 0, keep: (p) => booked.has(p.id) });
  // 반경 안에서는 취향이 비슷하면 가까운 곳을 먼저 둔다.
  for (const r of rows) r.tie = around ? tieBreak(r.p, [around], today, reach / 2) : tieBreak(r.p, liked, today);
  const sections = [],
    used = new Set(),
    images = new Set();
  function take(title, source, n, value) {
    const fn = (r) => value(r) + r.tie;
    const candidates=source.filter(r=>!used.has(r.p.id));
    // Preserve all candidates for manual search. Bound quadratic diversity scoring on the home feed.
    const pool=candidates.length>500 ? candidates.sort((a,b)=>fn(b)-fn(a)).slice(0,500) : candidates;
    const picked = rerank(
      pool,
      n,
      fn,
      images,
    );
    picked.forEach((r) => used.add(r.p.id));
    if (picked.length) sections.push({ title, ids: picked.map((x) => x.p.id) });
  }
  const order = (list) =>
    list.slice().sort(
      (x, y) =>
        Number(!!y.hits.length) - Number(!!x.hits.length) || y.score + y.tie - x.score - x.tie,
    );
  const sorted = order(rows);
  const foods = rows.filter((r) => isFood(r.p));
  rows = rows.filter((r) => !isFood(r.p));
  const focus =
    sorted.find((x) => x.hits.length && image(x.p)) ||
    sorted.find((x) => x.hits.length) ||
    sorted.find((x) => x.score > 0 && image(x.p)) ||
    sorted.find((x) => x.score > 0);
  const theme = focus
    ? { id: focus.p.id, tag: focus.hits[0] || focus.p.tags[0] }
    : null;
  const matched = sorted.filter(
    (x) => !isFood(x.p) && (x.hits.length || (!direct && x.score > 0)),
  );
  const nearest = rows
    .filter((r) => !recent.includes(r.p.id) && r.near > 0)
    .sort((a, b) => b.near - a.near);
  const fresh = rows.filter(
    (r) => !viewed.has(r.p.id) && !r.hits.length && r.links.length,
  );
  const unexplored = rows.filter(
    (r) =>
      !booked.has(r.p.id) && !viewed.has(r.p.id) && (r.score > 0 || r.c > 0),
  );
  const reserved = new Set(
    [
      fresh[0],
      nearest.find((r) => !r.hits.length && !fresh.includes(r)),
    ].filter(Boolean),
  );
  take(
    "회원님을 위한 추천",
    matched.filter((r) => !reserved.has(r)),
    Math.min(12, Math.max(1, Math.ceil(matched.length * 0.65))),
    (r) => r.score,
  );
  take(
    "최근 관심사와 비슷한 곳",
    nearest.filter((r) => r !== fresh[0]),
    9,
    (r) => r.near * (1 - r.avoid),
  );
  take(
    "새로운 취향 발견",
    fresh,
    8,
    (r) =>
      (r.c * (1 - r.avoid) * (1 + r.score)) /
      (1 + Math.log1p(Math.max(0, Number(input.impressions?.[r.p.id]) || 0))),
  );
  take("아직 경험하지 않은 전통문화", unexplored, 10, (r) =>
    Math.max(r.score, (r.c || 0) * (1 - r.avoid)),
  );
  // 음식점만 본 회원에게도 음식점 위에 둘러볼 곳을 보여 준다.
  const tasty = foods.some((r) => r.hits.length || r.score > 0);
  if (!sections.length && (around || tasty || (!direct && !behavior)))
    take("지금 둘러볼 곳", rows, 12, (r) => Number(!!image(r.p)) * 0.1);
  if (!sections.length && (required || visit === "나들이 예약"))
    take("예약 가능 체험", rows, 10, (r) => r.score);
  take(
    tasty ? "취향에 맞는 음식점" : "둘러볼 만한 음식점",
    foods.filter((r) => !viewed.has(r.p.id)),
    12,
    (r) => Number(r.hits.length > 0) + r.score,
  );
  const plan = await draft(
    sorted
      .filter((r) => r.score > 0 || r.c > 0 || booked.has(r.p.id))
      .map((r) => r.p),
    active,
    checkDate,
    party,
    slotsFor,
  );
  const analysis = sorted.map(
    ({ p, a, b, c, near, score, base, links, quality, hits }) => ({
      id: p.id,
      category: p.category,
      direct: a,
      behavior: b,
      related: c,
      similar: near,
      quality,
      reviews: p.rating?.count || 0,
      score,
      baseline: base,
      links: tagIds(links),
      matches: tagIds(hits),
    }),
  );
  const baseline = analysis
    .slice()
    .sort((x, y) => y.baseline - x.baseline)
    .map((x) => x.id);
  return { sections, theme, plan, analysis, baseline, tagIds: tagIds(chosen) };
}

import { available, reader, rarity, weigh } from "./vectors.js";
import { todayInKorea } from "./festival.js";
// 한 장소와 나머지 장소가 얼마나 닮았는지 계산한다. 서로 다른 두 곳의 값은 vectors.js의 space와 cosine으로 구한 것과 같다.
// 자기 자신과의 값은 1보다 작을 수 있다. 추천은 기준 장소를 빼므로 쓰지 않는다.
// 장소마다 벡터를 만들어 두면 자리를 많이 차지하므로, 낱말마다 그 낱말이 있는 장소만 적어 둔다.
// 장소 몇 곳마다 쉬는 자리를 두어 나눠서 만들 수 있다.
const STEP = 20;
function* build(all) {
  const items = all.filter(available);
  const { names, read } = reader();
  const docs = [], df = new Map(), place = new Map(items.map((p, i) => [p.id, i]));
  for (const p of items) {
    if (docs.length % STEP === 0) yield;
    const terms = read(p);
    docs.push(terms);
    for (const k of terms.keys()) df.set(k, (df.get(k) || 0) + 1);
  }
  // 한 곳에만 있는 낱말은 다른 곳과 견줄 일이 없어 적지 않는다. 태그는 취향과 견주므로 남긴다.
  const slots = new Map(), start = [0];
  let n = 0;
  for (const [k, count] of df) {
    if (++n % 5000 === 0) yield;
    if (count < 2 && !k.startsWith("tag:")) continue;
    slots.set(k, start.length - 1);
    start.push(start.at(-1) + count);
  }
  const idf = (k) => rarity(items.length, df.get(k) || 0);
  const next = Int32Array.from(start), where = new Int32Array(start.at(-1)), weight = new Float64Array(start.at(-1));
  const norms = new Float64Array(items.length);
  for (let i = 0; i < docs.length; i++) {
    if (i % STEP === 0) yield;
    let sum = 0;
    const found = [];
    for (const [k, count] of docs[i]) {
      const w = weigh(count, idf(k)), slot = slots.get(k);
      sum += w * w;
      if (slot !== undefined) found.push(slot, w);
    }
    norms[i] = Math.sqrt(sum);
    for (let j = 0; j < found.length; j += 2) {
      const at = next[found[j]]++;
      where[at] = i;
      weight[at] = found[j + 1] / norms[i];
    }
    docs[i] = null;
  }
  // 더하는 순서도 cosine과 같게 한다. 순서가 다르면 끝자리가 달라져 동점의 차례가 바뀐다.
  function against(pairs) {
    const sums = new Float64Array(items.length);
    for (const [k, x] of pairs) {
      const slot = slots.get(k);
      if (slot === undefined) continue;
      for (let at = start[slot]; at < start[slot + 1]; at++) sums[where[at]] += x * weight[at];
    }
    return (id) => Math.min(1, sums[place.get(id)] ?? 0);
  }
  return {
    // 목록에 없는 장소는 누구와도 닮지 않은 것으로 본다.
    toPlace(id) {
      const i = place.get(id);
      return against(i === undefined ? [] : [...read(items[i])].map(([k, count]) => [k, weigh(count, idf(k)) / norms[i]]));
    },
    toTags(tags) {
      const pairs = [...new Set(names(tags))].map((k) => [k, idf(k)]);
      const norm = Math.sqrt(pairs.reduce((s, [, w]) => s + w * w, 0));
      return against(pairs.map(([k, w]) => [k, w / norm]));
    },
  };
}
// 마지막 목록 하나만 기억한다. 목록이 바뀌거나 끝난 축제가 빠지는 날짜가 되면 새로 만든다.
let latest;
function current(items) {
  const day = todayInKorea();
  if (latest?.items !== items || latest.day !== day) latest = { items, day, work: build(items) };
  return latest;
}
function advance(now) {
  if (now.value) return;
  const { done, value } = now.work.next();
  if (done) now.value = value;
}
export function likeness(items) {
  const now = current(items);
  do advance(now); while (!now.value);
  return now.value;
}
export const likenessReady = (items) => !!current(items).value;
// 화면이 쉬는 동안 조금씩 만든다. 브라우저가 알려 준 남는 시간만큼 쓰고, 바빠도 한 번에 SLICE 밀리초는 쓴다. 다 만들었거나 다른 목록으로 바뀌어 그만두면 알린다.
const SLICE = 10;
const whenIdle = (run) => globalThis.requestIdleCallback ? globalThis.requestIdleCallback(run) : setTimeout(run, 0);
export function prepareLikeness(items) {
  const now = current(items);
  return now.ready ??= new Promise((done) => {
    const run = (idle) => {
      const until = performance.now() + Math.max(SLICE, idle?.timeRemaining?.() || 0);
      if (now !== latest) return done();
      do advance(now); while (!now.value && performance.now() < until);
      if (now.value) return done();
      whenIdle(run);
    };
    whenIdle(run);
  });
}

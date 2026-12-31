import {canRecommend} from "./placePolicy.js";
// Sparse, unit-length vectors. No address, review, booking or operating fields in taste space.
export function unit(pairs) {
  const v = new Map();
  for (const [k, w] of pairs) if (w) v.set(k, (v.get(k) || 0) + w);
  const norm = Math.sqrt([...v.values()].reduce((s, n) => s + n * n, 0));
  return norm ? new Map([...v].map(([k, w]) => [k, w / norm])) : null;
}
export function cosine(a, b) {
  if (!a || !b) return null;
  let sum = 0;
  for (const [k, x] of a) sum += x * (b.get(k) || 0);
  return Math.min(1, sum);
}
export function mean(pairs) {
  return unit(
    pairs.flatMap(([v, w]) => (v ? [...v].map(([k, n]) => [k, n * w]) : [])),
  );
}
// 장소의 태그, 분류, 설명을 낱말과 횟수로 바꾼다.
export function reader(registry = null, banned = []) {
  const id = new Map(registry?.map((t) => [t.name, t.id]));
  const tag = (t) => (registry ? "tag:" + id.get(t) : "tag:" + t);
  const names = (tags) =>
    [...new Set((tags||[]).map(x=>typeof x==="string"?x.trim():x?.name).filter(Boolean))].filter((t) => !registry || id.has(t)).map(tag);
  const words = (s) =>
    String(s || "")
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu)
      ?.filter(
        (t) =>
          t.length > 1 &&
          ![
            "예시",
            "시연",
            "전통",
            "지역",
            "체험",
            "활용한",
            "이용해",
            "분위기를",
            "만드는",
          ].includes(t) &&
          !banned.some((x) => x && t.includes(x.toLowerCase())),
      ) || [];
  function read(p) {
    const terms = new Map();
    function put(k, n) {
      terms.set(k, (terms.get(k) || 0) + n);
    }
    for (const k of names(p.tags)) put(k, 3);
    if (p.category) put("category:" + p.category, 1);
    const text = [
      p.description,
      ...["소재", "문양", "제작기법", "세부 유형", "주종"].map(
        (k) => p.info?.[k],
      ),
      ...(p.products || []).flatMap((x) => [x.type, x.title, x.description]),
    ];
    for (const t of text.flatMap(words)) put("word:" + t, 1);
    return terms;
  }
  return { names, read };
}
// 낱말이 드문 곳에만 나올수록 무겁게 본다.
export const rarity = (total, df) => 1 + Math.log((1 + total) / (1 + df));
export const weigh = (count, idf) => (1 + Math.log(count)) * idf;
export function space(items, registry = null, banned = []) {
  const { names, read } = reader(registry, banned);
  const docs = new Map(),
    df = new Map();
  for (const p of items) {
    const terms = read(p);
    for (const k of terms.keys()) df.set(k, (df.get(k) || 0) + 1);
    docs.set(p.id, terms);
  }
  const idf = (k) => rarity(docs.size, df.get(k) || 0);
  const vectors = new Map(
    [...docs].map(([key, v]) => [
      key,
      unit([...v].map(([k, n]) => [k, weigh(n, idf(k))])),
    ]),
  );
  const query = (tags) =>
    unit([...new Set(names(tags))].map((k) => [k, idf(k)]));
  return { vectors, query };
}
export const available = (p) => canRecommend(p);

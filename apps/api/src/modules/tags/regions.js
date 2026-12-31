// Stable internal keys, not official government codes. Only known, unambiguous aliases are inferred.
import { snapshot } from "../../infrastructure/snapshot.js";
const regions = new Map();
const names = [
  "서울특별시 서울",
  "부산광역시 부산",
  "대구광역시 대구",
  "인천광역시 인천",
  "광주광역시 광주",
  "대전광역시 대전",
  "울산광역시 울산",
  "세종특별자치시 세종",
  "경기도 경기",
  "강원특별자치도 강원 강원도",
  "충청북도 충북",
  "충청남도 충남",
  "전북특별자치도 전북 전라북도",
  "전라남도 전남",
  "경상북도 경북",
  "경상남도 경남",
  "제주특별자치도 제주 제주도",
];
for (const line of names) {
  const [name, abbr, ...other] = line.split(" "),
    id = "R/" + abbr;
  regions.set(id, {
    id,
    name,
    abbr,
    aliases: [
      abbr,
      ...other,
      ...(/특별시|광역시|자치시/.test(name) ? [abbr + "시"] : []),
    ],
    parent: null,
  });
}
const provinces = [...regions.values()];
function add(province, name) {
  const parent = "R/" + province,
    id = parent + "/" + name,
    abbr = name.slice(0, -1);
  if (regions.has(parent) && !regions.has(id))
    regions.set(id, {
      id,
      name,
      parent,
      abbr,
      aliases:
        name.endsWith("구") ||
        abbr.length < 2 ||
        provinces.some((p) => p.abbr === abbr)
          ? []
          : [abbr],
    });
  return regions.get(id);
}
for (const [province, children] of Object.entries({
  경북: "경주시 포항시",
  전남: "순천시 여수시 목포시",
  전북: "전주시",
  경남: "통영시 진주시",
  경기: "광주시 수원시 성남시",
  서울: "종로구 강남구 중구",
  부산: "중구 해운대구",
}))
  for (const child of children.split(" ")) add(province, child);
// 통합된 시도 이름은 예전 이름으로 읽는다. 구는 광주, 시와 군은 전남이다.
function older(address) {
  const text = String(address || "").trim(), merged = /^전남광주통합특별시(?:\s+|$)/;
  if (!merged.test(text)) return text;
  const rest = text.replace(merged, "");
  return (/^[가-힣]+구(?:\s|$)/.test(rest) ? "광주광역시 " : "전라남도 ") + rest;
}
// Seed only known pairs from the supplied public data. Do not create districts from arbitrary user text.
export function learnRegions(items) {
 for (const p of items.filter((x) => !x.demo)) {
  if(!p.address?.trim())continue;
  const [top, child] = older(p.address).split(/\s+/);
  const parent = provinces.find((t) => has(t,top));
  if (parent && /^[가-힣]+[시군구]$/.test(child)) add(parent.abbr, child);
 }
}
learnRegions(snapshot().items);
export const regionGroup = () => ({
  id: "regions",
  name: "지역",
  tags: [...regions.values()],
});
function has(x,t){return x.name===t || x.aliases.includes(t);}
export function resolveAddress(address) {
  const [first, second] = older(address).split(/\s+/);
  if (first === "광주시" && !second?.endsWith("구")) return [];
  const top = provinces.find((x) => has(x, first));
  if (top) {
    if (second) {
      const child = [...regions.values()].find(
        (r) => r.parent === top.id && has(r, second),
      );
      if (child) return [top, child];
      if ([...regions.values()].some((r) => r.parent && has(r, second)))
        return [];
    }
    return [top];
  }
  if (first?.endsWith("구") || first === "광주시") return [];
  const choices = [...regions.values()].filter(
    (x) => x.parent && has(x, first),
  );
  return choices.length === 1
    ? [regions.get(choices[0].parent), choices[0]]
    : [];
}
export function matchesQuery(q) {
  const found = [];
  const words = q.split(/[^가-힣]+/).filter(Boolean);
  for (let j = 0; j < words.length; j++) {
    const word = words[j],
      token = word.replace(/(에서|으로|까지|근처|여행|에|의|로)$/, "");
    const hits = [...regions.values()].filter(
      (x) => has(x, token) || has(x, word),
    );
    const parent = hits.find((x) => !x.parent);
    if (parent && words[j + 1]) {
      const next = words[j + 1].replace(
        /(에서|으로|까지|근처|여행|에|의|로)$/,
        "",
      );
      const child = [...regions.values()].find(
        (x) => x.parent === parent.id && has(x, next),
      );
      if (child) {
        found.push(child);
        j++;
        continue;
      }
    }
    if (hits.length === 1) found.push(hits[0]);
    else if (hits.length > 1) return hits.map((x) => x.id);
  }
  return [
    ...new Set(
      found
        .filter((x) => !found.some((y) => y.parent === x.id))
        .map((x) =>
          x.parent && !x.aliases.length
            ? regions.get(x.parent).abbr + " " + x.name
            : x.abbr,
        ),
    ),
  ];
}
export function regionalize(x) {
  const areas = resolveAddress(x.address);
  const keys = new Set();
  for (const r of areas) {
    if (!r.parent || r.aliases.length)
      for (const a of [r.name, ...r.aliases]) keys.add(a);
    if (r.parent) keys.add(regions.get(r.parent).abbr + " " + r.name);
  }
  const region = areas.length
    ? areas.at(-1).aliases.length
      ? areas.at(-1).abbr
      : areas[0].abbr
    : x.region;
  return {
    ...x,
    region:
      x.id.startsWith("local-") || !keys.has(x.region) ? region : x.region,
    regionTags: areas.map((r) => r.name),
    regionIds: areas.map((r) => r.id),
    regionKeys: [...keys],
  };
}

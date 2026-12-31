// Display only top-level administrative areas; keep district keys for search.
export const provinces = ["서울","부산","대구","인천","광주","대전","울산","세종","경기","강원","충북","충남","전북","전남","경북","경남","제주"];
// 시군구를 모르면 한 동네로 볼 수 없는 넓은 시도. 특별시와 광역시는 넣지 않는다.
export const isWide = region => provinces.indexOf(region) >= provinces.indexOf("경기");
export function provinceOf(place) {
  const id = place?.regionIds?.find(v => /^R\/[^/]+$/.test(v));
  const key = id?.slice(2);
  if (provinces.includes(key)) return key;
  if (provinces.includes(place?.region)) return place.region;
  return null;
}
export function provinceOptions(items = []) {
  const present = new Set(items.map(provinceOf).filter(Boolean));
  return provinces.filter(p => present.has(p));
}
export function provinceFor(region, items = []) {
  if (region === "전체" || provinces.includes(region)) return region;
  const hits = new Set(items.filter(p => p.region === region || p.regionKeys?.includes(region)).map(provinceOf).filter(Boolean));
  return hits.size === 1 ? [...hits][0] : null;
}
// 여행 지역으로 고를 수 있는 값: "전체", 시도("경북"), 시군구("경북 경주시"), 내 주변.
// 시군구 값은 장소의 regionKeys에 이미 들어 있는 "시도 시군구" 꼴이라 이름이 같은 구(중구 등)와 섞이지 않는다.
export const AROUND = "내 주변";
// 사람들이 치는 시도 이름. "광주시"는 경기 광주시와 겹쳐 넣지 않는다.
const LONG = {
  서울: ["서울특별시", "서울시"], 부산: ["부산광역시", "부산시"], 대구: ["대구광역시", "대구시"], 인천: ["인천광역시", "인천시"],
  광주: ["광주광역시"], 대전: ["대전광역시", "대전시"], 울산: ["울산광역시", "울산시"], 세종: ["세종특별자치시", "세종시"],
  경기: ["경기도"], 강원: ["강원특별자치도", "강원도"], 충북: ["충청북도"], 충남: ["충청남도"],
  전북: ["전북특별자치도", "전라북도"], 전남: ["전라남도"], 경북: ["경상북도"], 경남: ["경상남도"], 제주: ["제주특별자치도", "제주도"],
};
// 찾는 글자 앞의 긴 시도 이름을 목록에서 쓰는 줄임말로 바꾼다. "경상북도 경주" → "경북 경주", "강원도" → "강원".
// 치는 중인 글자("경상북")도 그 이름의 앞부분이면 같은 시도로 본다.
export function shortArea(query) {
  const q = String(query || "").trim().replace(/\s+/g, " ");
  if (!q) return q;
  const [head, ...rest] = q.split(" ");
  for (const [short, names] of Object.entries(LONG)) {
    if (names.includes(head)) return [short, ...rest].join(" ");
    if (!rest.length && head.length > short.length && names.some(name => name.startsWith(head))) return short;
  }
  return q;
}
export const RADII = [5, 10, 20, 30];
export const districtOf = place => {
  const id = place?.regionIds?.find(v => /^R\/[^/]+\/[^/]+$/.test(v));
  if (!id) return null;
  const [, province, name] = id.split("/");
  // "전주시완산구"처럼 시와 구가 붙은 값은 시·군 목록에 따로 세우지 않는다. 그런 곳은 시도에서 찾는다.
  return provinces.includes(province) && !/.시.+구$/.test(name) ? province + " " + name : null;
};
// 장소가 있는 시도와 시군구를 장소 수와 함께 돌려준다. 시도 순서를 따르고 그 안에서는 장소가 많은 곳이 먼저다.
export function areaOptions(items = []) {
  const count = new Map();
  const add = key => key && count.set(key, (count.get(key) || 0) + 1);
  for (const p of items) { add(provinceOf(p)); add(districtOf(p)); }
  const rows = [...count].map(([value, n]) => ({ value, count: n, province: value.split(" ")[0], district: value.includes(" ") }));
  const order = row => provinces.indexOf(row.province);
  return rows.sort((a, b) => order(a) - order(b) || Number(a.district) - Number(b.district) || b.count - a.count || a.value.localeCompare(b.value));
}
// 저장된 지역 값을 고를 수 있는 값으로 맞춘다. 옛 일정의 시군구 이름("경주")은 그 시도로 돌린다.
export function areaFor(region, items = []) {
  if (region === AROUND) return region;
  if (/^\S+ \S+$/.test(region || "") && items.some(p => districtOf(p) === region)) return region;
  return provinceFor(region, items);
}
// 지역 안의 장소인지. 내 주변은 정한 위치에서 반경(km) 안이어야 하고, 위치가 없으면 아무 곳도 들지 않는다.
// 장소가 있는 곳의 이름. 시군구가 있으면 "충북 청주시", 없으면 시도다.
export const areaOf = place => districtOf(place) || provinceOf(place);
// 고른 여행 지역 밖의 장소면 그곳이 있는 곳의 이름, 아니면 null. "전체"와 내 주변은 지역을 고른 것이 아니라 적지 않는다.
// 여행 도우미 초안(서버)과 일정 화면이 같이 쓴다.
export const awayArea = (region, place) => region === AROUND || region === "전체" || inArea(region)(place) ? null : areaOf(place);
export function inArea(region, { origin = null, km = 10, distance } = {}) {
  if (region === AROUND) return p => { const d = origin ? distance(origin, p) : null; return d != null && d <= km * 1000; };
  if (region === "전체") return () => true;
  return p => provinceOf(p) === region || p.region === region || !!p.regionKeys?.includes(region);
}

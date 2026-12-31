import { h } from "../shared/ui.js";
import { areaFor } from "../shared/regions.js";
import { parentOf, displayKey } from "../shared/categories.js";
import { areaNow, keepArea } from "../features/region/area.js";
import { undecided } from "../features/region/groups.js";
import { Guide, placesIn, kindsHere, subsHere, stepsFor, groupIn } from "../features/search/picker.js";
import { defaults, NEAREST } from "../features/search/model.js";
import { GUIDED } from "../features/mapAreas.js";
import { todayInKorea } from "../shared/festival.js";
// 여행 탐색과 지도 탐색에서 지역, 시·군, 분류, 종류를 차례로 고르는 화면. app.state.step이 지금 단계이고 null이면 결과다.
const NEAR_KM = 10;

// 여행 탐색이나 지도 탐색에 들어올 때의 첫 단계. 이 창의 같은 화면에서 이미 고른 지역은 다시 묻지 않는다.
// 메뉴에서 분류를 눌렀으면 아무것도 묻지 않고 결과를 보여 준다. 고른 지역이 없으면 전국이다.
export function firstStep(category, items = [], where = "explore") {
  const area = areaFor(areaNow(where), items);
  if (category !== "전체") return { step: null, region: area || "전체" };
  return area && area !== "전체" ? { step: "kind", region: area } : { step: "region" };
}
// 지도 탐색은 장소가 많을 때만 차례로 묻는다.
export const mapStep = (items) => items.length > GUIDED ? { ...defaults(), ...firstStep("전체", items, "map") } : {};
const whereOf = (s) => s.page === "map" ? "map" : "explore";
// 단계를 옮길 때마다 방문 기록을 남겨 뒤로 가기로 한 단계씩 돌아온다.
export function goStep(app, step, patch = {}) {
  const page = patch.page || (app.state.page === "map" ? "map" : "explore");
  ++app.seq;
  ++app.openSeq;
  app.remember();
  app.setState({ page, origin: page, results: null, busy: false, error: "", nearbyFilter: null, detail: null, mini: null, limit: 12, step, ...patch }, () => {
    app.remember(true, "/#" + page, { y: 0 });
    window.scrollTo(0, 0);
    // 누른 단추가 사라지므로 초점을 새 단계의 제목으로 옮긴다.
    document.querySelector("#result-top h2")?.focus({ preventScroll: true });
  });
}
export const startOver = (app) => {
  keepArea(null, whereOf(app.state));
  goStep(app, "region", { ...defaults(), draft: "", bookable: false, pickerId: app.state.pickerId + 1 });
};
// 결과로 간다. 고른 조건을 그대로 쓰므로 검색어에서 조건을 뽑지 않는다. 태그는 결과 화면에서 고르므로 전에 고른 것은 비운다.
// 답이 오기 전에 뒤로 가도 방금 단계로 돌아오게 방문 기록을 먼저 남긴다.
function show(app, patch = {}) {
  patch = { tags: [], ...patch };
  const s = { ...app.state, ...patch }, map = s.page === "map";
  app.remember();
  if (!patch.nearbyFilter) keepArea(s.region, whereOf(s));
  if (map) app.mapView = { q: "", group: s.category, tags: s.tags, region: s.region, bounds: null, km: patch.nearbyFilter ? NEAR_KM : 0 };
  app.setState({ step: null, results: null, ...(map ? {} : { busy: true, manual: true, ...patch }) }, () => {
    app.remember(true, "/#" + s.page, { y: 0 });
    window.scrollTo(0, 0);
    if (!map) app.run(false, { manual: true, ...patch });
  });
}
// 새 지역에 한 곳도 없는 분류는 고른 채로 두지 않는다. 묶음이면 그 안의 시도를 고를 때 본다.
function fitting(app, region, category) {
  if (undecided(region)) return { region, category };
  const s = app.state, places = placesIn(s.items, region, todayInKorea()), parent = parentOf(category);
  const has = (list, value) => list.some((x) => x.value === value);
  if (!has(kindsHere(places), parent)) category = "전체";
  else if (category !== parent && !has(subsHere(places, category), displayKey(category))) category = parent;
  return { region, category };
}
const edit = (app, patch) => app.setState(patch, () => app.remember());

// 고른 곳을 한 번 더 누르면 고르기를 푼다. 시·군은 도 전체로, 묶음 안의 시도는 묶음으로, 지역 단계의 시도는 기본값인 전국으로 돌아간다.
const undone = (value, step, items) => value.includes(" ") ? value.split(" ")[0] : step === "region" ? "전체" : step === "part" ? groupIn(items, value).value : value;

export function exploreSteps(app) {
  const s = app.state, region = s.region;
  // 분류를 고르지 않았으면 종류 단계는 없다.
  const now = s.step === "sub" && s.category === "전체" ? "kind" : s.step, steps = stepsFor(s.items, region, now, s.category), at = steps.indexOf(now);
  // 지역 단계의 단추는 묶음이라, 서울을 골라 두었으면 "서울·경기"가 눌려 있다.
  const picked = now === "region" && groupIn(s.items, region)?.value || region;
  return h("div", { id: "result-top" },
    // 고르는 칸을 크게 쓰려고 화면 제목은 보이지 않게 두고, 화면 읽기 도구에만 알린다.
    h("h1", { className: "rg-title" }, s.page === "map" ? "지도 탐색" : "여행 탐색"),
    h(Guide, {
      step: now, items: s.items, region, category: s.category,
      setRegion: (value) => { const next = value === picked ? undone(region, now, s.items) : value; keepArea(undecided(next) ? null : next, whereOf(s)); edit(app, fitting(app, next, s.category)); },
      setCategory: (category) => edit(app, fitting(app, s.region, category)),
      go: (step) => goStep(app, step),
      back: () => goStep(app, steps[at - 1]),
      next: () => at < steps.length - 1 ? goStep(app, steps[at + 1]) : show(app),
      nearby: (origin) => show(app, { region: "전체", nearbyFilter: { origin, km: NEAR_KM }, sort: NEAREST }),
    }));
}

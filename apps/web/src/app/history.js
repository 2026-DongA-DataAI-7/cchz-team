import { api } from "../shared/ui.js";
import { decodeProductId } from "../features/store.js";
import { canonical } from "../shared/categories.js";
import { askSearch } from "../features/search/ask.js";
import { searchScope, sortWith } from "../features/search/model.js";
import { currentLocation } from "../features/nearby.js";

// 주소와 브라우저 방문 기록으로 화면을 남기고 되살린다.

export function remember(app, push = false, url, patch = {}) {
  const {
    page,
    origin,
    manual,
    draft,
    sort,
    q,
    tags,
    region,
    category,
    visit,
    sent,
    festivalTab,
    limit,
    step,
    expanded,
    accountTab,
    detail,
    checkout,
  } = app.state;
  const route = {
    productId:app.state.productId,
    receiptId: app.state.receiptId,
    fullId: app.state.fullId,
    visitDate: app.state.visitDate,
    bookingSeed: app.state.bookingSeed,
    page,
    origin,
    manual,
    draft,
    sort,
    q,
    tags,
    region,
    category,
    visit,
    sent,
    festivalTab,
    limit,
    // 내 주변 검색은 반경만 남긴다. 위치는 방문 기록에 적지 않는다.
    nearKm: ["search", "explore"].includes(page) ? app.state.nearbyFilter?.km : undefined,
    step,
    expanded,
    accountTab,
    supportTicket: app.state.supportTicket,
    place: detail?.place.id,
    checkout,
    mapView: page === "map" ? app.mapView : null,
    planView: page === "planner" ? app.planView : null,
    y: window.scrollY,
    drawerY: document.querySelector(".drawer")?.scrollTop || 0,
    ...patch,
  };
  history[push ? "pushState" : "replaceState"](
    { nadeuri: route },
    "",
    url || location.href,
  );
}
// 뒤로 가기와 앞으로 가기.
export async function restore(app) {
  app.prefReturn=null;
  const route = history.state?.nadeuri;
  if (!route) {
    const target = location.hash.slice(1);
    if(target.startsWith("store-"))return app.showProduct(decodeProductId(target.slice(6)),false);
    app.go(
      [
        "taste",
        "explore",
        "store",
        "planner",
        "map",
        "scratch",
        "booking",
        "account",
        "favorites",
        "recent",
        "preferences",
        "support",
      ].includes(target)
        ? target
        : "home",
      false,
    );
    return;
  }
  const { place, checkout, y, drawerY, mapView, planView, nearKm, ...filters } = route;
  // 이름이 바뀌기 전에 남은 방문 기록도 같은 분류로 돌아온다.
  if (filters.category) filters.category = canonical(filters.category);
  app.mapView = mapView;
  app.planView = planView;
  const seq = ++app.openSeq;
  ++app.seq;
  let failed = "";
  try {
    const detail = place
      ? await api("places/" + encodeURIComponent(place))
      : null;
    const results = ["search", "explore"].includes(filters.page) && !filters.step
      ? await askSearch({
          scope: searchScope(filters.page),
          q: filters.q,
          manual: filters.manual,
          tags: filters.tags,
          region: filters.region,
          category: filters.category,
          visit: filters.visit,
          ...(filters.manual ? {} : filters.sent),
          ended: true,
        }, () => app.state.items).catch((e) => { failed = e.message; return null; })
      : null;
    if (seq !== app.openSeq) return;
    // 위치는 이 창이 기억하는 동안만 되살린다. 새로고침으로 잊었으면 조건을 풀고 알린다. 기다리는 동안 위치를 껐을 수 있어 지금 다시 본다.
    const here = currentLocation(), nearbyFilter = nearKm && here ? { origin: here, km: nearKm } : null, lost = nearKm && !here;
    if (lost) filters.sort = sortWith(filters.sort, true, null);
    app.setState(
      {
        step: null,
        sent: null,
        ...filters,
        nearbyFilter,
        results,
        detail,
        checkout: !!(checkout && detail?.offer),
        busy: false,
        error: "",
        failed,
      },
      () => {
        window.scrollTo({ top: y, behavior: "instant" });
        document.querySelector(".drawer")?.scrollTo(0, drawerY);
        if (lost) app.notify("위치를 정하면 가까운 곳을 찾아요.", "info");
      },
    );
  } catch (e) {
    if (seq === app.openSeq) app.notify(e.message, "warn");
  }
}
// 처음 열었을 때의 주소.
export function openFromAddress(app) {
  if (location.hash.startsWith("#verify=")) {
    const verifyToken = location.hash.slice(8);
    history.replaceState(null, "", "/#account");
    app.setState({ page: "account", verifyToken });
  } else if (history.state?.nadeuri) app.back();
  else if (location.hash === "#join" || location.hash === "#account")
    app.setState({
      page: "account",
      loginForm: location.hash === "#join" ? "register" : "login",
    });
  else if (/^#(confirmed|reservation)-[a-f0-9-]+$/.test(location.hash))
    app.setState(
      {
        page: location.hash.slice(1).split("-")[0],
        receiptId: location.hash.split("-").slice(1).join("-"),
      },
      () => app.remember(),
    );
  else if(location.hash.startsWith("#store-"))app.showProduct(decodeProductId(location.hash.slice(7)),false);
  else if (["#taste", "#booking", "#explore", "#store", "#support", "#map", "#scratch", "#favorites", "#recent", "#preferences"].includes(location.hash))
    app.go(location.hash.slice(1), false);
  else if (location.hash === "#planner") app.go("planner", false);
  else if (location.pathname.startsWith("/place/"))
    app.setState({ page: "place", fullId: location.pathname.slice(7) }, () =>
      app.remember(),
    );
  else if (location.hash.startsWith("#detail-"))
    { const id=decodeURIComponent(location.hash.slice(8));app.remember(false,"/#home");app.open(id); }
  else app.remember();
}

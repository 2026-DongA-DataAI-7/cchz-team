import { h, btn, icon } from "../shared/ui.js";
import { t } from "../shared/locale.js";
import { allowed } from "../shared/consent.js";
import { Store } from "../features/store.js";
import { ScratchMap } from "../features/scratchMap.js";
import { fit } from "../features/scratch/honors.js";
import { MapExplore } from "../features/mapExplore.js";
import { Planner } from "../features/planner.js";
import { Transactions } from "../features/booking/manage.js";
import { Place } from "../features/place.js";
import { Preferences } from "../features/account.js";
import { Support } from "../features/locale.js";
import { takesBooking } from "../shared/placePolicy.js";
import { Feed, scope, visited } from "../features/feed.js";
import { empty } from "./empty.js";
import { failure } from "./failure.js";
import { homePage } from "./homePage.js";
import { searchPage } from "./searchPage.js";
import { exploreSteps, startOver } from "./exploreSteps.js";
import { accountPage } from "./accountPage.js";

function feedPage(app) {
  const s = app.state;
  return h(Feed, {
    s,
    key: scope(s.user),
    settings: () => app.go(s.user?"account":"preferences",true,"preferences"),
    plan: (plan, booking) => app.usePlan(plan, booking),
    favorite: (id) => app.favorite(id),
    remember: () => app.remember(),
    open:id=>app.open(id),
    hide: (id, on) => app.hide(id, on),
    showAll: () => app.showAll(),
  });
}
function storePage(app) {
  const s = app.state;
  return h(Store,{covered:!!s.detail,user:s.user,id:s.productId,mapKey:s.meta.mapKey,select:id=>app.showProduct(id),open:id=>app.open(id),login:()=>{app.shopReturn=s.productId;app.go("account");}});
}
function mapPage(app) {
  const s = app.state;
  if (s.step) return exploreSteps(app);
  return h(MapExplore,{again:()=>startOver(app),select:app.selectMap,items:s.items,mapKey:s.meta.mapKey,view:app.mapView,onView:view=>{app.mapView=view;}});
}
function scratchPage(app) {
  const s = app.state;
  return h(ScratchMap, { key: s.user?.id || "guest", user: s.user, lang: s.lang, login: () => app.go("account"), notify: (text, type) => app.notify(text, type), refit: (keys) => refit(app, keys) });
}
// 조각을 담거나 지우면 이름 옆의 휘장과 칭호도 서버와 같은 규칙으로 맞춘다.
function refit(app, keys) {
  app.setState(({ user }) => {
    if (!user) return null;
    const next = fit(user, keys);
    return next.badge === (user.badge ?? null) && next.honor === (user.honor ?? null) ? null : { user: { ...user, ...next } };
  });
}
// 휴대폰에는 왼쪽 메뉴가 없어 마이에서 나들이 지도로 들어간다.
function myPage(app) {
  return h("div", null, accountPage(app),
    btn([icon("puzzle"), h("span", null, "나들이 지도"), h("small", null, "여행한 지역을 긁어 모아요.")], () => app.go("scratch"), "scratch-link"));
}
function plannerPage(app) {
  const s = app.state;
  if (!s.user)
    return h("section",{className:"panel plannerLogin"},
      h("h1",null,t("일정 계획")),
      h("p",null,t(app.heldDraft?"로그인하면 이 일정을 담아 드려요.":"일정 계획은 로그인 후 이용할 수 있어요.")),
      btn(t("로그인하기"),()=>{
        app.shopReturn=null;
        app.plannerReturn=true;
        app.setState({loginForm:"login",verifyToken:null,authError:""});
        app.go("account");
      },"btn primary"));
  return h(Planner, {select:app.selectMap,closeMini:()=>app.setState({mini:null}),view:app.planView,onView:view=>{app.planView=view;},leave:()=>app.remember(),
    show: (id) => app.showBooking(id),
    items: s.items,
    user: s.user,
    prefs: s.prefs,
    favs: s.favs,
    hidden: s.hidden,
    mapKey:s.meta.mapKey,open:id=>app.open(id),
    key: (s.user?.id || "guest") + (s.planRevision || 0),
  });
}
function bookingPage(app) {
  const s = app.state;
  return h(Transactions, {
    openPlace: (id) => app.open(id),
    explore: () => app.go("explore"),
    key: (s.user?.id || "guest") + s.page + s.receiptId,
    items: s.items,
    hidden: s.hidden,
    prefs: s.prefs,
    receiptId: s.receiptId,
    completed: s.page === "confirmed",
    show: (id) => app.showBooking(id),
    go: (p) => app.go(p),
    user: s.user,
  });
}
function supportPage(app) {
  const s = app.state;
  return h(Support, {
    booking: takesBooking(s.meta),
    user: s.user,
    ticketId: s.supportTicket,
    login: () => app.go("account"),
  });
}
function fullPlacePage(app) {
  const s = app.state;
  return h(Place, {
    key: s.fullId,
    items: s.items,
    prefs: s.prefs,
    favs: s.favs,
    hidden: s.hidden,
    hide: (id, on) => app.hide(id, on),
    toggle: (id) => app.favorite(id),
    version: s.meta.tagRegistry,
    seen: (id) => {
      app.setState({
        recent: visited(app.state.user, s.recent, id),
      });
    },
    id: s.fullId,
    user: s.user,
    mapKey: s.meta.mapKey,
    booking: s.meta.booking,
    home: () => location.assign("/"),
    login: () => app.go("account"),
    checkPhone: () => app.checkPhone(),
    favorite: () => app.favorite(s.fullId),
    saved: s.favs.includes(s.fullId),
    notify: (text, type) => app.notify(text, type),
    refresh: () => app.refreshTags(),
    explore: (k) => app.go(k),
    plan: async (p) => {
      if(!s.user)return app.go("planner");
      if (await app.addToPlan(p))
        app.go("planner");
    },
    reserve: async (date, seed) => {
      await app.open(s.fullId, date, seed);
      if (
        app.state.detail?.place.id === s.fullId &&
        app.state.detail.offer
      )
        app.beginCheckout();
    },
  });
}
function preferencePage(app) {
  const s = app.state;
  return h(Preferences, {
    guest: !s.user,
    allowed: allowed(s.user),
    tags: s.meta?.tags || [],
    registry: s.meta?.tagRegistry,
    saved: (prefs) => app.savePreferences(prefs),
    consent: (on) => app.setConsent(on),
  });
}
// 찜한 콘텐츠와 최근 본 콘텐츠.
function savedPage(app) {
  const s = app.state;
  return h(
    "div",
    null,
    h(
      "h1",
      null,
      s.page === "recent"
        ? "최근 본 콘텐츠"
        : "찜한 콘텐츠",
    ),
    s.page==="favorites"&&s.favs.length>0&&h("details",{className:"nearby45"},h("summary",null,"찜한 장소 지도 보기"),h(MapExplore,{select:app.selectMap,items:s.items.filter(p=>s.favs.includes(p.id)),mapKey:s.meta.mapKey})),
    h(
      "section",
      { className: "section" },
      (s.page === "recent" ? s.recent : s.favs)
        .length
        ? app.cards(
            (s.page === "recent"
              ? s.recent
              : s.favs
            )
              .map((id) =>
                s.items.find((x) => x.id === id),
              )
              .filter(Boolean),
          )
        : empty(s.page === "recent" && !allowed(s.user)
            ? "맞춤 추천을 켜면 최근 본 장소가 저장돼요."
            : "아직 저장된 콘텐츠가 없어요."),
    ),
  );
}
const pages = {
  home: homePage, taste: feedPage, store: storePage, search: searchPage, explore: searchPage, map: mapPage, scratch: scratchPage,
  planner: plannerPage, account: myPage, booking: bookingPage, confirmed: bookingPage, reservation: bookingPage,
  support: supportPage, place: fullPlacePage, preferences: preferencePage, favorites: savedPage, recent: savedPage,
};
// 주소에 해당하는 화면을 고른다. 화면 함수는 app의 상태를 읽고 메서드를 부를 뿐, 상태를 따로 갖지 않는다.
export function pageBody(app) {
  const s = app.state;
  if (!s.meta) return h("div",{className:"pageLoading"},s.unloaded?failure(s.unloaded,()=>location.reload()):empty("서비스 데이터 불러오는 중…"));
  return (pages[s.page] || savedPage)(app);
}

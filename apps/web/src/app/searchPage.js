import { h, btn, categoryIcon } from "../shared/ui.js";
import { t } from "../shared/locale.js";
import { exploreTree as tree, displayKey, emptyKinds, travelParents } from "../shared/categories.js";
import { distanceText, nearby } from "../shared/geo.js";
import { areaFor, areaOptions, provinceFor } from "../shared/regions.js";
import { AreaField } from "../features/areaPick.js";
import { NearbyFilter } from "../features/nearby.js";
import { TagStrip } from "../features/search/tagStrip.js";
import { sorting, NEAREST, sortWith, sortable, ordered, orderedByMatch, answersTags, defaults, scopedRegistry, tagSections, categoryGroup } from "../features/search/model.js";
import { recommendations } from "../features/search/banners/data.js";
import { Suggestions } from "../features/search/banners/panel.js";
import { FESTIVAL, todayInKorea } from "../shared/festival.js";
import { photoFirst, takesBooking } from "../shared/placePolicy.js";
import { FestivalTabs, splitByState, currentTab, inPeriodOrder } from "../features/festival.js";
import { exploreSteps, startOver } from "./exploreSteps.js";
import { Restart } from "../features/search/picker.js";
import { empty } from "./empty.js";
import { memoLast } from "../shared/memo.js";
import { countTag } from "../features/search/tagCount.js";
import { failure } from "./failure.js";

const field = (name, value, onChange, options) =>
  h(
    "label",
    { className: "field" },
    h("small", null, name),
    h(
      "select",
      { value, onChange: (e) => onChange(e.target.value) },
      options.map((x) => h("option", { key: x, value: x }, x)),
    ),
  );
// 장소가 많으면 화면을 그릴 때마다 전체를 훑는 계산이 느리다. 관련 값이 바뀔 때만 다시 계산한다.
const picksFor = memoLast((items, results, region, page) =>
  recommendations({ results, region, items: page === "explore" ? items.filter((x) => x.group !== "스토어") : items }));
const registryFor = memoLast(scopedRegistry), sectionsFor = memoLast(tagSections);
const areasIn = memoLast((items) => areaOptions(items).map(({ count, ...x }) => x)), areaShown = memoLast(areaFor), provinceAsked = memoLast(provinceFor);
export function searchPage(app) {
  if (app.state.page === "explore" && app.state.step) return exploreSteps(app);
  const s = app.state,
    r = s.results,
    terms = r?.conditions?.tags || s.tags,
    f=s.nearbyFilter, sort=sortWith(s.sort,f,f), original=r?.results||[], distances=f?new Map(nearby(original,f.origin,f.km).map(x=>[x.p.id,x.d])):null,
    found=original.filter(p=>(!f||distances.has(p.id))&&(!s.bookable||!takesBooking(s.meta)||p.nextSlot)),
    // 축제/공연은 태그 대신 기간에 따른 탭으로 나눈다.
    festivals=s.page!=="store"&&displayKey(s.category)===FESTIVAL?splitByState(found):null,
    tab=festivals&&currentTab(festivals,s.festivalTab),
    matches=festivals?festivals[tab]:found,
    display=photoFirst(sort===NEAREST?matches.slice().sort((a,b)=>distances.get(a.id)-distances.get(b.id)):
      festivals?inPeriodOrder(ordered(matches,sort),tab,sort):ordered(matches,sort));
  // 매칭도는 결과를 만든 태그로 보여 준다. 태그를 바꾸면 새 답이 올 때까지 숨긴다.
  const matchTags = answersTags(r, s.tags) ? r.conditions.tags : [];
  const picks = r&&s.page!=="store" ? picksFor(s.items,s.results,s.region,s.page,todayInKorea()) : {};
  const registry = registryFor(s.meta?.tagRegistry,s.items,s.category,s.page,todayInKorea());
  return h(
    "div",
    { id: "result-top" },
    h(
      "div",
      { className: "pagehead" },
      h(
        "div",
        null,
        h("h1", null, s.page==="store"?t("스토어"):s.page === "search" ? "장소 찾기" : "여행 탐색"),
      ),
    ),
    h(
      "div",
      { className: "filterbar" },
      // 시·군까지 글자로 찾아 고른다. 지도에서 고른 지역이 그대로 보인다.
      h("div", { className: "field" }, h("small", null, t("지역")),
        h(AreaField, { value: areaShown(s.region, s.items) || "전체", options: areasIn(s.items), all: "전국", name: "지역", change: (v) => app.setFilter("region", v) })),
      s.page!=="store"&&field(
        "분류",
        categoryGroup(s.category),
        (v) => app.setFilter("category", v),
        ["전체", ...(s.page==="explore"?travelParents:Object.keys(categoryIcon))],
      ),
      tree[categoryGroup(s.category)] && field(
        t("세부 분류"),
        categoryGroup(s.category)===s.category?"전체":displayKey(s.category),
        v=>app.setFilter("category",v==="전체"?categoryGroup(s.category):v),
        ["전체",...tree[categoryGroup(s.category)]],
      ),
      field("방문 방식", s.visit, (v) => app.setFilter("visit", v), [
        "전체",
        "상시",
        "예약",
        ...(takesBooking(s.meta) ? ["나들이 예약", "외부 사전 예약"] : []),
      ]),
      btn("조건 초기화", () =>
        app.run(false, {
          ...defaults(),category:s.page==="store"?"스토어":"전체",bookable:false,nearbyFilter:null,
          draft: "",
          pickerId: s.pickerId + 1,
        }),
      ),
      s.page === "explore" && h(Restart, { again: () => startOver(app) }),
    ),
    h(
      "div",
      { className: "interest391" },
      festivals ? h(FestivalTabs, {
        groups: festivals,
        current: tab,
        change: (festivalTab) => app.setState({ festivalTab, limit: 12 }, () => app.remember()),
      }) : h(TagStrip, {
        key: JSON.stringify([s.pickerId,s.category,s.meta?.tagRegistry?.revision]),
        registry,
        sections: registry && sectionsFor(registry,s.items,s.category,todayInKorea()),
        selected: s.tags,
        change: (tags) => app.setFilter("tags", tags),
        picked: countTag,
      }),
    ),
    r &&
      (r.conditions.exclusions.length > 0 ||
        r.conditions.needsConfirmation ||
        (s.page !== "explore" && r.conditions.region !== "전체" && provinceAsked(r.conditions.region, s.items) !== r.conditions.region)) &&
      !s.busy &&
      h(
        "p",
        { className: "summary-line", "aria-live": "polite" },
        [
          ...new Set(
            [
              r.conditions.region,
              r.conditions.category,
              r.conditions.visit,
              ...terms,
            ].filter((x) => x && x !== "전체"),
          ),
          ...r.conditions.exclusions.map((x) => x + " 제외"),
        ].join(" · "),
      ),
    h("div",{className:"row wrap tools46"},
      btn(t("지도 탐색"),()=>app.go("map"),"btn compact46"),
      btn(t("발견"),()=>app.go("taste"),"btn compact46"),
      takesBooking(s.meta)&&h("label",{className:"row"},h("input",{type:"checkbox",checked:!!s.bookable,onChange:e=>app.setState({bookable:e.target.checked,limit:12})}),t("지금 예약 가능"))),
    h(NearbyFilter,{value:f,reset:s.pickerId,onChange:nearbyFilter=>app.setState(old=>({nearbyFilter,limit:12,sort:sortWith(old.sort,old.nearbyFilter,nearbyFilter)}),()=>app.remember())}),
    s.busy && !r
      ? h(
          "div",
          { className: "cards" },
          [1, 2, 3].map((x) => h("div", { className: "skeleton", key: x })),
        )
      : !r && s.failed
      ? failure(s.failed, () => app.run(false))
      : h(
          "div",
          { className: "results391"+(picks.theme || picks.stops ? " withSuggestions":""), "aria-busy": s.busy },
          h(
            "section",
            { className: "section" },
            h(
              "div",
              { className: "row between" },
              h("h2", null, `검색 결과 ${matches.length}개`),
              h(
                "select",
                {
                  className: "sort391",
                  "aria-label": "검색 결과 정렬",
                  value: sort,
                  onChange: (e) =>
                    app.setState({ sort: e.target.value }, () =>
                      app.remember(),
                    ),
                },
                ...(f ? [NEAREST, ...sorting] : sorting).map((v) =>
                  h("option", { key: v, value: v, disabled: v !== sort && !sortable(matches, v) }, v)),
              ),
            ),
            orderedByMatch({tags:s.tags,q:s.q,sort,distance:sort===NEAREST,answered:matchTags,items:display}) &&
              h("p", { className: "hint411" }, "많이 맞는 순서예요"),
            r?.conditions?.needsConfirmation &&
              r?.notice &&
              h("p", { className: "notice" }, r.notice),
            matches.length
              ? h(
                  "div",
                  { key: s.resultRevision, className: "list4" },
                  f?display.slice(0,s.limit).map(p=>h("div",{key:p.id,className:"nearby45-searchcard"},h("small",null,"기준 위치에서 직선 "+distanceText(distances.get(p.id))),app.cards([p],false,false,matchTags))):app.cards(display.slice(0,s.limit),false,false,matchTags),
                )
              : empty(festivals && found.length ? "이 상태의 축제나 공연이 없어요." : emptyKinds(s.items).includes(s.category) ? "아직 등록된 장소가 없어요." : "검색 결과가 없어요. 지역이나 분류를 바꿔 보세요."),
            matches.length > s.limit &&
              btn(
                "결과 더 보기",
                () =>
                  app.setState({ limit: s.limit + 12 }, () =>
                    app.remember(),
                  ),
                "btn more",
              ),
          ),
          s.page!=="store"&&h(Suggestions, {
            picks, s,
            plan: (plan) => app.usePlan(plan),
            themeSearch: (category) =>
              app.run(true, {
                ...defaults(),
                draft: "",
                region: s.region,
                category,
                origin: "explore",
                expanded: innerWidth > 700,
                pickerId: s.pickerId + 1,
              }),
          }),
        ),
  );
}

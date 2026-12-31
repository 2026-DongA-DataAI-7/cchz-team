import { h, btn, icon, row, pill, tag, categoryIcon } from "../shared/ui.js";
import { isEnded } from "../shared/festival.js";
import { pictured } from "../shared/placePolicy.js";
import { t } from "../shared/locale.js";
import { Banner } from "../features/banner.js";
import { NearbyPanel } from "../features/nearby.js";
import { Experiences } from "../features/discovery.js";
import { defaults } from "../features/search/model.js";

export function homePage(app) {
  const s = app.state;
  return h(
    "div",
    null,
    h(Banner, { go: (k) => app.go(k), items:app.state.items, regionSearch:region=>app.run(true,{...defaults(),region,origin:"explore",draft:""}) }),
    h(NearbyPanel,{map:true,items:s.items,prefs:s.prefs,favs:s.favs,taste:true,open:id=>app.open(id),limit:4}),
    h(
      "div",
      { className: "quick-links" },
      ...Object.keys(categoryIcon).map((k) =>
        btn([icon(categoryIcon[k]), k], () => app.go(k), "quick-link"),
      ),
    ),
    s.items.length > 0 &&
      h(Experiences, {
        items: s.items,
        open: (id, date) => location.assign("/place/" + id + "?date=" + date),
      }),
    s.prefs.enabled &&
      s.prefs.tags.length > 0 &&
      h(
        "section",
        { className: "panel taste-panel" },
        h(
          "h2",
          null,
          s.user
            ? s.user.nickname + " · " + t("나의 취향 정보")
            : "나의 취향 정보",
        ),
        row(...app.activeTags(s.prefs.tags).map(tag)),
        btn(
          "저장된 취향으로 추천 받기",
          () =>
            app.startRecommendation({
              q: "",
              tags: app.activeTags(s.prefs.tags),
              region: "전체",
              category: "전체",
              visit: "전체",
            }),
          "btn primary",
        ),
      ),
    h(
      "section",
      { className: "section" },
      h("div", { className: "row between" }, h("h2", null, "관심사로 찾기")),
      row(
        ...(s.meta?.tags || []).slice(0, 8).map((k) =>
          pill("#" + k, () =>
            app.startRecommendation({
              tags: [k],
              q: "",
              region: "전체",
              category: "전체",
              visit: "전체",
            }),
          ),
        ),
      ),
    ),
    h(
      "section",
      { className: "section" },
      h(
        "div",
        { className: "row between" },
        h("h2", null, "경주에서 보내는 하루"),
      ),
      app.cards(
        pictured(s.items.filter(x=>!isEnded(x)&&(x.region==="경주"||x.regionKeys?.includes("경주")))).slice(0,15),
        false,
        true,
      ),
    ),
    h(
      "section",
      { className: "section" },
      h(
        "div",
        { className: "row between" },
        h("h2", null, "우리 술을 만나는 여행"),
        btn("더 보기 →", () => app.go("전통주")),
      ),
      app.cards(
        pictured(s.items.filter((x) => x.category === "전통주" || x.subcategory==="전통주/양조장")).slice(0, 15),
        false,
        true,
      ),
    ),
  );
}

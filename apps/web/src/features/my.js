import {deleteButton} from "../shared/deleteButton.js";
import { h, C, api, btn, icon, photo, local } from "../shared/ui.js";
import { planKey, savedKey, replacePlan, updateSaved } from "../shared/planStore.js";
import { storedPlan } from "./planModel.js";
import { ask } from "../shared/dialog.js";
import { t } from "../shared/locale.js";
import { rating, stars } from "./reviews.js";
import { Events } from "./events.js";
import { Transactions } from "./booking/manage.js";
import { Preferences } from "./account.js";
import { allowed } from "../shared/consent.js";
import { visits, resolvePlaces } from "./memberModel.js";
import { Password } from "./password.js";
import { Notices, ProfilePhoto } from "./profile4.js";
import { Names, Portrait, Showcase } from "./showcase.js";
import { LocationUse, Marketing, NicknameForm } from "./settings.js";
import { withChoices } from "../shared/switches.js";
import { takesBooking } from "../shared/placePolicy.js";
export { Password };
const menus = [
  [
    "나의 여행",
    [
      ["overview", "이용 현황", "home"],
      ["transactions", "예약·구매 내역", "bag"],
      ["plans", "나의 여행 계획", "map"],
      ["favorites", "찜한 콘텐츠", "heart"],
      ["recent", "최근 본 콘텐츠", "clock"],
    ],
  ],
  [
    "나의 활동",
    [
      ["reviews", "작성한 리뷰", "star"],
      ["preferences", "나의 취향", "palette"],
      ["support", "알림", "bell"],
    ],
  ],
  ["계정 관리", [["security", "회원정보 및 보안", "lock"]]],
];
const titles = Object.fromEntries([
  ...menus.flatMap((x) => x[1]),
  ["profile", "프로필 관리"],
]);
function symbol(i) {
  const paths = {
    star: "M12 3l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z",
    bell: "M5 10a7 7 0 0114 0v4l2 4H3l2-4z M10 21h4",
    lock: "M5 10h14v11H5z M8 10V7a4 4 0 018 0v3 M12 14v3",
  };
  return paths[i]
    ? h(
        "svg",
        { className: "ico", viewBox: "0 0 24 24", "aria-hidden": true },
        h("path", { d: paths[i] }),
      )
    : icon(i);
}
const empty = (name, text) =>
  h("div", { className: "blank392" }, symbol(name), h("span", null, text));
const box = (...kids) => h("section", { className: "box392" }, ...kids);
export class MyActivity extends C {
  state = { reviews: null, records: null, msg: "" };
  // The saved plans live in this browser, so another window may have changed them.
  plansChanged = (e) => {
    const key = savedKey(planKey(this.props.s.user));
    if (e.key === null || e.key === "nadeuri-v1:" + key) this.forceUpdate();
  };
  componentDidMount() {
    this.load();
    window.addEventListener("storage", this.plansChanged);
  }
  componentWillUnmount() {
    window.removeEventListener("storage", this.plansChanged);
  }
  componentDidUpdate(prev) {
    if (prev.s.accountTab !== this.props.s.accountTab) {
      this.setState({ msg: "", section: 0 });
      this.load();
      this.nav
        ?.querySelector("[aria-current]")
        ?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }
  async load() {
    const tab = this.props.s.accountTab;
    if (tab !== "overview" && tab !== "reviews") return;
    const version = (this.version = (this.version || 0) + 1);
    await Promise.all(
      [
        ["records", "transactions"],
        ["reviews", "mine"],
      ]
        .filter(([key]) => tab === "overview" || key === "reviews")
        .map(async ([key, url]) => {
          try {
            const result = await api(url);
            if (this.version === version)
              this.setState({ [key]: result, [key + "Fail"]: false });
          } catch {
            if (this.version === version)
              this.setState({ [key]: null, [key + "Fail"]: true });
          }
        }),
    );
  }
  async save(data) {
    try {
      const user = await api("profile", data);
      this.props.updated(user);
      this.setState({ msg: "저장했어요." });
      return true;
    } catch (e) {
      this.setState({ msg: e.message });
    }
  }
  render() {
    const { s, select, go, favorite, openPlace, remember, saved, consent, end } =
      this.props;
    const { user, items, accountTab: tab } = s;
    const { reviews, records, msg } = this.state;
    const { active: activeVisits, upcoming } = visits(records || []);
    const storage = planKey(user),
      plans = local(savedKey(storage), []);
    const favs = resolvePlaces(s.favs, items),
      recent = resolvePlaces(s.recent, items);
    const active = s.meta.tagRegistry?.tags;
    const tags = [
      ...new Set(
        (s.prefs?.tags || [])
          .map((n) =>
            active
              ? active.find((a) => a.name === n || a.aliases?.includes(n))?.name
              : n,
          )
          .filter(Boolean),
      ),
    ];
    const nav = h(
      "aside",
      { className: "memberNav" },
      h(
        "div",
        { className: "who392" },
        h(Portrait, { user }),
        h(
          "div",
          { className: "whoName" },
          h("strong", { translate: "no" }, user.nickname),
          user.tag && h("small", null, "#" + user.tag),
          h(Names, { user }),
        ),
        h(
          "div",
          { className: "whoButtons" },
          btn(
            "프로필 관리",
            () => select("profile"),
            "btn" + (tab === "profile" ? " chosen" : ""),
          ),
          h(Showcase, { user, updated: this.props.updated }),
        ),
      ),
      h(
        "nav",
        { ref: (n) => (this.nav = n), "aria-label": "마이페이지" },
        ...menus.map(([group, list]) =>
          h(
            "div",
            { key: group },
            h("small", null, group),
            ...list.map(([k, n, i]) =>
              btn([symbol(i), n], () => select(k), "memberLink", {
                key: k,
                "aria-current": tab === k ? "page" : undefined,
              }),
            ),
          ),
        ),
      ),
      btn(
        "로그아웃",
        () => end(false).catch((e) => this.setState({ msg: e.message })),
        "exit392",
      ),
    );
    const head = (name, key, action = "전체보기") =>
      h(
        "div",
        { className: "head392" },
        h("h3", null, name),
        btn([action, " ›"], () => select(key), "more392"),
      );
    const places = (rows, preview = false) =>
      rows.length
        ? h(
            "div",
            { className: "mini392" },
            ...rows.map((d) =>
              h(
                "article",
                { key: d.id },
                h(
                  "a",
                  { href: "/place/" + d.id, onClick: remember },
                  photo(d),
                  h(
                    "div",
                    null,
                    h("small", null, d.region, " · ", d.group || d.category),
                    h("strong", null, d.name),
                    rating(d.rating),
                  ),
                ),
                !preview &&
                  btn(
                    icon("heart"),
                    () => favorite(d.id),
                    "fav392" + (s.favs.includes(d.id) ? " on" : ""),
                    {
                      "aria-label": s.favs.includes(d.id)
                        ? "즐겨찾기 해제"
                        : "즐겨찾기 추가",
                    },
                  ),
              ),
            ),
          )
        : empty(
            tab === "favorites" ? "heart" : "clock",
            tab === "favorites"
              ? "아직 찜한 콘텐츠가 없어요."
              : "최근 본 콘텐츠가 없어요.",
          );
    const planList = (rows, full = false) =>
      rows.length
        ? rows.map((p) =>
            h(
              "div",
              { key: p.name, className: "line392" },
              btn(
                [
                  icon("map"),
                  h(
                    "span",
                    null,
                    h("strong", { translate: "no" }, p.name),
                    h("small", null, p.region, " · ", p.length, " · ", p.start),
                  ),
                ],
                async () => {
                  try {
                    const done = await replacePlan(storage, async (old) =>
                      old?.days?.flat().length &&
                      !(await ask("현재 일정을 불러온 일정으로 교체할까요?"))
                        ? null
                        : { ...storedPlan(p), name: p.name },
                    );
                    if (done) go("planner");
                  } catch (e) {
                    this.setState({ msg: e.message });
                  }
                },
                "open392",
              ),
              full &&
                deleteButton("저장한 일정을 삭제할까요?", async () => {
                  await updateSaved(storage, rows => rows.filter(x => x.name !== p.name));
                  this.forceUpdate();
                }, {description:p.name}),
            ),
          )
        : empty("map", "저장한 여행 계획이 없어요.");
    const pending = (k) =>
      this.state[k + "Fail"]
        ? btn("다시 시도", () => this.load())
        : "불러오는 중…";
    const contents = () => {
      switch (tab) {
        case "transactions":
          return box(
            h(Transactions, {
              embedded: true,
              items,
              prefs: s.prefs,
              go,
              show: this.props.show,
              user,
              openPlace,
              explore: () => go("explore"),
            }),
          );
        case "plans":
          return box(
            btn("일정 계획", () => go("planner"), "btn primary"),
            planList(plans, true),
          );
        case "favorites":
          return box(places(favs));
        case "recent":
          return box(places(recent));
        case "preferences":
          return h(Preferences, {
            embedded: true,
            allowed: allowed(s.user),
            tags: s.meta.tags,
            registry: s.meta.tagRegistry,
            saved,
            consent,
          });
        case "support":
          return box(h(Events, { show: this.props.show, openTicket: id => go("support", id) }));
        case "reviews":
          return box(
            !reviews
              ? pending("reviews")
              : reviews.length
                ? reviews.map((r) =>
                    h(
                      "a",
                      {
                        key: r.id,
                        className: "review392",
                        href: "/place/" + r.place + "#reviews",
                        onClick: remember,
                      },
                      h(
                        "strong",
                        null,
                        items.find((x) => x.id === r.place)?.name || r.name,
                      ),
                      stars(r.score),h("small",null,r.score," / 5"),
                      h("p", { translate: "no" }, r.text),
                    ),
                  )
                : empty("star", "아직 작성한 리뷰가 없어요."),
          );
        case "profile":
        case "security": {
          const names = [
            "프로필 관리",
            "회원정보 변경",
            "비밀번호 변경",
            "알림 설정",
            "개인정보 및 보안",
          ];
          const section = this.state.section || 0;
          return box(
            h(
              "div",
              { className: "settings41" },
              h(
                "nav",
                null,
                ...names.map((name, i) =>
                  btn(
                    name,
                    () => this.setState({ section: i, msg: "" }),
                    section === i ? "btn chosen" : "btn",
                    { key: i, "aria-pressed": section === i },
                  ),
                ),
              ),
              h(
                "section",
                { key: section },
                h("h3", null, names[section]),
                section === 0 &&
                  h(ProfilePhoto, { user, save: (d) => this.save(d) }),
                section === 1 &&
                  h(NicknameForm, { user, save: (d) => this.save(d) }),
                section === 2 && h(Password),
                section === 3 &&
                  h(Notices, { user: withChoices(user, s.choosing), flip: this.props.flip }),
                section === 4 &&
                  h(
                    "div",
                    null,
                    h(Marketing, { user: withChoices(user, s.choosing), flip: this.props.flip }),
                    h(LocationUse),
                    user.role === "member" &&
                      h("div", { className: "leave411" }, deleteButton("시연 계정과 활동 내역을 삭제할까요?", () => end(true), {label:"회원 탈퇴 (시연)"})),
                  ),
              ),
            ),
          );
        }
        default:
          return h(
            "div",
            { className: "overview392" },
            h(
              "div",
              { className: "stats392" },
              ...[
                [
                  "transactions",
                  "예약 내역",
                  "bag",
                  records ? activeVisits.length : null,
                ],
                ["favorites", "찜한 콘텐츠", "heart", favs.length],
                ["reviews", "작성한 리뷰", "star", reviews?.length],
              ].map(([k, n, i, v]) =>
                btn(
                  [symbol(i), h("span", null, n), h("strong", null, v ?? "–")],
                  () => select(k),
                  "stat392",
                  { key: k },
                ),
              ),
            ),
            (takesBooking(this.props.s.meta) || upcoming.length > 0) && box(
              head("다가오는 예약", "transactions"),
              !records
                ? pending("records")
                : upcoming.length
                  ? upcoming
                      .slice(0, 2)
                      .map((r) =>
                        btn(
                          [
                            icon("clock"),
                            h(
                              "span",
                              null,
                              h("strong", null, r.name),
                              h("small", null, r.date, " · ", r.time),
                            ),
                          ],
                          () => this.props.show(r.id),
                          "open392",
                          { key: r.id },
                        ),
                      )
                  : empty("bag", "다가오는 예약이 없어요."),
            ),
            box(head("저장된 여행 계획", "plans"), planList(plans.slice(0, 2))),
            box(
              head("나의 관심 태그", "preferences", "관리하기"),
              tags.length
                ? h(
                    "div",
                    { className: "chips392" },
                    ...tags.map((n) => h("span", { key: n }, "#" + t(n))),
                  )
                : empty("palette", "관심 있는 주제를 선택해 보세요."),
            ),
            box(
              head("최근 본 콘텐츠", "recent"),
              places(recent.slice(0, 3), true),
            ),
          );
      }
    };
    return h(
      "div",
      { className: "member392" },
      h("h1", null, "마이페이지"),
      h(
        "div",
        { className: "memberGrid" },
        nav,
        h(
          "div",
          { className: "memberBody" },
          h(
            "h2",
            null,
            tab === "overview" ? "다시 만나 반가워요!" : titles[tab],
          ),
          msg && h("p", { role: "status" }, msg),
          h("div", { key: tab }, contents()),
        ),
      ),
    );
  }
}

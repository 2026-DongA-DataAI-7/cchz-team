import { h, api, btn, icon, store } from "../shared/ui.js";
import { t } from "../shared/locale.js";
import { LocaleMenu } from "../features/locale.js";
import { MemberMenu } from "../features/profile4.js";
import { takesBooking } from "../shared/placePolicy.js";
import { SearchBox } from "./searchBox.js";
import { defaults } from "../features/search/model.js";

export function topBar(app) {
  const s = app.state;
  return h(
    "header",
    { className: "topbar" },
    h("button", { type: "button", className: "logo", onClick: () => app.go("home"), "aria-label": t("나들이 홈") },
      h("img", { src: "/assets/logo.webp", alt: "", width: 333, height: 264 })),
    h("div", { className: "dock-slot" }, h(SearchBox, {
      draft: s.draft,
      change: (draft) => app.setState({ draft }),
      search: (draft) => app.run(true, {
        ...defaults(),
        draft,
        chat: false,
        origin: "explore",
        q: draft.trim(),
        expanded: innerWidth > 700,
        pickerId: s.pickerId + 1,
      }),
    })),
    h("div", { className: "header-spacer", "aria-hidden": true }),
    h(
      "div",
      { className: "header-actions" },
      h(LocaleMenu, {
        lang: s.lang,
        currency: s.currency,
        change: (lang, currency) => {
          store("lang", lang);
          store("currency", currency);
          app.setState({ lang, currency });
        },
      }),
      btn("고객센터", () => app.go("support"), "head-link"),
      takesBooking(s.meta) && btn("예약 조회", () => app.go("booking"), "head-link"),
      btn(
        [icon("heart"), h("small", null, "찜")],
        () => app.go("favorites"),
        "head-action",
        { "aria-label": "찜" },
      ),
      btn(
        [icon("history"), h("small", null, "최근 본")],
        () => app.go("recent"),
        "head-action",
        { "aria-label": "최근 본 콘텐츠" },
      ),
      s.user
        ? h(MemberMenu, {
            user: s.user,
            page: s.page,
            inbox: s.page === "account" && s.accountTab === "support",
            select: (tab) => {
              app.go("account", true, tab);
            },
            logout: async () => {
              try {
                await api("logout", {});
                location.assign("/");
              } catch (e) {
                app.notify(e.message, "warn");
              }
            },
          })
        : btn(
            "로그인/회원가입",
            () => {
              app.go("account");
              app.setState({ loginForm: "login", verifyToken: null });
            },
            "btn primary head-login",
          ),
    ),
  );
}

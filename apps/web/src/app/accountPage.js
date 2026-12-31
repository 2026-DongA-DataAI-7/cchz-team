import { h, api, btn, row } from "../shared/ui.js";
import { t } from "../shared/locale.js";
import { forgetAccount } from "../shared/consent.js";
import { MyActivity } from "../features/my.js";
import { Recovery } from "../features/account.js";
import { Join } from "../features/join.js";
import { Policies } from "../features/terms.js";

export function accountPage(app) {
  const s = app.state;
  if (s.user && !s.verifyToken)
    return h(MyActivity, {
      show: (id) => app.showBooking(id),
      key: s.user.id,
      s,
      // 스위치의 값은 flip이 맡는다. 늦게 온 사진이나 닉네임 답의 옛 값으로 덮지 않는다.
      updated: (user) => app.state.user?.id === user.id &&
        app.setState((now) => ({ user: { ...user, alertSettings: now.user.alertSettings, marketing: now.user.marketing } })),
      flip: (patch) => app.flip(patch),
      select: (accountTab) => {
        if(accountTab!==s.accountTab)app.prefReturn=accountTab==="preferences"?{tab:s.accountTab,y:window.scrollY}:null;
        app.setState({ accountTab }, () => {
          app.remember();
          window.scrollTo(0, 0);
        });},
      go: (p, ticketId) => app.go(p, true, "overview", ticketId),
      openPlace: (id) => app.open(id),
      favorite: (id) => app.favorite(id),
      saved: (prefs) => app.savePreferences(prefs),
      consent: (on) => app.setConsent(on),
      remember: () => app.remember(),
      end: async (remove) => {
        if (remove) await api("me", undefined, "DELETE");
        else await api("logout", {});
        // The server has already removed the account, so this screen signs out whatever happens next.
        const closed = !remove || await Promise.resolve(forgetAccount(s.user)).catch(() => false);
        app.signedOut();
        if (!closed) app.notify(t("탈퇴했어요. 일정이 다시 저장되지 않게 이 서비스를 연 다른 창을 닫아 주세요."), "warn");
      },
    });
  if (s.loginForm === "recovery")
    return h(Recovery, {
      close: () => app.setState({ loginForm: "login" }),
    });
  if (s.loginForm === "register" || s.verifyToken)
    return h(Join, {
      token: s.verifyToken,
      close: () => {
        history.replaceState(history.state, "", "/#account");
        app.setState({ verifyToken: null, loginForm: "login" });
      },
    });
  return h(
    "section",
    { className: "join" },
    h("h1", null, "로그인"),
    h(
      "form",
      { onSubmit: (e) => app.auth(e) },
      h(
        "label",
        null,
        "아이디",
        h("input", { name: "id", required: true, autoComplete: "username" }),
      ),
      h(
        "label",
        null,
        "비밀번호",
        h("input", {
          name: "password",
          type: "password",
          required: true,
          autoComplete: "current-password",
        }),
      ),
      s.authError && h("p", { role: "alert" }, s.authError),
      h("button", { className: "btn primary" }, "로그인"),
    ),
    row(
      btn("회원가입", () =>
        app.setState({ loginForm: "register", authError: "" }),
      ),
      btn(
        "아이디·비밀번호 찾기",
        () => app.setState({ loginForm: "recovery" }),
        "textlink",
      ),
    ),
    h(
      "div",
      { className: "social-options" },
      h("div", null, "간편 로그인"),
      ...["Google 로그인", "네이버 로그인"].map((v, i) =>
        btn(
          [h("b", null, i ? "N" : "G"), v, h("small", null, "준비 중")],
          null,
          i ? "naver" : "google",
          { key: v, disabled: true },
        ),
      ),
    ),
    h(Policies),
  );
}

import { Tickets } from "./help.js";
import { h, C, btn } from "../shared/ui.js";
import { languages, currencies, t } from "../shared/locale.js";
export class LocaleMenu extends C {
  constructor(p) {
    super(p);
    this.state = { open: false };
  }
  render() {
    const p = this.props,
      c = currencies.find((x) => x[0] === p.currency) || currencies[0];
    return h(
      "div",
      { className: "locale-wrap" },
      btn(
        [
          h("img", {
            className: "flag",
            src: "/assets/flag-" + c[2] + ".svg",
            alt: c[0],
          }),
          c[0],
          h("span", null, "⌄"),
        ],
        () => this.setState({ open: !this.state.open }),
        "locale-trigger",
      ),
      this.state.open &&
        h(
          "div",
          { className: "locale-popup" },
          h(
            "div",
            { className: "row between" },
            h("h3", null, "언어"),
            btn("✕", () => this.setState({ open: false }), "iconbtn"),
          ),
          h(
            "div",
            { className: "locale-grid" },
            languages.map(([v, n]) =>
              btn(
                n,
                () => p.change(v, p.currency),
                "btn " + (p.lang === v ? "primary" : ""),
                { key: v },
              ),
            ),
          ),
          h("h3", null, "통화"),
          h(
            "div",
            { className: "locale-grid" },
            currencies.map(([v, s, f]) =>
              btn(
                [
                  h("img", {
                    className: "flag",
                    src: "/assets/flag-" + f + ".svg",
                    alt: v,
                  }),
                  s + " " + v,
                ],
                () => p.change(p.lang, v),
                "btn " + (p.currency === v ? "primary" : ""),
                { key: v },
              ),
            ),
          ),
          p.currency !== "KRW" && h("small", null, "환율 미연결 · 원화 기준"),
          btn("적용", () => this.setState({ open: false }), "btn primary"),
        ),
    );
  }
}
export function Support({ user, login, ticketId, booking = true }) {
  return h(
    "div",
    null,
    h(
      "div",
      { className: "pagehead" },
      h(
        "div",
        null,
        h("h1", null, "고객센터"),
        h("p", null, "로컬 시연 · 실제 고객센터에 전달되지 않습니다."),
      ),
    ),
    h(
      "section",
      { className: "panel checkout" },
      h("h2", null, "공지사항"),
      h("p", null, "현재 모든 결제는 가상 시연입니다."),
    ),
    h(
      "section",
      { className: "panel checkout" },
      h("h2", null, "자주 묻는 질문"),
      h("h3", null, "예약 조회 안내"),
      h("p", null, booking ? "비회원도 이메일 인증 후 예약 내역을 조회할 수 있습니다." : t("온라인 예약은 준비 중이에요.")),
      h("h3", null, "결제 안내"),
      h("p", null, "현재 모든 결제는 가상 시연입니다."),
    ),
    h(
      "section",
      { className: "panel checkout" },
      h("h2", null, "문의하기"),
      user ? h(Tickets, { ticketId, key:user.id }) : btn("로그인 후 문의하기", login),
    ),
  );
}

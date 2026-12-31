import { latest } from "../shared/latest.js";
import { h, C, api, btn, row } from "../shared/ui.js";
import { Switch } from "../shared/switches.js";
export const countText = (n) => (n > 99 ? "99+" : String(n));
const labels = {
  all: "전체 알림",
  order: "주문 요청",
  booking: "예약 내역",
  cancel: "취소 및 환불",
  schedule: "일정 안내",
  review: "리뷰",
  reply: "문의 답변",
  recommend: "취향 추천 알림",
  promo: "이벤트 및 혜택",
  pending: "이용 미처리",
  approval: "승인 및 반려",
  report: "신고 접수",
  inquiry: "신규 문의",
};
const roles = {
  member: [
    "order",
    "booking",
    "cancel",
    "schedule",
    "review",
    "reply",
    "recommend",
    "promo",
  ],
  partner: [
    "order",
    "booking",
    "cancel",
    "schedule",
    "pending",
    "review",
    "inquiry",
    "approval",
    "reply",
  ],
  admin: ["approval", "report", "inquiry", "pending", "reply"],
};
export function Switches({ user, flip }) {
  const flags = user.alertSettings || {},
    role = user.role === "root" ? "admin" : user.role;
  return h(
    "section",
    { className: "switches41" },
    ...["all", ...(roles[role] || [])].map((k) => {
      const optional = ["recommend", "promo"].includes(k);
      // 마케팅 동의가 꺼져 있으면 꺼진 것으로만 보여 준다. 저장된 선택은 바꾸지 않는다.
      const blocked = k === "promo" && !user.marketing?.on;
      const on = (flags[k] ?? !optional) && flags.all !== false && !blocked;
      return h(
        "label",
        { key: k },
        labels[k],
        optional &&
          h("small", null, blocked ? "개인정보 및 보안에서 마케팅 동의를 켜야 받을 수 있어요." : "선택"),
        h(Switch, {
          on,
          disabled: blocked || (k !== "all" && flags.all === false),
          change: (value) => flip({ [k]: value }),
        }),
      );
    }),
  );
}
export class Events extends C {
  state = { items: [], filter: "" };
  asks = latest();
  sync = async () => {
    const current = this.asks();
    try {
      const { notifications } = await api("notifications");
      if (current()) this.setState({ items: notifications, error: "" });
    } catch (e) {
      if (current()) this.setState({ error: e.message });
    }
  };
  componentDidMount() {
    this.sync();
    this.timer = setInterval(this.sync, 12000);
  }
  componentWillUnmount() {
    this.asks();
    clearInterval(this.timer);
  }
  async mark(x, go = false) {
    try {
      await api("notifications/read", x ? { id: x.id } : { all: true });
      await this.sync();
      window.dispatchEvent(new Event("inbox-change"));
      if (go) {
        const t = x.target;
        if (this.props.office) {
          this.props.select(t);
          this.setState({ open: false });
          return;
        }
        if (typeof t.page === "number") {
          const { user } = await api("me");
          location.assign(user.role === "partner" ? "/partner" : "/admin");
          return;
        }
        if(t.page==="store"){location.assign("/#store-"+encodeURIComponent(t.id));return;}
        if (t.page === "ticket") {
          if(this.props.openTicket) this.props.openTicket(t.id);
          else location.assign("/#support");
          return;
        }
        if (t.page === "booking")
          this.props.show
            ? this.props.show(t.id)
            : location.assign("/#reservation-" + t.id);
        if (t.page === "review" || t.page === "place")
          location.assign(
            "/place/" +
              encodeURIComponent(t.id) +
              (t.page === "review" ? "#reviews" : ""),
          );
      }
    } catch (e) {
      this.setState({ error: e.message });
    }
  }
  render() {
    const { office, user, flip } = this.props,
      { items, filter, open } = this.state;
    const n = items.filter((x) => !x.readAt).length;
    const visible = items.filter((x) => !filter || filter === x.type);
    return h(
      "section",
      { className: "events41" + (office ? "" : " memberEvents43") },
      office &&
        btn("알림" + (n ? " " + countText(n) : ""), () => {
          this.sync();
          this.setState({ open: !open });
        }),
      (!office || open) &&
        h(
          "div",
          { className: office ? "officeBox41" : "" },
          row(
            h("h3", null, "알림 내역"),
            n > 0 && btn("모두 읽음", () => this.mark(null), "textlink"),
            office && btn("닫기", () => this.setState({ open: false })),
          ),
          items.length > 0 &&
            h(
              "select",
              {
                "aria-label": "알림 유형",
                value: filter,
                onChange: (e) => this.setState({ filter: e.target.value }),
              },
              h("option", { value: "" }, "전체"),
              ...[...new Set(items.map((x) => x.type))].map((k) =>
                h("option", { key: k, value: k }, labels[k]),
              ),
            ),
          this.state.error,
          !visible.length && h("p", null, "해당 내역이 없습니다."),
          ...visible.map((x) =>
            h(
              "article",
              { key: x.id, className: x.readAt ? "" : "unread41" },
              btn(
                [
                  x.text,
                  h(
                    "small",
                    null,
                    new Date(x.at).toLocaleString(undefined, {
                      timeZone: "Asia/Seoul",
                    }),
                  ),
                ],
                () => this.mark(x, true),
                "textlink",
              ),
              !x.readAt && btn("읽음", () => this.mark(x), "btn"),
            ),
          ),
          office && user && h(Switches, { user, flip }),
        ),
    );
  }
}

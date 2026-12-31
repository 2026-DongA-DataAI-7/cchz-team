
import { latest } from "../../shared/latest.js";
import { C, h, btn, api } from "../../shared/ui.js";
import { money } from "../../shared/locale.js";
import { visits } from "../memberModel.js";
import { GuestAuth } from "../transactions.js";
import { Summary } from "./summary.js";
import { Complete, Suggestions } from "./complete.js";
import { Linked } from "./linked.js";

const tabs = ["예약 진행 중", "지난 예약", "취소 및 환불"];
const link = (r, label, review = false) =>
  h(
    "a",
    {
      className: "btn",
      href:
        "/place/" + encodeURIComponent(r.placeId) + (review ? "#reviews" : ""),
    },
    label,
  );
export class Transactions extends C {
  state = { tab: 0, loading: true };
  componentDidMount() {
    this.load();
    this.tick = setInterval(() => {
      if (!this.state.cancelling) this.forceUpdate();
    }, 30000);
    window.addEventListener("pageshow", this.resume);
  }
  componentWillUnmount() {
    clearInterval(this.tick);
    window.removeEventListener("pageshow", this.resume);
  }
  resume = (e) => {
    if (e.persisted) this.load();
  };
  asks = latest();
  async load() {
    const current = this.asks();
    try {
      const records = await api("transactions");
      if (current()) this.setState({ records, auth: false, error: "", loading: false });
    } catch (e) {
      if (current()) this.setState({
        auth: !this.props.user,
        error: e.message,
        loading: false,
      });
    }
  }
  async cancel(e, r) {
    e.preventDefault();
    if (this.state.busy) return;
    const reason = e.target.elements.reason.value.trim();
    if (!reason) return this.setState({ error: "취소 사유를 입력하세요." });
    this.setState({ busy: true, error: "" });
    try {
      const record = await api("transactions/action", {
        id: r.id,
        action: "cancel",
        reason,
      });
      // A list asked for before the cancellation would show the booking as active again.
      this.asks();
      this.setState((s) => ({
        records: s.records.map((x) => (x.id === r.id ? record : x)),
        cancelling: false,
        busy: false,
      }));
      window.scrollTo(0, 0);
    } catch (e) {
      this.setState({ error: e.message, busy: false });
    }
  }
  detail(r, p) {
    const { user, go, items, prefs } = this.props;
    const cancelled = r.status === "cancelled";
    const stop = () => this.setState({ cancelling: false, error: "" });
    return h(
      "div",
      { className: "bkPage" },
      h("h1", null, this.state.cancelling ? "예약 취소 확인" : "예약 상세"),
      h(
        "section",
        { className: "bkBox" },
        h(Summary, { r, p }),
        this.state.cancelling
          ? h(
              "form",
              { className: "bkCancel", onSubmit: (e) => this.cancel(e, r) },
              h(
                "label",
                null,
                "취소 사유",
                h("textarea", {
                  required: true,
                  maxLength: 200,
                  name: "reason",
                  placeholder: "개인정보는 입력하지 마세요.",
                }),
              ),
              h(
                "div",
                { className: "bkTotal" },
                h("b", null, "가상 환불 예정 금액"),
                h("strong", null, money(r.amount)),
              ),
              h("p", null, "취소 후에는 되돌릴 수 없습니다."),
              this.state.error && h("p", { role: "alert" }, this.state.error),
              h(
                "div",
                { className: "bkActions" },
                btn("예약 유지", stop, "btn", { disabled: this.state.busy }),
                h(
                  "button",
                  { className: "btn primary", disabled: this.state.busy },
                  "취소 및 가상 환불 확정",
                ),
              ),
            )
          : h(
              "div",
              { className: "bkFacts" },
              h("div", null, h("b", null, "예약번호"), r.id),
              h(
                "div",
                null,
                h("b", null, "예약자"),
                user ? h("span", { translate: "no" }, user.nickname) : "비회원",
              ),
              r.duration &&
                h(
                  "div",
                  null,
                  h("b", null, "예상 소요 시간"),
                  r.duration.min + "~" + r.duration.max + "분",
                ),
              p?.address && h("div", null, h("b", null, "주소"), p.address),
              p?.hours && h("div", null, h("b", null, "운영 시간"), p.hours),
              cancelled &&
                h(
                  "div",
                  null,
                  h("b", null, "가상 환불 금액"),
                  money(r.payment.refunded),
                ),
              cancelled &&
                r.cancelReason &&
                h(
                  "div",
                  null,
                  h("b", null, "취소 사유"),
                  h("span", { translate: "no" }, r.cancelReason),
                ),
              h("p", null, "시연용 전액 가상 환불 · 실제 환불 정책 미확정"),
              h(
                "section",
                { className: "bkActions" },
                p && link(r, "장소 상세 · 주변 둘러보기"),
                
                r.status === "completed" &&
                  p &&
                  user &&
                  link(r, "리뷰 작성", true),
              ),
              visits([r]).upcoming.length > 0 &&
                btn(
                  "예약 취소하기",
                  () => this.setState({ cancelling: true }),
                  "bkQuiet",
                ),
            ),
      ),
      !this.state.cancelling &&
        h(
          "div",
          { className: "bkEnd" },
          btn("예약 내역", () => go("booking"), "btn"),
          btn("여행 탐색 계속하기", () => go("explore"), "textlink"),
        ),
      !this.state.cancelling && p && h(Linked, { base: p, items, prefs, show: (sections) => h(Suggestions, { sections: sections.slice(0, 1) }) }),
    );
  }
  render() {
    const { loading, records, auth, error, tab } = this.state;
    const { items, user, receiptId, completed, show, go, embedded } =
      this.props;
    if (loading) return h("p", null, "불러오는 중…");
    if (auth) return h(GuestAuth, { done: () => this.load() });
    if (!records)
      return h(
        "div",
        null,
        error,
        btn("다시 시도", () => this.load()),
      );
    const place = (r) => items.find((p) => p.id === r.placeId);
    if (receiptId) {
      const r = records.find((x) => x.id === receiptId);
      if (!r)
        return h(
          "div",
          { className: "empty" },
          "예약 내역 없음",
          btn("예약 내역", () => go("booking")),
        );
      const p = place(r);
      return completed && visits([r]).upcoming.length > 0
        ? h(Complete, { ...this.props, r, p, refresh: () => this.load() })
        : this.detail(r, p);
    }
    const list = [
      visits(records).active,
      records.filter((r) => ["completed", "no_show"].includes(r.status)),
      records.filter((r) => ["cancelled", "refunded"].includes(r.status)),
    ][tab];
    return h(
      "div",
      { className: "bkPage bkHistory" },
      !embedded && h("h1", null, "예약 내역"),
      h(
        "div",
        { className: "bkTabs" },
        ...tabs.map((x, i) =>
          btn(
            x,
            () => this.setState({ tab: i }),
            "btn" + (tab === i ? " primary" : ""),
            { key: i, "aria-pressed": tab === i },
          ),
        ),
      ),
      !list.length &&
        h(
          "div",
          { className: "empty" },
          tab === 0 ? "진행 중인 예약이 없어요." : "해당 내역이 없습니다.",
        ),
      ...list.map((r) =>
        h(
          "article",
          { className: "bkBox", key: r.id },
          h(Summary, { r, p: place(r), compact: true }),
          h(
            "div",
            { className: "bkActions" },
            btn("예약 상세보기", () => show(r.id), "btn primary"),
            r.status === "completed" &&
              place(r) &&
              user &&
              link(r, "리뷰 작성", true),
            r.status !== "confirmed" && place(r) && link(r, "다시 예약하기"),
          ),
        ),
      ),
      h(
        "div",
        { className: "bkEnd" },
        btn("여행 탐색 계속하기", () => go("explore"), "textlink"),
        !user &&
          btn(
            "다른 이메일로 조회",
            () => {
              sessionStorage.removeItem("nadeuri-guest");
              this.setState({ records: null, auth: true });
            },
            "textlink",
          ),
      ),
    );
  }
}

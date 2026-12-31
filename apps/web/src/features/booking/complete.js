import { latest } from "../../shared/latest.js";
import { h, C, btn, api } from "../../shared/ui.js";
import { planKey, replacePlan } from "../../shared/planStore.js";
import { ask } from "../../shared/dialog.js";
import { money } from "../../shared/locale.js";
import { rating } from "../reviews.js";
import { visits } from "../memberModel.js";
import { Summary, picture } from "./summary.js";
import { linkedTrips, bookingPlan, durations } from "./recommend.js";
export function Suggestions({ sections }) {
  return sections.map(({ title, rows }) =>
    h(
      "section",
      { key: title, className: "bkLinks" },
      h("h2", null, title),
      h(
        "div",
        { className: "bkTiles" + (rows.length < 3 ? " bkShort" : "") },
        ...rows.map((p) => {
          const price = p.price ?? p.displayPrice;
          return h(
            "a",
            { key: p.id, href: "/place/" + encodeURIComponent(p.id) },
            picture(p),
            h("small", null, p.region, " · ", p.group || p.category),
            h("strong", null, p.name),
            rating(p.rating),
            price != null
              ? h("b", null, money(price))
              : p.visit === "예약" && h("small", null, "사전 예약 필요"),
          );
        }),
      ),
    ),
  );
}
export class Complete extends C {
  state = { busy: false, searchRows: [] };
  componentDidMount() {
    this.rank();
  }
  componentDidUpdate(prev) {
    if (prev.items !== this.props.items || prev.prefs !== this.props.prefs)
      this.rank();
  }
  asks = latest();
  componentWillUnmount() {
    this.asks();
  }
  async rank() {
    const current = this.asks();
    const { p, prefs } = this.props;
    if (!p) return;
    const tags = [
      ...new Set([...p.tags, ...(prefs?.enabled ? prefs.tags : [])]),
    ];
    if (!tags.length) {
      this.setState({ searchRows: [] });
      return;
    }
    try {
      const result = await api("search", { manual: true, tags });
      if (current())
        this.setState({ searchRows: result.results });
    } catch {
      if (current()) this.setState({ searchRows: [] });
    }
  }
  async add(length) {
    if (this.state.busy) return;
    const { r, p, user, go, refresh } = this.props;
    if(!user)return go("planner");
    this.setState({ busy: true, error: "" });
    try {
      // Hidden places stay out of a new course. The booked place itself is always kept.
      const hidden = new Set(this.props.hidden);
      const { local: places } = linkedTrips(
        p,
        this.props.items.filter((x) => !hidden.has(x.id)),
        this.props.prefs,
        [],
        this.state.searchRows,
      );
      const saved = await replacePlan(planKey(user), async (old) => {
        const { merge, ...plan } = bookingPlan(r, p, places, length, old);
        if (
          !merge &&
          old?.days?.flat().length &&
          !(await ask("현재 일정을 예약 일정으로 교체할까요?"))
        )
          return null;
        const records = await api("transactions");
        if (visits(records).upcoming.some((x) => x.id === r.id)) return plan;
        refresh();
        return null;
      });
      if (saved) go("planner");
    } catch (e) {
      this.setState({ error: e.message });
    } finally {
      this.setState({ busy: false });
    }
  }
  render() {
    const { r, p, items, prefs, go, show } = this.props;
    const linked = p
      ? linkedTrips(p, items, prefs, [], this.state.searchRows)
      : null;
    const canPlan = p && visits([r]).upcoming.length > 0;
    return h(
      "div",
      { className: "bkPage" },
      h(
        "header",
        { className: "bkThanks" },
        h("img", {
          src: "/assets/booking-symbol.svg",
          alt: "",
          width: 76,
          height: 76,
        }),
        h("h1", null, "예약이 완료되었습니다!"),
        h("p", null, "나들이와 함께해 주셔서 감사합니다."),
      ),
      h(
        "section",
        { className: "bkBox" },
        h(Summary, { r, p }),
        h(
          "div",
          { className: "bkActions" },
          btn("예약 상세보기", () => show(r.id), "btn primary"),
          canPlan &&
            btn("여행 일정에 담기", () => this.add(), "btn", {
              disabled: this.state.busy,
            }),
        ),
      ),
      this.state.error && h("p", { role: "alert" }, this.state.error),
      linked && h(Suggestions, { sections: linked.sections }),
      canPlan &&
        h(
          "section",
          { className: "bkPlan" },
          h("h2", null, "예약을 중심으로 여행 계획 짜기"),
          h("p", null, "예약 날짜와 시간을 기준으로 일정을 시작해요."),
          h(
            "div",
            null,
            ...durations.map((name) =>
              btn(name, () => this.add(name), "btn", {
                key: name,
                disabled: this.state.busy,
              }),
            ),
          ),
        ),
      h(
        "div",
        { className: "bkEnd" },
        btn("홈으로 돌아가기", () => go("home"), "textlink"),
        btn("여행 탐색 계속하기", () => go("explore"), "textlink"),
      ),
    );
  }
}

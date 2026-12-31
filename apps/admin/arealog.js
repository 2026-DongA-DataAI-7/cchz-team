import { h, C, api, btn } from "/src/shared/ui.js";
import { t } from "/src/shared/locale.js";
import { AREAS } from "/src/features/scratch/areas.js";
import { areaName } from "/src/features/scratch/areaNames.js";
import { fill } from "/src/features/scratch/text.js";
const areas = new Map(AREAS.map((a) => [a.key, a]));
const ACTIONS = { open: "담음", clear: "지움" }, METHODS = { preview: "미리보기로 엶", stay: "3시간 머묾" };
// 회원이 지도 조각을 담고 지운 기록. 보기만 하고 고치지 않는다.
export class AreaLog extends C {
  state = { data: null, failed: false };
  componentDidMount() {
    this.load();
  }
  componentWillUnmount() {
    this.gone = true;
  }
  async load() {
    try {
      const data = await api("admin/areas?member=" + encodeURIComponent(this.props.member.id));
      if (!this.gone) this.setState({ data, failed: false });
    } catch {
      if (!this.gone) this.setState({ failed: true });
    }
  }
  render() {
    const { data, failed } = this.state, { member, close } = this.props;
    return h(
      "section",
      { className: "panel popular411" },
      h("div", { className: "row between" },
        h("h2", null, t("지도 조각 기록") + " · " + member.loginId),
        h("div", { className: "row" }, btn("새로고침", () => this.load()), btn("닫기", close))),
      failed && h("p", { className: "notice", role: "alert" }, "기록을 불러오지 못했어요."),
      data && !data.rows.length && h("p", { className: "quiet" }, "아직 담은 조각이 없어요."),
      data?.more && h("p", { className: "muted" }, fill("최근 {n}건만 보여요.", { n: data.rows.length })),
      data?.rows.length > 0 && h("div", { className: "tag-table-wrap", tabIndex: 0, role: "region", "aria-label": t("지도 조각 기록") },
        h("table", { className: "tag-table" },
          h("thead", null, h("tr", null, ...["한국 시각", "지역", "한 일", "방법"].map((x) => h("th", { key: x }, x)))),
          h("tbody", null, ...data.rows.map((x, i) =>
            h("tr", { key: i },
              h("td", null, new Date(x.at).toLocaleString("sv-SE", { timeZone: "Asia/Seoul" })),
              h("td", null, areas.has(x.area) ? areaName(areas.get(x.area)) : x.area),
              h("td", null, ACTIONS[x.action]),
              h("td", null, METHODS[x.method])))))),
    );
  }
}

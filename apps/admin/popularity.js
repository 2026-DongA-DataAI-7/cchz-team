import { h, C, api, btn } from "/src/shared/ui.js";
import { t } from "/src/shared/locale.js";
// 여행 탐색에서 태그를 켠 횟수. 보기만 하고 고치지 않는다.
export class Popularity extends C {
  state = { data: null, error: "" };
  componentDidMount() {
    this.load();
  }
  async load() {
    try {
      this.setState({ data: await api("admin/tags/popularity"), error: "" });
    } catch (e) {
      this.setState({ error: e.message });
    }
  }
  render() {
    const { data, error } = this.state;
    const when = data?.rankedAt
      ? new Date(data.rankedAt).toLocaleString(undefined, { timeZone: "Asia/Seoul" })
      : t("아직 계산하지 않았어요.");
    return h(
      "section",
      { className: "panel popular411" },
      h("div", { className: "row between" },
        h("h2", null, "태그 인기 집계", data?.sample && h("span", { className: "sample411" }, "가상 집계")),
        btn("새로고침", () => this.load())),
      error && h("p", { className: "notice", role: "alert" }, error),
      data?.sample && h("p", { className: "notice" }, "확인용 가상 집계가 들어 있어요. 실제 이용 기록이 아니에요."),
      data && h("p", { className: "muted" }, t("마지막 순위 계산") + " " + when),
      data && !data.rows.length && h("p", { className: "quiet" }, "아직 집계가 없어요."),
      data?.rows.length > 0 && h("p", { className: "muted" }, "최근 30일은 새벽 4시 기준 전날까지의 합계이고 의심 날짜는 빠져요."),
      data?.rows.length > 0 && h("div", { className: "tag-table-wrap", tabIndex: 0, role: "region", "aria-label": "태그 인기 집계" },
        h("table", { className: "tag-table" },
          h("thead", null, h("tr", null, ...["순위", "태그", "최근 30일", "오늘", "종합", "상태"].map((x) => h("th", { key: x }, x)))),
          h("tbody", null, ...data.rows.map((x) =>
            h("tr", { key: x.id },
              h("td", null, x.rank ?? "–"),
              h("td", null, "#" + x.name, !x.active && h("small", null, " ", "삭제된 태그")),
              ...[x.recent, x.today, x.total].map((n, i) => h("td", { key: i }, n.toLocaleString("ko-KR"))),
              h("td", null, x.suspicious.length
                ? h("span", { className: "warn411" }, t("의심") + " " + x.suspicious.join(", "))
                : "정상")))))),
    );
  }
}

import { h, C, btn, row } from "../../shared/ui.js";
import { t } from "../../shared/locale.js";
import { byPopularity, collapsed, chosen, TOP_TAGS } from "./tagOrder.js";
import { slide } from "../../shared/slide.js";
import { toggled } from "../tags.js";
// 여행 탐색의 태그. 접으면 한 줄, 펼치면 메뉴별 상위 태그를 보여 준다.
export class TagStrip extends C {
  constructor(p) {
    super(p);
    this.state = { q: "", more: false, count: TOP_TAGS, at: {} };
  }
  componentDidMount() {
    this.fit();
    this.refit = () => this.fit();
    if (window.ResizeObserver) (this.observer = new ResizeObserver(this.refit)).observe(this.box);
    // 글꼴이 늦게 오면 폭은 그대로여도 글자 너비가 달라진다.
    this.fonts = () => { if (this.box) { this.fitted = null; this.fit(); } };
    document.fonts?.ready.then(this.fonts);
    document.fonts?.addEventListener("loadingdone", this.fonts);
  }
  componentWillUnmount() {
    this.observer?.disconnect();
    document.fonts?.removeEventListener("loadingdone", this.fonts);
  }
  // 태그 자리가 바뀌면 전 자리에서 미끄러져 온다. 한 줄에 맞추는 중간 단계는 건너뛴다.
  componentWillUpdate() {
    if (!this.fitting) this.moved = slide(this.list);
  }
  componentDidUpdate() {
    if (this.fit()) return;
    this.moved?.();
    this.moved = null;
  }
  // 둘째 줄로 넘어간 태그가 없을 때까지 개수를 줄인다. 고른 태그는 넘쳐도 모두 보인다.
  fit() {
    this.fitting = false;
    const chips = [...(this.list?.children || [])];
    if (this.state.more || !chips.length) return false;
    const { sections = [], selected = [] } = this.props;
    const key = JSON.stringify([this.box.clientWidth, selected, sections.map((x) => x.tags.map((tag) => tag.name))]);
    const wrapped = chips.findIndex((el) => el.offsetTop > chips[0].offsetTop);
    let count = this.state.count;
    if (this.fitted !== key) {
      this.fitted = key;
      count = TOP_TAGS;
    }
    if (count === this.state.count && wrapped >= 0) count = Math.min(count, Math.max(selected.length, wrapped));
    if (count === this.state.count) return false;
    this.fitting = true;
    this.setState({ count });
    return true;
  }
  chip(tag, section, off = false) {
    const { selected = [], change, picked } = this.props, on = selected.includes(tag.name) && !off;
    return h("button", {
      key: tag.id, type: "button", className: "pill" + (on ? " active" : ""), "aria-pressed": on, "data-tag": tag.id,
      disabled: off, title: off ? t("이미 고른 태그예요") : undefined,
      onClick: () => {
        if (section) this.setState({ at: { ...this.state.at, [tag.id]: section } });
        toggled(tag, { selected, change, picked });
      },
    }, "#" + tag.name);
  }
  chips(tags) {
    return h("div", { className: "row wrap", ref: (el) => (this.list = el) }, ...tags.map((tag) => this.chip(tag)));
  }
  // 같은 태그가 여러 메뉴에 있으면 누른 자리 한 곳만 켜고 나머지는 눌리지 않게 둔다. 자리는 바꾸지 않는다.
  // 다른 곳에서 골랐으면 처음 나오는 메뉴에서 켠다.
  homes(sections, selected) {
    const { at } = this.state, home = new Map();
    for (const { name, tags } of sections) for (const tag of tags)
      if (selected.includes(tag.name) && (!home.has(tag.id) || at[tag.id] === name)) home.set(tag.id, name);
    return home;
  }
  opened(top) {
    const { registry, sections, selected = [] } = this.props, all = registry?.tags || [];
    const q = this.state.q.trim().toLowerCase().replace(/^#/, "");
    if (q) {
      const found = all.filter((tag) => [tag.name, ...tag.aliases, ...Object.values(tag.translations)].some((x) => x.toLowerCase().includes(q)));
      return found.length ? this.chips(found) : h("small", null, "검색 결과 없음");
    }
    if (sections.length < 2) return this.chips([...new Set([...chosen(all, selected), ...top])]);
    const rest = chosen(all, selected).filter((tag) => !top.includes(tag)), home = this.homes(sections, selected);
    return h("div", { className: "tag-groups" },
      rest.length > 0 && h("div", { className: "row wrap" }, ...rest.map((tag) => this.chip(tag))),
      ...sections.map((x) => h("section", { key: x.name, "aria-label": t(x.name) },
        h("h3", null, t(x.name)),
        h("div", { className: "row wrap" }, ...x.tags.map((tag) => this.chip(tag, x.name, home.has(tag.id) && home.get(tag.id) !== x.name))))));
  }
  render() {
    const { registry, sections = [], selected = [] } = this.props, { more, count, q } = this.state;
    const all = registry?.tags || [];
    // 접힌 줄은 메뉴마다 앞 순위부터 번갈아 담는다.
    const top = [...new Set(Array.from({ length: TOP_TAGS }, (_, i) => sections.map((x) => x.tags[i])).flat().filter(Boolean))];
    const ordered = [...new Set([...byPopularity(top, registry?.popular), ...chosen(all, selected)])];
    const line = collapsed(ordered, selected, count);
    return h("div", { className: "tag-picker", ref: (el) => (this.box = el) },
      more && row(h("input", { placeholder: "태그 검색", "aria-label": "태그 검색", value: q, onChange: (e) => this.setState({ q: e.target.value }) })),
      more ? this.opened(top) : this.chips(line),
      (more || all.length > line.length) &&
        btn(more ? "접기" : "태그 더보기", () => { this.fitted = null; this.setState({ more: !more, q: "" }); }, "text-btn", { "aria-expanded": more }));
  }
}

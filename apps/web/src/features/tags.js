import { h, C, btn, row } from "../shared/ui.js";
// 태그를 켜고 끈다. 한 번에 30개까지 고르고, 켤 때만 picked로 알린다.
export function toggled(tag, { selected = [], change, picked }) {
  if (selected.includes(tag.name)) return change(selected.filter((x) => x !== tag.name));
  if (selected.length >= 30) return change(selected);
  change([...selected, tag.name]);
  picked?.(tag.id);
}
export class TagPicker extends C {
  state = { q: "", group: "", more: false };
  render() {
    const { registry, selected = [], change } = this.props,
      s = this.state;
    const all = registry?.tags || [],
      groups = registry?.groups || [];
    const group=groups.some(g=>g.id===Number(s.group))?s.group:"";
    const filtered = all.filter(
      (t) =>
        (!group || t.groups.includes(+group)) &&
        [t.name, ...t.aliases, ...Object.values(t.translations)].some((x) =>
          x.toLowerCase().includes(s.q.toLowerCase().replace(/^#/, "")),
        ),
    );
    return h(
      "div",
      { className: "tag-picker" + (s.more ? " expanded391" : "") },
      row(
        h("input", {
          placeholder: "태그 검색",
          value: s.q,
          onChange: (e) => this.setState({ q: e.target.value }),
        }),
        h(
          "select",
          {
            value: group,
            onChange: (e) => this.setState({ group: e.target.value, more: false }),
          },
          h("option", { value: "" }, "전체 그룹"),
          ...groups.map((g) => h("option", { key: g.id, value: g.id }, g.name)),
        ),
        btn("초기화", () => change([])),
      ),
      h(
        "small",
        null,
        "선택 " + selected.filter((x) => all.some((t) => t.name === x)).length + "개",
      ),
      h(
        "div",
        { className: "row wrap" },
        ...filtered.slice(0, s.more ? Infinity : 16).map((t) =>
          h(
            "button",
            {
              key: t.id,
              "aria-pressed": selected.includes(t.name),
              type: "button",
              className: "pill" + (selected.includes(t.name) ? " active" : ""),
              "data-tag": t.id,
              onClick: () => toggled(t, this.props),
            },
            "#" + t.name,
          ),
        ),
      ),
      !filtered.length && h("small", null, "검색 결과 없음"),
      filtered.length > 16 &&
        btn(
          s.more ? "접기" : "태그 더보기 (" + filtered.length + ")",
          () => this.setState({ more: !s.more }),
          "text-btn",
          { "aria-expanded": s.more },
        ),
    );
  }
}

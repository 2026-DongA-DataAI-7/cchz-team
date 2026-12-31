import {deleteButton} from "/src/shared/deleteButton.js";
import { h, C, api, btn, row } from "/src/shared/ui.js";
const blank = () => ({
  id: null,
  name: "",
  groups: [],
  translations: { en: "", ja: "" },
  aliases: "",
});
export class TagAdmin extends C {
  constructor(p) {
    super(p);
    this.state = {
      key: "",
      token: true,
      data: null,
      error: "",
      q: "",
      group: "",
      deleted: false,
      draft: blank(),
      groupName: "",
      rel: "",
      relationType: "관련 개념",
      placeId: "",
      question: "",
      questionCat: "공방",
      questionLang: "ko",
      busy: false,
    };
  }
  componentDidMount() {
    if (this.state.token) this.load();
  }
  async load() {
    try {
      this.setState({ data: await api("admin/tags"), error: "" });
    } catch (e) {
      sessionStorage.removeItem("nadeuri-admin");
      this.setState({ token: "", error: e.message });
    }
  }
  async change(b, reset = {}) {
    if (this.state.busy) return;
    this.setState({ busy: true, error: "" });
    try {
      const data = await api("admin/tags", {
        ...b,
        revision: this.state.data.revision,
      });
      this.setState({ data, ...reset });
      await this.props.changed();
    } catch (e) {
      this.setState({ error: e.message });
    } finally {
      this.setState({ busy: false });
    }
  }
  render() {
    const s = this.state,
      d = s.data,
      f = s.draft,
      edit = (k, v) => this.setState({ draft: { ...f, [k]: v } });
    if (!d) return h("p", null, s.error || "불러오는 중…");
    const visible = d.tags.filter(
      (t) =>
        (s.deleted || t.active) &&
        (!s.group || t.groups.includes(+s.group)) &&
        [
          t.name,
          t.id,
          ...t.aliases,
          ...Object.values(t.translations),
          ...d.groups.filter((g) => t.groups.includes(g.id)).map((g) => g.name),
        ]
          .join(" ")
          .toLowerCase()
          .includes(s.q.replace(/^#/, "").trim().toLowerCase()),
    );
    return h(
      "section",
      { className: "panel tag-admin" },
      h("div", { className: "row between" }, h("h2", null, "통합 태그 관리")),
      h(
        "p",
        { className: "muted" },
        "활성 " +
          d.tags.filter((t) => t.active).length +
          "개 · 삭제 " +
          d.tags.filter((t) => !t.active).length +
          "개 · 그룹 " +
          d.groups.length +
          "개",
      ),
      s.error && h("p", { className: "notice", role: "alert" }, s.error),
      row(
        h("input", {
          placeholder: "태그 검색",
          value: s.q,
          onChange: (e) => this.setState({ q: e.target.value }),
        }),
        h(
          "select",
          {
            value: s.group,
            onChange: (e) => this.setState({ group: e.target.value }),
          },
          h("option", { value: "" }, "전체 그룹"),
          ...d.groups.map((g) =>
            h("option", { value: g.id, key: g.id }, g.name),
          ),
        ),
        h(
          "label",
          { className: "checkline" },
          h("input", {
            type: "checkbox",
            checked: s.deleted,
            onChange: (e) => this.setState({ deleted: e.target.checked }),
          }),
          "삭제 포함",
        ),
        btn("새로고침", () => this.load()),
      ),
      h(
        "div",
        { className: "tag-table-wrap" },
        h(
          "table",
          { className: "tag-table" },
          h(
            "thead",
            null,
            h(
              "tr",
              null,
              ...["ID", "태그", "연결 그룹", "상태", "관리"].map((x) =>
                h("th", { key: x }, x),
              ),
            ),
          ),
          h(
            "tbody",
            null,
            ...visible.map((t) =>
              h(
                "tr",
                { key: t.id },
                h("td", null, t.id),
                h("td", null, "#" + t.name),
                h(
                  "td",
                  null,
                  t.groups
                    .map((id) => d.groups.find((g) => g.id === id)?.name)
                    .join(", "),
                ),
                h("td", null, t.active ? "활성" : "삭제됨"),
                h(
                  "td",
                  null,
                  row(
                    btn("수정", () =>
                      this.setState({
                        draft: { ...t, aliases: t.aliases.join(", ") },
                        rel: "",
                      }),
                    ),
                    t.active
                      ? deleteButton("태그를 추천과 선택지에서 제외할까요?",
                          () => this.change({action:"toggle",id:t.id,active:false}),
                          {description:"#"+t.name,disabled:s.busy})
                      : btn("복구",()=>this.change({action:"toggle",id:t.id,active:true}),"btn",{disabled:s.busy}),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
      h("h3", null, f.id ? "태그 수정 · ID " + f.id : "신규 태그 등록"),
      h(
        "form",
        {
          className: "tag-editor",
          onSubmit: (e) => {
            e.preventDefault();
            this.change(
              {
                action: "save",
                ...f,
                aliases: f.aliases
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean),
              },
              { draft: blank() },
            );
          },
        },
        h("input", {
          placeholder: "태그명",
          value: f.name,
          required: true,
          onChange: (e) => edit("name", e.target.value),
        }),
        row(
          h("input", {
            placeholder: "영어 명칭 (선택)",
            value: f.translations.en,
            onChange: (e) =>
              edit("translations", { ...f.translations, en: e.target.value }),
          }),
          h("input", {
            placeholder: "일본어 명칭 (선택)",
            value: f.translations.ja,
            onChange: (e) =>
              edit("translations", { ...f.translations, ja: e.target.value }),
          }),
        ),
        h("input", {
          placeholder: "동의어 (쉼표 구분)",
          value: f.aliases,
          onChange: (e) => edit("aliases", e.target.value),
        }),
        h("small", null, "연결 그룹 · 복수 선택 가능"),
        row(
          ...d.groups.map((g) =>
            h(
              "label",
              { key: g.id, className: "checkline" },
              h("input", {
                type: "checkbox",
                checked: f.groups.includes(g.id),
                onChange: (e) =>
                  edit(
                    "groups",
                    e.target.checked
                      ? [...f.groups, g.id]
                      : f.groups.filter((x) => x !== g.id),
                  ),
              }),
              g.name,
            ),
          ),
        ),
        row(
          h(
            "button",
            { className: "btn primary", disabled: s.busy },
            f.id ? "수정 저장" : "태그 등록",
          ),
          btn("초기화", () => this.setState({ draft: blank() })),
        ),
      ),
      f.id &&
        h(
          "div",
          { className: "tag-editor" },
          h("h3", null, "연관 태그 및 콘텐츠 연결"),
          ...d.relations
            .filter((r) => r.from === f.id || r.to === f.id)
            .map((r) =>
              row(
                h(
                  "span",
                  null,
                  d.tags.find((t) => t.id === r.from)?.name +
                    " → " +
                    d.tags.find((t) => t.id === r.to)?.name +
                    " (" +
                    r.type +
                    ")",
                ),
                btn("연결 해제", () => this.change({ action: "unlink", ...r })),
              ),
            ),
          row(
            h(
              "select",
              {
                value: s.rel,
                onChange: (e) => this.setState({ rel: e.target.value }),
              },
              h("option", { value: "" }, "연관 태그 선택"),
              ...d.tags
                .filter((t) => t.active && t.id !== f.id)
                .map((t) => h("option", { key: t.id, value: t.id }, t.name)),
            ),
            h(
              "select",
              {
                value: s.relationType,
                onChange: (e) =>
                  this.setState({ relationType: e.target.value }),
              },
              ...[
                "하위 개념",
                "관련 개념",
                "소재",
                "제작기법",
                "색감",
                "분위기",
              ].map((t) => h("option", { key: t }, t)),
            ),
            btn(
              "연결",
              () =>
                this.change({
                  action: "relation",
                  from: f.id,
                  to: s.rel,
                  type: s.relationType,
                }),
              "btn",
              { disabled: !s.rel || s.busy },
            ),
          ),
          row(
            h(
              "select",
              {
                value: s.placeId,
                onChange: (e) => this.setState({ placeId: e.target.value }),
              },
              h("option", { value: "" }, "연결할 장소"),
              ...this.props.items.map((p) =>
                h(
                  "option",
                  { key: p.id, value: p.id },
                  p.name +
                    " · " +
                    p.id +
                    (p.tags.includes(f.name) ? " (연결됨)" : ""),
                ),
              ),
            ),
            btn(
              d.detached?.[s.placeId]?.includes(f.id)
                ? "연결 복구"
                : "장소 연결",
              () =>
                this.change({
                  action: "assign",
                  id: f.id,
                  placeId: s.placeId,
                  on: true,
                }),
              "btn",
              { disabled: !s.placeId || s.busy },
            ),
            btn(
              "이 장소에서 해제",
              () =>
                this.change({
                  action: "assign",
                  id: f.id,
                  placeId: s.placeId,
                  on: false,
                }),
              "btn",
              { disabled: !s.placeId || s.busy },
            ),
          ),
        ),
      h("h3", null, "그룹 추가"),
      row(
        h("input", {
          placeholder: "예: 소재, 제작기법",
          value: s.groupName,
          onChange: (e) => this.setState({ groupName: e.target.value }),
        }),
        btn(
          "추가",
          () =>
            this.change(
              { action: "group", name: s.groupName },
              { groupName: "" },
            ),
          "btn",
          { disabled: !s.groupName.trim() || s.busy },
        ),
      ),
      h(
        "details",
        null,
        h("summary", null, "지역 · 주소 자동 연결"),
        ...d.regionGroup.tags
          .filter((t) =>
            [t.name, t.id, ...t.aliases, "지역"].join(" ").includes(s.q),
          )
          .map((t) =>
            h(
              "p",
              { key: t.id },
              [t.id, t.name, ...t.aliases, t.parent]
                .filter(Boolean)
                .join(" · "),
            ),
          ),
      ),
    );
  }
}

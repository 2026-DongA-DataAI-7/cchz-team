import { h, btn, row } from "/src/shared/ui.js";
import { TagAdmin } from "./tags.js";
export class Questions extends TagAdmin {
  render() {
    const s = this.state,
      d = s.data;
    if (!d) return h("p", null, s.error || "불러오는 중…");
    return h(
      "section",
      { className: "panel tag-admin" },
      s.error && h("p", { role: "alert" }, s.error),
      h("h3", null, "AI 추천 질문 관리"),
      h("small", null, "활성 질문만 해당 언어의 초기 화면에 표시합니다."),
      ...d.questions.map((q) =>
        row(
          h("span", null, q.lang + " · " + q.category + " · " + q.text),
          btn(q.active ? "숨기기" : "복구", () =>
            this.change({
              action: "questionToggle",
              id: q.id,
              active: !q.active,
            }),
          ),
        ),
      ),
      row(
        h(
          "select",
          {
            value: s.questionLang,
            onChange: (e) => this.setState({ questionLang: e.target.value }),
          },
          ...["ko", "en", "ja"].map((x) => h("option", { key: x }, x)),
        ),
        h("input", {
          placeholder: "질문 분류",
          value: s.questionCat,
          onChange: (e) => this.setState({ questionCat: e.target.value }),
        }),
        h("input", {
          placeholder: "추천 질문",
          value: s.question,
          onChange: (e) => this.setState({ question: e.target.value }),
        }),
        btn(
          "질문 등록",
          () =>
            this.change(
              {
                action: "question",
                text: s.question,
                category: s.questionCat,
                lang: s.questionLang,
              },
              { question: "" },
            ),
          "btn",
          { disabled: !s.question.trim() || s.busy },
        ),
      ),
    );
  }
}

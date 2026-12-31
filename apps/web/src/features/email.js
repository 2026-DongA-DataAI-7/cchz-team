import { h, C } from "../shared/ui.js";
const domains = [
  "naver.com",
  "gmail.com",
  "daum.net",
  "hanmail.net",
  "kakao.com",
  "nate.com",
  "outlook.com",
];
export class Email extends C {
  state = { manual: false };
  render() {
    const { value, change } = this.props,
      at = value.indexOf("@"),
      id = at < 0 ? value : value.slice(0, at),
      domain = value.slice(at < 0 ? value.length : at + 1),
      manual = this.state.manual || (!!domain && !domains.includes(domain));
    const edit = (v) => {
      if (v.includes("@")) {
        this.setState({ manual: false });
        change(v.trim());
      } else change(v + "@" + domain);
    };
    return h(
      "div",
      null,
      "이메일",
      h(
        "div",
        { className: "mail39" },
        h("input", {
          required: true,
          autoComplete: "email",
          placeholder: "아이디",
          "aria-label": "이메일 아이디",
          value: id,
          onChange: (e) => edit(e.target.value),
          onPaste: (e) => {
            const v = e.clipboardData.getData("text");
            if (v.includes("@")) {
              e.preventDefault();
              edit(v);
            }
          },
        }),
        "@",
        h(
          "select",
          {
            "aria-label": "도메인",
            value: manual ? "custom" : domain,
            required: true,
            onChange: (e) => {
              const v = e.target.value;
              this.setState({ manual: v === "custom" });
              change(id + "@" + (v === "custom" ? "" : v));
            },
          },
          h("option", { value: "" }, "도메인 선택"),
          ...domains.map((v) => h("option", { key: v }, v)),
          h("option", { value: "custom" }, "직접 입력"),
        ),
      ),
      manual &&
        h("input", {
          "aria-label": "직접 입력",
          placeholder: "도메인 직접 입력",
          required: true,
          value: domain,
          onChange: (e) => change(id + "@" + e.target.value),
        }),
    );
  }
}

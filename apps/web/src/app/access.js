import { h, C, api } from "../shared/ui.js";
const area = location.pathname.split("/")[1],
  partner = area === "partner";
class Access extends C {
  state = {};
  async submit(e) {
    e.preventDefault();
    try {
      await api("login", {
        ...Object.fromEntries(new FormData(e.target)),
        area,
      });
      location.reload();
    } catch (err) {
      this.setState({ error: err.message });
    }
  }
  render() {
    return h(
      "main",
      { className: "access" },
      h(
        "section",
        { className: "join" },
        h("a", { href: "/", className: "wordmark" }, "나들이"),
        h("h1", null, partner ? "사업자 센터" : "관리자 로그인"),
        h(
          "form",
          { onSubmit: (e) => this.submit(e) },
          h(
            "label",
            null,
            "아이디",
            h("input", {
              name: "id",
              required: true,
              autoComplete: "username",
            }),
          ),
          h(
            "label",
            null,
            "비밀번호",
            h("input", {
              name: "password",
              type: "password",
              required: true,
              autoComplete: "current-password",
            }),
          ),
          this.state.error && h("p", { role: "alert" }, this.state.error),
          h("button", { className: "btn primary" }, "로그인"),
        ),
        partner && h("a", { href: "/#join" }, "사업자 회원가입"),
      ),
    );
  }
}
ReactDOM.render(h(Access), document.getElementById("root"));

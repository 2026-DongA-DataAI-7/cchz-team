import { h, C, btn, row } from "/src/shared/ui.js";
export class Business extends C {
  state = { id: "", reason: "" };
  render() {
    const { office: o, rows, ready } = this.props,
      x = rows.find((r) => r.id === this.state.id),
      b = x?.biz;
    const status = (r) =>
      ({
        review: "승인 대기",
        pending: "이메일 인증 대기",
        active: "승인",
        rejected: "반려",
      })[r.status] || r.status;
    const act = (action) =>
      o.save("admin/decision", { id: x.id, action, reason: this.state.reason });
    return h(
      "div",
      null,
      x &&
        h(
          "div",
          { className: "editor" },
          h("h2", null, x.company),
          h(
            "div",
            { className: "fields39" },
            ...Object.entries({
              아이디: x.loginId,
              닉네임: x.nickname + "#" + x.tag,
              이메일: x.email,
              사업자등록번호: b.number,
              상호명: b.company,
              대표자: b.representative,
              개업일: b.opened,
              주소: b.address,
              분야: b.sector,
              신청일: new Date(x.created).toLocaleDateString("ko-KR"),
              상태: status(x),
              국세청: b.nts
                ? [
                    b.verification,
                    b.nts.label,
                    new Date(b.nts.at).toLocaleString("ko-KR"),
                  ].join(" · ")
                : ready
                  ? "미조회"
                  : "개발용 심사",
              반려사유: x.rejection,
            })
              .filter(([k, v]) => v)
              .map(([k, v]) =>
                h("div", { key: k }, h("small", null, k), h("div", null, v)),
              ),
          ),
          x.status === "review" &&
            row(
              ready &&
                btn("국세청 조회", () => o.save("admin/nts", { id: x.id })),
              btn(
                ready ? "승인" : "개발용 승인",
                () => act("approve"),
                "btn primary",
                {
                  disabled: ready && (!b.nts?.matches || b.nts?.code !== "01"),
                },
              ),
              h("input", {
                placeholder: "반려 사유",
                value: this.state.reason,
                onChange: (e) => this.setState({ reason: e.target.value }),
              }),
              btn("반려", () => act("reject"), "btn", {
                disabled: !this.state.reason.trim(),
              }),
            ),
        ),
      o.table(rows, {
        상호: "company",
        아이디: "loginId",
        상태: status,
        신청서: (r) =>
          btn("상세보기", () => {
            this.setState({ id: r.id, reason: "" });
            window.scrollTo(0, 0);
          }),
      }),
    );
  }
}

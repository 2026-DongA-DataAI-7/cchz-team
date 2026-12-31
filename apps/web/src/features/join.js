import {Phone} from "./phone.js";
import {t} from "../shared/locale.js";
import { h, C, api, btn, row } from "../shared/ui.js";
import { terms, Policies } from "./terms.js";
const steps = [
  ["아이디", "id"],
  ["비밀번호", "password", "confirm"],
  ["닉네임", "nickname"],
  ["사업장 정보", "number", "company"],
  ["대표자 정보", "representative", "opened"],
  ["사업장 주소와 업종", "address", "sector"],
  ["이메일과 약관", "email"],
  ["이메일 인증"],
];
const labels = {
  id: "아이디",
  password: "비밀번호",
  confirm: "비밀번호 확인",
  nickname: "닉네임",
  number: "사업자등록번호",
  company: "상호명",
  representative: "대표자명",
  opened: "개업일자",
  address: "사업장 주소",
  sector: "사업 분야",
  email: "이메일",
};
const hints = {
  id: "영문 소문자, 숫자, 밑줄 4~30자",
  password: "영문과 숫자를 포함해 8~64자",
  nickname: "같은 이름도 괜찮아요. 이름 뒤에 고유 번호가 붙어요.",
  number: "숫자 10자리",
};
export class Join extends C {
  state = { kind: "", i: 0, d: {}, error: "" };
  patch(d) {
    this.setState({ d: { ...this.state.d, ...d }, error: "" });
  }
  async run(action) {
    const { d, kind, i, request } = this.state;
    if (this.state.busy) return;
    this.setState({ busy: true, error: "" });
    try {
      const data = { request, password: d.password, action };
      if (action === "verify") {
        const r = await api("verify", {
          token: this.props.token,
          password: d.password,
        });
        this.setState({ done: true, partner: r.partner, d: {} });
        return;
      }
      if (action === "cancel" || action === "resend" || action === "status") {
        const r = await api("pending", data);
        if (action === "cancel")
          this.setState({ i: i - 1, request: null, devLink: null,d:{...d,phoneProof:null} });
        else if (r.done)
          this.setState({ done: true, d: {}, partner: kind === "partner" });
        else
          this.setState(
            r.devLink ? r : { error: "아직 인증을 기다리고 있어요." },
          );
        return;
      }
      if (i === 0) await api("check", { id: d.id });
      if (
        i === 1 &&
        (!/^(?=.*[A-Za-z])(?=.*[0-9]).{8,64}$/.test(d.password) ||
          d.password !== d.confirm)
      )
        throw Error(
          "영문과 숫자를 포함한 8~64자 비밀번호를 두 칸에 동일하게 입력하세요.",
        );
      if (i === 2 && (!d.nickname.trim() || d.nickname.includes("#")))
        throw Error("닉네임에는 #을 사용할 수 없어요.");
      if (i === 3 && !/^\d{10}$/.test(d.number.replaceAll("-", "")))
        throw Error("등록번호 10자리를 확인하세요.");
      if (i === 6 && !/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(d.email || ""))
        throw Error("이메일 주소 형식을 확인하세요.");
      if (i === 6) {
        if(!d.phoneProof) throw Error(t("휴대폰 인증이 필요해요."));
        const r = await api("register", { ...d, kind });
        this.setState(r);
      }
      this.setState({
        i: i === 2 && kind === "member" ? 6 : i + 1,
        show: false,
      });
    } catch (e) {
      this.setState({ error: e.message });
    } finally {
      this.setState({ busy: false });
    }
  }
  render() {
    const { i, kind, d, busy, error, show, devLink, done, partner } =
        this.state,
      { token, close } = this.props;
    const wrap = (...c) =>
      h("section", { className: "join" }, ...c, h(Policies));
    if (done)
      return wrap(
        h("h1", null, "이메일 인증 완료"),
        h(
          "p",
          null,
          partner
            ? "사업자 승인 대기 중입니다. 승인 후 사업자 센터에서 로그인하세요."
            : "이제 가입한 아이디로 로그인할 수 있어요.",
        ),
        partner
          ? h(
              "a",
              { className: "btn primary", href: "/partner" },
              "사업자 센터",
            )
          : btn("로그인", close, "btn primary"),
      );
    if (!kind && !token)
      return wrap(
        h("h1", null, "회원가입"),
        h("p", null, "어떻게 이용하실 건가요?"),
        ...["member", "partner"].map((k) =>
          btn(
            [
              h(
                "strong",
                null,
                k === "member" ? "일반 회원가입" : "사업자 회원가입",
              ),
              h(
                "span",
                null,
                k === "member"
                  ? "여행지를 저장하고 체험을 예약해요."
                  : "사업장을 소개하고 예약과 리뷰를 관리해요.",
              ),
            ],
            () => this.setState({ kind: k }),
            "choice",
            { key: k },
          ),
        ),
        btn("로그인으로 돌아가기", close, "textlink"),
      );
    const n = kind === "partner" ? 8 : 5,
      step = i + 1 - (kind === "member" && i > 2 ? 3 : 0);
    const input = (k) =>
      k === "email"
        ? h(Email, {
            key: k,
            value: d.email || "",
            change: (email) => this.patch({ email }),
          })
        : h(
            "label",
            { key: k },
            labels[k],
            h("input", {
              name: k,
              autoFocus: k === steps[i][1],
              type:
                ["password", "confirm"].includes(k) && !show
                  ? "password"
                  : k === "opened"
                    ? "date"
                    : k === "email"
                      ? "email"
                      : "text",
              autoComplete: ["password", "confirm"].includes(k)
                ? token
                  ? "current-password"
                  : "new-password"
                : k === "id"
                  ? "username"
                  : "off",
              required: true,
              maxLength: k === "nickname" || k === "id" ? 30 : 160,
              value: d[k] || "",
              onChange: (e) => this.patch({ [k]: e.target.value }),
            }),
            h("small", null, hints[k]),
          );
    return wrap(
      h(
        "form",
        {
          key: i,
          onSubmit: (e) => {
            e.preventDefault();
            this.run(token ? "verify" : "next");
          },
        },
        !token &&
          h(
            "div",
            { className: "steps" },
            kind === "member" ? "일반 회원가입" : "사업자 회원가입",
            " · " + step + " / " + n,
            h("progress", { value: step, max: n }),
          ),
        h("h1", null, token ? "이메일 인증" : steps[i][0]),
        token
          ? h("p", null, "직접 가입을 신청했다면 비밀번호를 입력해 주세요.")
          : null,
        !token&&i===6&&h(Phone,{proof:d.phoneProof,done:r=>this.patch({phoneProof:r.proof})}),
        ...(token ? ["password"] : steps[i].slice(1)).map(input),
        (i === 1 || token) &&
          btn(
            show ? "비밀번호 숨기기" : "비밀번호 표시",
            () => this.setState({ show: !show }),
            "textlink",
          ),
        !token &&
          i === 6 &&
          h(
            "div",
            { className: "agreements" },
            h(
              "label",
              null,
              h("input", {
                type: "checkbox",
                checked: !!(d.terms && d.privacy && d.marketing),
                onChange: (e) =>
                  this.patch(
                    Object.fromEntries(
                      terms.map(([k]) => [k, e.target.checked]),
                    ),
                  ),
              }),
              "전체 동의",
            ),
            ...terms.map(([k, title, text]) =>
              h(
                "div",
                { key: k },
                h(
                  "label",
                  null,
                  h("input", {
                    type: "checkbox",
                    checked: !!d[k],
                    required: k !== "marketing",
                    onChange: (e) => this.patch({ [k]: e.target.checked }),
                  }),
                  title,
                  k === "marketing" ? " (선택)" : " (필수)",
                ),
                h("details", null, h("summary", null, "내용 보기"), text),
              ),
            ),
          ),
        i === 7 &&
          h(
            "div",
            null,
            h("b", null, d.email),
            h(
              "p",
              null,
              "로컬 시연이라 메일은 발송되지 않아요. 아래 링크를 열고 가입 비밀번호를 입력하세요. 링크는 30분 동안 유효해요.",
            ),
            h(
              "a",
              {
                href: devLink,
                target: "_blank",
                rel: "noopener",
                className: "btn primary",
              },
              "개발용 인증 링크 열기",
            ),
            row(
              btn("인증 상태 확인", () => this.run("status")),
              btn("링크 재발급", () => this.run("resend")),
              btn("이메일 변경", () => this.run("cancel")),
            ),
          ),
        error && h("p", { role: "alert" }, error),
        i !== 7 &&
          h(
            "div",
            { className: "join-actions" },
            !token &&
              btn(
                "이전",
                () =>
                  this.setState(
                    i
                      ? {
                          i: i === 6 && kind === "member" ? 2 : i - 1,
                          error: "",
                          show: false,
                        }
                      : { kind: "", error: "", d: {} },
                  ),
                "btn",
                { disabled: busy },
              ),
            h(
              "button",
              { className: "btn primary", disabled: busy || (!token&&i===6&&!d.phoneProof) },
              busy
                ? "확인 중…"
                : token
                  ? "인증 완료하기"
                  : i === 6
                    ? "가입 신청"
                    : "다음",
            ),
          ),
      ),
    );
  }
}

import { Email } from "./email.js";

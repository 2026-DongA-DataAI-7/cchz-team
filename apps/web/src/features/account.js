import { TagPicker } from "./tags.js";
import { Switch } from "../shared/switches.js";
import { sameSession, h, C, api, btn, row, pill, local, store } from "../shared/ui.js";
// Explicit interrupted actions take precedence over the ordinary sign-in destination.
export function loginDestination({planner,product,checkout}={}){
  if(planner)return {page:"planner"};
  if(product)return {page:"store",id:product};
  if(checkout)return {page:"checkout",id:checkout};
  return {page:"home"};
}
export class Recovery extends C {
  constructor(p) {
    super(p);
    this.state = { kind: "id", challenge: null, error: "", result: "" };
  }
  async request(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    try {
      this.setState({
        challenge: await api("recovery/request", {
          ...data,
          kind: this.state.kind,
        }),
        error: "",
      });
    } catch (e) {
      this.setState({ error: e.message });
    }
  }
  async finish(e) {
    e.preventDefault();
    try {
      const r = await api("recovery/finish", {
        ...Object.fromEntries(new FormData(e.target)),
        token: this.state.challenge.token,
      });
      this.setState({
        result: r.id ? "가입 아이디: " + r.id : "비밀번호를 재설정했습니다.",
        error: "",
      });
    } catch (e) {
      this.setState({ error: e.message });
    }
  }
  render() {
    const s = this.state;
    return h(
      "div",
      { className: "panel auth account" },
      h("h2", null, "계정 찾기"),
      row(
        ...[
          ["id", "아이디 찾기"],
          ["password", "비밀번호 찾기"],
        ].map(([k, t]) =>
          pill(
            t,
            () =>
              this.setState({
                kind: k,
                challenge: null,
                error: "",
                result: "",
              }),
            s.kind === k,
          ),
        ),
      ),
      h(
        "p",
        { className: "notice" },
        "가입한 브라우저에서 일반 회원의 가입 이메일만 확인할 수 있어요. 이메일은 발송되지 않습니다.",
      ),
      s.result
        ? h("p", null, s.result)
        : !s.challenge
          ? h(
              "form",
              { className: "auth", onSubmit: (e) => this.request(e) },
              s.kind === "password" &&
                h("input", {
                  name: "id",
                  placeholder: "가입 아이디",
                  required: true,
                }),
              h("input", {
                name: "email",
                type: "email",
                placeholder: "가입 이메일",
                required: true,
              }),
              h("button", { className: "btn primary" }, "가상 인증번호 발급"),
            )
          : h(
              "form",
              { className: "auth", onSubmit: (e) => this.finish(e) },
              h(
                "p",
                { className: "notice" },
                "시연 인증번호: " + s.challenge.demoCode,
              ),
              h("input", {
                name: "code",
                placeholder: "인증번호",
                required: true,
              }),
              s.kind === "password" &&
                h("input", {
                  name: "password",
                  type: "password",
                  placeholder: "새 비밀번호 (영문+숫자 8자 이상)",
                  required: true,
                }),
              h(
                "button",
                { className: "btn primary" },
                s.kind === "id" ? "아이디 확인" : "비밀번호 재설정",
              ),
            ),
      s.error && h("p", { className: "notice" }, s.error),
      btn("로그인으로 돌아가기", this.props.close),
    );
  }
}
export class Preferences extends C {
  constructor(p) {
    super(p);
    this.state = { tags: [], enabled: false, error: "", saved: false, ready: !!p.guest };
    this.answer = false;
  }
  componentDidMount() {
    return this.load();
  }
  async load() {
    try {
      const saved = this.props.guest
        ? local("guest-prefs", { tags: [], enabled: false })
        : await api("preferences");
      // The box is never checked in advance. Checking it is the consent.
      this.answer = saved.enabled && this.props.allowed;
      this.setState({ tags: saved.tags, enabled: this.answer, ready: true, error: "" });
    } catch (e) {
      this.setState({ error: e.message });
    }
  }
  async save() {
    // 저장된 태그를 모르는 채로 저장하면 기존 태그를 지운다.
    if (!this.state.ready) return this.load();
    try {
      const active = this.props.registry?.tags || [];
      const chosen = this.state.tags
        .map(
          (n) =>
            active.find((t) => t.name === n || t.aliases.includes(n))?.name,
        )
        .filter(Boolean);
      const hidden = this.props.guest
        ? (local("guest-prefs", { tags: [] }).tags || []).filter(
            (n) => !active.some((t) => t.name === n || t.aliases.includes(n)),
          )
        : [];
      // Only a changed box is an answer. Saving tags leaves consent alone.
      const { enabled } = this.state;
      const same = sameSession();
      if (enabled !== this.answer) await this.props.consent(enabled);
      // 답을 기다리는 동안 로그아웃하거나 계정이 바뀌었으면 태그를 다른 회원에게 저장하지 않는다.
      if (!same()) return;
      const v = this.props.guest ? { tags: chosen } : await api("preferences", { tags: chosen });
      if(this.props.guest){
        const data={...local("guest-prefs",{enabled:false}),tags:[...new Set([...v.tags,...hidden])]};
        store("guest-prefs",data);
        if(JSON.stringify(local("guest-prefs",null))!==JSON.stringify(data))throw Error("저장 공간을 확인해 주세요.");
      }
      this.answer = enabled;
      this.setState({ tags: v.tags, saved: true,error:"" });
      this.props.saved(v);
    } catch (e) {
      this.setState({ error: e.message });
    }
  }
  render() {
    const s = this.state;
    return h(
      "section",
      { className: "panel taste-panel" },
      !this.props.embedded && h("h2", null, "나의 취향 정보"),
      h(
        "p",
        { className: "muted" },
        "좋아하는 전통문화 키워드를 저장하세요. 직접 검색 조건은 우선합니다.",
      ),
      h(TagPicker, {
        registry: this.props.registry,
        selected: s.tags,
        change: (tags) => this.setState({ tags, saved: false }),
      }),
      h(
        "label",
        { className: "checkline" },
        h(Switch, { on: s.enabled, change: (enabled) => this.setState({ enabled, saved: false }) }),
        "맞춤 추천에 취향 정보 활용",
      ),
      h("p", { className: "muted" }, "켜면 최근 본 장소, 검색, 찜, 예약 기록을 추천에 사용하고, 회원의 장소 조회, 찜, 일정 담기, 예약 기록은 여러 사람의 기록과 합쳐 통계와 서비스 개선에도 써요. 끄면 이 브라우저의 최근 본 장소와 검색 기록, 계정에 쌓인 행동 기록을 지워요. 이미 합쳐진 5명 이상의 통계는 남아요."),
      s.error && h("p", { className: "notice" }, s.error),
      btn(
        s.saved ? "저장 완료" : "취향 정보 저장",
        () => this.save(),
        "btn primary",
      ),
    );
  }
}

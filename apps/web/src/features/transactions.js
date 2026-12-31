import { h, C, api, btn } from "../shared/ui.js";
import { t, money } from "../shared/locale.js";
import { todayInKorea as today, tomorrowInKorea as tomorrow } from "../shared/koreanDate.js";
const requestId = () =>
  globalThis.crypto?.randomUUID?.() ||
  Date.now() + "-" + Math.random().toString(36).slice(2);
export class GuestAuth extends C {
  constructor(p) {
    super(p);
    this.state = { email: "", code: "", challenge: null, error: "" };
  }
  async send(e) {
    e.preventDefault();
    try {
      this.setState({
        challenge: await api("guest/request", { email: this.state.email }),
        error: "",
      });
    } catch (e) {
      this.setState({ error: e.message });
    }
  }
  async verify(e) {
    e.preventDefault();
    try {
      const r = await api("guest/verify", {
        token: this.state.challenge.token,
        code: this.state.code,
      });
      sessionStorage.setItem("nadeuri-guest", r.token);
      this.props.done();
    } catch (e) {
      this.setState({ error: e.message });
    }
  }
  render() {
    const s = this.state;
    return h(
      "div",
      { className: "panel checkout pay4" },
      h("h3", null, "비회원 이메일 인증"),
      h(
        "small",
        null,
        "시연용 이메일만 사용하세요. 실제 이메일은 발송되지 않습니다.",
      ),
      !s.challenge
        ? h(
            "form",
            { className: "auth", onSubmit: (e) => this.send(e) },
            h("input", {
              type: "email",
              required: true,
              placeholder: "guest@example.test",
              value: s.email,
              onChange: (e) => this.setState({ email: e.target.value }),
            }),
            h("button", { className: "btn primary" }, "가상 인증번호 발급"),
          )
        : h(
            "form",
            { className: "auth", onSubmit: (e) => this.verify(e) },
            h(
              "p",
              { className: "notice" },
              "Demo code: " + s.challenge.demoCode,
            ),
            h("input", {
              required: true,
              value: s.code,
              placeholder: "인증번호",
              onChange: (e) => this.setState({ code: e.target.value }),
            }),
            h("button", { className: "btn primary" }, "인증 확인"),
          ),
      s.error && h("p", { className: "notice" }, s.error),
    );
  }
}
export class Checkout extends C {
  constructor(p) {
    super(p);
    this.state = {
      date:
        p.initialDate && p.initialDate >= today() ? p.initialDate : tomorrow(),
      time: p.initialTime || "",
      quantity: p.initialQuantity || 1,
      accept: false,
      slots: [],
      busy: false,
      error: "",
      verified: !!p.user || !!sessionStorage.getItem("nadeuri-guest"),
      hold: null,
    };
    this.key = requestId();
    this.seq = 0;
  }
  componentDidMount() {
    this.load();
    this.timer = setInterval(() => {
      if (!this.state.hold && !this.state.busy) this.load();
      else if (this.state.hold) this.forceUpdate();
    }, 5000);
  }
  componentWillUnmount() {
    clearInterval(this.timer);
    if (this.state.hold)
      api("booking/release", { id: this.state.hold.id }).catch(() => {});
  }
  async load() {
    const seq = ++this.seq;
    try {
      const { offer, slots } = await api(
        "booking/availability?id=" +
          encodeURIComponent(this.props.offer.placeId) +
          "&date=" +
          this.state.date,
      );
      if (seq !== this.seq) return;
      this.setState((s) => ({
        offer,
        slots,
        time: slots.some((x) => x.time === s.time && x.remaining >= s.quantity)
          ? s.time
          : "",
      }));
    } catch (e) {
      if (seq === this.seq) this.setState({ error: e.message, slots: [] });
    }
  }
  async submit(e) {
    e.preventDefault();
    const s = this.state;
    if (s.busy) return;
    this.setState({ busy: true, error: "" });
    try {
      if (s.hold) {
        const r = await api("booking/pay", { id: s.hold.id });
        this.setState({ hold: null, busy: false }, () => this.props.done(r));
      } else {
        const r = await api("booking/hold", {
          placeId: this.props.offer.placeId,
          date: s.date,
          time: s.time,
          quantity: Number(s.quantity),
          expectedPrice: (s.offer || this.props.offer).unitPrice,
          expectedType: (s.offer || this.props.offer).type,
          accept: s.accept,
          requestId: this.key,
        });
        if (r.record) {
          this.props.done(r.record);
          return;
        }
        this.setState({ hold: r, busy: false });
      }
    } catch (e) {
      this.setState({ error: e.message, busy: false });
    }
  }
  async release() {
    await api("booking/release", { id: this.state.hold.id }).catch(() => {});
    this.key = requestId();
    this.setState({ hold: null, error: "" }, () => this.load());
  }
  render() {
    const o = this.state.offer || this.props.offer,
      s = this.state;
    if (!s.verified)
      return h(GuestAuth, { done: () => this.setState({ verified: true }) });
    const selected = s.slots.find((x) => x.time === s.time),
      valid =
        selected &&
        Number.isInteger(Number(s.quantity)) &&
        Number(s.quantity) >= 1 &&
        Number(s.quantity) <= selected.remaining;
    return h(
      "form",
      { className: "panel checkout pay4", onSubmit: (e) => this.submit(e) },

      h("h2", null, s.hold ? "결제 전 확인" : "날짜와 인원 선택"),
      s.hold &&
        h(
          "strong",
          null,
          s.hold.quantity + "명 · " + s.hold.date + " " + s.hold.time,
        ),
      h(
        "p",
        { className: "notice" },
        "가상 입점 상품 · 실제 돈이 결제되지 않습니다.",
      ),
      h(
        "small",
        null,
        t("예상 소요 시간") + ` ${o.minMinutes}–${o.maxMinutes} min`,
      ),
      h(
        "small",
        null,
        "예약자",
        " · ",
        this.props.user
          ? h("span", { translate: "no" }, this.props.user.nickname)
          : "비회원",
      ),
      h(
        "small",
        null,
        o.policy || "시연용 전액 가상 환불 · 실제 환불 정책 미확정",
      ),
      !s.hold
        ? h(
            "div",
            { className: "details4" },
            h(
              "label",
              { className: "form-label" },
              "방문 날짜",
              h("input", {
                type: "date",
                min: today(),
                value: s.date,
                required: true,
                onChange: (e) =>
                  this.setState(
                    {
                      date: e.target.value,
                      slots: [],
                      time: "",
                      accept: false,
                    },
                    () => this.load(),
                  ),
              }),
            ),
            h(
              "label",
              { className: "form-label" },
              "예약 인원",
              h("input", {
                type: "number",
                min: 1,
                max: o.capacity,
                required: true,
                value: s.quantity,
                onChange: (e) =>
                  this.setState({
                    quantity: e.target.value,
                    accept: false,
                    time:
                      selected?.remaining >= Number(e.target.value)
                        ? s.time
                        : "",
                  }),
              }),
            ),
            h("label", { className: "form-label" }, "방문 시간"),
            h(
              "div",
              { className: "slot-grid times4" },
              s.slots.map((x) =>
                btn(
                  [
                    h("strong", null, x.time),
                    h(
                      "small",
                      null,
                      x.remaining
                        ? `${x.remaining}/${x.capacity} ${t("자리 남음")}`
                        : t("예약 마감"),
                    ),
                  ],
                  () => this.setState({ time: x.time, accept: false }),
                  "slot " + (s.time === x.time ? "chosen" : ""),
                  {
                    disabled: x.remaining < Math.max(1, Number(s.quantity)),
                    "aria-pressed": s.time === x.time,
                    key: x.time,
                  },
                ),
              ),
            ),
            h(
              "label",
              { className: "checkline" },
              h("input", {
                type: "checkbox",
                checked: s.accept,
                onChange: (e) => this.setState({ accept: e.target.checked }),
              }),
              "가상 결제 및 취소 정책에 동의합니다.",
            ),
          )
        : h(
            "div",
            { className: "notice" },
            t("자리 임시 확보") +
              ` · ${s.hold.date} ${s.hold.time} · ${Math.max(0, Math.ceil((s.hold.expires - Date.now()) / 1000))}s`,
          ),
      !s.hold &&
        !valid &&
        h("small", { role: "status" }, "인원에 맞는 방문 시간을 선택하세요."),
      h(
        "div",
        { className: "pay-summary" },
        h("small", null, "전액 선결제 · KRW"),
        h(
          "h2",
          null,
          money(
            s.hold?.amount ??
              o.unitPrice * (o.type === "exclusive" ? 1 : Number(s.quantity)),
          ),
        ),
      ),
      s.error && h("p", { className: "notice" }, s.error),
      h(
        "button",
        {
          className: "btn primary",
          disabled:
            s.busy ||
            (s.hold ? s.hold.expires <= Date.now() : !s.accept || !valid),
          type: "submit",
        },
        s.busy
          ? "처리 중…"
          : s.hold
            ? "가상 결제 및 즉시 확정"
            : "자리 확보 및 결제 진행",
      ),
      s.hold
        ? btn("자리 확보 취소", () => this.release())
        : btn("상품 상세로 돌아가기", this.props.close),
    );
  }
}

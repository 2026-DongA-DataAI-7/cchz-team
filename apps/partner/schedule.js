import { h, C, api, btn, row } from "/src/shared/ui.js";
import { dialog } from "/src/shared/dialog.js";
import { tomorrowInKorea as tomorrow } from "/src/shared/koreanDate.js";
import { t, money } from "/src/shared/locale.js";
export class Partner extends C {
  constructor(p) {
    super(p);
    this.seq = 0;
    this.state = {
      date: this.props.date || tomorrow(),
      data: null,
      selected: "",
      quantity: 1,
      cap: 10,
      tab: p.tab || "calendar",
      error: "",
      msg: "",
      busy: false,
      form: null,
      token: true,
    };
  }
  componentDidMount() {
    if (this.state.token) this.load();
    this.timer = setInterval(() => {
      if (this.state.token && this.state.tab !== "settings" && !this.state.busy)
        this.load(false);
    }, 5000);
  }
  componentWillUnmount() {
    this.seq++;
    clearInterval(this.timer);
  }
  async load(show = true) {
    const seq = ++this.seq;
    try {
      const d = await api("partner/day?date=" + this.state.date);
      if (seq !== this.seq) return;
      this.setState((s) => ({
        data: d,
        selected: d.slots.some((x) => x.time === s.selected)
          ? s.selected
          : d.slots[0]?.time || "",
        cap: s.capDirty
          ? s.cap
          : d.slots.find((x) => x.time === s.selected)?.capacity ||
            d.slots[0]?.capacity ||
            10,
        form: s.dirty
          ? s.form
          : { ...d.offer, times: d.offer.times.join(", ") },
        ...(show ? { error: "" } : {}),
      }));
    } catch (e) {
      if (show && seq === this.seq) this.setState({ error: e.message });
    }
  }
  async adjust(action, quantity) {
    this.seq++;
    this.setState({ busy: true, error: "", msg: "" });
    try {
      const data = await api("partner/adjust", {
        date: this.state.date,
        time: this.state.selected,
        action,
        quantity: Number(quantity),
      });
      this.setState({
        data,
        capDirty: false,
        cap: data.slots.find((y) => y.time === this.state.selected)?.capacity,
        msg: "운영 설정 반영 완료",
      });
    } catch (e) {
      this.setState({ error: e.message });
    } finally {
      this.setState({ busy: false });
    }
  }
  async save(e) {
    e.preventDefault();
    const f = this.state.form;
    this.seq++;
    this.setState({ busy: true, error: "", msg: "" });
    try {
      const o = await api("partner/settings", {
        ...f,
        times: f.times
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
      });
      this.setState({
        dirty: false,
        capDirty: false,
        form: { ...o, times: o.times.join(", ") },
        msg: "저장 완료 · " + o.times.join(" / "),
      });
      await this.load();
    } catch (e) {
      this.setState({ error: e.message });
    } finally {
      this.setState({ busy: false });
    }
  }
  async complete(id, status, correction = false, custom = "") {
    if ((correction || status === "no_show") && !custom)
      return dialog({
        title: correction ? "이용 완료로 정정" : "미방문 처리",
        field: "처리 사유",
        action: "저장",
        submit: (reason) =>
          this.complete(id, status, correction, reason.trim()),
      });
    try {
      await api("partner/complete", {
        id,
        status,
        correction,
        reason: custom || "사업자 이용 확인",
      });
      await this.load();
    } catch (e) {
      this.setState({ error: e.message });
    }
  }
  render() {
    const s = this.state,
      d = s.data,
      f = s.form,
      x = d?.slots.find((x) => x.time === s.selected);
    const update = (k, v) =>
      this.setState({
        dirty: true,
        msg: "",
        error: "",
        form: { ...f, [k]: v },
      });
    const field = (label, k, type = "number") =>
      h(
        "label",
        { className: "form-label" },
        label,
        h("input", {
          type,
          disabled: s.busy,
          value: f[k],
          required: true,
          onChange: (e) => update(k, e.target.value),
        }),
      );
    return h(
      "div",
      { className: "partner-page" },
      h(
        "div",
        { className: "pagehead" },
        h(
          "div",
          null,
          h("span", { className: "eyebrow" }, "NADEURI PARTNER"),
          h("h1", null, s.token ? "사업자 예약 관리" : "나들이 파트너"),
          h("p", null, "예약 가능 인원과 운영 일정을 직접 관리하세요."),
        ),
      ),
      h(
        "div",
        null,
        row(
          btn(
            "예약 관리",
            () => this.setState({ tab: "calendar" }),
            "btn " + (s.tab === "calendar" ? "primary" : ""),
          ),
          btn(
            "운영 일정 설정",
            () => this.setState({ tab: "settings" }),
            "btn " + (s.tab === "settings" ? "primary" : ""),
          ),
          btn(
            "매출 및 정산",
            () => this.setState({ tab: "settlement" }),
            "btn " + (s.tab === "settlement" ? "primary" : ""),
          ),
        ),
        s.tab === "settlement"
          ? h(
              "div",
              { className: "panel checkout" },
              h("h2", null, "매출 및 정산"),
              d &&
                h(
                  "div",
                  null,
                  h("p", null, s.date + " 방문 기준 · 가상 결제"),
                  ...["confirmed", "completed", "no_show", "cancelled"].map(
                    (status, i) => {
                      const rows = d.reservations.filter(
                        (r) => r.status === status,
                      );
                      return h(
                        "p",
                        { key: status },
                        ["예약 확정", "이용 완료", "노쇼", "취소·환불"][i] +
                          " · " +
                          rows.length +
                          "건 · " +
                          money(rows.reduce((sum, r) => sum + r.amount, 0)),
                      );
                    },
                  ),
                  h("p", null, "실제 정산 및 수수료 미연동"),
                ),
            )
          : s.tab === "settings" && f
            ? h(
                "form",
                {
                  className: "panel checkout",
                  onSubmit: (e) => this.save(e),
                },
                h("h2", null, "체험 상품 예약 설정"),
                h(
                  "label",
                  { className: "form-label" },
                  "예약 유형",
                  h(
                    "select",
                    {
                      disabled: s.busy,
                      value: f.type,
                      onChange: (e) => update("type", e.target.value),
                    },
                    h("option", { value: "person" }, "인원제"),
                    h("option", { value: "exclusive" }, "독점형"),
                  ),
                ),
                h(
                  "div",
                  { className: "settings-grid" },
                  field("최대 수용 인원", "capacity"),
                  field("체험 가격 (KRW)", "unitPrice"),
                  field("최소 소요 시간 (분)", "minMinutes"),
                  field("최대 소요 시간 (분)", "maxMinutes"),
                  field("준비 시간 (분)", "prepMinutes"),
                  field("운영 시작", "start", "time"),
                  field("운영 종료", "end", "time"),
                  field("회차 시작 시각 (쉼표 구분)", "times", "text"),
                ),
                h(
                  "p",
                  { className: "notice" },
                  t("예약 자원 확보 시간") +
                    ": " +
                    (Number(f.maxMinutes) + Number(f.prepMinutes)) +
                    " min",
                ),
                h(
                  "p",
                  null,
                  "전체 날짜 기본값 · 날짜별 정원 변경과 외부 차단은 유지됩니다.",
                ),
                h("p", null, "현재 적용 중 · " + d.offer.times.join(" / ")),
                s.error &&
                  h(
                    "p",
                    { role: "alert", className: "notice" },
                    "저장 실패 · " + s.error,
                  ),
                h(
                  "p",
                  { role: "status" },
                  s.busy ? "저장 중…" : s.dirty ? "저장 전 변경사항" : s.msg,
                ),
                row(
                  h(
                    "button",
                    { className: "btn primary", disabled: s.busy },
                    "운영 설정 저장",
                  ),
                  btn(
                    "입력 초기화",
                    () =>
                      this.setState({
                        dirty: false,
                        form: {
                          ...d.offer,
                          times: d.offer.times.join(", "),
                        },
                        error: "",
                        msg: "",
                      }),
                    "btn",
                    { disabled: s.busy },
                  ),
                ),
              )
            : d &&
              h(
                "div",
                null,
                h(
                  "div",
                  { className: "panel checkout" },
                  h("h2", null, d.offer.partner.name),
                  h(
                    "label",
                    { className: "form-label" },
                    "방문 날짜",
                    h("input", {
                      type: "date",
                      disabled: s.busy,

                      value: s.date,
                      onChange: (e) =>
                        this.setState(
                          {
                            date: e.target.value,
                            capDirty: false,
                            msg: "",
                            error: "",
                          },
                          () => this.load(),
                        ),
                    }),
                  ),
                  h(
                    "div",
                    { className: "partner-stats" },
                    ...[
                      [
                        t("확정 예약"),
                        d.slots.reduce((n, x) => n + x.confirmed, 0),
                      ],
                      [
                        t("외부 차단"),
                        d.slots.reduce((n, x) => n + x.blocked, 0),
                      ],
                      [
                        t("예약 가능"),
                        d.slots.reduce((n, x) => n + x.remaining, 0),
                      ],
                    ].map(([a, b]) =>
                      h(
                        "div",
                        { className: "metric" },
                        h("small", null, a),
                        h("strong", null, b),
                      ),
                    ),
                  ),
                  h(
                    "div",
                    { className: "slot-grid" },
                    d.slots.map((y) =>
                      btn(
                        [
                          h("strong", null, y.time),
                          h("h3", null, `${y.remaining}/${y.capacity}`),
                          h("small", null, t("자리 남음")),
                          h(
                            "div",
                            { className: "capacity-bar" },
                            ...[
                              [y.confirmed, "booked"],
                              [y.blocked, "blocked"],
                              [y.holding, "holding"],
                            ].map(([n, c]) =>
                              h("i", {
                                className: c,
                                style: {
                                  width: (n / y.capacity) * 100 + "%",
                                },
                              }),
                            ),
                          ),
                          h(
                            "small",
                            null,
                            `${t("확정 예약")} ${y.confirmed} · ${t("외부 차단")} ${y.blocked} · ${t("결제 중")} ${y.holding}`,
                          ),
                        ],
                        () =>
                          this.setState({
                            selected: y.time,
                            capDirty: false,
                            msg: "",
                            error: "",
                            cap: y.capacity,
                          }),
                        "slot " + (y.time === s.selected ? "chosen" : ""),
                        { key: y.time },
                      ),
                    ),
                  ),
                ),
                x &&
                  !x.past &&
                  h(
                    "section",
                    { className: "panel checkout" },
                    h("h2", null, s.selected + " " + t("예약 관리")),
                    h(
                      "p",
                      null,
                      "확정 예약과 결제 진행 중인 자리는 변경할 수 없습니다.",
                    ),
                    h(
                      "label",
                      { className: "form-label" },
                      "차단 또는 해제 인원",
                      h("input", {
                        type: "number",
                        min: 1,
                        max: 100,
                        value: s.quantity,
                        onChange: (e) =>
                          this.setState({ quantity: e.target.value }),
                      }),
                    ),
                    row(
                      btn(
                        "인원 차단",
                        () => this.adjust("block", s.quantity),
                        "btn primary",
                        {
                          disabled: s.busy || x.remaining < Number(s.quantity),
                        },
                      ),
                      btn(
                        "남은 자리 전체 차단",
                        () => this.adjust("block", x.remaining),
                        "btn",
                        { disabled: s.busy || !x.remaining },
                      ),
                      btn(
                        "전체 차단 해제",
                        () => this.adjust("unblock", x.blocked),
                        "btn",
                        { disabled: s.busy || !x.blocked || x.past },
                      ),
                      btn(
                        "차단 해제",
                        () => this.adjust("unblock", s.quantity),
                        "btn",
                        {
                          disabled: s.busy || x.blocked < Number(s.quantity),
                        },
                      ),
                    ),
                    h(
                      "label",
                      { className: "form-label" },
                      "회차 최대 인원",
                      h("input", {
                        type: "number",
                        min: 1,
                        max: 100,
                        value: s.cap,
                        onChange: (e) =>
                          this.setState({
                            capDirty: true,
                            cap: e.target.value,
                          }),
                      }),
                    ),
                    btn(
                      "회차 인원 변경",
                      () => this.adjust("capacity", s.cap),
                      "btn",
                      { disabled: s.busy },
                    ),
                  ),
                h(
                  "section",
                  { className: "panel checkout" },
                  h("h2", null, "예약 내역"),
                  d.reservations.length
                    ? d.reservations.map((r) =>
                        h(
                          "div",
                          {
                            className:
                              "partner-record" +
                              (this.props.target === r.id ? " target41" : ""),
                            key: r.id,
                          },
                          h(
                            "strong",
                            null,
                            `${r.time} · ${r.quantity} ${t("명")}`,
                          ),
                          h(
                            "small",
                            null,
                            r.id +
                              " · " +
                              t(
                                {
                                  confirmed: r.canFinish
                                    ? "이용 확인 대기"
                                    : "예약 확정",
                                  completed: "이용 완료",
                                  no_show: "노쇼",
                                  cancelled: "예약 취소",
                                }[r.status],
                              ),
                          ),
                          h("span", null, money(r.amount)),
                          r.status === "no_show" &&
                            btn("이용 완료로 정정", () =>
                              this.complete(r.id, "completed", true),
                            ),
                          r.status === "confirmed" &&
                            r.canFinish &&
                            row(
                              btn("이용 완료", () =>
                                this.complete(r.id, "completed"),
                              ),
                              btn("노쇼", () => this.complete(r.id, "no_show")),
                            ),
                        ),
                      )
                    : h("p", null, "아직 예약이 없습니다."),
                ),
              ),
      ),
      s.tab !== "settings" &&
        s.error &&
        h("p", { className: "notice" }, s.error),
      s.tab !== "settings" && s.msg && h("p", { className: "notice" }, s.msg),
    );
  }
}

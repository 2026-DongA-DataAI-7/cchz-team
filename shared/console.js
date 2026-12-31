import {t} from "/src/shared/locale.js";
import { dialog } from "/src/shared/dialog.js";
import { h, C, api, enter, row, btn, sameSession } from "/src/shared/ui.js";
import { Toast, showToast } from "/src/shared/toast.js";
import { memberSwitches, withChoices } from "/src/shared/switches.js";
import { Password } from "/src/features/my.js";
import { Events } from "/src/features/events.js";
export class Console extends C {
  state = { tab: 0, q: "", error: "" };
  componentDidMount() {
    this.load();
    if (this.area === "partner")
      this.timer = setInterval(async () => {
        try {
          const tags = await api("tags");
          if (this.state.tags?.revision !== tags.revision)
            this.setState({ tags });
        } catch {}
      }, 5000);
  }
  componentWillUnmount() {
    clearInterval(this.timer);
    clearTimeout(this.toastTimer);
  }
  async load() {
    const { flips } = this;
    try {
      // 처음 열 때의 계정을 이 화면의 계정으로 삼는다. 그 뒤에 쿠키가 바뀌면 서버가 읽기와 저장을 거절한다.
      if (!this.state.me) {
        const { user } = await api("me");
        if (user) enter(user.id);
      }
      const [data, me, items, tags] = await Promise.all([
        api(this.area + "/overview"),
        api("me"),
        api("catalogue"),
        api("tags"),
      ]);
      // 읽는 사이에 저장된 알림 스위치는 옛 값으로 덮지 않는다.
      const now = me.user && flips !== this.flips ? { ...me.user, alertSettings: this.state.me.alertSettings } : me.user;
      this.setState({ data, me: now, items, tags });
    } catch (e) {
      this.setState({ error: e.message });
    }
  }
  flips = 0;
  flip(patch) {
    this.flipping ??= memberSwitches({
      user: this.state.me,
      live: sameSession(),
      apply: ({ alertSettings }) => {
        this.flips++;
        this.setState((s) => ({ me: { ...s.me, alertSettings } }));
      },
      show: (choosing) => this.setState({ choosing }),
      failed: (e) => showToast(this, e.message, "warn"),
    });
    return this.flipping(patch);
  }
  async save(path, b, modal = false) {
    try {
      await api(path, b);
      this.setState({ error: "", message: "저장했습니다." });
      await this.load();
      window.scrollTo(0, 0);
      return true;
    } catch (e) {
      if (modal) throw e;
      this.setState({ error: e.message, message: "" });
      window.scrollTo(0, 0);
    }
  }
  go(i) {
    this.setState({ target: null, tab: i, error: "", message: "", q: "" });
    window.scrollTo(0, 0);
  }
  table(rows, cols) {
    return rows.length
      ? h(
          "div",
          { className: "scroll" },
          h(
            "table",
            null,
            h(
              "thead",
              null,
              h(
                "tr",
                null,
                ...Object.keys(cols).map((x) => h("th", { key: x }, x)),
              ),
            ),
            h(
              "tbody",
              null,
              ...rows.map((x, i) =>
                h(
                  "tr",
                  {
                    key: i,
                    className:
                      x.id && this.state.target?.id === x.id ? "target41" : "",
                  },
                  ...Object.entries(cols).map(([k, v]) =>
                    h("td", { key: k }, typeof v === "function" ? v(x) : x[v]),
                  ),
                ),
              ),
            ),
          ),
        )
      : h("p", { className: "quiet" }, "표시할 내역이 없습니다.");
  }
  metrics(entries) {
    return h(
      "div",
      { className: "metrics" },
      ...entries.map(([name, n, i, filter]) =>
        btn(
          [h("small", null, name), h("strong", null, n)],
          () => this.go(i,filter),
          "metric",
          { key: name },
        ),
      ),
    );
  }
  reviews(rows, admin = false) {
    return this.table(rows, {
      장소: "name",
      작성자: "author",
      평점: x=>x.score+" / 5",
      [t("인증 구분")]:x=>[t(x.kind),x.phoneVerified&&t("본인번호 인증")].filter(Boolean).join(" · "),
      내용: (x) =>
        h(
          "div",
          null,
          x.text,
          ...x.images.map((src, i) =>
            h("img", { key: i, src, alt: "리뷰 사진" }),
          ),
          x.reply && h("p", null, "답변 · " + x.reply),
          admin && h("small", null, x.reports.join(" / "), x.reason),
        ),
      처리: (x) => {
        const open = (action, title, field) =>
          dialog({
            title,
            description: x.text,
            field,
            max: action === "reply" ? 800 : 170,
            value: action === "reply" ? x.reply || "" : "",
            report: action === "report",
            action: title,
            submit: (v) =>
              this.save(
                "reviews",
                {
                  id: x.id,
                  action,
                  [action === "reply" ? "text" : "reason"]: v,
                },
                true,
              ),
          });
        return admin
          ? btn(x.hidden ? "복원" : "숨김", () =>
              open(
                "moderate",
                x.hidden ? "리뷰 복원" : "리뷰 숨김",
                "처리 사유",
              ),
            )
          : row(
              btn(x.reply ? "답변 수정" : "답변", () =>
                open(
                  "reply",
                  x.reply ? "답변 수정" : "답변 등록",
                  "사업자 답변",
                ),
              ),
              btn("신고", () => open("report", "리뷰 신고", "상세 사유")),
            );
      },
    });
  }
  render() {
    const { data, me, tab, error, message } = this.state;
    return h(
      "div",
      { className: "office" },
      h(
        "aside",
        null,
        h("a", { href: "/", className: "wordmark" }, "나들이"),
        h(
          "small",
          null,
          this.area === "admin" ? "관리자 시스템" : "사업자 센터",
        ),
        ...this.menu.map((v, i) =>
          btn(v, () => this.go(i), i === tab ? "selected" : "", { key: i }),
        ),
      ),
      h(
        "main",
        null,
        h(
          "header",
          null,
          h("span", null, "로컬 시연 · 가상 거래"),
          row(
            h(Events, {
              office: true,
              user: me && withChoices(me, this.state.choosing),
              select: (t) => {
                this.go(t.page);
                this.setState({ target: t });
                this.load();
              },
              flip: (patch) => this.flip(patch),
            }),
            btn("새로고침", () => this.load()),
            h(
              "details",
              { className: "profile39", ref: (e) => (this.profile = e) },
              h("summary", null, (me?.nickname || "프로필") + " ▾"),
              h(
                "div",
                null,
                ...["계정 정보", "비밀번호 변경"].map((v, i) =>
                  btn(
                    v,
                    () => {
                      this.profile.open = false;
                      this.go(-1 - i);
                    },
                    "btn",
                    { key: i },
                  ),
                ),
                btn("로그아웃", async () => {
                  await api("logout", {});
                  location.reload();
                }),
              ),
            ),
          ),
        ),
        h(
          "h1",
          null,
          tab === -1
            ? "계정 정보"
            : tab === -2
              ? "비밀번호 변경"
              : this.menu[tab],
        ),
        error && h("p", { role: "alert" }, error),
        message && h("p", { role: "status" }, message),
        data &&
          h(
            "section",
            { key: tab },
            tab === -2
              ? h(Password)
              : tab === -1
                ? this.table([me], {
                    아이디: "loginId",
                    닉네임: (x) => x.nickname + (x.tag ? "#" + x.tag : ""),
                    권한: "role",
                    상태: "status",
                  })
                : this.page(data, tab) ||
                  h("p", { className: "quiet" }, "준비 중입니다."),
          ),
      ),
      h(Toast, { text: this.state.toast, type: this.state.toastType }),
    );
  }
}

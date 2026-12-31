import { h, C, api, btn, enter, local } from "../shared/ui.js";
import { setLocale, t } from "../shared/locale.js";
import { Phone } from "../features/phone.js";
// 휴대폰 인증만 하는 작은 창(/phone). 연 화면은 이 창이 닫히면 결과를 서버에 다시 묻는다.
const member = decodeURIComponent(location.hash.slice(1));
// 연 화면의 회원으로만 요청한다. 그 사이 계정이 바뀌었으면 서버가 거절한다.
enter(member || "guest");
setLocale(local("lang", "ko"));
document.title = t("휴대폰 인증");
class PhoneWindow extends C {
  state = {};
  // 창은 번호 칸에 맞춰 작게 열고, QR이 나오면 내용만큼만 키운다. 휴대폰의 새 탭에서는 아무 일도 없다.
  fit() {
    const bar = window.outerHeight - window.innerHeight, want = Math.ceil(this.box.getBoundingClientRect().height) + bar;
    if (want > window.outerHeight) {
      const height = Math.min(want, window.screen.availHeight);
      window.moveTo(window.screenX, Math.max(0, Math.min(window.screenY, window.screen.availHeight - height)));
      window.resizeTo(window.outerWidth, height);
    }
  }
  async componentDidMount() {
    new window.ResizeObserver(() => this.fit()).observe(this.box);
    try {
      const { user } = await api("me");
      if (user?.id === member && user.phoneVerified === true) this.finish();
    } catch { /* 확인하지 못해도 인증은 시작할 수 있다. */ }
  }
  finish = () => {
    this.setState({ done: true });
    window.close();
  };
  render() {
    return h("main", { className: "phoneWin", ref: (box) => { this.box = box; } },
      h("strong", { className: "wordmark" }, "나들이"),
      this.state.done
        ? h("p", { role: "status" }, t("휴대폰 인증 완료"))
        : h(Phone, { account: true, done: this.finish }),
      btn(t("닫기"), () => window.close()));
  }
}
ReactDOM.render(h(PhoneWindow), document.getElementById("root"));

import { h, C } from "../shared/ui.js";
import { t } from "../shared/locale.js";
import { dialog } from "../shared/dialog.js";
import { koreanDay } from "../shared/koreanDate.js";
import { Switch } from "../shared/switches.js";
import { forgetLocation } from "./nearby.js";
import { locationAgreed, agreeLocation, onLocationChange, LocationTerms } from "./locationConsent.js";

// 닉네임은 6개월에 한 번만 바꿀 수 있다. 막는 것은 서버이고 여기서는 미리 알린다.
export function NicknameForm({ user, save }) {
  const next = user.nicknameNext && Date.parse(user.nicknameNext) > Date.now() ? user.nicknameNext : null;
  const submit = async (e) => {
    e.preventDefault();
    const nickname = e.target.elements.nickname.value.trim();
    // 그대로면 바꾼 것으로 세지 않으므로 묻지 않는다.
    if (nickname !== user.nickname && !(await dialog({
      title: "닉네임을 바꿀까요?",
      description: nickname + " · " + t("닉네임을 바꾸면 6개월 동안 다시 바꿀 수 없어요."),
      action: "변경",
    }))) return;
    await save({ nickname });
  };
  return h(
    "form",
    { className: "editor", onSubmit: submit },
    h("p", null, "아이디", " · ", user.loginId || user.id),
    h(
      "label",
      null,
      "닉네임",
      h("input", {
        key: user.nickname,
        name: "nickname",
        defaultValue: user.nickname,
        maxLength: 30,
        required: true,
        disabled: !!next,
        "aria-describedby": "nickname-rule",
      }),
    ),
    h(
      "div",
      { id: "nickname-rule", className: "rule411" },
      h("p", null, "닉네임은 6개월에 한 번만 바꿀 수 있어요."),
      next
        ? h("p", { className: "next411" }, koreanDay(next) + "부터 바꿀 수 있어요.")
        : h("p", null, "가입 후 첫 변경은 바로 할 수 있어요."),
    ),
    h("button", { className: "btn primary", disabled: !!next }, "저장"),
  );
}
export function marketingText({ on, at, saving }) {
  if (saving) return "저장하는 중이에요.";
  if (!at) return on ? "동의함" : "동의하지 않음";
  return (on ? "동의함" : "철회함") + " · " + koreanDay(at);
}
// 위치정보 이용 동의. 이 브라우저에만 남는 답이라 서버에 보내지 않는다.
export class LocationUse extends C {
  state = { on: locationAgreed() };
  // 다른 탭이나 길찾기 창에서 바꾼 답을 따라간다.
  componentDidMount() { this.quiet = onLocationChange(() => this.setState({ on: locationAgreed() })); }
  componentWillUnmount() { this.quiet?.(); }
  change = (on) => {
    if (on) agreeLocation();
    else forgetLocation();
    this.setState({ on });
  };
  render() {
    return h("div", { className: "switches41" },
      h("label", null,
        h("span", null, t("현재 위치 사용"), h("small", { "aria-live": "polite" }, t(this.state.on ? "동의함" : "동의하지 않음"))),
        h(Switch, { on: this.state.on, change: this.change })),
      h(LocationTerms));
  }
}
// 끌 때만 확인한다. 확인하기 전에는 스위치가 움직이지 않는다.
export function Marketing({ user, flip }) {
  const { marketing } = user;
  const change = async (on) => {
    if (!on && !(await dialog({
      title: "이벤트·혜택 이메일을 그만 받을까요?",
      description: t("이벤트·혜택 안내를 더 이상 받지 않아요. 예약 알림은 그대로 받아요."),
      action: "동의 철회",
    }))) return;
    flip({ marketing: on });
  };
  return h(
    "div",
    { className: "switches41" },
    h(
      "label",
      null,
      h("span", null, "이벤트·혜택 이메일 받기", h("small", { "aria-live": "polite" }, marketingText(marketing))),
      h(Switch, { on: marketing.on, change }),
    ),
  );
}

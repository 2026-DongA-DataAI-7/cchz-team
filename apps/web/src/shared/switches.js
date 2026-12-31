import { h, api } from "./ui.js";
import { choices } from "./choices.js";
// 켜고 끄는 스위치. 모양은 controls.css에 있다. 이름은 감싼 label로 붙인다.
export const Switch = ({ on, change, disabled }) =>
  h("input", { type: "checkbox", role: "switch", className: "switch411", checked: on, disabled, onChange: (e) => change(e.target.checked) });
// 알림과 마케팅 동의를 저장한다. 고른 것은 {marketing, 알림 종류: 켜짐}으로 받는다.
export function memberSwitches({ user, ...screen }) {
  return choices({
    send({ marketing, ...alerts }) {
      return api("switches", {
        ...(marketing === undefined ? {} : { marketing }),
        ...(Object.keys(alerts).length ? { alertSettings: alerts } : {}),
      });
    },
    // 다른 창에서 계정이 바뀌었으면 그 회원의 값을 쓰지 않는다.
    async read() {
      const { user: now } = await api("me");
      return now?.id === user.id ? now : null;
    },
    ...screen,
  });
}
// 서버가 확인한 회원 정보에 아직 저장 중인 선택을 겹친다.
export function withChoices(user, { marketing, ...alerts } = {}) {
  return {
    ...user,
    alertSettings: { ...user.alertSettings, ...alerts },
    marketing: marketing === undefined ? user.marketing : { on: marketing, saving: true },
  };
}

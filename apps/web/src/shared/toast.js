import { h, icon } from "./ui.js";
// 화면 아래에 잠깐 뜨는 안내. type은 부르는 쪽에서 정한다. info는 일반과 성공, warn은 경고와 오류다.
export const TOAST_MS = 5000;
export function Toast({ text, type }) {
  const warn = type === "warn";
  return h(
    "div",
    { className: "toast" + (warn ? " warn" : "") + (text ? " on" : ""), role: warn ? "alert" : "status" },
    text && warn && icon("alert-triangle", 20),
    h("span", null, text),
  );
}
// 새 안내가 뜨면 시간을 처음부터 다시 센다. owner는 toast와 toastType을 상태로 갖는 화면이다.
export function showToast(owner, text, type) {
  owner.setState({ toast: text, toastType: type });
  clearTimeout(owner.toastTimer);
  owner.toastTimer = setTimeout(() => owner.setState({ toast: "" }), TOAST_MS);
}

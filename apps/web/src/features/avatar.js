// 회원의 프로필 사진. 사진이 없으면 기본 그림을 보여 준다. 휘장 테두리까지 두른 것은 showcase.js의 Portrait다.
import { h } from "../shared/ui.js";
export function Avatar({ user }) {
  return h(
    "span",
    { className: "face4 " + (user.tint || "neutral") },
    user.avatar
      ? h("img", { src: user.avatar, alt: "프로필 사진" })
      : h("svg", {viewBox:"0 0 48 48", className:"avatar-shape", "aria-hidden":true},
          h("circle", {cx:24, cy:15, r:10.5, fill:"currentColor"}),
          h("path", {d:"M5 48v-5a19 19 0 0 1 38 0v5Z", fill:"currentColor"})),
  );
}

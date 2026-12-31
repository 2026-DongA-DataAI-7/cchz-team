import { h } from "../shared/ui.js";

// 보여 줄 내용이 없을 때의 문구.
export const empty = (s) => h("div", { className: "empty" }, s);

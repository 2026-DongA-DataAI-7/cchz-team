import { h, btn } from "../shared/ui.js";

// 불러오지 못했을 때의 안내. 찾아봤는데 없는 것과 헷갈리지 않게 이유와 다시 시도 버튼을 보여 준다.
export const failure = (message, again) =>
  h("div", { className: "empty failure" }, h("p", { role: "alert" }, message), btn("다시 시도", again));

import {dialog as showMessage} from "../shared/dialog.js";
import { h, api } from "../shared/ui.js";
import { t } from "../shared/locale.js";
export function Password() {
  return h(
    "form",
    {
      className: "editor",
      onSubmit: async (e) => {
        e.preventDefault();
        const f = e.target;
        try {
          if (f.elements.password.value !== f.elements.confirm.value)
            throw Error("새 비밀번호가 일치하지 않아요.");
          await api("profile", {
            current: f.elements.current.value,
            password: f.elements.password.value,
          });
          f.reset();
          showMessage({title:t("비밀번호를 변경했어요.")});
        } catch (x) {
          showMessage({title:t(x.message)});
        }
      },
    },
    h("input", {
      name: "current",
      type: "password",
      placeholder: "현재 비밀번호",
      required: true,
      autoComplete: "current-password",
    }),
    h("input", {
      name: "password",
      type: "password",
      placeholder: "새 비밀번호 · 영문과 숫자 8~64자",
      required: true,
      autoComplete: "new-password",
    }),
    h("input", {
      type: "password",
      name: "confirm",
      required: true,
      placeholder: "새 비밀번호 확인",
      autoComplete: "new-password",
    }),
    h("button", { className: "btn" }, "비밀번호 변경"),
  );
}

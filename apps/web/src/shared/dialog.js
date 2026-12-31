import {trashPath} from "./icons.js";
import { t } from "./locale.js";
// Native dialog provides focus containment and return focus, with the same form for all roles.
export const ask = (title) => dialog({ title });
export function dialog({
  title,
  description,
  field,
  value = "",
  max = 800,
  report = false,
  action = "확인",
  danger = false,
  submit,
}) {
  return new Promise((resolve) => {
    const box = document.createElement("dialog");
    box.className = "dialog391";
    box.setAttribute("aria-labelledby", "dialog-title");
    const make = (parent, name, text) => {
      const node = document.createElement(name);
      if (text) node.textContent = t(text);
      parent.append(node);
      return node;
    };
    const form = make(box, "form");
    make(form, "h2", title).id = "dialog-title";
    if (description) make(form, "p").textContent = description;
    let select,
      input,
      busy = false;
    if (report) {
      select = make(form, "select");
      select.setAttribute("aria-label", t("신고 사유"));
      for (const v of [
        "광고·스팸",
        "욕설·비방",
        "관련 없는 내용",
        "개인정보 노출",
        "기타",
      ])
        make(select, "option", v).value = v;
    }
    if (field) {
      const label = make(form, "label", field);
      input = make(label, max <= 50 ? "input" : "textarea");
      input.maxLength = max;
      input.value = value;
      input.autofocus = true;
    }
    const error = make(form, "small");
    error.setAttribute("role", "alert");
    const buttons = make(form, "footer"),
      cancel = make(buttons, "button", "취소"),
      ok = make(buttons, "button", action);
    cancel.type = "button";
    cancel.className = "btn";
    ok.className = "btn primary" + (danger ? " danger" : "");
    if (danger) {
      cancel.autofocus = true;
      const mark = document.createElement("span");
      mark.setAttribute("aria-hidden","true");
      mark.innerHTML = '<svg class="ico" viewBox="0 0 24 24" stroke-width="1.75">'+'<path d="'+trashPath+'"/></svg>';
      ok.prepend(mark);
    }
    function finish(result) {
      box.close();
      box.remove();
      resolve(result);
    }
    const close = () => {
      if (busy) return;
      if (input && input.value !== value && !error.dataset.warn) {
        error.dataset.warn = "1";
        error.textContent = t(
          "작성한 내용을 버리려면 취소를 한 번 더 눌러 주세요.",
        );
        return;
      }
      finish(false);
    };
    cancel.onclick = close;
    box.oncancel = (e) => {
      e.preventDefault();
      close();
    };
    box.onclick = (e) => {
      if (e.target === box) close();
    };
    form.oninput = () => {
      error.textContent = "";
      delete error.dataset.warn;
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (busy) return;
      const text = input?.value.trim();
      if (input && !text && (!report || select.value === "기타")) {
        error.textContent = t("내용을 입력해 주세요.");
        input.focus();
        return;
      }
      const result = report
        ? [select.value, text].filter(Boolean).join(" · ")
        : input
          ? text
          : true;
      busy = true;
      ok.disabled = cancel.disabled = true;
      try {
        await submit?.(result);
        finish(result);
      } catch (err) {
        error.textContent = t(err.message);
        busy = false;
        ok.disabled = cancel.disabled = false;
      }
    };
    document.body.append(box);
    box.showModal();
  });
}

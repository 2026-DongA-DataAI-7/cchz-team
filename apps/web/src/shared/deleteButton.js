import {btn,icon} from "./ui.js";
import {dialog} from "./dialog.js";
import {t} from "./locale.js";

export function deleteButton(title, submit, {label="삭제", description, disabled=false}={}) {
  return btn([icon("trash"), t(label)], () =>
    dialog({title:t(title), description, action:t(label), danger:true, submit}),
    "deleteAction", {disabled});
}

import {deleteButton} from "../shared/deleteButton.js";
import {t} from "./locale.js";
import {dialog as showMessage} from "../shared/dialog.js";
import { h, btn, C } from "./ui.js";
import { picture } from "./files.js";
export class Upload extends C {
  state = { busy: false };
  render() {
    const { list = [], change, max = 5, label = t("사진") } = this.props;
    return h(
      "div",
      null,
      h(
        "label",
        null,
        label + " · " + list.length + "/" + max,
        h("input", {
          type: "file",
          accept: "image/jpeg,image/png,image/webp",
          multiple: max > 1,
          disabled: this.state.busy || list.length >= max,
          onChange: async (e) => {
            const a = Array.from(e.target.files);
            e.target.value = "";
            if (a.length + list.length > max)
              return showMessage({title:t("최대 {n}장까지 선택하세요.").replace("{n}",max)});
            this.setState({ busy: true });
            try {
              const pics = [];
              for (const f of a) pics.push(await picture(f));
              change(list.concat(pics));
            } catch (err) {
              showMessage({title:err.message});
            } finally {
              this.setState({ busy: false });
            }
          },
        }),
      ),
      h(
        "div",
        { className: "strip39" },
        ...list.map((src, i) =>
          h(
            "div",
            { key: i },
            h("img", { src, alt: label }),
            deleteButton("사진을 삭제할까요?",
              () => change(list.filter((_, j) => i !== j)),
              { disabled: this.state.busy },
            ),
          ),
        ),
      ),
    );
  }
}
export class Photos extends C {
  state = { index: null };
  render() {
    const a = this.props.list,
      i = this.state.index,
      move = (n) =>
        this.setState({ index: n === null ? null : (n + a.length) % a.length });
    if (!a.length) return null;
    return h(
      "div",
      { className: "strip39" },
      ...a.map((src, j) =>
        btn(
          h("img", { src, alt: "리뷰 사진 " + (j + 1), loading: "lazy", decoding: "async" }),
          () => move(j),
          "thumb39",
          { key: j },
        ),
      ),
      i != null &&
        (ReactDOM.createPortal || ReactDOM.unstable_createPortal)(
          h(
            "div",
            {
              className: "zoom39",
              role: "dialog",
              onClick: () => move(null),
              onKeyDown: (e) => {
                if (e.key === "Escape") move(null);
              },
            },
            btn("닫기", () => move(null), "btn close39", { autoFocus: true }),
            a.length > 1 &&
              btn("‹", (e) => {
                e.stopPropagation();
                move(i - 1);
              }),
            h("img", { src: a[i], alt: "리뷰 사진 확대" }),
            a.length > 1 &&
              btn("›", (e) => {
                e.stopPropagation();
                move(i + 1);
              }),
          ),
          document.body,
        ),
    );
  }
}

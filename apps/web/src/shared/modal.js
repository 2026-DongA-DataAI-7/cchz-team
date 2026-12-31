import { h, C } from "./ui.js";
import { t } from "./locale.js";
// 화면 위에 뜨는 상자. 초점 가두기, Esc, 돌아갈 초점은 브라우저의 dialog가 맡는다.
// 그리는 동안 떠 있다. Esc나 바깥을 누르면 close를 부르고, 닫는 일은 부른 쪽이 한다.
let serial = 0;
export class Modal extends C {
  id = "modal-" + ++serial;
  componentDidMount() {
    this.box.showModal();
  }
  componentWillUnmount() {
    this.box?.close();
  }
  render() {
    const { title, close, className = "", children } = this.props;
    return h("dialog", {
      className: "dialog391 modal " + className,
      "aria-labelledby": this.id,
      ref: (box) => { if (box) this.box = box; },
      onCancel: (e) => { e.preventDefault(); close(); },
      // 안에서 글자를 끌다가 밖에서 손을 떼도 click은 바깥에서 난다. 누르기도 바깥에서 했을 때만 닫는다.
      onMouseDown: (e) => { this.outside = e.target === e.currentTarget; },
      onClick: (e) => { if (this.outside && e.target === e.currentTarget) close(); },
    }, h("div", { className: "modalBody" }, h("h2", { id: this.id }, t(title)), children));
  }
}

import { h, C, btn } from "../shared/ui.js";
export class Rail extends C {
  state = { back: false, next: false };
  measure = () => {
    const el = this.el;
    if (!el) return;
    const back = el.scrollLeft > 2,
      next = el.scrollWidth - el.clientWidth - el.scrollLeft > 2;
    if (back !== this.state.back || next !== this.state.next)
      this.setState({ back, next });
  };
  componentDidMount() {
    this.measure();
    this.resize = new ResizeObserver(this.measure);
    this.resize.observe(this.el);
    window.addEventListener("resize", this.measure);
  }
  componentDidUpdate() {
    this.measure();
  }
  componentWillUnmount() {
    this.resize.disconnect();
    window.removeEventListener("resize", this.measure);
  }
  stop() {
    this.drag = null;
    if (this.el) this.el.style.scrollSnapType = "";
    setTimeout(() => (this.moved = false), 0);
  }
  move = (n) => {
    const el = this.el,
      step =
        el.children[1]?.offsetLeft - el.children[0]?.offsetLeft ||
        el.clientWidth;
    el.scrollBy({
      left: n * step * Math.max(1, Math.round(el.clientWidth / step)),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  };
  render() {
    const { children, className } = this.props;
    return h(
      "div",
      { className: "rail39" },
      h(
        "div",
        {
          className: className + " track39",
          ref: (el) => (this.el = el),
          onScroll: this.measure,
          onMouseDown: (e) => {
            if (e.button === 0 && !e.target.closest("button"))
              this.drag = { x: e.clientX, left: this.el.scrollLeft };
          },
          onDragStart: (e) => e.preventDefault(),
          onMouseMove: (e) => {
            if (!this.drag || !(e.buttons & 1)) return;
            const dx = e.clientX - this.drag.x;
            if (Math.abs(dx) > 6) {
              this.moved = true;
              this.el.style.scrollSnapType = "none";
              this.el.scrollLeft = this.drag.left - dx;
              e.preventDefault();
            }
          },
          onMouseUp: () => this.stop(),
          onMouseLeave: () => this.stop(),
          onClickCapture: (e) => {
            if (this.moved) {
              e.stopPropagation();
              e.preventDefault();
            }
          },
          onKeyDown: (e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              e.preventDefault();
              this.move(e.key === "ArrowRight" ? 1 : -1);
            }
          },
          tabIndex: 0,
        },
        children,
      ),
      ...[-1, 1].map(
        (n) =>
          (n < 0 ? this.state.back : this.state.next) &&
          btn(
            h("span", null),
            () => this.move(n),
            "arrow39 " + (n < 0 ? "prev39" : "next39"),
            { key: n, "aria-label": n < 0 ? "이전 콘텐츠" : "다음 콘텐츠" },
          ),
      ),
    );
  }
}

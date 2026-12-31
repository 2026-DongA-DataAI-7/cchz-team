import { C, h } from "../shared/ui.js";
import { latest } from "../shared/latest.js";
import { raniFrames } from "./raniFrames.js";

const FPS = 15, COLS = 8;
export const REST_MS = 10000;
// 가만히 있을 때 10초마다 하나씩 한다. 대부분 귀를 쫑긋하고 가끔 둘러보거나 한 바퀴 돈다.
export const restMotions = ["ear", "ear", "look", "ear", "ear", "spin"];
// 라니를 누를 때마다 차례로 한다.
export const tapMotions = ["spin", "found", "hello", "ear"];

// 대화 상태에 맞는 동작. 답을 찾는 동안은 두리번거리고, 결과가 없거나 실패하면 고개를 숙인다.
export function raniMood(messages, busy) {
  const last = messages.at(-1);
  if (!last) return "hello";
  if (busy) return "look";
  if (last.stopped || last.care || last.talk === "care") return "ear";
  if (last.talk) return "hello";
  if (last.failed) return "sorry";
  return last.items?.length || last.plan || last.confirmation ? "found" : "sorry";
}

const sheet = (name) => `/assets/rani/${name}.webp`;
export function sheetStyle(name) {
  const rows = Math.ceil(raniFrames[name] / COLS);
  return { backgroundImage: `url("${sheet(name)}")`, backgroundSize: `${COLS * 100}% ${rows * 100}%` };
}
export function keyframes(name) {
  const count = raniFrames[name], rows = Math.ceil(count / COLS);
  const at = (i) => `${(i % COLS) * 100 / (COLS - 1)}% ${rows > 1 ? Math.floor(i / COLS) * 100 / (rows - 1) : 0}%`;
  // 마지막 칸을 한 프레임 동안 보여 주려고 끝에 같은 칸을 한 번 더 둔다.
  return Array.from({ length: count + 1 }, (_, i) => ({
    backgroundPosition: at(Math.min(i, count - 1)), offset: i / count, easing: "step-end",
  }));
}
const lessMotion = () => matchMedia("(prefers-reduced-motion: reduce)");

export const raniFace = () => h("img", { className: "rani-face", src: "/assets/rani/face.webp", alt: "" });

export class Rani extends C {
  asks = latest();
  rests = 0;
  taps = 0;
  setNode = (node) => { this.node = node; };
  componentDidMount() {
    this.less = lessMotion();
    this.less.addEventListener("change", this.settingChanged);
    this.play(this.props.mood);
  }
  componentDidUpdate(prev) {
    if (prev.mood !== this.props.mood || prev.turn !== this.props.turn) this.play(this.props.mood);
  }
  componentWillUnmount() {
    this.less.removeEventListener("change", this.settingChanged);
    this.asks();
    this.stop();
  }
  // "동작 줄이기"를 켜면 하던 동작과 받고 있던 그림을 버리고 멈춘다. 끄면 쉬는 상태부터 다시 움직인다.
  settingChanged = () => {
    this.asks();
    this.stop();
    if (this.less.matches) this.stand();
    else this.rest();
  };
  stand() { Object.assign(this.node.style, sheetStyle("ear")); }
  stop() {
    clearTimeout(this.timer);
    this.motion?.cancel();
    this.motion = null;
  }
  async play(name) {
    const current = this.asks();
    this.stop();
    if (this.less.matches) return this.stand();
    try {
      const image = new Image();
      image.src = sheet(name);
      await image.decode();
      if (!current() || this.less.matches) return;
      Object.assign(this.node.style, sheetStyle(name));
      this.motion = this.node.animate(keyframes(name), raniFrames[name] * 1000 / FPS);
      await this.motion.finished;
    } catch {
      // 그림을 못 받았거나 다른 동작으로 바뀌었다. 움직임이 없어도 도우미는 그대로 쓸 수 있다.
    }
    if (current()) this.rest();
  }
  rest() {
    this.motion = null;
    if (this.props.mood === "look") return void (this.timer = setTimeout(() => this.play("look"), 300));
    this.stand();
    this.timer = setTimeout(() => this.play(restMotions[this.rests++ % restMotions.length]), REST_MS);
  }
  tap = () => {
    if (this.props.mood !== "look") this.play(tapMotions[this.taps++ % tapMotions.length]);
  };
  render() {
    return h("button", { type: "button", className: "rani", "aria-label": "라니와 인사하기", onClick: this.tap },
      h("span", { className: "rani-sprite", ref: this.setNode, style: sheetStyle("ear") }));
  }
}

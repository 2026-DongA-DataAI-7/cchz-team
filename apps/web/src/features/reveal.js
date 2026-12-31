// 여행 도우미의 결과 카드를 하나씩 보여 준다. 카드가 자리를 넓히는 만큼 아래의 라니가 밀려 내려간다.
export const STEP_MS = 320, GROW_MS = 420;
export const revealTime = (count) => count ? STEP_MS * (count - 1) + GROW_MS : 0;
export const lessMotion = () => !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// 새 내용을 따라 맨 아래로 내린다. 사용자가 손을 대거나 위로 올리면 멈추고, 맨 아래로 돌아오면 다시 따라간다.
export class Follow {
  away = false;
  grip = null; // 손가락을 댄 동안, 대기 전의 상태
  top = 0;
  reset() { this.away = false; this.top = 0; }
  // 손가락을 대면 바로 멈춘다. 천천히 올릴 때 위치만 봐서는 늦게 알아챈다.
  touch(box) {
    this.grip = { top: box.scrollTop, away: this.away };
    this.away = true;
  }
  // 누르기만 하고 움직이지 않았으면 하던 대로 한다.
  release(box) {
    const { grip } = this;
    this.grip = null;
    if (grip && Math.abs(box.scrollTop - grip.top) < 1) this.away = grip.away;
    else this.scrolled(box);
  }
  // 휠을 위로 굴리면 바로 멈춘다. 더 올라갈 곳이 없으면 그대로 둔다.
  wheel(box) {
    if (box.scrollTop > 0) this.away = true;
  }
  scrolled(box) {
    const up = box.scrollTop < this.top - 0.5;
    this.top = box.scrollTop;
    if (up) this.away = true;
    else if (!this.grip && box.scrollHeight - box.clientHeight - box.scrollTop < 4) this.away = false;
  }
  down(box) {
    if (!box || this.away) return;
    box.scrollTop = box.scrollHeight;
    this.top = box.scrollTop;
  }
  // 움직이는 동안 매 화면마다 따라간다.
  run(box, ms) {
    this.stop();
    if (!box || !globalThis.requestAnimationFrame) return;
    const end = performance.now() + ms;
    const step = () => {
      this.down(box());
      this.frame = performance.now() < end ? requestAnimationFrame(step) : null;
    };
    step();
  }
  stop() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = null;
  }
}

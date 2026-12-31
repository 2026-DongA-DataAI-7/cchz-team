// 목록의 자리가 바뀔 때 전 자리에서 새 자리로 미끄러지게 한다. 화면을 바꾸기 전에 부르고, 바꾼 뒤 돌려준 함수를 부른다.
// 동작 줄이기를 켰으면 바로 바뀐다.
export function slide(list, ms = 200) {
  if (!list?.children || matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  const spots = () => {
    const base = list.getBoundingClientRect();
    return new Map([...list.children].map((el) => {
      const r = el.getBoundingClientRect();
      return [el, [r.left - base.left, r.top - base.top]];
    }));
  };
  const old = spots();
  return () => {
    for (const [el, [x, y]] of spots()) {
      const from = old.get(el);
      if (!from || (from[0] === x && from[1] === y)) continue;
      el.animate([{ transform: `translate(${from[0] - x}px,${from[1] - y}px)` }, { transform: "none" }], { duration: ms, easing: "ease-out" });
    }
  };
}

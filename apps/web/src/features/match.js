import { h, icon } from "../shared/ui.js";
import { t } from "../shared/locale.js";
// 고른 태그와 장소가 얼마나 맞는지 보여 준다. 숫자와 태그는 검색 답(matchPercent, matchedTags, relatedTags)을 그대로 쓴다.
// 카드에 보여 줄 태그 수. 넘으면 나머지를 +N으로 줄인다.
const SHOWN = 8;
const plain = (name) => String(name).normalize("NFKC").trim().toLowerCase();
export function matchOf(item, tags) {
  if (!tags?.length || item.matchPercent == null) return null;
  const hits = new Set((item.matchedTags || []).map(plain)), related = item.relatedTags || [];
  const matched = tags.filter((n) => hits.has(plain(n))), missed = tags.filter((n) => !hits.has(plain(n)));
  // 고른 태그는 하나도 없고 연관 태그만 있는 곳이다. 0%로 보이지 않게 따로 표시한다.
  const near = !matched.length && related.length > 0;
  const chips = near
    ? related.map((name) => ({ name, kind: "near" }))
    : [...matched.map((name) => ({ name, kind: "hit" })), ...missed.map((name) => ({ name, kind: "miss" }))];
  return { percent: item.matchPercent, near, matched, missed, related, chips: chips.slice(0, SHOWN), more: Math.max(0, chips.length - SHOWN) };
}
export function Match({ item, tags }) {
  const m = matchOf(item, tags);
  if (!m) return null;
  const names = (title, list) => list.length > 0 && t(title) + " " + list.map(t).join(", ");
  const label = (m.near
    ? [t("연관 태그만 맞아요"), names("연관 태그", m.related)]
    : [t("태그 매칭도") + " " + m.percent + "%", names("맞은 태그", m.matched), names("맞지 않은 태그", m.missed)]
  ).filter(Boolean).join(" · ");
  return h(
    "div",
    { className: "match411", role: "img", "aria-label": label },
    h(
      "span",
      { className: "gauge411" + (m.near ? " near" : "") },
      h(
        "svg",
        { viewBox: "0 0 52 52", "aria-hidden": true },
        h("circle", { cx: 26, cy: 26, r: 23 }),
        !m.near && m.percent > 0 && h("circle", { className: "fill", cx: 26, cy: 26, r: 23, pathLength: 100, strokeDasharray: m.percent + " 100" }),
      ),
      h("b", null, m.near ? "연관" : m.percent + "%"),
    ),
    h(
      "span",
      { className: "chips411" },
      h("small", null, m.near ? "연관 태그만 맞아요" : "태그 매칭도"),
      ...m.chips.map(({ name, kind }) =>
        h("span", { key: name, className: kind }, kind === "hit" && icon("check", 15), h("span", null, "#" + name)),
      ),
      m.more > 0 && h("span", { key: "more", className: "more411" }, "+" + m.more),
    ),
  );
}

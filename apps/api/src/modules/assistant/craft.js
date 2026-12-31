// 질문이 가리키는 공예. "한지 공예 체험할 수 있는 공방"에서 "한지"를, "매듭 배우고 싶어"에서 "매듭"을 읽는다.
// AI는 부탁한 수를 채우려고 다른 공방도 함께 준다. 공예를 물었으면 그 공예인 곳만 남긴다.
import { matchesCategory } from "../../../../web/src/shared/categories.js";
import { compact, escapeRegExp } from "../../../../web/src/shared/searchText.js";
import { courseConfig } from "../../../../web/src/features/courseConfig.js";
import { aliases } from "../tags/search-terms.js";
import { contentWords } from "./words.js";
// 태그가 붙은 곳의 절반 이상이 공방이면 공예 이름으로 본다. "공예", "체험"처럼 넓은 태그는 뺀다.
function craftTags(items) {
  const count = new Map();
  for (const p of items) {
    const n = matchesCategory(p, "공방") ? 1 : 0;
    for (const t of p.tags || []) {
      const [all, made] = count.get(t) || [0, 0];
      count.set(t, [all + 1, made + n]);
    }
  }
  return [...count].filter(([t, [all, made]]) => made * 2 >= all && !courseConfig.broadTags.includes(t)).map(([t]) => compact(t));
}
export function craftsIn(q, items) {
  const tags = craftTags(items), words = contentWords(q);
  // 낱말의 앞부분만 본다. "조용한지 알려 줘"의 "한지"는 공예가 아니다.
  const said = [...tags.map((t) => [t, t]), ...Object.entries(aliases).filter(([, t]) => tags.includes(t))]
    .filter(([name]) => words.some((w) => w.startsWith(name))).map(([, t]) => t);
  // "전통매듭"을 "매듭"이라고만 말해도 읽는다. "도자기"의 "자기"처럼 한 글자만 뺀 말은 읽지 않는다.
  const short = words.flatMap((w) => tags.filter((t) => t.endsWith(w) && t.length - w.length > 1).flatMap((t) => [w, t]));
  return [...new Set([...said, ...short])];
}
// 이름이나 태그에 그 공예가 있거나, 소개에 그 말로 시작하는 낱말이 있는 곳. "희귀한지"처럼 다른 말에 걸친 글자는 세지 않는다.
const named = (p, crafts) => [p.name, ...(p.tags || [])].some((x) => crafts.some((c) => compact(x).includes(c)));
export const madeOf = (p, crafts) => named(p, crafts) || crafts.some((c) => new RegExp(`(?<![가-힣])${escapeRegExp(c)}`).test(p.description || ""));
// 등록된 곳에서 그 공예인 곳. 소개에만 나오는 곳은 뒤에 둔다.
export const placesOf = (items, crafts) => items.filter((p) => madeOf(p, crafts)).sort((a, b) => named(b, crafts) - named(a, crafts));

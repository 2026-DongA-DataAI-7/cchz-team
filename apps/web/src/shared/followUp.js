// 앞 질문을 이어서 묻는 말을 읽는다. 서버가 앞 질문에 잇고, 화면은 내 주변을 다시 찾을지 정할 때 쓴다.
import { compact } from "./searchText.js";
const HEAD = "^(?:(?:그럼|그러면|혹시|아니|음|근데|그런데|라니야?|여기|거기|이거|이것|이곳|저거|그거|좀)\\s*)*";
const PARTICLE = "(?:은|는|도|을|를|이|가|로|으로|만)?";
// "없어?", "추천해 주라고", "보여 줘"처럼 뒤에 붙는 부탁.
const ASK = "(?:(?:좀|하나만|몇\\s*(?:개|곳|군데)만?)\\s*)?(?:(?:없|있)(?:어|나|니|을까|냐|는지)|어때|추천|보여|알려|찾아|골라|소개|부탁|줘|주라|주세요|보고\\s*싶|볼래|원해)[가-힣\\s]*";
const COUNT = "(?:(?:\\d+|몇|한두|두세|한|두|세)\\s*(?:곳|군데|개)\\s*(?:만\\s*)?)?";
const END = "[\\s?!.~…ㅋㅎㅠㅜ]*$";
const PLAIN = /^(?:곳|데|거|것|장소|군데|여행지|추천)$/;
const more = new RegExp(`${HEAD}(?:(?:말고|빼고|외에)(?:는|도)?\\s*)?(?:([가-힣]{1,8})\\s+)??${COUNT}(?:(?:더|또|다른|딴|나머지|계속)\\s*)+(?:많이\\s*)?(?:([가-힣]{1,8}?)\\s*)??${PARTICLE}\\s*(?:${ASK})?${END}`);
const instead = new RegExp(`${HEAD}(?<=여기|거기|이거|이것|이곳|저거|그거)\\s*(?:말고|빼고|외에)(?:는|도)?\\s*(?:${ASK})?${END}`);
const moreEn = /^(?:any(?:thing)?\s+(?:more|others?|else)|(?:show|give|find)\s+(?:me\s+)?(?:some\s+)?(?:more|others?)|(?:some\s+)?more|others?|what\s+else|something\s+else|next)(?:\s+(?:places?|options?|please|ones?))*[\s?!.]*$/i;
const moreJa = /^(?:他に?|ほかに?|もっと|別の|次)(?:は|も|の)?(?:ところ|場所|もの)?(?:は|も|を)?(?:ありますか|ありませんか|ある|ない|ないの|ないですか|教えて|見せて|おすすめ)?(?:ください)?[\s?？!。]*$/;
// 앞 질문에 없던 이름이 들었으면("더 유명한 양조장") 이어 묻는 말로 보지 않는다.
export function asksMore(q, before = "") {
  const text = q.trim(), hit = text.match(more);
  if (hit) return hit.slice(1, 3).every((x) => !x || PLAIN.test(x) || compact(before).includes(x));
  return instead.test(text) || moreEn.test(text) || moreJa.test(text);
}
// "더 조용한 데 없어?", "좀 조용한 데로"의 꾸미는 말.
const tone = new RegExp(`${HEAD}(?:좀\\s*)?(?:더\\s*)?([가-힣]{1,8}[한운쁜큰인]|싼|작은|넓은|좋은|맑은)\\s*(?:곳|데|거|것|장소)(은|는|로|으로|도|를|을)?\\s*(${ASK})?${END}`);
export function askedTone(q) {
  const hit = q.trim().match(tone);
  if (hit?.[1] === "가까운") return null;
  // "조용한 곳 추천해 줘"는 새 질문이다. "더"나 "좀"이 있거나 "~로", "~는"으로 끝날 때만 잇는다.
  return hit && (/(?:^|\s)(?:더|좀)\s*/.test(q.trim()) || (hit[2] && !hit[3])) ? hit[1] : null;
}

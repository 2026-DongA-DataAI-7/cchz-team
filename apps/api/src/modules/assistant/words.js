// 질문의 핵심 낱말로 찾기. "우울한데 바닷가에 가고싶어"에서 "바닷가"를 골라 이름, 태그, 소개에 든 곳을 찾는다.
// AI가 여행 질문을 마음 이야기로 읽고 장소를 보내지 않을 때만 쓴다(v5.0.36). AI가 늘 장소를 보내면 지워도 된다.
import { compact, textBoost } from "../../../../web/src/shared/searchText.js";
// 찾을 것을 가리키지 않는 말. 마음, 부탁, 움직임, 꾸밈말이다. 앞부분만 견준다.
const EMPTY = /^(?:우울|힘들|힘든|지치|지쳐|지친|피곤|답답|외로|외롭|슬프|슬퍼|속상|심심|번아웃|스트레스|마음|기분|생각|너무|정말|진짜|요즘|그냥|잠깐|혼자|조용|아무|직접|같은|좋은|좋을|이런|그런|싶|만들|만드|배우|배워|보고|보러|보는|가고|가기|가는|가려|갈만|하고|하는|하기|해보|해볼|입고|입어|듣고|들어|마시|떠나|쉬고|쉬러|쉬는|자고|비우|사라지|사라질|내려놓|돌려|이별|퇴사|여행|체험|장소|어디|추천|알려|찾아|있어|있는|없어|없는|위해|받아|그만|이제|오늘|내일|죽(?:고|기|을|은|는|겠|어)|않|전에|봐|와서|하지|멀리|더워|추워|더운|추운|앞에|옆에|근처|울고|울어|매일|취하|날리|삼아|그려|빼고|말고|제외|더$|더없|다른)/;
const PARTICLE = /(?:에서는|에서|으로|이랑|까지|부터|처럼|에게|은|는|이|가|을|를|에|로|와|과|랑|의|도|만)$/;
export function contentWords(text) {
  return [...new Set(text.split(/[\s,.!?~…]+/).filter((x) => x && !EMPTY.test(x)).map((x) => {
    const word = compact(x), bare = word.replace(PARTICLE, "");
    return bare.length > 1 ? bare : word;
  }).filter((x) => x.length > 1 && !EMPTY.test(x)))];
}
// 드문 낱말이 맞을수록, 소개보다 태그와 이름에 있을수록 앞에 둔다. 열 곳 가운데 한 곳 넘게 나오는 흔한 말은 세지 않는다.
export function byWords(text, items) {
  const score = new Map();
  for (const word of contentWords(text)) {
    const hits = items.map((p) => [p, textBoost(p, [word]) >= 3 ? 3 : (p.tags || []).some((x) => compact(x).includes(word)) ? 2 : textBoost(p, [word]) ? 1 : 0]).filter((x) => x[1]);
    if (!hits.length || hits.length > Math.max(5, items.length / 10)) continue;
    const rare = Math.log(1 + items.length / hits.length);
    for (const [p, n] of hits) score.set(p, (score.get(p) || 0) + n * rare);
  }
  return [...score].sort((a, b) => b[1] - a[1]).map(([p]) => p);
}

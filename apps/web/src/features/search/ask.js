import { api, listVersion } from "../../shared/ui.js";
// 검색을 부탁하고 답을 화면의 장소 목록과 합친다. 장소 정보는 이미 가지고 있으므로 서버는 순서와 매칭 정보만 보낸다.
// 예약 단가와 빈 시간은 자주 바뀌므로 늘 서버의 답을 쓴다. 값이 없으면 지금은 없는 것이다.
const fresh = { price: undefined, priceUnit: undefined, experienceMinutes: undefined, nextSlot: undefined };
// current(): 지금 화면의 장소 목록.
export async function askSearch(input, current) {
  // 장소 목록이 아직 오지 않았으면 합칠 것이 없으므로 처음부터 전체 답을 받는다.
  const items = current();
  if (!items.length) return api("search", input);
  const r = await api("search", { ...input, slim: listVersion(items) });
  // 화면의 목록이 옛것이면 서버가 전체 답을 준다. 옛 이름과 새 가격을 섞지 않는다.
  if (!r.slim) return r;
  const known = new Map(items.map((p) => [p.id, p]));
  // 기다리는 동안 목록이 바뀌었거나, 방금 새로 생긴 장소처럼 목록에 없는 곳이 있으면 전체 답을 다시 받는다.
  if (current() !== items || r.results.some((x) => !known.has(x.id))) return api("search", input);
  return { ...r, results: r.results.map((x) => ({ ...known.get(x.id), ...fresh, ...x })) };
}

import { api, sameSession } from "../../shared/ui.js";
// 켠 태그를 서버에 알린다. 처음 받은 쿠키를 다음 요청이 쓰도록 차례로 보낸다. 실패해도 알리지 않고 검색과 태그 선택은 그대로 둔다.
// 기다리는 동안 계정이 바뀌면 보내지 않는다. 앞 계정의 선택을 새 계정의 것으로 세지 않는다.
let last = Promise.resolve();
export function countTag(id) {
  const same = sameSession();
  return (last = last.then(() => same() && api("tags/select", { id })).catch(() => {}));
}

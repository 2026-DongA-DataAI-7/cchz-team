// 스위치의 마지막 선택을 저장한다. 한 번에 한 요청만 보내므로 앞선 요청이 나중 선택을 덮어쓰지 않는다.
// 기다리는 동안 누른 것은 모아서 마지막 값만 보낸다. 화면은 서버가 확인한 값 위에 show로 받은 선택을 겹쳐 그린다.
//   live()      요청을 시작한 회원이 아직 이 화면에 있는지 본다. 아니면 남은 선택을 버린다.
//   send(고른 것), read()   저장하고, 실패하면 서버의 지금 값을 읽는다.
//   apply(답), show(아직 확인되지 않은 선택), saved(최신인 채로 저장된 것), failed(오류)
export function choices({ live, send, read, apply, show, saved, failed }) {
  let waiting = {}, sending = {}, busy = false;
  const draw = () => show({ ...sending, ...waiting });
  async function save() {
    const sent = (sending = waiting);
    waiting = {};
    draw();
    let answer, error = null;
    try {
      answer = await send(sent);
    } catch (e) {
      error = e;
    }
    if (!live()) return;
    if (!error) apply(answer);
    sending = {};
    draw();
    // 그사이 다시 고른 것은 뺀다. 그 결과는 다음 요청이 알린다.
    const last = Object.fromEntries(Object.entries(sent).filter(([k]) => !Object.hasOwn(waiting, k)));
    if (!error) return saved?.(last);
    if (Object.keys(last).length) failed(error);
    // 답만 사라지고 저장은 됐을 수 있어 서버의 값을 다시 읽는다. 읽지 못하면 마지막으로 확인된 값을 둔다.
    const now = await read().catch(() => null);
    if (now && live()) apply(now);
  }
  return async (patch) => {
    waiting = { ...waiting, ...patch };
    if (busy) return draw();
    busy = true;
    while (live() && Object.keys(waiting).length) await save();
    busy = false;
  };
}

// 로그인을 계정의 인증 번호로 확인한다.
// 정지, 권한 변경, 비밀번호 변경은 그 변경과 함께 계정의 인증 번호를 올려 한 번에 저장한다. 저장하지 못하면 변경도 되지 않는다.
// 번호가 다른 로그인은 기록이 남아 있어도 쓸 수 없고, 번호는 내려가지 않으므로 정지를 풀어도 끊긴 로그인은 되살아나지 않는다.
// 남은 로그인 기록은 다른 저장과 묶지 않고 따로 지운다. 지우지 못해도 다른 회원의 로그인을 되돌리지 않는다.
import { discard } from "../../infrastructure/kept.js";
const TTL = 8 * 3600000;
export function gate(users, sessions, remove = discard) {
  const usable = (s) => {
    const u = users.get(s.id);
    return !!u && s.expires >= Date.now() && u.status === "active" && !u.blocked && s.auth === (u.auth || 0);
  };
  return {
    open: (key, u) => sessions.set(key, { id: u.id, expires: Date.now() + TTL, auth: u.auth || 0 }),
    user(key) {
      const s = sessions.get(key);
      return s && usable(s) ? users.get(s.id) : null;
    },
    // 그 회원의 로그인을 모두 끊는다. keep은 이어 쓸 로그인 하나다. 비밀번호를 바꾼 화면이 쓴다.
    cut(u, keep) {
      u.auth = (u.auth || 0) + 1;
      users.touch(u.id);
      const s = keep && sessions.get(keep);
      if (s?.id === u.id) {
        s.auth = u.auth;
        sessions.touch(keep);
      }
    },
    close: (key) => remove(sessions, [key]),
    // 쓸 수 없는 로그인 기록을 지운다. 지우지 못한 기록은 다음에 다시 지운다.
    // 지울 차례에 고른다. 회원의 변경이 저장 전이면 저장에 실패해 되돌아갈 수 있으므로 건너뛰고 다음에 지운다.
    tidy: () => remove(sessions, () => [...sessions].filter(([, s]) => !usable(s) && !users.dirty.has(s.id)).map(([key]) => key)),
  };
}

// 회원 정지, 정지 해제, 관리자 권한 변경. 관리자 화면과 터미널 명령(npm run member)이 모두 이 코드를 쓴다.
// 바꾼 회원의 로그인은 같은 저장에서 모두 끊는다. DB의 회원 표를 직접 고치는 것은 지원하지 않는다.
import { fail } from "../../infrastructure/fail.js";
export function standing(users, cut, record) {
  return function change(b, actor) {
    const u = [...users.values()].find((x) => (b.id ? x.id === b.id : x.loginId === b.login));
    if (!u) fail("회원을 찾을 수 없습니다.", 404);
    if (u.id === actor.id) fail("자신의 계정은 바꿀 수 없습니다.", 403);
    if (u.role === "root") fail("최고 관리자는 바꿀 수 없습니다.", 403);
    if (u.role === "admin" && actor.role !== "root") fail("관리자 계정은 최고 관리자만 바꿀 수 있습니다.", 403);
    if (b.action === "suspend") {
      const reason = String(b.reason || "").trim().slice(0, 200);
      if (!reason) fail("정지 사유를 입력하세요.");
      if (u.blocked) fail("이미 정지된 계정입니다.");
      u.blocked = { at: new Date().toISOString(), by: actor.loginId, reason };
      record(actor, "회원 정지 · " + reason, u.loginId);
    } else if (b.action === "resume") {
      if (!u.blocked) fail("정지된 계정이 아닙니다.");
      delete u.blocked;
      record(actor, "회원 정지 해제", u.loginId);
    } else if (b.action === "role") {
      const open = ["member", "admin"];
      if (actor.role !== "root") fail("권한은 최고 관리자만 바꿀 수 있습니다.", 403);
      if (!open.includes(b.role) || !open.includes(u.role)) fail("일반 회원과 관리자 사이에서만 바꿀 수 있습니다.");
      if (u.status !== "active") fail("가입을 마친 계정만 바꿀 수 있습니다.");
      if (u.role === b.role) fail("이미 그 권한입니다.");
      u.role = b.role;
      record(actor, "권한 변경 · " + b.role, u.loginId);
    } else fail("할 일을 확인하세요.");
    cut(u);
    return { id: u.id, loginId: u.loginId, role: u.role, blocked: !!u.blocked };
  };
}

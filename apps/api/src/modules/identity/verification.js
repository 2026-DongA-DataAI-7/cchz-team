import { randomBytes, createHash } from "node:crypto";
const digest = (t) => createHash("sha256").update(String(t)).digest("hex");
export const secret = () => randomBytes(32).toString("hex");
export function issue(u, port) {
  const token = secret();
  u.link = digest(token);
  u.sent = Date.now();
  u.count = (u.count || 0) + 1;
  // Development only. No SMTP send and no activation by a GET request.
  const base = process.env.SERVICE_URL || "http://127.0.0.1:" + port;
  return { devLink: new URL("/#verify=" + token, base).href };
}
// 주소의 값은 해시로만 회원에 적어 두므로 서버를 다시 켜도 확인할 수 있다.
export function lookup(token, users) {
  const link = digest(token), u = users.find((x) => x.link === link);
  return u && Date.now() - u.sent < 1800000 ? u : null;
}
export function revoke(u) {
  delete u.link;
}

import { fail } from "../../infrastructure/fail.js";
import { fingerprint,demoAllowed, checkPhone, consumePhone } from "./phone.js";
import { decisionNotice } from "../notifications/index.js";
import { emailOK } from "./email.js";
import { checkNts } from "../partners/nts.js";
import { nicknameNext } from "./nickname.js";
import { koreanDay } from "../../../../web/src/shared/koreanDate.js";
import { agreed, marketingState, decideMarketing } from "./marketing.js";
import {
  createHash,
  randomBytes,
  randomInt,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  renameSync,
} from "node:fs";
import { business } from "../partners/check.js";
import { issue, secret, lookup, revoke } from "./verification.js";
import { mode } from "../../infrastructure/db.js";
import { kept, isLive, ifUnsaved } from "../../infrastructure/kept.js";
import { members as memberTable } from "../../infrastructure/tables/members.js";
import { gate } from "./access.js";
import { standing } from "./standing.js";
import { audits, recentAudits } from "../../infrastructure/tables/voices.js";
export { fail };
const users = kept("members", { order: 1, table: memberTable, restored: adoptRoot }),
  // 접속 열쇠는 원문이 아니라 해시로 둔다.
  // 서버를 켤 때도 쓸 수 없는 로그인 기록을 지운다.
  sessions = kept("sessions", { restored: async () => { access.tidy().catch(() => {}); } }),
  limits = new Map();
const now = () => new Date().toISOString();
const custom = new URL("../../../../../data/local/root.json", import.meta.url);
const credentials=process.env.ADMIN_CREDENTIAL_FILE || (existsSync(custom)?custom:null);
const root = {
  ...(credentials ? JSON.parse(readFileSync(credentials,'utf8')) : {}),
  loginId: "showmethemoney",
  nickname: "최고 관리자",
  id: randomUUID(),
  role: "root",
  status: "active",
  created: now(),
};
import {
  bindAccounts,
  send,
  admins,
  clearInbox,
} from "../notifications/events.js";
export const localAccounts = process.argv.includes("--local-accounts") &&
  !process.argv.includes("--dist") && mode==="demo" && process.env.DB_MODE==="memory" &&
  process.env.NODE_ENV==="development" && !process.env.SERVICE_URL;
const localIds=new Set(["test","testshop","testadmin","testroot",root.loginId]);
const localPassword="test123456789";
const deployed=()=>process.env.NODE_ENV==="production"||process.argv.includes("--dist")||mode==="mysql";
if(credentials) users.set(root.id, root);
else if(mode!=="mysql"&&!localAccounts&&!process.env.NODE_TEST_CONTEXT)console.warn("관리자 미설정 · ADMIN_CREDENTIAL_FILE 설정 후 재시작하세요.");
// MySQL에서는 DB에 있는 최고 관리자를 쓴다. 계정은 npm run admin:create로 만든다.
function adoptRoot() {
  users.delete(root.id);
  if (![...users.values()].some((u) => u.role === "root")) console.warn("관리자 미설정 · npm run admin:create를 실행한 뒤 다시 시작하세요.");
}
bindAccounts(
  (id) => users.get(id),
  () =>
    [...users.values()].filter(
      (u) => ["root", "admin"].includes(u.role) && u.status === "active" && !u.blocked,
    ),
);
export const marketing = (id) => agreed(users.get(id));
const access = gate(users, sessions);
// 쓸 수 없는 로그인 기록은 1분마다 따로 지운다. 지우지 못하면 다음에 다시 지운다.
setInterval(() => access.tidy().catch(() => {}), 60000).unref();

export const audit = [];
const logged = kept("audit", { order: 9, table: audits, restored: async (c) => {audit.unshift(...await recentAudits(c));} });
export function record(actor, action, target = "", details = {}) {
  const row = { ...details, actor_id:actor.id, actor: actor.loginId, action, target, at: now() };
  audit.unshift(row);
  // 저장하지 못한 일은 기록에서도 뺀다.
  ifUnsaved(() => {
    const i = audit.indexOf(row);
    if (i >= 0) audit.splice(i, 1);
  });
  if (isLive()) logged.set(randomUUID(), row);
  audit.length = Math.min(500, audit.length);
}
export function throttle(req, path) {
  const key = req.socket.remoteAddress + path;
  let l = limits.get(key);
  if (!l || l.until < Date.now())
    limits.set(key, (l = { n: 0, until: Date.now() + 60000 }));
  if (++l.n > (path.includes("check") ? 30 : 15))
    fail("잠시 후 다시 시도해 주세요.", 429);
}
function all() {
  for (const [id, u] of users)
    if (
      u.status === "pending" &&
      Date.now() - Date.parse(u.created) >= 86400000
    ) {
      revoke(u);
      users.delete(id);
    }
  return [...users.values()];
}
setInterval(() => {
  all();
  for(const [key,l] of limits)if(l.until<Date.now())limits.delete(key);
  for (const [k, x] of recovery) if (x.expires < Date.now()) recovery.delete(k);
}, 600000).unref();
export function portrait(id) {
  const u = users.get(id);
  return u
    ? {
        avatar: u.avatar || "",
        tint: u.tint || "neutral",
        author: u.nickname + "#" + u.tag,
        ...worn(id),
      }
    : {};
}
// 이름 옆에 보여 주는 휘장과 칭호. 고를 자격은 activity/showcase.js가 본다.
export function worn(id) {
  const u = users.get(id);
  return u ? { badge: u.badge ?? null, honor: u.honor ?? null } : null;
}
export function wear(id, { badge, honor }) {
  const u = users.get(id) || fail("로그인이 필요합니다.", 401);
  for (const [k, v] of Object.entries({ badge, honor }))
    if (v === null) delete u[k];
    else u[k] = v;
  users.touch(id);
  return safe(u);
}
function ensureFree(hash,owner){
  if(all().some(x=>x.id!==owner&&x.phoneVerified===true&&x.phoneHash===hash&&["pending","review","active"].includes(x.status)))
    fail("이미 인증된 휴대폰 번호예요.",409);
}
export async function finishPhone(body,owner){
  const proof=await checkPhone(body,owner,ensureFree);
  if(!owner) return {proof};
  const u=users.get(owner);
  if(!u||u.status!=="active") fail("로그인이 필요합니다.",401);
  const fields=consumePhone(proof,owner,ensureFree);
  Object.assign(u,fields);
  users.touch(owner);
  return safe(u);
}
const safe = (u) => ({
  phoneVerified:u.phoneVerified===true,phoneVerifiedAt:u.phoneVerifiedAt??null,
  phoneProvider:u.phoneProvider??null,phoneMasked:u.phoneMasked??null,
  avatar: u.avatar || "",
  tint: u.tint || "neutral",
  badge: u.badge ?? null,
  honor: u.honor ?? null,
  alertSettings: u.alertSettings || {},
  marketing: marketingState(u),
  nicknameNext: nicknameNext(u),
  id: u.id,
  loginId: u.loginId,
  nickname: u.nickname,
  tag: u.tag,
  role: u.role,
  status: u.status,
});
export const members = () =>
  all().map((u) => ({
    ...safe(u),
    email: u.email,
    company: u.biz?.company,
    biz: u.biz,
    rejection: u.rejection,
    blocked: u.blocked,
    number: u.biz?.number?.slice(-4),
    created: u.created,
    verified: u.verified,
  }));
export function check(id) {
  if (typeof id !== "string" || !/^[a-z0-9_]{4,30}$/.test(id))
    fail("영문 소문자, 숫자, 밑줄로 4~30자를 입력하세요.");
  if ((deployed() && localIds.has(id)) || id===root.loginId || all().some((u) => u.loginId === id))
    fail("이미 사용 중인 아이디예요.", 409);
  return { ok: true };
}
const hash = (pw, salt) => scryptSync(pw, salt, 64);
function valid(u, pw) {
  return (
    typeof pw === "string" &&
    pw.length <= 64 &&
    timingSafeEqual(hash(pw, u.salt), Buffer.from(u.hash, "hex"))
  );
}
function password(u, pw) {
  if (
    typeof pw !== "string" ||
    pw.length < 8 ||
    pw.length > 64 ||
    !/[a-zA-Z]/.test(pw) ||
    !/[0-9]/.test(pw)
  )
    fail("영문과 숫자를 포함해 8~64자로 입력하세요.");
  if (u.hash && valid(u, pw)) fail("현재 비밀번호와 다른 비밀번호를 입력해 주세요.");
  u.salt = randomBytes(16).toString("hex");
  u.hash = hash(pw, u.salt).toString("hex");
}
function name(u, n) {
  if (
    typeof n !== "string" ||
    !n.trim() ||
    n.trim().length > 30 ||
    n.includes("#")
  )
    fail("닉네임은 # 없이 1~30자로 입력하세요.");
  n = n.trim();
  if (u.nickname === n) return;
  const taken = new Set(
    all()
      .filter((x) => x.nickname === n)
      .map((x) => x.tag),
  );
  let i = randomInt(10000);
  while (taken.has(String(i).padStart(4, "0"))) i++;
  u.nickname = n;
  u.tag = String(i).padStart(4, "0");
}
// 인증 메일을 보내는 곳이 아직 없다. 내 컴퓨터에서 켠 서버만 확인 주소를 화면에 보여 준다.
const needsMail = () => process.env.NODE_ENV === "production" && fail("인증 메일을 보낼 수 없어요.", 501);
export function register(b, port, device) {
  needsMail();
  check(b.id);
  const email = String(b.email || "")
    .trim()
    .toLowerCase();
  if (!emailOK(email)) fail("이메일 주소 형식을 확인하세요.");
  if (!b.terms || b.terms !== true || b.privacy !== true)
    fail("필수 약관을 확인하세요.");
  const biz = b.kind === "partner" ? business(b) : null;
  if (b.kind === "partner" && !biz)
    fail("사업자번호 10자리와 사업장 정보를 확인하세요.");
  const u = {
    device,
    id: randomUUID(),
    loginId: b.id,
    email,
    role: "member",
    status: "pending",
    created: now(),
    biz,
    consents: [
      {
        at: now(),
        version: "demo-1",
        terms: true,
        privacy: true,
        marketing: b.marketing === true,
      },
    ],
  };
  name(u, b.nickname);
  password(u, b.password);
  if (all().some((x) => x.email === email))
    fail("이미 가입 신청한 이메일입니다.", 409);
  if (biz && all().some((x) => x.biz?.number === biz.number))
    fail("이미 등록된 사업자등록번호입니다.", 409);
  Object.assign(u,consumePhone(b.phoneProof,null,ensureFree));
  const link = issue(u, port);
  users.set(u.id, u);
  return { request: u.id, ...link };
}
export function pending(b, port) {
  const u = all().find((x) => x.id === b.request);
  if (!u || !valid(u, b.password)) fail("가입 정보를 다시 확인하세요.");
  if (u.status !== "pending") return { done: true };
  if (b.action === "status") return { done: false };
  if (b.action === "cancel") {
    revoke(u);
    clearInbox(u.id);
    users.delete(u.id);
    return { ok: true };
  }
  users.touch(u.id);
  if (Date.now() - u.sent < 60000 || u.count >= 5)
    fail("재발급은 60초에 한 번, 총 5회까지 가능해요.");
  return issue(u, port);
}
export function verify(b) {
  const u = lookup(b.token, all());
  if (!u || u.status !== "pending" || !valid(u, b.password))
    fail("링크가 만료되었거나 비밀번호가 일치하지 않아요.");
  revoke(u);
  users.touch(u.id);
  u.verified = now();
  u.status = u.biz ? "review" : "active";
  if (u.biz)
    admins("approval", "apply:" + u.id, "사업자 승인 요청 · " + u.biz.company, {
      page: 2,
      id: u.id,
    });
  return { partner: !!u.biz };
}
export function decide(b, actor) {
  const u = users.get(b.id);
  if (
    !u?.biz ||
    u.status !== "review" ||
    !["approve", "reject"].includes(b.action)
  )
    fail("심사 대기 신청을 선택하세요.");
  if (b.action === "reject") {
    u.rejection = String(b.reason || "")
      .trim()
      .slice(0, 400);
    if (!u.rejection) fail("반려 사유를 입력하세요.");
  } else if (
    process.env.NTS_SERVICE_KEY?.trim() &&
    (!u.biz.nts?.matches ||
      u.biz.nts.code !== "01" ||
      Date.now() - Date.parse(u.biz.nts.at) > 86400000)
  )
    fail("국세청 진위 일치와 계속사업자 상태를 먼저 확인하세요.");
  u.status = b.action === "approve" ? "active" : "rejected";
  if (u.status === "active") u.role = "partner";
  access.cut(u);
  send(
    u.id,
    "approval",
    "decision:" + u.id,
    decisionNotice(u.status, u.rejection),
    { page: 1 },
  );
  record(actor, b.action + (u.rejection ? " · " + u.rejection : ""), u.loginId);
  return safe(u);
}
export async function login({ id, password, area = "web" }) {
  if(deployed() && typeof id==="string" && localIds.has(id.trim().toLowerCase()) && password===localPassword)
    fail("아이디 또는 비밀번호를 확인하세요.",401);
  const u = all().find((x) => x.loginId === id);
  if (!u || !valid(u, password))
    fail("아이디 또는 비밀번호를 확인하세요.", 401);
  if (u.blocked) fail("이용이 정지된 계정입니다. 고객 문의로 알려 주세요.", 403);
  if (u.status !== "active")
    fail(
      {
        pending: "이메일 인증을 완료하세요.",
        review: decisionNotice("review"),
        rejected: decisionNotice("rejected", u.rejection),
      }[u.status],
      403,
    );
  if (
    (area === "admin") !== ["root", "admin"].includes(u.role) ||
    (area === "partner" && u.role !== "partner")
  )
    fail("이 화면에 접근할 권한이 없습니다.", 403);
  const token = secret();
  access.open(sessionKey(token), u);
  u.lastLogin = now();
  users.touch(u.id);
  if (area !== "web") record(u, "로그인", area);
  return { token, user: safe(u) };
}
export function token(req) {
  return req.headers.cookie
    ?.split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith("nadeuri_session="))
    ?.split("=")[1];
}
const sessionKey = (t) => createHash("sha256").update(String(t)).digest("hex");
// 쿠키의 회원. 화면과 견주지 않으므로 접속 확인에만 쓴다. 다른 곳은 user, requireUser, role을 쓴다.
export function signedIn(req) {
  const u = access.user(sessionKey(token(req)));
  return u ? safe(u) : null;
}
// 화면이 보낸 회원과 쿠키의 회원이 다르면 다른 창에서 계정이 바뀐 것이다. 권한은 언제나 쿠키로만 정한다.
export const shownMember = (req) => req.headers?.["x-member"];
export const switched = (req) => {
  const shown = shownMember(req), u = shown && signedIn(req);
  return !!u && shown !== u.id;
};
const refuseSwitched = (req) => switched(req) && fail("로그인 계정이 바뀌었습니다. 새로고침해 주세요.", 409);
// 회원만 쓰는 요청. 계정이 바뀐 화면은 거절한다.
export function requireUser(req) {
  const u = signedIn(req) || fail("로그인이 필요합니다.", 401);
  refuseSwitched(req);
  return u;
}
// 로그인하지 않아도 되는 요청. 계정이 바뀐 화면은 비회원으로 본다.
export const user = (req) => (switched(req) ? null : signedIn(req));
export const ownBusiness = (u) => ({
  ...users.get(u.id)?.biz,
  approval: decisionNotice(u.status),
});
export function role(req, r) {
  const u = signedIn(req);
  refuseSwitched(req);
  if (
    !u ||
    !(r === "admin" ? ["admin", "root"].includes(u.role) : u.role === r)
  )
    fail("접근 권한이 없습니다.", 403);
  return u;
}
export const logout = (req) => access.close(sessionKey(token(req)));
// 회원 정지, 정지 해제, 관리자 권한 변경
export const manage = standing(users, access.cut, record);
export async function update(req, b) {
  const u = users.get(requireUser(req).id);
  if (b.tint !== undefined && !["neutral", "pink", "blue"].includes(b.tint))
    fail("기본 이미지를 확인하세요.");
  if (
    b.alertSettings !== undefined &&
    (!b.alertSettings ||
      typeof b.alertSettings !== "object" ||
      Array.isArray(b.alertSettings) ||
      Object.entries(b.alertSettings).some(
        ([k, v]) =>
          ![
            "all",
            "order",
            "booking",
            "cancel",
            "reply",
            "review",
            "schedule",
            "pending",
            "approval",
            "report",
            "inquiry",
            "promo",
            "recommend",
          ].includes(k) || typeof v !== "boolean",
      ))
  )
    fail("알림 설정을 확인하세요.");
  if (
    b.avatar !== undefined &&
    (typeof b.avatar !== "string" || b.avatar.length > 280000)
  )
    fail("사진 파일을 확인하세요.");
  if (b.marketing !== undefined && typeof b.marketing !== "boolean")
    fail("마케팅 동의 여부를 확인하세요.");
  // 새 닉네임은 다른 확인이 모두 끝난 뒤에 적용한다. 요청이 실패하면 바꾼 것으로 세지 않는다.
  const renamed = { nickname: u.nickname, tag: u.tag };
  if (b.nickname !== undefined) {
    name(renamed, b.nickname);
    const next = renamed.nickname !== u.nickname && nicknameNext(u);
    if (next) fail(koreanDay(next) + "부터 바꿀 수 있어요.", 409);
  }
  // 예전 화면은 withdraw로 철회한다.
  const marketing = b.withdraw ? false : b.marketing;
  if (b.password !== undefined) {
    if (!valid(u, b.current)) fail("현재 비밀번호를 확인하세요.");
    const next = { salt: u.salt, hash: u.hash };
    password(next, b.password);
    if (u === root && mode !== "mysql" && !process.env.ADMIN_CREDENTIAL_FILE) {
      mkdirSync(new URL(".", custom), { recursive: true });
      const tmp = new URL("root.tmp", custom);
      writeFileSync(tmp, JSON.stringify(next), { mode: 0o600 });
      renameSync(tmp, custom);
    }
    Object.assign(u, next);
    // 다른 화면의 로그인은 끊고, 비밀번호를 바꾼 이 화면의 로그인만 이어 쓴다.
    access.cut(u, sessionKey(token(req)));
    record(u, "비밀번호 변경");
  }
  if (b.alertSettings)
    b.alertSettings = { ...u.alertSettings, ...b.alertSettings };
  for (const k of ["tint", "alertSettings", "avatar"])
    if (b[k] !== undefined) u[k] = b[k];
  if (marketing !== undefined) decideMarketing(u, marketing, now());
  if (renamed.nickname !== u.nickname) Object.assign(u, renamed, { nicknameAt: now() });
  u.updated = now();
  users.touch(u.id);
  return safe(u);
}
export async function removeAccount(req) {
  const u = requireUser(req);
  if (u.role !== "member") fail("운영 계정은 삭제할 수 없어요.", 403);
  // Personalization data goes with the account. Reservations, orders, payments and refunds stay.
  // MySQL에서는 tables/members.js가 추천에 쓰던 기록과 일정, 개인정보를 함께 지운다. 예약과 주문은 남긴다.
  clearInbox(u.id);
  // 회원이 없어지면 그 로그인은 쓸 수 없다. 남은 기록은 따로 지운다.
  users.delete(u.id);
  return u.id;
}

const recovery = new Map();
export function requestRecovery(b, device) {
  needsMail();
  const email = String(b.email || "")
      .trim()
      .toLowerCase(),
    kind = b.kind;
  if (!["id", "password"].includes(kind) || !emailOK(email))
    fail("이메일 형식을 확인하세요.");
  const u = [...users.values()].find(
    (x) =>
      x.device === device &&
      !!device &&
      x.role === "member" &&
      !x.biz &&
      x.status === "active" &&
      x.email === email &&
      (kind === "id" || x.loginId === b.id),
  );
  const token = randomBytes(20).toString("hex"),
    code = String(randomInt(100000, 1000000));
  recovery.set(token, {
    code,
    userId: u?.id,
    kind,
    expires: Date.now() + 300000,
    attempts: 0,
  });
  return {
    token,
    demoCode: code,
    notice: "가상 인증번호입니다. 이메일은 발송되지 않습니다.",
  };
}
export function finishRecovery(b) {
  needsMail();
  const r = recovery.get(b.token);
  if (
    !r ||
    r.expires < Date.now() ||
    ++r.attempts > 5 ||
    r.code !== String(b.code) ||
    !r.userId
  )
    fail("인증번호 또는 계정 정보를 확인하세요.");
  const u = users.get(r.userId);
  if (!u) fail("계정 없음");
  if (r.kind === "id") {
    recovery.delete(b.token);
    return { id: u.loginId };
  }
  if (
    typeof b.password !== "string" ||
    b.password.length < 8 ||
    b.password.length > 64 ||
    !/[A-Za-z]/.test(b.password) ||
    !/[0-9]/.test(b.password)
  )
    fail("비밀번호 8자 이상 영문+숫자");
  password(u, b.password);
  access.cut(u);
  recovery.delete(b.token);
  ifUnsaved(() => recovery.set(b.token, r));
  return { ok: true };
}

export async function verifyBusiness(actor, id) {
  const u = users.get(id);
  if (!u?.biz || u.status !== "review")
    fail("인증이 끝난 신청자를 선택하세요.");
  delete u.biz.nts;
  u.biz.verification = "미확인";
  u.biz.nts = await checkNts(u.biz);
  u.biz.verification = u.biz.nts.matches ? "일치" : "불일치";
  users.touch(u.id);
  record(
    actor,
    "국세청 조회 · " + u.biz.verification + " · " + u.biz.nts.label,
    u.loginId,
  );
  return u.biz.nts;
}

// Deleting the optional fixture or disabling the flag removes both on restart.
const fixtures=new URL("../../../../../tests/fixtures/demo/test-accounts.json",import.meta.url);
if(demoAllowed() && process.env.DEMO_ACCOUNTS==="1" && existsSync(fixtures)){
  for(const account of JSON.parse(readFileSync(fixtures))){
    const partner=account.loginId==="testshop", id="demo-"+account.loginId;
    users.set(id,{...account,id,role:partner?"partner":"member",nickname:partner?"시연 공방":"시연 회원",
      tag:"0001",status:"active",created:now(),verified:now(),phoneVerified:true,phoneVerifiedAt:now(),
      phoneHash:fingerprint("mobile",partner?"01000000002":"01000000001"),phoneProvider:"demo",phoneMasked:partner?"010-****-0002":"010-****-0001",
      biz:partner?{company:"시연 공방",representative:"시연 사업자",address:"서울특별시 종로구",sector:"공방",number:"0000000000",opened:"2020-01-01"}:null});
  }
}

// Local identities are transient. Never import listings or enable demo phone verification.
if(localAccounts){
  const accounts = [
    ["test","member"], ["testshop","partner"], ["testadmin","admin"],
    [credentials?"testroot":root.loginId,"root"]
  ];
  for(const [loginId,role] of accounts){
    // The same number every start, so a plan saved in the browser is found again. Real members keep random numbers.
    const u={id:"local-"+role,loginId,role,status:"active",nickname:loginId,
      tag:"0001",created:now(),verified:now(),consents:[],email:loginId+"@example.invalid"};
    if(role==="partner")u.biz={company:"로컬 테스트",representative:"",address:"",sector:"",number:"",opened:""};
    password(u,localPassword);
    users.set(u.id,u);
  }
}

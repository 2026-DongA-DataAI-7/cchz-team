import { randomUUID } from "node:crypto";
import { kept } from "../../infrastructure/kept.js";
import { notices as noticeTable } from "../../infrastructure/tables/voices.js";
// 회원마다 사건 이름으로 찾는다. A suppressed event stays suppressed if preferences change later.
const byOwner = new Map(),
  notices = kept("notices", { order: 4, table: noticeTable, change: index });
function index(id, now, old) {
  if (old) byOwner.get(old.owner)?.delete(old.key);
  if (!now) return;
  if (!byOwner.has(now.owner)) byOwner.set(now.owner, new Map());
  byOwner.get(now.owner).set(now.key, now);
}
let account = () => null,
  staff = () => [],
  shop = () => null;
export function bindAccounts(get, admins) {
  account = get;
  staff = admins;
}
export function bindShop(get) {
  shop = get;
}
const rowsOf = (owner) => [...(byOwner.get(owner)?.values() || [])];
export function inbox(owner) {
  return rowsOf(owner).filter((x) => !x.suppressed).reverse()
    .map(({ id, type, text, target, at, readAt }) => ({ id, type, text, target, at, readAt }));
}
export function clearInbox(owner) {
  for (const x of rowsOf(owner)) notices.delete(x.id);
}
function muted(u, type) {
  const flags = u.alertSettings || {};
  return flags.all === false || flags[type] === false ||
    (type === "promo" && (!u.consents?.at(-1)?.marketing || flags.promo !== true)) ||
    (type === "recommend" && flags.recommend !== true);
}
export function send(owner, type, key, text, target) {
  const u = account(owner);
  if (!u || byOwner.get(owner)?.has(key)) return;
  const suppressed = muted(u, type), id = randomUUID();
  notices.set(id, { id, owner, key, type, text: suppressed ? null : text, target: suppressed ? null : target,
    at: new Date().toISOString(), readAt: null, suppressed });
  if (!suppressed) return id;
}
export function admins(...args) {
  for (const u of staff()) send(u.id, ...args);
}
export function partner(place, ...args) {
  send(shop(place), ...args);
}
export function read(owner, id, all) {
  const rows = rowsOf(owner).filter((x) => !x.suppressed && (all === true || x.id === id));
  if (!rows.length && !all)
    throw Object.assign(Error("알림을 찾을 수 없어요."), { status: 404 });
  for (const x of rows) {
    if (x.readAt) continue;
    x.readAt = new Date().toISOString();
    notices.touch(x.id);
  }
  return { ok: true };
}
export function bookingEvent(r) {
  const cancelled = r.status === "cancelled",
    type = cancelled ? "cancel" : "booking",
    key = r.id + ":" + r.history.length;
  const label = {
    confirmed: "예약 확정",
    cancelled: "예약 취소 · 가상 환불 완료",
    completed: "이용 완료",
    no_show: "미방문 처리",
  }[r.status];
  const subject = r.name + " · " + r.date + " " + r.time;
  send(r.owner, type, key, label + " · " + subject, {
    page: "booking",
    id: r.id,
  });
  if (cancelled || r.status === "confirmed")
    partner(
      r.placeId,
      type,
      key,
      (cancelled ? "예약 취소" : "신규 예약") + " · " + subject,
      { page: 4, date: r.date, id: r.id },
    );
}
export function timing(r) {
  const start = Date.parse(r.date + "T" + r.time + ":00+09:00"),
    duration = r.duration?.max;
  const end =
    Number.isFinite(duration) && duration > 0 ? start + duration * 60000 : null;
  return { start, end, canFinish: end != null && Date.now() >= end };
}
export function remind(records) {
  for (const r of records) {
    if (r.status !== "confirmed") continue;
    const { start, canFinish } = timing(r),
      left = start - Date.now(),
      label = r.name + " · " + r.date + " " + r.time;
    if (left > 0 && left <= 86400000) {
      send(r.owner, "schedule", "due:" + r.id, "방문 예정 · " + label, {
        page: "booking",
        id: r.id,
      });
      partner(r.placeId, "schedule", "due:" + r.id, "이용 예정 · " + label, {
        page: 4,
        date: r.date,
        id: r.id,
      });
    } else if (canFinish) {
      partner(
        r.placeId,
        "pending",
        "late:" + r.id,
        "이용 결과 확인 필요 · " + label,
        { page: 4, date: r.date, id: r.id },
      );
      admins("pending", "late:" + r.id, "미처리 예약 · " + label, {
        page: 6,
        id: r.id,
      });
    }
  }
}

import { canBookOn, heldOn, isEnded, isWaiting } from "../../../../web/src/shared/festival.js";
import { addDays, koreanMoment, todayInKorea as today } from "../../../../web/src/shared/koreanDate.js";
import { isOperating, isPaused } from "../../../../web/src/shared/placePolicy.js";
import { bookableKinds } from "../../../../web/src/shared/categories.js";
import { demoOffer, eligibleOffer } from "./eligibility.js";
import { randomUUID, randomBytes, randomInt } from "node:crypto";
import { getPlace } from "../content/index.js";
import { settings, bookingOpen, requireOpen } from "./settings.js";
import { integer, readSettings, startMinutes as min } from "./rules.js";
import { fail,record } from "../identity/index.js";
import { mode } from "../../infrastructure/db.js";
import { simulatePayment } from "../payment/index.js";
import { simulateRefund } from "../refund/index.js";
const records = [],
  holds = new Map(),
  blocks = new Map(),
  overrides = new Map(),
  challenges = new Map(),
  guests = new Map();
const nowKST = () => koreanMoment(Date.now()).time;
const key = (id, d, t) => [id, d, t].join("|");
export function ensureDemo() {
  if (mode !== "demo")
    fail("비회원 예약은 아직 할 수 없어요. 로그인해 주세요.", 501);
}
export function offerFor(p) {
  if (!bookingOpen()) return null;
  // MySQL의 예약은 infrastructure/booking.js가 맡는다. 여기서는 설정이 있는지만 알린다.
  if(mode==="mysql")return p&&settings.has(p.id)&&!p.suspended&&isOperating(p)?{placeId:p.id,...settings.get(p.id)}:null;
  if (
    !p?.demo ||
    !eligibleOffer(p) ||
    p.suspended ||
    !isOperating(p) ||
    isEnded(p) ||
    isWaiting(p)
  )
    return null;
  const cfg = settings.get(p.id) || demoOffer(p);
  if (!cfg) return null;
  return {
    placeId: p.id,
    kind: "reservation",
    ...cfg,
    ...(p.event ? { event: p.event } : {}),
    paymentType: "전액 선결제",
    partner: { id: "demo-partner-" + p.id, name: p.name, demo: true },
    demo: true,
    policy: "시연용 전액 가상 환불 · 실제 환불 정책 미확정",
  };
}
async function offer(id) {
  ensureDemo();
  const o = offerFor(await getPlace(id));
  if (!o) fail("예약 가능한 시연 상품이 아닙니다.", 404);
  return o;
}
function validDate(d, historical = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return false;
  const x = new Date(d + "T00:00:00Z");
  return (
    !isNaN(x) &&
    x.toISOString().slice(0, 10) === d &&
    (historical || d >= today())
  );
}
function purge() {
  for (const [k, h] of holds) if (h.expires <= Date.now()) holds.delete(k);
}
function usage(o, d, t) {
  purge();
  const k = key(o.placeId, d, t),
    booked = records.filter(
      (r) =>
        r.placeId === o.placeId &&
        r.date === d &&
        r.time === t &&
        r.status !== "cancelled",
    ),
    held = [...holds.values()].filter(
      (r) => r.placeId === o.placeId && r.date === d && r.time === t,
    );
  const cap = overrides.get(k) ?? o.capacity,
    blocked = blocks.get(k) || 0;
  const units = (r) => (o.type === "exclusive" ? cap : r.quantity);
  const confirmed = booked.reduce((n, r) => n + units(r), 0),
    holding = held.reduce((n, r) => n + units(r), 0);
  return {
    time: t,
    capacity: cap,
    confirmed,
    holding,
    blocked,
    remaining: Math.max(0, cap - confirmed - holding - blocked),
    past: d < today() || (d === today() && t <= nowKST()),
    // 축제 기간이 아닌 날. 이미 잡힌 예약은 그대로 두고 새 예약만 막는다.
    off: !heldOn(o.event, d),
  };
}
export async function slots(id, d) {
  const o = await offer(id);
  if (!validDate(d)) fail("오늘 이후 날짜를 선택하세요.");
  return o.times.map((t) => {
    const u = usage(o, d, t);
    return {
      ...u,
      remaining:
        u.past || u.off || (o.type === "exclusive" && u.remaining !== u.capacity)
          ? 0
          : u.remaining,
    };
  });
}
import { outcome } from "../recommend/observations.js";
import { bookingEvent, timing, remind } from "../notifications/events.js";
const publicRecord = ({ owner, requestId, ...r }) => ({
  ...r,
  ...timing(r),
  history: r.history?.map(({ actor, ...event }) => event),
});
export function sweep() {
  remind(records);
}
setInterval(sweep, 60000).unref();

export function list(owner) {
  ensureDemo();
  return records
    .filter((r) => r.owner === owner)
    .map(publicRecord)
    .reverse();
}
export async function reserve(owner, b) {
  requireOpen();
  ensureDemo();
  const o = await offer(b.placeId);
  const q = Number(b.quantity);
  if (
    !validDate(b.date) ||
    !o.times.includes(b.time) ||
    !integer(q, 1, 100) ||
    b.accept !== true
  )
    fail("날짜·시간·인원·정책을 확인하세요.");
  if (
    b.expectedPrice !== undefined &&
    (b.expectedPrice !== o.unitPrice || b.expectedType !== o.type)
  )
    fail("가격 또는 예약 유형이 변경됐습니다. 다시 확인하세요.", 409);
  const req = String(b.requestId || "");
  if (!/^[\w-]{8,100}$/.test(req)) fail("요청 식별자가 필요합니다.");
  purge();
  const old = records.find((r) => r.owner === owner && r.requestId === req);
  if (old) return { record: publicRecord(old) };
  const existing = [...holds.values()].find(
    (r) => r.owner === owner && r.requestId === req,
  );
  if (existing) return publicRecord(existing);
  const u = usage(o, b.date, b.time);
  if (u.off) fail("축제 기간 안의 날짜를 골라 주세요.", 409);
  if (
    u.past ||
    q > u.remaining ||
    (o.type === "exclusive" && u.remaining !== u.capacity)
  )
    fail("예약 가능 인원이 부족합니다.", 409);
  if (
    [...holds.values(), ...records].some(
      (r) =>
        r.owner === owner &&
        r.placeId === o.placeId &&
        r.date === b.date &&
        r.time === b.time &&
        r.status !== "cancelled",
    )
  )
    fail("이미 같은 시간 예약 또는 결제 진행 중입니다.", 409);
  const h = {
    id: randomUUID(),
    owner,
    requestId: req,
    placeId: o.placeId,
    date: b.date,
    time: b.time,
    quantity: q,
    amount: o.unitPrice * (o.type === "exclusive" ? 1 : q),
    name: o.partner.name,
    kind: "reservation",
    paymentType: o.paymentType,
    expires: Date.now() + 300000,
    duration: { min: o.minMinutes, max: o.maxMinutes, prep: o.prepMinutes },
  };
  holds.set(h.id, h);
  return publicRecord(h);
}
export function pay(owner, id) {
  requireOpen();
  ensureDemo();
  const old = records.find((r) => r.holdId === id && r.owner === owner);
  if (old) return publicRecord(old);
  purge();
  const h = holds.get(id);
  if (!h || h.owner !== owner)
    fail("결제 대기가 만료되었거나 접근할 수 없습니다.", 409);
  if (h.date < today() || (h.date === today() && h.time <= nowKST())) {
    holds.delete(id);
    fail("지난 회차는 결제할 수 없습니다.", 409);
  }
  const { expires, ...base } = h;
  const r = {
    ...base,
    id: randomUUID(),
    holdId: id,
    status: "confirmed",
    payment: simulatePayment(h.amount),
    createdAt: new Date().toISOString(),
    history: [{ status: "confirmed", at: new Date().toISOString() }],
  };
  holds.delete(id);
  records.push(r);
  bookingEvent(r);
  outcome(r.owner, r.placeId, r.status);
  return publicRecord(r);
}
export function releasePending(id) {
  for (const [k, h] of holds) if (h.placeId === id) holds.delete(k);
}
// 관리자가 기간을 바꾸면 더는 예약을 받지 않는 날의 결제 대기만 푼다. 확정된 예약은 그대로 둔다.
export function releaseOffDays(place) {
  for (const [k, h] of holds) if (h.placeId === place.id && !canBookOn(place, h.date)) holds.delete(k);
}
export function release(owner, id) {
  const h = holds.get(id);
  if (h?.owner === owner) holds.delete(id);
  return { ok: true };
}
export function transition(owner, id, action, reason) {
  ensureDemo();
  const r = records.find((x) => x.id === id && x.owner === owner);
  if (!r) fail("예약 내역 없음", 404);
  if (r.date < today() || (r.date === today() && r.time <= nowKST()))
    fail("지난 예약은 취소할 수 없습니다.", 409);
  if (action !== "cancel" || r.status !== "confirmed")
    fail("현재 상태에서는 실행할 수 없습니다.", 409);
  if (reason !== undefined) {
    if (typeof reason !== "string" || !reason.trim() || reason.length > 200)
      fail("취소 사유를 확인하세요.");
    r.cancelReason = reason.trim();
  }
  r.status = "cancelled";
  simulateRefund(r.payment);
  r.history.push({ status: r.status, at: new Date().toISOString() });
  bookingEvent(r);
  outcome(r.owner, r.placeId, r.status);
  return publicRecord(r);
}
export function clear(owner) {
  /* Preserve financial/booking records when account is deleted. */ for (const h of holds.values())
    if (h.owner === owner) holds.delete(h.id);
}
export function guestChallenge(email) {
  ensureDemo();
  email = String(email || "")
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@example\.test$/.test(email))
    fail("시연용 @example.test 이메일만 사용하세요.");
  const token = randomBytes(24).toString("hex"),
    code = String(randomInt(100000, 1000000));
  challenges.set(token, {
    email,
    code,
    expires: Date.now() + 300000,
    tries: 0,
  });
  return { token, demoCode: code };
}
export function guestVerify(b) {
  const x = challenges.get(b.token);
  if (
    !x ||
    x.expires < Date.now() ||
    ++x.tries > 5 ||
    x.code !== String(b.code)
  )
    fail("인증번호를 확인하세요.", 401);
  challenges.delete(b.token);
  const token = randomBytes(32).toString("hex");
  guests.set(token, {
    owner: "guest:" + x.email,
    expires: Date.now() + 3600000,
  });
  return { token };
}
export function guestOwner(req) {
  const g = guests.get(req.headers["x-guest-token"]);
  return g && g.expires > Date.now() ? g.owner : null;
}
export async function partnerDay(id, d) {
  const o = await offer(id).catch((error) => {
    const existing = records.find((x) => x.placeId === id);
    if (!existing || !settings.has(id)) throw error;
    return {
      ...settings.get(id),
      placeId: id,
      partner: { name: existing.name },
      readonly: true,
    };
  });
  if (!validDate(d, true)) fail("날짜를 확인하세요.");
  return {
    offer: o,
    slots: o.readonly
      ? []
      : o.times.map((t) => {
          const u = usage(o, d, t);
          return { ...u, remaining: u.past || u.off ? 0 : u.remaining };
        }),
    reservations: records
      .filter((r) => r.placeId === id && r.date === d)
      .map(publicRecord),
  };
}
export async function adjust(id, b) {
  const o = await offer(id);
  if (!validDate(b.date) || !o.times.includes(b.time)) fail("잘못된 회차");
  const u = usage(o, b.date, b.time),
    k = key(id, b.date, b.time);
  if (u.past) fail("지난 회차는 수정할 수 없습니다.");
  if (b.action === "block") {
    const n = Number(b.quantity);
    if (!integer(n, 1, u.remaining)) fail("빈자리만 차단할 수 있습니다.", 409);
    if (o.type === "exclusive" && n !== u.remaining)
      fail("독점형은 빈 회차 전체를 차단하세요.", 409);
    blocks.set(k, u.blocked + n);
  } else if (b.action === "unblock") {
    const n = Number(b.quantity);
    if (!integer(n, 1, u.blocked)) fail("차단 인원을 확인하세요.", 409);
    if (o.type === "exclusive" && n !== u.blocked)
      fail("독점형은 전체 차단을 해제하세요.", 409);
    blocks.set(k, u.blocked - n);
  } else if (b.action === "capacity") {
    const n = Number(b.quantity);
    if (
      !integer(n, 1, 100) ||
      n < u.confirmed + u.holding + u.blocked ||
      (o.type === "exclusive" && (u.confirmed || u.holding))
    )
      fail("기존 예약·결제 대기·차단 인원은 보호됩니다.", 409);
    if (o.type === "exclusive" && u.blocked)
      fail("전체 차단을 먼저 해제하세요.", 409);
    if (n === o.capacity) overrides.delete(k);
    else overrides.set(k, n);
  } else fail("잘못된 동작");
  return partnerDay(id, b.date);
}
export async function configure(id, b, actor) {
  requireOpen();
  ensureDemo();
  const p = await getPlace(id);
  if (!p?.demo || !eligibleOffer(p) || isPaused(p))
    fail("예약 설정 가능한 공개 사업장이 아닙니다.");
  const o = offerFor(p);
  purge();
  const n = readSettings(b);
  const occupied = new Set();
  const active = (r) =>
    r.placeId === id && r.date >= today() && r.status !== "cancelled";
  for (const r of [...records, ...holds.values()].filter(active)) {
    occupied.add(key(id, r.date, r.time));
    if (n.maxMinutes + n.prepMinutes < r.duration.max + r.duration.prep) {
      const next = n.times.find((t) => t > r.time);
      if (min(r.time) + r.duration.max + r.duration.prep > min(next || n.end))
        fail(r.date + " " + r.time + " 기존 예약 소요 시간과 겹칩니다.", 409);
    }
  }
  for (const [k, count] of blocks) {
    const [place, date] = k.split("|");
    if (place === id && count && date >= today()) occupied.add(k);
  }
  for (const k of occupied) {
    const [, date, time] = k.split("|");
    const u = usage(o, date, time);
    const capacity = overrides.get(k) ?? n.capacity;
    if (
      !n.times.includes(time) ||
      n.type !== o.type ||
      capacity < u.confirmed + u.holding + u.blocked ||
      (o.type === "exclusive" && capacity !== u.capacity)
    ) {
      fail(
        date +
          " " +
          time +
          " 예약·결제 대기·외부 차단과 충돌합니다. 이 회차와 필요 정원을 유지하세요.",
        409,
      );
    }
  }
  for (const k of overrides.keys()) {
    const [place, , time] = k.split("|");
    if (place === id && !n.times.includes(time)) overrides.delete(k);
  }
  if(actor&&o?.unitPrice!==n.unitPrice)record(actor,"가격 변경",id,{target_type:"booking_offer",before_price:o?.unitPrice??null,after_price:n.unitPrice});
  settings.set(id, n);
  return offer(id);
}
export function partnerComplete(id, b, actor) {
  const r = records.find((r) => r.placeId === id && r.id === b.id);
  if (
    !r ||
    !(
      r.status === "confirmed" ||
      (r.status === "no_show" &&
        b.status === "completed" &&
        ["root", "admin"].includes(actor?.role) &&
        b.correction === true)
    ) ||
    !["completed", "no_show"].includes(b.status)
  )
    fail("완료 처리 불가", 409);
  if (!timing(r).canFinish)
    fail("등록된 체험 종료 시각 이후에만 처리할 수 있습니다.", 409);
  const reason = String(b.reason || "").trim();
  if (actor && (!reason || reason.length > 200))
    fail("처리 사유를 입력하세요.");
  r.status = b.status;
  r.history.push({
    status: r.status,
    at: new Date().toISOString(),
    actor: actor?.id,
    reason,
  });
  bookingEvent(r);
  return publicRecord(r);
}

function nextAvailable(o){
  purge();
  for(let i=0;i<31;i++){
    const date=addDays(today(),i);
    for(const time of [...o.times].sort()){
      const u=usage(o,date,time);
      if(!u.past&&!u.off&&u.remaining>0&&(o.type!=="exclusive"||u.remaining===u.capacity))return {date,time,remaining:u.remaining};
    }
  }
  return null;
}
export function withPrice(place) {
  const offer = offerFor(place);
  return offer
    ? { ...place, price: offer.unitPrice, priceUnit: offer.type, experienceMinutes:bookableKinds.includes(place.category)?offer.maxMinutes:null, nextSlot: nextAvailable(offer) }
    : place;
}

export const ledger = (audit = false) =>
  records.map((r) => ({
    ...publicRecord(r),
    ...(audit ? { history: r.history } : {}),
  }));
export function priceOverride(p, value, actor) {
  const current = offerFor(p);
  if (!current || !integer(value, 1, 10000000)) fail("예약 단가를 확인하세요.");
  const {
    type,
    capacity,
    minMinutes,
    maxMinutes,
    prepMinutes,
    times,
    start,
    end,
  } = current;
  if(actor&&current.unitPrice!==value)record(actor,"가격 변경",p.id,{target_type:"booking_offer",before_price:current.unitPrice,after_price:value});
  settings.set(p.id, {
    type,
    capacity,
    minMinutes,
    maxMinutes,
    prepMinutes,
    times,
    start,
    end,
    unitPrice: value,
  });
}

import { randomUUID } from "node:crypto";
import { fail, record, portrait } from "../identity/index.js";
import { invalidate } from "../tags/index.js";
import { kept } from "../../infrastructure/kept.js";
import { reviews as reviewTable } from "../../infrastructure/tables/voices.js";
import { isPhotoRef, keepPhoto } from "../../infrastructure/tables/photos.js";
const reviews = kept("reviews", { order: 6, table: reviewTable });
export const ratings = reviews;
export const entries = () => [...reviews.values()];
export function priority(a,b){
  return Number(b.verified===true)-Number(a.verified===true) ||
    Number(!!b.images?.length)-Number(!!a.images?.length) || b.at.localeCompare(a.at);
}
export function summary(id) {
  const rows = entries().filter((x) => x.place === id && !x.hidden);
  return {
    mean: rows.length
      ? rows.reduce((sum, r) => sum + r.score, 0) / rows.length
      : null,
    count: rows.length,
    verifiedCount: rows.filter(r=>r.verified===true).length,
    photoCount: rows.filter(r=>r.images?.length).length,
    avg: rows.length
      ? (rows.reduce((a, x) => a + x.score, 0) / rows.length).toFixed(1)
      : null,
  };
}
export function visible(id, user) {
  return entries()
    .filter((x) => x.place === id && !x.hidden)
    .map(({ owner, reports, reporters, recordId, reason, ...x }) => ({
      ...x,
      ...portrait(owner),
      mine: owner === user?.id,
    }))
    .reverse().sort(priority);
}
export function clean(value, size = 800) {
  if (typeof value !== "string" || !value.trim() || value.length > size)
    fail("입력 내용과 길이를 확인하세요.");
  return value.trim();
}
export function photo(value) {
  if (!value) return "";
  // 전에 저장한 사진을 그대로 다시 보낸 것이다.
  if (isPhotoRef(value)) return value;
  if (
    typeof value !== "string" ||
    value.length > 1600000 ||
    !/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/=]+$/.test(value)
  )
    fail("사진 파일을 확인하세요.");
  const bytes = Buffer.from(value.split(",")[1], "base64");
  if (
    bytes.length < 32 ||
    bytes.readUInt16BE(0) !== 0xffd8 ||
    bytes.readUInt16BE(bytes.length - 2) !== 0xffd9
  )
    fail("JPEG 사진을 확인하세요.");
  return keepPhoto(value);
}
export function review(u, b, place, completed, owned) {
  const x = reviews.get(b.id);
  if (b.action === "save") {
    if (u.role !== "member" || !place)
      fail("일반 회원만 작성할 수 있어요.", 403);
    if(u.phoneVerified!==true) fail("휴대폰 인증이 필요해요.",403);
    if (b.id && (!x || x.owner !== u.id || x.place !== place.id || x.hidden))
      fail("수정할 수 없어요.", 403);
    if (typeof b.score!=="number" || !Number.isInteger(b.score*2) || b.score < 0.5 || b.score > 5)
      fail("별점을 선택하세요.");
    if([...clean(b.text)].length<15) fail("후기는 15자 이상 입력해 주세요.");
    const recordId = x ? x.recordId : b.recordId || null;
    const transaction =
      recordId &&
      completed.find(
        (r) =>
          r.id === recordId &&
          r.placeId === place.id &&
          r.status === "completed",
      );
    if (recordId && !transaction) fail("완료된 거래 내역을 확인하세요.", 403);
    if (
      entries().some(
        (r) =>
          r.id !== x?.id &&
          r.owner === u.id &&
          r.place === place.id &&
          r.recordId === recordId,
      )
    )
      fail(
        recordId
          ? "이 거래에는 이미 리뷰를 작성했어요."
          : "일반 방문 리뷰는 장소당 한 번만 작성할 수 있어요.",
        409,
      );
    const images = b.images ?? (b.image ? [b.image] : []);
    if (!Array.isArray(images) || images.length > 5)
      fail("사진은 최대 5장까지 등록할 수 있어요.");
    const files = images.map(photo).filter(Boolean);
    const id = x?.id || randomUUID();
    reviews.set(id, {
      ...x,
      id,
      owner: u.id,
      place: place.id,
      name: place.name,
      author: u.nickname + "#" + u.tag,
      score: b.score,
      text: clean(b.text),
      images: files,
      recordId,
      kind: transaction
        ? transaction.kind === "order"
          ? "구매 인증"
          : "예약 인증"
        : "일반 방문",
      at: x?.at || new Date().toISOString(),
      verified: !!transaction,
      phoneVerified:true,phoneDemo:u.phoneProvider==="demo",
      reports: x?.reports || [],
    });
  } else {
    if (!x) fail("리뷰가 없어요.", 404);
    if (b.action === "delete" && x.owner === u.id) reviews.delete(x.id);
    else if (
      b.action === "report" &&
      (u.role === "member" || x.place === owned)
    ) {
      x.reporters ??= [];
      if (x.reporters.includes(u.id)) fail("이미 신고한 리뷰입니다.", 409);
      x.reports.push(clean(b.reason, 200));
      x.reporters.push(u.id);
    } else if (
      b.action === "reply" &&
      x.place === owned &&
      u.role === "partner"
    )
      x.reply = clean(b.text);
    else if (b.action === "moderate" && ["root", "admin"].includes(u.role)) {
      x.reason = clean(b.reason, 200);
      x.hidden = !x.hidden;
      record(u, (x.hidden ? "숨김 " : "복원 ") + x.reason, x.id);
    } else fail("권한이 없습니다.", 403);
    reviews.touch(x.id);
  }
  invalidate();
  return { ok: true };
}
export function erase(id) {
  invalidate();
  for (const x of entries()) if (x.owner === id) reviews.delete(x.id);
}

export function options(owner, place, records) {
  const used = new Set(
    entries()
      .filter((x) => x.owner === owner && x.place === place)
      .map((x) => x.recordId),
  );
  return {
    general: !used.has(null),
    verified: records
      .filter(
        (r) =>
          r.placeId === place && r.status === "completed" && !used.has(r.id),
      )
      .map((r) => ({ id: r.id, date: r.date, kind: r.kind, time: r.time })),
  };
}

// One row per review, even when several members reported it.
export const adminEntries=()=>entries().map(({reporters,...r})=>({...r,reportCount:r.reports.length}));

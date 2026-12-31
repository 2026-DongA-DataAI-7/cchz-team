import { randomUUID } from "node:crypto";
import { clean } from "../reviews/index.js";
import { record, fail } from "../identity/index.js";
import { kept } from "../../infrastructure/kept.js";
import { tickets as ticketTable } from "../../infrastructure/tables/voices.js";
const tickets = kept("tickets", { order: 6, table: ticketTable });
export const list = (owner) =>
  [...tickets.values()].filter((x) => !owner || x.owner === owner).reverse();
export function submit(user, b) {
  const id = randomUUID();
  tickets.set(id, {
    id,
    owner: user.id,
    placeId: b.type === "정보 수정" ? b.placeId || null : null,
    status: "접수",
    type: b.type === "정보 수정" ? "정보 수정" : "서비스 문의",
    text: clean(b.text),
    at: new Date().toISOString(),
  });
  return { ok: true };
}
export function reply(actor, b) {
  const t = tickets.get(b.id);
  if (!t) fail("문의를 찾을 수 없습니다.");
  t.answer = clean(b.text);
  t.status = "답변 완료";
  t.answeredAt = new Date().toISOString();
  tickets.touch(t.id);
  record(actor, "문의 답변", t.id);
  return { ok: true };
}
export function clear(user) {
  for (const x of list(user)) tickets.delete(x.id);
}

import { koreanMoment } from "../shared/koreanDate.js";
// Reservations use local Seoul calendar dates. An order never occupies a visit slot.
export function visits(records, now = new Date()) {
  const { date, time } = koreanMoment(now), at = date + "T" + time;
  const bookings = records.filter((x) => x.kind !== "order");
  const upcoming = bookings
    .filter(
      (x) =>
        x.status === "confirmed" &&
        x.date &&
        x.time &&
        x.date + "T" + x.time > at,
    )
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const active = bookings.filter((x) => x.status === "confirmed");
  return {
    bookings,
    upcoming,
    active,
    waiting: active.filter((x) => !upcoming.includes(x)),
  };
}
export function resolvePlaces(ids, items) {
  const byId = new Map(items.map((x) => [x.id, x]));
  return [...new Set(ids)].map((id) => byId.get(id)).filter(Boolean);
}

import { isWide } from "../../../../web/src/shared/regions.js";
import { heldOn } from "../../../../web/src/shared/festival.js";
import { offerFor, slots } from "../reservation/index.js";
const minutes = (x) => {
  const [h, m] = x.split(":").map(Number);
  return h * 60 + m;
};
function distance(a, b) {
  if (![a.lat, a.lng, b.lat, b.lng].every(Number.isFinite)) return Infinity;
  return Math.hypot(
    a.lat - b.lat,
    (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180),
  );
}
export async function draft(pool, records, date, party, slotsFor = slots) {
  let places = pool.filter((x) => !["스토어", "숙소"].includes(x.group));
  const booking = records
    .filter(
      (r) =>
        r.status === "confirmed" &&
        Date.parse(r.date + "T" + r.time + ":00+09:00") > Date.now() &&
        places.some((x) => x.id === r.placeId),
    )
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
  if (booking) {
    date = booking.date;
    party = booking.quantity;
  }
  // 날짜가 예약일로 정해진 뒤에 축제 기간을 본다. 예약한 곳은 빼지 않는다.
  places = places.filter((x) => heldOn(x.event, date) || x.id === booking?.placeId);
  const groups = new Map();
  for (const p of places) {
    if (!p.region || p.region === "전체") continue;
    if (
      (p.regionIds?.length || 0) < 2 &&
      isWide(p.region)
    )
      continue;
    const key = p.regionIds?.at(-1) || p.region;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  for (const group of groups.values()) {
    if (
      group.length < 2 ||
      (booking && !group.some((p) => p.id === booking.placeId))
    )
      continue;
    const first = group.find((p) => p.id === booking?.placeId) || group[0];
    const stops = [],
      blocked = records
        .filter(
          (r) => r.status === "confirmed" && r.date === date && r.duration?.max,
        )
        .map((r) => [minutes(r.time), minutes(r.time) + r.duration.max]);
    const weekday = "일월화수목금토"[new Date(date + "T00:00Z").getUTCDay()];
    const candidates=[
      first,
      ...group
        .filter((x) => x !== first)
        .sort((a, b) => distance(first, a) - distance(first, b)),
    ];
    const used=new Set();
    while(candidates.length){
      const index=candidates.findIndex(p=>!used.has(p.group));
      const [p]=candidates.splice(Math.max(0,index),1);
      if (
        p.info?.["휴무일"]?.includes(weekday + "요일") &&
        p.id !== booking?.placeId
      )
        continue;
      const offer = offerFor(p),
        duration =
          offer?.maxMinutes ||
          p.products?.find((x) => x.type === "체험")?.duration ||
          null;
      const range = p.hours?.match(/(\d{1,2}:\d\d)\s*[~-]\s*(\d{1,2}:\d\d)/);
      let time = null;
      if (p.id === booking?.placeId) time = booking.time;
      else if (offer) {
        try {
          const slot = (await slotsFor(p.id, date)).find(
            (s) =>
              s.remaining >= party &&
              !blocked.some(
                ([a, b]) =>
                  minutes(s.time) < b && minutes(s.time) + duration > a,
              ) &&
              (!range ||
                (minutes(s.time) >= minutes(range[1]) &&
                  minutes(s.time) + duration <= minutes(range[2]))),
          );
          if (!slot) continue;
          time = slot.time;
          blocked.push([minutes(time), minutes(time) + duration]);
        } catch {
          continue;
        }
      } else if (p.visit === "예약") continue;
      else if (
        range &&
        blocked.some(
          ([a, b]) => a <= minutes(range[1]) && b >= minutes(range[2]),
        )
      )
        continue;
      used.add(p.group);
      stops.push({
        id: p.id,
        name: p.name,
        hours: p.hours || null,
        time,
        duration,
        confirmed: p.id === booking?.placeId,
      });
      if (stops.length === 4) break;
    }
    if (stops.length >= 2)
      return {
        region: first.region,
        duration: stops.length > 2 ? "당일치기" : "반나절",
        stops,
        date,
        quantity: party,
      };
  }
  return null;
}

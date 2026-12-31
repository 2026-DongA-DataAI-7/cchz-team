// Legacy demo offers only. Never initialize a partner listing from these defaults.
export const prices = { 공방: 35000, 전통주: 30000, 즐길거리: 25000 };
export function demoOffer(p) {
  return p.id.startsWith("demo-") && prices[p.originalCategory||p.category]
    ? {
        type: "person",
        capacity: 10,
        unitPrice: prices[p.originalCategory||p.category],
        minMinutes: 60,
        maxMinutes: 80,
        prepMinutes: 10,
        times: ["10:00", "13:00", "15:00"],
        start: "09:00",
        end: "18:00",
      }
    : null;
}

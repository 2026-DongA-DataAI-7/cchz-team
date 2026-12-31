// Local format validation only. NTS validation is requested separately from the admin detail page.
export function business(b) {
  const number = String(b.number || "").replaceAll("-", "");
  if (
    !/^\d{10}$/.test(number) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(b.opened) ||
    !Number.isFinite(Date.parse(b.opened)) ||
    new Date(b.opened).toISOString().slice(0, 10) !== b.opened ||
    Date.parse(b.opened) > Date.now()
  )
    return null;
  const result = { number, verification: "미연결" };
  for (const k of [
    "company",
    "representative",
    "opened",
    "address",
    "sector",
  ]) {
    if (typeof b[k] !== "string" || !b[k].trim() || b[k].length > 160)
      return null;
    result[k] = b[k].trim();
  }
  return result;
}

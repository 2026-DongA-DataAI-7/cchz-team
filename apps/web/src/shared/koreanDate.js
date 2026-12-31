// 한국 시간 날짜. 화면과 서버가 함께 쓴다.
export const KST = 9 * 3600000;
export const koreanDate = (ms) => new Date(ms + KST).toISOString().slice(0, 10);
export const todayInKorea = (now = Date.now()) => koreanDate(now);
export const tomorrowInKorea = () => addDays(todayInKorea(), 1);
// 시각의 한국 날짜와 시:분.
export function koreanMoment(at) {
  const iso = new Date(+new Date(at) + KST).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}
// 날짜에 n일을 더한다. 읽을 수 없는 날짜는 빈 글자로 돌려준다.
export function addDays(date, n) {
  const day = new Date((date || "") + "T00:00:00Z");
  if (!Number.isFinite(day.getTime())) return "";
  day.setUTCDate(day.getUTCDate() + n);
  return day.toISOString().slice(0, 10);
}
// 그 날짜의 한국 시간 0시.
export const koreanMidnight = (date) => Date.parse(date + "T00:00:00Z") - KST;
export function koreanDay(iso) {
  const [y, m, d] = koreanDate(Date.parse(iso)).split("-").map(Number);
  return `${y}년 ${m}월 ${d}일`;
}

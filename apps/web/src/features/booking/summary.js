import { visits } from "../memberModel.js";
import { h, photo, photoFallback, SafeImage } from "../../shared/ui.js";
import { money, language } from "../../shared/locale.js";
export const picture = (p) =>
  p.gallery?.length && !p.cover
    ? h(
        "div",
        { className: "photo" },
        h(SafeImage, {
          src: p.gallery[0],
          alt: p.name,
          label: "참고 이미지",
          fallback: photoFallback(p),
        }),
      )
    : photo(p);
export const states = {
  confirmed: "예약 확정",
  cancelled: "취소 · 가상 환불 완료",
  completed: "이용 완료",
  no_show: "미방문",
};
export function Summary({ r, p, compact = false }) {
  const date = new Intl.DateTimeFormat(language(), {
    dateStyle: "long",
    timeZone: "Asia/Seoul",
  }).format(new Date(r.date + "T00:00:00+09:00"));
  return h(
    "div",
    { className: "bkSummary" },
    h(
      "div",
      { className: "bkTop" },
      h(
        "b",
        null,
        visits([r]).waiting.length
          ? "예약 진행 중"
          : states[r.status] || r.status,
      ),
      h("small", null, "시연용 예약"),
    ),
    h(
      "div",
      { className: "bkMain" },
      p && picture(p),
      h(
        "div",
        null,
        h("h3", null, r.name),
        p && h("small", null, p.region, " · ", p.group || p.category),
        h("div", null, date, "  ", h("b", null, r.time)),
        h("div", null, "예약 인원", " ", r.quantity + "명"),
      ),
    ),
    h(
      "div",
      { className: "bkTotal" },
      h("span", null, "가상 결제 금액"),
      h("strong", null, money(r.amount)),
    ),
    !compact &&
      h("small", null, "실제 결제와 정산이 연결되지 않은 시연용 예약입니다."),
  );
}

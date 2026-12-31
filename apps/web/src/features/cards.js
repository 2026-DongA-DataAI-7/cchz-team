import { isPaused } from "../shared/placePolicy.js";
import { FestivalBadge, FestivalPeriod, festivalClass } from "./festival.js";
import { rating } from "./reviews.js";
import { Match } from "./match.js";
import { t, money } from "../shared/locale.js";
import { api,h, btn, icon, row, photo } from "../shared/ui.js";
export function Card({ item: d, onOpen, onFavorite, saved, ad, beforeOpen, tags }) {
  const open = () => {
      beforeOpen?.();
      track(d.id,"click");
      location.assign("/place/" + encodeURIComponent(d.id));
    };
  return h(
    "article",
    {
      className:
        "card listing" +
        (ad ? " ad-card" : "") +
        (tags?.length ? " tagged411" : "") +
        festivalClass(d.event),
    },
    h(
      "button",
      {
        className: "photo-link",
        onClick: open,
        "aria-label": d.name + " 상세",
      },
      photo(d),
      h(FestivalBadge, { event: d.event }),
    ),
    btn(
      icon("heart"),
      () => onFavorite(d.id),
      "iconbtn heart" + (saved ? " saved" : ""),
      {
        "aria-label": saved ? "즐겨찾기 해제" : "즐겨찾기 추가",
        "aria-pressed": saved,
      },
    ),
    h(
      "div",
      { className: "card-body" },
      row(
        h("small", null, [d.region, d.group || d.category].map(t).join(" · ")),
        d.demo && h("small", { className: "sample" }, "시연"),
        ad && h("small", null, "광고"),
      ),
      btn(d.name, open, "name-button"),
      h(FestivalPeriod, { event: d.event }),
      tags?.length > 0 && h(Match, { item: d, tags }),
      rating(d.rating),
      h(Availability,{item:d}),
      h(
        "div",
        { className: "row between" },
        d.price != null
          ? h(
              "strong",
              null,
              "시연 예약 · " +
                t(d.priceUnit === "exclusive" ? "팀당" : "1인") +
                " " +
                money(d.price),
            )
          : h(
              "small",
              null,
              isPaused(d)
                ? "휴업 중"
                : d.event
                  ? d.displayPrice === 0 ? t("무료") : d.displayPrice != null ? money(d.displayPrice) : ""
                : d.displayPrice != null
                  ? money(d.displayPrice) +
                    (d.reservationVisit&&d.walkIn?" · "+t("상시 · 예약 방문"):d.visit === "예약" ? " · "+t("사전 예약 가능") : "")
                  : d.reservationVisit&&d.walkIn?t("상시 · 예약 방문"):d.visit === "상시"
                    ? "상시 방문"
                    : d.visit === "예약"
                      ? t("사전 예약 가능")
                      : "",
            ),
        btn("빠른 보기", () => onOpen(d.id), "trip-link"),
      ),
    ),
  );
}

export function track(id,action){
  api("activity",{id,action}).catch(()=>{});
}
export function Availability({item}){
  const slot=item.nextSlot;
  if(!slot)return null;
  return h("small",{className:"slot46"},slot.date.slice(5)," ",slot.time," · ",t("잔여")," ",slot.remaining,t("자리")," · ",t("시작 전 취소 가능"));
}

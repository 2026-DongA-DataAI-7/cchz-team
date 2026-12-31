import { bookableKinds } from "../shared/categories.js";
import { isPaused } from "../shared/placePolicy.js";
import { h, btn, row, tag, photo } from "../shared/ui.js";
import { t, money } from "../shared/locale.js";
import { FestivalBadge, FestivalPeriod, periodDetail } from "../features/festival.js";
import { rating } from "../features/reviews.js";
import { picture } from "../features/booking/summary.js";
import { Checkout } from "../features/transactions.js";
import { Linked } from "../features/booking/linked.js";
import { Suggestions as LinkedCards } from "../features/booking/complete.js";

export function placeDrawer(app) {
  const d = app.state.detail,
    open = !!d;
  return h(
    "div",
    null,
    h("div", {
      className: "drawer-mask" + (open ? " on" : ""),
      onClick: () => app.close(),
    }),
    h(
      "aside",
      { className: "drawer" + (open ? " on" : ""), "aria-hidden": !open },
      d &&
        h(
          "div",
          null,
          h(
            "div",
            { className: "drawer-head row between" },
            h(
              "strong",
              null,
              app.state.checkout ? "예약 진행" : "콘텐츠 상세",
            ),
            btn(
              app.state.checkout ? "상세로 돌아가기" : "이전 화면",
              () => app.close(),
              "btn",
            ),
          ),
          h(
            "div",
            { className: "drawer-content" },
            app.state.checkout && d.offer
              ? h(
                  "div",
                  null,
                  h(
                    "div",
                    { className: "bkMain" },
                    picture(d.place),
                    h(
                      "div",
                      null,
                      h("h2", null, d.place.name),
                      rating(d.place.rating),
                      h("small", null, d.place.address || d.place.region),
                    ),
                  ),
                  h(Checkout, {
                    initialDate: app.state.visitDate,
                    initialTime: app.state.bookingSeed?.time,
                    initialQuantity: app.state.bookingSeed?.quantity,
                    key: d.place.id,
                    offer: d.offer,
                    user: app.state.user,
                    close: () => app.close(),
                    done: (r) => app.showBooking(r.id, true),
                  }),
                )
              : h(
                  "div",
                  { style: { display: "contents" } },
                  photo(d.place),
                  h(
                    "small",
                    null,
                    t(d.place.group) +
                      " · " +
                      t(d.place.region) +
                      (d.place.demo ? " · " + t("시연") : d.place.event ? "" : " · 공공데이터"),
                  ),
                  h("h2", null, d.place.name),
                  d.place.event && row(h(FestivalBadge, { event: d.place.event }), h(FestivalPeriod, { event: d.place.event, detail: true })),
                  rating(d.place.rating),
                  h(
                    "a",
                    { href: "/place/" + d.place.id, className: "full-link" },
                    "상세페이지와 리뷰 보기 →",
                  ),
                  d.place.address&&h("p",null,d.place.address," · ",h("a",{href:"/place/"+encodeURIComponent(d.place.id)+"#location",className:"textlink"},"위치/안내")),
                  row(...(d.place.displayTags ?? d.place.tags).map(tag)),
                  h("p", null, d.place.description),
                  ...[
                    d.place.operation,
                    d.place.hours,
                    d.place.info?.["휴무일"],
                    d.place.displayPrice != null
                      ? money(d.place.displayPrice)
                      : null,
                  ]
                    .filter(Boolean)
                    .map((v, i) => h("small", { key: i }, v)),

                  h(
                    "div",
                    { className: "facts" },
                    h("div", null, h("small", null, "주소"), d.place.address),
                    h(
                      "div",
                      null,
                      h("small", null, "방문 정보"),
                      d.place.event ? periodDetail(d.place.event) : isPaused(d.place)
                        ? "휴업 중"
                        : d.offer
                          ? "나들이 시연 예약"
                          : d.place.visit === "예약"
                            ? "사전 예약 필요"
                            : "상시 방문",
                    ),
                  ),
                  h(
                    "small",
                    null,
                    d.place.demo
                      ? "시연용 장소입니다. 실제 예약이나 결제는 진행되지 않습니다."
                      : "출처: " +
                          d.place.source +
                          " · 방문 전 운영 여부를 확인하세요.",
                  ),

                  btn(
                    app.state.favs.includes(d.place.id)
                      ? "저장됨"
                      : "즐겨찾기",
                    () => app.favorite(d.place.id),
                  ),
                  !d.offer && app.state.meta?.booking === false && bookableKinds.includes(d.place.category) && !isPaused(d.place) &&
                    h("p", { className: "notice" }, t("온라인 예약은 준비 중이에요.")),
                  d.offer &&
                    h(
                      "div",
                      { className: "panel offer-box" },
                      h("span", { className: "tag" }, "가상 입점 · 시연"),
                      h(
                        "h3",
                        null,
                        d.offer.kind === "order"
                          ? "전통 상품 주문"
                          : "예약 가능 체험",
                      ),
                      h(
                        "p",
                        null,
                        money(d.offer.unitPrice) +
                          " · " +
                          t(d.offer.paymentType) +
                          " · " +
                          d.offer.minMinutes +
                          "–" +
                          d.offer.maxMinutes +
                          " min",
                      ),
                      btn(
                        d.offer.kind === "order" ? "주문하기" : "예약하기",
                        () => app.beginCheckout(),
                        "btn primary",
                      ),
                    ),
                  h(Linked, {
                    base: d.place,
                    items: app.state.items,
                    prefs: app.state.prefs,
                    show: (sections) => h(LinkedCards, {
                      sections: sections.map((x) => ({
                        ...x,
                        title:
                          x.title === "이 체험과 함께 즐기기 좋은 곳"
                            ? "이곳과 함께 즐기기"
                            : x.title,
                      })),
                    }),
                  }),
                ),
          ),
        ),
    ),
  );
}

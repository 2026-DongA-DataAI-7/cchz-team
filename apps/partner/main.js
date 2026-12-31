import { isOperating, takesBooking } from "/src/shared/placePolicy.js";
import {ShopDesk} from "/src/features/shopDesk.js";
import {reviewMetrics} from "/src/shared/reviewMetrics.js";
import {t} from "/src/shared/locale.js";
import { todayInKorea } from "/src/shared/koreanDate.js";
import { Console } from "./console.js";
import { Partner } from "./schedule.js";
import { bookableKinds } from "/src/shared/categories.js";
import { h, btn } from "/src/shared/ui.js";
import { Entry, Setup } from "./entry.js";
class Center extends Console {
  area = "partner";
  menu = [
    "운영 대시보드",
    "사업장 관리",
    "콘텐츠 관리",
    "체험 프로그램",
    "예약 관리",
    t("스토어 상품 관리"),
    "매출 및 정산",
    "리뷰 관리",
    "고객 분석",
    "정부지원사업",
  ];
  page(d, i) {
    const current = d.records.filter((x) => x.status === "confirmed"),
      today = todayInKorea();
    if (i === 0)
      return h(
        "div",
        null,
        this.metrics([
          ["오늘 예약", current.filter((x) => x.date === today).length, 4],
          ["확정 예약", current.length, 4],
          [
            "가상 매출",
            current
              .concat(d.records.filter((x) => x.status === "completed"))
              .reduce((a, b) => a + b.amount, 0)
              .toLocaleString() + "원",
            6,
          ],
          ["미답변 리뷰", d.reviews.filter((x) => !x.reply).length, 7],
        ]),
        h("h2", null, d.entry?.name || "첫 사업장을 등록하세요"),
        h(
          "p",
          null,
          d.entry?.state || "소개와 사진을 등록하고 게시 승인을 요청하세요.",
        ),
        btn("콘텐츠 관리", () => this.go(2), "btn primary"),
        current.some((x) => x.canFinish) &&
          h(
            "section",
            null,
            h("h2", null, "이용 결과 확인 필요"),
            ...current
              .filter((x) => x.canFinish)
              .map((x) =>
                btn(
                  x.date + " " + x.time + " · " + x.quantity + "명",
                  () => {
                    this.go(4);
                    this.setState({ target: x });
                  },
                  "btn",
                  { key: x.id },
                ),
              ),
          ),
        h("h2", null, "예약 현황"),
        this.table(d.records, {
          날짜: "date",
          시간: "time",
          인원: "quantity",
          상태: "status",
        }),
      );
    if (i === 1)
      return this.table([d.biz], {
        상호: "company",
        대표자: "representative",
        주소: "address",
        분야: "sector",
        개업일: "opened",
        국세청: "verification",
        심사: "approval",
      });
    if(i===5)return h(ShopDesk);
    if (i === 2)
      return h(Entry, {
        entry: d.entry,
        openStore:()=>this.go(5),
        live: d.live,
        tags: this.state.tags.tags,
        tagRevision: this.state.tags.revision,
        save: (b) => this.save("partner/entry", b),
      });
    // 새 예약을 받지 않는 동안에는 이미 잡힌 예약만 관리한다.
    if ([3, 4, 6].includes(i) && !takesBooking(d) && (i === 3 || !d.records.length))
      return h("p", { className: "notice" }, t("온라인 예약은 준비 중이에요."));
    if (
      i === 3 &&
      bookableKinds.includes(d.live?.category) &&
      !d.configured &&
      !d.live.suspended &&
      isOperating(d.live)
    )
      return h(Setup, { save: (b) => this.save("partner/settings", b) });
    if ([3, 4, 6].includes(i))
      return d.configured || !takesBooking(d)
        ? h(Partner, {
            key: this.state.target?.id || i,
            date: this.state.target?.date,
            target: this.state.target?.id,
            tab: i === 3 ? "settings" : i === 6 ? "settlement" : "calendar",
          })
        : h(
            "p",
            null,
            "공개된 공방, 양조장, 전통놀이에서 예약을 설정해 주세요.",
          );
    if (i === 7)
      return h(
        "div",
        null,
        h(
          "p",
          null,
          d.reviews.length
            ? "리뷰 " +
                d.reviews.length +
                "개 · 평균 " +
                (
                  d.reviews.reduce((a, x) => a + x.score, 0) / d.reviews.length
                ).toFixed(1) +
                " / 5"
            : "아직 받은 리뷰가 없습니다.",
        ),
        this.metrics(reviewMetrics(d.reviews).map(([label,value])=>[t(label),value,7])),
        this.reviews([...d.reviews].sort((a,b)=>Number(b.verified)-Number(a.verified)||b.at.localeCompare(a.at))),
      );
  }
}
ReactDOM.render(h(Center), document.getElementById("root"));

import { provinceOptions } from "../shared/regions.js";
import { Rail } from "./rail.js";
import { h, C, api, btn, photo } from "../shared/ui.js";
import { todayInKorea as today, tomorrowInKorea as tomorrow } from "../shared/koreanDate.js";
import { photoFirst } from "../shared/placePolicy.js";
import { money } from "../shared/locale.js";

const field = (label, input) =>
  h("label", { className: "form-label" }, label, input);
const eligible = (p) => p.priceUnit && p.group === "액티비티";
export class Experiences extends C {
  constructor(props) {
    super(props);
    this.state = { date: tomorrow(), region: "전체", rows: null, error: "" };
    this.request = 0;
  }
  componentDidMount() {
    this.load();
  }
  componentDidUpdate(prev) {
    if (prev.items !== this.props.items) this.load();
  }
  componentWillUnmount() {
    this.request++;
  }
  async load() {
    const request = ++this.request;
    const { date, region } = this.state;
    this.setState({ rows: null, error: "" });
    if (!date || date < today()) {
      this.setState({ error: "오늘 이후 날짜를 선택해 주세요." });
      return;
    }
    try {
      const candidates = photoFirst(this.props.items.filter(
        (p) =>
          eligible(p) &&
          (region === "전체" ||
            p.region === region ||
            p.regionKeys?.includes(region)),
      ));
      const rows = await Promise.all(
        candidates.map(async (place) => ({
          place,
          ...(await api(
            "booking/availability?id=" + place.id + "&date=" + date,
          )),
        })),
      );
      if (request === this.request) this.setState({ rows });
    } catch (e) {
      if (request === this.request) this.setState({ error: e.message });
    }
  }
  render() {
    if(!this.props.items.some(eligible))return null;
    const { rows, error, region, date } = this.state;
    return h(
      "section",
      { className: "section experience-board" },
      h(
        "div",
        { className: "trip-title" },
        h("h2", null, "액티비티 예약"),

      ),
      h(
        "div",
        { className: "trip-filters" },
        field(
          "여행 지역",
          h(
            "select",
            {
              value: region,
              onChange: (e) =>
                this.setState({ region: e.target.value }, () => this.load()),
            },
            [
              "전체",
              ...provinceOptions(this.props.items.filter(eligible)),
            ].map((x) => h("option", { key: x }, x)),
          ),
        ),
        field(
          "방문 날짜",
          h("input", {
            type: "date",
            min: today(),
            value: date,
            onChange: (e) =>
              this.setState({ date: e.target.value }, () => this.load()),
          }),
        ),
      ),
      error
        ? h("p", { role: "alert" }, error)
        : !rows
          ? h("p", { role: "status" }, "회차를 확인하고 있어요.")
          : h(
              Rail,
              { className: "trip-offers" },
              rows.map(({ place, offer, slots }) => {
                const open = slots.filter((s) => s.remaining > 0);
                return h(
                  "article",
                  { className: "trip-offer", key: place.id },
                  photo(place),
                  h(
                    "small",
                    null,
                    [place.region,...(place.displayTags ?? place.tags).slice(0,2)].filter(Boolean).join(" · "),
                  ),
                  h("h3", null, place.name.replace(place.region + " ", "")),
                  rating(place.rating),
                  h(
                    "p",
                    null,
                    offer.minMinutes +
                      "~" +
                      offer.maxMinutes +
                      "분 · " +
                      (offer.type === "exclusive" ? "팀당 " : "1인 ") +
                      money(offer.unitPrice),
                  ),
                  h(
                    "strong",
                    null,
                    open.length
                      ? "가장 빠른 시간  " +
                          open[0].time +
                          " · " +
                          open[0].remaining +
                          (offer.type === "exclusive" ? "팀" : "자리")
                      : "이 날짜 예약 마감",
                  ),
                  btn(
                    "상세 보기  →",
                    () => this.props.open(place.id, date),
                    "trip-link",
                  ),
                );
              }),
            ),
    );
  }
}

import { rating } from "./reviews.js";

import { bookableKinds } from "../shared/categories.js";
import { isPaused } from "../shared/placePolicy.js";
import { latest } from "../shared/latest.js";
import {Post} from "./postEditor.js";
import { NearbyPanel } from "./nearby.js";
import { Strip } from "./feed.js";
import { Linked } from "./booking/linked.js";
import { dialog } from "../shared/dialog.js";
import { h, C, api, btn, row, tag, icon } from "../shared/ui.js";
import { money,t } from "../shared/locale.js";
import {MenuBoard} from "./menuBoard.js";
import { Products } from "./products.js";
import { Reviews, rating } from "./reviews.js";
import { PlaceMap } from "./map.js";
import { todayInKorea as today, tomorrowInKorea as tomorrow } from "../shared/koreanDate.js";
import { FestivalBadge, FestivalPeriod, periodDetail } from "./festival.js";
import { isEnded } from "../shared/festival.js";
import { Gallery } from "./gallery.js";

// 상세 화면의 "방문 방법". 축제는 기간이 따로 있어 적지 않는다. offer는 나들이에서 받는 예약이다.
function howToVisit(p, offer) {
  if (p.event) return null;
  if (isPaused(p)) return "휴업 중";
  if (offer) return "나들이 시연 예약";
  if (p.walkIn && p.reservationVisit) return "상시 · 예약 방문";
  if (p.visit === "예약") return "사전 예약 가능";
  return p.visit === "상시" ? "상시 방문" : "방문 방식 미확인";
}
function requestedDate() {
  const d = new URLSearchParams(location.search).get("date");
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= today() ? d : tomorrow();
}
class Booking extends C {
  state = {
    date: requestedDate(),
    quantity: Math.min(
      this.props.offer.capacity,
      Math.max(
        1,
        parseInt(new URLSearchParams(location.search).get("party")) || 1,
      ),
    ),
  };
  seq = 0;
  componentWillUnmount() {
    this.seq++;
  }
  change(v) {
    this.seq++;
    this.setState({ ...v, slots: null, error: "", loading: false });
  }
  async check() {
    const seq = ++this.seq;
    this.setState({ loading: true, error: "", slots: null });
    try {
      const { slots, offer } = await api(
        "booking/availability?id=" +
          this.props.offer.placeId +
          "&date=" +
          this.state.date,
      );
      if (this.seq === seq) this.setState({ slots, offer, loading: false });
    } catch (e) {
      if (this.seq === seq) this.setState({ error: e.message, loading: false });
    }
  }
  render() {
    const s = this.state,
      o = s.offer || this.props.offer,
      team = o.type === "exclusive",
      total = o.unitPrice * (team ? 1 : s.quantity);
    const available = (x) =>
      x.remaining >= s.quantity && (!team || x.remaining === x.capacity);
    return h(
      "div",
      { className: "booking-panel" },
      h("small", null, "체험 가격"),
      h("div", { className: "unit-price" }, money(o.unitPrice)),
      h("small", null, team ? "한 팀 기준" : "1인 기준"),
      h(
        "form",
        {
          onSubmit: (e) => {
            e.preventDefault();
            this.check();
          },
        },
        h(
          "label",
          null,
          "방문 날짜",
          h("input", {
            type: "date",
            min: today(),
            value: s.date,
            required: true,
            onChange: (e) => this.change({ date: e.target.value }),
          }),
        ),
        h(
          "label",
          null,
          "체험 인원",
          h(
            "select",
            {
              value: s.quantity,
              onChange: (e) => this.change({ quantity: +e.target.value }),
            },
            Array.from(
              {
                length: Math.max(
                  o.capacity,
                  ...(s.slots || []).map((x) => x.capacity),
                ),
              },
              (_, i) => h("option", { key: i, value: i + 1 }, i + 1 + "명"),
            ),
          ),
        ),
        h(
          "button",
          { className: "btn primary", disabled: s.loading },
          s.loading ? "확인 중…" : "예약 가능 시간 확인",
        ),
      ),
      s.error && h("p", { role: "alert" }, s.error),
      s.slots &&
        h(
          "div",
          { className: "openings" },
          h("strong", null, s.quantity + "명 · " + money(total)),
          ...s.slots.map((x) =>
            btn(
              [
                h("b", null, x.time),
                h(
                  "span",
                  null,
                  available(x)
                    ? team
                      ? "예약 가능"
                      : x.remaining + "자리 남음"
                    : x.remaining
                      ? "인원 초과"
                      : "마감",
                ),
              ],
              () =>
                this.props.reserve(s.date, {
                  quantity: s.quantity,
                  time: x.time,
                }),
              "opening",
              { disabled: !available(x), key: x.time },
            ),
          ),
          h(
            "small",
            null,
            s.slots.some(available)
              ? "시간을 선택하면 예약 정보 확인으로 넘어갑니다."
              : "다른 날짜나 인원을 선택해 주세요.",
          ),
        ),
      h("small", null, "시연용 예약 · 실제 결제 없음"),
    );
  }
}
export class Place extends C {
  state = { tab: location.hash.slice(1) || "about" };
  componentDidMount() {
    this.load();
    this.restore = () =>
      this.setState({ tab: location.hash.slice(1) || "about" },()=>this.scroll());
    window.addEventListener("hashchange", this.restore);
  }
  componentWillUnmount() {
    this.asks();
    window.removeEventListener("hashchange", this.restore);
  }
  componentDidUpdate(prev) {
    if (prev.version !== this.props.version) this.load();
  }
  asks = latest();
  async load() {
    const current = this.asks();
    try {
      const [detail, rows] = await Promise.all([
        api("places/" + this.props.id),
        api("reviews?place=" + this.props.id),
      ]);
      if (!current()) return;
      this.props.seen(detail.place.id);
      this.setState(
        { ...detail, rows, photos: rows.flatMap((x) => x.images) },
        () => {
          if (location.hash) this.scroll();
        },
      );
    } catch (e) {
      if (current()) this.setState({ place: null, error: e.message });
    }
  }
  scroll() {
    (this.sections?.[this.state.tab==="program"&&this.programAlias?this.programAlias:this.state.tab]||this.tabs)?.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  select(tab) {
    history.replaceState(history.state, "", "#" + tab);
    this.setState({ tab }, () => this.scroll());
  }
  async share() {
    const link = location.origin + "/place/" + this.props.id;
    try {
      await navigator.clipboard.writeText(link);
      this.props.notify("상세페이지 링크를 복사했어요.", "info");
    } catch {
      dialog({ title: "공유 링크", field: "링크 복사", value: link });
    }
  }
  render() {
    const { place: p, offer: o, error, photos } = this.state,
      a = this.props;
    if (!p) return h("p", null, error || "장소를 불러오고 있어요.");
    const section=key=>({className:"section47",ref:el=>{this.sections??={};this.sections[key]=el;}});
    const rows=this.state.rows||[], top=rows[0],price=o?.unitPrice??p.displayPrice??p.price;
    const tabs = [["about", p.event ? t("행사 소개") : p.group === "관광지" ? "장소 소개" : "업체 소개"]];
    const products = [...(p.products || [])];
    const menus = products.filter((x) => x.type === "메뉴");
    if (p.group === "음식" || menus.length) tabs.push(["items-메뉴", t("메뉴")]);
    if (o) tabs.push(["program", "체험 프로그램"]);
    const experience=new URLSearchParams(location.search).get("experience");
    if(experience)products.sort((a,b)=>Number(b.title===experience)-Number(a.title===experience));
    for (const type of new Set(products.map((x) => x.type)))
      if (type !== "메뉴" && (type !== "체험" || !o))
        tabs.push(["items-" + type, type === "체험" ? "체험 프로그램" : type]);

    tabs.push(["reviews", "리뷰 " + p.rating.count], ["location", "위치·안내"]);
    this.programAlias=!o&&tabs.some(([k])=>k==="items-체험")?"items-체험":null;
    const current = tabs.some((x) => x[0] === this.state.tab)
      ? this.state.tab
      : this.state.tab==="program"&&this.programAlias?this.programAlias:"about";
    const hours = p.hours || (o ? o.start + " ~ " + o.end : "");
    const category =
      {
        액티비티: p.subcategory || (p.category === "전통주" ? "전통주/양조장" : "공방"),
        관광지: "관광지",
      }[p.group] || p.group;
    const facts = (pairs) =>
      h(
        "dl",
        { className: "place-facts" },
        ...pairs
          .filter((x) => x[1])
          .map(([k, v]) =>
            h("div", { key: k }, h("dt", null, k), h("dd", null, v)),
          ),
      );

    return h(
      "article",
      { className: "place venue" },
      h(
        "nav",
        { className: "crumbs" },
        h("a", { href: "/" }, "홈"),
        " / ",
        btn("여행 탐색", () => a.explore("explore"), "textlink"),
        " / ",
        btn(category, () => a.explore(p.group), "textlink"),
        " / " + p.region,
      ),
      h("h1", null, p.name),
      p.event && row(h(FestivalBadge, { event: p.event }), h(FestivalPeriod, { event: p.event, detail: true })),
      h(
        "div",
        { className: "venue-meta" },
        row(
          btn(rating(p.rating), () => this.select("reviews"), "rating-link"),
          h("span", null, p.address || p.region),
          p.demo && h("small", null, "시연"),
        ),
        row(
          btn(
            icon("heart"),
            a.favorite,
            "iconbtn heart-action" + (a.saved ? " marked" : ""),
            {
              "aria-label": a.saved ? "찜 해제" : "찜하기",
              "aria-pressed": a.saved,
            },
          ),
          btn("일정에 담기", () => a.plan(p), "btn", { disabled: isEnded(p) }),
          btn("링크 복사", () => this.share(), "textlink"),
          h(
            "details",
            { className: "more41" },
            h("summary", { "aria-label": "더보기" }, "•••"),
            btn(
              a.hidden?.includes(p.id)
                ? "추천에 다시 표시"
                : "관심 없음",
              async (e) => {
                const box = e.currentTarget.parentNode;
                if (await a.hide(p.id, !a.hidden?.includes(p.id))) box.open = false;
              },
              "btn",
            ),
          ),
        ),
      ),
      h(Gallery, { place: p, photos }),

      h(
        "nav",
        {
          className: "venue-tabs",
          ref: (e) => (this.tabs = e),
          "aria-label": "상세 정보",
        },
        ...tabs.map(([key, title]) =>
          btn(title, () => this.select(key), current === key ? "chosen" : "", {
            key,
            "aria-current": current === key ? "page" : undefined,
          }),
        ),
      ),
      h("div",{className:"overview47"},
        h("section",null,h("h2",null,t("주요 특징")),
          row(...(p.displayTags ?? p.tags).slice(0,6).map(tag)),
          p.partnerProvided&&p.description&&h("p",{translate:"no"},p.description.slice(0,95),p.description.length>95?"…":""),
          facts([[t("기간"),p.event&&periodDetail(p.event)],[t("운영 시간"),hours],[t("가격"),p.event&&price===0?t("무료"):price!=null?money(price):null],
            [t("방문 방법"),p.event?null:p.walkIn&&p.reservationVisit?t("상시 · 예약 방문"):p.info?.["방문 안내"]|| (o?t("사전 예약 가능"):p.visit)],[t(menus.length?"메뉴":"옵션"),(menus.length?[...menus.filter(x=>x.best),...menus.filter(x=>!x.best)]:products).slice(0,3).map(x=>x.title).join(" · ")],
            [t("주소"),p.address]])),
        h("section",null,h("h2",null,t("이용자 평가")),rating(p.rating),
          top&&h("div",null,
            row(t("이용 확인 완료"),String(rows.filter(x=>x.verified).length),t("사진 후기"),String(rows.filter(x=>x.images?.length).length)),
            h("blockquote",{translate:"no"},top.text.slice(0,120),top.text.length>120?"…":""),
            h("small",null,t(top.kind)," · ",top.score," / 5"),
            btn(t("리뷰 보기"),()=>this.select("reviews"),"textlink")))),
      !o && a.booking === false && bookableKinds.includes(p.category) && !isPaused(p) &&
        h("p", { className: "notice" }, t("온라인 예약은 준비 중이에요.")),
      o &&
        btn(
          "예약 날짜와 인원 선택 ↓",
          () => this.side?.scrollIntoView({ behavior: "smooth" }),
          "btn mobile-availability",
        ),
      h(
        "div",
        { className: o ? "place-layout" : "place-layout full4" },
        h(
          "div",
          { className: "venue-body" },
          h(
              "section",
              section("about"),
              h("h2", null,p.partnerProvided?t("사업자 소개"):tabs[0][1]),
              h(Post,{item:p}),
              facts([
                ["분류", category],
                ["영업 상태", p.operation],
                [t("세부 분류"),p.subcategory&&t(p.subcategory)],
                ...Object.entries(p.info || {}).filter(([k])=>k!=="세부 분류"),
                [t("기간"), p.event && periodDetail(p.event)],
                ["가격", p.event && p.displayPrice === 0 ? t("무료") : p.displayPrice != null ? money(p.displayPrice) : null],
                ["방문 방법", howToVisit(p, o)],
                ["운영 시간", hours],
                ["주소", p.address],
              ]),

            ),
          ...tabs.filter(([key])=>key.startsWith("items-")).map(([key,title])=>
            h("section",{...section(key),key},h("h2",null,title),key==="items-메뉴"?h(MenuBoard,{rows:menus}):h(Products,{category:p.category,rows:products.filter(x=>"items-"+x.type===key)}))),
          o && h("section",section("program"),
              h("h2", null, "체험 프로그램"),
              h(Products, { category: p.category, rows: products.filter((x) => x.type === "체험") }),
              facts([
                ["소요 시간", o.minMinutes + "~" + o.maxMinutes + "분"],
                ["기본 정원", o.capacity + "명"],
                ["정규 회차", o.times.join(" · ")],
                [
                  "참가비",
                  money(o.unitPrice) +
                    (o.type === "exclusive" ? " / 팀" : " / 인"),
                ],
              ]),
              h(
                "small",
                null,
                "방문일에 따라 정원과 잔여석이 달라질 수 있어요.",
              ),
            ),
          h("div",section("reviews"),
            h(Reviews, {
              place: p.id,
              version: a.version,
              user: a.user,
              login: a.login,
              checkPhone: a.checkPhone,
              refresh: () => {
                this.load();
                a.refresh();
              },
            })),
            h(
              "section",
              section("location"),
              h("h2", null, "방문 안내"),
              facts([
                ["주소", p.address],
                ["영업시간", hours],
                ["방문 방법", howToVisit(p, o)],
              ]),
              a.user?.role === "member" &&
                btn(
                  "정보 수정 요청",
                  () =>
                    dialog({
                      title: "정보 수정 요청",
                      description: p.name,
                      field: "수정이 필요한 내용",
                      max: 700,
                      action: "요청 보내기",
                      submit: async (text) => {
                        await api("inbox", {
                          type: "정보 수정",
                          placeId: p.id,
                          text: p.name + " · " + text,
                        });
                        a.notify("정보 수정 요청이 접수됐어요.", "info");
                      },
                    }),
                  "textlink",
                ),
              p.info?.["주차·교통"] && h("p", null, p.info["주차·교통"]),
              h(PlaceMap, {
                key: [p.id, p.lat, p.lng].join("/"),
                place: p,
                mapKey: a.mapKey,
              }),

            ),
        ),
        o &&
          h(
            "aside",
            { className: "booking-side", ref: (e) => (this.side = e) },
            h(Booking, { date: a.date, offer: o, reserve: a.reserve }),
          ),
      ),
      h(NearbyPanel,{title:"이 장소 주변 문화 콘텐츠",anchor:p,items:a.items,prefs:a.prefs,favs:a.favs,limit:4,taste:true}),
      h(Linked, { base: p, items: a.items, prefs: a.prefs, show: (sections) => sections.map(({ title, rows }) =>
        h(Strip, {
          related: true, key: title,
          title:
            title === "이 체험과 함께 즐기기 좋은 곳"
              ? "이곳과 함께 즐기기"
              : title,
          rows,
          favs: a.favs,
          favorite: a.toggle,
        }),
      ) }),
    );
  }
}

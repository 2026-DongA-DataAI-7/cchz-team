import { latest } from "../shared/latest.js";
import { distanceText } from "../shared/geo.js";
import { LocationControl, currentLocation } from "./nearby.js";
import { t } from "../shared/locale.js";
import {
  h,
  C,
  api,
  btn,
  photo,
  SafeImage,
  row,
  shownMember,
  categoryIcon,
} from "../shared/ui.js";
import { icon } from "../shared/icons.js";
import { SUB_ICON, displayKey } from "../shared/categories.js";
import { money } from "../shared/locale.js";
import { todayInKorea as today } from "../shared/koreanDate.js";
import { Rani, raniFace, raniMood } from "./rani.js";
import { raniTalk } from "./raniTalk.js";
import { regionName } from "./region/pick.js";
import { asksMore } from "../shared/followUp.js";
import { draftClock, DEPARTURE, DEPARTURES } from "./draftTimes.js";
const NOTICE_ROLE = { lunch: "점심", dinner: "저녁", stay: "숙소" };
// 식당이나 숙소를 넣지 못한 날과 이유.
const noticeLines = (notices) => (notices || []).flatMap((day, d, all) => day.map((x) =>
  h("small", { key: "notice" + d + x.role, className: "ai-day" },
    (all.length > 1 ? t(d + 1 + "일차") + " · " : "") + t(NOTICE_ROLE[x.role]) + ": " + t(x.reason))));
// 장소의 분류 이름. 세부 분류가 있으면 그것을 쓴다.
const kindName = (p) => (p ? displayKey(p.subcategory || p.category || p.group || "") : "");
// 초안의 제목. 지역과 기간은 고른 언어로 적고, 말한 출발일이 있으면 함께 적는다.
const draftTitle = (plan) => [plan.region && regionName(plan.region), plan.duration && t(plan.duration), plan.start, t("일정 초안")].filter(Boolean).join(" · ");
const ROLE_ICON = { breakfast: "food", lunch: "food", dinner: "food", stay: "bed" };
const KIND = { breakfast: "아침", lunch: "점심", dinner: "저녁", stay: "숙소" };
// 서버에 보내는 초안. 번호는 화면에 보인 번호다. 초안 뒤에 장소 목록을 보여 줬으면 보내지 않는다.
const compact = (stops) => stops.map((x) => ({ no: x.order, day: x.day, id: x.id, kind: x.kind }));
// 지금 말로 고칠 수 있는 초안. 마지막으로 보여 준 것이 일정 초안일 때만 있다.
export const shownDraft = (messages) => {
  const shown = messages.findLast((m) => m.role === "bot" && (m.plan?.stops?.length > 0 || m.items?.length > 0))?.plan;
  return shown?.stops?.length ? shown : null;
};
export function draftOf(messages) {
  const shown = shownDraft(messages);
  if (!shown) return {};
  return { draft: { region: shown.region, length: shown.length, nights: shown.nights, stops: compact(shown.stops), ...(shown.back && { back: shown.back }),
    // 식당이나 숙소를 넣지 못했다는 안내. 초안을 고쳐도 남도록 함께 보낸다.
    ...(shown.notices && { notices: shown.notices }), ...(shown.backNotices && { backNotices: shown.backNotices }) } };
}
import { Follow, GROW_MS, STEP_MS, lessMotion, revealTime } from "./reveal.js";
const baseQuestions = {
  ko: [
    ["공방", "직접 도자기를 만들 수 있는 공방을 추천해 줘."],
    ["여행 계획", "경주에서 즐기는 전통문화 여행을 계획해 줘."],
    ["전통주", "전통주를 맛볼 수 있는 양조장을 찾아줘."],
    ["숙소", "조용히 쉴 수 있는 한옥 숙소를 찾아줘."],
    ["음식", "지역의 향토음식을 추천해 줘."],
    ["취향 발견", "한지와 자개를 활용한 전통문화를 찾고 싶어."],
  ],
  en: [
    ["Craft", "Find a pottery workshop in Gyeongju."],
    ["Trip plan", "Plan a cultural trip in Gyeongju."],
    ["Traditional drinks", "Find makgeolli breweries."],
    ["Stay", "Find a hanok stay."],
    ["Food", "Find traditional food."],
    ["Craft", "Find Korean traditional crafts."],
  ],
  ja: [
    ["工房", "慶州で陶芸体験ができる工房を探して。"],
    ["旅行計画", "慶州の伝統文化旅行を計画して。"],
    ["伝統酒", "マッコリの醸造所を探して。"],
    ["宿泊", "韓屋の宿を探して。"],
    ["食事", "伝統料理を探して。"],
    ["工芸", "韓国の伝統工芸を探して。"],
  ],
};
export class Assistant extends C {
  constructor(p) {
    super(p);
    this.state = {
      q: "",
      messages: [],
      busy: false,
      pos: null,
      context: {},
      fresh: -1, // 지금 카드를 하나씩 보여 주는 답의 자리
    };
    this.follow = new Follow();
    this.windowRef = { current: null };
    this.bodyRef = { current: null };
    this.setWindowRef = (node) => {
      this.windowRef.current = node;
    };
    this.setBodyRef = (node) => {
      this.bodyRef.current = node;
    };
    this.setHeadRef = (node) => {
      if (this.headNode) {
        for (const [event, fn] of this.pointerHandlers)
          this.headNode.removeEventListener(event, fn);
      }
      this.headNode = node;
      this.pointerHandlers = [
        ["pointerdown", (e) => this.drag(e)],
        ["pointermove", (e) => this.move(e)],
        [
          "pointerup",
          () => {
            this.dragInfo = null;
          },
        ],
        [
          "pointercancel",
          () => {
            this.dragInfo = null;
          },
        ],
        [
          "lostpointercapture",
          () => {
            this.dragInfo = null;
          },
        ],
      ];
      if (node) {
        for (const [event, fn] of this.pointerHandlers)
          node.addEventListener(event, fn);
      }
    };
  }
  componentDidMount() {
    this.resize = () => this.state.pos && this.forceUpdate();
    window.addEventListener("resize", this.resize);
    window.addEventListener(
      "nadeuri-recommend",
      (this.recommend = (e) => {
        this.send(null, e.detail.q, e.detail);
      }),
    );
  }
  componentDidUpdate(prev, old) {
    // 연 직후의 Esc가 이 창을 닫도록 초점을 옮긴다. 입력란으로 옮기면 휴대폰에서 자판이 바로 올라온다.
    if (this.props.visible && !prev.visible) this.windowRef.current?.focus({ preventScroll: true });
    if (!!prev.detail !== !!this.props.detail) this.setState({ pos: null });
    if (
      prev.registry?.revision &&
      this.props.registry?.revision !== prev.registry.revision
    ) {
      this.controller?.abort();
      this.settle();
      this.setState({ messages: [], context: {}, busy: false });
    }
    if (!this.props.visible && prev.visible) this.settle();
    // 새 일정 초안은 방금 한 말과 초안의 첫머리부터 보여 준다. 맨 아래로 내리면 1일차를 보려고 한참 올려야 한다.
    // 초안이 도착한 때에는 답이 아직 그려지지 않아 마지막 말풍선이 방금 한 말이다.
    const last = this.state.messages.at(-1), box = this.bodyRef.current;
    if (box && last?.plan?.stops?.length > 0 && old.messages.at(-1)?.plan !== last.plan && old.messages.length === this.state.messages.length) {
      const head = [...box.querySelectorAll(".msg")].at(-1);
      if (head) {
        this.follow.stop();
        this.follow.away = true;
        box.scrollTop += head.getBoundingClientRect().top - box.getBoundingClientRect().top - 8;
        this.follow.top = box.scrollTop;
      }
    }
    if (["messages", "busy", "fresh"].some((k) => old[k] !== this.state[k])) this.follow.down(this.bodyRef.current);
    // 카드 없이 끝난 답도 버튼이 펼쳐지는 동안 따라간다.
    if (old.busy && !this.state.busy && this.state.fresh === -1) this.follow.run(() => this.bodyRef.current, GROW_MS + 100);
  }
  // 카드를 하나씩 보여 준다. 다 나오면 라니가 말을 바꾼다.
  reveal(items) {
    this.settle();
    const { items: open } = this.props;
    const count = items.filter((x) => !open || open.some((p) => p.id === x.id)).length;
    if (!count || !this.props.visible || lessMotion()) return;
    const time = revealTime(count);
    this.setState((s) => ({ fresh: s.messages.length - 1 }));
    // 끝난 뒤 버튼과 로그인 안내가 펼쳐질 때까지 따라간다.
    this.follow.run(() => this.bodyRef.current, time + GROW_MS + 100);
    this.revealTimer = setTimeout(() => this.setState({ fresh: -1 }), time);
  }
  // 남은 카드를 바로 다 보여 준다.
  settle() {
    clearTimeout(this.revealTimer);
    this.follow.stop();
    if (this.state.fresh !== -1) this.setState({ fresh: -1 });
  }
  componentWillUnmount() {
    clearTimeout(this.revealTimer);
    this.follow.stop();
    this.controller?.abort();
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("nadeuri-recommend", this.recommend);
  }
  // 옮긴 자리는 그대로 기억하고 보일 때만 화면 안으로 맞춘다. 창을 줄였다 키우면 옮긴 자리로 돌아온다.
  // 좁은 화면은 CSS가 정한 자리를 쓴다.
  place() {
    const { pos } = this.state;
    if (!pos || window.innerWidth <= 760) return {};
    const { x, y } = this.clamp(pos.x, pos.y);
    return { left: x, top: y, right: "auto", bottom: "auto" };
  }
  clamp(x, y) {
    const r = this.windowRef.current?.getBoundingClientRect();
    return {
      x: Math.max(8, Math.min(x, window.innerWidth - (r?.width || 390) - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - (r?.height || 570) - 8)),
    };
  }
  drag(e) {
    if (
      e.button !== 0 ||
      e.target.closest("button") ||
      window.innerWidth <= 760 ||
      !this.windowRef.current
    )
      return;
    const r = this.windowRef.current.getBoundingClientRect();
    this.dragInfo = { x: e.clientX - r.left, y: e.clientY - r.top };
    e.currentTarget.setPointerCapture(e.pointerId);
    this.setState({ pos: { x: r.left, y: r.top } });
  }
  move(e) {
    if (this.dragInfo)
      this.setState({
        pos: this.clamp(
          e.clientX - this.dragInfo.x,
          e.clientY - this.dragInfo.y,
        ),
      });
  }
  // 초안의 출발 시간. 그 초안의 답에 적어 두고 일정에 담을 때 함께 넘긴다.
  setDeparture(at, departure) {
    this.setState((s) => ({ messages: s.messages.map((m, i) => (i === at ? { ...m, departure } : m)) }));
  }
  // 초안의 장소마다 시각과 식사 시간대를 벗어났는지. 초안, 출발 시간, 장소 목록이 그대로면 다시 계산하지 않는다.
  clockOf(m) {
    const departure = m.departure || DEPARTURE, items = this.props.items, memo = this.draftClock;
    if (memo && memo.plan === m.plan && memo.departure === departure && memo.items === items) return memo.clock;
    const clock = draftClock(m.plan, items, departure);
    this.draftClock = { plan: m.plan, departure, items, clock };
    return clock;
  }
  timesOf(m) { return this.clockOf(m).times; }
  patchLast(p) {
    this.setState((s) => ({
      messages: s.messages.map((m, i) =>
        i === s.messages.length - 1
          ? { ...m, ...(typeof p === "function" ? p(m) : p) }
          : m,
      ),
    }));
  }
  // 초안의 한 줄: 번호, 작은 사진(없으면 분류 아이콘), 이름과 분류, 도착 시각, 식사·숙소 표시, 빼기 버튼.
  // 지금 고칠 수 있는 초안에만 빼기 버튼을 둔다. 누르면 "3번 빼줘"라고 말한 것과 같다.
  stop(x, editable, time) {
    const p = this.props.items?.find((y) => y.id === x.id), role = KIND[x.kind], remove = t("{번호}번 빼기").replace("{번호}", x.order);
    return h("div", { key: x.order, className: "ai-stop" + (role ? " role" : "") },
      h("span", { className: "ai-no", "aria-hidden": true }, x.order),
      // 사진은 꾸밈이다. 이름이 바로 옆에 있어 대체 글을 비운다. 사진이 없거나 안 열리면 분류 아이콘이다.
      h("span", { className: "ai-ico" }, h(SafeImage, { src: p?.cover || p?.photos?.find(Boolean) || "", alt: "",
        fallback: icon(ROLE_ICON[x.kind] || SUB_ICON[p?.subcategory] || categoryIcon[p?.group] || "map-pin", 20) })),
      h("span", { className: "ai-name" },
        btn(x.name, () => this.props.open(x.id), "textlink", { "aria-label": x.order + ". " + x.name }),
        h("small", null, [x.area && regionName(String(x.area)), t(kindName(p)), !role && time].filter(Boolean).join(" · "))),
      role && h("span", { className: "ai-role" }, [t(role), time].filter(Boolean).join(" ")),
      editable && btn(icon("x", 16), () => this.send(null, x.order + "번 빼줘", { shown: remove, stay: true }), "ai-remove", { "aria-label": remove, title: remove }));
  }
  async send(e, provided, opts = {}) {
    e?.preventDefault();
    const q = String(provided || this.state.q).trim();
    if (!q || this.state.busy) return;
    const { shown, stay, ...asked } = opts;
    // 누른 질문 버튼은 곧 사라진다. 초점을 창에 남긴다.
    const box = this.windowRef.current, focused = document.activeElement;
    if (box?.contains(focused) && focused.tagName !== "INPUT") box.focus({ preventScroll: true });
    // "더 없어?"는 앞에서 물은 내 주변을 그대로 다시 찾는다.
    const before = this.state.context.asked, about = before?.near && asksMore(q, before.q) ? before.q : q;
    const wantsNearby = /내\s*주변|현재\s*위치|가까운|이\s*(?:장소|곳|공방)\s*(?:근처|주변)|\bnear\s*me\b|nearby|近く|周辺|\d+(?:\.\d+)?\s*km\s*(?:이내|반경)/i.test(about);
    const origin = wantsNearby ? currentLocation() : null;
    const aroundPlace=wantsNearby&&/이\s*(?:장소|곳|공방)|(?:공방|장소)\s*(?:근처|주변)/.test(about)&&! /내\s*주변|현재\s*위치/.test(about)&&this.props.detail;
    const radius=Number(about.match(/(\d+(?:\.\d+)?)\s*km/i)?.[1]||10);
    const context = {
      ...this.state.context,
      ...(this.props.detail ? { placeId: this.props.detail.id } : {}),
      ...opts.context,
      // 되물은 뒤에 직접 친 답은 앞의 부탁과 함께 보낸다. 서버가 답으로 읽을 수 있을 때만 붙인다.
      ...(!provided && this.state.messages.at(-1)?.plan?.ask?.region !== undefined ? { trip: this.state.messages.at(-1).plan.q } : {}),
      // 마지막으로 보여 준 것이 일정 초안이면 함께 보낸다. "3번 빼줘"처럼 초안을 고치는 말을 서버가 읽는다.
      ...draftOf(this.state.messages),
    };
    this.settle();
    // 빼기 버튼을 눌렀으면 보던 자리에 둔다. 목록이 그 자리에서 바뀐다.
    if (stay) this.follow.away = true;
    else this.follow.reset();
    this.controller = new AbortController();
    this.setState((s) => ({
      q: "",
      busy: true,
      messages: [
        ...s.messages,
        { role: "user", text: shown || q, ask: q, opts: asked },
        { role: "bot", text: "", items: [], booking: {}, noPlace: wantsNearby && !aroundPlace && !origin },
      ],
    }));
    try {
      const r = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept:"text/event-stream", ...shownMember() },
        body: JSON.stringify({
          q,
          lang: this.props.lang,
          context,
          tags: opts.tags || [],
          hidden: this.props.hidden || [],
          region: opts.region,
          category: opts.category,
          visit: opts.visit,
          ...(wantsNearby?{nearby:{origin:aroundPlace?{lat:aroundPlace.lat,lng:aroundPlace.lng}:origin,km:Math.max(.1,Math.min(50,radius)),exclude:aroundPlace?.id}}:{}),
        }),
        signal: this.controller.signal,
      });
      if (!r.ok) throw Error((await r.json()).error || "응답을 불러오지 못했어요.");
      const reader = r.body.getReader(),
        decoder = new TextDecoder();
      let buf = "";
      const consume = (line) => {
        if (!line.trim()) return;
        const a = JSON.parse(line.replace(/^data: /,""));
        if (a.care) this.patchLast({ care: a.care });
        if (a.type === "resources" && a.talk) this.patchLast({ talk: a.talk });
        else if (a.type === "resources") {
          const only = a.items.length === 1 ? a.items[0] : null;
          const slot = /(?:\d{1,2}:\d{2}|\d{1,2}\s*시)/.test(q)
            ? only?.slots?.find(
                (s) =>
                  s.time === a.booking.time &&
                  s.remaining >= a.booking.quantity,
              )
            : null;
          const confirmation =
            slot && only.offer
              ? {
                  id: only.id,
                  name: only.name,
                  date: a.booking.date,
                  time: slot.time,
                  qty: a.booking.quantity,
                  price:
                    only.offer.unitPrice *
                    (only.offer.type === "exclusive" ? 1 : a.booking.quantity),
                }
              : null;
          // 말로 고친 일정은 새로 붙이지 않고 보여 준 초안을 그 자리에서 바꾼다. 답에는 무엇을 했는지만 남긴다.
          const edits = a.plan?.edited && a.plan.stops?.length > 0 && shownDraft(this.state.messages);
          if (edits) this.setState((s) => {
            const shownPlan = shownDraft(s.messages), at = s.messages.findIndex((m) => m.plan === shownPlan);
            return { messages: s.messages.map((m, i) => i === at ? { ...m, plan: a.plan }
              : i === s.messages.length - 1 ? { ...m, items: [], plan: null, booking: a.booking, edit: { back: !!a.plan.back } } : m) };
          });
          else this.patchLast({
            items: a.items,
            plan: a.plan,
            booking: a.booking,
            asked: a.asked,
            confirmation,
          });
          this.setState({
            context: {
              ...a.booking,
              placeId: a.items.length === 1 ? a.items[0].id : null,
              asked: a.asked,
            },
          });
          this.reveal(a.items);
        } else if (a.type === "invalidated") {
          this.settle();
          this.patchLast({ text: a.text, items: [], failed: true });
        } else if (a.type === "fallback") this.patchLast({ text: a.text });
        else if (a.text) this.patchLast((m) => ({ text: m.text + a.text }));
      };
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop();
        lines.forEach(consume);
      }
      buf += decoder.decode();
      if (buf.trim()) consume(buf);
    } catch (err) {
      this.patchLast((m) => err.name === "AbortError"
        ? { stopped: true, text: m.text || t("답변을 멈췄어요.") }
        : { failed: true, text: m.text + "\n" + t("응답을 불러오지 못했어요.") });
    } finally {
      this.setState({ busy: false });
    }
  }
  dateAsks = latest();
  async checkDate(i, id, date) {
    if (!date) return;
    const current = this.dateAsks(i + " " + id);
    try {
      const r = await api(
        "booking/availability?id=" + encodeURIComponent(id) + "&date=" + date,
      );
      if (!current()) return;
      this.setState((s) => ({
        messages: s.messages.map((m, j) =>
          i !== j
            ? m
            : {
                ...m,
                items: m.items.map((p) =>
                  p.id !== id
                    ? p
                    : { ...p, offer: r.offer, slots: r.slots, date },
                ),
              },
        ),
      }));
    } catch (e) {
      if (current()) this.setState((s) => ({
        messages: s.messages.map((m, j) =>
          i !== j ? m : { ...m, error: e.message },
        ),
      }));
    }
  }
  pick(i, item, date, time, qty) {
    this.settle();
    this.follow.reset();
    this.setState((s) => ({
      context: { placeId: item.id, date, time, quantity: qty },
      messages: [
        ...s.messages,
        {
          role: "user",
          text: t(`${date} ${time} · ${qty}명 예약하고 싶어요.`),
        },
        {
          role: "bot",
          text: "예약 정보를 확인해 주세요. 실제 결제가 아닌 시연입니다.",
          confirmation: {
            id: item.id,
            name: item.name,
            date,
            time,
            qty,
            price:
              item.offer.unitPrice *
              (item.offer.type === "exclusive" ? 1 : qty),
          },
        },
      ],
    }));
  }
  card(item, m, i) {
    const current = this.props.items?.find((x) => x.id === item.id);
    if (this.props.items && !current) return null;
    if (current)
      item = {
        ...item,
        ...current,
        cover: current.cover, image: current.image, photos: current.photos, gallery: current.gallery, hideCraftArt: current.hideCraftArt,
        offer: current.priceUnit
          ? { ...item.offer, type: current.priceUnit, unitPrice: current.price }
          : null,
      };
    const date = item.date || m.booking?.date || "",
      qty = m.booking?.quantity || 1;
    return h(
      "article",
      { className: "ai-resource", key: item.id },
      h(
        "a",
        {
          href: "/place/" + encodeURIComponent(item.id),
          className: "ai-resource-link",
          onClick: (e) => {
            if (e.ctrlKey || e.metaKey || e.shiftKey) return;
            e.preventDefault();
            this.props.open(item.id, date || null);
          },
        },
        photo(item),
        h(
          "div",
          null,
          h("strong", null, item.name),
          rating(item.rating),
          h(
            "small",
            { className: "block" },
            item.region +
              " · " +
              (item.group || item.category) +
              (item.demo ? " · 시연" : "")+(item.distanceMeters!=null?" · 직선 "+distanceText(item.distanceMeters):""),
          ),
          !item.offer &&
            item.displayPrice != null &&
            h("p", null, money(item.displayPrice)),
          item.offer &&
            h(
              "p",
              null,
              (item.offer.type === "exclusive" ? "팀당 " : "1인 ") +
                money(item.offer.unitPrice),
            ),
          h(
            "small",
            null,
            (item.matchedTags?.length ? item.matchedTags : item.tags)
              ?.slice(0, 3)
              .join(" · "),
          ),
          h("span", { className: "ai-link" }, "상세 보기"),
        ),
      ),
      item.offer &&
        h(
          "div",
          { className: "ai-availability" },
          h(
            "label",
            null,
            "방문 날짜 ",
            h("input", {
              type: "date",
              min: today(),
              value: date,
              onChange: (e) => this.checkDate(i, item.id, e.target.value),
            }),
          ),
          date &&
            h(
              "div",
              { className: "slot-grid" },
              ...item.slots.map((s) =>
                btn(
                  [
                    h("strong", null, s.time),
                    h(
                      "small",
                      null,
                      s.remaining
                        ? s.remaining +
                            (item.offer.type === "exclusive"
                              ? "팀 남음"
                              : "자리 남음")
                        : "마감",
                    ),
                  ],
                  () => this.pick(i, item, date, s.time, qty),
                  "slot",
                  {
                    key: s.time,
                    disabled: this.state.busy || s.remaining < qty,
                  },
                ),
              ),
            ),
          date &&
            !item.slots.length &&
            h("small", null, "조회 가능한 회차 없음"),
          !date && h("small", null, "날짜 선택 후 잔여 정원을 확인하세요."),
        ),
    );
  }
  // 라니의 말과 이어서 물을 버튼. 찾는 동안에는 말만 한다.
  talk() {
    const { messages, fresh } = this.state;
    const busy = this.state.busy || fresh !== -1; // 카드가 다 나올 때까지는 찾는 중으로 보인다.
    const { say, actions } = raniTalk(messages, busy, this.props);
    return h("div", { key: "rani", className: "rani-talk" },
      h(Rani, { mood: raniMood(messages, busy), turn: messages.length }),
      h("div", { className: "rani-say" },
        h("p", { role: "status" }, say),
        !!actions.length && h("div", { className: "rani-next drop" }, h("div", null,
          ...actions.map((a) => btn(a.label, () => a.locate ? this.askPlace() : this.send(null, a.ask, { ...a.opts, shown: a.shown || a.label }), "btn", { key: a.label })),
        )),
      ),
    );
  }
  askPlace() {
    const box = this.bodyRef.current?.querySelector(".ai45-location");
    if (!box) return;
    box.open = true;
    box.scrollIntoView({ block: "nearest" });
    box.querySelector("summary").focus({ preventScroll: true });
  }
  render() {
    const s = this.state,
      p = this.props;
    if (!p.visible) return null;
    const custom =
        p.registry?.questions?.filter((q) => q.lang === p.lang) || [],
      questions = p.registry
        ? custom.map((q) => [q.category, q.text])
        : baseQuestions[p.lang] || baseQuestions.ko;
    const contextual = p.detail
      ? [
          ["현재 콘텐츠", p.detail.name + "에 대해 알려줘."],
          ...(p.booking ? [["예약", "이 장소에서 예약 가능한 시간을 알려줘."]] : []),
        ]
      : [];
    return h(
      "div",
      {
        ref: this.setWindowRef,
        // 창 안의 글이나 빈 곳을 눌러도 초점이 창에 남아 Esc가 이 창을 닫는다.
        tabIndex: -1,
        className:
          "chat on ai-window" + (p.detail ? " ai-left" : ""),
        style: this.place(),
      },
      h(
        "div",
        { className: "chat-head row between", ref: this.setHeadRef },
        h(
          "div",
          { className: "rani-title" },
          raniFace(),
          h("div", null,
            h("strong", null, "라니"),
            h("small", { className: "block" }, "여행 도우미"),
          ),
        ),
        row(
          btn("−", p.fold, "iconbtn", { "aria-label": "도우미 접기" }),
          btn("✕", p.close, "iconbtn", { "aria-label": "닫기" }),
        ),
      ),
      h(
        "div",
        { key: "body", className: "chat-body", ref: this.setBodyRef, onScroll: (e) => this.follow.scrolled(e.currentTarget),
          onTouchStart: (e) => this.follow.touch(e.currentTarget), onTouchEnd: (e) => this.follow.release(e.currentTarget), onTouchCancel: (e) => this.follow.release(e.currentTarget),
          onWheel: (e) => e.deltaY < 0 && this.follow.wheel(e.currentTarget) },
        h("details",{className:"ai45-location"},h("summary",null,"주변 장소 추천 · 위치 설정"),h(LocationControl),h("small",null,"예: 내 주변 5km 이내 도자기 공방 추천해줘.")),
        !s.messages.length &&
          h(
            "section",
            { className: "ai-welcome" },
            h("div", { className: "rani-hello" },
              h(Rani, { mood: "hello" }),
              h("div", { className: "rani-say" },
                h("h2", null, h("span", null, "안녕하세요, 나들이 길잡이 라니예요."), h("span", null, "어디로 떠나 볼까요?")),
                h("p", null, t(p.booking ? "지역과 날짜, 인원을 함께 알려주시면 예약 가능한 시간을 찾기 쉬워요." : "지역과 좋아하는 것을 알려주시면 갈 만한 곳을 찾아드려요.")),
              ),
            ),
            h(
              "div",
              { className: "ai-questions" },
              ...[...contextual, ...questions].slice(0, 8).map(([cat, q]) =>
                h(
                  "button",
                  {
                    key: q,
                    type: "button",
                    onClick: () => this.send(null, q),
                    className: "ai-question",
                  },
                  h("small", null, cat),
                  h("strong", null, q),
                ),
              ),
            ),
          ),
        ...s.messages.map((m, i) =>
          // 찾는 중이라는 말은 라니가 한다.
          !(s.busy && i === s.messages.length - 1 && !m.text && !m.items?.length) && h(
            "div",
            { key: i, className: "msg " + (m.role === "user" ? "user" : "") },
            // 힘들다는 말과 여행 질문을 함께 했으면 도움받을 곳을 결과 위에 한 줄로 알린다.
            m.care && h("p", { className: "ai-care" }, m.care),
            m.role === "user"
              ? h("span", { translate: "no" }, m.text)
              : m.text || (!m.items?.length ? "답변 준비 중…" : ""),
            // 한 곳도 넣지 못했어도 식당이나 숙소를 못 넣은 이유는 보여 준다.
            !m.plan?.stops?.length && (m.plan?.notices || []).flat().length > 0 &&
              h("section", { className: "ai-confirm" },
                h("strong", null, draftTitle(m.plan)),
                ...noticeLines(m.plan.notices)),
            m.plan?.stops?.length > 0 &&
              m.plan.stops.every((stop) =>
                this.props.items?.some((x) => x.id === stop.id),
              ) &&
              h(
                "section",
                { className: "ai-confirm" },
                h("div", { className: "ai-head" },
                  h("strong", null, draftTitle(m.plan)),
                  // 출발 시간을 바꾸면 아래 시각을 한꺼번에 다시 계산한다. 장소마다 정하는 것은 일정 화면에서 한다.
                  h("label", { className: "ai-depart" }, t("출발 시간"),
                    h("select", { value: m.departure || DEPARTURE, onChange: (e) => this.setDeparture(i, e.target.value) },
                      ...DEPARTURES.map((x) => h("option", { key: x, value: x }, x))))),
                ...m.plan.stops.flatMap((x, n, all) => [
                  // 여러 날이면 날이 바뀌는 자리에 일차를 적는다.
                  x.day && all.at(-1).day > 1 && x.day !== all[n - 1]?.day && h("small", { key: "day" + x.day, className: "ai-day ai-dayhead" }, t(x.day + "일차")),
                  // 이름 오른쪽에 분류를 적는다. 식당과 숙소는 점심, 저녁, 숙소로 적어 구경하는 곳과 구분한다.
                  // 지금 고칠 수 있는 초안에는 줄마다 빼기 버튼을 둔다. 누르면 "3번 빼줘"라고 말한 것과 같다.
                  this.stop(x, m.plan === shownDraft(s.messages) && !s.busy, this.timesOf(m).get(x.order)),
                ]),
                // 식당이나 숙소를 넣지 못한 날과 이유.
                ...noticeLines(m.plan.notices),
                // 고른 출발 시간으로는 점심이나 저녁이 식사 시간대를 벗어날 때만 알린다.
                this.clockOf(m).offMeal && h("small", { className: "ai-day" }, t("식사 시간대를 벗어난 곳이 있어요.")),
                // 영업시간과 휴무일을 모르는 곳이 있을 수 있어 한 번 안내한다.
                h("small", null, t("시각은 어림한 값이에요.") + " " + t("영업시간과 휴무일은 방문 전에 확인해 주세요.")),
                btn(
                  "일정 계획",
                  () => this.props.useDraft({ ...m.plan, departure: m.departure || DEPARTURE }, m.booking),
                  "btn primary",
                ),
              ),
            ...(m.items || []).map((p) => this.card(p, m, i)).filter(Boolean).map((card, n) =>
              h("div", { key: card.key, className: "ai-drop" + (s.fresh === i ? " drop" : ""), style: s.fresh === i ? { animationDelay: n * STEP_MS + "ms" } : null }, h("div", null, card))),
            m.error && h("small", { role: "alert" }, m.error),
            m.confirmation &&
              this.props.items?.some(
                (x) =>
                  x.id === m.confirmation.id &&
                  x.priceUnit &&
                  x.price *
                    (x.priceUnit === "exclusive" ? 1 : m.confirmation.qty) ===
                    m.confirmation.price,
              ) &&
              h(
                "div",
                { className: "ai-confirm" },
                h("strong", null, m.confirmation.name),
                h(
                  "p",
                  null,
                  m.confirmation.date +
                    " · " +
                    m.confirmation.time +
                    " · " +
                    m.confirmation.qty +
                    "명",
                ),
                h("strong", null, "예상 금액 " + money(m.confirmation.price)),
                btn(
                  "예약 정보 확인 및 가상 결제",
                  () =>
                    p.book(
                      m.confirmation.id,
                      m.confirmation.date,
                      m.confirmation.time,
                      m.confirmation.qty,
                    ),
                  "btn primary",
                ),
              ),
          ),
        ),
        !!s.messages.length && this.talk(),
        !p.user && !s.messages.at(-1)?.care && s.messages.at(-1)?.talk !== "care" &&
          s.messages.some(
            (m, i) => i !== s.fresh && m.role === "bot" && (m.text || m.items?.length),
          ) &&
          h("div", { className: "ai-login drop" }, h("div", null, h(
            "div",
            { className: "ai-login-note" },
            h(
              "span",
              null,
              "로그인하고 내 취향을 저장하면 다음 여행에도 활용할 수 있어요.",
            ),
            btn("로그인 / 회원가입", p.login, "btn"),
          ))),
      ),
      h(
        "form",
        {
          key: "form",
          className: "chat-form",
          onSubmit: (e) => this.send(e),
        },
        h("input", {
          value: s.q,
          onChange: (e) => this.setState({ q: e.target.value }),
          placeholder: "예) 내일 경주 도자기 체험 2명",
          maxLength: 1000,
        }),
        s.busy
          ? btn("중지", () => this.controller.abort())
          : h(
              "button",
              {
                className: "btn primary",
                type: "submit",
                disabled: !s.q.trim(),
              },
              "전송",
            ),
      ),
    );
  }
}

import { rating } from "./reviews.js";

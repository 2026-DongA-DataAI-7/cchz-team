import {point,distance,distanceText,eligible} from "../shared/geo.js";
import {picturedApart} from "../shared/placePolicy.js";
import { memoLast } from "../shared/memo.js";
import { koreanDate, todayInKorea } from "../shared/koreanDate.js";
import { NearbyPanel, nearbyRows, currentLocation } from "./nearby.js";
import { h, C, btn, api, local, store, icon, versionOf } from "../shared/ui.js";
import { scope, recentKey, allowed } from "../shared/consent.js";
export { scope, recentKey };
import { picture } from "./booking/summary.js";
import { rating } from "./reviews.js";
import { money, t } from "../shared/locale.js";
import { Rail } from "./rail.js";
// Times are kept only for the ids that recommendations still read.
export const timesFor = (times, ids) =>
  Object.fromEntries(ids.filter((id) => times[id]).map((id) => [id, times[id]]));
export function visited(user, recent, id) {
  if (!allowed(user)) return [];
  const next = [id, ...recent.filter((x) => x !== id)].slice(0, 20),
    key = "seenAt:" + scope(user);
  store(recentKey(user), next);
  store(key, timesFor({ ...local(key, {}), [id]: new Date().toISOString() }, next));
  return next;
}
export function searched(user, tags) {
  if (!allowed(user)) return;
  const key = "searches:" + scope(user),
    when = "searchAt:" + scope(user),
    now = new Date().toISOString(),
    next = [...new Set([...tags, ...local(key, [])])].slice(0, 20);
  store(when, timesFor({ ...local(when, {}), ...Object.fromEntries(tags.map((t) => [t, now])) }, next));
  store(key, next);
}
const TTL = 600000;
const koreanDay = (time) => {
  const ms = Date.parse(time);
  return Number.isFinite(ms) ? koreanDate(ms) : "";
};
// One saved result per tab. Ten minutes is how long it stays usable, not a refresh timer.
const usable = (saved, signature) => {
  const age = Date.now() - saved?.at;
  return saved?.signature === signature && age >= 0 && age < TTL;
};
const readFeed = () => {
  try { return JSON.parse(sessionStorage.getItem("nadeuri-v1:feed")); } catch { return null; }
};
const saveFeed = (value) => {
  try { sessionStorage.setItem("nadeuri-v1:feed", JSON.stringify(value)); } catch {}
};
// 보고 있는 추천은 새로고침하거나 발견을 다시 누를 때만 바꾼다. 빠른 보기, 찜, 뒤로 가기로는 바꾸지 않는다.
// 그때도 달라진 것이 없으면 저장한 추천을 다시 쓴다.
let fresh = globalThis.performance?.getEntriesByType?.("navigation")?.[0]?.type !== "back_forward";
export const renewFeed = () => { fresh = true; };
const latestCounts = (counts) => Object.fromEntries(Object.entries(counts).slice(-200));
export function Strip({ title, rows, favs, favorite, remember, open, variants, related = false }) {
  if (!rows.length) return null;
  return h(
    "section",
    { className: related ? "strip4 related462" : "strip4" },
    h("h2", null, title),
    h(
      Rail,
      { className: "film4" },
      rows.map((p) =>
        h(
          "article",
          { key: p.id, "data-place": p.id },
          h(
            "a",
            { href: "/place/" + p.id, onClick: remember },
            variants?.get(p.id) || picture(p),
            h("small", null, p.region, " · ", p.group || p.category),
            h("strong", null, p.name),
            p.distanceMeters != null && h("span", { className: "away45" }, distanceText(p.distanceMeters)),
            !related && rating(p.rating),
            h(
              "div",
              { className: "price4" },
              p.price != null
                ? money(p.price)
                : p.displayPrice != null
                  ? money(p.displayPrice)
                  : p.visit === "예약"
                    ? "사전 예약 필요"
                    : p.visit,
            ),
            !related && h(
              "small",
              null,
              (p.displayTags ?? (p.matchedTags?.length ? p.matchedTags : p.tags || []))
                .slice(0, 2)
                .map((v) => "#" + t(v))
                .join(" "),
            ),
          ),
          open && btn(t("빠른 보기"),()=>open(p.id),"trip-link"),
          btn(icon("heart"), () => favorite(p.id), "save4", {
            "aria-label": favs.includes(p.id) ? "찜 해제" : "찜하기",
            "aria-pressed": favs.includes(p.id),
          }),
        ),
      ),
    ),
  );
}
export class Feed extends C {
  state = { filter:{origin:currentLocation(),km:10} };
  // 위치나 반경이 바뀌면 앞의 추천은 반경에 맞지 않는다. 지우고 새로 받는다.
  filterChange=patch=>{
    const old=this.state.filter,filter={...old,...patch},at=x=>x.origin?JSON.stringify([point(x.origin),x.km]):"";
    if(at(old)===at(filter))return this.setState({filter});
    this.setState({filter,sections:null,plan:null,error:""},()=>this.load());
  };
  shownFor = memoLast((items, hidden) => { const off = new Set(hidden); return items.filter((p) => !off.has(p.id) && eligible(p)); });
  nearbyFor = memoLast((items, filter, prefs, favs) => point(filter.origin) ? picturedApart(nearbyRows(items, { ...filter, sort: "distance" }, prefs, favs), { of: (x) => x.p }) : null);
  seq = 0;
  failed = false;
  componentDidMount() {
    this.watch = new IntersectionObserver(
      (entries) => {
        if (!this.props.s.prefs?.enabled) return;
        const key = "impressions:" + scope(this.props.s.user),
          counts = local(key, {});
        for (const e of entries)
          if (e.isIntersecting) {
            const id = e.target.dataset.place;
            const n = counts[id] || 0;
            // Reinsert so the most recently shown places survive the limit.
            delete counts[id];
            counts[id] = n + 1;
            this.watch.unobserve(e.target);
          }
        store(key, latestCounts(counts));
      },
      { threshold: 0.6 },
    );
    window.addEventListener("pageshow", this.resume);
    document.addEventListener("visibilitychange", this.resume);
    this.load();
  }
  // Coming back to the page is a use, so the saved result is checked then. Nothing runs in between.
  resume = () => {
    if (!document.hidden && !this.props.s.detail) this.load();
  };
  componentWillUnmount() {
    this.watch?.disconnect();
    window.removeEventListener("pageshow", this.resume);
    document.removeEventListener("visibilitychange", this.resume);
    this.seq++;
  }
  componentDidUpdate({ s: old }) {
    const { s } = this.props;
    this.trackCards();
    // A list made from personal records does not outlive the consent, even when the next request fails.
    if(old.prefs?.enabled&&!s.prefs?.enabled){
      this.seq++;
      this.last=null;
      this.setState({sections:null,plan:null});
    }
    const changed=[
        "items",
        "recent",
        "favs",
        "prefs",
        "tags",
        "region",
        "category",
        "visit",
        "hidden",
      ].some((k) => old[k] !== s[k]);
    // load() decides whether a change is worth a new list.
    if((fresh || changed || (old.detail && !s.detail)) && !s.detail)this.load();
  }
  trackCards(){
    this.root?.querySelectorAll("article[data-place]").forEach((el) => {
      if (!el.dataset.tracked) {
        el.dataset.tracked = "true";
        this.watch?.observe(el);
      }
    });
  }
  async load(force = false) {
    const { s } = this.props,
      id = scope(s.user),
      key = "journey-" + id,
      enabled = !!s.prefs.enabled,
      center = point(this.state.filter.origin), near = center ? { ...center, km: this.state.filter.km } : undefined,
      searches = enabled ? local("searches:" + id, []) : [];
    const input = {
        tags: enabled ? s.prefs.tags : [],
        enabled,
        region: s.region,
        category: s.category,
        visit: s.visit,
        near,
        // The server reads a member's favorites and hidden places from storage.
        hidden: s.user ? undefined : s.hidden,
        ...(enabled && {
          favs: s.user ? undefined : s.favs,
          recent: s.recent,
          planned: [...new Set([local(key, {}), ...local(key + "-saved", [])].flatMap(
            (p) => p?.days?.flat() || [],
          ))].slice(0, 200),
          searches,
        }),
      },
      seenAt = enabled ? timesFor(local("seenAt:" + id, {}), s.recent) : {},
      searchAt = timesFor(local("searchAt:" + id, {}), searches),
      // A visit on another day changes the weight even when the order stays the same.
      days = (times) => Object.entries(times).map(([k, v]) => [k, koreanDay(v)]),
      // 본 기록과 찜이 달라져도 그대로인 값. 이 값이 바뀌면 보던 추천도 맞지 않는다.
      steady = JSON.stringify([id, enabled, input.tags, s.region, s.category, s.visit, near, koreanDay(new Date().toISOString())]),
      signature = JSON.stringify([id, input, enabled && s.favs, s.hidden, days(seenAt), days(searchAt),
        versionOf(s.items), s.meta?.tagRegistry?.revision, s.meta?.tagRegistry?.contentVersion, koreanDay(new Date().toISOString()), local("feedVersion", 0)]);
    if (!force) {
      const keeps = (saved) => fresh || this.failed ? usable(saved, signature) : saved?.steady === steady;
      if (keeps(this.last)) return void (fresh = false);
      const saved = readFeed();
      if (keeps(saved) && Array.isArray(saved.sections)) {
        fresh = this.failed = false;
        this.last = saved;
        this.seq++;
        const { sections, plan } = saved;
        return this.setState({ sections, plan, error: "" });
      }
    }
    fresh = this.failed = false;
    const last = (this.last = { signature, steady, at: Date.now() });
    const n = ++this.seq;
    try {
      const { sections, plan } = await api("feed", {
        ...input,
        summary: true,
        ...(enabled && { seenAt, searchAt, impressions: latestCounts(local("impressions:" + id, {})) }),
      });
      if (n === this.seq) {
        // 위치로 고른 추천은 브라우저에 저장하지 않는다. 이 화면의 메모리에만 둔다.
        if (!near) saveFeed({ ...last, sections, plan });
        this.setState({ sections, plan, error: "" }, () => {
          window.dispatchEvent(new Event("inbox-change"));
        });
      }
    } catch (e) {
      if (n === this.seq) {
        // 화면을 다시 그렸다는 이유로는 다시 묻지 않는다. 다시 시도, 조건 변경, 화면 복귀 때 새로 받는다.
        this.last = null;
        this.failed = true;
        this.setState({ error: e.message });
      }
    }
  }
  render() {
    const { s, settings, plan: openPlan } = this.props,
      {filter} = this.state, hidden=new Set(s.hidden);
    // Filter the full catalogue before any editorial limits. Coordinates stay in memory.
    const items=this.shownFor(s.items,s.hidden,todayInKorea());
    const concealed=s.items.filter(p=>hidden.has(p.id));
    const nearby=this.nearbyFor(items,filter,s.prefs,s.favs,todayInKorea());
    const {sections,plan,error}=this.state;
    const index = new Map(items.map(p=>[p.id,nearby?{...p,distanceMeters:distance(filter.origin,p)}:p])),
      // One missing stop breaks the order and the times, so the whole draft waits for the next answer.
      showPlan = plan?.stops?.length > 0 && plan.stops.every(x => index.has(x.id));
    const nearIds = new Set(nearby?.map(x=>x.p.id));
    const tags = s.prefs.enabled ? s.prefs.tags : [];
    // 취향을 골랐는데 반경 안에 맞는 곳이 거의 없으면 알린다.
    const sparse = nearby?.length > 0 && tags.length > 0 && sections?.length > 0 &&
      items.filter(p=>p.tags?.some(x=>tags.includes(x))&&nearIds.has(p.id)).length < 3;
    const assets = new Set(),
      variants = new Map();
    for (const id of sections?.flatMap((x) => x.ids) || []) {
      const p = index.get(id);
      if (!p || p.cover || p.photos?.length) continue;
      const src =
        p.gallery?.[0] || (p.image ? "/assets/" + p.image + ".jpg" : null);
      if (!src) continue;
      if (assets.has(src)) {
        const other = p.gallery?.find((x) => !assets.has(x));
        if (other) {
          variants.set(id, picture({ ...p, gallery: [other] }));
          assets.add(other);
        } else {
          const seed = [...id].reduce(
            (a, c) => (a * 31 + c.codePointAt(0)) % 360,
            0,
          );
          variants.set(
            id,
            h(
              "div",
              { className: "photo doodle41", style: { "--hue": String(seed) } },
              icon(
                p.group === "숙소"
                  ? "home"
                  : p.group === "관광지"
                    ? "compass"
                    : p.group === "스토어"
                      ? "bag"
                      : "palette",
              ),
              h("span", null, p.region, " · ", p.subcategory||p.group||p.category),
            ),
          );
        }
      } else assets.add(src);
    }
    return h(
      "section",
      { className: "feed4", ref: (el) => (this.root = el) },
      h(
        "div",
        { className: "zoneHead" },
        h("h1", null, "취향 Zone"),
        h(
          "div",
          { className: "chips41" },
          ...tags.map((x) => h("span", { key: x }, "#" + t(x))),
        ),
        btn("취향 설정", settings, "btn"),
      ),
      concealed.length>0&&h("details",{className:"hidden49"},
        h("summary",null,"숨긴 장소"," ",concealed.length),
        h("ul",null,...concealed.map(p=>h("li",{key:p.id},
          h("span",null,p.name,h("small",null,p.region," · ",p.group||p.category)),
          btn("추천에 다시 표시",()=>this.props.hide(p.id,false),"textlink")))),
        btn("숨김 초기화",this.props.showAll,"textlink"),
      ),
      h(NearbyPanel,{slim:true,title:t("내 주변에서 발견하는 취향"),items,prefs:s.prefs,favs:s.favs,taste:true,open:this.props.open,filter,rows:nearby||[],onFilter:this.filterChange}),
      error && h(
        "p",
        { className: "notice" },
        error,
        btn("다시 시도", () => this.load(true)),
      ),
      sparse&&h("p",{className:"notice"},t("이 반경에는 취향과 맞는 곳이 적어요. 반경을 넓혀 보세요.")),
      !sections
          ? error ? null : h("div", { className: "skeleton" })
          : !sections.length
            ? nearby && !nearby.length ? null : h(
                "p",
                { className: "empty" },
                nearby ? "이 반경에는 추천할 곳이 없어요. 반경을 넓혀 보세요." : "선택한 취향과 맞는 장소가 아직 없어요.",
              )
            : sections.map(({ title, ids }) =>
                h(Strip, {
                  ...this.props,
                  key: nearby?title+" "+filter.km:title,
                  title,
                  variants,
                  rows: ids.map((id) => index.get(id)).filter(Boolean),
                  favs: s.favs,
                }),
              ),
      showPlan &&
        h(
          "section",
          { className: "draft41" },
          h("h2", null, "취향을 따라 떠나는 여행 플랜"),
          h(
            "small",
            null,
            plan.date,
            " · ",
            plan.region,
            " · ",
            plan.duration,
            " · ",
            "추천 일정 초안",
          ),
          h(
            "div",
            null,
            ...plan.stops.map((x) =>
              h(
                "a",
                { href: "/place/" + x.id, key: x.id },
                x.name,
                x.time &&
                  h(
                    "small",
                    null,
                    x.time,
                    " · ",
                    x.confirmed ? "예약 확정" : "가능 회차",
                  ),
              ),
            ),
          ),
          btn("일정에 담기", () => openPlan(plan, plan), "btn primary"),
        ),
    );
  }
}

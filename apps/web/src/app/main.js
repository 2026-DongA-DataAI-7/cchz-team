import { canonical } from "../shared/categories.js";
import { sameSession, api, h, btn, icon, local, categoryIcon } from "../shared/ui.js";
import { setLocale, t, setTagTranslations } from "../shared/locale.js";
import { CLOSED, allowPlans } from "../shared/planStore.js";
import { consent, recents, effective, follow } from "../shared/consent.js";
import { Sidebar } from "../features/search/sidebar.js";
import { askSearch } from "../features/search/ask.js";
import { dialog } from "../shared/dialog.js";
import { searchScope, defaults, edit } from "../features/search/model.js";
import { addPlace, acceptDraft } from "../features/planner.js";
import { Policies } from "../features/terms.js";
import { Rail } from "../features/rail.js";
import { loginDestination } from "../features/account.js";
import { Card } from "../features/cards.js";
import { Assistant } from "../features/assistant.js";
import { Toast, showToast } from "../shared/toast.js";
import { scope, visited, searched, renewFeed } from "../features/feed.js";
import { MemberApp } from "./memberApp.js";
import { remember, restore, openFromAddress } from "./history.js";
import { watchCatalogue, refreshTags } from "./catalogueWatch.js";
import { firstStep, mapStep } from "./exploreSteps.js";
import { keepArea } from "../features/region/area.js";
import { topBar } from "./topBar.js";
import { takesBooking } from "../shared/placePolicy.js";
import { pageBody } from "./pages.js";
import { heldDraft, ownDraft, holdDraft, dropDraft, takeDraft, openDrafts } from "./heldDraft.js";
import { placeDrawer } from "./placeDrawer.js";
import { miniPanel } from "./miniPanel.js";
import { escapeTarget } from "./escapeKey.js";
import { AssistantButton } from "./assistantButton.js";
import { BackToTop } from "./backToTop.js";
import { ConsentPrompt, mergePrompt } from "./memberPrompts.js";
const navs = [
  ["home", "홈", "home"],
  ["taste", "발견", "telescope"],
  ["explore", "여행 탐색", "compass"],
  ["store", "스토어", "shopping-bag"],
  ["map", "지도 탐색", "map-2"],
  ["planner", "일정 계획", "calendar-event"],
  ["scratch", "나들이 지도", "puzzle"],
];

// 화면 이동, 검색, 로그인을 맡는다. 화면은 pages.js, 회원 정보는 memberApp.js, 주소는 history.js에 있다.
class App extends MemberApp {
  constructor(p) {
    super(p);
    this.state = {
      page: "home",
      draft: "",
      sort: "추천순",
      manual: false,
      origin: "explore",
      pickerId: 0,
      items: [],
      meta: null,
      q: "",
      tags: [],
      region: "전체",
      category: "전체",
      visit: "전체",
      results: null,
      busy: false,
      // 여행 탐색에서 고르는 중인 단계. 결과를 보고 있으면 null이다.
      step: null,
      // 탐색 개시를 누른 직후에 잠깐 덮는 장면.
      detail: null,
      user: null,
      favs: local("guest-favorites", []),
      recent: recents(null),
      chat: false,
      // 도우미 창을 접었다. 여는 버튼을 라니 얼굴만 남긴 동그라미로 줄인다.
      chatFolded: false,
      loginForm: "login",
      error: "",
      // 검색이 실패한 이유. 찾아봤는데 없는 것과 구분한다.
      failed: "",
      // 처음에 서비스 데이터를 받지 못한 이유.
      unloaded: "",
      toast: "",
      toastType: "info",
      choosing: {},
      limit: 12,
      expanded: false,
      // 왼쪽 메뉴에서 세부 분류를 접어 둔 분류. 다른 분류를 고르거나 화면을 옮기면 다시 펼친다.
      folded: null,
      checkout: false,
      prefs: effective(local("guest-prefs", { tags: [], enabled: false }), null),
      hidden: local("hidden:guest", []),
      lang: local("lang", "ko"),
      currency: local("currency", "KRW"),
      merge: null,
      authReturn: null,
      accountTab: "overview",
    };
    this.seq = 0;
    this.scrolls = {};
  }
  async componentDidMount() {
    try {
      const same = sameSession();
      const [meta, items, me] = await Promise.all([
        api("status"),
        api("catalogue"),
        api("me"),
      ]);
      // 기다리는 동안 로그인했으면 그 전에 물은 회원 답은 쓰지 않는다.
      if (!same()) me.user = this.state.user;
      follow(me.user);
      this.setState(
        { meta, items, recent: recents(me.user), user: me.user },
        () => {
          // The account may have been withdrawn elsewhere while this answer was on its way.
          this.leaveClosed();
          if (!me.user)
            this.setState((s) => ({
              prefs: { ...s.prefs, tags: this.activeTags(s.prefs.tags) },
            }));
        },
      );
      if (me.user) {
        const data = await this.memberData(me.user);
        if (this.state.user?.id === me.user.id) this.setState(data);
      }
    } catch (e) {
      this.setState({ error: e.message, unloaded: e.message });
    }
    history.scrollRestoration = "manual";
    // Another tab answered the consent question. Follow it without a reload.
    this.consentChanged = (e) => {
      if (e.key === "nadeuri-v1:" + CLOSED) return this.leaveClosed();
      const { user } = this.state;
      if (e.key !== "nadeuri-v1:consent:" + scope(user)) return;
      this.showConsent(user);
    };
    window.addEventListener("storage", this.consentChanged);
    window.addEventListener("pageshow", this.leaveClosed);
    this.openSeq = 0;
    this.back = () => restore(this);
    window.addEventListener("popstate", this.back);
    this.escape = (e) => {
      const target = escapeTarget(e, this.state);
      if (target === "detail") this.close();
      if (target === "chat") this.closeChat(false);
    };
    // 메뉴와 사진 창이 스스로 닫히기 전에 무엇이 떠 있는지 본다.
    window.addEventListener("keydown", this.escape, true);
    openFromAddress(this);
    // 로그인, 가입, 일정 주소로 연 창만 다른 창이 든 초안을 이어받는다.
    openDrafts(location.hash);
    // 담지 못한 채 새로고침했거나 다른 창에서 로그인했으면, 이 창이 들고 있던 초안을 회원으로 이어서 담는다.
    const held = this.state.user && ownDraft();
    if (held) this.usePlan(held.plan, held.booking);
    this.stopWatch = watchCatalogue(this);
  }
  remember(push, url, patch) {
    remember(this, push, url, patch);
  }
  refreshTags() {
    return refreshTags(this);
  }
  showBooking(id, completed = false) {
    if (!completed) this.remember();
    ++this.openSeq;
    ++this.seq;
    const page = completed ? "confirmed" : "reservation";
    this.setState(
      {
        page,
        receiptId: id,
        detail: null,
        checkout: false,
        chat: false,
        busy: false,
        error: "",
        expanded: false,
      },
      () => {
        this.remember(!completed, "/#" + page + "-" + id, { y: 0 });
        window.scrollTo(0, 0);
      },
    );
  }
  beginCheckout() {
    this.remember();
    this.remember(true, "#checkout-" + this.state.detail.place.id, {
      checkout: true,
      drawerY: 0,
    });
    this.setState({ checkout: true, chat: false }, () =>
      document.querySelector(".drawer")?.scrollTo(0, 0),
    );
  }
  componentWillUnmount() {
    this.stopWatch?.();
    this.stopPlans?.();
    window.removeEventListener("storage", this.consentChanged);
    window.removeEventListener("pageshow", this.leaveClosed);
    clearTimeout(this.toastTimer);
    window.removeEventListener("popstate", this.back);
    window.removeEventListener("keydown", this.escape, true);
  }
  // Saving can fail when storage is full or the account was withdrawn elsewhere.
  async addToPlan(p) {
    try {
      return await addPlace(p, this.state.user);
    } catch (e) {
      this.notify(t(e.message), "warn");
      return false;
    }
  }
  // type은 부르는 쪽에서 "info"나 "warn"으로 정한다.
  notify(text, type) {
    showToast(this, text, type);
  }
  showProduct(id,push=true){
    if(push)this.remember();
    ++this.seq;
    ++this.openSeq;
    this.setState({productId:id,page:"store",origin:"store",category:"스토어",expanded:false,detail:null,checkout:false,busy:false},()=>{
      this.remember(push,"/#store"+(id?"-"+encodeURIComponent(id):""),{y:0});
      window.scrollTo(0,0);
    });
  }
  go(p, push = true, accountTab = "overview", supportTicket = null) {
    if(["스토어","굿즈","소장거리"].includes(p))p="store";
    ++this.seq;
    ++this.openSeq;
    if (push) this.remember();
    // Coming back restores the map search. Opening the map from a menu starts fresh.
    if (this.state.page !== "map") this.mapView = null;
    if (this.state.page !== "planner") this.planView = null;
    if (push && p === "taste") renewFeed();
    const old = this.state.page;
    const home = p==="home";
    if(p!=="account"){this.plannerReturn=false;this.shopReturn=null;}
    if(home && old==="home" && !this.state.detail)push=false;
    this.prefReturn=push&&(p==="preferences"||p==="account"&&accountTab==="preferences")&&old!=="preferences"
      ? {route:history.state?.nadeuri}:null;
    this.scrolls[old] = window.scrollY;
    const name = canonical(p), cat = Object.hasOwn(categoryIcon,name) || ["공방", "전통주"].includes(name) ? name : null;
    this.setState(
      {
        busy: false,
        nearbyFilter: null,
        receiptId: null,productId:null,
        supportTicket,
        page: cat ? "explore" : p, mini:null, step:null,
        ...(home?{...defaults(),draft:"",bookable:false,results:null,origin:"explore",
          homeRevision:(this.state.homeRevision||0)+1}:{}),
        chat: false,
        ...(cat || p === "explore" || p === "store" || p === "taste"
          ? {
              ...defaults(),
              category: p==="store"?"스토어":cat || "전체",
              bookable:false,
              draft: "",
              origin: p === "taste" ? "taste" : p==="store"?"store":"explore",
              pickerId: this.state.pickerId + 1,
              results: null,
              ...(cat || p === "explore" ? firstStep(cat || "전체", this.state.items) : {}),
            }
          : p === "map" ? mapStep(this.state.items) : {}),
        detail: null,
        checkout: false,
        error: "",
        limit: 12,
        folded: null,
        expanded: p === "explore" || (!!cat && innerWidth > 700),
        ...(p === "account" ? { accountTab } : {}),
      },
      () => {
        window.scrollTo({
          top:
            home || this.state.page === "explore"
              ? 0
              : this.scrolls[this.state.page] || 0,
          behavior: "auto",
        });
        if(home){
          this.remember(push,"/#home",{y:0});
          const revision=this.state.homeRevision;
          Promise.all([api("status"),api("catalogue")]).then(([meta,items])=>{
            if(this.state.page==="home" && revision===this.state.homeRevision)this.setState({meta,items});
          }).catch(e=>{if(this.state.page==="home" && revision===this.state.homeRevision)this.notify(e.message, "warn");});
        }
        else if (push) this.remember(true, "/#" + encodeURIComponent(p));
        else this.remember();
        if (["search", "explore"].includes(this.state.page) && !this.state.step) this.run(false);
      },
    );
  }
  startRecommendation(patch = {}) {
    const s = { ...this.state, ...patch };
    const q =
      [
        s.region !== "전체" ? s.region : "",
        s.category !== "전체" ? s.category : "",
        ...s.tags,
        s.q,
      ]
        .filter(Boolean)
        .join(" ") || "등록된 전통문화 콘텐츠 추천해 줘";
    this.setState({ chat: true, chatFolded: false }, () =>
      window.dispatchEvent(
        new CustomEvent("nadeuri-recommend", {
          detail: {
            q,
            tags: s.tags,
            region: s.region,
            category: s.category,
            visit: s.visit,
          },
        }),
      ),
    );
    return this.run(true, {
      ...patch,
      origin: "taste",
      expanded: false,
      manual: false,
      draft: s.q,
      sort: "추천순",
    });
  }
  async run(move = true, patch = {}, refresh = false) {
    if (!refresh) ++this.openSeq;
    if (move) this.remember();
    const id = ++this.seq;
    const s = { ...this.state, ...patch };
    // 서버가 뽑아 준 태그를 사용자가 고른 것처럼 다시 보내면 이름이 맞는 곳이 빠진다.
    if (!s.manual) Object.assign(s, s.sent, patch);
    this.setState({
      step: null,
      ...patch,
      busy: !refresh,
      error: "",
      ...(!refresh ? { failed: "" } : {}),
      ...(!refresh ? { limit: 12 } : {}),
      ...(move ? { page: patch.page || "search", ...(!["search","explore"].includes(this.state.page)?{nearbyFilter:null}:{}) } : {}),
    });
    const shown = () => {
      if (!move && !refresh) this.remember();
      if (move) {
        this.remember(true, patch.page==="explore"?"/#explore":"/#search", { y: 0 });
        document
          .getElementById("result-top")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };
    try {
      const r = await askSearch({
        scope:searchScope(move?patch.page||"search":s.page),
        q: s.q,
        manual: s.manual,
        tags: s.tags,
        region: s.region,
        category: s.category,
        visit: s.visit,
        ended: true,
      }, () => this.state.items);
      if (
        id === this.seq &&
        !refresh &&
        s.prefs.enabled &&
        r.conditions.tags.length &&
        r.results.length
      ) {
        searched(s.user, r.conditions.tags);
      }
      if (id === this.seq)
        this.setState(
          {
            // 이 답을 만든 태그. 서버가 비활성 태그를 빼므로 답의 태그와 다를 수 있다.
            results: { ...r, asked: s.manual ? s.tags : r.conditions.tags },
            resultRevision: id,
            busy: false,
            failed: "",
            sent: s.manual ? null : { tags: s.tags, region: s.region, category: s.category, visit: s.visit },
            ...(!s.manual
              ? {
                  region: r.conditions.region,
                  category: r.conditions.category,
                  visit: r.conditions.visit,
                  tags: r.conditions.tags,
                }
              : {}),
          },
          shown,
        );
    } catch (e) {
      if (id !== this.seq) return;
      // 뒤에서 다시 읽다가 실패하면 보던 결과를 그대로 두고, 없어진 장소만 뺀다.
      if (refresh && this.state.results) {
        const known = new Set(this.state.items.map((p) => p.id));
        return this.setState(({ results }) => ({ results: { ...results, results: results.results.filter((p) => known.has(p.id)) } }));
      }
      this.setState({ busy: false, results: null, failed: e.message }, shown);
    }
  }
  setFilter(k, v) {
    if (k === "region" && this.state.page !== "store") keepArea(v);
    this.run(false, {
      ...edit(this.state, k, v),
      ...(k === "category" ? { folded: null } : {}),
      ...(k === "category" && this.state.origin !== "taste"
        ? { expanded: innerWidth > 700 }
        : {}),
    });
  }
  chooseCategory(k) {
    if (k === "전체") {
      this.go("explore");
      if (innerWidth <= 700) this.setState({ expanded: false });
      return;
    }
    // 결과를 보던 중이면 다른 조건을 남기고, 아니면 고른 지역(없으면 전국)의 결과로 바로 간다.
    const s = this.state, looking = ["search", "explore"].includes(s.page) && !s.step;
    this.run(true, {
      ...(looking ? edit(s, "category", k) : { ...defaults(), draft: "", bookable: false, category: k, manual: true, ...firstStep(k, s.items) }),
      pickerId: this.state.pickerId + 1,
      page: "explore",
      origin: "explore",
      folded: null,
      expanded: innerWidth > 700,
      sort: "추천순",
    });
  }
  // 들고 있는 초안은 heldDraft.js가 맡는다. 가입 인증을 새 창에서 마쳐도 이어진다.
  get heldDraft() { return heldDraft(); }
  // null을 넣으면 이 창이 든 것만 내려놓는다. 일정에 담은 뒤에는 takeDraft로 지운다.
  set heldDraft(draft) { draft ? holdDraft(draft) : dropDraft(); }
  // 로그인 화면과 일정 화면을 떠나면 들고 있던 초안을 버린다. 뒤로 가기로 떠나도 같다.
  componentDidUpdate(prev, old) {
    super.componentDidUpdate(prev, old);
    if (old.page !== this.state.page && !["account", "planner"].includes(this.state.page)) this.heldDraft = null;
  }
  // 비회원이 누른 초안은 들고 있다가 로그인하면 담는다. 어느 단추로 로그인해도 같다.
  async usePlan(plan, booking, user = this.state.user) {
    if (!user) {
      this.heldDraft = { plan, booking };
      this.go("planner");
      return this.notify("로그인하면 이 일정을 담아 드려요.", "info");
    }
    let saved;
    try {
      saved = await acceptDraft(plan, booking, user, this.state.items);
    } catch (e) {
      // 담지 못했으면 든 초안을 남긴다. 여기서 바로 다시 담거나, 30분 안에 새로고침하거나 다시 로그인해도 이어진다.
      if (await dialog({ title: "일정을 담지 못했어요. 다시 담을까요?", description: t(e.message), action: "다시 시도" })) return this.usePlan(plan, booking);
      return;
    }
    // 담았거나 지금 일정을 두기로 했으면 든 초안을 지운다. 다음 로그인에 다시 나오지 않는다.
    takeDraft();
    if (saved) {
      this.setState({
        chat: false,
        planRevision: (this.state.planRevision || 0) + 1,
      });
      this.go("planner");
    }
  }
  selectMap=(p)=>this.setState({mini:p.id});
  async open(id, visitDate = null, bookingSeed = null, autoBook=false) {
    const seq = ++this.openSeq;
    try {
      const detail = await api("places/" + encodeURIComponent(id));
      if (seq !== this.openSeq) return;
      this.remember();
      const recent = visited(this.state.user, this.state.recent, id);
      // Keep one history entry across successive previews.
      this.remember(!this.state.detail, "#detail-" + encodeURIComponent(id), {
        place: id,
        visitDate,
        bookingSeed,
        checkout: false,
        drawerY: 0,
      });
      this.setState(
        { detail, recent, visitDate, bookingSeed, checkout: false },
        () => {if(autoBook&&detail.offer)this.beginCheckout();else document.querySelector(".drawer")?.scrollTo(0,0)},
      );
    } catch (e) {
      if(seq===this.openSeq)this.notify(e.message, "warn");
    }
  }
  close() {
    ++this.openSeq;
    if(!this.state.detail)return;
    if(!this.state.checkout)this.setState({detail:null,visitDate:null,bookingSeed:null});
    history.back();
  }
  // 접거나 닫아도 대화는 남는다. 초점은 다시 여는 버튼으로 돌려준다.
  closeChat(chatFolded) {
    this.setState({ chat: false, chatFolded }, () => document.querySelector(".assistant-button")?.focus({ preventScroll: true }));
  }
  // tags를 주면 카드에 그 태그와의 매칭도를 함께 보여 준다.
  cards(items, ad = false, rail = false, tags = []) {
    return h(
      rail ? Rail : "div",
      { className: "cards" },
      items.map((d) =>
        h(Card, {
          key: d.id,
          item: d,
          beforeOpen: () => this.remember(),
          onOpen: (id) => this.open(id),
          onFavorite: (id) => this.favorite(id),
          saved: this.state.favs.includes(d.id),
          ad,
          tags,
        }),
      ),
    );
  }
  activeTags(names) {
    const tags = this.state.meta?.tagRegistry?.tags || [];
    return [
      ...new Set(
        (names || [])
          .map(
            (n) =>
              tags.find((t) => t.name === n || t.aliases.includes(n))?.name,
          )
          .filter(Boolean),
      ),
    ];
  }
  async auth(e) {
    e.preventDefault();
    // 버튼을 거듭 눌러도 로그인은 한 번만 보낸다.
    if (this.signingIn) return;
    this.signingIn = true;
    const data = Object.fromEntries(new FormData(e.target));
    this.setState({ authError: "" });
    try {
      {
        const user = await api("login", data);
        follow(user);
        allowPlans(user);
        const same = sameSession();
        const {favs,prefs,hidden} = await this.memberData(user),
          device = {
            favs: local("guest-favorites", []),
            prefs: local("guest-prefs", { tags: [], enabled: false }),
            hidden: local("hidden:guest", []).filter((id) => !hidden.includes(id)),
          };
        if (!same()) return;
        this.setState({
          user,
          recent: recents(user),
          favs,
          prefs,
          hidden,
          merge: device.favs.length || device.prefs.tags.length || device.hidden.length ? device : null,
        });
        this.notify("로그인 완료", "info");
        const destination=loginDestination({
          planner:this.plannerReturn && this.state.page==="account",
          product:this.shopReturn, checkout:this.state.authReturn,
        });
        this.plannerReturn=false;
        this.shopReturn=null;
        this.setState({authReturn:null});
        // 로그인 전에 도우미 초안을 일정에 담으려 했으면 이어서 담는다.
        const held=this.heldDraft;
        if(held){
          this.go("planner");
          return this.usePlan(held.plan,held.booking,user);
        }
        if(destination.page==="store")return this.showProduct(destination.id);
        if(destination.page==="checkout")return this.open(destination.id).then(()=>this.beginCheckout());
        this.go(destination.page,destination.page!=="home");
      }
    } catch (e) {
      this.setState({ authError: e.message });
    } finally {
      this.signingIn = false;
    }
  }
  render() {
    const s = this.state;
    setLocale(s.lang);
    setTagTranslations(s.meta?.tagRegistry?.tags || []);
    return h(
      "div",
      { className: "app-on" },
      topBar(this),
      h(Sidebar, {
        s,
        navs,
        go: (p) => this.go(p),
        choose: (k) => this.chooseCategory(k),
        fold: (k) => this.setState({ folded: s.folded === k ? null : k }),
        toggle: () =>
          this.setState({ expanded: !s.expanded }, () => this.remember()),
      }),
      h(
        "main",
        { className: "app integrated" },
        h(
          "div",
          {
            className:
              "content page-enter" + (s.page === "taste" ? " zone41" : ""),
            key: s.page==="home"?"home-"+(s.homeRevision||0):s.page,
          },
          s.meta && s.error && h("div", { className: "notice" }, s.error),
          s.meta && s.page === "taste" && !consent(s.user) && h(ConsentPrompt, { app: this, key: "consent-" + (s.user?.id || "guest") }),
          pageBody(this),
          // 지역을 고르는 화면은 한 화면에 다 보이도록 아래 안내 줄을 두지 않는다. 다른 화면에는 그대로 있다.
          !(s.step && ["explore", "map"].includes(s.page)) && h(
            "footer",
            { className: "footer" },
            (s.page !== "account" || s.user) && h(Policies),
            "한옥 사진 제공 · nostalgiaseoul.com  |   시연 정보와 공공데이터를 구분합니다. 예약·주문·결제는 가상 시연이며 실제 거래되지 않습니다.",
          ),
        ),
      ),
      ["home","search","explore"].includes(s.page)&&!s.step&&h(BackToTop,{covered:!!(s.detail||s.chat||s.merge||s.mini)}),
      placeDrawer(this),
      s.merge && mergePrompt(this),
      miniPanel(this),
      h("nav",{className:"mobile46"},...[["home","홈","home"],["explore","탐색","compass"],["store","스토어","bag"],["planner","일정 계획","calendar"],["favorites","찜","heart"],["account","마이","user"]].map(([key,label,i])=>btn([icon(i),h("small",null,t(label))],()=>this.go(key),key===s.page?"active":"",{key}))),
      !(s.page==="store"&&s.productId)&&h(AssistantButton,{open:s.chat,folded:s.chatFolded,toggle:()=>this.setState({chat:!s.chat,chatFolded:false})}),
      h(Assistant, {
        items: s.items,prefs:s.prefs,favs:s.favs,hidden:s.hidden,
        visible: s.chat,
        useDraft: (plan, booking) => this.usePlan(plan, booking),
        lang: s.lang,
        user: s.user,
        registry: s.meta?.tagRegistry,
        booking: takesBooking(s.meta),
        detail: s.detail?.place,
        open: (id, date) => {
          if (innerWidth <= 950) this.setState({ chat: false });
          this.open(id, date);
        },
        book: async (id, date, time, quantity) => {
          await this.open(id, date, { time, quantity });
          if (this.state.detail?.place.id === id && this.state.detail.offer)
            this.beginCheckout();
        },
        login: () => {
          this.go("account");
          this.setState({ loginForm: "login", authError: "", chat: false });
        },
        close: () => this.closeChat(false),
        fold: () => this.closeChat(true),
      }),
      h(Toast, { text: s.toast, type: s.toastType }),
    );
  }
}
ReactDOM.render(h(App), document.getElementById("root"));

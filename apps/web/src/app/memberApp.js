import { C, api, local, store, drop, sameSession } from "../shared/ui.js";
import { t } from "../shared/locale.js";
import { latest } from "../shared/latest.js";
import { isClosed, planKey } from "../shared/planStore.js";
import { startPlanCloud } from "../shared/planCloud.js";
import { recents, effective, follow, decide, settle, allowed, unsent, refuse, known, agree, accept, forgive, VERSION } from "../shared/consent.js";
import { clearLocation } from "../features/nearby.js";
import { routes } from "../features/routeCache.js";
import { memberSwitches } from "../shared/switches.js";

// 회원과 비회원의 찜, 취향, 관심 없음, 동의를 다룬다. 화면 이동과 검색은 main.js가 맡는다.
export class MemberApp extends C {
  async memberData(user) {
    const live = this.live(user);
    // Older versions kept this list only in the browser. Move it once, then drop the copy.
    const old = local("hidden:" + user.id, []);
    try {
      for (let i = 0; i < old.length && live(); i += 500) await api("hidden", { ids: old.slice(i, i + 500) });
      if (old.length && live()) drop("hidden:" + user.id);
    } catch {}
    const [favs, prefs, hidden] = await Promise.all([api("favorites"), api("preferences"), api("hidden")]);
    const now = unsent(user) && live() ? await this.resend(user, live).catch(() => prefs) : prefs;
    if (live() && !unsent(user)) settle(user, now);
    return {
      favs,
      prefs: { ...now, enabled: allowed(user) },
      hidden,
      recent: recents(user),
    };
  }
  // 요청을 시작한 회원이 아직 이 화면에 있고 탈퇴하지 않았는지 본다. 화면, 저장소, 다음 요청 앞에서 모두 확인한다.
  live(user) {
    const same = sameSession();
    return () => same() && !isClosed(planKey(user));
  }
  componentDidUpdate() {
    this.keepPlans();
  }
  // 일정을 서버에도 저장하는 서버에서만 맞춘다. 회원이 바뀌면 앞 회원의 일은 그만둔다.
  keepPlans() {
    const { user, meta } = this.state;
    if (this.plansOf === user?.id) return;
    this.stopPlans?.();
    this.stopPlans = null;
    this.plansOf = user?.id;
    if (user && meta?.mode === "mysql")
      this.stopPlans = startPlanCloud(user, { live: this.live(user), notify: (text) => this.notify(text, "warn") });
  }
  signedOut() {
    clearLocation();
    routes.clear();
    follow(null);
    // 이전 회원이 보낸 요청이 다음 회원의 조작을 막지 않게 한다.
    this.saving = new Set();
    this.hiding = { now: 0, turn: 0, stale: false };
    this.refusing = null;
    this.setState({
      user: null,
      choosing: {},
      recent: recents(null),
      accountTab: "overview",
      favs: local("guest-favorites", []),
      prefs: effective(local("guest-prefs", { tags: [], enabled: false }), null),
      hidden: local("hidden:guest", []),
      loginForm: "login",
    });
  }
  // Another window withdrew this account. Leave it here too, so nothing is saved under it again.
  leaveClosed = () => {
    const { user } = this.state;
    if (!user || !isClosed(planKey(user))) return;
    this.signedOut();
    this.notify(t("다른 창에서 탈퇴한 계정이에요."), "warn");
  };
  async favorite(id) {
    if (!this.state.user) {
      const favs = this.state.favs.includes(id)
        ? this.state.favs.filter((x) => x !== id)
        : [...this.state.favs, id];
      store("guest-favorites", favs);
      this.setState({ favs });
      return;
    }
    const { saving } = this;
    if (saving.has(id)) return;
    saving.add(id);
    const same = sameSession();
    try {
      const on = !this.state.favs.includes(id);
      const saved = (await api("favorites", { id, on })).includes(id);
      // Answers can arrive out of order, so each one changes only its own place.
      if (!same()) return;
      this.setState((s) => ({ favs: [...s.favs.filter((x) => x !== id), ...(saved ? [id] : [])] }));
    } catch (e) {
      if (same()) this.notify(t(e.message), "warn");
    } finally {
      saving.delete(id);
    }
  }
  saving = new Set();
  // 관심 없음의 한 곳 바꾸기와 전체 해제는 같은 목록을 고친다. 겹쳤으면 마지막 변경이 끝난 뒤 서버 목록을 읽는다.
  hiding = { now: 0, turn: 0, stale: false };
  async changeHidden(send, apply) {
    const same = sameSession(), work = this.hiding;
    ++work.turn;
    if (work.now++) work.stale = true;
    let failed = null;
    try {
      await send();
    } catch (e) {
      failed = e;
    }
    --work.now;
    if (!same()) return false;
    // 실패로 보여도 서버에는 저장됐을 수 있다.
    if (failed) {
      work.stale = true;
      this.notify(t(failed.message), "warn");
    } else this.setState((s) => ({ hidden: apply(s.hidden) }));
    if (!work.now && work.stale) await this.readHidden(work, same);
    return !failed;
  }
  // 읽는 사이에 다른 변경이 시작됐으면 버린다. stale이 남아 있어 그 변경이 끝난 뒤 다시 읽는다.
  async readHidden(work, same) {
    const { turn } = work, hidden = await api("hidden").catch(() => null);
    if (!hidden || !same() || turn !== work.turn) return;
    work.stale = false;
    this.setState({ hidden });
  }
  async hide(id, on) {
    const next = (ids) => [...ids.filter((x) => x !== id), ...(on ? [id] : [])];
    if (this.state.user) return this.changeHidden(() => api("feedback", { id, hidden: on }), next);
    store("hidden:guest", next(local("hidden:guest", [])));
    this.setState((s) => ({ hidden: next(s.hidden) }));
    return true;
  }
  async showAll() {
    if (this.state.user) return this.changeHidden(() => api("hidden", undefined, "DELETE"), () => []);
    store("hidden:guest", []);
    this.setState({ hidden: [] });
  }
  // 알림과 마케팅 동의 스위치. 화면을 옮겨도 저장 순서가 이어지도록 여기서 맡는다.
  flip(patch) {
    const { user } = this.state;
    if (!this.flipping?.live() || this.flipping.id !== user.id) {
      const live = this.live(user);
      this.flipping = { id: user.id, live, save: memberSwitches({
        user,
        live,
        apply: (now) => this.setState((s) => ({ user: { ...s.user, alertSettings: now.alertSettings, marketing: now.marketing } })),
        show: (choosing) => this.setState({ choosing }),
        saved: ({ marketing }) => marketing === false && this.notify("마케팅 동의를 철회했습니다.", "info"),
        failed: (e) => this.notify(e.message, "warn"),
      }) };
    }
    return this.flipping.save(patch);
  }
  // 인증 창이 닫히면 서버에 다시 묻는다. 인증됐으면 true. 새로고침하지 않아 쓰던 화면이 그대로 남는다.
  async checkPhone() {
    const same = sameSession(), id = this.state.user?.id, { user } = await api("me");
    if (!same()) return false;
    if (user?.id !== id) throw Error("로그인 계정이 바뀌었습니다. 새로고침해 주세요.");
    if (user.phoneVerified !== true) return false;
    const { phoneVerified, phoneVerifiedAt, phoneProvider, phoneMasked } = user;
    await new Promise((done) => this.setState((s) => ({ user: { ...s.user, phoneVerified, phoneVerifiedAt, phoneProvider, phoneMasked } }), done));
    return true;
  }
  showConsent(user) {
    this.setState((s) => ({ prefs: { ...s.prefs, enabled: allowed(user) }, recent: recents(user) }));
  }
  consentAsks = latest();
  async setConsent(on) {
    const { user } = this.state, current = this.consentAsks(), live = this.live(user);
    // 화면은 언제나 이 브라우저에 저장된 답을 따라 그린다.
    const show = () => live() && this.showConsent(user);
    if (!user) {
      store("guest-prefs", { ...local("guest-prefs", { tags: [] }), enabled: on });
      decide(user, on);
      return show();
    }
    const before = known(user);
    // 끄기는 기다리지 않는다. 켜기만 앞의 끄기가 끝나기를 기다린다.
    if (on) await this.refusing;
    if (!live() || !current()) return;
    const asked = on ? agree(user, before) : refuse(user);
    show();
    const sent = api("preferences/consent", { enabled: on, version: VERSION, ...asked });
    if (!on) this.refusing = sent.catch(() => {});
    try {
      const { revision } = await sent;
      if (live()) accept(user, on, revision, asked.ask);
    } catch (e) {
      if (!live()) return;
      // 다른 곳에서 먼저 바뀌었다. 최신 상태만 다시 읽고, 켜기를 스스로 다시 보내지는 않는다.
      if (e.status === 409) {
        const now = await api("preferences");
        if (live()) settle(user, now);
      }
      throw e;
    } finally {
      show();
    }
  }
  // 서버에 닿지 않은 거절을 접속할 때 한 번 보낸다. 서버가 이미 꺼져 있어도 보내야 늦게 도착할 옛 켜기가 막힌다.
  async resend(user, live) {
    try {
      const { ask, base, asks } = unsent(user);
      const { revision } = await api("preferences/consent", { enabled: false, version: VERSION, base, asks, ask });
      if (live()) accept(user, false, revision, ask);
    } catch (e) {
      // 그 뒤에 다른 기기에서 새로 정했다. 옛 거절은 거두고, 서버가 켜져 있으면 이 브라우저에서 다시 묻는다.
      if (e.status !== 409) throw e;
      if (live()) forgive(user);
    }
    return api("preferences");
  }
  async choose(on) {
    try {
      await this.setConsent(on);
    } catch (e) {
      this.notify(t(e.message), "warn");
    }
  }
  savePreferences({tags}){
    const prefs={...this.state.prefs,tags};
    const back=this.prefReturn;
    this.prefReturn=null;
    this.setState({prefs},()=>{
      if(!back)return;
      if(back.tab)this.setState({accountTab:back.tab},()=>{this.remember();window.scrollTo(0,back.y);});
      else if(back.route&&history.state?.nadeuri?.page===this.state.page)history.back();
    });
  }
  async mergeDevice() {
    const m = this.state.merge, { user, prefs } = this.state, same = sameSession();
    const asks = [
      ...m.favs.map((id) => ["favorites", { id, on: true }]),
      ["preferences", { tags: [...new Set([...prefs.tags, ...m.prefs.tags])].slice(0, 30) }],
    ];
    for (let i = 0; i < m.hidden.length; i += 500) asks.push(["hidden", { ids: m.hidden.slice(i, i + 500) }]);
    try {
      for (const ask of asks) {
        await api(...ask);
        if (!same()) return;
      }
      const data = await this.memberData(user);
      if (same()) this.setState({ ...data, merge: null });
    } catch (e) {
      if (same()) this.notify(t(e.message), "warn");
    }
  }
}

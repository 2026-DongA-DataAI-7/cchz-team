import { api, local, listVersion } from "../shared/ui.js";
import { latest } from "../shared/latest.js";
import { effective } from "../shared/consent.js";
import { todayInKorea } from "../shared/festival.js";
import { compatibleTags } from "../features/search/model.js";

// 장소 목록과 태그를 새로 읽어 화면에 맞춘다.
const asks = latest();

export async function refreshTags(app) {
  const current = asks(), { user, prefs: before } = app.state;
  const [meta, items] = await Promise.all([api("status"), api("catalogue")]);
  const prefs = effective(app.state.user
    ? await api("preferences")
    : local("guest-prefs", { tags: [], enabled: false }), app.state.user);
  const known = new Set(items.map((p) => p.id));
  const resolve = (names) => [
    ...new Set(
      names
        .map(
          (n) =>
            meta.tagRegistry.tags.find(
              (t) => t.name === n || t.aliases.includes(n),
            )?.name,
        )
        .filter(Boolean),
    ),
  ];
  const selected = app.state.detail?.place.id;
  const detail = app.state.detail
    ? await api(
        "places/" + encodeURIComponent(app.state.detail.place.id),
      ).catch(() => null)
    : null;
  if (!current()) return;
  // An answer, new tags or a sign-out given meanwhile is newer than what was read.
  const mine = app.state.user?.id === user?.id && app.state.prefs === before ? prefs : app.state.prefs;
  app.setState(
    {
      meta,
      items,
      favs:app.state.favs.filter(id=>known.has(id)),
      recent:app.state.recent.filter(id=>known.has(id)),
      mini:known.has(app.state.mini)?app.state.mini:null,
      prefs: { ...mine, tags: resolve(mine.tags) },
      tags: compatibleTags(items,app.state.category,resolve(app.state.tags)),
      ...(selected === app.state.detail?.place.id ? { detail } : {}),
    },
    () => {
      if (!app.state.busy && !app.state.step && ["search", "explore"].includes(app.state.page))
        app.run(false, {}, true);
    },
  );
}
// 예약 가능 시간은 1분마다, 관리자가 바꾼 태그와 장소는 5초마다 확인한다. 돌려준 함수를 부르면 멈춘다.
export function watchCatalogue(app) {
  const slotTimer=setInterval(async()=>{
    if((app.state.meta?.mode==="demo"&&!app.state.items.some(p=>p.nextSlot||p.priceUnit))||document.hidden||app.state.busy||!["explore","search","map","favorites"].includes(app.state.page))return;
    const prev=app.state.items;
    try{
      const updated=await api("catalogue");
      if(updated===prev||app.state.items!==prev||app.state.busy)return;
      // 가격만 바꾸면 그사이 고친 이름과 어긋나므로 장소 정보를 통째로 바꾼다.
      const by=new Map(updated.map(p=>[p.id,p]));
      app.setState(s=>({items:updated,results:s.results?{...s.results,results:s.results.results.filter(p=>by.has(p.id)).map(p=>({...p,nextSlot:undefined,price:undefined,priceUnit:undefined,...by.get(p.id)}))}:s.results}));
    }catch{}
  },60000);
  // A slow refresh is not started again before it ends, or it would never be shown.
  let refreshing = false, day = todayInKorea();
  const tagTimer = setInterval(async () => {
    if (document.hidden || refreshing) return;
    refreshing = true;
    try {
      // 날짜가 바뀌면 끝난 축제가 목록에서 빠지도록 다시 읽는다.
      const date = todayInKorea();
      if (date !== day) {
        await refreshTags(app);
        day = date;
      }
      const r = await api("tags");
      // 태그와 목록은 따로 받으므로, 받는 사이에 장소를 고쳤으면 목록만 옛것일 수 있다. 목록의 번호도 본다.
      const held = listVersion(app.state.items);
      if (
        app.state.meta &&
        (held && held !== r.revision + "/" + r.contentVersion ||
          r.revision !== app.state.meta.tagRegistry?.revision ||
          r.contentVersion !== app.state.meta.tagRegistry?.contentVersion)
      )
        await refreshTags(app);
      // 순위만 바뀌었으면 태그 순서만 바꾼다. 검색은 다시 하지 않는다.
      else if (app.state.meta?.tagRegistry && String(r.popular) !== String(app.state.meta.tagRegistry.popular))
        app.setState((s) => ({ meta: { ...s.meta, tagRegistry: { ...s.meta.tagRegistry, popular: r.popular } } }));
    } catch {}
    refreshing = false;
  }, 5000);
  return () => {
    clearInterval(slotTimer);
    clearInterval(tagTimer);
  };
}

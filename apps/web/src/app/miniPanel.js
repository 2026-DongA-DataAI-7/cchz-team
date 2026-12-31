import { h, btn } from "../shared/ui.js";
import { t } from "../shared/locale.js";
import { canShowOnMap, isOperating, takesBooking } from "../shared/placePolicy.js";
import { FestivalPeriod, stateText } from "../features/festival.js";
import { Availability } from "../features/cards.js";

// 지도에서 고른 장소의 작은 창.
export function miniPanel(app) {
  const s=app.state,p=s.items.find(x=>x.id===s.mini);
  if(!canShowOnMap(p))return null;
  const close=()=>app.setState({mini:null});
  return h("aside",{className:"mini46 panel",role:"dialog","aria-label":p.name},
    h("div",{className:"row between"},h("strong",null,p.name),btn(t("닫기"),close,"textlink")),
    h("small",null,p.address||p.region),p.event&&h("div",null,h(FestivalPeriod,{event:p.event})," ",h("small",null,stateText(p.event))),p.hours&&h("small",null,p.hours),!isOperating(p)&&h("small",{className:"stateNote"},t("휴업 중")),h(Availability,{item:p}),
    h("div",{className:"row wrap"},btn(t("상세 보기"),()=>{app.remember();location.assign("/place/"+encodeURIComponent(p.id));}),
      takesBooking(s.meta)&&btn(t("바로 예약"),()=>{close();app.open(p.id,p.nextSlot.date,{time:p.nextSlot.time,quantity:1},true)},"btn primary",{disabled:!p.nextSlot||!isOperating(p)}),
      btn(t("일정에 추가"),async()=>{if(!s.user)return app.go("planner");if(await app.addToPlan(p)){app.setState({planRevision:(s.planRevision||0)+1});app.notify(t("일정에 담았어요."),"info");close()}}),
      btn(t(s.favs.includes(p.id)?"찜 해제":"찜하기"),()=>app.favorite(p.id))));
}

import {h,btn,icon} from "../shared/ui.js";
import {t} from "../shared/locale.js";
import {LocationControl} from "./nearby.js";
import {minutes,clockText} from "./openInfo.js";
import {point,estimatedLeg,distanceText,modes} from "../shared/geo.js";
// 다음 날 맨 위에 보여 주는 출발지. 방문 장소가 아니어서 순번과 체류시간이 없다.
// 아침 식사처럼 출발 시간보다 먼저 가는 곳이 있으면 그곳에 맞춰 나서는 시각을 보여 준다.
export function startTime(departure,first){
  const leave=minutes(first?.time)-(first?.travel||0);
  return first?.time&&!first.offset&&leave<minutes(departure)?clockText(Math.max(0,leave)):departure;
}
export function startRow({stay,origin,away,time,editing,set,choose}){
  const option=(label,on,pick)=>btn(t(label),pick,on?"btn primary":"btn",{key:label,"aria-pressed":on});
  return h("div",{className:"startRow",key:"start"},
    h("time",null,time),
    h("span",{className:"startMark"},icon(away?"current-location":"home",18)),
    h("div",null,
      h("small",null,t(away?"내 위치에서 출발":"전날 묵은 숙소에서 출발")),
      h("strong",null,away?origin.label:stay.name)),
    btn(t("바꾸기"),()=>set({startEdit:editing?null:"choose"}),"textlink",{"aria-expanded":!!editing}),
    editing&&h("div",{className:"startChoice",role:"group","aria-label":t("출발할 곳")},
      option("전날 숙소",!away,()=>choose(false)),
      option("내 위치",away,()=>origin?choose(true):set({startEdit:"locate"})),
      editing==="locate"&&h("div",{className:"startLocate"},h(LocationControl,{ask:true,noClear:true,
        onChange:spot=>{if(spot)choose(true,spot);},onCancel:()=>set({startEdit:"choose"})}))));
}
// 묵는 곳이 그날의 마지막이 아닐 때, 마지막 장소에서 묵는 곳으로 돌아가는 길.
// 확정 예약처럼 순서를 바꿀 수 없는 곳 뒤에 붙는다. 방문 장소가 아니어서 순번과 저장에 넣지 않는다.
export function wayBack(stay,last,time,mode){
  if(!stay||!last||stay.id===last.id||!time)return null;
  const leg=point(stay)&&point(last)?estimatedLeg(last,stay,mode):null;
  // 자정을 넘기면 일정의 다른 시각처럼 며칠 뒤인지 함께 알린다.
  const arrive=minutes(time.time)+(time.offset||0)*1440+time.duration+(leg?.estimatedMinutes||0);
  return {stay,leg,time:leg?clockText(arrive%1440):"",offset:leg?Math.floor(arrive/1440):0};
}
export function backRow({stay,leg,time,offset},mode){
  return h("div",{className:"startRow backRow",key:"back"},
    h("time",null,time,offset>0&&" +"+offset),
    h("span",{className:"startMark"},icon("home",18)),
    h("div",null,
      h("small",null,t("숙소로 돌아가기")),
      h("strong",null,stay.name),
      h("small",{className:"stop45-leg"},t("이동시간")," · ",t(modes[mode])," · ",
        leg?[leg.estimatedMinutes,t("분")," · ",t("예상")," ",distanceText(leg.meters)]:t("좌표 미확인"))));
}

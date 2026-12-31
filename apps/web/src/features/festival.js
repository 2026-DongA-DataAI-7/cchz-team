import {h,btn} from "../shared/ui.js";
import {t} from "../shared/locale.js";
import {STATE_LABEL,festivalRun,festivalState,festivalTab,festivalTabs,TAB_LABEL,todayInKorea,daysBetween,byPeriod} from "../shared/festival.js";
// 축제·공연의 기간 표시와 상태 탭.
const days=(key,n)=>t(key).replace("N",n);
const dots=date=>date.replaceAll("-",".");
const range=({startsOn,endsOn})=>startsOn===endsOn?dots(startsOn):dots(startsOn)+" – "+dots(endsOn);
export function periodText(event,today=todayInKorea()){
  const run=festivalRun(event,today);
  return !run?t(STATE_LABEL.undated):run.startsOn?range(run):t(STATE_LABEL.always);
}
// 상세 화면의 기간. 매년 여는지, 끝났으면 다음 일정이 언제인지도 알린다.
export function periodDetail(event,today=todayInKorea()){
  const run=festivalRun(event,today),text=periodText(event,today);
  if(run?.state==="ended")return text+" · "+(run.nextOn?t("다음 일정")+" "+dots(run.nextOn):t("다음 일정 미정"));
  return run?.yearly?text+" · "+t("매년 열려요"):text;
}
export function stateText(event,today=todayInKorea()){
  const run=festivalRun(event,today),state=run?.state||"undated";
  if(state==="ended")return t("종료된 "+event.kind);
  if(state==="always"||state==="undated")return t(STATE_LABEL[state]);
  if(state!=="on"){
    const start=days("N일 뒤 시작",daysBetween(today,run.startsOn));
    return state==="preparing"?t(STATE_LABEL.preparing)+" · "+start:start;
  }
  const left=daysBetween(today,run.endsOn);
  return t("진행 중")+" · "+(left?days("N일 남음",left):t("오늘까지"));
}
export const FestivalBadge=({event})=>event?h("span",{className:"festival-badge "+festivalState(event)},stateText(event)):null;
// 상시 운영과 일정 미정은 상태 표시에 이미 나오므로 되풀이하지 않는다.
export const FestivalPeriod=({event,detail})=>festivalRun(event)?.startsOn?h("span",{className:"festival-period"},(detail?periodDetail:periodText)(event)):null;
// 끝난 축제의 카드에는 흐린 표시를 붙인다.
export const festivalClass=event=>event&&festivalState(event)==="ended"?" festival-ended":"";
export function splitByState(items,today=todayInKorea()){
  const groups=Object.fromEntries(festivalTabs.map(k=>[k,[]]));
  for(const p of items)groups[festivalTab(p.event,today)]?.push(p);
  return groups;
}
// 고른 탭이 없으면 내용이 있는 첫 탭을 연다.
export const currentTab=(groups,chosen)=>festivalTabs.includes(chosen)?chosen:festivalTabs.find(k=>groups[k].length)||"on";
export const inPeriodOrder=(items,tab,sort)=>sort==="추천순"?[...items].sort(byPeriod(tab)):items;
export function FestivalTabs({groups,current,change}){
  return h("div",{className:"festival-tabs",role:"group","aria-label":t("축제 상태")},
    ...festivalTabs.map(k=>
      btn([t(TAB_LABEL[k]),h("b",{key:"n"},String(groups[k].length))],()=>change(k),k===current?"active":"",{key:k,"aria-pressed":k===current})));
}

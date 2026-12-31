import {h} from "../shared/ui.js";
import {t} from "../shared/locale.js";
// 일정 지도를 화면 가득 키웠을 때 옆에 두는 그날의 방문 순서.
// 같은 지도를 그대로 키우므로 번호, 경로, 고른 곳이 이어진다. 이 목록은 화면에만 쓰고 저장하지 않는다.
export const BIG_CLASS="map-big";
// rows: [{id,order,time,name,kind}] 순번은 일정 카드와 지도 번호와 같다.
export function BigStops({rows,point,choose}){
  if(!rows.length)return h("p",{className:"bigStops none"},t("이날 방문할 장소를 담아 주세요."));
  return h("ol",{className:"bigStops","aria-label":t("방문 순서")},...rows.map(x=>h("li",{key:x.id},
    h("button",{type:"button",onMouseEnter:()=>point(x.id),onMouseLeave:()=>point(null),onFocus:()=>point(x.id),onBlur:()=>point(null),onClick:()=>choose(x.id)},
      h("span",{className:"stopOrder"},x.order),
      h("span",{className:"bigName"},h("strong",null,x.name),h("small",null,[x.time,x.kind].filter(Boolean).join(" · ")))))));
}
// 키운 동안에는 뒤의 화면이 따라 움직이지 않게 한다.
export function lockPage(on,doc=document){doc.body?.classList.toggle(BIG_CLASS,!!on);}
// Tab이 가려진 뒤 화면으로 나가지 않게 한다. boxes는 큰 창과, 그 위에 열린 장소 요약이다. 둘을 이어서 돈다.
export function keepInside(e,boxes,doc=document){
  const open=boxes.filter(Boolean);
  if(e.key!=="Tab"||!open.some(box=>box.contains(doc.activeElement)))return false;
  const list=open.flatMap(box=>[...box.querySelectorAll("button,input,select,a[href],[tabindex]")]).filter(x=>!x.disabled&&x.tabIndex>=0&&x.getClientRects().length);
  if(!list.length)return false;
  const at=list.indexOf(doc.activeElement),last=list.length-1;
  // 요약은 문서에서 큰 창보다 앞에 있어 브라우저의 순서와 다르다. 두 칸의 경계에서는 직접 옮긴다.
  const next=e.shiftKey?(at<=0?last:at-1):(at>=last?0:at+1);
  if(open.length===1&&at>=0&&next===(e.shiftKey?at-1:at+1))return false;
  e.preventDefault();list[next].focus();
  return true;
}
// Esc가 닫을 것: 확인 창이나 지역 창이 열려 있으면 그쪽에 맡기고(null), 장소 요약이 있으면 요약("mini"), 없으면 큰 창("big").
export function escapeBig(e,doc=document){
  if(e.key!=="Escape"||e.defaultPrevented||doc.querySelector("dialog[open],:popover-open"))return null;
  return doc.querySelector(".mini46")?"mini":"big";
}

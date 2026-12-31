import {h} from "../../shared/ui.js";
import {t} from "../../shared/locale.js";
import {ART} from "../scratch/art.js";
import {areaName,shortName} from "../scratch/areaNames.js";
import {areaOf} from "./shapes.js";
// 지역을 그림으로 고르는 단추와 지역 이름. 고른 값은 "전남"이나 "전남 보성군"처럼 regions.js와 같은 꼴이다.
export const PICTURE={서울:"palace",인천:"lighthouse",경기:"gate",강원:"sunrise",충북:"threerocks",충남:"incense",대전:"hanbit",세종:"hangul",전북:"hanok",
  전남:"bamboo",광주:"columns",경북:"observatory",대구:"cathedral",경남:"pavilion",부산:"bridge",울산:"whale",제주:"hareubang"};
export const REGIONS=Object.keys(PICTURE);
// 지도와 목록에 적는 시·군·구 이름. 나들이 지도에 있는 곳은 번역된 이름을 쓴다.
export function districtName(value,short=false){
  const area=areaOf(value);
  return area?(short?shortName:areaName)(area):value.split(" ")[1];
}
export const regionName=value=>value==="전체"?t("전국"):value.includes(" ")?t(value.split(" ")[0])+" "+districtName(value):value.split("·").map(t).join("·");
export const Picture=({name})=>h("svg",{className:"scratch-art",viewBox:"0 0 100 100","aria-hidden":true,dangerouslySetInnerHTML:{__html:ART[PICTURE[name]]}});
// 첫 화면의 단추. 지도와 같은 묶음이고, 이름에 없는 시도는 아래에 덧붙인다.
export function GroupButtons({groups,value,choose,children}){
  return h("div",{className:"rg-buttons rg-groups",role:"group","aria-label":t("지역")},...groups.map(g=>
    h("button",{key:g.value,type:"button","aria-pressed":g.value===value,onClick:()=>choose(g.value)},
      h("span",{className:"rg-pics"},...g.parts.map(name=>h(Picture,{key:name,name}))),
      h("span",null,...regionName(g.value).split(/(?<=·)/).flatMap((word,i)=>i?[h("wbr",{key:i}),word]:[word])),g.parts.length>2&&h("small",null,"+ "+g.parts.slice(1,-1).map(t).join(", ")))),children);
}
export function RegionButtons({regions=REGIONS,value,choose,children}){
  return h("div",{className:"rg-buttons",role:"group","aria-label":t("지역")},...regions.map(name=>
    h("button",{key:name,type:"button","aria-pressed":name===value,onClick:()=>choose(name)},
      h(Picture,{name}),h("span",null,t(name)))),children);
}

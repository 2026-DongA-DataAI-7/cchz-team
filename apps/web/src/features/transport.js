import {h} from "../shared/ui.js";
import {t} from "../shared/locale.js";
import {modes} from "../shared/geo.js";

const paths={
  walk:"M14 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM5 13l2-4 5-2 3 5 4 1M12 7l-2 7 5 3 1 5M10 14l-2 5-4 2",
  publictraffic:"M5 18V6Q5 3 8 3h8q3 0 3 3v12H5ZM5 7h14M5 13h14M8 15.5h.5m7 0h.5M7 18v3m10-3v3",
  car:"M3 17v-6l2-1 2-5h10l2 5 2 1v6H3ZM5 10h14M6 13.5h2m8 0h2M5 17v3m14-3v3",
  bicycle:"M9 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM23 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM5 16l4-8h7l-5 8H5Zm6 0L8 6M6 6h4m9 10-4-12h3",
};
export function Transport({value,change}){
  return h("fieldset",{className:"transport462"},
    h("legend",null,t("이동수단")),
    h("div",null,Object.entries(paths).map(([mode,d])=>h("label",{key:mode},
      h("input",{type:"radio",name:"planner-mode",value:mode,checked:value===mode,onChange:()=>change(mode)}),
      h("span",null,h("svg",{width:24,height:24,viewBox:"-1 -1 26 26",stroke:"currentColor",fill:"none",strokeWidth:1.65,strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true},h("path",{d})),t(modes[mode]))))));
}

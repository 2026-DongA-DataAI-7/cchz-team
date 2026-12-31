import {exploreTree as tree,SUB_ICON,travelParents,displayKey} from "../../shared/categories.js";
import {t} from "../../shared/locale.js";
import { h, btn, icon } from "../../shared/ui.js";
import { activePage,categoryGroup } from "./model.js";

export function Sidebar({ s, navs, go, toggle, choose, fold }) {
  const active = activePage(s);
  return h(
    "nav",
    { className: "sidebar", "aria-label": "주 메뉴" },
    ...navs.flatMap(([p, title, i]) => {
      const explore = p === "explore";
      const main = btn(
        [
          icon(i),
          h(
            "span",
            { key: "text" },
            t(title) + (explore ? (s.expanded ? " ▴" : " ▾") : ""),
          ),
        ],
        () => (explore && active === p ? toggle() : go(p)),
        "navbtn " + (active === p ? "active" : ""),
        {
          key: p,
          "aria-current": active === p ? "page" : undefined,
          "aria-expanded": explore ? s.expanded : undefined,
        },
      );
      if (!explore || !s.expanded) return [main];
      return [
        main,
        h(
          "div",
          { className: "subnav", key: "sub" },
          ...["전체", ...travelParents].flatMap((k) => {
            const selected =
              active === p &&
              categoryGroup(s.category)===k;
            const open = selected && !!tree[k] && s.folded !== k;
            const parent = btn(
              k === "전체" ? "전체 탐색" : k,
              // 이미 고른 분류를 다시 누르면 세부 분류만 접고 편다. 세부 분류를 고른 상태면 분류 전체로 돌아간다.
              () => (selected && tree[k] && displayKey(s.category) === k ? fold(k) : choose(k)),
              "subnav-btn " + (selected ? "active" : ""),
              { key: k, "aria-pressed": selected, "aria-expanded":tree[k]?open:undefined },
            );
            if(!open)return [parent];
            return [parent,h("div",{key:k+"-children",className:"category-children",role:"group","aria-label":t(k)},
              ...tree[k].map(child=>btn([icon(SUB_ICON[child],15),h("span",{key:"label"},t(child))],()=>choose(child),"subnav-btn category-child",{
                key:child,"aria-pressed":displayKey(s.category)===child
              })))];
          }),
        ),
      ];
    }),
  );
}

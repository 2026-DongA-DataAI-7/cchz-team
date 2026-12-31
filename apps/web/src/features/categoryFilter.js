import {parents,tree} from "../shared/categories.js";
import {t} from "../shared/locale.js";
import {h} from "../shared/ui.js";
const pick=(label,value,names,change)=>h("label",{key:label},t(label),h("select",{value:value||"",onChange:e=>change(e.target.value)},
  ...["",...names].map(k=>h("option",{key:k,value:k},t(k||"전체")))));
// 관리 목록을 분류와 세부 분류로 거른다. 분류를 바꾸면 세부 분류는 푼다.
export const categoryFilter=({group,child},change)=>[
  pick("분류",group,parents,v=>change({group:v,child:""})),
  group&&pick("세부 분류",child,tree[group],v=>change({child:v}))];

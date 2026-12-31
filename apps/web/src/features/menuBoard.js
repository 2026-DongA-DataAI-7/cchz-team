// 음식점 메뉴판. 분류별로 묶고 왼쪽에 사진, 그 옆에 이름과 설명, 오른쪽 아래에 가격을 둔다.
import {h,C,btn,SafeImage} from "../shared/ui.js";
import {t,money} from "../shared/locale.js";
import {isRich} from "../shared/post.js";
import {Post} from "./postEditor.js";
// 분류는 사업자가 등록한 순서를 따르고, 분류 안에서는 대표 메뉴를 먼저 둔다.
export function menuGroups(rows=[]){
  const groups=new Map();
  for(const r of rows){const key=r.group||"";if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
  return [...groups].map(([name,list])=>({name,list:[...list.filter(r=>r.best),...list.filter(r=>!r.best)]}));
}
const Item=r=>h("li",{className:"menuItem"+(r.soldOut?" soldOut":"")},
  r.image&&h(SafeImage,{src:r.image,alt:r.title}),
  h("div",{className:"menuText"},
    (r.best||r.soldOut)&&h("div",{className:"menuMarks"},
      r.best&&h("span",{className:"menuBest"},t("대표 메뉴")),
      r.soldOut&&h("span",{className:"menuOut"},t("품절"))),
    h("h4",{translate:"no"},r.title),
    isRich(r)?h(Post,{item:r}):r.description&&h("p",{translate:"no"},r.description),
    r.price!=null&&r.price!==""&&h("strong",null,money(Number(r.price)))));
export class MenuBoard extends C {
  parts=[];
  render(){
    const groups=menuGroups(this.props.rows);
    if(!groups.length)return h("p",{className:"menuEmpty"},t("등록된 메뉴가 없어요."));
    const title=g=>g.name||t(groups.length>1?"기타 메뉴":"전체 메뉴");
    return h("div",{className:"menuBoard"},
      groups.length>1&&h("nav",{className:"menuNav","aria-label":t("메뉴 분류")},
        ...groups.map((g,i)=>btn(title(g),()=>this.parts[i]?.scrollIntoView({block:"start",behavior:"smooth"}),"pill",{key:g.name,translate:g.name?"no":undefined}))),
      ...groups.map((g,i)=>h("section",{key:g.name,ref:el=>this.parts[i]=el},
        h("h3",{translate:g.name?"no":undefined},title(g)),
        h("ul",null,...g.list.map((r,j)=>h(Item,{key:j,...r}))))));
  }
}

import {h,C,btn,icon,categoryIcon} from "../../shared/ui.js";
import {t,language} from "../../shared/locale.js";
import {memoLast} from "../../shared/memo.js";
import {inArea,areaOptions,provinceOptions} from "../../shared/regions.js";
import {travelParents,parentOf,displayKey,exploreTree,SUB_ICON} from "../../shared/categories.js";
import {isEnded,todayInKorea} from "../../shared/festival.js";
import {GroupButtons,Picture,regionName,districtName} from "../region/pick.js";
import {groupFor,groupsIn,undecided} from "../region/groups.js";
import {RegionMap} from "../region/map.js";
import {isCity} from "../region/shapes.js";
import {LocationControl} from "../nearby.js";
import {inCategory} from "./model.js";
// 여행 탐색과 지도 탐색에서 지역, 시·군, 분류, 종류를 하나씩 고르는 화면. 고른 값은 app이 가지고 있고 여기서는 보여 주고 알리기만 한다.
const STEPS={region:"지역",part:"지역",district:"시·군",kind:"분류",sub:"종류"};
const title=text=>h("h2",{tabIndex:-1},t(text));
const regionsIn=memoLast(provinceOptions);
// 지금 갈 수 있는 장소. 끝난 축제와 스토어는 여행 탐색에 나오지 않는다.
export const placesIn=memoLast((items,region)=>{
  const here=inArea(region);
  return items.filter(p=>here(p)&&!isEnded(p)&&travelParents.includes(parentOf(p.group||p.category))&&inCategory(p,"전체"));
});
// 고를 수 있는 것과 장소 수. 한 곳도 없는 것은 묻지 않는다.
export const districtsHere=memoLast((items,province)=>{
  const list=areaOptions(placesIn(items,province,todayInKorea())).filter(x=>x.district&&x.province===province).map(x=>({value:x.value,n:x.count}));
  return list.length>1?list:[];
});
const counted=(places,names)=>names.map(value=>({value,n:places.filter(p=>inCategory(p,value)).length})).filter(x=>x.n);
export const kindsHere=memoLast(places=>counted(places,travelParents));
export const subsHere=memoLast((places,category)=>counted(places,exploreTree[parentOf(category)]||[]));
export const groupIn=(items,region)=>groupFor(groupsIn(items),region);
// 지역과 분류에 따라 묻는 단계. 묶음에 시도가 여럿이면 그 안에서 하나를 고른다. 전국이나 세종처럼 시·군이 없으면 시·군을, 분류를 고르지 않았으면 종류를 묻지 않는다.
export const stepsFor=(items,region,now,category)=>{
  const group=groupIn(items,region),asks={part:()=>group?.parts.length>1,district:()=>undecided(region)||districtsHere(items,region.split(" ")[0]).length>0,sub:()=>category!=="전체"};
  return Object.keys(STEPS).filter(k=>k===now||(asks[k]?.()??true));
};
// 고른 것을 여행길처럼 잇는다. 지난 단계를 누르면 그리로 돌아간다.
// 묶음 안에서 시도를 고르는 단계는 지역에 넣어 센다.
function Path({steps:all,step,picked,city,go}){
  const steps=all.filter(k=>k!=="part"),at=steps.indexOf(step==="part"?"region":step);
  return h("ol",{className:"rg-path","aria-label":t("고르는 순서")},...steps.map((key,i)=>{
    const body=[h("i",{key:"i","aria-hidden":true},i<at?icon("check",15):i+1),h("span",{key:"n"},t(key==="district"&&city?"구·군":STEPS[key])),h("b",{key:"v"},i<=at&&picked[key]||"-")];
    return h("li",{key,className:i<at?"done":i===at?"now":"","aria-current":i===at?"step":undefined},i<at?h("button",{type:"button",onClick:()=>go(key)},...body):h("div",null,...body));
  }));
}
// bare는 숫자만 적는다. 영어의 "places"가 단추마다 되풀이되면 자리만 차지한다.
const Option=({value,label,n,bare,art,pic,on,choose})=>h("button",{type:"button","aria-pressed":on,onClick:()=>choose(value)},art&&icon(art,28),pic&&h(Picture,{name:pic}),h("span",null,label),h("small",null,n.toLocaleString()+(bare?"":t("곳"))));
// 넓은 화면에서 고를 것의 수에 맞춰 칸 수를 정한다. 적을수록 단추와 글씨가 커져 남는 자리를 채운다.
export const gridFor=n=>{const cols=n<=4?2:n<=9?3:n<=16?4:n<=20?5:n<=30?6:7;return {cols,rows:Math.ceil(n/cols)};};
const Options=({name,list,value,choose,grid=gridFor(list.length)})=>h("div",{className:"rg-options c"+grid.cols,style:{"--cols":grid.cols,"--rows":grid.rows},role:"group","aria-label":t(name)},...list.map(x=>h(Option,{key:x.value,...x,on:x.value===value,choose})));
// 왼쪽 지도. 단계가 나아갈수록 고른 지역으로 다가간다.
const LEVEL={region:0,part:0,district:1};
const inside=(group,step)=>step!=="region"&&group?.parts.length>1?group:null;
const SideMap=({items,region,step,setRegion})=>h(RegionMap,{grouped:true,group:inside(groupIn(items,region),step),regions:regionsIn(items),districts:districtsHere(items,region.split(" ")[0]).map(x=>x.value),
  value:region,level:LEVEL[step]??2,choose:setRegion});
class RegionStep extends C{
  state={near:false};
  render(){
    const {items,region,setRegion,nearby}=this.props;
    return h("div",null,title("지역을 선택해 주세요"),
      h(GroupButtons,{groups:groupsIn(items),value:groupIn(items,region)?.value,choose:setRegion},
        h("button",{type:"button",className:"all","aria-pressed":region==="전체",onClick:()=>setRegion("전체")},icon("map",28),h("span",null,t("전국")))),
      h("div",{className:"rg-actions"},btn([icon("current-location"),t("내 주변에서 찾기")],()=>this.setState({near:!this.state.near}),"btn",{"aria-expanded":this.state.near})),
      this.state.near&&h(LocationControl,{ask:true,onCancel:()=>this.setState({near:false}),onChange:origin=>origin&&nearby(origin)}));
  }
}
function PartStep({items,region,setRegion}){
  const parts=groupIn(items,region)?.parts||[];
  return h("div",null,title("어디로 갈까요?"),
    h(Options,{name:"지역",value:region.split(" ")[0],choose:setRegion,grid:{cols:parts.length,rows:1},list:parts.map(name=>({value:name,label:t(name),pic:name,n:placesIn(items,name,todayInKorea()).length}))}));
}
function DistrictStep({items,region,setRegion}){
  const province=region.split(" ")[0];
  return h("div",null,isCity(province)?title("어느 구·군으로 갈까요?"):title("어느 시·군으로 갈까요?"),
    h(Options,{name:"시·군·구",value:region,choose:setRegion,list:[{value:province,label:t(province)+" "+t("전체"),n:placesIn(items,province,todayInKorea()).length},
      ...districtsHere(items,province).map(x=>({...x,label:districtName(x.value,true),bare:language()==="en"}))]}));
}
function KindStep({items,region,category,setCategory}){
  const places=placesIn(items,region,todayInKorea()),kind=parentOf(category);
  return h("div",null,title("무엇을 찾으세요?"),
    h(Options,{name:"분류",value:kind,choose:k=>setCategory(k===kind?"전체":k),list:kindsHere(places).map(x=>({...x,label:t(x.value),art:categoryIcon[x.value]}))}));
}
function SubStep({items,region,category,setCategory}){
  const places=placesIn(items,region,todayInKorea()),parent=parentOf(category);
  return h("div",null,title("어떤 곳이 좋으세요?"),
    h(Options,{name:"종류",value:displayKey(category),choose:setCategory,list:[{value:parent,label:t(parent)+" "+t("전체"),n:places.filter(p=>inCategory(p,parent)).length,art:categoryIcon[parent]},
      ...subsHere(places,category).map(x=>({...x,label:t(x.value),art:SUB_ICON[x.value]}))]}));
}
const BODY={region:RegionStep,part:PartStep,district:DistrictStep,kind:KindStep,sub:SubStep};
export class Guide extends C{
  componentDidMount(){this.rest();}
  componentDidUpdate(){this.rest();}
  // 휴대폰의 아래 탭바는 언어에 따라 높이가 달라, 아래 단추를 그 바로 위에 붙인다.
  rest(){this.foot?.style.setProperty("--tabbar",(document.querySelector(".mobile46")?.offsetHeight||0)+"px");}
  render(){
    const {step,back,next,go,...x}=this.props,{items,region,category}=x,steps=stepsFor(items,region,step,category),last=step===steps.at(-1);
    const total=last?placesIn(items,region,todayInKorea()).filter(p=>inCategory(p,category)).length:null;
    const picked={region:regionName(region.split(" ")[0]),district:region.includes(" ")?districtName(region,true):t("전체"),
      kind:t(parentOf(category)),sub:category===parentOf(category)?t("전체"):t(displayKey(category))};
    return h("section",{className:"rg-guide at-"+step},h(Path,{steps,step,picked,city:!undecided(region)&&isCity(region.split(" ")[0]),go}),
      // 이전·다음 단추는 고를 것 아래, 오른쪽 칸의 맨 밑에 둔다.
      h("div",{className:"rg-pick"},h(SideMap,{...x,step}),h("div",{className:"rg-body"},h(BODY[step],{...x,key:step}),
        h("div",{className:"rg-foot",ref:el=>{this.foot=el;}},step!==steps[0]&&btn(t("이전"),back,"btn"),
          btn(t(last?"탐색 개시":"다음"),()=>next(),"btn primary"+(last?" fin":""),{disabled:total===0||step==="part"&&undecided(region)})))));
  }
}
// 결과 화면에서 지역 고르기의 처음으로 돌아가는 단추. 고른 조건은 바로 옆 칸들에 이미 보인다.
export const Restart=({again})=>btn(t("처음으로"),again,"btn rg-restart");

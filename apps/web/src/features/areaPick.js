import {h} from "../shared/ui.js";
import {t} from "../shared/locale.js";
import {AROUND,RADII,shortArea} from "../shared/regions.js";
import {regionName} from "./region/pick.js";
import {PopField} from "./popField.js";
// 여행 지역을 고르는 칸. 글자를 치면 시도와 시군구에서 찾는다. 창은 칸 아래에 겹쳐서 뜨고 다른 칸을 밀지 않는다.
const MAX=40;
// 찾는 글자가 든 지역만 남긴다. 글자가 없으면 시도만 보여 준다. 시군구가 231곳이라 다 펼치면 고르기 어렵다.
export function matches(options,query){
  const typed=query.trim().replace(/\s+/g," "),q=shortArea(typed);
  if(!q)return options.filter(x=>!x.district);
  // "제주시"처럼 긴 이름의 앞부분이면서 시군구 이름이기도 하면 둘 다 보여 준다.
  // 긴 이름을 줄임말로 바꿨으면 그 시도로 시작하는 곳만 찾는다("광주광역시"가 경기 광주시를 찾지 않게).
  return options.filter(x=>(q!==typed&&x.value.startsWith(q))||x.value.includes(typed)||t(x.province).toLowerCase().includes(typed.toLowerCase()));
}
// 칸에 적는 이름. 내 주변은 반경을 함께 적는다. all은 지역을 고르지 않았을 때의 이름이다.
export const areaLabel=(value,km,all="전체")=>value==="전체"?t(all):value===AROUND?t(AROUND)+" · "+km+"km":value.includes(" ")&&value!==AROUND?regionName(value):t(value);
// changeKm이 없으면 내 주변을 보여 주지 않는다. name은 칸의 이름이다.
export function AreaField(props){
  return globalThis.HTMLElement?.prototype.showPopover?h(AreaPick,props):h(AreaSelect,props);
}
// 창을 띄울 수 없는 브라우저에서는 기본 목록으로 고른다.
export function AreaSelect({value,options,change,km,changeKm,all="전체",name="여행 지역"}){
  const known=value==="전체"||value===AROUND||options.some(x=>x.value===value);
  // 내 주변은 반경마다 한 줄로 둔다. 값은 "내 주변:10" 꼴로 구분한다.
  const pick=v=>{const [area,n]=v.split(":");if(n)changeKm(Number(n));change(area);};
  return h("span",{className:"areaPick"},
    h("select",{value:value===AROUND?AROUND+":"+km:value,"aria-label":t(name),onChange:e=>pick(e.target.value)},
      h("option",{value:"전체"},t(all)),
      ...(changeKm?RADII:[]).map(n=>h("option",{key:n,value:AROUND+":"+n},areaLabel(AROUND,n))),
      !known&&h("option",{value},areaLabel(value)),
      ...options.map(x=>h("option",{key:x.value,value:x.value},areaLabel(x.value)))));
}
export class AreaPick extends PopField{
  state={query:"",open:false};
  setInput=el=>{if(el)this.input=el;};
  open=()=>{
    this.setState({query:"",open:true},()=>{
      this.show(r=>Math.min(Math.max(r.width,300),innerWidth-16));
      this.input.focus({preventScroll:true});
    });
  };
  toggled=e=>{
    if(e.newState!=="closed")return;
    this.unwatch();
    this.setState({open:false});
  };
  choose(value){this.done();this.button.focus({preventScroll:true});if(value!==this.props.value)this.props.change(value);}
  // 찾는 칸에서 아래 화살표로 목록에 들어가고, 목록에서는 위아래로 옮긴다. Enter는 맨 위 결과를 고른다.
  keys=e=>{
    const rows=[...this.pop.querySelectorAll(".areaList button")],at=rows.indexOf(e.target),step={ArrowUp:-1,ArrowDown:1}[e.key];
    // 찾는 칸은 Esc를 글자 지우기에 먼저 쓴다. 한 번에 닫히게 직접 닫는다.
    if(e.key==="Escape"){e.preventDefault();this.done();return this.button.focus({preventScroll:true});}
    if(e.key==="Enter"&&e.target===this.input&&this.state.query.trim()&&rows.length){e.preventDefault();return rows[0].click();}
    if(!step||!rows.length)return;
    e.preventDefault();
    if(at<0)return step>0?rows[0].focus():undefined;
    if(at+step<0)return this.input.focus();
    rows[Math.min(at+step,rows.length-1)].focus();
  };
  render(){
    const {value,options,km,changeKm,all="전체",name="여행 지역"}=this.props,{query,open}=this.state,none=t(all).includes(query.trim());
    const found=open?matches(options,query):[],rows=found.slice(0,MAX),plain=!query.trim();
    const row=(v,count)=>h("button",{key:v,type:"button","aria-pressed":v===value,onClick:()=>this.choose(v)},
      h("span",null,areaLabel(v,km,all)),count!=null&&h("small",null,count.toLocaleString()+t("곳")));
    return h("span",{className:"areaPick"},
      h("button",{type:"button",className:"areaPickBtn",ref:this.setButton,"aria-haspopup":"dialog",
        "aria-label":t(name)+" "+areaLabel(value,km,all),onClick:this.open},areaLabel(value,km,all)),
      h("span",{popover:"auto",role:"dialog","aria-label":t(name),className:"areaPop",ref:this.setPop,onKeyDown:this.keys},
        open&&h("input",{type:"search",ref:this.setInput,value:query,placeholder:t("지역 이름으로 찾기"),"aria-label":t("지역 이름으로 찾기"),
          onChange:e=>this.setState({query:e.target.value})}),
        open&&h("span",{className:"areaList"},
          // 내 주변은 반경을 눌러 고른다. 칸의 높이가 달라지지 않게 반경은 이 창 안에만 둔다.
          plain&&changeKm&&h("span",{className:"areaAround"},h("span",null,t(AROUND)),h("span",{className:"areaRadius",role:"group","aria-label":t("반경")},
            ...RADII.map(n=>h("button",{key:n,type:"button","aria-pressed":value===AROUND&&n===km,
              onClick:()=>{changeKm(n);this.choose(AROUND);}},n+"km")))),
          (plain||none)&&row("전체",this.props.total),
          ...rows.map(x=>row(x.value,x.count)),
          !plain&&!rows.length&&!none&&h("small",{className:"areaNone"},t("찾는 지역이 없어요.")),
          found.length>MAX&&h("small",{className:"areaNone"},t("이름을 더 적어 주세요.")))));
  }
}

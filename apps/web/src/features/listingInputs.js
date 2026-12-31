import {h,btn,C} from "../shared/ui.js";
import {t} from "../shared/locale.js";

export function priceDigits(raw){
  const value=String(raw).trim().replace(/\s*원$/,"");
  if(!value)return "";
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value))return null;
  const n=Number(value.replaceAll(",",""));
  return Number.isSafeInteger(n)&&n<=1000000000?String(n):null;
}

export class PriceInput extends C {
  state={invalid:false};
  render(){
    const {label,value,change,required,name}=this.props;
    const formatted=value==null||value===""?"":Number(value).toLocaleString("ko-KR");
    return h("label",{className:"amount479"},t(label),
      h("span",null,h("input",{type:"text",inputMode:"numeric",pattern:this.props.positive?"[1-9][0-9,]*":undefined,required,placeholder:"0",value:formatted,
        onChange:e=>{
          const el=e.target, raw=el.value, n=priceDigits(raw.replaceAll(",",""));
          this.setState({invalid:n===null});
          if(n===null)return;
          const tail=raw.slice(el.selectionStart).replace(/\D/g,"").length;
          change(n);
          requestAnimationFrame(()=>{
            if(document.activeElement!==el)return;
            let i=el.value.length, remaining=tail;
            while(i>0&&remaining){if(/\d/.test(el.value[--i]))remaining--;}
            el.setSelectionRange(i,i);
          });
        },
        onPaste:e=>{
          const raw=e.clipboardData.getData("text");
          e.preventDefault();
          const el=e.target;
          const n=priceDigits(raw);
          const combined=n===null?null:priceDigits((formatted.slice(0,el.selectionStart)+n+formatted.slice(el.selectionEnd)).replaceAll(",",""));
          this.setState({invalid:combined===null});
          if(combined!==null)change(combined);
        }}),h("b",null,t("원"))),
      name&&h("input",{type:"hidden",name,value:value??""}),
      this.state.invalid&&h("small",{role:"alert"},t("10억 원 이하의 정수를 입력해 주세요.")));
  }
}
const clock=/^([01]\d|2[0-3]):([0-5]\d)$/;
export function parseHours(value){
  if(!value)return ["",""];
  const pair=value.split(/\s*[~～–-]\s*/);
  return pair.length===2&&clock.test(pair[0])&&(clock.test(pair[1])||pair[1]==="24:00")?pair:null;
}
export function hoursText([start,end]){
  if(!start&&!end)return "";
  if(!clock.test(start)||(!clock.test(end)&&end!=="24:00")||start===end)return null;
  return start+" ~ "+end;
}
const pad=n=>String(n).padStart(2,"0");
export function Hours({value,pair,change,label}){
  if(!pair)return h("div",{className:"hours479"},h("strong",null,t(label)),
    h("span",{translate:"no"},value),btn(t("시간 다시 설정"),()=>change(["",""]),"btn"));
  return h("div",{className:"hours479"},h("strong",null,t(label)),
    h("div",{className:"clockRow479"},...pair.map((time,i)=>{
      const [hour,minute]=time.split(":");
      const part=(isHour,count)=>h("select",{
        "aria-label":t(i?(isHour?"종료 시":"종료 분"):(isHour?"시작 시":"시작 분")),
        value:isHour?hour:minute||"",disabled:!isHour&&(!hour||hour==="24"),
        onChange:e=>{
          const v=e.target.value,next=pair.slice();
          next[i]=isHour?(v?v+":"+(v==="24"?"00":minute||"00"):""):hour+":"+v;
          change(next);
        }},
        isHour&&h("option",{value:""},"--"),
        ...Array.from({length:count},(_,j)=>h("option",{key:j,value:pad(j)},pad(j))));
      return h("div",{key:i,className:"clock479"},i===1&&h("span",null,"~"),part(true,24+i),":",part(false,60));
    })),
    h("div",{className:"row wrap"},
      btn(t("24시간 영업"),()=>change(["00:00","24:00"]),"pill"),
      btn(t("초기화"),()=>change(["",""]),"textlink"),
      pair[0]&&pair[1]&&pair[1]<pair[0]&&h("small",null,t("다음 날 종료"))));
}
export const visits=["상시 방문","예약 가능","예약 필수"];
export function Visit({value,change}){
  return h("div",{className:"visit479"},h("strong",null,t("방문 안내")),
    h("div",{className:"row wrap"},...visits.map((v,i)=>btn(
      [h("strong",null,t(v)),h("small",null,t(["예약 없이 방문","현장 방문과 예약 모두 가능","예약한 손님만 방문"][i]))],
      ()=>change(value===v?"":v),"visitOption479",{key:v,"aria-pressed":value===v}))),
    value&&!visits.includes(value)&&h("small",{translate:"no"},value));
}
export function MultiChoice({label,options,value="",change}){
  const selected=value.split(/[,、] */);
  const other=selected.filter(x=>!options.includes(x));
  return h("div",{className:"multi479"},h("strong",null,t(label)),
    h("div",{className:"row wrap"},...options.map(v=>btn(t(v),()=>{
      change((selected.includes(v)?selected.filter(x=>x!==v):[v,...selected.filter(Boolean)]).join(", "));
    },selected.includes(v)?"pill active":"pill",{key:v,"aria-pressed":selected.includes(v)}))),
    h("input",{"aria-label":t(label)+" "+t("기타"),placeholder:t("기타 항목 직접 입력"),
      value:other.join(", "),
      onChange:e=>change([...selected.filter(x=>options.includes(x)),e.target.value].filter(Boolean).join(", "))}));
}

export function ClosedDays({value="",change}){
  const days=["월요일","화요일","수요일","목요일","금요일","토요일","일요일","공휴일"];
  const presets=["연중무휴","비정기 휴무"];
  const parts=value.split(/, */),custom=parts.filter(x=>![...days,...presets].includes(x)).join(", ");
  const selected=days.filter(x=>parts.includes(x));
  return h("div",{className:"days480"},h("strong",null,t("휴무일")),
    h("div",{className:"row wrap"},[...presets,...days].map(d=>{
      const on=parts.includes(d);
      return btn(t(d),()=>{
        if(presets.includes(d))return change(on?"":d);
        change([...days.filter(k=>k===d?!on:selected.includes(k)),custom].filter(Boolean).join(", "));
      },on?"pill active":"pill",{key:d,"aria-pressed":on});
    })),
    h("input",{"aria-label":t("추가 휴무 안내"),placeholder:t("예외가 있을 때만 입력하세요."),value:custom,
      onChange:e=>change([...selected,e.target.value].filter(Boolean).join(", "))}));
}

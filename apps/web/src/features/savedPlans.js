import {dialog, ask} from "../shared/dialog.js";
import {storedPlan} from "./planModel.js";
import {t} from "../shared/locale.js";
import {savedKey,updateSaved} from "../shared/planStore.js";
import {C,h,btn,icon,local} from "../shared/ui.js";
import {deleteButton} from "../shared/deleteButton.js";
// Store place IDs, not photos or prices. Resolve changing visit data against the current catalogue.
export function stopInfo(p) {
  return {
    id: p.id,
    regions: p.regionIds || [],
    price: p.price ?? p.displayPrice ?? null,
    hours: p.hours || null,
    coordinates: p.lat != null && p.lng != null ? [p.lat, p.lng] : null,
    minutes: p.products?.find((x) => x.type === "체험")?.duration ?? null,
    canCheck: !!p.priceUnit,
    distance: null,
    availability: null,
  };
}
export function savedDate(value) {
  if(!value) return t("저장일 미상");
  const date = new Date(value);
  if(!Number.isFinite(date.getTime())) return t("저장일 미상");
  return [date.getFullYear(), date.getMonth()+1, date.getDate()]
    .map(x=>String(x).padStart(2,"0")).join("/");
}

export class SavedPlans extends C {
  state = {open:false, plans:this.rows()};
  rows(){return local(savedKey(this.props.storage),[]);}
  outside = e => {
    if(this.state.open && !this.root?.contains(e.target) && !e.target.closest("dialog"))
      this.setState({open:false});
  };
  escape = e => {
    if(e.key==="Escape" && this.state.open && !document.querySelector("dialog[open]")){
      this.setState({open:false});
      this.trigger.focus();
    }
  };
  changed = e => {
    if(e.key===null || e.key==="nadeuri-v1:"+savedKey(this.props.storage)) this.setState({plans:this.rows()});
  };
  componentDidMount(){
    document.addEventListener("pointerdown",this.outside);
    document.addEventListener("keydown",this.escape);
    window.addEventListener("storage",this.changed);
  }
  componentWillUnmount(){
    document.removeEventListener("pointerdown",this.outside);
    document.removeEventListener("keydown",this.escape);
    window.removeEventListener("storage",this.changed);
  }
  async persist(change) {
    const plans=await updateSaved(this.props.storage,change);
    if(plans)this.setState({plans});
    return !!plans;
  }
  async save(){
    this.setState({open:false});
    const plan=storedPlan(this.props.plan);
    if(!plan.days.flat().length) return dialog({title:t("일정에 장소를 먼저 담아 주세요.")});
    const name=await dialog({title:t("일정 저장"),field:t("일정 이름"),max:50,action:t("저장")});
    if(!name)return;
    const taken=rows=>rows.some(p=>p.name===name);
    let replace=false;
    const add=()=>this.persist(rows=>!replace&&taken(rows)?null:
      [{name,...plan,savedAt:new Date().toISOString()},...rows.filter(p=>p.name!==name)]);
    try{
      if(!await add()){
        if(!await ask(t("같은 이름의 일정을 덮어쓸까요?")))return;
        replace=true;
        await add();
      }
      this.props.saved(name);
    }catch(e){dialog({title:t(e.message)});}
  }
  render(){
    const {plans,open}=this.state;
    return h("div",{className:"planActions",ref:el=>this.root=el},
      btn([icon("device-floppy"),h("span",null,t("일정 저장"))],()=>this.save(),"btn primary"),
      btn([icon("folder-open"),t("불러오기")],()=>this.setState({open:!open,plans:this.rows()}),
        "btn",{ref:el=>this.trigger=el,"aria-expanded":open,"aria-controls":open?"saved-trips":undefined}),
      open&&h("div",{className:"planMenu",id:"saved-trips",role:"group","aria-label":t("불러오기")},
        !plans.length&&h("small",null,t("저장한 일정이 없어요.")),
        ...plans.map((p,i)=>h("div",{key:p.name,className:"planEntry"},
          btn([h("span",{translate:"no"},(i+1)+". "+p.name),h("small",null,savedDate(p.savedAt))],
            ()=>{this.setState({open:false});this.props.restore(p);},"loadPlan"),
          deleteButton("저장한 일정을 삭제할까요?",()=>this.persist(rows=>rows.filter(x=>x.name!==p.name)),{description:p.name})))));
  }
}

import {h,C,btn,row,api} from "/src/shared/ui.js";
import {picture} from "/src/shared/files.js";
import {t} from "/src/shared/locale.js";
import {ask,dialog} from "/src/shared/dialog.js";
import {LocationEditor} from "/src/features/map.js";
import {periodText,stateText} from "/src/features/festival.js";
import {NOTICE_DAYS,STATE_LABEL,festivalKinds,festivalRun,festivalState,festivalTab,festivalTabs,TAB_LABEL,isClosed,todayInKorea} from "/src/shared/festival.js";
const onePeriod={startsOn:"",endsOn:"",yearly:false,always:false,closedOn:"",noticeDays:NOTICE_DAYS};
const blank={name:"",kind:"축제",address:"",periods:[onePeriod],description:"",hours:"",closedDays:"",displayPrice:"",lat:"",lng:"",cover:"",revision:null};
const fields=x=>({...blank,...x,...(x.event||{}),periods:x.event?.periods.length?x.event.periods:[onePeriod],displayPrice:x.displayPrice??"",lat:x.lat??"",lng:x.lng??""});
export class Festivals extends C{
  state={rows:null,filter:"",draft:null,busy:false,error:"",message:""};
  componentDidMount(){this.load();}
  async load(){
    try{this.setState({rows:await api("admin/festivals")});}
    catch(e){this.setState({error:e.message});}
  }
  edit(x){
    this.setState({draft:x?fields(x):blank,formKey:(this.state.formKey||0)+1,error:"",message:""},()=>this.form?.scrollIntoView({block:"nearest"}));
  }
  async send(path,body,message){
    this.setState({busy:true,error:"",message:""});
    try{
      await api(path,body);
      this.setState({draft:null,message});
      await this.load();
    }catch(e){this.setState({error:e.message});}
    finally{this.setState({busy:false});}
  }
  save(patch={}){
    const {event,linked,...body}={...this.state.draft,...patch};
    return this.send("admin/festivals",body,"저장 완료");
  }
  setPeriod(index,o){
    const {draft}=this.state;
    this.setState({draft:{...draft,periods:draft.periods.map((x,i)=>i===index?{...x,...o}:x)},error:"",message:""});
  }
  async close(index){
    const {periods}=this.state.draft;
    if(await ask(periods[index].yearly?"이번 회차만 종료할까요? 다음 해에는 다시 열려요.":"지금 종료로 표시할까요?"))
      await this.save({periods:periods.map((x,i)=>i===index?{...x,closedOn:todayInKorea()}:x)});
  }
  period(x,index,count){
    const d=this.state.draft,set=o=>this.setPeriod(index,o),mode=x.always?"always":x.yearly?"yearly":"once";
    const ready=x.always||x.startsOn&&x.endsOn>=x.startsOn,event={kind:d.kind,periods:[x]};
    const saved=d.revision&&d.event?.periods.some(p=>p.startsOn===x.startsOn&&p.always===x.always);
    const date=(key,title,min)=>h("label",null,t(title),h("input",{type:"date",value:x[key],min,onChange:e=>set({[key]:e.target.value})}));
    return h("div",{key:index,className:"period"},
      h("label",null,t("여는 방식"),h("select",{value:mode,onChange:e=>{
        set({yearly:e.target.value==="yearly",always:e.target.value==="always"});
      }},h("option",{value:"once"},t("정한 기간만")),h("option",{value:"yearly"},t("매년 같은 날짜")),h("option",{value:"always"},t("상시 운영")))),
      !x.always&&date("startsOn","시작일"),
      !x.always&&date("endsOn","종료일",x.startsOn||undefined),
      !x.always&&h("label",null,t("준비 중 표시 (며칠 전부터)"),
        h("input",{type:"number",min:0,max:365,value:x.noticeDays,onChange:e=>set({noticeDays:e.target.value})})),
      h("div",{className:"row wrap"},
        ready&&h("span",{className:"festival-state "+festivalState(event)},stateText(event)),
        saved&&!isClosed(x)&&festivalState(event)!=="ended"&&btn(t("지금 종료하기"),()=>this.close(index)),
        isClosed(x)&&btn(t("종료 풀기"),()=>set({closedOn:""})),
        count>1&&btn(t("기간 빼기"),()=>this.setState({draft:{...d,periods:d.periods.filter((_,i)=>i!==index)}}),"btn delete")));
  }
  async remove(x){
    const ok=await dialog({title:x.linked?"정한 기간을 지울까요?":"이 축제를 삭제할까요?",description:x.name,action:"삭제",danger:true});
    if(ok)await this.send("admin/festivals/delete",{id:x.id,revision:x.revision},"삭제 완료");
  }
  editor(){
    const {draft:d,busy}=this.state,patch=o=>this.setState({draft:{...this.state.draft,...o},error:"",message:""});
    const input=(key,title,options={})=>h("label",null,t(title),h("input",{type:"text",value:d[key],...options,
      onChange:e=>patch(key==="address"?{address:e.target.value,lat:"",lng:""}:{[key]:e.target.value})}));
    const own=!d.linked;
    return h("fieldset",{disabled:busy,key:this.state.formKey,ref:el=>{this.form=el;}},
      h("h2",null,d.id?d.name:t("새 축제·공연")),
      d.linked&&h("p",{className:"wide"},t("이름과 소개는 콘텐츠 검토에서 고쳐요.")),
      own&&input("name","이름",{maxLength:80}),
      h("label",null,t("종류"),h("select",{value:d.kind,onChange:e=>patch({kind:e.target.value})},
        ...festivalKinds.map(k=>h("option",{key:k,value:k},t(k))))),
      h("div",{className:"wide periods"},h("b",null,t("기간")),
        ...d.periods.map((x,i)=>this.period(x,i,d.periods.length)),
        h("small",null,t("종료일 다음 날 0시부터 종료로 바뀌어요.")+" "+t("준비 중이 되기 전까지는 사용자에게 보이지 않아요.")),
        btn(t("기간 추가"),()=>patch({periods:[...d.periods,onePeriod]}),"btn",{disabled:d.periods.length>=20})),
      own&&input("address","주소",{maxLength:180}),
      own&&input("hours","운영 시간",{maxLength:120}),
      own&&h("label",null,t("휴무일"),h("input",{type:"text",maxLength:120,value:d.closedDays,placeholder:t("예: 매주 화요일"),onChange:e=>patch({closedDays:e.target.value})}),
        h("small",null,t("요일이나 연중무휴로 적으면 일정에 반영돼요."))),
      own&&input("displayPrice","입장료 (원, 무료는 0)",{inputMode:"numeric"}),
      own&&h("label",null,t("사진"),h("input",{type:"file",accept:"image/png,image/jpeg,image/webp",onChange:async e=>{
        const file=e.target.files[0];
        if(!file)return;
        this.setState({busy:true});
        try{patch({cover:await picture(file,1200)});}
        catch(error){this.setState({error:error.message});}
        finally{this.setState({busy:false});}
      }})),
      own&&d.cover&&h("div",{className:"wide"},h("img",{src:d.cover,alt:t("미리보기")}),btn(t("사진 빼기"),()=>patch({cover:""}),"textlink")),
      own&&h("label",{className:"wide"},t("소개"),h("textarea",{rows:5,maxLength:5000,value:d.description,onChange:e=>patch({description:e.target.value})})),
      own&&h("div",{className:"wide"},h(LocationEditor,{address:d.address,lat:d.lat,lng:d.lng,onChange:patch}),
        h("details",null,h("summary",null,t("좌표 직접 입력")),row(input("lat","위도"),input("lng","경도")))),
      h("div",{className:"wide row wrap"},
        btn(t("취소"),()=>this.setState({draft:null,error:""})),
        btn(t("저장"),()=>this.save(),"btn primary")));
  }
  render(){
    const {rows,filter,draft,busy,error,message}=this.state,state=x=>festivalState(x.event),tab=x=>festivalTab(x.event),tabs=[...festivalTabs,"waiting"];
    const list=rows||[],shown=list.filter(x=>!filter||tab(x)===filter)
      .sort((a,b)=>tabs.indexOf(tab(a))-tabs.indexOf(tab(b))||(festivalRun(a.event)?.startsOn||"").localeCompare(festivalRun(b.event)?.startsOn||""));
    return h("section",{className:"festival-admin"},
      row(btn(t("새 축제·공연"),()=>this.edit(null),"btn primary",{disabled:busy}),
        ...["",...tabs].map(k=>btn([t(k?TAB_LABEL[k]:"전체")," ",String(k?list.filter(x=>tab(x)===k).length:list.length)],
          ()=>this.setState({filter:k}),"btn"+(filter===k?" chosen":""),{key:k||"all","aria-pressed":filter===k}))),
      h("p",{role:"status"},t(error||message||"")),
      rows&&!shown.length&&h("p",null,t("등록된 축제나 공연이 없어요.")),
      shown.length>0&&h("div",{className:"festival-table"},h("table",null,
        h("thead",null,h("tr",null,...["이름","종류","기간","상태","관리"].map(k=>h("th",{key:k,scope:"col"},t(k))))),
        h("tbody",null,...shown.map(x=>h("tr",{key:x.id},
          h("td",null,x.name),h("td",null,x.event?t(x.event.kind):"—"),h("td",null,x.event?[periodText(x.event),x.event.periods.length>1&&h("small",{key:"n"}," "+t("외 N개").replace("N",x.event.periods.length-1))]:"—"),
          h("td",null,h("span",{className:"festival-state "+state(x)},t(STATE_LABEL[state(x)]))),
          h("td",null,h("div",{className:"row"},btn(t(x.event?"수정":"기간 정하기"),()=>this.edit(x),"btn",{disabled:busy}),
            x.revision&&btn(t(x.linked?"기간 지우기":"삭제"),()=>this.remove(x),"btn delete",{disabled:busy})))))))),
      draft&&this.editor());
  }
}

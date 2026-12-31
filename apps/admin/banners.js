import {h,C,btn,row,api} from "/src/shared/ui.js";
import {picture} from "/src/shared/files.js";
import {t} from "/src/shared/locale.js";
import {eligible} from "/src/shared/geo.js";
const blank={title:"",text:"",image:"",order:1,active:true,placeId:""};
export class Banners extends C{
  state={rows:[],draft:blank,q:""};
  componentDidMount(){this.load();}
  async load(){
    try{this.setState({rows:await api("admin/banners")});}
    catch(e){this.setState({error:e.message});}
  }
  async save(){
    this.setState({busy:true,error:""});
    try{
      await api("admin/banners",this.state.draft);
      this.setState({draft:blank,q:"",message:t("저장 완료")});
      await this.load();
    }catch(e){this.setState({error:e.message});}
    finally{this.setState({busy:false});}
  }
  render(){
    const {rows,draft:d,q,busy,error,message}=this.state;
    const selected=this.props.items.find(p=>p.id===d.placeId);
    const experiences=selected?.products?.filter(x=>x.type==="체험")||[];
    const patch=o=>this.setState({draft:{...d,...o},message:"",error:""});
    const items=this.props.items.filter(eligible).filter(p=>p.id===d.placeId||
      [p.name,p.category,p.region,...(p.products||[]).map(x=>x.title)].join(" ").toLowerCase().includes(q.toLowerCase()));
    const field=(key,title,type="text")=>h("label",null,t(title),h("input",{type,value:d[key],onChange:e=>patch({[key]:type==="number"?Number(e.target.value):e.target.value})}));
    return h("section",{className:"bannerEdit47"},
      row(btn(t("새 배너"),()=>this.setState({draft:blank,q:"",message:"",error:""}),"btn",{disabled:busy}),
        ...rows.map(x=>btn([String(x.order)," · ",x.title," · ",t(!x.valid?"연결 확인":x.active?"노출":"숨김")],
          ()=>this.setState({draft:{...x,placeId:x.target.placeId||"",experience:x.target.experience||"",program:x.target.type==="program"},q:"",error:"",message:""}),d.id===x.id?"btn primary":"btn",{key:x.id,disabled:busy}))),
      h("fieldset",{disabled:busy,key:d.id||"new"},
        field("title","제목"),field("text","설명"),field("order","노출 순서","number"),
        h("label",null,t("배너 이미지"),h("small",null,t("권장 1600 × 600 px · 8:3")),
          h("input",{type:"file",accept:"image/png,image/jpeg,image/webp",onChange:async e=>{
            const file=e.target.files[0];if(!file)return;
            this.setState({busy:true});
            try{patch({image:await picture(file,1600)});}
            catch(e){this.setState({error:e.message});}finally{this.setState({busy:false});}
          }})),
        d.image&&h("img",{src:d.image.startsWith("data:")?d.image:"/assets/"+d.image+(d.image.endsWith(".svg")?"":".jpg"),alt:t("미리보기")}),
        h("input",{"aria-label":t("장소·체험 검색"),placeholder:t("장소·체험 검색"),value:q,onChange:e=>this.setState({q:e.target.value})}),
        h("select",{value:d.placeId,"aria-label":t("연결 대상"),onChange:e=>patch({placeId:e.target.value,experience:"",program:false})},
          h("option",{value:"",disabled:!d.target?.category},d.target?.category||t("게시된 콘텐츠를 선택해 주세요.")),
          ...items.map(p=>h("option",{key:p.id,value:p.id},p.region," · ",p.name," · ",p.category))),
        !!selected?.priceUnit&&!d.experience&&h("label",null,h("input",{type:"checkbox",checked:!!d.program,
          onChange:e=>patch({program:e.target.checked})}),t("체험 프로그램으로 바로 연결")),
        !!experiences.length&&h("select",{"aria-label":t("체험 프로그램"),value:d.experience||"",onChange:e=>patch({experience:e.target.value,program:false})},
          h("option",{value:""},t("장소 소개")),...experiences.map((x,i)=>h("option",{key:i,value:x.title},x.title))),
        h("label",null,h("input",{type:"checkbox",checked:d.active,onChange:e=>patch({active:e.target.checked})}),t("노출")),
        btn(t("저장"),()=>this.save(),"btn primary")),
      h("p",{role:"status"},t(error||message||"")));
  }
}

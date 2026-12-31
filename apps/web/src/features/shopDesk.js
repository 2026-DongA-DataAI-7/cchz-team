import {postLength} from "../shared/post.js";
import {Post,PostEditor} from "./postEditor.js";
import {PriceInput} from "./listingInputs.js";
import {deleteButton} from "../shared/deleteButton.js";
import {h,C,api,btn,row} from "../shared/ui.js";
import {Upload} from "../shared/photos.js";
import {t} from "../shared/locale.js";
import {won,orderState,photo} from "./store.js";
const states={pending:"검토 중",public:"게시",hidden:"관리자 숨김",private:"판매자 숨김"};
const delivered={sent:"알림 발송",read:"알림 읽음",muted:"알림 수신 거부"};
const split=v=>String(v||"").split(",").map(s=>s.trim()).filter(Boolean);
export class ShopDesk extends C{
  state={answers:{}};
  componentDidMount(){
    this.path=this.props.admin?"admin/store":"partner/store";
    this.load();
    this.timer=setInterval(()=>{if(!document.hidden&&!this.state.busy)this.load();},10000);
  }
  componentWillUnmount(){clearInterval(this.timer);this.seq=null;}
  async load(){
    const token=this.seq=Symbol();
    try{
      const data=await api(this.path);
      if(token===this.seq)this.setState({data});
    }catch(e){if(token===this.seq)this.setState({msg:e.message});}
  }
  async send(body){
    if(this.state.busy)return;
    this.setState({busy:true,msg:""});
    try{
      await api(this.path,body);
      this.setState({msg:"저장 완료",...(body.action==="save"?{draft:null}:{})});
    }catch(e){this.setState({msg:e.message});}
    finally{this.setState({busy:false});this.load();}
  }
  form(d){
    const set=patch=>this.setState({draft:{...(this.state.draft||d),...patch}});
    const field=(key,label,maxLength,required=false)=>h("label",{key},t(label),
      h(maxLength===500?"textarea":"input",{value:d[key]??"",required,...(maxLength?{maxLength}:{type:"number",min:0,step:1}),onChange:e=>set({[key]:e.target.value})}));
    return h("form",{className:"shopEditor",onSubmit:e=>{
      e.preventDefault();
      const {id,revision,originalStock,placeId,title,category,images,description,blocks,caution,refund}=d;
      if(typeof title==="string"&&!title.trim())return this.setState({msg:t("상품명은 1~100자로 입력하세요.")});
      if(typeof category==="string"&&!category.trim())return this.setState({msg:t("상품 분류는 1~40자로 입력하세요.")});
      if(!description?.trim())return this.setState({msg:t("상품 상세 소개 내용을 입력하세요.")});
      if(postLength(d)>20000)return this.setState({msg:t("설명은 20,000자까지 입력하세요.")});
      if(JSON.stringify(d).length>24000000)return this.setState({msg:t("사진 수나 용량을 줄여 주세요.")});
      if(this.state.uploading)return;
      this.send({id,revision,originalStock,placeId,title,category,images,description,blocks,caution,refund,action:"save",price:Number(d.price),stock:Number(d.stock),included:split(d.included),excluded:split(d.excluded)});
    }},
      !d.id&&this.state.data.places?.length>1&&h("select",{required:true,value:d.placeId||"",onChange:e=>set({placeId:e.target.value})},
        h("option",{value:""},t("사업장 선택")),this.state.data.places.map(p=>h("option",{value:p.id,key:p.id},p.name))),
      field("title","상품명",100,true),field("category","상품 분류",40,true),
      h(PriceInput,{label:"가격",positive:true,required:true,value:d.price,change:price=>set({price})}),field("stock","재고",0,true),
      h(Upload,{max:20,list:d.images||[],change:images=>set({images}),label:t("상품 사진")}),
      h(PostEditor,{key:d.id||"new",item:d,label:"상품 상세 소개",change:set,busy:uploading=>this.setState({uploading})}),field("included","포함 사항",400),field("excluded","불포함 사항",400),
      field("caution","유의 사항",500),field("refund","환불 정책",500),
      h("p",null,t("항목은 쉼표로 구분하세요.")),h("p",null,t("저장 후 승인되면 게시됩니다.")),
      this.state.msg&&h("p",{role:"alert",className:"error480"},t(this.state.msg)),
      row(h("button",{className:"btn primary",disabled:this.state.busy||this.state.uploading},t("검토 요청")),btn(t("취소"),()=>this.setState({draft:null}))));
  }
  product(p){
    const action=(label,action)=>btn(t(label),()=>this.send({action,id:p.id,revision:p.revision}),"btn",{disabled:this.state.busy});
    return h("article",{key:p.id,className:"shopLine"},photo(p.image,p.title),
      h("div",null,h("small",null,p.company," · ",p.place||t("미게시")," · ",p.category),h("h3",null,p.title),
        won(p.price)," · ",t("재고")," ",p.stock," · ",t(states[p.state]),!p.stock&&" · "+t("품절"),
        h("details",null,h("summary",null,t("상세정보 더보기")),h(Post,{item:p}),
          h("p",null,t("포함 사항")," ",p.included.join(", ")),h("p",null,t("불포함 사항")," ",p.excluded.join(", ")),
          h("p",null,p.caution),h("p",null,p.refund),p.images.map((src,i)=>h("div",{key:i,className:"shopDetailPhoto"},photo(src,p.title))))),
      this.props.admin?row(p.state==="public"?action("숨김","hide"):p.state!=="private"&&action("승인","approve")):
        row(btn(t("수정"),()=>this.setState({draft:{...p,originalStock:p.stock,included:p.included.join(", "),excluded:p.excluded.join(", ")},msg:""},()=>this.editor?.scrollIntoView({block:"center"}))),
          p.stock>0&&action("품절","soldout"),p.state!=="private"&&action("숨김","hide"),deleteButton("상품을 삭제할까요?",()=>this.send({action:"delete",id:p.id,revision:p.revision}),{description:p.title,disabled:this.state.busy})));
  }
  render(){
    const {data,draft,msg,answers,busy}=this.state;
    const admin=this.props.admin;
    if(!data)return h("p",null,t(msg||"불러오는 중"));
    const {items,orders,questions,place}=data;
    return h("div",{className:"shop475"},h("h2",null,t("중개 주문")," · ",orders.length),
      h("p",null,t("판매자 확인 대기")," ",orders.filter(o=>o.status==="requested").length," · ",t("알림 발송")," ",orders.filter(o=>o.notification!=="muted").length),
      orders.map(o=>h("article",{key:o.id,className:"shopLine"},h("div",null,
        h("small",null,o.company," · ",new Date(o.at).toLocaleString()," · ",t(delivered[o.notification])),
        h("h3",null,o.title," × ",o.quantity," · ",won(o.total)),o.customer," · ",orderState(o.status),h("p",null,o.note)),
        !admin&&o.status==="requested"&&row(...["accepted","declined"].map(status=>btn(orderState(status),()=>this.send({action:"respond",id:o.id,status}),"btn",{disabled:busy}))))),
      questions.map(q=>h("article",{key:q.id,className:"shopLine"},h("strong",null,q.title),q.text,q.answer||row(
        h("input",{placeholder:t("답변"),value:answers[q.id]||"",maxLength:500,onChange:e=>this.setState({answers:{...answers,[q.id]:e.target.value}})}),
        btn(t("답변"),()=>this.send({action:"answer",id:q.id,answer:answers[q.id]}),"btn",{disabled:busy||!answers[q.id]?.trim()})))),
      h("h2",null,t("상품")," · ",items.length),msg&&h("p",{role:"status"},t(msg)),
      !admin&&h("div",{ref:el=>this.editor=el},place?row(data.places?.length>1?"":place,!draft&&btn(t("상품 등록"),()=>this.setState({draft:{},msg:""}),"btn primary")):t("게시된 사업장이 필요해요."),draft&&this.form(draft)),
      items.map(p=>this.product(p)));
  }
}

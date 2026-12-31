import {h,C,api,btn,row} from "../shared/ui.js";
import {t} from "../shared/locale.js";
import {codeFor} from "./phone-code.js";

export class Phone extends C {
  state={number:""};
  serial=0;
  stop(){
    clearInterval(this.timer);
    if(this.tick){
      globalThis.document?.removeEventListener?.("visibilitychange",this.tick);
      globalThis.removeEventListener?.("pageshow",this.tick);
      this.tick=null;
    }
    this.serial++;
  }
  componentWillUnmount(){this.stop();}
  change(number){
    this.stop();
    this.setState({number,expired:false,pending:null,busy:false,notice:"",error:""});
  }
  async copy(){
    const serial=this.serial;
    try{
      await navigator.clipboard.writeText(this.state.pending.text);
      if(serial===this.serial)this.setState({notice:t("복사했어요.")});
    }catch{
      if(serial===this.serial){
        this.field?.select();
        this.setState({notice:t("문구를 선택해 복사해 주세요.")});
      }
    }
  }
  startClock(p,started,wall=Date.now()){
    const remaining=p.expiresAt-p.serverTime;
    const tick=this.tick=()=>{
      const elapsed=Math.max(performance.now()-started,Date.now()-wall);
      const left=Math.max(0,Math.ceil((remaining-elapsed)/1000));
      if(left>0){
        if(left!==this.state.left)this.setState({left});
      }else{
        this.stop();
        this.setState({pending:null,left:0,expired:true,busy:false,notice:"",error:t("시간이 지났어요. 다시 인증해 주세요.")});
      }
    };
    globalThis.document?.addEventListener?.("visibilitychange",tick);
    globalThis.addEventListener?.("pageshow",tick);
    this.timer=setInterval(tick,250);
    tick();
  }
  async run(check){
    if(this.state.busy)return;
    if(!check)this.stop();
    const serial=this.serial,started=performance.now(),wall=Date.now();
    this.setState({busy:true,error:"",notice:"",...(!check?{pending:null,expired:false}:{})});
    try{
      const result=await api(check?"phone/check":"phone/start",{
        account:!!this.props.account,mobileNum:this.state.number,challenge:this.state.pending?.challenge
      });
      if(serial!==this.serial)return;
      if(check){
        this.change("");
        this.props.done(result);
      }else{
        const code=result.demo?null:codeFor(result.text);
        this.setState({pending:{...result,code}});
        this.startClock(result,started,wall);
      }
    }catch(e){if(serial===this.serial)this.setState({error:e.message});}
    finally{if(serial===this.serial)this.setState({busy:false});}
  }
  render(){
    const {pending:p,number,busy,error,left=0,notice}=this.state;
    if(this.props.proof)return row(t("휴대폰 인증 완료"),btn(t("다시 인증"),()=>this.props.done({proof:""})));
    const clock=[Math.floor(left/60),left%60].map(v=>String(v).padStart(2,"0")).join(":");
    const timer=h("div",{className:"smsTime"},h("span",null,t("남은 인증 시간")),h("strong",{role:"timer"},clock));
    return h("div",{className:"phone47"},
      h("strong",null,t("휴대폰 인증")),
      p?h("div",{className:"smsNumber"},h("span",null,"010-****-"+number.replace(/\D/g,"").slice(-4)),
        btn(t("번호 변경"),()=>this.change(number),"btn",{disabled:busy})):
      h("label",null,t("휴대폰 번호"),h("input",{type:"tel",autoComplete:"tel",maxLength:21,
        placeholder:"010-0000-0000",value:number,disabled:busy,onChange:e=>this.change(e.target.value)})),
      !p&&h("small",null,t("실인증 시 번호와 문구를 OCTOMO로 보냅니다.")),
      !p&&h("small",null,t("휴대폰 번호는 본인 확인과 중복 가입 방지에 사용합니다.")),
      (this.state.expired||p?.demo)&&timer,
      p&&(p.demo?h("p",null,t("시연 모드에서는 문자를 보내지 마세요.")):
        h("div",{className:"smsVerify"},
          h("div",{className:"smsQR"},h("strong",null,t("QR 코드를 스캔해 주세요")),
            h("small",null,t("휴대폰 카메라로 스캔한 뒤 문자 앱에서 전송해 주세요.")),
            h("svg",{role:"img","aria-label":t("QR 코드로 문자 보내기"),viewBox:"0 0 "+p.code.size+" "+p.code.size,shapeRendering:"crispEdges"},
              h("rect",{width:"100%",height:"100%",fill:"white"}),h("path",{d:p.code.path,fill:"black"}))),
          timer,
          h("div",{className:"smsDetails"},
            h("small",null,t("QR 스캔이 어려우신가요?")),
            h("div",{className:"smsNumber"},t("수신 번호"),h("strong",null,"1666-3538")),
            h("div",{className:"smsCopy"},h("span",null,t("인증 문구")),
              h("input",{readOnly:true,value:p.text,ref:el=>this.field=el,"aria-label":t("인증 문구"),onFocus:e=>e.target.select()}),
              btn(t("문구 복사"),()=>this.copy(),"btn",{disabled:busy})),
            notice&&h("small",{role:"status"},notice)),
          h("a",{className:"btn primary smsLink",href:p.code.link},t("문자 앱 바로 열기")),
          h("small",null,t("문자를 보낸 뒤 인증 확인을 눌러 주세요.")))),
      h("div",{className:"smsActions"},p&&btn(t("인증 확인"),()=>this.run(true),"btn primary",{disabled:busy}),
        btn(t(p||this.state.expired?"다시 인증":"휴대폰 인증 시작"),()=>this.run(false),p?"btn":"btn primary",{disabled:busy||!number})),
      error&&h("p",{role:"alert"},t(error)));
  }
}

import { h, C, btn, icon, api } from "../shared/ui.js";
import { picture } from "../shared/files.js";
import { Avatar } from "./avatar.js";
import { Portrait, Names } from "./showcase.js";
import { countText, Switches } from "./events.js";
export class MemberMenu extends C {
  state = { open: false, count: null, failed: false };
  close = (e) => {
    if (e.key === "Escape" || (e.type === "pointerdown" && !this.el?.contains(e.target)))
      this.setState({ open: false });
  };
  seq = 0;
  async sync() {
    const n = ++this.seq;
    const owner = this.props.user.id;
    try {
      const { notifications } = await api("notifications");
      if (n === this.seq && owner === this.props.user.id)
        this.setState({ count: notifications.filter((x) => !x.readAt).length, failed: false });
    } catch {
      // A failed fetch is not evidence that there are no unread messages.
      if (n === this.seq && owner === this.props.user.id) this.setState({ failed: true });
    }
  }
  componentDidUpdate(prev) {
    if (prev.user.id !== this.props.user.id) {
      this.setState({count:null, failed:false, open:false});
      this.sync();
    } else if (prev.inbox !== this.props.inbox || prev.user !== this.props.user || prev.page !== this.props.page) this.sync();
  }
  componentDidMount() {
    this.sync();
    this.signal = () => this.sync();
    window.addEventListener("inbox-change", this.signal);
    window.addEventListener("focus", this.signal);
    window.addEventListener("pageshow", this.signal);
    this.timer = setInterval(this.signal, 12000);
    document.addEventListener("pointerdown", this.close);
    document.addEventListener("keydown", this.close);
  }
  componentWillUnmount() {
    this.seq++;
    clearInterval(this.timer);
    window.removeEventListener("inbox-change", this.signal);
    window.removeEventListener("focus", this.signal);
    window.removeEventListener("pageshow", this.signal);
    document.removeEventListener("pointerdown", this.close);
    document.removeEventListener("keydown", this.close);
  }
  choose = (k) => {
    this.setState({open:false});
    k === "logout" ? this.props.logout() : this.props.select(k);
  };
  render() {
    const { user } = this.props;
    const { open, count, failed } = this.state;
    const glyph = (d) => h("svg", {className:"ico", viewBox:"0 0 24 24", "aria-hidden":true}, h("path", {d}));
    return h("div", {className:"account4 account42", ref:e=>this.el=e,
      onBlur:e=>{ if (e.relatedTarget && !this.el?.contains(e.relatedTarget)) this.setState({open:false}); }},
      btn([h(Portrait,{user}), h("strong", {translate:"no"}, user.nickname), glyph(open?"m6 15 6-6 6 6":"m6 9 6 6 6-6")],
        ()=>{this.setState({open:!open}); if (!open) this.sync();}, "head-account btn", {"aria-expanded":open,"aria-label":"마이페이지"}),
      count > 0 && btn(countText(count), ()=>this.choose("support"), "badge4 badge42", {"aria-label":"알림 바로가기 · 읽지 않은 알림 " + count + "개", title:failed?"최근 확인한 알림 수 · 다시 확인 중":"알림 바로가기"}),
      open && h("nav", {"aria-label":"프로필 메뉴"},
        h("div", {className:"menuWho42"}, h(Portrait,{user}), h("div",null,
          h("div",{className:"menuName"},h("strong",{translate:"no"},user.nickname), user.tag && h("small",null,"#"+user.tag)),
          h(Names,{user}),
          btn("프로필 변경",()=>this.choose("profile"),"textlink"))),
        ...[
          ["overview","마이페이지", "home"], ["transactions","예약 내역","bag"],
          ["reviews","작성한 리뷰", "star"], ["preferences","취향 설정","palette"],
          ["support","알림","bell"], ["security","설정","settings"], ["logout","로그아웃","exit"]
        ].map(([k,title,i])=>btn([i==="bell"?glyph("M5 10a7 7 0 0 1 14 0v4l2 4H3l2-4z M10 21h4"):i==="star"?glyph("m12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"):i==="settings"?glyph("M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2 2m8.8 8.8 2 2m0-12.8-2 2m-8.8 8.8-2 2M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"):i==="exit"?glyph("M10 4H4v16h6m4-13 5 5-5 5m-6-5h11"):icon(i),h("span",null,title),k==="support"&&count>0&&h("span",{className:"bubble41"},countText(count))],()=>this.choose(k),"menuLink42",{key:k})),
        failed && h("small",{className:"menuStatus42",role:"status"},"알림 조회를 다시 시도하고 있어요.")));
  }
}
export class ProfilePhoto extends C {
  state = { busy: false };
  draw() {
    const { img, x, y, zoom } = this.state;
    if (!this.canvas || !img) return;
    const size = Math.min(img.width, img.height) / zoom;
    this.canvas
      .getContext("2d")
      .drawImage(
        img,
        ((img.width - size) * x) / 100,
        ((img.height - size) * y) / 100,
        size,
        size,
        0,
        0,
        320,
        320,
      );
  }
  async photo(file) {
    if (!file) return;
    this.setState({ busy: true, error: "" });
    try {
      const src = await picture(file, 1024);
      const img = new Image();
      img.src = src;
      await img.decode();
      this.setState({ img, x: 50, y: 50, zoom: 1 }, () => this.draw());
    } catch (e) {
      this.setState({ error: e.message });
    } finally {
      this.setState({ busy: false });
    }
  }
  render() {
    const { user, save } = this.props;
    const { busy, img, error } = this.state;
    const apply = async (data) => {
      this.setState({busy:true,error:""});
      try { return await save(data); }
      finally { this.setState({busy:false}); }
    };
    return h("div", {className:"profile4 profile42"},
      h("div", {className:"profileHero42"}, h(Avatar,{user}),
        h("div", {className:"profileActions42"},
          h("strong", {translate:"no"}, user.nickname),
          h("small",null,"프로필 사진"),
          h("div", {className:"profileButtons42"},
            btn("사진 변경",()=>this.file?.click(),"btn primary",{disabled:busy}),
            user.avatar && btn("기본 이미지로 복원",()=>apply({avatar:""}),"btn",{disabled:busy})),
          h("small",null,"JPG · PNG · WEBP"),
          h("input",{type:"file",hidden:true,ref:e=>this.file=e,disabled:busy,accept:"image/png,image/jpeg,image/webp",onChange:e=>{this.photo(e.target.files[0]);e.target.value="";}}))),
      img && h("div",{className:"crop41 crop42"},h("h4",null,"사진 미리보기 및 자르기"),
        h("canvas",{width:320,height:320,ref:el=>this.canvas=el}),
        h("div",{className:"cropControls42"}, ...["zoom","x","y"].map((k,i)=>h("label",{key:k},["확대","가로 위치","세로 위치"][i],h("input",{type:"range",min:i?0:1,max:i?100:4,step:i?1:0.05,value:this.state[k],onChange:e=>this.setState({[k]:+e.target.value},()=>this.draw())})))),
        h("div",{className:"profileButtons42"},btn("사진 저장",async()=>{if(await apply({avatar:this.canvas.toDataURL("image/jpeg",.85)}))this.setState({img:null});},"btn primary",{disabled:busy}),btn("취소",()=>this.setState({img:null}),"btn",{disabled:busy}))),
      h("section",{className:"default42"},h("h4",null,"기본 이미지"),
        h("div",{className:"avatarChoices42",role:"group","aria-label":"기본 이미지 선택"},
          ...[["neutral","기본"],["blue","남성"],["pink","여성"]].map(([tint,label])=>btn([h(Avatar,{user:{tint}}),h("span",null,label)],()=>apply({tint,avatar:""}),"avatarOption42",{key:tint,"aria-pressed":!user.avatar&&(user.tint||"neutral")===tint,disabled:busy})))),
      error&&h("p",{role:"alert",className:"profileError42"},error));
  }
}
export const Notices = Switches;

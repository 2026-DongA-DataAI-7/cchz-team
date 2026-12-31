import {categoryFilter} from "/src/features/categoryFilter.js";
import {correctionsFor,classify,matchesCategory} from "/src/shared/categories.js";
import {t} from "/src/shared/locale.js";
import { LocationEditor } from "/src/features/map.js";
import { point } from "/src/shared/geo.js";
import { h, C, btn, row } from "/src/shared/ui.js";
const norm = (s) =>
  String(s || "")
    .replace(/\s/g, "")
    .toLowerCase();
export class Quality extends C {
  state = { q: "", missingCoords:false, draft: null, pane: "기본정보", mediaReason: "", busy: false, error: "", preview: null };
  render() {
    const { office: o, rows, audit } = this.props,
      { q, draft: x } = this.state;
    const update = (b) => this.setState({ draft: { ...x, ...b } });
    const field = (k, label, type = "text") =>
      h(
        "label",
        { key: k },
        label,
        h(type === "textarea" ? "textarea" : "input", {
          type,
          value: x[k] ?? "",
          onChange: (e) => update(k==="address"&&e.target.value!==x[k]?{address:e.target.value,lat:"",lng:""}:{ [k]: e.target.value }),
        }),
      );
    const live = x && rows.find(p=>p.id===x.id);
    const mediaAction = async (action,mediaId) => {
      if(this.state.busy)return;
      if(!this.state.mediaReason.trim()){this.setState({error:"수정 사유를 입력하세요."});return;}
      this.setState({busy:true,error:""});
      try {if(await o.save("admin/media",{id:x.id,action,mediaId,reason:this.state.mediaReason},true))this.setState({mediaReason:""});}
      catch(e){this.setState({error:e.message});}finally{this.setState({busy:false});}
    };
    const candidates = x
      ? rows.filter(
          (p) =>
            p.id !== x.id &&
            (norm(p.name) === norm(x.name) ||
              (x.address && norm(x.address) === norm(p.address))),
        )
      : [];
    return h(
      "section",
      null,
      h("h2", null, "콘텐츠 관리"),
      row(...categoryFilter(this.state,v=>this.setState(v))),
      h("input", {
        className: "query",
        placeholder: "제목, 주소, 식별자, 출처",
        value: q,
        onChange: (e) => this.setState({ q: e.target.value }),
      }),
      h("label",{className:"row"},h("input",{type:"checkbox",checked:this.state.missingCoords,onChange:e=>this.setState({missingCoords:e.target.checked})}),"좌표 미등록만 보기"),
      x &&
        h(
          "div",
          { className: "editor quality44", ref: (e) => (this.el = e) },
          h("div",{className:"quality44head"},h("div",null,h("h3",null,x.name),h("small",null,x.source+" · "+(x.partnerProvided?"입점":"일반 소개")),h("details",null,h("summary",null,"식별자 확인"),h("p",null,x.id),x.sourceId&&x.sourceId!==x.id&&h("p",null,"출처 ID: "+x.sourceId))),btn("닫기",()=>this.setState({draft:null}))),
          h("nav",{className:"quality44tabs","aria-label":"콘텐츠 수정 항목"},...["기본정보","사진 관리","상세정보","태그·체험·상품","변경 이력"].map(t=>btn(t,()=>this.setState({pane:t,error:""}),this.state.pane===t?"btn primary":"btn",{key:t}))),
          this.state.pane === "기본정보" && h("div",{className:"quality44body"},
          h(
            "div",
            { className: "fields39" },
            field("name", "이름"),
            field("address", "주소"),
            field("region", "지역"),
            field("lat", "위도"),
            field("lng", "경도"),
            h(LocationEditor,{address:x.address,lat:x.lat,lng:x.lng,onChange:update}),
            field("hours", "영업시간"),
            field("displayPrice", "안내 가격 (원)", "number"),
            !!x.priceUnit && field("price", "예약 단가 (원)", "number"),
            field("checked", "마지막 정보 확인일", "date"),
            field("imageSource", "사진 출처"),
            field("rights", "사진 이용 권한"),
            field("duplicateOf", "중복 대상 ID"),
            h(
              "label",
              null,
              "영업 상태",
              h(
                "select",
                {
                  value: x.operation,
                  onChange: (e) => update({ operation: e.target.value }),
                },
                ...["미확인", "정상 영업", "휴업", "폐업"].map((v) =>
                  h("option", { key: v }, v),
                ),
              ),
            ),
            h(
              "label",
              null,
              "게시 상태",
              h(
                "select",
                {
                  value: x.suspended ? "중지" : "공개",
                  onChange: (e) =>
                    update({ suspended: e.target.value === "중지" }),
                },
                h("option", null, "공개"),
                h("option", null, "중지"),
              ),
            ),
          ),
          !!candidates.length &&
            h(
              "div",
              null,
              "이름 또는 주소가 같은 콘텐츠",
              ...candidates.map((p) =>
                btn(
                  p.name + " · " + p.id,
                  () => update({ duplicateOf: p.id }),
                  "btn",
                  { key: p.id },
                ),
              ),
            ),
          field("description", "소개", "textarea"),
          field("reason", "수정 사유"),
          row(
            btn(
              "변경 저장",
              async () => {
                const {
                  id,
                  price,
                  priceUnit,
                  name,
                  address,
                  region,
                  lat,
                  lng,
                  hours,
                  checked,
                  imageSource,
                  rights,
                  duplicateOf,
                  operation,
                  suspended,
                  description,
                  reason,
                  displayPrice,
                } = x;
                if (
                  await o.save("admin/quality", {
                    id,
                    name,
                    address,
                    region,
                    lat,
                    lng,
                    hours,
                    checked,
                    imageSource,
                    rights,
                    duplicateOf,
                    operation,
                    suspended,
                    description,
                    reason,
                    displayPrice,
                    unitPrice:
                      priceUnit &&
                      +price !== rows.find((r) => r.id === id).price
                        ? +price
                        : undefined,
                  })
                )
                  this.setState({ draft: null });
              },
              "btn primary",
            ),
            btn("닫기", () => this.setState({ draft: null })),
          ),
          ),
          this.state.pane === "사진 관리" && h("div",{className:"quality44body"},
            h("h3",null,"사진 관리"),h("p",null,"공개 중지는 원본을 보존하며 해당 콘텐츠의 공개 화면에서만 숨깁니다."),
            h("label",null,"수정 사유",h("input",{value:this.state.mediaReason,maxLength:200,onChange:e=>this.setState({mediaReason:e.target.value})})),
            this.state.error&&h("p",{role:"alert"},this.state.error),
            row(btn("기본 대표 사진으로 복원",()=>mediaAction("resetRepresentative"),"btn",{disabled:this.state.busy})),
            h("div",{className:"quality44photos"},...(live?.media||[]).map(m=>h("article",{key:m.id,className:"quality44photo"},btn(h("img",{src:m.src,alt:m.labels.join(" · ")}),()=>this.setState({preview:m.id}),"quality44imageButton",{"aria-label":"사진 확대"}),h("strong",null,m.labels.join(" · ")),h("small",null,m.hidden?"공개 중지":m.representative?"대표 사진 지정":"공개"),row(btn(m.hidden?"공개 복구":"공개 중지",()=>mediaAction(m.hidden?"restore":"hide",m.id),"btn",{disabled:this.state.busy}),!m.hidden&&!m.representative&&btn("대표 사진 지정",()=>mediaAction("representative",m.id),"btn",{disabled:this.state.busy}))))),!(live?.media||[]).length&&h("p",null,"등록된 사진이 없습니다."),
            this.state.preview&&live?.media?.some(m=>m.id===this.state.preview)&&h("div",{className:"quality44viewer",role:"dialog","aria-modal":true,"aria-label":"사진 크게 보기",onKeyDown:e=>{if(e.key==="Escape")this.setState({preview:null})}},h("img",{src:live.media.find(m=>m.id===this.state.preview).src,alt:"등록 이미지"}),row(btn("이전",()=>this.setState({preview:live.media[(live.media.findIndex(m=>m.id===this.state.preview)+live.media.length-1)%live.media.length].id})),btn("다음",()=>this.setState({preview:live.media[(live.media.findIndex(m=>m.id===this.state.preview)+1)%live.media.length].id})),btn("닫기",()=>this.setState({preview:null}),"btn",{autoFocus:true})))),
          this.state.pane === "상세정보" && h("div",{className:"quality44body"},h("h3",null,"분류별 상세정보"),
            h("label",null,t("세부 분류"),h("select",{value:classify(x),onChange:e=>update({subcategory:e.target.value})},
              ...correctionsFor(x.category).map(k=>h("option",{key:k,value:k},t(k))))),h("div",{className:"fields39"},...["휴무일","시설·편의정보","세부 유형","작가·양조장 소개","소재","제작기법","주종","체크인","체크아웃","문양","역사","행사","방문 안내","주차·교통"].map(k=>{return h("label",{key:k},k,h("textarea",{value:x.info?.[k]||"",maxLength:1000,onChange:e=>update({info:{...x.info,[k]:e.target.value}})}))})),field("reason","수정 사유"),btn("상세정보 저장",async()=>{if(await o.save("admin/quality-info",{id:x.id,subcategory:classify(x),info:Object.fromEntries(Object.entries(x.info||{}).filter(([k,v])=>v!==(live?.info||{})[k])),reason:x.reason}))this.setState({draft:null})},"btn primary")),
          this.state.pane === "태그·체험·상품" && h("div",{className:"quality44body"},h("h3",null,"등록 태그"),h("p",null,(live?.tags||[]).join(" · ")||"등록 태그 없음"),btn("통합 태그 관리",()=>o.go(4)),h("h3",null,"체험 및 상품"),o.table(live?.products||[],{유형:"type",이름:"title",가격:"price",소요시간:"duration",설명:"description"}),h("small",null,"예약·상품 변경은 기존 업무 기능에서 처리합니다.")),
          this.state.pane === "변경 이력" && o.logs(audit.filter(a=>String(a.target).includes("("+x.id+")"))),
        ),
      o.table(
        rows.filter((p) =>
          matchesCategory(p,this.state.child||this.state.group) && (!this.state.missingCoords || !point(p)) && norm([p.name, p.id, p.address, p.source].join(" ")).includes(norm(q)),
        ),
        {
          제목: "name",
          분류: p=>h("span",null,t(p.group)," · ",t(classify(p))),
          출처: "source",
          식별자: (p) => h("span",{title:p.id},p.id.length>24?p.id.slice(0,15)+"…":p.id),
          "영업 상태": (p) => p.operation || "미확인",
          "게시 상태": (p) => p.suspended ? "게시 중지" : "공개",
          관리: (p) =>
            btn("수정", () =>
              this.setState(
                {
                  pane: "기본정보", mediaReason: "", error: "", preview:null,
                  draft: {
                    ...p,
                    operation: p.operation || "미확인",
                    reason: "",
                  },
                },
                () => this.el?.scrollIntoView(),
              ),
            ),
        },
      ),
    );
  }
}

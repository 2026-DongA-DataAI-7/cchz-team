import {postLength,isRich} from "/src/shared/post.js";
import {PostEditor,Post} from "/src/features/postEditor.js";
import {PriceInput, ClosedDays, Hours, Visit, MultiChoice, parseHours, hoursText} from "/src/features/listingInputs.js";
import {deleteButton} from "/src/shared/deleteButton.js";
import { partnerOptions, parentOf, classify, parents, listingCategory } from "/src/shared/categories.js";
import {t} from "/src/shared/locale.js";
import { LocationEditor } from "/src/features/map.js";
import { ask } from "/src/shared/dialog.js";
import { h, C, row, btn, tag } from "/src/shared/ui.js";
import { Upload } from "/src/shared/photos.js";
import { Products } from "/src/features/products.js";
import { MenuBoard } from "/src/features/menuBoard.js";
import { Gallery } from "/src/features/gallery.js";
const localType = {관광지:"행사",전통놀이:"체험",공방:"체험",전통주:"체험",숙소:"객실",음식:"메뉴"};
const specifics = {관광지:["역사","행사"],전통놀이:[],공방:[],전통주:["주종"],숙소:["체크인","체크아웃"],소장거리:["문양"],음식:[]};
// 새 항목임을 서버가 알 수 있게 번호를 붙인다. 이름이나 순서를 바꿔도 번호는 그대로다.
const newId = () => "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const tabName = {상품:"스토어 상품",체험:"체험 프로그램",행사:"행사",객실:"객실",메뉴:"메뉴"};
const grid = (...children) => h("div", { className: "fields39" }, ...children);
function preview(s) {
  return h(
    "section",
    null,
    h("h2", null, s.name),
    h("small",null,t(parentOf(s.category))," · ",t(classify(s))),
    s.cover || s.photos?.length || s.products?.some((x) => x.image)
      ? h(Gallery, { place: { ...s, id: s.id || "preview" } })
      : null,
    s.blocks?.length?h(Post,{item:s}):h("p",{className:"plain480",translate:"no"},s.description),
    h(
      "p",
      null,
      [
        s.address,
        s.hours,
        s.displayPrice != null && s.displayPrice !== ""
          ? Number(s.displayPrice).toLocaleString() + "원"
          : null,
      ]
        .filter(Boolean)
        .join(" · "),
    ),
    ...Object.entries(s.info || {})
      .filter(([k, v]) => v)
      .map(([k, v]) => h("p", { key: k }, k + " · " + v)),
    row(...s.tags.map(tag)),
    h(Products, { rows: (s.products || []).filter((x) => x.type !== "메뉴") }),
    (s.category === "음식" || s.products?.some((x) => x.type === "메뉴")) &&
      h("section", null, h("h2", null, t("메뉴")), h(MenuBoard, { rows: (s.products || []).filter((x) => x.type === "메뉴") })),
  );
}
export class Entry extends C {
  mappedTags(names=[]){
    return names.map(n=>this.props.tags.find(t=>t.name===n||t.aliases?.includes(n))?.name||n);
  }
  initial(entry){
    return {category:"공방",photos:[],products:[],info:{},...entry,hourPair:parseHours(entry?.hours),tags:this.mappedTags(entry?.tags),tab:0};
  }
  state=this.initial(this.props.entry);
  componentDidUpdate(prev) {
    const {entry,tags}=this.props;
    if(prev.entry?.id!==entry?.id||prev.entry?.revision!==entry?.revision){
      const clear=Object.fromEntries(Object.keys(this.state).map(k=>[k,undefined]));
      this.setState({...clear,...this.initial(entry)});
    }else if(prev.tags!==tags)this.setState({tags:this.mappedTags(this.state.tags)});
  }
  pending=0;
  busy=active=>{
    this.pending+=active?1:-1;
    this.setState({uploading:this.pending>0});
  };
  save(submit){
    if(this.pending)return;
    const {tab,hourPair,formError,uploading,...draft}=this.state;
    const error=(tab,formError)=>this.setState({tab,formError},()=>this.notice?.scrollIntoView({block:"center"}));
    const items=[...new Set([localType[draft.category],...draft.products.map(x=>x.type),"상품"].filter(Boolean))];
    for(const [k,label,max] of [["name","장소 이름",80],["address","도로명 주소",180],["region","지역",30],["description","사업장 소개",20000]]){
      const value=draft[k]||"";
      if(submit&&k!=="region"&&!value.trim())return error(0,t(label)+" · "+t("필수 항목입니다."));
      if((k==="description"?postLength(draft):value.length)>max)return error(0,t(label)+" · "+max+t("자까지 입력하세요."));
    }
    for(const [k,v] of Object.entries(draft.info))if(v.length>1000)return error(["세부 유형","제작기법","작가·양조장 소개"].includes(k)?0:2,t(k)+" · 1000"+t("자까지 입력하세요."));
    const count={};
    for(const x of draft.products){
      count[x.type]=(count[x.type]||0)+1;
      const index=3+items.indexOf(x.type),prefix=t(tabName[x.type])+" "+count[x.type]+" · ";
      if(submit&&!x.title.trim())return error(index,prefix+t("이름을 입력하세요."));
      if(x.title.length>100)return error(index,prefix+t("이름은 100자까지 입력하세요."));
      if(postLength(x)>20000)return error(index,prefix+t("설명은 20,000자까지 입력하세요."));
      if(x.stock!==""&&x.stock!=null&&(!Number.isInteger(+x.stock)||+x.stock<0||+x.stock>999999))return error(index,prefix+t("재고는 0~999999개로 입력하세요."));
      if(x.duration!==""&&x.duration!=null&&(!Number.isInteger(+x.duration)||+x.duration<0||+x.duration>1440))return error(index,prefix+t("소요 시간은 0~1440분입니다."));
    }
    if(hourPair && hoursText(hourPair)===null)
      return error(2,t("시작과 종료 시간을 확인해 주세요."));
    const goods=draft.products.filter(x=>x.type==="상품"&&x.title.trim());
    if(new Set(goods.map(x=>x.title.trim())).size!==goods.length)
      return error(3+items.indexOf("상품"),t("같은 이름의 상품이 있어요."));
    const payload={...draft,subcategory:classify(draft),tagRevision:this.props.tagRevision,submit};
    if(JSON.stringify(payload).length>20000000){
      return error(tab,t("사진 수나 용량을 줄여 주세요."));
    }
    this.setState({formError:""});
    this.props.save(payload);
  }
  render() {
    const s = this.state,
      a = this.props,
      activeTags = s.tags.filter(n=>a.tags.some(t=>t.name===n)),
      items = [...new Set([localType[s.category],...s.products.map(x=>x.type),"상품"].filter(Boolean))],
      set = (b) => this.setState({formError:"",...b});
    const info=(key,value)=>set({info:{...s.info,[key]:value}});
    const field = (k, label = k, source = s, update = set, type = "text") =>
      h(
        "label",
        { key: k },
        label,
        h(type === "textarea" ? "textarea" : "input", {
          type,
          value: source[k] ?? "",
          onChange: (e) => update(k==="address"&&e.target.value!==source[k]?{address:e.target.value,lat:"",lng:""}:{ [k]: e.target.value }),
        }),
      );
    const panes = [
      "기본정보",
      "사진",
      "세부 정보",
      ...items.map(k=>t(tabName[k])),
      "미리보기",
    ];
    const panel = [
      () =>
        h(
          "div",
          null,
          grid(
            field("name", "장소 이름"),
            h(
              "label",
              null,
              "분류",
              h(
                "select",
                {
                  disabled: !!a.live,
                  value: parentOf(s.category),
                  onChange: async (e) => {
                    const category = listingCategory(e.target.value);
                    if (
                      (s.products.length || Object.keys(s.info).length) &&
                      !(await ask("분류별 정보와 항목을 초기화할까요?"))
                    )
                      return;
                    set({ category, products: [], info: {}, subcategory:partnerOptions(category)[0] });
                  },
                },
                ...parents.map(k => h("option", { key: k, value: k }, t(k)),
                ),
              ),
            ),
            h("label",null,t("세부 분류"),h("select",{
              value:classify(s),onChange:e=>{
                const child=e.target.value;
                const category=listingCategory(parentOf(s.category),child);
                set({category,subcategory:child});
              }
            },...(a.live?partnerOptions(s.category):partnerOptions(parentOf(s.category))).map(k=>h("option",{key:k,value:k},t(k))))),
            field("region", "지역 (주소로 확인되지 않을 때)"),
            field("address", "도로명 주소"),

          ),
          h(LocationEditor,{address:s.address,lat:s.lat,lng:s.lng,onChange:set}),
          h("details",{className:"coords479"},
            h("summary",null,t("좌표 직접 입력")),grid(field("lat",t("위도")),field("lng",t("경도")))) ,
          row(h("h3",null,t("사업자 소개")),btn(t("운영 시간·가격 수정"),()=>set({tab:2}),"textlink")),
          h(PostEditor,{label:"사업장 소개",item:s,change:set,busy:this.busy}),
          ["공방","전통주","소장거리"].includes(s.category)&&h("small",null,t("만드는 과정이나 재료도 함께 소개해 주세요.")),
          ...["작가·양조장 소개","제작기법","세부 유형"].filter(k=>a.entry?.info?.[k]).map(k=>
            field(k,t(k),s.info,b=>set({info:{...s.info,...b}}),"textarea")),

        ),
      () =>
        h(
          "div",
          null,
          h(Upload, {
            max: 1,
            label: "대표 사진",
            list: s.cover ? [s.cover] : [],
            change: (l) => set({ cover: l[0] || "" }),
          }),
          h(Upload, {
            label: s.category === "음식" ? "메뉴판 및 추가 사진" : "추가 사진",
            max: 20,
            list: s.photos,
            change: (photos) => set({ photos }),
          }),
        ),
      () =>
        h(
          "div",
          null,
          h("div",{className:"operating479"},
            h(Hours,{label:s.category==="관광지"?"관람시간":"영업시간",value:s.hours,pair:s.hourPair,
              change:hourPair=>set({hourPair,hours:hoursText(hourPair)??"",formError:""})}),
            h(PriceInput,{label:({관광지:"입장료",숙소:"숙박 요금"})[s.category]||"안내 가격",
              value:s.displayPrice,change:displayPrice=>set({displayPrice})})),
          h(Visit,{value:s.info["방문 안내"],change:v=>info("방문 안내",v)}),
          h(ClosedDays,{value:s.info["휴무일"],change:v=>info("휴무일",v)}),
          grid(...["주차·교통",...specifics[s.category]].map(k=>
            field(k,t(k),s.info,b=>set({info:{...s.info,...b}})))),
          h(MultiChoice,{label:"시설·편의정보",value:s.info["시설·편의정보"],
            options:["주차 가능","무선 인터넷","화장실","휠체어 접근","유아 의자","반려동물 동반"],
            change:v=>info("시설·편의정보",v)}),
          ["공방","전통주","소장거리"].includes(s.category)&&h(MultiChoice,{label:"소재",value:s.info["소재"],
            options:s.category==="전통주"?["쌀","보리","밀","누룩","과일"]:["나무","흙","금속","한지","자개","천","유리"],
            change:v=>info("소재",v)}),
          h("h3", null, "문화 태그 " + activeTags.length + "/15"),
          row(
            ...a.tags.map((t) =>
              btn(
                t.name,
                () =>
                  set({
                    tags: s.tags.includes(t.name)
                      ? s.tags.filter((n) => n !== t.name)
                      : activeTags.length < 15 ? [...s.tags, t.name] : s.tags,
                  }),
                s.tags.includes(t.name) ? "pill active" : "pill",
                { key: t.id },
              ),
            ),
          ),
        ),
      ...items.map(type=>()=>h("section",{className:"items479",key:type},
          type==="상품"&&h("p",null,t("판매할 상품만 등록해 주세요.")),
          type==="상품"&&a.live&&btn(t("스토어 상품 관리"),async()=>{
            if(await ask(t("저장하지 않은 변경을 버리고 이동할까요?")))a.openStore();
          },"textlink"),
          ...s.products.map((x, i) => {
            if(x.type!==type)return null;
            const ordinal=s.products.slice(0,i+1).filter(y=>y.type===type).length;
            if(type==="상품"&&x.storeId)return h("article",{key:i},h("strong",{translate:"no"},x.title),
              h("small",null,t("연결된 상품은 스토어 상품 관리에서 수정하세요.")));
            const update = (b) =>
              set({
                products: this.state.products.map((r, j) =>
                  i === j ? { ...r, ...b } : r,
                ),
              });
            return h(
              "fieldset",
              { key: i },
              h("legend", null, t(tabName[type]) + " " + ordinal),
              grid(
                field("title", t(x.type + " 이름"), x, update),
                h(PriceInput,{label:"가격",value:x.price,change:price=>update({price})}),
                x.type === "상품" &&
                  field("stock", "재고", x, update, "number"),
                x.type === "체험" &&
                  field("duration", "소요 시간 (분)", x, update, "number"),
                type === "메뉴" &&
                  h("label",null,t("메뉴 분류"),h("input",{value:x.group??"",maxLength:20,placeholder:t("예: 식사, 음료"),
                    onChange:e=>update({group:e.target.value})})),
              ),
              type==="메뉴"&&h("div",{className:"menuFlags"},...[["best","대표 메뉴"],["soldOut","품절"]].map(([k,label])=>
                h("label",{key:k},h("input",{type:"checkbox",checked:!!x[k],onChange:e=>update({[k]:e.target.checked})}),t(label)))),
              type==="메뉴"&&!isRich(x)
                ?h("label",null,t("설명"),h("textarea",{value:x.description??"",maxLength:500,rows:3,onChange:e=>update({description:e.target.value,blocks:[]})}))
                :h(PostEditor,{item:x,label:"설명",change:update,busy:this.busy}),
              h(Upload, {
                max: 1,label:t("대표 사진"),
                list: x.image ? [x.image] : [],
                change: (l) => update({ image: l[0] || "" }),
              }),
              deleteButton("항목을 삭제할까요?", () =>
                set({ products: s.products.filter((_, j) => i !== j) }),{disabled:s.uploading},
              ),
            );
          }),
          btn(t(type+" 추가"),()=>set({products:s.products.concat({id:newId(),type,title:"",...(type==="메뉴"&&{group:s.products.filter(x=>x.type===type).at(-1)?.group||""})}),formError:""}),
            "btn",{disabled:s.products.filter(x=>(x.type==="메뉴")===(type==="메뉴")).length>=(type==="메뉴"?100:20)}),
        )),
      () => preview({...s,tags:activeTags}),
    ];
    const reviewing = a.entry?.state === "검토 중", locked = reviewing && !a.live;
    return h(
      "div",
      { className: "editor" },
      h("strong", null, a.live&&reviewing?t("상호와 위치를 검토하고 있어요."):a.entry?.state || "새 사업장"),
      a.live&&h("p",{className:"hint"},t("저장하면 바로 게시돼요. 상호와 위치만 관리자가 확인해요.")),
      row(
        ...panes.map((v, i) =>
          btn(v, () => set({ tab: i }), i === s.tab ? "pill active" : "pill", {
            key: i,disabled:s.uploading,
          }),
        ),
      ),
      s.formError&&h("p",{role:"alert",className:"error480",ref:el=>this.notice=el},s.formError),
      panel[s.tab](),
      !locked &&
        row(
          !reviewing&&btn("임시 저장", () => this.save(false),"btn",{disabled:s.uploading}),
          btn(
            a.live?t("저장하고 게시"):"게시 승인 요청",
            () => this.save(true),
            "btn primary",{disabled:s.uploading},
          ),
        ),
    );
  }
}
class SetupPrice extends C {
  state={price:""};
  render(){return h(PriceInput,{name:"unitPrice",label:"예약 가격",required:true,value:this.state.price,change:price=>this.setState({price})});}
}
export function Setup({ save }) {
  return h(
    "form",
    {
      className: "editor",
      onSubmit: (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target));
        save({
          ...data,
          times: data.times
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
        });
      },
    },
    h("h2", null, "예약 설정"),
    h(
      "select",
      { name: "type", required: true },
      h("option", { value: "" }, "예약 유형 선택"),
      h("option", { value: "person" }, "인원제"),
      h("option", { value: "exclusive" }, "단독 예약"),
    ),
    grid(
      ...Object.entries({
        capacity: "정원",
        unitPrice: "예약 가격 (원)",
        minMinutes: "최소 시간 (분)",
        maxMinutes: "최대 시간 (분)",
        prepMinutes: "준비 시간 (분)",
        start: "운영 시작",
        end: "운영 종료",
        times: "회차 시작 시각 (쉼표 구분)",
      }).map(([name, label]) =>
        name==="unitPrice"?h(SetupPrice,{key:name}):h(
          "label",
          { key: name },
          label,
          h("input", {
            name,
            required: true,
            type:
              name === "times"
                ? "text"
                : ["start", "end"].includes(name)
                  ? "time"
                  : "number",
          }),
        ),
      ),
    ),
    h("button", { className: "btn primary" }, "저장하고 시연 예약 열기"),
  );
}

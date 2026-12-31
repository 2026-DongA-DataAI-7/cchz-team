import { fail } from "../identity/index.js";
import { photo } from "../reviews/index.js";
export function text(v, n = 200) {
  if (v == null) return "";
  if (typeof v !== "string" || v.length > n) fail("입력 길이를 확인하세요.");
  return v.trim();
}
export function number(v, max = 1000000000, min = 0) {
  if (v == null || v === "") return null;
  if (!["string","number"].includes(typeof v)||typeof v==="string"&&!v.trim()||max===1000000000&&!Number.isSafeInteger(+v)||!Number.isFinite(+v) || +v > max || +v < min)
    fail("입력한 숫자의 범위를 확인하세요.");
  return +v;
}
export function coordinates(b) {
  for(const v of [b.lat,b.lng]) if(v!=null && (typeof v!=="number"&&typeof v!=="string"))fail("좌표는 숫자로 입력하세요.");
  if([b.lat,b.lng].some(v=>typeof v==="string"&&v!==""&&!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v.trim())))fail("좌표는 숫자로 입력하세요.");
  const lat = number(b.lat, 90, -90),
    lng = number(b.lng, 180, -180);
  if ((lat == null) !== (lng == null)) fail("위도와 경도를 함께 입력하세요.");
  if(lat===0&&lng===0)fail("0,0 좌표는 등록할 수 없습니다.");
  return { lat, lng };
}
export function images(list, limit = 5) {
  if (!Array.isArray(list) || list.length > limit)
    fail("사진은 최대 " + limit + "장까지 등록할 수 있어요.");
  return list.map(photo).filter(Boolean);
}
import {plain,formatBlock,compact} from "../../../../web/src/shared/post.js";
export function postFields(b,label,required=false){
  const tooLong=()=>fail(label+"은 20,000자까지 입력하세요.");
  let blocks;
  if(b.blocks!=null){
    if(!Array.isArray(b.blocks))fail(label+" 형식을 확인하세요.");
    let length=0;
    blocks=b.blocks.map(x=>{
      if(!x||typeof x.text!=="string")fail(label+" 문단을 확인하세요.");
      length+=x.text.length;
      if(length>20000)tooLong();
      if(x.src)return {src:photo(x.src),text:x.text};
      const block={...formatBlock(x),text:x.text};
      if(x.runs==null)return block;
      if(!Array.isArray(x.runs)||x.runs.length>x.text.length||
        x.runs.some(r=>typeof r?.text!=="string"||!r.text)||
        x.runs.map(r=>r.text).join("")!==x.text)
        fail(label+" 부분 서식을 확인하세요.");
      return compact(block,x.runs);
    });
  }
  const description=blocks?.length?plain(blocks):b.description??"";
  if(typeof description!=="string"||description.length>20000)tooLong();
  if(required&&!description.trim())fail(label+" 내용을 입력하세요.");
  return {description:description.trim(),blocks:blocks||[]};
}
export const MENU_LIMIT = 100;
export function details(b,{draft=false}={}) {
  const info = {};
  for (const k of [
    "휴무일",
    "시설·편의정보",
    "세부 유형",
    "작가·양조장 소개",
    "소재",
    "제작기법",
    "주종",
    "체크인",
    "체크아웃",
    "문양",
    "역사",
    "행사",
    "방문 안내",
    "주차·교통",
  ])
    if (b.info?.[k]) {
      if(typeof b.info[k]!=="string"||b.info[k].length>1000)fail(k+" 항목은 1,000자까지 입력하세요.");
      info[k]=text(b.info[k],1000);
    }
  const rows = b.products || [];
  if (!Array.isArray(rows)) fail("세부 항목을 확인하세요.");
  const menus = rows.filter(x=>x?.type==="메뉴").length;
  if (rows.length - menus > 20) fail("세부 항목은 최대 20개입니다.");
  if (menus > MENU_LIMIT) fail("메뉴는 최대 "+MENU_LIMIT+"개입니다.");
  return {
    ...coordinates(b),
    info,
    photos: images(b.photos || [],20),
    displayPrice: number(b.displayPrice),
    products: rows.map((x,i) => {
      if(!x||typeof x!=="object")fail("세부 항목을 확인하세요.");
      const label=(i+1)+"번 "+(x.type||"항목");
      if(typeof x.title==="string"&&x.title.length>100)fail(label+" 이름은 100자까지 입력하세요.");
      const title = text(x.title, 100),
        type = text(x.type, 30);
      if (!title&&!draft)fail(label+" 이름을 입력하세요.");
      if (!["체험", "상품", "객실", "메뉴", "행사"].includes(type))
        fail("세부 항목의 이름과 유형을 확인하세요.");
      return {
        id: typeof x.id === "string" && /^[\w-]{1,60}$/.test(x.id) ? x.id : null,
        title,
        type,
        ...postFields(x,label+" 설명"),
        price: number(x.price),
        stock: number(x.stock),
        duration: number(x.duration, 1440),
        image: photo(x.image),
        ...(type==="메뉴"&&{group:text(x.group,20),best:x.best===true,soldOut:x.soldOut===true}),
      };
    }),
  };
}

import {koreanDate} from "./koreanDate.js";
import { icon } from "./icons.js";
export { icon };
import { t } from "./locale.js";
import { parentOf } from "./categories.js";
const translate = (x) =>
  typeof x === "string" ? t(x) : Array.isArray(x) ? x.map(translate) : x;
export const h = (type, props, ...children) =>
  React.createElement(
    type,
    typeof type === "string" && props
      ? {
          ...props,
          ...Object.fromEntries(
            ["placeholder", "title", "aria-label", "alt"]
              .filter((k) => typeof props[k] === "string")
              .map((k) => [k, t(props[k])]),
          ),
        }
      : props,
    ...(typeof type === "string" && props?.translate !== "no"
      ? children.map(translate)
      : children),
  );
export const C = React.Component;
export const btn = (text, onClick, cls = "btn", props = {}) =>
  h("button", { type: "button", className: cls, onClick, ...props }, text);
export const pill = (text, onClick, active) =>
  btn(text, onClick, "pill" + (active ? " active" : ""));
export const tag = (x) => h("span", { className: "tag", key: x }, "#" + x);
export const row = (...children) =>
  h("div", { className: "row wrap" }, ...children);
export const categoryIcon = {
  관광지: "building-monument",
  액티비티: "palette",
  숙소: "bed",
  음식: "tools-kitchen-2",
  스토어: "shopping-bag",
};
// A photo URL that failed is not requested again until the page is reloaded.
const failedPhotos=new Set();
// Without a usable photo the fallback fills the same box. The label describes the
// photo, so it is only shown together with it.
export class SafeImage extends C {
  render(){
    const {src,alt,fallback=null,label,eager=false}=this.props;
    if(!src||failedPhotos.has(src))return fallback;
    const img=h("img",{key:src,src,alt,loading:eager?"eager":"lazy",decoding:"async",referrerPolicy:"no-referrer",
      onError:()=>{failedPhotos.add(src);this.forceUpdate();}});
    return label?[img,h("span",{key:"label",className:"picture-label"},label)]:img;
  }
}
export const photoCredit=(p,src)=>p.photoCredits?.find(x=>x.url===src);
// CSS hides the name when the box is too small for it.
export const photoFallback=d=>{
  const name=parentOf(d.group||d.category);
  return h("div",{className:"art"},icon(categoryIcon[name]),h("span",null,name));
};
export const photo=d=>{
  const own=d.cover||d.photos?.find(Boolean),src=own||(d.image?"/assets/"+d.image+".jpg":"");
  const reference=!own||photoCredit(d,own)?.reference;
  return h("div",{className:"photo"},h(SafeImage,{
    src,alt:own?d.name:"분위기 참고 이미지",label:reference&&"참고 이미지",fallback:photoFallback(d),
  }));
};
let personalNow=()=>false;
// The server also records favorites, visits and bookings, so it has to know the choice made here.
// It is read for every request, because another tab may have changed the answer.
export const sendPersonal=read=>{personalNow=read;};
// 지금 화면의 회원. 회원이 바뀌면 번호가 오른다. 바꾸는 곳은 이 함수 하나다.
let member="",session=0;
export const enter=id=>{member=id;++session;};
// 서버가 화면의 회원과 쿠키의 회원을 견준다. api를 거치지 않는 요청에도 붙인다.
export const shownMember=()=>member?{"X-Member":member}:{};
export const sameSession=()=>{const mine=session;return ()=>mine===session;};
// The number is shared by every tab. A new number makes each saved recommendation out of date.
export function dropFeed(){
  store("feedVersion",local("feedVersion",0)+1);
  try{sessionStorage.removeItem("nadeuri-v1:feed");}catch{}
}
// 서버에 닿지 못했거나 답을 읽을 수 없으면 브라우저의 영어 오류 대신 이 문구를 보여 준다.
const UNREACHED = "연결하지 못했어요. 인터넷을 확인하고 다시 시도해 주세요.";
const UNREAD = "응답을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.";
export async function api(path, body, method) {
  const r = await fetch("/api/" + path, {
    method: method || (body === undefined ? "GET" : "POST"),
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(sessionStorage.getItem("nadeuri-guest")
        ? { "X-Guest-Token": sessionStorage.getItem("nadeuri-guest") }
        : {}),
      ...shownMember(),
      "X-Personalization":personalNow()?"on":"off",
    },
    keepalive:path==="activity"||path==="preferences/consent",
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => { throw Error(UNREACHED); });
  // 장소 목록이 그대로면 큰 답을 다시 풀지 않고 가지고 있던 목록을 그대로 쓴다. 날짜가 바뀌면 끝난 축제가 빠지도록 새로 만든다.
  const tag=path==="catalogue"&&r.ok?r.headers?.get("etag"):null,day=koreanDate(Date.now());
  const number=path==="catalogue"&&r.ok?r.headers?.get("x-list-version"):null;
  if(tag&&tag===catalogue.tag&&day===catalogue.day){r.body?.cancel().catch(()=>{});numbers.set(catalogue.items,number);return catalogue.items;}
  const j = await r.json().catch(() => { throw Object.assign(Error(UNREAD), { status: r.status }); });
  if (!r.ok) throw Object.assign(Error(j?.error || UNREAD), { status: r.status });
  // Bookings and sign-in change recommendations without passing through this page's state.
  if((body!==undefined||method)&&/^(booking\/|transactions\/|login$|logout$|me$)/.test(path))dropFeed();
  if(path==="catalogue"){versions.set(j,r.headers?.get("etag"));numbers.set(j,number);catalogue={tag,day,items:j};}
  const revision=r.headers?.get("x-consent-revision");
  return revision?{...j,revision}:j;
}
let catalogue={};
// 목록을 만든 때의 번호. 장소나 태그를 고치면 바뀐다. 목록과 함께 받으므로 따로 물은 번호와 어긋나지 않는다.
const numbers=new WeakMap();
export const listVersion=(items)=>numbers.get(items)||"";
// The server's tag for a place list. A list without one counts as new, so nothing old is reused.
const versions=new WeakMap();
export function versionOf(items){
  if(!versions.get(items))versions.set(items,"untagged-"+Date.now()+"-"+Math.random());
  return versions.get(items);
}
export const local = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem("nadeuri-v1:" + k)) ?? d;
  } catch {
    return d;
  }
};
export const drop = (k) => {
  try {
    localStorage.removeItem("nadeuri-v1:" + k);
  } catch {}
};
export const store = (k, v) => {
  try {
    localStorage.setItem("nadeuri-v1:" + k, JSON.stringify(v));
  } catch {}
};

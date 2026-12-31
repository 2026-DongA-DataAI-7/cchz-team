import {KST} from "../../../../web/src/shared/koreanDate.js";
// 닉네임은 마지막으로 바꾼 한국 날짜에서 6개월이 지나야 다시 바꿀 수 있다. 가입할 때 정한 것은 변경으로 세지 않는다.
export const NICKNAME_MONTHS=6;
// 같은 날짜가 없는 달이면 그달의 마지막 날로 한다. 돌려주는 값은 그날 한국 시간 0시다.
export function reopens(at,months=NICKNAME_MONTHS){
  const d=new Date(Date.parse(at)+KST),y=d.getUTCFullYear(),m=d.getUTCMonth()+months;
  const last=new Date(Date.UTC(y,m+1,0)).getUTCDate();
  return new Date(Date.UTC(y,m,Math.min(d.getUTCDate(),last))-KST).toISOString();
}
// 다시 바꿀 수 있는 시각. 지금 바꿀 수 있으면 null이다. 관리자 계정은 제한하지 않는다.
export function nicknameNext(u,now=Date.now()){
  if(!u.nicknameAt||["admin","root"].includes(u.role))return null;
  const next=reopens(u.nicknameAt);
  return Date.parse(next)>now?next:null;
}

import {isEnded} from "./festival.js";
// 상태 판단은 여기서만 한다. 어떤 상태를 허용할지는 추천, 지도, 일정, 예약이 각자 정한다.
export const isPublic=p=>!!p&&p.active!==false&&!p.suspended;
export const isPaused=p=>p?.operation==="휴업";
export const isClosedDown=p=>p?.operation==="폐업";
export const isOperating=p=>!!p&&!isPaused(p)&&!isClosedDown(p);
// 추천: 지금 갈 수 있고 관심 없음으로 숨기지 않은 곳. 끝난 축제는 뺀다.
export const canRecommend=(p,hidden)=>isPublic(p)&&isOperating(p)&&!isEnded(p)&&!hidden?.has(p.id);
// 지도에서 직접 찾기: 휴업은 상태와 함께 보여 주고 폐업과 끝난 축제는 뺀다.
export const canShowOnMap=p=>isPublic(p)&&!isClosedDown(p)&&!isEnded(p);
// 화면에 보여 줄 사진이 있는지. 참고 이미지도 사진으로 본다.
export const hasPhoto=p=>!!(p?.cover||p?.image||p?.photos?.some(Boolean)||p?.gallery?.some(Boolean));
// 목록에서 앞에 둘 곳. 이름으로 찾은 곳(named)은 사진이 없어도 내리지 않는다.
const front=(p,named)=>hasPhoto(p)||!!p?.named||!!named?.has(p?.id);
// 목록: 사진 없는 곳을 맨 아래로 보낸다. 그 안의 순서는 바꾸지 않는다.
export function photoFirst(items,{of=x=>x,named}={}){
  const top=[],rest=[];
  for(const x of items)(front(of(x),named)?top:rest).push(x);
  return rest.length&&top.length?[...top,...rest]:items;
}
// 추천: 사진 없는 곳을 뺀다. 묶음(by) 안에 사진 있는 곳이 하나도 없으면 그 묶음은 그대로 둔다.
export function pictured(items,{of=x=>x,by=()=>"",keep=()=>false}={}){
  const covered=new Set(items.filter(x=>hasPhoto(of(x))).map(by));
  return items.filter(x=>hasPhoto(of(x))||keep(of(x))||!covered.has(by(x)));
}
// 음식점은 문화 장소 아래에 따로 추천한다. 문화 장소는 문화 장소끼리만 견줘 음식점 사진 때문에 빠지지 않게 한다.
// 음식점은 사진 있는 곳이 하나라도 있으면 사진 없는 곳을 뺀다.
export const isFood=p=>p.group==="음식";
export function picturedApart(items,options={}){
  const {of=x=>x}=options;
  return [...pictured(items.filter(x=>!isFood(of(x))),options),...pictured(items,options).filter(x=>isFood(of(x)))];
}
export const beforePhotoless=(a,b)=>front(a)&&!front(b);
// 서버가 새 예약을 받는지. 받지 않으면 예약 버튼과 예약 조건을 숨긴다.
export const takesBooking=meta=>meta?.booking===true;

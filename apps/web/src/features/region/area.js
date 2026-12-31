// 고른 지역을 창을 닫을 때까지만 기억한다. 여행 탐색("explore")과 지도 탐색("map")은 따로 기억해, 한쪽에서 고른 지역이 다른 쪽에 따라가지 않는다.
// null은 아직 고르지 않은 것이고 "전체"는 전국을 고른 것이다.
const KEY="nadeuri-area";
const key=where=>where==="map"?KEY+":map":KEY;
export function areaNow(where="explore"){
  try{return sessionStorage.getItem(key(where))||null;}catch{return null;}
}
export function keepArea(region,where="explore"){
  try{region?sessionStorage.setItem(key(where),region):sessionStorage.removeItem(key(where));}catch{}
}

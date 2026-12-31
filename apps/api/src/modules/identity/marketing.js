// 이벤트·혜택 이메일 동의. 기록은 지우지 않고 뒤에 덧붙이며, 마지막 기록이 지금 상태다.
export const agreed=u=>!!u?.consents?.at(-1)?.marketing;
// 날짜는 마지막으로 상태가 바뀐 때다. 한 번도 동의하지 않았으면 날짜가 없다.
export function marketingState(u){
  const rows=u.consents||[],on=agreed(u);
  let i=rows.length-1;
  while(i>0&&!!rows[i-1].marketing===on)i--;
  return {on,at:on||i>0?rows[i].at:null};
}
// 이미 같은 상태면 기록을 늘리거나 날짜를 바꾸지 않는다.
export function decideMarketing(u,on,at){
  if(agreed(u)!==on)(u.consents??=[]).push({at,version:"demo-1",marketing:on});
}

// 같은 자리에 쓸 요청 가운데 마지막 것만 화면에 적용한다.
// 요청을 보내기 전에 const current=asks(); 로 받아 두고, 답이나 실패를 적용하기 직전에 current()를 확인한다.
// 자리가 여럿이면 key로 나눈다. 화면을 떠날 때 asks()를 한 번 부르면 남은 답을 버린다.
export function latest(){
  const last=new Map();
  return (key="")=>{
    const mine=Symbol();
    last.set(key,mine);
    return ()=>last.get(key)===mine;
  };
}

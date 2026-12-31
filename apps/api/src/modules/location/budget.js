// 카카오로 실제 나가는 호출만 센다. 회원별 제한과 별개로 서버 전체가 나눠 쓰는 양이다.
// 하루 한도는 카카오 공식 쿼터 문서로 확인했다(2026-12-23): 자동차 길찾기 10,000건, 주소 검색 100,000건.
// 분당 한도는 공식 문서에 없어 임시값이다. 이 셈은 메모리에만 있어 서버를 다시 켜면 0부터 센다.
const MINUTE=60000;
const setting=(name,standard)=>{
  const n=Number(process.env[name]);
  return Number.isInteger(n)&&n>0?n:standard;
};
const dayOf=at=>new Date(at+9*60*MINUTE).toISOString().slice(0,10);
export function budget(limits,now=Date.now){
  let day="",today=0,until=0,used=0;
  return {
    // 호출 직전에 부른다. false면 보내지 않는다.
    take(){
      const at=now(),{daily,minute}=limits();
      if(dayOf(at)!==day){day=dayOf(at);today=0;}
      if(at>=until){until=at+MINUTE;used=0;}
      if(today>=daily||used>=minute)return false;
      today++;used++;
      return true;
    },
  };
}
export const routeBudget=budget(()=>({daily:setting("KAKAO_ROUTE_DAILY_LIMIT",9000),minute:setting("KAKAO_ROUTE_MINUTE_LIMIT",300)}));
export const addressBudget=budget(()=>({daily:setting("KAKAO_ADDRESS_DAILY_LIMIT",90000),minute:setting("KAKAO_ADDRESS_MINUTE_LIMIT",300)}));

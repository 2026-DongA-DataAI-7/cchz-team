// 마지막 결과 하나를 기억한다. 넘긴 값이 모두 그대로이면 다시 계산하지 않는다.
// 장소 목록처럼 바뀔 때 새로 만들어지는 값만 넘긴다. 날짜에 따라 달라지는 계산에는 날짜도 넘긴다.
export function memoLast(run){
  let last,value;
  return (...now)=>{
    if(last?.length!==now.length||now.some((x,i)=>!Object.is(x,last[i]))){value=run(...now);last=now;}
    return value;
  };
}

export function reviewMetrics(reviews){
  const rows=reviews.filter(x=>!x.hidden);
  return ["본인번호 인증","이용 확인 완료","예약 인증","구매 인증"].map((label,i)=>{
    const count=rows.filter(x=>i===0?x.phoneVerified===true:i===1?x.verified===true:x.verified===true&&x.kind===label).length;
    return [label,rows.length?count+"/"+rows.length+" · "+Math.round(count*100/rows.length)+"%":"—"];
  });
}

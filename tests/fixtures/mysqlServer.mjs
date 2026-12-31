// 시험에서만 쓴다. 문자 확인 서비스에 접속하지 않고 문자가 도착한 것으로 답한다.
const real=globalThis.fetch;
globalThis.fetch=(url,options)=>String(url).startsWith("https://api.octoverse.kr/")?Promise.resolve(Response.json({exists:true})):real(url,options);
// 시험이 TEST_TIDY_MS를 주면 1분마다 도는 로그인 기록 정리를 그 간격으로 돌린다.
if(process.env.TEST_TIDY_MS){
  const every=globalThis.setInterval;
  globalThis.setInterval=(work,ms,...rest)=>every(work,String(work).includes("access.tidy")?Number(process.env.TEST_TIDY_MS):ms,...rest);
}
// 값을 고치고 저장 표시를 빠뜨린 곳이 있으면 알린다.
const {drift,isLive}=await import("../../apps/api/src/infrastructure/kept.js");
let before=new Map();
setInterval(()=>{
  if(!isLive())return;
  // 저장이 진행 중인 값은 잠깐 다르게 보인다. 1초 넘게 다르면 빠뜨린 것이다.
  const now=new Map(drift().map(name=>[name,(before.get(name)||0)+1]));
  for(const [name,n] of now)if(n===5)console.error("[저장 표시 없음]",name);
  before=now;
},200).unref();

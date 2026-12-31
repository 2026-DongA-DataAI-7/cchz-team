// AI 검색 서버가 약속한 형식으로 답하는지 본다. 상태, 시간, 결과 수만 적고 AI가 쓴 문장은 적지 않는다. DB와 화면은 바꾸지 않는다.
import {aiSearch} from "../apps/api/src/modules/assistant/aiSearch.js";
if(!process.env.EMBEDDING_API_URL){
  console.error("EMBEDDING_API_URL 설정이 필요합니다.");
  process.exitCode=1;
}else{
  const base=process.env.EMBEDDING_API_URL.trim().replace(/\/$/,"");
  await fetch(base+"/api/health",{signal:AbortSignal.timeout(5000)}).then(r=>console.log("GET /api/health",r.status),e=>console.error("GET /api/health",e.cause?.code||e.name));
  const start=performance.now();
  const found=await aiSearch("선비처럼 하루를 보내고 싶어",{},undefined,async(url,options)=>{
    try{
      const res=await fetch(url,options);
      console.log("HTTP",res.status);
      return res;
    }catch(e){console.error(e.cause?.code||e.name);throw e;}
  });
  console.log("POST /api/bge/search",found?"OK":"fallback",Math.round(performance.now()-start),"ms",found?`${found.ids.length}건`:"");
  if(!found)process.exitCode=1;
}

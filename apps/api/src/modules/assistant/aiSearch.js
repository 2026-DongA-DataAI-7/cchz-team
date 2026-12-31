// 태웅의 맥북 FastAPI에 묻는 자연어 검색. {ids, chat, worried, text}를 준다. 주소가 없거나 답이 이상하거나 늦으면 null을 주고, 부른 쪽은 내장 검색을 그대로 쓴다.
import { db } from "../../infrastructure/db.js";
// AI 서버의 메뉴 이름. 액티비티만 다르다.
const MENUS={관광지:"관광지",숙소:"숙소",음식:"음식",스토어:"스토어",액티비티:"공방/주조"};
const read=(data)=>{
  const rows=data?.results;
  if(!Array.isArray(rows)||rows.some(r=>typeof r?.service_id!=="string"||!r.service_id||!Number.isSafeInteger(Number(r.content_id))||Number(r.content_id)<1||typeof r.score!=="number"||!Number.isFinite(r.score)))return null;
  return new Set(rows.map(r=>r.service_id)).size===rows.length?rows:null;
};
// AI가 쓴 문장. 화면에는 글자로만 나온다. 숫자가 든 문장은 운영시간, 요금, 전화번호를 지어냈을 수 있어 쓰지 않는다.
// 한글 없이 물었는데 한국어로 답한 문장도 쓰지 않는다.
const LONGEST=300;
export const sentence=(answer,query)=>{
  const text=typeof answer==="string"?answer.trim():"";
  return text.length>LONGEST||/\p{N}/u.test(text)||(/[가-힣]/.test(text)&&!/[ㄱ-힣]/.test(query))?"":text;
};
// 두 번호가 우리 DB와 다르면 다른 판의 자료로 만든 결과라 버린다. 메모리 시연에는 content_id가 없다.
async function matching(rows){
  if(!db||!rows.length)return rows;
  const [own]=await db.query("SELECT service_id place,content_id id FROM content WHERE service_id IN (?)",[rows.map(r=>r.service_id)]);
  const ids=new Map(own.map(x=>[x.place,Number(x.id)]));
  return rows.filter(r=>ids.get(r.service_id)===Number(r.content_id));
}
export async function aiSearch(query,{group,k=5}={},signal,request=fetch){
  const base=process.env.EMBEDDING_API_URL?.trim();
  if(!base||!query.trim())return null;
  const ms=Number(process.env.EMBEDDING_TIMEOUT_MS);
  const limit=AbortSignal.timeout(Number.isInteger(ms)&&ms>0&&ms<=2147483647?ms:5000);
  const started=performance.now();
  let status=null,result="invalid-url",mismatched=0;
  try{
    const url=new URL(base);
    if(!["http:","https:"].includes(url.protocol)||url.username||url.password||url.search||url.hash)return null;
    url.pathname=url.pathname.replace(/\/$/,"")+"/api/bge/search";
    const menu=MENUS[group];
    const res=await request(url,{method:"POST",redirect:"error",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({query,...(menu?{menu}:{}),k}),signal:signal?AbortSignal.any([signal,limit]):limit});
    status=res.status;
    if(!res.ok){result="http-error";return null;}
    const data=await res.json(),rows=read(data);
    if(!rows){result="invalid-response";return null;}
    const known=await matching(rows);
    mismatched=rows.length-known.length;
    if(signal?.aborted){result="cancelled";return null;}
    result="ok";
    // AI의 위기 판정(risk)은 평범한 여행 문장도 넷 가운데 하나꼴로 잡고, 그때는 장소를 보내지 않는다.
    // 그래서 위기로 다루지 않고 질문을 잘못 읽었다는 표시(worried)로만 쓴다. 장소가 함께 오면 위로하는 문장만 버린다.
    const risk=typeof data.risk==="string"?data.risk.trim().toLowerCase():"";
    const ids=known.map(r=>r.service_id),doubt=risk==="crisis"||risk==="concern",worried=doubt&&!ids.length;
    return {ids,chat:worried||(data.type==="chat"&&!doubt),worried,text:risk==="crisis"||(doubt&&ids.length)?"":sentence(data.answer,query)};
  }catch(e){
    result=signal?.aborted?"cancelled":limit.aborted||e?.name==="TimeoutError"?"timeout":status?"invalid-response":"network";
    return null;
  }finally{
    // 질문은 남기지 않는다.
    if(process.env.NODE_ENV==="development")
      console.info("[AI] POST /api/bge/search",{success:result==="ok",status,elapsedMs:Math.round(performance.now()-started),result,mismatched});
  }
}

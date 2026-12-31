// 승인한 장소만 공개한다. 승인 목록에 없는 곳은 어떤 조건을 채워도 공개하지 않는다.
//   --candidates 파일            아직 비공개인 후보를 CSV로 적는다. DB는 바꾸지 않는다.
//   --approved 파일              승인 목록과 DB를 견주어 확인 번호를 보여 준다. DB는 바꾸지 않는다.
//   --approved 파일 --apply 번호  확인 번호가 같을 때만 목록의 장소를 공개한다. 추천 허용은 바꾸지 않는다.
//   --recommend 파일             추천 허용을 따로 승인한 목록이다. 공개된 곳만 켤 수 있고, 같은 방법으로 확인 번호를 붙여 실행한다.
//   --allowed 파일               지금 공개된 장소의 번호를 CSV로 적는다. AI 서버가 이 목록만 검색하게 한다.
import {createHash} from "node:crypto";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const stop=message=>{throw Object.assign(Error(message),{told:true});};
// 첫 칸이 service_id다. Excel이 붙이는 첫머리 표시와 따옴표를 뺀다.
export function approvedIds(text){
  const ids=text.replace(/^\uFEFF/,"").split(/\r?\n/).map(x=>x.split(",")[0].trim().replace(/^"(.*)"$/,"$1")).filter(Boolean);
  if(ids[0]==="service_id")ids.shift();
  if(!ids.length)stop("승인 목록이 비어 있습니다.");
  const twice=ids.find((x,i)=>ids.indexOf(x)!==i);
  if(twice)stop("승인 목록에 같은 장소가 두 번 있습니다: "+twice);
  return ids;
}
// 번호에는 하는 일, 확인한 DB, 목록, 바꿀 곳을 모두 넣는다. 목록이 한 곳이라도 다르거나, 다른 DB이거나, 확인한 뒤에 DB가 달라졌으면 번호가 맞지 않는다.
export const codeOf=(ids,kind="공개",where="",change=[])=>createHash("sha256").update([kind,where,...[...ids].sort(),"",...[...change].sort()].join("\n")).digest("hex").slice(0,12);
// 서버마다 다른 번호, 서버 이름과 포트, DB 이름. 접속 주소가 같아 보이는 다른 서버와, 통째로 복제해 번호가 같은 서버도 가린다.
export async function whereOf(c){
  const [[at]]=await c.query("SELECT @@server_uuid server,@@hostname host,@@port port,DATABASE() name");
  return [at.server,at.host,at.port,at.name].join("/");
}
const MOVED="확인 번호가 다릅니다. 확인한 DB가 아니거나, 확인한 뒤에 목록이나 DB가 바뀌었습니다. 번호 없이 다시 실행해 확인하세요.";
// 시연 자료, 다른 장소와 겹치는 줄, 사업자가 올린 가게는 여기서 공개하지 않는다.
const READY="c.publication_status='draft' AND c.is_demo=0 AND c.duplicate_of IS NULL AND c.business_id IS NULL";
// 공개해도 추천 허용이 N이면 화면에 나오지 않는다. 추천 허용은 공개와 따로 승인받는다. 축제는 관리자가 기간을 정할 때 따로 열리므로 그대로 둔다.
const FESTIVAL="EXISTS(SELECT 1 FROM content_event e WHERE e.content_id=c.content_id)";
export async function compare(c,ids,lock=""){
  const [rows]=await c.query("SELECT c.content_id id,c.service_id place,c.publication_status status,("+READY+") ready,c.recommend_yn recommend,"+FESTIVAL+" festival,c.is_demo demo,c.business_id shop FROM content c"+lock);
  const all=new Map(rows.map(r=>[r.place,r])),listed=new Set(ids);
  const open=ids.filter(id=>Number(all.get(id)?.ready)===1).map(id=>all.get(id));
  return {
    open,
    // 공개해도 화면에 나오지 않을 곳
    hidden:open.filter(r=>r.recommend!=="Y"&&!Number(r.festival)).map(r=>r.place),
    already:ids.filter(id=>all.get(id)?.status==="public"),
    wrong:ids.filter(id=>!all.has(id)||all.get(id).status!=="public"&&Number(all.get(id).ready)!==1),
    unlisted:rows.filter(r=>r.status==="public"&&!Number(r.demo)&&!r.shop&&!listed.has(r.place)).map(r=>r.place),
  };
}
// 바꾼 곳을 500곳씩 나눠 적는다. 9천 곳을 한 줄에 적으면 그 줄이 MySQL의 정렬 메모리보다 커져 기록을 읽는 조회가 멈출 수 있다.
async function note(c,action,code,rows){
  for(let i=0;i<rows.length;i+=500)
    await c.query("INSERT INTO audit_log(action,target_type,target_ref,change_data) VALUES(?,'content',?,?)",[action,code,JSON.stringify({places:rows.slice(i,i+500).map(r=>r.place)})]);
}
// code는 미리 확인하고 받은 번호다. 행을 잠근 뒤에 이 DB와 바꿀 곳으로 다시 계산해 같을 때만 바꾼다.
export const publish=(transaction,ids,code)=>transaction(async c=>{
  const {open,already,wrong}=await compare(c,ids," FOR UPDATE");
  if(wrong.length)stop("공개할 수 없는 장소가 목록에 있어 하나도 바꾸지 않았습니다.");
  if(code!==codeOf(ids,"공개",await whereOf(c),open.map(r=>r.place)))stop(MOVED);
  for(let i=0;i<open.length;i+=500){
    const part=open.slice(i,i+500).map(r=>r.id);
    const [done]=await c.query("UPDATE content SET publication_status='public' WHERE publication_status='draft' AND content_id IN (?)",[part]);
    if(done.affectedRows!==part.length)stop("바뀐 곳의 수가 목록과 달라 되돌렸습니다.");
  }
  const after=await compare(c,ids);
  if(after.already.length!==ids.length)stop("공개된 장소가 승인 목록과 달라 되돌렸습니다.");
  await note(c,"장소 공개",code,open);
  return {opened:open.length,already:already.length};
});
// 추천 허용을 켤 수 있는 곳: 공개됐고 겹치지 않는 장소. 축제는 관리자가 기간을 정할 때 열리므로 건너뛴다.
export async function compareRecommend(c,ids,lock=""){
  const [rows]=await c.query("SELECT c.content_id id,c.service_id place,c.recommend_yn recommend,(c.publication_status='public' AND c.is_demo=0 AND c.duplicate_of IS NULL AND c.business_id IS NULL) ready,"+FESTIVAL+" festival FROM content c"+lock);
  const all=new Map(rows.map(r=>[r.place,r])),known=ids.map(id=>all.get(id)).filter(r=>r&&Number(r.ready)===1),places=known.filter(r=>!Number(r.festival));
  return {
    turn:places.filter(r=>r.recommend!=="Y"),
    already:places.filter(r=>r.recommend==="Y").length,
    festivals:known.length-places.length,
    wrong:ids.filter(id=>Number(all.get(id)?.ready)!==1),
  };
}
export const recommend=(transaction,ids,code)=>transaction(async c=>{
  const {turn,already,festivals,wrong}=await compareRecommend(c,ids," FOR UPDATE");
  if(wrong.length)stop("공개되지 않은 장소가 목록에 있어 하나도 바꾸지 않았습니다.");
  if(code!==codeOf(ids,"추천",await whereOf(c),turn.map(r=>r.place)))stop(MOVED);
  for(let i=0;i<turn.length;i+=500){
    const part=turn.slice(i,i+500).map(r=>r.id);
    const [done]=await c.query("UPDATE content SET recommend_yn='Y' WHERE recommend_yn='N' AND content_id IN (?)",[part]);
    if(done.affectedRows!==part.length)stop("바뀐 곳의 수가 목록과 달라 되돌렸습니다.");
  }
  await note(c,"추천 허용",code,turn);
  return {turned:turn.length,already,festivals};
});
const few=ids=>ids.slice(0,10).join(", ")+(ids.length>10?" 외 "+(ids.length-10)+"곳":"");
const ask=number=>console.log("확인 번호 "+number+"\n맞으면 같은 명령 끝에 --apply "+number+"를 붙여 실행하세요. 이 번호는 지금 연결한 DB에서만 쓸 수 있습니다.");
async function main(args){
  const [mode,file,apply,code]=args,approval=["--approved","--recommend"].includes(mode);
  if(!["--candidates","--approved","--recommend","--allowed"].includes(mode)||!file||args.length>2&&(!approval||apply!=="--apply"||!code||args.length>4))
    stop("사용법은 docs/mysql-setup.md의 3번에 있습니다.");
  if(process.env.DB_MODE!=="mysql")stop(".env의 DB_MODE를 mysql로 바꾼 뒤 실행하세요.");
  const ids=approval&&approvedIds(readFileSync(file,"utf8"));
  const database=await import("../apps/api/src/infrastructure/db.js");
  await database.connect();
  if(mode==="--allowed"){
    const [rows]=await database.db.query("SELECT content_id,service_id FROM public_recommendable_content WHERE is_demo=0 ORDER BY content_id");
    // 공개 목록이 바뀔 때마다 새로 만드므로 전에 만든 목록만 덮는다.
    const head="content_id,service_id";
    if(existsSync(file)&&readFileSync(file,"utf8").split(/\r?\n/)[0]!==head)stop("같은 이름의 다른 파일이 있습니다. 다른 이름으로 정하세요.");
    writeFileSync(file,[head,...rows.map(r=>r.content_id+","+r.service_id)].join("\n")+"\n");
    return console.log("공개된 "+rows.length+"곳을 "+file+"에 적었습니다. 공개 목록을 바꾸면 새로 만들어 AI 서버에 넣으세요.");
  }
  if(!ids){
    const [rows]=await database.db.query("SELECT c.service_id,c.content_name,g.category_name,c.address,IF("+FESTIVAL+",'축제','장소') kind,c.recommend_yn FROM content c LEFT JOIN category g USING(category_id) WHERE "+READY+" ORDER BY g.category_name,c.content_name,c.service_id");
    const cell=x=>'"'+String(x??"").replace(/^[=+\-@]/,"'$&").replaceAll('"','""').replace(/\s+/g," ")+'"';
    // 이미 있는 파일은 덮지 않는다.
    writeFileSync(file,"\uFEFF"+["service_id,이름,분류,주소,종류,추천 허용",...rows.map(r=>Object.values(r).map(cell).join(","))].join("\r\n")+"\r\n",{flag:"wx"});
    return console.log("후보 "+rows.length+"곳을 "+file+"에 적었습니다. 공개하지 않을 줄을 지우고 저장하세요.");
  }
  if(mode==="--recommend"){
    const now=await compareRecommend(database.db,ids);
    console.log("추천 허용 목록 "+ids.length+"곳 · 새로 켤 곳 "+now.turn.length+"곳 · 이미 켜진 곳 "+now.already+"곳 · 그대로 두는 축제 "+now.festivals+"곳");
    if(now.wrong.length)stop("공개되지 않았거나 DB에 없는 곳 "+now.wrong.length+"곳: "+few(now.wrong)+"\n먼저 --approved로 공개하세요.");
    if(!apply)return ask(codeOf(ids,"추천",await whereOf(database.db),now.turn.map(r=>r.place)));
    const done=await recommend(database.transaction,ids,code);
    return console.log(done.turned+"곳의 추천 허용을 켰습니다. 서버를 켜면 보입니다.");
  }
  const seen=await compare(database.db,ids);
  console.log("승인 목록 "+ids.length+"곳 · 새로 공개 "+seen.open.length+"곳 · 이미 공개 "+seen.already.length+"곳");
  if(seen.hidden.length)console.log("이 가운데 "+seen.hidden.length+"곳은 추천 허용이 꺼져 있어 공개해도 화면에 나오지 않습니다. 추천 허용은 --recommend로 따로 승인합니다.");
  if(seen.unlisted.length)console.log("주의: 목록에 없는데 이미 공개된 곳 "+seen.unlisted.length+"곳(관리자가 직접 넣은 축제도 셉니다): "+few(seen.unlisted));
  if(seen.wrong.length)stop("공개할 수 없거나 DB에 없는 곳 "+seen.wrong.length+"곳: "+few(seen.wrong));
  if(!apply)return ask(codeOf(ids,"공개",await whereOf(database.db),seen.open.map(r=>r.place)));
  const done=await publish(database.transaction,ids,code);
  console.log(done.opened+"곳을 공개했습니다.");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2)).then(()=>process.exit(0),e=>{
    console.error(e.told||/[가-힣]/.test(e.message)?e.message:e.code==="EEXIST"?"같은 이름의 파일이 이미 있습니다. 다른 이름으로 정하세요.":e.code==="ENOENT"?"파일을 찾을 수 없습니다.":"DB 작업에 실패했습니다. "+(e.code||e.message));
    process.exit(1);
  });

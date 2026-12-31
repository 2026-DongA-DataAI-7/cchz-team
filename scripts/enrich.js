// 설명글과 사진을 보강하는 패치를 DB에 넣는다. 번호, 이름, 기존 설명이 하나라도 다르면 아무것도 바꾸지 않는다.
//   폴더               패치와 DB를 견주어 확인 번호를 보여 준다. DB는 바꾸지 않는다.
//   폴더 --apply 번호   설명을 바꾸고 사진을 등록한 뒤 발급된 사진 번호를 data/local/confirm_template.csv에 적는다.
import {createHash} from "node:crypto";
import {copyFileSync,existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=fileURLToPath(new URL("../",import.meta.url)),PLACES=join(root,"apps/web/public/assets/places"),CONFIRM=join(root,"data/local/confirm_template.csv");
const stop=message=>{throw Object.assign(Error(message),{told:true});};
const sha=x=>createHash("sha256").update(x).digest("hex");
// 따옴표 안의 쉼표와 줄바꿈을 지킨다. 첫 줄이 열 이름이다.
export function csv(text){
  const rows=[];
  let row=[],cell="",quoted=false;
  text=text.replace(/^\uFEFF/,"");
  for(let i=0;i<text.length;i++){
    const x=text[i];
    if(quoted){
      if(x!=='"')cell+=x;
      else if(text[i+1]==='"'){cell+='"';i++;}
      else quoted=false;
    }else if(x==='"')quoted=true;
    else if(x===","){row.push(cell);cell="";}
    else if(x==="\n"){row.push(cell.replace(/\r$/,""));rows.push(row);row=[];cell="";}
    else cell+=x;
  }
  if(cell||row.length){row.push(cell);rows.push(row);}
  const [names,...body]=rows;
  return body.filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(names.map((n,i)=>[n,r[i]??""])));
}
export function readPatch(dir){
  const files=readdirSync(dir),load=start=>{
    const name=files.find(f=>f.startsWith(start)&&f.endsWith(".csv"));
    return name?csv(readFileSync(join(dir,name),"utf8")):stop(start+"으로 시작하는 CSV가 없습니다. 압축을 푼 폴더를 정했는지 확인하세요.");
  };
  const texts=load("01_"),named=new Map(load("05_").map(r=>[r.content_id,r]));
  const photos=load("06_").map(r=>{
    const by=named.get(r.content_id)||stop("05 파일에 없는 사진입니다: "+r.content_id);
    if(!/^assets\/[\w-]+\/[\w-]+\.webp$/.test(r.image_ref)||r.image_ref!==by.file_path)stop("사진 경로가 다릅니다: "+r.image_ref);
    const file=join(dir,r.image_ref);
    if(!existsSync(file)||sha(readFileSync(file))!==by.sha256)stop("사진 파일이 없거나 손상됐습니다: "+r.image_ref);
    // 사용권을 확인하지 못한 사진은 참고 사진으로만 넣는다. 배포 서버는 참고 사진을 보여 주지 않는다.
    if(r.is_reference!=="1"&&r.rights.includes("미확인"))stop("사용권을 모르는 사진은 참고 사진으로만 넣을 수 있습니다: "+r.image_ref);
    return {...by,...r,file,to:join(PLACES,r.image_ref.slice(7))};
  });
  for(const [list,what] of [[texts,"설명"],[photos,"사진"]])
    if(!list.length||new Set(list.map(r=>r.content_id)).size!==list.length||new Set(list.map(r=>r.service_id)).size!==list.length)stop(what+" 목록이 비었거나 같은 장소가 두 번 있습니다.");
  for(const r of texts)if(!r.original_description||!r.updated_description.endsWith(r.original_description))stop("기존 설명을 그대로 두지 않은 줄이 있습니다: "+r.content_name);
  return {texts,photos,code:sha(JSON.stringify([texts.map(r=>[r.content_id,r.service_id,r.updated_description]),photos.map(r=>[r.content_id,r.image_ref,r.sha256,r.image_source,r.rights,r.is_reference,r.sort_order])])).slice(0,12)};
}
export async function compare(c,{texts,photos},lock=""){
  const [rows]=await c.query("SELECT content_id id,service_id place,content_name name,description FROM content WHERE service_id IN (?)"+lock,[[...texts,...photos].map(r=>r.service_id)]);
  const [images]=await c.query("SELECT i.image_id id,i.content_id place,i.image_ref ref FROM content_image i WHERE i.content_id IN (?)",[photos.map(r=>r.content_id)]);
  const own=new Map(rows.map(r=>[r.place,r])),wrong=[],write=[],add=[];
  const known=r=>{const p=own.get(r.service_id);return p&&String(p.id)===r.content_id&&p.name===r.content_name?p:null;};
  for(const r of texts){
    const p=known(r);
    if(!p)wrong.push(r.content_name+"(번호나 이름이 다름)");
    else if(p.description===r.original_description)write.push(r);
    else if(p.description!==r.updated_description)wrong.push(r.content_name+"(DB의 설명이 바뀌어 있음)");
  }
  for(const r of photos){
    const mine=images.filter(x=>String(x.place)===r.content_id);
    if(!known(r))wrong.push(r.content_name+"(번호나 이름이 다름)");
    else if(!mine.length)add.push(r);
    else if(!mine.some(x=>x.ref===r.image_ref))wrong.push(r.content_name+"(이미 다른 사진이 있음)");
  }
  return {wrong,write,add,images};
}
// 받는 쪽과 정한 열 이름과 순서다. 사용권과 출처는 사람이 확인하므로 approved는 비워 둔다.
export function confirmCsv(photos,images){
  const cell=x=>/[",\r\n]/.test(x)?'"'+x.replaceAll('"','""')+'"':String(x);
  return ["content_id,service_id,image_id,image_ref,sha256,approved,image_source,rights",...photos.map(r=>[r.content_id,r.service_id,images.find(x=>String(x.place)===r.content_id&&x.ref===r.image_ref).id,r.image_ref,r.sha256,"",r.image_source,r.rights].map(cell).join(","))].join("\n")+"\n";
}
export const apply=(transaction,patch)=>transaction(async c=>{
  const {wrong,write,add}=await compare(c,patch," FOR UPDATE");
  if(wrong.length)stop("DB와 다른 곳이 있어 하나도 바꾸지 않았습니다.");
  for(const r of write)await c.query("UPDATE content SET description=? WHERE content_id=?",[r.updated_description,r.content_id]);
  for(const r of add)await c.query("INSERT INTO content_image(content_id,image_ref,image_source,rights,is_reference,sort_order) VALUES(?,?,?,?,?,?)",[r.content_id,r.image_ref,r.image_source,r.rights,Number(r.is_reference),Number(r.sort_order)]);
  const after=await compare(c,patch);
  if(after.wrong.length||after.write.length||after.add.length)stop("넣은 결과가 패치와 달라 되돌렸습니다.");
  if(write.length||add.length)await c.query("INSERT INTO audit_log(action,target_type,target_ref,change_data) VALUES('설명과 사진 보강','content',?,?)",[patch.code,JSON.stringify({descriptions:write.map(r=>r.service_id),photos:add.map(r=>r.service_id)})]);
  return {write:write.length,add:add.length,images:after.images};
});
async function main([dir,flag,code,...rest]){
  if(!dir||rest.length||flag&&(flag!=="--apply"||!code))stop("사용법은 docs/ai-search.md에 있습니다.");
  if(process.env.DB_MODE!=="mysql")stop(".env의 DB_MODE를 mysql로 바꾼 뒤 실행하세요.");
  const patch=readPatch(dir),database=await import("../apps/api/src/infrastructure/db.js");
  await database.connect();
  const seen=await compare(database.db,patch);
  console.log("DB "+(process.env.DB_NAME||"nadeuri")+" · 바꿀 설명 "+seen.write.length+"건, 넣을 사진 "+seen.add.length+"장 · 이미 들어 있는 설명 "+(patch.texts.length-seen.write.length)+"건, 사진 "+(patch.photos.length-seen.add.length)+"장");
  if(seen.wrong.length)stop("DB와 다른 곳 "+seen.wrong.length+"곳: "+seen.wrong.join(", "));
  for(const r of patch.photos)if(existsSync(r.to)&&sha(readFileSync(r.to))!==r.sha256)stop("같은 이름의 다른 사진 파일이 있습니다: "+r.to);
  if(!flag)return console.log("확인 번호 "+patch.code+"\n백업한 뒤 같은 명령 끝에 --apply "+patch.code+"를 붙여 실행하세요.");
  if(code!==patch.code)stop("확인 번호가 다릅니다. 패치가 바뀌었는지 보고 다시 확인하세요.");
  // 파일이 먼저 있어야 등록된 사진이 깨지지 않는다.
  for(const r of patch.photos){mkdirSync(dirname(r.to),{recursive:true});if(!existsSync(r.to))copyFileSync(r.file,r.to);}
  const done=await apply(database.transaction,patch);
  mkdirSync(dirname(CONFIRM),{recursive:true});
  writeFileSync(CONFIRM,confirmCsv(patch.photos,done.images));
  console.log("설명 "+done.write+"건을 바꾸고 사진 "+done.add+"장을 넣었습니다. 사진 번호는 data/local/confirm_template.csv에 있습니다.");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2)).then(()=>process.exit(0),e=>{
    console.error(e.told||/[가-힣]/.test(e.message)?e.message:e.code==="ENOENT"?"폴더를 찾을 수 없습니다.":"DB 작업에 실패했습니다. "+(e.code||e.message));
    process.exit(1);
  });

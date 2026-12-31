// 서로 불러오는 파일(순환 참조)이 있으면 멈춘다. npm test와 npm run lint가 함께 쓴다.
import {existsSync,readFileSync,readdirSync} from "node:fs";
import {dirname,join,relative,resolve} from "node:path";
import {fileURLToPath} from "node:url";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
// 브라우저가 쓰는 주소를 파일 위치로 바꾼다.
const served=[["/src/","apps/web/src/"],["/admin/","apps/admin/"],["/partner/","apps/partner/"],["/shared/","shared/"]];
const statement=/(?:^|[\n;])\s*(?:import|export)\s*(?:[^'";]*?\bfrom\s*)?["']([./][^"']+)["']/g;
function target(file,path){
  if(path.startsWith("."))return resolve(dirname(file),path);
  const [from,to]=served.find(([from])=>path.startsWith(from))||[];
  return from&&join(root,to+path.slice(from.length));
}
export function importCycles(){
  const files=["apps","shared"].flatMap(dir=>readdirSync(join(root,dir),{recursive:true}).map(name=>join(root,dir,name)))
    .filter(file=>file.endsWith(".js")&&!/[\\/](node_modules|vendor|dist)[\\/]/.test(file));
  const links=new Map(files.map(file=>[file,[...readFileSync(file,"utf8").matchAll(statement)]
    .map(m=>target(file,m[1])).filter(to=>to&&existsSync(to))]));
  // 지금 따라가는 길에 다시 나온 파일이 있으면 순환이다.
  const done=new Set(),path=[],found=[];
  function follow(file){
    if(path.includes(file))return found.push([...path.slice(path.indexOf(file)),file].map(f=>relative(root,f).replaceAll("\\","/")));
    if(done.has(file))return;
    path.push(file);
    for(const to of links.get(file)||[])follow(to);
    path.pop();
    done.add(file);
  }
  for(const file of files)follow(file);
  return {files:files.length,links:[...links.values()].flat().length,found};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const {files,found}=importCycles();
  for(const cycle of found)console.error("순환 참조: "+cycle.join(" → "));
  console.log(`파일 ${files}개, 순환 참조 ${found.length}개`);
  if(found.length)process.exitCode=1;
}

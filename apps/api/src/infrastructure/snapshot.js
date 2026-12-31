import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
export const fixtures=process.env.NODE_ENV==="test" && process.env.NADEURI_FIXTURE==="1";
// The synthetic catalogue is opt-in and never available in deployed or SQL mode.
export const uiDemo=!fixtures && process.env.LOCAL_CATALOG==="demo" &&
  process.env.DB_MODE==="memory" && (!process.env.NODE_ENV||process.env.NODE_ENV==="development") &&
  process.argv.includes("--local-accounts") && !process.argv.includes("--dist") && !process.env.SERVICE_URL;
export const bundleURL=new URL(fixtures?"../../../../tests/fixtures/demo/bundle.json":uiDemo?"../../../../data/ui-demo/bundle.json":"../../../../data/processed/bundle.json",import.meta.url);
const blank=()=>{const b={preview:true,items:[],vectors:{},idf:[],vocabulary:[],tokenizer:"empty",registry:{groups:[],tags:[],nextGroup:1,nextId:1,questions:[]}};
  return {...b,version:createHash("sha256").update(JSON.stringify(b)).digest("hex")};};
export function loadSnapshot(url=bundleURL){
// MySQL에서는 장소와 태그를 모두 DB에서 읽는다.
if(!fixtures && process.env.DB_MODE==="mysql")return {...blank(),preview:false};
if(!fixtures){
  if(process.env.NODE_ENV==="production")throw Error("Local preview disabled in production");
  if(process.env.LOCAL_CATALOG==="empty"){
    return blank();
  }
}
const b=JSON.parse(readFileSync(url,'utf8'));if(createHash('sha256').update(b.payload).digest('hex')!==b.version)throw Error('Snapshot hash mismatch');const p=JSON.parse(b.payload);if(p.vocabulary.length!==p.idf.length||new Set(p.vocabulary).size!==p.vocabulary.length||!p.idf.every(x=>Number.isFinite(x)&&x>0)||p.items.some(x=>!p.vectors[x.id])||Object.values(p.vectors).some(v=>Object.entries(v).some(([k,x])=>!/^\d+$/.test(k)||+k>=p.vocabulary.length||!Number.isFinite(x))))throw Error('Invalid snapshot');if(!fixtures && (!p.preview || (uiDemo?p.items.some(x=>!x.demo):p.items.some(x=>x.demo))))throw Error("Unexpected data source");
return {...p,version:b.version};}
const current=loadSnapshot();export const snapshot=()=>current;

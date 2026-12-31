// On first local startup only, migrate the two map settings from a sibling installation.
// Never execute a previous version's configuration or overwrite an existing .env.
import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {parseEnv} from "node:util";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

export function loadMaps(root,env=process.env){
  const file=join(root,'.env');
  const names=['KAKAO_JS_KEY','KAKAO_REST_KEY'];
  if(existsSync(file)){
    const current=parseEnv(readFileSync(file,'utf8'));
    for(const key of [...names,"EMBEDDING_API_URL","EMBEDDING_TIMEOUT_MS","OCTOMO_API_KEY","OCTOMO_WITHIN_MINUTES","PHONE_HASH_SECRET","PHONE_AUTH_PROVIDER"]) if(current[key]) env[key]??=current[key].trim();
    return;
  }
  if(names.some(k=>env[k]))return;
  const local=process.argv.includes("--local-accounts")&&!process.argv.includes("--dist")&&
    (!env.NODE_ENV||env.NODE_ENV==="development")&&env.DB_MODE==="memory";
  const extra=local?"EMBEDDING_API_URL=\nEMBEDDING_TIMEOUT_MS=5000\nOCTOMO_API_KEY=\n":"";
  if(local)env.EMBEDDING_TIMEOUT_MS??="5000";
  for(const folder of ['nadeuri-v4.6.2','nadeuri-v4.6.1','nadeuri-v4.6','nadeuri-v4.5']){
    const old=join(root,'..',folder,'.env');
    if(!existsSync(old))continue;
    const source=parseEnv(readFileSync(old,'utf8'));
    const valid=names.filter(k=>/^[\da-zA-Z_-]{16,128}$/.test(source[k]||''));
    if(!valid.includes('KAKAO_JS_KEY')) continue;
    writeFileSync(file,valid.map(k=>k+'='+source[k]).join('\n')+'\n'+extra,{flag:'wx',mode:0o600});
    for(const key of valid)env[key]=source[key];
    return;
  }
  writeFileSync(file,'KAKAO_JS_KEY=\nKAKAO_REST_KEY=\n'+extra,{flag:'wx',mode:0o600});
}
if(process.argv[1] && !process.env.NODE_TEST_CONTEXT){
  try{loadMaps(fileURLToPath(new URL('../',import.meta.url)));}
  catch{console.warn('지도 설정을 읽지 못했습니다. 프로젝트 루트의 .env를 확인하세요.');}
}

if(process.argv.includes("--local-accounts")&&!process.argv.includes("--dist")){
  process.env.NODE_ENV??="development";
}

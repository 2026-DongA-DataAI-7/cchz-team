// Explicit invocation only. Collect candidate addresses; no automatic write to catalogue.
import {mkdirSync,writeFileSync,existsSync,readFileSync} from 'node:fs';
import {snapshot} from '../apps/api/src/infrastructure/snapshot.js';
import {geocode,locationStatus} from '../apps/api/src/modules/location/index.js';
import {point} from '../apps/web/src/shared/geo.js';
const file='data/local/coordinates.review.json';
if(!locationStatus().restConfigured){console.error('KAKAO_REST_KEY 미설정');process.exit(1);}
mkdirSync('data/local',{recursive:true});
const previous=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):[];
const rows=[];let failed=0;
for(const p of snapshot().items.filter(p=>!p.demo&&!point(p)&&p.address)){
  const old=previous.find(r=>r.id===p.id&&r.address===p.address&&r.matches?.length);
  if(old){rows.push(old);continue;}
  try{const r=await geocode(p.address);rows.push({id:p.id,name:p.name,address:p.address,matches:r.matches,approved:false,selected:0});if(!r.matches.length)failed++;}
  catch(e){failed++;rows.push({id:p.id,name:p.name,address:p.address,matches:[],approved:false,selected:0,error:e.message});}
  writeFileSync(file,JSON.stringify(rows,null,2));
  await new Promise(r=>setTimeout(r,200));
}
writeFileSync(file,JSON.stringify(rows,null,2));console.log(`${rows.length}건 후보 저장, ${failed}건 확인 필요: ${file}`);process.exitCode=failed?1:0;

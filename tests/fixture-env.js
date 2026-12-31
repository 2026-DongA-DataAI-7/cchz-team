import {mkdtempSync,copyFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const dir=mkdtempSync(join(tmpdir(),'nadeuri-fixture-'));
process.on('exit',()=>rmSync(dir,{recursive:true,force:true}));
Object.assign(process.env,{NODE_ENV:"test",NADEURI_FIXTURE:"1",DB_MODE:"memory",LOCAL_CATALOG:"v21",OCTOMO_API_KEY:"",EMBEDDING_API_URL:"",TAG_STORE_PATH:join(dir,'tags.json')});
copyFileSync(new URL('./fixtures/demo/tags.json',import.meta.url),process.env.TAG_STORE_PATH);

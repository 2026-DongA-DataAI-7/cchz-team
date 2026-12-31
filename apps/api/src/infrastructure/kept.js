// 서버 메모리에 두고 쓰는 정보를 MySQL에 그대로 남긴다.
// 화면에 성공을 알리기 전에 commit()으로 저장하고, 저장하지 못하면 메모리도 마지막 저장 상태로 되돌린다.
// 메모리 모드에서는 보통 Map과 같다.
import {AsyncLocalStorage} from "node:async_hooks";
import {db,transaction} from "./db.js";
const stores=[],undone=[];
let live=false,poisoned=false,tail=null,next=null,failures=0;
// 요청마다 처음 고친 때의 실패 횟수를 적어 둔다. 성공을 알리기 전에 늘었으면 고친 값이 되돌려졌을 수 있다.
const asking=new AsyncLocalStorage();
export const request=work=>asking.run({since:null,undo:[]},work);
// 한 번만 쓰는 인증처럼 DB에 없는 값을 쓴 뒤 저장에 실패하면 다시 쓸 수 있게 돌려놓는다.
export const ifUnsaved=work=>{asking.getStore()?.undo.push(work);};
// Set은 JSON에 없으므로 표시를 붙여 담는다.
const pack=value=>JSON.stringify(value,(_,x)=>x instanceof Set?{$set:[...x]}:x);
const unpack=text=>JSON.parse(text,(_,x)=>x&&typeof x==="object"&&Array.isArray(x.$set)?new Set(x.$set):x);
// 전용 표가 없는 정보는 app_record에 종류와 이름으로 담는다.
export const record=kind=>({
  async load(c){
    const [rows]=await c.execute("SELECT record_key id,CAST(record_data AS CHAR) data FROM app_record WHERE record_kind=?",[kind]);
    return rows.map(r=>[r.id,unpack(r.data)]);
  },
  save:(c,key,value)=>c.execute("INSERT INTO app_record(record_kind,record_key,record_data) VALUES(?,?,?) ON DUPLICATE KEY UPDATE record_data=VALUES(record_data)",[kind,key,pack(value)]),
  remove:(c,key)=>c.execute("DELETE FROM app_record WHERE record_kind=? AND record_key=?",[kind,key]),
});
class Kept extends Map{
  dirty=new Set();
  saved=new Map();
  // 내용이 바뀔 때마다 오른다. 목록 캐시가 견준다.
  version=0;
  constructor(name,{order=5,table=record(name),change=()=>{},restored=()=>{}}={}){
    super();
    Object.assign(this,{name,order,table,change,restored});
  }
  set(key,value){
    const old=this.get(key);
    super.set(key,value);
    this.change(key,value,old);
    return this.touch(key);
  }
  delete(key){
    const old=this.get(key),had=super.delete(key);
    if(had){this.change(key,undefined,old);this.touch(key);}
    return had;
  }
  clear(){for(const key of [...this.keys()])this.delete(key);}
  // 들어 있는 값의 속을 고쳤을 때 부른다.
  touch(key){
    this.version++;
    if(live){
      this.dirty.add(key);
      const asked=asking.getStore();
      if(asked)asked.since??=failures;
    }
    return this;
  }
  // 저장하지 못한 값을 마지막 저장 상태로 되돌린다. 다른 곳이 들고 있는 객체도 함께 돌아가게 제자리에서 고친다.
  revert(key){
    this.version++;
    const text=this.saved.get(key),now=this.get(key);
    if(text===undefined){
      super.delete(key);
      return this.change(key,undefined,now);
    }
    let old=unpack(text);
    if(now&&typeof now==="object"&&!Array.isArray(now)&&!(now instanceof Set)){
      for(const k of Object.keys(now))delete now[k];
      old=Object.assign(now,old);
    }
    super.set(key,old);
    this.change(key,old,now);
  }
  // 메모리에서만 뺀다. DB의 줄은 discard()가 따로 지운다.
  forget(key){
    const old=this.get(key);
    if(!super.delete(key))return;
    this.version++;
    this.saved.delete(key);
    this.dirty.delete(key);
    this.change(key,undefined,old);
  }
  put(key,value){
    this.version++;
    super.set(key,value);
    this.saved.set(key,pack(value));
    this.change(key,value,undefined);
  }
}
export function kept(name,options){
  const store=new Kept(name,options);
  stores.push(store);
  stores.sort((a,b)=>a.order-b.order);
  return store;
}
// 저장에 실패해 되돌렸을 때 캐시를 비우는 함수를 더한다.
export const onRevert=work=>undone.push(work);
export const isLive=()=>live;
export async function restore(){
  const c=await db.getConnection();
  try{
    for(const store of stores)for(const [key,value] of await store.table.load(c))store.put(key,value);
    live=true;
    for(const store of stores)await store.restored(c);
  }finally{c.release();}
}
export const dirty=()=>stores.some(s=>s.dirty.size>0);
// 지금까지 바뀐 값을 저장한다. 저장이 끝나야 이어지고, 실패하면 오류를 던진다.
// 아직 시작하지 않은 저장이 있으면 함께 기다린다.
export function commit(){
  if(next)return next;
  if(!live||!dirty()&&!poisoned)return tail||Promise.resolve();
  const start=()=>{next=null;return flush();},mine=(tail||Promise.resolve()).then(start,start);
  next=tail=mine;
  mine.catch(()=>{}).then(()=>{if(tail===mine)tail=null;});
  return mine;
}
// 다른 저장과 묶지 않고 따로 지운다. 지우지 못하면 오류를 던지고 값은 그대로 둔다. 다른 요청의 저장은 되돌리지 않는다.
// 저장과 차례를 지켜 돌므로, 저장하는 중인 값을 지워 DB에 줄만 남는 일이 없다.
// keys가 함수면 지울 차례에 부른다. 앞선 저장이 실패해 되돌아간 값으로 고른 것을 지우지 않게 한다.
export function discard(store,keys){
  const work=async()=>{
    const list=typeof keys==="function"?keys():keys,rows=list.filter(key=>store.saved.has(key));
    if(live&&rows.length)await transaction(async c=>{for(const key of rows)await store.table.remove(c,key,unpack(store.saved.get(key)));})
      .catch(e=>{console.error("[db] 지우기 실패",store.name,e.code||e.message);throw refusal();});
    for(const key of list)store.forget(key);
  };
  const mine=(tail||Promise.resolve()).then(work,work),quiet=mine.catch(()=>{});
  tail=quiet;
  quiet.then(()=>{if(tail===quiet)tail=null;});
  return mine;
}
// 요청이 성공을 알리기 전에 부른다. 2초마다 도는 저장이나 다른 요청의 저장이 먼저 실패해 되돌린 것도 실패로 알린다.
export async function settle(){
  const asked=asking.getStore();
  try{
    await commit();
    if(asked?.since!=null&&asked.since!==failures)throw refusal();
  }catch(e){
    for(const work of asked?.undo.splice(0)||[])work();
    throw e;
  }
}
async function write(batch){
  await transaction(async c=>{
    for(const {store,key,text,before} of batch)if(text!==undefined)await store.table.save(c,key,unpack(text),before===undefined?undefined:unpack(before));
    for(const {store,key,text,before} of [...batch].reverse())if(text===undefined&&before!==undefined)await store.table.remove(c,key,unpack(before));
  });
}
async function flush(){
  // 앞의 저장이 실패하는 동안 되돌린 값 위에 고친 것은 저장하지 않는다.
  if(poisoned){
    poisoned=false;failures++;
    for(const store of stores)for(const key of store.dirty){store.dirty.delete(key);store.revert(key);}
    throw refusal();
  }
  const batch=stores.flatMap(store=>[...store.dirty].map(key=>({store,key,text:store.has(key)?pack(store.get(key)):undefined,before:store.saved.get(key)})))
    .filter(x=>x.text!==x.before);
  for(const store of stores)store.dirty.clear();
  if(!batch.length)return;
  for(let tries=1;;tries++){
    try{await write(batch);break;}
    catch(e){
      if(tries<3&&["ER_LOCK_DEADLOCK","ER_LOCK_WAIT_TIMEOUT"].includes(e.code))continue;
      failures++;
      console.error("[db] 저장 실패",[...new Set(batch.map(x=>x.store.name))].join(","),e.code||e.message);
      for(const {store,key} of batch){
        // 저장하는 동안 같은 값을 또 고친 요청도 실패로 알린다.
        if(store.dirty.delete(key))poisoned=true;
        store.revert(key);
      }
      for(const work of undone)work();
      throw refusal();
    }
  }
  for(const {store,key,text} of batch){
    if(text===undefined)store.saved.delete(key);
    else if(store.table.once){store.saved.delete(key);if(!store.dirty.has(key))Map.prototype.delete.call(store,key);}
    else store.saved.set(key,text);
  }
}
const refusal=()=>Object.assign(Error("저장하지 못했어요. 잠시 후 다시 시도해 주세요."),{status:503});
// 요청 없이 바뀐 값(예약 알림, 만료)도 남긴다.
export const startSaving=()=>setInterval(()=>commit().catch(()=>{}),2000).unref();
// 시험에서 표시를 빠뜨린 수정이 있는지 찾는다.
export const drift=()=>stores.flatMap(s=>[...s].filter(([key,value])=>!s.dirty.has(key)&&s.saved.has(key)&&s.saved.get(key)!==pack(value)).map(([key])=>s.name+"/"+key));

// 비회원이 일정에 담으려던 도우미 초안을 로그인할 때까지 들고 있는다.
// 가입 인증 링크는 새 창에서 열린다. 그 창에서 로그인해도 이어지도록 이 기기에 30분만 적어 둔다(인증 링크의 유효 시간과 같다).
// 담는 것은 초안(장소 번호, 지역, 기간, 출발 시간)과 말한 날짜, 인원뿐이다. 회원 정보는 없다.
// 창마다 든 초안에 이름표(id)를 붙여 따로 적는다. 창은 제가 맡은 초안 하나만 읽고 지운다. 새로고침해도 같은 초안을 맡는다.
// 맡은 것이 없는 창은 로그인·가입·가입 인증·일정 주소로 열었을 때만 가장 나중에 든 것을 이어받아 맡는다.
// 초안은 일정에 담았을 때(takeDraft)와 든 창이 화면을 떠났을 때(dropDraft)만 지운다. 담지 못했으면 남는다.
const KEY="nadeuri-v1:held-draft";
export const HOLD_MS=30*60*1000;
// 한 기기에 적어 두는 초안 수. 넘으면 오래된 것부터 버린다.
const MOST=5;
// 이 창이 맡은 초안을 적는 자리. 창마다 따로이고 새로고침해도 남는다.
const OWN="nadeuri-v1:held-draft-own";
// own: 이 창이 맡은 초안의 이름표와, 이 창이 직접 든 것인지(made). 이어받은 창은 떠나도 남의 초안을 지우지 않는다.
// spare: 저장소에 적지 못한 초안. 이 창에서만 이어진다. 적힌 적이 없으니 다른 창이 담았을 리 없다.
// reads: 맡은 것이 없을 때 다른 창이 든 초안을 이어받아도 되는지.
let own=null,spare=null,reads=false;
function claim(next){
  own=next;
  try{own?sessionStorage.setItem(OWN,JSON.stringify(own)):sessionStorage.removeItem(OWN);}catch{}
}
function claimed(){
  try{const x=JSON.parse(sessionStorage.getItem(OWN));return typeof x?.id==="string"?{id:x.id,made:x.made===true}:null;}catch{return null;}
}
const fresh=(x,now)=>!!x&&typeof x.id==="string"&&Array.isArray(x.plan?.stops)&&Number.isFinite(x.at)&&x.at<=now&&now-x.at<HOLD_MS;
const label=now=>now.toString(36)+"-"+Math.random().toString(36).slice(2,10);
// 적어 둔 초안들. 저장소를 쓸 수 없으면 undefined다. 30분이 지났거나 모양이 다른 것은 버린다.
function stored(now){
  try{
    const raw=localStorage.getItem(KEY);
    if(raw===null)return [];
    let found=null;
    try{found=JSON.parse(raw);}catch{}
    const list=Array.isArray(found)?found.filter(x=>fresh(x,now)):[];
    if(!Array.isArray(found)||list.length!==found.length)write(list);
    return list;
  }catch{return undefined;}
}
function write(list){
  try{list.length?localStorage.setItem(KEY,JSON.stringify(list)):localStorage.removeItem(KEY);}catch{}
}
const without=(id,now)=>{const list=stored(now);if(list?.some(x=>x.id===id))write(list.filter(x=>x.id!==id));};
// 앱을 연 주소가 로그인, 가입, 가입 인증, 일정 화면인지.
export const keepsDraft=hash=>/^#(?:account|join|planner)$|^#verify=/.test(String(hash||""));
// 앱을 열 때 한 번 부른다. 새로고침한 창은 맡고 있던 초안을 다시 맡는다.
// 다른 주소로 연 창은 남이 적어 둔 초안을 읽지 않는다. 한참 뒤 홈으로 들어와 로그인한 사람에게 옛 초안이 끼어들지 않는다.
export function openDrafts(hash){
  spare=null;
  reads=keepsDraft(hash);
  claim(reads?claimed():null);
}
// 초안을 든다. 이 창이 앞서 든 것은 새것으로 바꾼다.
export function holdDraft(draft,now=Date.now()){
  const before=own?.made?own.id:null,mine={id:label(now),plan:draft.plan,booking:draft.booking,at:now};
  claim({id:mine.id,made:true});
  const list=stored(now);
  if(list)write([...list.filter(x=>x.id!==before),mine].slice(-MOST));
  // 저장소가 가득 찼거나 막혀 적지 못했으면 이 창이 들고 있는다.
  spare=stored(now)?.some(x=>x.id===mine.id)?null:mine;
}
// 이 창이 맡은 초안. 다른 창에서 이미 담았거나 30분이 지났으면 null이다. adopt가 false면 남이 든 것을 새로 이어받지 않는다.
function kept(now,adopt){
  const list=stored(now),newest=!own&&adopt&&reads&&list?.at(-1);
  if(newest)claim({id:newest.id,made:false});
  if(!own)return null;
  const draft=list?.find(x=>x.id===own.id)||(spare?.id===own.id&&fresh(spare,now)?spare:null);
  return draft?{plan:draft.plan,booking:draft.booking}:null;
}
export const heldDraft=(now=Date.now())=>kept(now,true);
// 새로고침으로 다시 연 창이 이미 맡고 있던 초안.
export const ownDraft=(now=Date.now())=>kept(now,false);
// 이 창은 더 읽지 않는다. all이면 맡은 초안을 지우고, 아니면 이 창이 직접 든 것만 지운다.
function leave(now,all){
  const mine=own;
  claim(null);
  spare=null;
  reads=false;
  if(mine&&(all||mine.made))without(mine.id,now);
}
// 로그인 화면과 일정 화면을 떠났다. 이어받은 창이 떠나도 든 창의 초안은 남는다.
export const dropDraft=(now=Date.now())=>leave(now,false);
// 일정에 담았다. 맡은 초안만 지워서 두 번 담지 않는다. 다른 창이 따로 든 초안은 남는다.
export const takeDraft=(now=Date.now())=>leave(now,true);

import {courseConfig} from "../../../../web/src/features/courseConfig.js";
import {ROLE_REASONS} from "../../../../web/src/features/courseDay.js";
import {durations,titleOf,MAX_NIGHTS} from "../../../../web/src/features/planModel.js";
import {canRecommend} from "../../../../web/src/shared/placePolicy.js";
import {distance,point} from "../../../../web/src/shared/geo.js";
import {awayArea} from "../../../../web/src/shared/regions.js";

// 라니가 방금 보여 준 일정 초안을 말로 고친다.
// 말을 알아듣는 부분(understand)과 실행하는 부분(act)을 나눈다. understand는 말에서 행동을 고르고, act는 행동을 검사하고 일정을 다시 만든다.
// 나중에 AI가 행동을 정해 주면 understand 대신 그 값을 act에 넘긴다. 번호, 날짜, 장소 수는 누가 정했든 act가 검사한다.
// 행동: plan_keep(번호만 남기기), plan_remove(번호 빼기), plan_reduce(하루 장소 수 줄이기), plan_reset(처음부터 다시),
//       plan_undo(되돌리기), plan_replace(바꿔 넣기, 아직 못 함), plan_cannot(넣기와 번호 없는 바꾸기, 아직 못 함), ask(초안에 대해 되묻기), plan_new(다른 지역이나 기간으로 새로 짜기, 실행은 plan()이 한다).
// 할 수 없는 고치기로 읽을 때 섞여도 되는 낱말 수. ("경주 첨성대 넣어줘")
const CANNOT_REST=3;
const KINDS=new Set(["visit","breakfast","lunch","dinner","stay"]),MAX_STOPS=80;
const stopsOf=(raw,by,days,off)=>{
  if(!Array.isArray(raw)||!raw.length||raw.length>MAX_STOPS)return null;
  const stops=raw.map((x,i)=>({no:i+1,day:Number(x?.day),id:x?.id,kind:KINDS.has(x?.kind)?x.kind:"visit"}));
  // 번호는 화면에 보인 순서다. 날짜는 뒤로만 간다.
  const fine=stops.every((x,i)=>typeof x.id==="string"&&by.has(x.id)&&Number.isInteger(x.day)&&x.day>=1&&x.day<=days&&(!i||x.day>=stops[i-1].day));
  // gone: 초안을 본 뒤 "관심 없음"으로 돌린 곳. 번호는 화면과 같게 두고, 고친 일정에는 넣지 않는다.
  return fine?stops.map(x=>({...x,name:by.get(x.id).name,...(off.has(x.id)&&{gone:true})})):null;
};
// 식당이나 숙소를 넣지 못했다는 안내. 초안을 고쳐도 남기려고 화면이 되돌려 보낸다. 우리가 한 말만 받는다.
const NOTICED=new Set(["lunch","dinner","stay"]),REASONS=new Set(ROLE_REASONS);
const noticesOf=(raw,days)=>Array.from({length:days},(_,i)=>{
  const day=Array.isArray(raw)&&Array.isArray(raw[i])?raw[i]:[],byRole=new Map();
  for(const x of day)if(NOTICED.has(x?.role)&&REASONS.has(x?.reason)&&!byRole.has(x.role))byRole.set(x.role,{role:x.role,reason:x.reason});
  return [...byRole.values()];
});
// 화면이 보낸 초안을 검사한다. 없거나 내린 곳이 있거나 모양이 다르면 초안이 없는 것으로 본다.
export function readDraft(raw,items,hidden=[]){
  if(!raw||typeof raw!=="object"||typeof raw.region!=="string"||!Object.hasOwn(durations,raw.length))return null;
  const nights=raw.length==="연박"?Number(raw.nights):raw.length==="1박 2일"?1:0;
  if(!Number.isInteger(nights)||nights<0||nights>MAX_NIGHTS||(raw.length==="연박"&&nights<2))return null;
  const off=new Set(hidden),none=new Set(),by=new Map(items.filter(p=>canRecommend(p,none)).map(p=>[p.id,p]));
  const stops=stopsOf(raw.stops,by,nights+1,off);
  if(!stops)return null;
  return {region:raw.region.slice(0,40),length:raw.length,nights,stops,back:raw.back?stopsOf(raw.back,by,nights+1,off):null,
    notices:noticesOf(raw.notices,nights+1),backNotices:noticesOf(raw.backNotices,nights+1)};
}

// 말을 조각으로 나눠 읽는다. 일정을 고치는 말(대상, 동작, 조사)을 하나씩 떼어 내고, 남는 말이 없을 때만 고치는 말로 본다.
// 다른 말이 섞였으면 고치지 않고 null을 돌려준다. 그 말은 AI와 장소 찾기로 가고, 힘들다는 말인지도 거기서 판단한다.
const END="(?:\\s*(?:해|하))?(?:\\s*(?:줘요?|주라|주세요|줄래요?|주실래요|줘라|버려|버려줘|주고|자|요|고\\s*싶어요?|고|주면\\s*돼))?(?![가-힣])";
const word=(stems,end=END)=>new RegExp("(?<![가-힣])(?:"+stems+")"+end,"g");
const PARTS=[
  // 하지 말라는 말, 그대로 두라는 말
  ["no",word("(?:빼|삭제하|지우|없애|제외하|제거하|취소하|바꾸|줄이|건드리)지\\s*(?:마|말)[가-힣]*|안\\s*(?:빼|지워|삭제|없애)[가-힣]*|그대로\\s*(?:둬|두|놔|놔둬)[가-힣]*","")],
  // "1번 빼고 다", "1번 말고": 남기라는 말일 수 있다
  ["except",word("빼고는?|빼곤|말고는?|말구|제외하고는?|외에는?","(?=\\s*(?:다|전부|모두|싹|나머지))")],
  // 장소를 넣어 달라는 말. 아직 못 한다.
  ["add",word("(?:(?:한|두|세|몇)\\s*(?:곳|군데|개)\\s*)?(?:더\\s*)?(?:넣어|넣|추가|더해|끼워)")],
  // "숙소 다른 데로", "점심 딴 곳으로"
  ["instead",word("(?:다른|딴)\\s*(?:데|곳|거|것|걸)(?:으로|로)?","(?![가-힣])")],
  ["instead",word("대신|말고는?|말구|교체|바꿔|바꾸|변경","(?:\\s*(?:해|하))?(?:\\s*(?:줘요?|주라|주세요|줄래요?|자|요))?(?![가-힣])")],
  ["grow",word("늘려|늘리")],
  ["reset",word("처음부터(?:\\s*(?:다시|새로))?(?:\\s*(?:짜|만들어))?|(?:다시|새로)\\s*(?:짜|만들어|만들)")],
  ["undo",word("되돌리기|되돌려|되돌리|원래대로|원상복구|아까\\s*(?:걸로|거로|것으로|일정으로)|방금\\s*(?:거|것|건)")],
  ["cancel",word("취소")],
  ["remove",word("빼|삭제|지워|지우|제외|없애|제거")],
  ["keep",word("남겨|남기|남길래|남겨둬|남겨두")],
  ["reduce",word("줄여|줄이")],
  // "너무 많은데 1,4번만"의 많다는 까닭이다. 번호가 없을 때만 줄여 달라는 말로 읽는다.
  ["many",word("(?:(?:너무|좀|조금|넘|되게|꽤)\\s*)?(?:많(?:아요?|은데요?|네요?|다|음)|빡빡(?:해요?|하다|하네요?|한데요?)?|빠듯(?:해요?|하네요?|한데요?)?)","(?![가-힣])")],
  ["rest",word("나머지는?|그\\s*외는?|이외는?","(?![가-힣])")],
  ["all",word("다|전부|모두|싹|전체","(?![가-힣])")],
];
const KIND_WORDS=[[/아침|조식/g,["breakfast"]],[/점심|중식/g,["lunch"]],[/저녁|석식/g,["dinner"]],[/숙소|숙박|잘\s*곳/g,["stay"]],[/식당|밥집|식사|밥/g,["breakfast","lunch","dinner"]]];
// 뜻 없이 붙는 말. 남은 낱말이 모두 이것이면 고치는 말이다.
const FILLER=/^(?!하루하루)(?:은|는|이|가|을|를|도|만|이랑|랑|하고|과|와|및|그리고|에서|에서는|에는|에|의|으로|로|요|좀|그냥|일단|그럼|그러면|이제|음|아|응|네|넵|ㅇㅇ|일정|코스|초안|계획|하루|하루에|곳|것|거|번|정도|쯤|씩|해|해줘|해줘요|해주라|해주세요|해줄래|해요|하자|할래|할게|할게요|갈래|갈래요|갈게|갈게요|가자|가요|줘|주라|주세요|부탁해|부탁해요|부탁드려요|부탁드립니다|부탁)+$/;
const WORDS_DAY={첫:1,첫째:1,둘째:2,둘:2,셋째:3,셋:3};
function parse(q){
  const out={numbers:[],days:[],kinds:[],count:null,length:false,only:false,as:false,question:!/(?:줄래요?|주실래요|주겠어요?)\s*[?？]*\s*$/.test(q)&&/[?？]|(?:까|니|나요|냐|어때|어떄)\s*$/.test(q),flags:new Set()};
  let s=" "+String(q).replace(/[.!?？…]+/g," ")+" ";
  const take=(re,fn)=>{s=s.replace(re,(...m)=>{fn?.(m);return " ";});};
  out.only=/(?:\d|번|차|날|아침|점심|저녁|숙소|식당|곳)\s*만(?![가-힣])/.test(s);
  out.as=/(?:\d|번|곳)\s*(?:으로|로)(?=\s|해|하|갈|가|할|줄)/.test(s);
  const listed=/\d\s*번/.test(s)||/\d\s*,\s*\d/.test(s);
  take(/(\d+)\s*박(?:\s*(\d+)\s*일)?|당일치기|당일|반나절|이틀|사흘/g,()=>{out.length=true;});
  take(/(\d)\s*일\s*차|(\d)\s*일(?=\s*(?:일정|은|는|에서|에는|에|도|만|부터))|(?<![가-힣])(첫째|둘째|셋째|첫|둘|셋)\s*째?\s*날/g,m=>out.days.push(Number(m[1]||m[2])||WORDS_DAY[m[3]]));
  take(/(\d{1,2})\s*(?:곳|군데|개)/g,m=>{out.count=Number(m[1]);});
  if(listed){
    // "1번부터 5번까지", "1~3번", "1-3"은 범위다.
    take(/(\d{1,3})\s*번?\s*(?:~|-|부터)\s*(\d{1,3})\s*번?(?:\s*까지)?/g,m=>{
      const a=Number(m[1]),b=Number(m[2]);
      if(a<=b&&b-a<MAX_STOPS)for(let n=a;n<=b;n++)out.numbers.push(n);else out.numbers.push(a,b);
    });
    // 단위가 붙은 수("2,3시간", "3명")는 번호가 아니다. 떼지 않고 남겨 고치는 말이 아닌 것으로 본다.
    take(/(\d{1,3})(?:\s*번)?(?!\s*(?:\d|시|분|명|월|원|km|시간|일|박|인|살|세|년|만\s*원|천|백))/g,m=>out.numbers.push(Number(m[1])));
    take(/,/g);
  }
  out.numbers=[...new Set(out.numbers)].sort((a,b)=>a-b);
  for(const [re,kinds] of KIND_WORDS)take(re,()=>out.kinds.push(...kinds));
  out.kinds=[...new Set(out.kinds)];
  for(const [flag,re] of PARTS)take(re,()=>out.flags.add(flag));
  out.rest=s.split(/\s+/).filter(x=>x&&!FILLER.test(x));
  return out;
}
// 초안의 장소를 가리키며 한 말인데 알아듣지 못했는지. 장소를 찾지 않고 말하는 법을 알려 줄 때 쓴다.
export const pointsAtDraft=(q,draft)=>[...String(q||"").matchAll(/(\d{1,3})\s*번/g)].some(m=>Number(m[1])>=1&&Number(m[1])<=draft.stops.length);
// 말에서 행동을 고른다. 초안을 고치는 말이 아니면 null이고, 그 말은 전처럼 새 일정이나 장소 찾기로 간다.
// renames(말): 말에 다른 지역이나 기간이 들었는지. "부산으로 다시 짜줘"는 처음부터 다시가 아니라 새 일정(plan_new)이다.
// loose: 다른 낱말이 조금 섞여도 할 수 없는 고치기(넣기, 번호 없는 바꾸기)인지 본다. 평소 답을 먼저 구해 보고 찾은 것이 없을 때만 쓴다.
export function understand(q,draft,{renames=()=>false,loose=false}={}){
  const text=String(q||"").trim();
  if(!draft||!text)return null;
  const p=parse(text),f=p.flags,has=x=>f.has(x),n=p.numbers.length>0;
  // 묻는 말은 고치지 않는다.
  if(p.question)return null;
  // 할 수 없는 고치기를 한 곳에서 받는다. 장소를 넣어 달라는 말("첨성대 넣어줘", "한 곳 더 넣어줘")과
  // 번호 없이 식사나 숙소를 바꿔 달라는 말("점심 바꿔줘", "숙소 다른 데로")이다. 못 한다고 답하고 할 수 있는 것을 권한다.
  const cannot=n||has("no")||has("remove")||has("keep")||p.length?null:has("add")?"add":has("instead")&&p.kinds.length?"replace":null;
  if(cannot&&(!p.rest.length||(loose&&p.rest.length<=CANNOT_REST)))return {action:"plan_cannot",what:cannot,...(p.kinds.length&&{kinds:p.kinds})};
  if(p.rest.length){
    // "5번 대신 카페", "7번 다른 곳으로 바꿔줘": 바꿔 넣을 것을 말한 한두 낱말만 남는다.
    if(n&&has("instead")&&!has("remove")&&p.rest.length<=2)return {action:"plan_replace",numbers:p.numbers};
    // "부산으로 다시 짜줘": 지역 이름만 남는다.
    if(!n&&has("reset")&&p.rest.length<=2&&renames(text))return {action:"plan_new"};
    return null;
  }
  const where={...(p.kinds.length&&{kinds:p.kinds}),...(p.days.length===1&&{day:p.days[0]})};
  // 번호와 함께 말한 일차와 종류도 넘긴다. 그 번호가 말한 일차나 종류가 아니면 act가 고치지 않고 되묻는다. ("2일차 1번 빼줘")
  const picked={numbers:p.numbers,...where};
  const target=n||p.kinds.length>0||p.days.length>0;
  // 바람을 말한 문장("빼고 싶어")은 가리킨 곳이 있을 때만 고치는 말이다.
  if(/싶/.test(text)&&!target)return null;
  // 반대로 읽기 쉬운 말은 고치지 않고 되묻는다: 하지 말라는 말, "빼고 다", "말고", "나머지", 남기기와 빼기가 섞인 말.
  if(has("many")&&!n)f.add("reduce");
  f.delete("many");
  const mixed=has("no")||has("except")||has("rest")||(has("remove")&&has("keep"))||(has("instead")&&!n);
  if(n){
    // "3번 말고"만 말했으면 뺄지 남길지 모른다.
    if(has("instead")&&!has("remove")&&!has("except")&&/대신|교체|바꿔|바꾸|변경/.test(text))return {action:"plan_replace",numbers:p.numbers};
    if(has("instead"))return {action:"ask",about:"which",numbers:p.numbers};
    if(mixed||has("reduce")||(has("all")&&!has("remove")))return {action:"ask",about:"which",numbers:p.numbers};
    if(has("remove")||has("cancel"))return {action:"plan_remove",...picked};
    if(has("keep")||p.only||p.as)return {action:"plan_keep",...picked};
    return {action:"ask",about:"which",numbers:p.numbers};
  }
  if(has("undo")||(has("cancel")&&!target&&!has("all")))return mixed?{action:"ask"}:{action:"plan_undo"};
  if(has("reset"))return mixed||target?{action:"ask"}:{action:renames(text)?"plan_new":"plan_reset"};
  // "2박으로 늘려줘", "당일치기로 바꿔줘"
  if(p.length&&(has("instead")||has("grow")||has("reduce")))return target?{action:"ask"}:{action:"plan_new"};
  if(mixed||p.days.length>1)return target||f.size?{action:"ask"}:null;
  if(has("reduce")||(p.count&&(p.only||p.as||!f.size))){
    if(p.kinds.length||has("remove")||has("keep"))return {action:"ask"};
    return {action:"plan_reduce",...(where.day&&{day:where.day}),...(p.count&&{count:p.count})};
  }
  // "숙소 빼줘", "2일차 점심 빼줘", "2일차 빼줘", "점심만 남겨줘"
  if(target&&(has("remove")||has("cancel")))return {action:"plan_remove",...where};
  if(target&&(has("keep")||p.only))return has("keep")?{action:"plan_keep",...where}:{action:"ask"};
  // "다 빼줘", "일정 지워줘"
  if(has("remove"))return {action:"plan_remove",all:true};
  return target&&f.size?{action:"ask"}:null;
}

// 종류마다 권하는 단추와 눌렀을 때 보내는 말.
const CANNOT_LABEL={breakfast:["아침 빼기","아침 빼줘"],lunch:["점심 빼기","점심 빼줘"],dinner:["저녁 빼기","저녁 빼줘"],stay:["숙소 빼기","숙소 빼줘"]};
const visits=stops=>stops.filter(x=>x.kind==="visit");
const most=draft=>Math.max(0,...Array.from({length:draft.nights+1},(_,i)=>visits(draft.stops).filter(x=>x.day===i+1).length));
// 되묻는 말. say와 버튼의 글은 화면이 번역하고, 버튼을 누르면 ask를 그대로 다시 보낸다.
const ask=(say,vars,options)=>({ask:{edit:{say,vars:vars||{},options:options||[]}},stops:[]});
const numbered=n=>n.join(", ");
function askCount(draft,day){
  const top=day?visits(draft.stops).filter(x=>x.day===day).length:most(draft);
  const counts=[3,4].filter(n=>n<top);
  if(!counts.length)return top>1?ask("몇 곳이 좋을까요?",{},[{label:day?"{일}일차 {곳}곳":"하루 {곳}곳",vars:{일:day,곳:top-1},ask:(day?day+"일차 ":"하루 ")+(top-1)+"곳으로 줄여줘"}])
    :ask("더 줄일 곳이 없어요.");
  return ask("몇 곳이 좋을까요?",{},counts.map(n=>({label:day?"{일}일차 {곳}곳":"하루 {곳}곳",vars:{일:day,곳:n},ask:(day?day+"일차 ":"하루 ")+n+"곳으로 줄여줘"})));
}
// 초안의 장소를 가리켰는데 알아듣지 못했을 때와, 고칠 초안이 없을 때 하는 말.
export const hint=()=>ask("'3번 빼줘'처럼 말해 주세요.");
export const noDraft=()=>ask("일정 초안을 먼저 만들어 주세요.");
// 초안이 없어도 번호로 고치는 말인지 본다.
const BLANK={region:"",length:"당일치기",nights:0,stops:[],back:null};
export const editsByNumber=q=>Array.isArray(understand(q,BLANK)?.numbers);
const generic=draft=>ask("어떻게 바꿀까요?",{},[...(most(draft)>3?[{label:"하루 {곳}곳",vars:{곳:3},ask:"하루 3곳으로 줄여줘"}]:[]),{label:"처음부터 다시",vars:{},ask:"처음부터 다시 짜줘"}]);

// 남긴 곳을 보여 준 순서 그대로 둔다. 뺀 자리를 다른 곳으로 채우지 않는다. 시각과 이동은 일정 화면이 담을 때 다시 계산한다.
// plan()과 같은 모양이다. 처음부터 넣지 못한 식사와 숙소의 안내는 남긴다. 사용자가 뺀 식사에는 달지 않는다(처음에 안내가 없던 자리다).
function rebuild(draft,all,by,notices=draft.notices){
  const stops=all.filter(x=>!x.gone);
  const days=Array.from({length:draft.nights+1},(_,i)=>stops.filter(x=>x.day===i+1));
  let order=0;
  return {
    duration:titleOf(draft),length:draft.length,nights:draft.nights,region:draft.region,
    days:days.map(day=>day.map(x=>x.id)),
    settings:days.map(day=>Object.fromEntries(day.map(x=>[x.id,{...(x.kind!=="visit"&&{role:x.kind}),auto:true}]))),
    notices:days.map((day,i)=>(notices?.[i]||[]).filter(x=>!day.some(y=>y.kind===x.role))),
    stops:days.flatMap((day,i)=>day.map(x=>({id:x.id,name:by.get(x.id).name,order:++order,day:i+1,kind:x.kind,...awayOf(draft.region,by.get(x.id)),travelMinutes:null}))),
  };
}
// 고른 지역 밖에서 데려온 곳이면 그곳이 있는 지역을 단다. 다른 지역인 줄 알게 초안에 적는다.
export const awayOf=(region,p)=>{const area=awayArea(region,p);return area?{area}:{};};
export const kindOf=(setting,p)=>setting?.role||(p.group===courseConfig.groups.stay?"stay":"visit");
// 하루에서 나머지와 가장 동떨어진 방문지부터 뺀다. 좌표가 없는 곳을 먼저 뺀다.
function nearest(day,count){
  const left=day.slice(),far=x=>{
    const others=left.filter(y=>y!==x).map(y=>distance(x.p,y.p)).filter(d=>d!==null);
    return point(x.p)&&others.length?others.reduce((a,b)=>a+b,0)/others.length:Infinity;
  };
  while(left.filter(x=>x.kind==="visit").length>count){
    const worst=left.filter(x=>x.kind==="visit").map(x=>({x,d:far(x)})).sort((a,b)=>b.d-a.d||b.x.no-a.x.no)[0].x;
    left.splice(left.indexOf(worst),1);
  }
  return left;
}
const compact=stops=>stops.map(x=>({day:x.day,id:x.id,kind:x.kind}));

// 행동을 검사하고 실행한다. 모르는 행동이거나 값이 빠졌으면 일정을 바꾸지 않고 되묻는다.
// fresh(): 같은 지역과 기간으로 새로 짠 일정. plan_reset에서만 부른다.
export function act(action,draft,items,{fresh=null}={}){
  const by=new Map(items.map(p=>[p.id,p])),total=draft.stops.length;
  // removed: 뺀 곳의 번호와 이름. 무엇을 뺐는지 답에 적는다.
  // backNotices: 되돌릴 일정에 달려 있던 안내. 되돌릴 때 함께 돌아온다.
  const edited=(plan,removed)=>({...plan,edited:true,back:compact(draft.stops),backNotices:draft.notices||[],...(removed&&{removed:removed.map(x=>({no:x.no,name:x.name}))})});
  // 뺄 곳이 없으면(이미 그 곳만 있으면) 초안을 그대로 둔다.
  const left=keep=>draft.stops.every(x=>keep(x)&&!x.gone)?ask("이미 그렇게 되어 있어요."):edited(rebuild(draft,draft.stops.filter(keep),by),draft.stops.filter(x=>!keep(x)&&!x.gone));
  const name=action?.action;
  if(name==="plan_undo")return draft.back?{...rebuild(draft,draft.back,by,draft.backNotices),edited:true}:ask("되돌릴 일정이 없어요.");
  if(name==="plan_reset"){const plan=fresh?.();return plan&&!plan.ask&&plan.stops.length?edited(plan):generic(draft);}
  if((name==="plan_keep"||name==="plan_remove")&&action.numbers===undefined){
    // 종류("숙소", "점심")와 일차로 고른다. 없는 일차나 모르는 종류면 고치지 않는다.
    if(action.all)return ask("모두 빼면 일정이 비어요.",{},[{label:"처음부터 다시",vars:{},ask:"처음부터 다시 짜줘"}]);
    const kinds=action.kinds,day=action.day;
    if(kinds!==undefined&&(!Array.isArray(kinds)||!kinds.length||kinds.some(k=>!KINDS.has(k))))return generic(draft);
    if(day!==undefined&&(!Number.isInteger(day)||day<1||day>draft.nights+1))return ask("{끝}일차까지 있어요.",{끝:draft.nights+1});
    if(kinds===undefined&&day===undefined)return generic(draft);
    const hit=x=>(day===undefined||x.day===day)&&(kinds===undefined||kinds.includes(x.kind));
    const found=draft.stops.filter(hit);
    if(!found.length)return ask("그런 곳이 일정에 없어요.");
    if(name==="plan_remove"&&found.length===total)return ask("모두 빼면 일정이 비어요.",{},[{label:"처음부터 다시",vars:{},ask:"처음부터 다시 짜줘"}]);
    return left(x=>hit(x)===(name==="plan_keep"));
  }
  if(name==="plan_cannot"){
    // 넣는 것은 일정 계획에서 한다. 바꾸는 것은 번호로 말할 때처럼 빼기를 권한다. 초안에 있는 종류만 권한다.
    if(action.what!=="replace")return ask("아직 장소를 넣지는 못해요. 일정 계획에서 넣을 수 있어요.");
    const kinds=Array.isArray(action.kinds)?action.kinds.filter(k=>CANNOT_LABEL[k]&&draft.stops.some(x=>x.kind===k&&!x.gone)):[];
    if(!kinds.length)return ask("그런 곳이 일정에 없어요.");
    return ask("아직 바꿔 넣지는 못해요. 뺄까요?",{},kinds.map(k=>({label:CANNOT_LABEL[k][0],vars:{},ask:CANNOT_LABEL[k][1]})));
  }
  if(name==="plan_keep"||name==="plan_remove"||name==="plan_replace"||(name==="ask"&&action.about==="which")){
    const numbers=Array.isArray(action.numbers)?[...new Set(action.numbers)].filter(Number.isInteger):[];
    if(!numbers.length)return generic(draft);
    // 없는 번호가 하나라도 있으면 고치지 않는다.
    if(numbers.some(n=>n<1||n>total))return ask("{끝}번까지 있어요.",{끝:total});
    const label=numbered(numbers.slice().sort((a,b)=>a-b));
    // 번호와 함께 말한 일차나 종류가 그 번호와 다르면 어느 곳인지 알 수 없다.
    const said=x=>(action.day===undefined||x.day===action.day)&&(action.kinds===undefined||(Array.isArray(action.kinds)&&action.kinds.includes(x.kind)));
    if(!numbers.every(n=>said(draft.stops[n-1])))return ask("번호와 맞지 않아요. 번호만 말해 주세요.");
    if(name==="plan_replace")return ask("아직 바꿔 넣지는 못해요. 뺄까요?",{},[{label:"{번호}번 빼기",vars:{번호:label},ask:label+"번 빼줘"}]);
    if(name==="ask")return ask("남길까요, 뺄까요?",{},[{label:"{번호}번만 남기기",vars:{번호:label},ask:label+"번만 남겨줘"},{label:"{번호}번 빼기",vars:{번호:label},ask:label+"번 빼줘"}]);
    const picked=new Set(numbers),keep=x=>picked.has(x.no)===(name==="plan_keep");
    if(!draft.stops.some(keep))return ask("모두 빼면 일정이 비어요.",{},[{label:"처음부터 다시",vars:{},ask:"처음부터 다시 짜줘"}]);
    return left(keep);
  }
  if(name==="plan_reduce"){
    const day=action.day,count=action.count;
    if(day!=null&&(!Number.isInteger(day)||day<1||day>draft.nights+1))return ask("{끝}일차까지 있어요.",{끝:draft.nights+1});
    if(count==null)return askCount(draft,day);
    const top=day?visits(draft.stops).filter(x=>x.day===day).length:most(draft);
    if(!Number.isInteger(count)||count<1||count>=top)return askCount(draft,day);
    // 식사와 숙소, 줄이지 않는 날은 그대로 둔다.
    const days=Array.from({length:draft.nights+1},(_,i)=>draft.stops.filter(x=>x.day===i+1).map(x=>({...x,p:by.get(x.id)})));
    const kept=new Set(days.flatMap((list,i)=>!day||day===i+1?nearest(list,count):list).map(x=>x.no));
    return left(x=>kept.has(x.no));
  }
  return generic(draft);
}

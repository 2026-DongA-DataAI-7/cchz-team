import {course} from "../../../../web/src/features/course.js";
import {courseConfig} from "../../../../web/src/features/courseConfig.js";
import {titleOf,MAX_NIGHTS} from "../../../../web/src/features/planModel.js";
import {areaOptions,inArea,provinces,shortArea} from "../../../../web/src/shared/regions.js";
import {canRecommend,pictured} from "../../../../web/src/shared/placePolicy.js";
import {space,mean} from "../../../../web/src/shared/vectors.js";
import {kindOf,awayOf} from "./edit.js";

// 여행 도우미가 일정을 짜 달라는 말을 읽는다. 장소를 찾는 말("조용한 카페 추천해 줘")은 여기서 다루지 않는다.
// 규칙은 이 파일에만 둔다. AI가 앞 대화를 기억해 지역과 기간을 넘겨주게 되면 여기만 바꾸면 된다.
const TRIP=/일정|계획|코스|플랜|여행\s*(?:을\s*)?(?:추천|짜|만들|가려|갈)|\d+\s*박|당일치기|당일\s*여행|반나절|itinerary|trip plan|旅行計画/i;
// 숙소, 축제, 공연, 예약처럼 장소를 찾는 말은 "짜 줘", "만들어"가 함께 있거나 아래 조건일 때만 일정으로 본다. ("경주 숙소 1박 추천해줘", "축제 일정 알려줘"는 검색)
const FIND=/숙소|숙박|호텔|스테이|펜션|축제|공연|행사|예약|산책|맛집|식당|카페|체험/,MAKE=/짜|만들|세워|세울|계획해|잡아/;
// 기간과 함께 코스, 여행, 일정을 말했으면 일정이다. ("경주 맛집 위주로 1박2일 코스 추천해줘")
export const isTrip=q=>{
  const text=String(q||"");
  return TRIP.test(text)&&(MAKE.test(text)||!FIND.test(text)||(!!lengthOf(text)&&/코스|여행|일정|계획/.test(text)));
};
// 기간: 반나절, 당일치기(하루), N박(붙여 써도 읽는다), 이틀, 사흘, N일. 못 읽으면 null.
const span=n=>n<1?{length:"당일치기",nights:0}:n===1?{length:"1박 2일",nights:1}:{length:"연박",nights:Math.min(MAX_NIGHTS,n)};
// 날짜로 말한 "N월 N일". 기간의 "N일"과 섞이지 않게 뗀다. 달만 말하고 띄어 쓴 "5월 3일"도 날짜다.
const DATE=/\d{1,2}\s*월\s*(?:\d{1,2}\s*일)?/g;
export function lengthOf(q){
  const text=String(q||""),nights=text.match(/(\d+)\s*박/);
  if(nights)return span(Number(nights[1]));
  if(/반나절/.test(text))return {length:"반나절",nights:0};
  if(/당일|하루/.test(text))return span(0);
  if(/이틀/.test(text))return span(1);
  if(/사흘/.test(text))return span(2);
  if(/나흘/.test(text))return span(3);
  if(/닷새/.test(text))return span(4);
  // "일주일 전에 본 곳"의 일주일은 기간이 아니다.
  if(/(?:일|1)\s*주일(?!\s*(?:전|뒤|후|만에|째))/.test(text))return span(6);
  // "3일"은 2박 3일이다. "5월 3일" 같은 날짜는 먼저 떼어 내고, 남은 말에서 기간을 읽는다("1월 5일부터 3일 동안").
  const days=text.replace(DATE," ").match(/(?:^|\s)(\d)\s*일(?:$|\s|간|동안|정도|만)/);
  return days&&Number(days[1])>0?span(Number(days[1])-1):null;
}
// 보통 말과 같은 시군 이름. 줄여 쓴 이름은 그 시도를 함께 말했거나 다른 지역이 없을 때만 지역으로 읽는다. ("예산 10만원으로 부산"은 부산)
const AMBIGUOUS=new Set(["예산","고령","영광","장수","인제","이천","동해","남해","사천","화성","광명","부여","성주","상주","영주","의성","공주","금산"]);
// 지역: "경주시"처럼 다 쓴 시군구, "경주"처럼 줄인 시군구, 시도 순서로 찾는다. 낱말 첫머리에서만 읽어 "보여주는"의 여주를 읽지 않는다.
// "경주 말고 부산"의 경주는 뺀다. 이름이 같은 시군구는 말한 시도나 장소가 많은 곳이다. 서로 다른 곳을 여럿 말했으면 정하지 않고 options로 돌려준다.
const PARTICLE=/^(?:$|\s|[^가-힣]|여행|당일|반나절|하루|이틀|사흘|일정|코스|[가-힣]{0,2}마을|으로|로|에서|에|의|쪽|까지|부터|은|는|이나|이랑|랑|나|이|가|을|를|도|만|과|와|하고|요|시내|근처|인데)/;
// "경주 말고", "부산 빼고"처럼 가지 않겠다고 한 곳.
const EXCEPT=/(\S+)\s*(?:말고|말구|빼고|제외하고|제외)/g;
export function readRegion(q,areas){
  // "서울에서 출발해서 강릉"의 서울은 떠나는 곳이라 뺀다. "강릉으로 출발"의 강릉은 가는 곳이라 둔다.
  // "종로 출발"의 종로처럼 이름이 "로"로 끝나는 곳은 떠나는 곳이다.
  const place=word=>provinces.includes(shortArea(word))||areas.some(x=>x.district&&[x.value.split(" ")[1],x.value.split(" ")[1].replace(/[시군구]$/,"")].includes(word));
  const kept=String(q||"").replace(EXCEPT," ");
  const left=kept.replace(/(\S+?)(?:에서)?\s*출발\S*/g,(all,word)=>/로$/.test(word)&&!place(word)?word:" ");
  const found=readText(" "+left+" ",areas);
  // 떠나는 곳을 빼고 남은 지역이 없으면 그곳을 도는 여행이다. ("제주 출발 1박2일 일정")
  return found.region||found.options.length||left===kept?found:readText(" "+kept.replace(/(\S+?)(?:에서)?\s*출발(\S*)/g,(all,word,tail)=>word+" "+tail.replace(/^(?:해서|하는|하여|해|으로|로)/,""))+" ",areas);
}
function readText(text,areas){
  // 이름 뒤에는 조사, 기간, "여행", "일정", "코스", "마을"만 올 수 있다. ("경주당일치기", "전주한옥마을") "영광스러운"의 영광을 읽지 않는다.
  const after=name=>{const i=text.indexOf(" "+name);return i<0?null:text.slice(i+1+name.length);};
  const has=name=>{const rest=after(name);return rest!==null&&PARTICLE.test(rest);};
  // 보통 말과 같은 이름이 혼자 나오면, 조사나 "여행"이 붙었거나 바로 뒤가 기간일 때만 지역이다. ("고령 부모님과 갈 여행"은 읽지 않는다)
  // 바로 뒤가 기간이거나, 한 낱말 건너 기간이면 지역이다("남해 독일마을 1박2일"). 사이의 낱말이 숫자, 금액, 사람이면 아니다("예산 20만원 1박 2일").
  // 사이의 낱말이 꾸미는 말이나 조사로 끝나도 아니다("예산 넉넉한 1박2일").
  const near=([a="",b=""])=>!!lengthOf(a)||(!/\d|원$|님|부모|가족|친구|아이|혼자|(?:한|은|는|게|히|데)$/.test(a)&&!!lengthOf(b));
  const travel=name=>{const rest=after(name)||"";return /^(?:여행|으로|로|에서|에|쪽)/.test(rest)||/^\s*(?:여행|$)/.test(rest)||near(rest.trim().replace(/(\d)\s+(박|일)/g,"$1$2").split(/\s+/));};
  const words=text.split(/\s+/).filter(Boolean).map(shortArea);
  let named=provinces.filter(p=>words.some(w=>w===p||w.startsWith(p)));
  const sure=[],unsure=[];
  for(const x of areas.filter(x=>x.district).map(x=>({...x,name:x.value.split(" ")[1]}))){
    const short=x.name.replace(/[시군구]$/,"");
    if(has(x.name)){sure.push(x);continue;}
    if(short.length<2||!has(short))continue;
    // "경기도 광주"는 경기 광주시다. 시도 이름과 같은 시군구는 다른 시도를 함께 말했을 때만 읽는다.
    if(provinces.includes(short)){if(named.some(p=>p!==short&&p===x.province))sure.push({...x,same:short});continue;}
    if(AMBIGUOUS.has(short)&&!named.includes(x.province)){if(travel(short))unsure.push(x);continue;}
    sure.push(x);
  }
  for(const x of sure)if(x.same)named=named.filter(p=>p!==x.same);
  const one=list=>{
    const names=[...new Set(list.map(x=>x.name))];
    const best=name=>list.filter(x=>x.name===name).sort((a,b)=>Number(named.includes(b.province))-Number(named.includes(a.province))||b.count-a.count)[0].value;
    return names.length===1?{region:best(names[0]),options:[]}:{region:null,options:names.map(best)};
  };
  if(sure.length){
    // 시도를 함께 말했으면 그 시도의 시군구만 본다.
    const inside=sure.filter(x=>named.includes(x.province)),found=one(inside.length?inside:sure);
    // 시군구와 함께 다른 시도도 말했으면("경주에서 부산") 정하지 않고 묻는다.
    const other=named.filter(p=>!sure.some(x=>x.province===p)&&areas.some(x=>x.value===p));
    return other.length?{region:null,options:[...(found.region?[found.region]:found.options),...other]}:found;
  }
  const known=named.filter(p=>areas.some(x=>x.value===p));
  if(known.length)return known.length===1?{region:known[0],options:[]}:{region:null,options:known};
  return unsure.length?one(unsure):{region:null,options:[]};
}
// 말에 지역이나 기간이 들었는지. 초안을 본 뒤의 말이 새 일정인지 가를 때 쓴다.
export function mentions(q,items,hidden=[]){
  const off=new Set(hidden),found=readRegion(q,areaOptions(items.filter(p=>canRecommend(p,off))));
  return {region:!!found.region||found.options.length>0,length:!!lengthOf(q)};
}
export const regionOf=(q,areas)=>readRegion(q,areas).region;
// 되물을 때 고르게 할 지역. 장소가 많은 시군구부터 보여 준다.
const CHOICES=6;
export const regionChoices=areas=>areas.filter(x=>x.district).sort((a,b)=>b.count-a.count).slice(0,CHOICES).map(x=>x.value);
// 지역, 기간과 이어 붙는 말("경주로 갈래", "1박 2일 정도요", "아니 부산")만 답이다. "경주 공방"처럼 다른 낱말이 있으면 새 질문으로 본다.
const FILLER=/^(?:갈래요?|가자|갈게요?|가요|갈거야|여행|정도요?|이요|요|아니요?|아뇨|바꿀래요?|바꿔\s*줘?|할래요?|할게요?)?$/,TAIL=/(?:으로|로|에|쪽|이요|요|만)+$/;
const ANYWHERE=/아무\s*(?:데|곳)|어디든|상관\s*없/,NOTICED=["lunch","dinner","stay"];
function isAnswer(q,areas){
  // "경주 말고 부산"은 부산이라는 답이다. "경주 말고"만 말해도 답으로 읽어 지역을 다시 묻는다.
  const text=String(q||""),left=text.replace(EXCEPT," ").trim();
  if(!left&&text.trim())return [...text.matchAll(EXCEPT)].some(m=>!!regionOf(m[1],areas));
  const words=left.split(/\s+/).filter(Boolean),bare=w=>w.replace(TAIL,"");
  const known=w=>!!lengthOf(w)||!!lengthOf(bare(w))||!!regionOf(w,areas)||!!regionOf(bare(w),areas)||/^\d+일$/.test(w);
  return words.length>0&&words.length<=4&&words.some(known)&&words.every(w=>known(w)||FILLER.test(w));
}
// 일정을 부탁한 말이 아니면 null. 지역이나 기간이 빠졌으면 ask로 되묻고, 둘 다 있으면 일정 화면의 추천 코스와 같은 기준으로 짠다.
// prior: 바로 앞에서 되물은 부탁. 그 뒤의 짧은 답은 앞의 부탁에 이어 읽고, 답에 있는 지역과 기간이 앞의 것을 바꾼다.
// personal: 맞춤 추천에 동의한 회원의 {enabled,tags,favs}. 없으면 취향과 찜을 쓰지 않는다.
// limits: 하루 방문지 수(maxVisitsPerDay)나 돌아가는 한도처럼 courseConfig의 값을 이번 일정에만 바꿔 넘긴다.
// start: 말한 출발일(YYYY-MM-DD). 그날 쉬는 곳을 넣지 않는다.
export function plan(q,items,{hidden=[],limits=null,prior="",personal=null,start=null}={}){
  if(!isTrip(q)&&!isTrip(prior))return null;
  const off=new Set(hidden),open=items.filter(p=>canRecommend(p,off)),areas=areaOptions(open);
  // "아무데나"는 장소가 가장 많은 곳으로 읽는다.
  const anywhere=isTrip(prior)&&ANYWHERE.test(String(q||""));
  const answer=isTrip(prior)&&(anywhere||isAnswer(q,areas));
  if(!answer&&!isTrip(q))return null;
  // 답에서 가지 않겠다고 한 곳은 앞의 부탁에서도 뺀다. ("경주 말고")
  const none={region:null,options:[]},dropped=[...String(q||"").matchAll(EXCEPT)].map(m=>regionOf(m[1],areas)).filter(Boolean);
  const asked=answer?readRegion(prior,areas):none,before=dropped.includes(asked.region)?none:asked,now=readRegion(q,areas);
  const said=now.region||now.options.length?now:before,place=anywhere&&!said.region?{region:(said.options.length?said.options:regionChoices(areas))[0]||null,options:[]}:said;
  const length=lengthOf(q)||(answer?lengthOf(prior):null),region=place.region;
  // q: 읽은 것만 담은 부탁. 되물은 뒤의 답을 여기에 이어 다시 보낸다.
  if(!region||!length)return {ask:{region:!region,length:!length,regions:region?[]:place.options.length?place.options:regionChoices(areas)},
    q:["여행 일정",region,length&&titleOf(length)].filter(Boolean).join(" "),stops:[]};
  const on=!!personal?.enabled,favs=on&&Array.isArray(personal.favs)?personal.favs:[],liked=new Set(favs);
  // 사진 없는 곳은 빼지만 숙소, 식당, 찜은 가까우면 고를 수 있게 남긴다.
  const {stay,meal}=courseConfig.groups;
  const pool=pictured(open.filter(inArea(region)),{by:x=>x.group,keep:x=>x.group===stay||x.group===meal||liked.has(x.id)});
  let taste;
  if(on){
    // 고른 지역의 후보와 찜만으로 취향을 잰다. 전국으로 재면 질문마다 0.5초 넘게 걸린다.
    const {vectors,query}=space([...new Set([...pool,...open.filter(x=>liked.has(x.id))])]);
    taste={vectors,taste:mean([[query(Array.isArray(personal.tags)?personal.tags:[]),1],...favs.filter(id=>vectors.has(id)).map(id=>[vectors.get(id),1])])};
  }
  const days=length.nights+1;
  // 고른 지역에 맞는 식당이 없을 때 쓸, 지역 밖의 식당. 가까운 곳만 고른다.
  const inside=inArea(region),around=open.filter(p=>p.group===meal&&!inside(p));
  const result=course({items:pool,around,days,halfDay:length.length==="반나절",tidy:true,favs,...taste,...(start&&{start}),...(limits&&{config:{...courseConfig,...limits}})});
  let order=0;
  return {
    duration:titleOf(length),length:length.length,nights:length.nights,region,days:result.days,settings:result.settings,
    // 식당이나 숙소를 넣지 못한 이유. 아침과 빈 날의 안내는 일정 화면에서 본다.
    notices:result.notices.map(day=>day.filter(x=>NOTICED.includes(x.role))),
    // kind: 방문지(visit)인지 아침, 점심, 저녁, 숙소인지. 초안에 이름 옆에 적는다.
    // area: 고른 지역 밖에서 데려온 식당이 있는 곳.
    stops:result.days.flatMap((ids,day)=>ids.map(id=>{const p=pool.find(x=>x.id===id)||around.find(x=>x.id===id);return {id,name:p.name,order:++order,day:day+1,kind:kindOf(result.settings[day][id],p),...awayOf(region,p),travelMinutes:null};})),
  };
}

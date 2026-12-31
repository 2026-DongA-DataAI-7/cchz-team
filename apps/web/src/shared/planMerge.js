// 이 기기와 서버의 일정을 합치는 계산. 저장소와 통신은 다루지 않는다.
// 서버를 거치면 항목의 순서가 바뀔 수 있어 이름 순으로 적어 견준다.
export const ordered=value=>JSON.stringify(value,(_,x)=>x&&typeof x==="object"&&!Array.isArray(x)?
  Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:a>b?1:0)):x);
// 53비트 비교값. 비밀이 아니라 바뀌었는지만 본다.
function digest(text){
  let a=0xdeadbeef,b=0x41c6ce57;
  for(let i=0;i<text.length;i++){
    const c=text.charCodeAt(i);
    a=Math.imul(a^c,2654435761);
    b=Math.imul(b^c,1597334677);
  }
  a=Math.imul(a^a>>>16,2246822507)^Math.imul(b^b>>>13,3266489909);
  b=Math.imul(b^b>>>16,2246822507)^Math.imul(a^a>>>13,3266489909);
  return (4294967296*(2097151&b)+(a>>>0)).toString(36);
}
// 보고 있는 날짜와 저장 번호는 내용이 아니다.
const plain=({day,revision,updatedAt,savedAt,...plan})=>plan;
const mark=plan=>plan?digest(ordered(plain(plan))):"";
// 마지막으로 서버와 같았을 때의 모습. 일정 내용은 담지 않는다.
export const marksOf=({current,saved})=>({current:mark(current),saved:Object.fromEntries(saved.map(p=>[p.name,mark(p)]))});
export const sameMarks=(a,b)=>ordered(a)===ordered(b);
const filled=plan=>!!plan?.days?.flat().length;
const newer=(a,b,key)=>String(a?.[key]||"")>=String(b?.[key]||"");
function free(name,taken){
  let next=name;
  for(let i=2;taken.has(next);i++)next=name.slice(0,44)+" ("+i+")";
  return next;
}
// base는 marksOf의 값이다. 한쪽만 고친 것은 그쪽을 따르고, 양쪽 모두 고친 것은 둘 다 남긴다.
export function mergePlans(mine,theirs,base,label){
  const seen=base||{current:"",saved:{}},named=new Map();
  const untouched=p=>seen.saved[p.name]===mark(p);
  for(const p of theirs.saved)if(mine.saved.some(x=>x.name===p.name)||!untouched(p))named.set(p.name,p);
  const extra=[];
  for(const p of mine.saved){
    const other=theirs.saved.find(x=>x.name===p.name);
    if(!other){if(!untouched(p))named.set(p.name,p);continue;}
    if(mark(p)===mark(other)||untouched(p))continue;
    if(untouched(other)){named.set(p.name,p);continue;}
    const [first,second]=newer(p,other,"savedAt")?[p,other]:[other,p];
    named.set(p.name,first);
    extra.push(second);
  }
  let current=theirs.current;
  if(mark(mine.current)!==mark(theirs.current)&&mark(mine.current)!==seen.current){
    if(mark(theirs.current)===seen.current||!filled(theirs.current))current=mine.current;
    else if(filled(mine.current)){
      const [first,second]=newer(mine.current,theirs.current,"updatedAt")?[mine.current,theirs.current]:[theirs.current,mine.current];
      current=first;
      extra.push({...plain(second),name:label,savedAt:second.updatedAt||new Date().toISOString()});
    }
  }
  const taken=new Set(named.keys());
  for(const p of extra){
    const name=free(p.name,taken);
    taken.add(name);
    named.set(name,{...p,name});
  }
  return {current:current||null,saved:[...named.values()].sort((a,b)=>String(b.savedAt||"").localeCompare(String(a.savedAt||"")))};
}

// Only these formatting tokens cross the API boundary. A plain-text projection
// keeps older clients, search and exports independent of the editor.
export const sizes=[14,16,18,20,24,28,32,36];
export const faces=["sans","serif","mono","gothic","gulim","gungsuh","round","arial","georgia"];
export const aligns=["left","center","right"];
export const plain=blocks=>blocks.filter(x=>!x.src).map(x=>x.text).join("\n").trim();
// 글자만 있는 글은 설명 하나로 충분하다. 사진이나 서식이 있으면 글 전체를 보여 주고 그대로 편집한다.
export const isRich=item=>{
  const base=JSON.stringify(formatBlock({}));
  return !!item.blocks?.some(b=>b.src||b.runs?.length||JSON.stringify(formatBlock(b))!==base);
};
export function postLength(item){
  return Math.max((item.description||"").length,(item.blocks||[]).reduce((n,b)=>n+b.text.length,0));
}
export function formatBlock(b){
  return {
    size:Number.isInteger(b.size)&&b.size>=10&&b.size<=96?b.size:16,
    face:faces.includes(b.face)?b.face:"sans",
    align:aligns.includes(b.align)?b.align:"left",
    color:typeof b.color==="string"&&/^#[0-9a-f]{6}$/i.test(b.color)?b.color:"#1e293b",
    bold:b.bold===true,italic:b.italic===true,underline:b.underline===true
  };
}

// Offsets use UTF-16, the same units as DOM Range. Store no user HTML.
const inlineKeys=["face","size","bold","italic","underline","color"];
export function spans(block){
  return block.runs?.length?block.runs:[{...formatBlock(block),text:block.text}];
}
export function compact(block,parts){
  const runs=[];
  for(const part of parts){
    if(!part.text)continue;
    const f=formatBlock(part),last=runs.at(-1);
    if(last&&inlineKeys.every(k=>last[k]===f[k]))last.text+=part.text;
    else runs.push({...f,align:block.align||"left",text:part.text});
  }
  const {runs:old,...base}=block;
  if(runs.length<2)return {...base,...runs[0],text:runs[0]?.text||""};
  return {...base,text:runs.map(x=>x.text).join(""),runs};
}
export function portion(block,start,end){
  let offset=0;
  const out=[];
  for(const r of spans(block)){
    const a=Math.max(0,start-offset),b=Math.min(r.text.length,end-offset);
    if(a<b)out.push({...r,text:r.text.slice(a,b)});
    offset+=r.text.length;
    if(offset>=end)break;
  }
  return out;
}
export function formatRange(block,start,end,patch){
  if(patch.align && Object.keys(patch).length===1)return {...block,align:patch.align};
  if(start===end){start=0;end=block.text.length;}
  if(!end)return {...block,...patch};
  return compact({...block,align:start===0&&end===block.text.length?patch.align||block.align:block.align},[
    ...portion(block,0,start),
    ...portion(block,start,end).map(r=>({...r,...patch})),
    ...portion(block,end,block.text.length)
  ]);
}
export function editText(block,text,caret){
  const old=block.text;
  if(old===text)return block;
  if(!block.runs?.length)return {...block,text};
  let left=0,right=0;
  // The caret disambiguates repetitions like 'aaa' when the letters have different styles.
  while(left<Math.min(caret??text.length,text.length,old.length)&&old[left]===text[left])left++;
  while(right<Math.min(old.length-left,text.length-left)&&old.at(-1-right)===text.at(-1-right))right++;
  const inserted=text.slice(left,text.length-right);
  const styleAt=inserted&&old.length-right===left&&left?left-1:left;
  const style=portion(block,styleAt,styleAt+1)[0]||block;
  return compact(block,[...portion(block,0,left),{...style,text:inserted},...portion(block,old.length-right,old.length)]);
}

import {space,cosine} from "../shared/vectors.js";
// 장소의 매력만 계산한다. 시간 규칙은 courseDay.js에 있으므로 이 함수만 다른 모델로 바꿀 수 있다.
export function placeScorer(items,{vectors,taste,config}){
  vectors??=space(items).vectors;
  const interest=new Map(),seen=new WeakMap();
  const weight=id=>{
    if(!interest.has(id))interest.set(id,cosine(vectors.get(id),taste)||0);
    return interest.get(id);
  };
  // placed는 뒤에만 늘어나는 배열이다. 이미 비교한 장소는 다시 계산하지 않는다.
  function similarity(id,placed){
    if(!seen.has(placed))seen.set(placed,new Map());
    const memo=seen.get(placed),row=memo.get(id)||{n:0,max:0};
    for(;row.n<placed.length;row.n++)row.max=Math.max(row.max,cosine(vectors.get(id),vectors.get(placed[row.n]))||0);
    memo.set(id,row);
    return row.max;
  }
  return (p,placed)=>weight(p.id)-similarity(p.id,placed)*config.similarityPenalty;
}

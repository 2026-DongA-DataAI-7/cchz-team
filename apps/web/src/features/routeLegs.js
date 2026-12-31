import {point,estimatedLeg} from "../shared/geo.js";

// Keep the original leg indices. Never bridge a stop with unknown coordinates.
// A real leg ends the batch, so only the remaining legs are requested.
// known: legs of an earlier answer. split marks a batch without a route, so its legs are asked one by one.
export function batches(points,known=[]){
  const real=leg=>leg&&!leg.fallback;
  const jobs=[],open=i=>!real(known[i])&&point(points[i])&&point(points[i+1]);
  for(let i=0;i<points.length-1;){
    if(!open(i)){i++;continue;}
    const start=i;
    while(i+1<points.length && i-start<11 && open(i))i++;
    const split=known.slice(start,i).some(leg=>leg?.noRoute);
    jobs.push({start,points:points.slice(start,i+1).map(point),...(split?{split}:{})});
  }
  return jobs;
}
const usable=(part,estimate)=>Number.isFinite(part?.seconds)&&part.seconds>=0&&
  Number.isFinite(part.meters)&&part.meters>=0&&!(part.seconds===0&&estimate.seconds>0);

// known: legs of an earlier lookup. Its real legs stay, and only its estimated legs are asked again.
export async function resolveLegs(points,mode,request,isCurrent=()=>true,known=[]){
  const legs=points.slice(1).map((p,i)=>known[i]&&!known[i].fallback?known[i]:estimatedLeg(points[i],p,mode));
  const queue=batches(points,known);
  let limited=false,failed=false,together=false;
  async function ask(job){
    const response=await request({points:job.points,mode,...(job.split?{split:true}:{})});
    if(response.mode!==mode)throw Error();
    const parts=response.legs??(job.points.length===2?[response]:[]);
    if(parts.length!==job.points.length-1)throw Error();
    limited||=!!response.limited;
    for(const [j,part] of parts.entries()){
      const at=job.start+j,good=usable(part,legs[at]);
      if(part?.noRoute&&!job.split&&parts.length>1)together=true;
      if(good)legs[at]={...part,fallback:part.fallback??!!response.fallback};
      // The server has no source for this kind of travel. Asking again cannot help.
      if((!good||legs[at].fallback)&&!response.unavailable)failed=true;
    }
  }
  async function worker(){
    while(queue.length&&isCurrent()){
      try{await ask(queue.shift());}
      catch(e){
        // Only this batch keeps its provisional estimate.
        failed=true;
        if(e.status===429)limited=true;
      }
    }
  }
  await Promise.all([worker(),worker()]);
  const valid=legs.filter(Boolean),real=valid.filter(x=>!x.fallback&&!x.schematic);
  if(!valid.length)return null;
  return {mode,legs,partial:valid.length!==legs.length,failed,limited,together,
    fallback:valid.some(x=>x.fallback),schematic:valid.some(x=>x.schematic),
    meters:valid.reduce((sum,x)=>sum+x.meters,0),
    seconds:valid.reduce((sum,x)=>sum+x.seconds,0),
    lines:real.flatMap(x=>x.lines||[]),
    estimatedLines:valid.filter(x=>!real.includes(x)).flatMap(x=>x.lines||[])};
}

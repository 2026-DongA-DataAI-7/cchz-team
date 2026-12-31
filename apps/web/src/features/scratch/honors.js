// 이름 옆에 보여 줄 휘장과 칭호. 서버와 화면이 같은 규칙으로 센다.
// badge는 STEPS의 번호, honor는 칭호 이름이고, 보여 주지 않으면 null이다.
import {STEPS} from "./ranks.js";
import {PROVINCES,NATION,finished} from "./provinces.js";
export const HONORS=[...PROVINCES,NATION];
export const honorOf=title=>HONORS.find(p=>p.title===title);
export const medalFile=p=>`/assets/scratch/title-${p.art}.webp`;
export const faceFile=p=>`/assets/scratch/title-${p.art}-face.webp`;
export const frameFile=({rank,grade})=>`/assets/scratch/rim${rank+1}-${grade?4-grade:3}.webp`;
// 그 계급에서 받은 가장 높은 단계. 아직 받지 못했으면 -1.
export const bestStep=(rank,count)=>STEPS.findLastIndex(s=>s.rank===rank&&count>=s.need);
// 조각이 늘면 고른 휘장의 급을 올리고, 지워서 자격이 없어진 것은 내린다.
export function fit({badge,honor},keys){
  const best=STEPS[badge]?bestStep(STEPS[badge].rank,keys.length):-1,title=honorOf(honor);
  return {badge:best<0?null:best,honor:title&&finished(title,new Set(keys))?honor:null};
}

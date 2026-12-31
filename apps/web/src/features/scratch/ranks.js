import {t,fill} from "./text.js";
// [이름, 재질, 3급·2급·1급이 되는 조각 수, 승급할 때의 빛 색]. 마지막 계급은 급이 없다.
export const RANKS=[
  ["나그네","무쇠",[1,2,3],"190,205,225"],
  ["보부상","청동",[4,6,8],"235,140,80"],
  ["파발꾼","은",[10,12,14],"215,230,250"],
  ["선비","금",[15,18,21],"255,200,70"],
  ["풍류객","백금",[25,30,35],"110,230,212"],
  ["사또","비취",[40,46,52],"70,225,150"],
  ["암행어사","금강석",[60,68,76],"110,195,255"],
  ["관찰사","청금석",[85,95,105],"90,140,255"],
  ["정승","흑칠과 금",[115,130,145],"255,210,110"],
  ["임금","홍옥과 금",[167],"255,80,70"],
].map(([name,material,at,light])=>({name,material,at,light}));
// 모든 단계를 낮은 순서로 편 목록. grade는 3, 2, 1이고 급이 없는 계급은 0이다.
export const STEPS=RANKS.flatMap((r,rank)=>r.at.map((need,i)=>({need,rank,grade:r.at.length>1?3-i:0})));
// 조각 수에 해당하는 단계의 번호. 하나도 없으면 -1.
export const stepAt=count=>STEPS.findLastIndex(s=>count>=s.need);
export const stepName=({rank,grade})=>grade?fill("{name} {n}급",{name:t(RANKS[rank].name),n:grade}):t(RANKS[rank].name);
export const badgeFile=({rank,grade})=>`/assets/scratch/r${rank+1}-${grade?4-grade:3}.webp`;

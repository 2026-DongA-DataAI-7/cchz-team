// 회원이 이름 옆에 보여 주려고 고른 휘장과 칭호. 조각으로 받은 것만 고를 수 있다.
import {fail,wear,worn} from "../identity/index.js";
import {RANKS} from "../../../../web/src/features/scratch/ranks.js";
import {bestStep,fit,honorOf} from "../../../../web/src/features/scratch/honors.js";
import {openedAreas} from "./areas.js";
// 조각이 바뀐 뒤에 부른다. 급이 오르거나 자격이 없어졌으면 보여 주는 것도 맞춘다.
export function refit(owner,keys){
  const now=worn(owner);
  if(!now||now.badge===null&&now.honor===null)return;
  const next=fit(now,keys);
  if(next.badge!==now.badge||next.honor!==now.honor)wear(owner,next);
}
// badge는 계급 번호(0~9), honor는 칭호 이름이다. null이면 보여 주지 않는다.
export async function choose(owner,{badge,honor}){
  if(badge!==null&&!(Number.isInteger(badge)&&RANKS[badge]))fail("휘장을 확인해 주세요.");
  if(honor!==null&&!(typeof honor==="string"&&honorOf(honor)))fail("칭호를 확인해 주세요.");
  const keys=await openedAreas(owner),step=badge===null?null:bestStep(badge,keys.length);
  if(step===-1)fail("아직 받지 못한 휘장이에요.",403);
  if(fit({badge:null,honor},keys).honor!==honor)fail("아직 받지 못한 칭호예요.",403);
  const saved=wear(owner,{badge:step,honor});
  // 읽는 사이에 다른 창에서 조각을 지웠을 수 있다. 적은 뒤에 다시 본다.
  refit(owner,await openedAreas(owner));
  return {...saved,...worn(owner)};
}

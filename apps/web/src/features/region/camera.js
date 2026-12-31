// 지역 지도의 카메라. {x,y}는 화면 가운데에 오는 지도 좌표, s는 지도 1칸의 화면 크기(px), f는 지도 칸의 [너비, 높이]다.
export const fit=([x,y,w,h],f)=>({x:x+w/2,y:y+h/2,s:Math.min(f[0]/w,f[1]/h),f});
const hold=(v,a,b)=>Math.min(b,Math.max(a,v));
// 시·군에 다가간 자리. near는 다가가는 정도로 0이면 땅 전체, 1이면 끝까지다. 그림 밖은 보이지 않게 막는다.
export function closeUp(land,part,near,f){
  const base=fit(land,f),full=hold(.5*Math.min(land[2]/(part[2]-part[0]),land[3]/(part[3]-part[1])),1.3,2.3),s=base.s*(1+(full-1)*near);
  const w=f[0]/s/2,h=f[1]/s/2;
  return {x:hold((part[0]+part[2])/2,land[0]+w,land[0]+land[2]-w),y:hold((part[1]+part[3])/2-land[2]*.007,land[1]+h,land[1]+land[3]-h),s,f};
}
export const ramp=(v,a,b)=>hold((v-a)/(b-a),0,1);
export const ease=t=>{const a=t**2.3,b=(1-t)**2.7;return a/(a+b);};
// 두 카메라 사이. 배율이 달라질 때는 한 점을 향해 곧장 다가가게 가운데를 옮긴다.
export function between(from,to,e){
  const s=from.s*(to.s/from.s)**e,far=1/from.s-1/to.s;
  const left=Math.abs(from.s/to.s-1)<1e-3?1-e:(1/s-1/to.s)/far,mix=(a,b)=>b+(a-b)*left;
  return {x:mix(from.x,to.x),y:mix(from.y,to.y),s,f:from.f.map((v,i)=>v+(to.f[i]-v)*e)};
}

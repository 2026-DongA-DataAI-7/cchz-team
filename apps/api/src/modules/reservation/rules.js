// 예약 설정에서 지켜야 할 값. 메모리와 MySQL이 함께 쓴다.
import {fail} from "../identity/index.js";
const timeOK=t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t||"");
export const startMinutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
export const integer=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi;
export function readSettings(b){
  const n={type:b.type,capacity:Number(b.capacity),unitPrice:Number(b.unitPrice),minMinutes:Number(b.minMinutes),maxMinutes:Number(b.maxMinutes),prepMinutes:Number(b.prepMinutes),
    start:b.start,end:b.end,times:[...new Set(Array.isArray(b.times)?b.times:[])].sort()},min=startMinutes;
  if(!["person","exclusive"].includes(n.type)||!integer(n.capacity,1,100)||!integer(n.unitPrice,1,10000000)||!integer(n.minMinutes,1,1440)||!integer(n.maxMinutes,n.minMinutes,1440)||
    !integer(n.prepMinutes,0,1440)||!timeOK(n.start)||!timeOK(n.end)||!n.times.length||n.times.length>30||
    n.times.some((t,i)=>!timeOK(t)||min(t)<min(n.start)||min(t)+n.maxMinutes+n.prepMinutes>min(n.end)||(i>0&&min(t)<min(n.times[i-1])+n.maxMinutes+n.prepMinutes)))
    fail("운영시간, 소요시간, 준비시간 및 회차 간격을 확인하세요.");
  return n;
}

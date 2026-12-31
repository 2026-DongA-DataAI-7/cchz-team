import {t} from "../../shared/locale.js";
export {t};
// 번역한 문장의 {이름} 자리에 값을 넣는다.
export const fill=(text,values)=>t(text).replace(/\{(\w+)\}/g,(_,key)=>values[key]);

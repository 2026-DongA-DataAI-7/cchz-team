import {memoLast} from "../../shared/memo.js";
import {provinceOptions} from "../../shared/regions.js";
// 첫 화면에서 함께 고르는 시도. 지도도 단추도 이 묶음으로 나눈다. 묶음의 마지막이 도이고 나머지는 그 도에 붙은 광역시와 세종이다.
const SETS=[["서울","인천","경기"],["강원"],["충북"],["대전","세종","충남"],["전북"],["광주","전남"],["대구","경북"],["부산","울산","경남"],["제주"]];
// 장소가 있는 시도만 묶는다. value는 "서울·경기"처럼 처음과 끝을 이은 이름이고, 하나뿐이면 그 시도다. 검색에는 묶음이 아니라 시도를 쓴다.
export const groupsOf=memoLast(regions=>SETS.map(set=>({home:set.at(-1),parts:set.filter(name=>regions.includes(name))})).filter(g=>g.parts.length)
  .map(g=>({...g,value:g.parts.length>1?g.parts[0]+"·"+g.parts.at(-1):g.parts[0]})));
const regionsIn=memoLast(provinceOptions);
export const groupsIn=items=>groupsOf(regionsIn(items));
// 묶음만 고르고 그 안의 시도는 아직 고르지 않은 값인지. 시도와 시·군의 이름에는 가운뎃점이 없다.
export const undecided=region=>region.includes("·");
// 고른 값이 든 묶음. 값은 "서울·경기", "서울", "서울 종로구" 어느 것이든 된다.
export const groupFor=(groups,region)=>groups.find(g=>g.value===region||g.parts.includes(region.split(" ")[0]));

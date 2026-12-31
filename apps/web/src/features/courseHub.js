import {point} from "../shared/geo.js";
// 후보가 가장 몰린 곳의 가운데. 출발지가 없는 여행의 첫 장소를 이 근처에서 고른다.
// 지도를 hubCell(도) 크기의 칸으로 나눠 장소가 가장 많은 칸을 찾고, 그 칸 장소들의 평균 좌표를 돌려준다.
// stays와 close가 있으면 숙소와 식당이 모두 가까운 칸, 숙소가 가까운 칸, 전체 순서로 찾는다.
// 숙소가 드문 지역에서 첫날을 숙소 근처에서 보내게 한다. 다만 그 둘레의 장소가 가장 많은 곳의 hubStayShare보다 적으면
// 숙소 때문에 볼 곳이 적은 데로 가지 않도록 전체에서 찾는다.
export function hub(places,config,{stays=[],meals=[],close=null}={}){
  const size=config.hubCell,cells=new Map();
  for(const p of places){
    const c=point(p);
    if(!c)continue;
    const key=Math.floor(c.lat/size)+","+Math.floor(c.lng/size),cell=cells.get(key)||{n:0,lat:0,lng:0,key};
    cell.n++;cell.lat+=c.lat;cell.lng+=c.lng;
    cells.set(key,cell);
  }
  const middle=cell=>({lat:cell.lat/cell.n,lng:cell.lng/cell.n}),list=[...cells.values()];
  const top=(rows,by)=>rows.reduce((best,cell)=>!best||cell[by]>best[by]||(cell[by]===best[by]&&cell.key<best.key)?cell:best,null);
  let best=top(list,"n");
  if(close&&stays.length&&best){
    // around: 그 칸에서 가까운 칸까지 합친 장소 수. 숙소 가까운 곳에서 하루를 보낼 만한지 이 수로 견준다.
    for(const cell of list)cell.around=list.reduce((sum,other)=>sum+(close(middle(cell),middle(other))?other.n:0),0);
    const near=rows=>cell=>rows.some(p=>close(middle(cell),p));
    const lodged=list.filter(near(stays)),fed=lodged.filter(near(meals)),most=top(list,"around").around;
    const enough=cell=>cell&&cell.around>=most*config.hubStayShare?cell:null;
    best=enough(top(fed,"around"))||enough(top(lodged,"around"))||best;
  }
  return best?{id:"hub",lat:best.lat/best.n,lng:best.lng/best.n}:null;
}

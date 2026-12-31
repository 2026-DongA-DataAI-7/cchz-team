// 지도의 순번 표시가 서로 가리지 않게 옆으로 벌린다. 화면 좌표만 다루고 지도와 장소 자료는 바꾸지 않는다.
// spots는 표시마다 원래 놓일 화면 좌표 {x,y}이고, 결과는 같은 순서의 옮길 거리 {dx,dy}다.
// frame({width,height})을 주면 지도 틀 밖으로 나가지 않게 묶음째 안으로 넣는다. drop은 표시 가운데에서 제 핀 끝까지의 거리다.
export function spread(spots,{w=30,h=30,gap=2,perRow=6,frame=null,drop=0,pad=2}={}){
  const stepX=w+gap,stepY=h+gap;
  // 지도가 좁으면 한 줄에 놓는 수를 줄이고 줄을 더 쌓는다.
  const cols=frame?Math.max(1,Math.min(perRow,Math.floor((frame.width-2*pad+gap)/stepX))):perRow;
  // 표시도 핀도 지도 밖에 있는 곳은 건드리지 않는다. 밖의 핀이 묶음을 끌고 나가지 않게 하려는 것이다.
  const seen=p=>!frame||p.x+w/2>0&&p.x-w/2<frame.width&&p.y+h/2+drop>0&&p.y-h/2<frame.height;
  // 묶음이 놓일 자리. left와 top은 표시들이 차지하는 네모의 왼쪽 위 모서리다.
  const place=g=>{
    const n=g.ids.length,rows=Math.ceil(n/cols),wide=Math.min(n,cols)*stepX-gap,tall=rows*stepY-gap;
    const ys=g.ids.map(i=>spots[i].y),cx=g.ids.reduce((sum,i)=>sum+spots[i].x,0)/n;
    let left=cx-wide/2,top=Math.min(...ys)+h/2-tall,below=false;
    if(frame){
      left=Math.max(pad,Math.min(left,frame.width-pad-wide));
      top=Math.min(top,frame.height-pad-tall);
      if(top<pad){
        // 위에 자리가 없으면 가장 아래 핀 밑에 둔다. 그대로 내리기만 하면 표시가 제 핀을 덮는다.
        const under=Math.max(...ys)+drop+gap;
        below=under+tall<=frame.height-pad;
        top=below?under:pad;
      }
    }
    return {left,top,wide,tall,rows,below};
  };
  let groups=spots.map((p,i)=>seen(p)?{ids:[i]}:null).filter(Boolean);
  // 겹치는 묶음을 합친다. 벌리거나 안으로 넣은 묶음이 옆 묶음을 가리면 그것도 합친다.
  for(let merged=true;merged;){
    merged=false;
    const boxes=groups.map(place);
    for(let a=0;a<groups.length&&!merged;a++)for(let b=a+1;b<groups.length;b++){
      const A=boxes[a],B=boxes[b];
      if(A.left>=B.left+B.wide+gap||B.left>=A.left+A.wide+gap||A.top>=B.top+B.tall+gap||B.top>=A.top+A.tall+gap)continue;
      groups[a]={ids:[...groups[a].ids,...groups[b].ids]};
      groups.splice(b,1);
      merged=true;
      break;
    }
  }
  const out=spots.map(()=>({dx:0,dy:0}));
  for(const g of groups){
    // 왼쪽에 있는 곳의 표시를 왼쪽에 둔다. 표시가 제 핀에서 멀어지지 않게 하려는 것이다.
    const {left,top,wide,rows,below}=place(g),ids=[...g.ids].sort((a,b)=>spots[a].x-spots[b].x||a-b);
    ids.forEach((i,k)=>{
      // 핀에 가까운 줄부터 채운다. 핀 위에 둘 때는 맨 아랫줄, 밑에 둘 때는 맨 윗줄이다.
      const row=Math.floor(k/cols),inRow=Math.min(cols,ids.length-row*cols),col=k%cols,line=below?row:rows-1-row;
      out[i]={dx:Math.round(left+wide/2+(col-(inRow-1)/2)*stepX-spots[i].x),dy:Math.round(top+line*stepY+h/2-spots[i].y)};
    });
  }
  return out;
}
// 옮긴 표시에서 제 핀까지 긋는 선의 길이와 기울기. 표시는 원래 핀 위로 rise만큼 떠 있고 높이는 h다.
// 핀이 표시보다 위에 있으면 표시의 위쪽 가운데에서 긋는다(up). 아래쪽에서 그으면 선이 표시를 가로지른다.
export function lead({dx,dy},rise,h=0){
  if(!dx&&!dy)return null;
  const up=rise-dy<-h,x=-dx,y=rise-dy+(up?h:0);
  return {length:Math.round(Math.hypot(x,y)),angle:Math.round(Math.atan2(y,x)*180/Math.PI),up};
}

// 이름표가 지도 틀 밖으로 나가면 안쪽으로 미는 거리와, 위가 잘릴 때 아래에 둘지를 알려 준다.
export function nudge(box,frame,pad=4){
  const left=frame.left+pad-box.left,right=box.right-(frame.right-pad);
  return {dx:Math.round(left>0?left:right>0?-right:0),under:box.top<frame.top+pad};
}

// 지역 이름표처럼 너비가 저마다 다른 표시를 겹치지 않게 조금씩 밀어낸다. boxes는 가운데 좌표와 크기 {x,y,w,h}, 결과는 옮길 거리다.
// 가운데가 지도 틀 밖인 표시는 보이지 않으므로 그대로 둔다. 자리가 모자라면 끝까지 밀지 않고 멈춘다.
export function separate(boxes,frame,{gap=4,pad=4,rounds=200}={}){
  const seen=b=>b.x>=0&&b.y>=0&&b.x<=frame.width&&b.y<=frame.height;
  const at=boxes.map((b,i)=>({x:b.x,y:b.y,w:b.w,h:b.h,i})),list=at.filter(seen);
  const hold=b=>{
    b.x=Math.max(pad+b.w/2,Math.min(b.x,frame.width-pad-b.w/2));
    b.y=Math.max(pad+b.h/2,Math.min(b.y,frame.height-pad-b.h/2));
  };
  list.forEach(hold);
  for(let n=0,moved=true;moved&&n<rounds;n++){
    moved=false;
    for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
      const a=list[i],b=list[j],x=(a.w+b.w)/2+gap-Math.abs(a.x-b.x),y=(a.h+b.h)/2+gap-Math.abs(a.y-b.y);
      if(x<.5||y<.5)continue;
      moved=true;
      // 덜 겹친 쪽으로 반씩 민다. 원래 왼쪽이나 위에 있던 것은 그쪽으로 간다.
      const axis=x<y?"x":"y",from=boxes[a.i][axis]-boxes[b.i][axis],push=Math.min(x,y)/2*(from<0?-1:1);
      a[axis]+=push;b[axis]-=push;
      hold(a);hold(b);
    }
  }
  return at.map((b,i)=>({dx:Math.round(b.x-boxes[i].x),dy:Math.round(b.y-boxes[i].y)}));
}

import {h,C} from '../shared/ui.js';
import {t} from '../shared/locale.js';
import {point} from '../shared/geo.js';
// 카카오 지도가 없을 때 쓰는 지도 탐색의 위치 개요. 가까운 곳끼리 묶어 개수로 보여 준다.
// 칸 수는 가장 좁은 휴대폰에서도 네 자리 개수가 겹치지 않는 크기다.
const COLS=5,ROWS=10,FROM=10,SPAN=80;
const same=(a,b)=>a===b||a.length===b.length&&a.every((p,i)=>p===b[i]||p?.id===b[i]?.id&&p?.lat===b[i]?.lat&&p?.lng===b[i]?.lng);
const located=points=>points.map(p=>({p,c:point(p)})).filter(x=>x.c);
// 값이 모두 같으면 가운데에 둔다.
export function scale(values){
  let lo=Infinity,hi=-Infinity;
  for(const v of values){if(v<lo)lo=v;if(v>hi)hi=v;}
  return v=>hi>lo?(v-lo)/(hi-lo):.5;
}
export function clusters(rows,extra=[]){
  const all=[...rows,...extra],x=scale(all.map(r=>r.c.lng)),y=scale(all.map(r=>r.c.lat)),cells=new Map();
  for(const r of rows){
    const col=Math.min(COLS-1,Math.floor(x(r.c.lng)*COLS)),row=Math.min(ROWS-1,Math.floor((1-y(r.c.lat))*ROWS)),key=row*COLS+col;
    if(!cells.has(key))cells.set(key,{key,left:FROM+SPAN*(col+.5)/COLS,top:FROM+SPAN*(row+.5)/ROWS,rows:[]});
    cells.get(key).rows.push(r);
  }
  return {groups:[...cells.values()].sort((a,b)=>a.key-b.key),x,y};
}
export class SketchCluster extends C{
  state={within:null};
  // 검색 조건이 바뀌면 좁혀 본 범위를 푼다.
  componentWillReceiveProps(next){
    if(this.state.within&&(next.fit!==this.props.fit||!same(this.props.points||[],next.points||[])))this.setState({within:null});
  }
  // 누른 묶음 단추가 사라지므로 초점을 이어 준다.
  componentDidUpdate(_,old){
    if(old.within===this.state.within)return;
    if(this.state.within)this.back?.focus({preventScroll:true});
    else if(this.returning)this.box?.focus({preventScroll:true});
    this.returning=false;
  }
  all=()=>{this.returning=true;this.setState({within:null});};
  pin({p},props,label){return h('button',{type:'button',key:p.id,title:p.name,onClick:()=>this.props.onSelect?.(p),...props},label);}
  render(){
    const {points=[],origin,height}=this.props,{within}=this.state,start=within?null:point(origin);
    const rows=within||located(points),first=rows[0]?.c;
    const oneSpot=within&&rows.every(r=>r.c.lat===first.lat&&r.c.lng===first.lng);
    const view=oneSpot?null:clusters(rows,start?[{c:start}]:[]);
    return h('div',{className:'sketch46 sketchCluster',tabIndex:-1,ref:n=>{this.box=n;},style:{height:height||340}},
      h('small',null,t('위치 개요 · 실제 지도와 다름')),
      within&&h('button',{type:'button',className:'btn sketchBack',ref:n=>{this.back=n;},onClick:this.all},t('전체 보기')),
      oneSpot&&h('div',{className:'sketchList'},...rows.map(r=>this.pin(r,{className:'btn'},r.p.name))),
      ...(view?.groups||[]).map(g=>{
        const style={left:g.left+'%',top:g.top+'%'};
        if(g.rows.length===1)return this.pin(g.rows[0],{className:'pin46',style,'aria-label':g.rows[0].p.name},1);
        return h('button',{type:'button',key:'g'+g.key,className:'pin46',style,'aria-label':t('장소 묶음')+' '+g.rows.length,onClick:()=>this.setState({within:g.rows})},g.rows.length);
      }),
      start&&h('span',{className:'pin46 sketchStart',style:{left:FROM+SPAN*view.x(start.lng)+'%',top:FROM+SPAN*(1-view.y(start.lat))+'%'}},t('출발')));
  }
}

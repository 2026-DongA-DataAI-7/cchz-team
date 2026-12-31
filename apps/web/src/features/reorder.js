// React 16.0 has no synthetic pointer events. Keep drag previews out of persisted plans.
const controls = "input,button,select,option,textarea,label,a,[contenteditable],.timePop";
export function bindReorder(list, move){
  let drag, frame, hold;
  const cards=()=>Array.from(list.querySelectorAll(".stop45"));
  function end(commit=false){
    if(!drag)return;
    const {nodes,from,to,id,active}=drag;
    clearTimeout(hold);
    drag=null;
    cancelAnimationFrame(frame);
    if(list.hasPointerCapture(id))list.releasePointerCapture(id);
    const current=cards();
    const valid=commit && active && from!==to && nodes.every((n,i)=>current[i]===n);
    for(const node of nodes){
      if(valid)node.style.transition="none";
      node.classList.remove("lifted");
      node.style.removeProperty("--shift");
    }
    if(valid){
      move(from,to);
      void list.offsetHeight;
      for(const node of nodes)node.style.removeProperty("transition");
    }
  }
  function preview(){
    const {nodes,from,rects,y,start,scroll}=drag;
    const dy=y-start+list.scrollTop-scroll;
    const source=rects[from],center=source.top+source.height/2+dy;
    let to=from;
    for(let i=0;i<rects.length;i++){
      const mid=rects[i].top+rects[i].height/2;
      if(i<from && center<mid)to=Math.min(to,i);
      if(i>from && center>mid)to=i;
    }
    drag.to=to;
    nodes.forEach((n,i)=>{
      const shift=i===from?dy:i>from&&i<=to?-source.height:i<from&&i>=to?source.height:0;
      n.style.setProperty("--shift",shift+"px");
    });
  }
  function scroll(){
    if(!drag?.active)return;
    const {top,bottom}=list.getBoundingClientRect();
    const prev=list.scrollTop;
    if(drag.y<top+28)list.scrollTop-=7;
    else if(drag.y>bottom-28)list.scrollTop+=7;
    if(prev!==list.scrollTop)preview();
    frame=requestAnimationFrame(scroll);
  }
  function down(e){
    // 끌지 않고 목록 밖에서 뗀 누름이 남아 있으면 버린다.
    if(drag&&!drag.active)end();
    const node=e.target.closest(".stop45");
    if(!node||drag||!e.isPrimary||e.button!==0||e.target.closest(controls))return;
    const nodes=cards(),from=nodes.indexOf(node);
    drag={nodes,from,to:from,id:e.pointerId,start:e.clientY,scroll:list.scrollTop,
      rects:nodes.map(n=>n.getBoundingClientRect())};
    if(e.pointerType==="touch"){
      drag.waiting=true;
      hold=setTimeout(()=>{
        drag.waiting=false;
        drag.y=drag.start;
        activate();
      },240);
    }
  }
  // 끌기가 시작될 때 포인터를 잡는다. 누르는 순간에 잡으면 누름이 카드가 아니라 목록으로 가서 카드를 고를 수 없다.
  function activate(){
    drag.active=true;
    try{list.setPointerCapture(drag.id);}catch{}
    drag.nodes[drag.from].classList.add("lifted");
    frame=requestAnimationFrame(scroll);
  }
  function update(e){
    if(!drag||drag.id!==e.pointerId)return;
    drag.y=e.clientY;
    if(!drag.active){
      // 버튼을 뗀 채 돌아온 마우스는 끌기로 보지 않는다.
      if(e.pointerType==="mouse"&&!(e.buttons&1))return end();
      if(Math.abs(drag.y-drag.start)<5)return;
      if(drag.waiting)return end();
      activate();
    }
    preview();
  }
  const handlers={
    touchmove:e=>{if(drag?.active && e.cancelable)e.preventDefault();},
    contextmenu:e=>{if(drag)e.preventDefault();},
    pointerdown:down,pointermove:update,pointerup:e=>{if(e.pointerId===drag?.id)end(true);},
    pointercancel:()=>end(),lostpointercapture:()=>end(),dragstart:e=>{if(drag)e.preventDefault();}};
  const cancel=e=>{if(e.key==="Escape")end();};
  for(const [name,fn] of Object.entries(handlers))list.addEventListener(name,fn,{passive:false});
  window.addEventListener("keydown",cancel);
  return ()=>{
    end();
    for(const [name,fn] of Object.entries(handlers))list.removeEventListener(name,fn);
    window.removeEventListener("keydown",cancel);
  };
}

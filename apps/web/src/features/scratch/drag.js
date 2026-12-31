// 누른 채 움직이는 동작 하나를 끝까지 따라간다. 긁기와 돌리기가 함께 쓴다.
// 브라우저가 고른 글자나 그림을 끌기 시작하면 포인터를 빼앗겨 중간에 멈추므로 막는다.
export function drag(el,{start,move,end}){
  let id=null;
  const begin=e=>{
    id=e.pointerId;
    el.setPointerCapture(id);
    start(e);
  };
  const finish=e=>{
    if(e.pointerId!==id)return;
    id=null;
    end();
  };
  el.ondragstart=e=>e.preventDefault();
  el.onpointerdown=e=>{if(id===null&&e.button===0)begin(e);};
  el.onpointermove=e=>{
    // 바깥에서 누른 채 들어왔거나 중간에 끊겼으면 여기서 이어 간다.
    if(id===null&&e.buttons&1)return begin(e);
    if(e.pointerId!==id)return;
    if(e.buttons&1)move(e);
    else finish(e);
  };
  el.onpointerup=el.onpointercancel=el.onlostpointercapture=finish;
}

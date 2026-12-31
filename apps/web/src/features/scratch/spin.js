import {SIZE,center,fit,outline,picture} from "./draw.js";
import {artName,shortName} from "./areaNames.js";
import {drag} from "./drag.js";
import {calm} from "./effects.js";
import {fill} from "./text.js";
const escape=text=>String(text).replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
const HALF=9,LAYERS=12;
// 앞면 그림, 여러 겹으로 쌓은 옆면, 이름을 쓴 뒷면. order는 몇 번째로 담았는지이고 0이면 쓰지 않는다.
export function pieceCard(area,order){
  const front=outline(area),back=outline(area,true),[cx,cy]=center(area),size=Math.max(18,Math.min(44,area.r*fit(area).k*.42));
  const side=Array.from({length:LAYERS},(_,i)=>{
    const color=i%(LAYERS-1)?"#c08a2c":"#e6b850";
    return `<div style="transform:translateZ(${(-HALF+i*2*HALF/(LAYERS-1)).toFixed(1)}px)"><svg viewBox="0 0 ${SIZE} ${SIZE}"><path d="${front}" fill="${color}" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/></svg></div>`;
  }).join("");
  const waves=Array.from({length:90},(_,i)=>{const row=Math.floor(i/10),x=i%10*40+(row%2?0:-20),y=row*42+22;return `<path d="M${x} ${y}a20 20 0 0 1 40 0M${x+8} ${y}a12 12 0 0 1 24 0"/>`;}).join("");
  return side+`<div class="scratch-front" style="transform:translateZ(${HALF+.8}px)"><div style="clip-path:path('${front}')">${picture(area)}<i class="scratch-foil"></i><i class="scratch-gleam"></i></div></div>
<div class="scratch-back" style="transform:rotateY(180deg) translateZ(${HALF+.8}px)"><div style="clip-path:path('${back}')"><svg viewBox="0 0 ${SIZE} ${SIZE}" fill="none" stroke="#3f74c6" stroke-width="1.5">${waves}<path d="${back}" stroke="#f0c558" stroke-width="7"/></svg><p style="left:${SIZE-cx}px;top:${cy}px"><b style="font-size:${size}px">${escape(shortName(area))}</b><span style="font-size:${Math.max(13,size*.42)}px">${escape(artName(area))}${order?"<br>"+escape(fill("{n}번째 조각",{n:order})):""}</span></p><i class="scratch-gleam"></i></div></div>`;
}
export const medalCard=file=>`<img class="scratch-medal" src="${file}" alt="">`;
// 손으로 돌려 보는 판. 놓으면 가까운 면으로 돌아가고, 가만히 두면 조금씩 흔들린다.
export function spin(host,html,label,entering=false){
  const still=calm();
  host.innerHTML=`<div class="scratch-spin${entering&&!still?" entering":""}" tabindex="0" role="img"><div class="scratch-fit"><div class="scratch-card">${html}</div></div></div>`;
  const box=host.firstChild,scale=box.firstChild,card=scale.firstChild;
  box.setAttribute("aria-label",label);
  let turn=entering&&!still?-360:0,tilt=0,turnSpeed=0,tiltSpeed=0,goal=0,held=null,idle=performance.now(),last=idle,frame=0;
  const resize=()=>{scale.style.transform=`scale(${host.clientWidth/SIZE})`;};
  const put=()=>{
    const face=((turn%180)+270)%180-90;
    card.style.transform=`rotateX(${tilt.toFixed(2)}deg) rotateY(${turn.toFixed(2)}deg)`;
    card.style.setProperty("--shine",(50-face*1.1+tilt*.5).toFixed(1)+"%");
  };
  const settle=d=>{
    const sway=!still&&last-idle>1400,s=last/1000;
    turnSpeed=(turnSpeed+(goal+(sway?Math.sin(s*1.1)*13:0)-turn)*.012*d)*Math.pow(.9,d);
    tiltSpeed=(tiltSpeed+((sway?Math.sin(s*.8)*6:0)-tilt)*.02*d)*Math.pow(.86,d);
    turn+=turnSpeed*d;tilt+=tiltSpeed*d;
  };
  const loop=now=>{
    const d=Math.max(0,Math.min(40,now-last))/16.7;
    last=now;
    if(!held)settle(d);
    put();
    frame=requestAnimationFrame(loop);
  };
  const flip=(way=1)=>{idle=performance.now();goal=Math.round(goal/180)*180+180*way;if(still)turn=goal;};
  const start=e=>{held=[e.clientX,e.clientY];turnSpeed=tiltSpeed=0;};
  const move=e=>{
    const dx=e.clientX-held[0],dy=e.clientY-held[1];
    held=[e.clientX,e.clientY];
    turn+=dx*.62;tilt=Math.max(-55,Math.min(55,tilt-dy*.45));
    turnSpeed=dx*.5;tiltSpeed=-dy*.3;
  };
  const end=()=>{held=null;idle=performance.now();goal=Math.round((turn+turnSpeed*8)/180)*180;};
  drag(box,{start,move,end});
  box.onkeydown=e=>{
    const way={ArrowLeft:-1,ArrowRight:1}[e.key];
    if(way){e.preventDefault();flip(way);}
  };
  addEventListener("resize",resize);
  resize();put();
  frame=requestAnimationFrame(loop);
  return {flip,stop(){cancelAnimationFrame(frame);removeEventListener("resize",resize);host.replaceChildren();}};
}

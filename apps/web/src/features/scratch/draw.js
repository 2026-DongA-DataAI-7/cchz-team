import {ART} from "./art.js";
import {shortName} from "./areaNames.js";
// 조각 하나를 SIZE칸 정사각형에 맞춰 그린다.
export const SIZE=360;
const INK="#1b4c9e",CLAY="#dfc7ab",CLAY_EDGE="#b8966f";
export function fit(area,size=SIZE){
  const [x0,y0,x1,y1]=area.b,w=x1-x0,h=y1-y0,k=size*.9/Math.max(w,h);
  return {k,x:(size-w*k)/2-x0*k,y:(size-h*k)/2-y0*k};
}
export const center=area=>{const f=fit(area);return [area.c[0]*f.k+f.x,area.c[1]*f.k+f.y];};
// 외곽선을 SIZE칸 좌표로 옮긴다. flip은 뒷면용 좌우 반전.
export function outline(area,flip=false){
  const f=fit(area);
  return area.d.replace(/(-?[\d.]+)[ ,](-?[\d.]+)/g,(_,x,y)=>{
    const X=x*f.k+f.x,Y=y*f.k+f.y;
    return (flip?SIZE-X:X).toFixed(1)+" "+Y.toFixed(1);
  });
}
const cloud=(x,y,s)=>`<path d="M${x} ${y}q${2*s} ${-9*s} ${11*s} ${-6*s}q${3*s} ${-10*s} ${14*s} ${-5*s}q${10*s} ${-3*s} ${10*s} ${7*s}q${8*s} ${s} ${7*s} ${4*s}Z" fill="none" stroke="#c3d6f0" stroke-width="${1.3*s}" stroke-linejoin="round"/>`;
let ids=0;
// 긁으면 나오는 앞면 그림.
export function picture(area){
  const id="scratch-clip-"+(++ids),d=outline(area),f=fit(area),[X,Y]=center(area),r=area.r*f.k;
  const [x0,y0,x1,y1]=area.b,left=x0*f.k+f.x,top=y0*f.k+f.y,w=(x1-x0)*f.k,h=(y1-y0)*f.k;
  const put=(art,x,y,s)=>`<svg class="scratch-art" x="${x-s/2}" y="${y-s/2}" width="${s}" height="${s}" viewBox="0 0 100 100" overflow="visible">${ART[art]}</svg>`;
  const scene=area.key==="경주시"
    ?put("mound",X+r*.62,Y+r*.22,r*1.55)+put("pine",X-r*.95,Y+r*.12,r*1.15)+`<circle cx="${X}" cy="${Y-r*1.12}" r="${r*.19}" fill="#d9705a" stroke="${INK}" stroke-width="2.5"/>`+put("observatory",X-r*.12,Y,r*1.75)
    :put(area.art,X,Y-r*.08,r*1.45);
  return `<svg viewBox="0 0 ${SIZE} ${SIZE}" aria-hidden="true"><clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})"><path d="M0 0h${SIZE}v${SIZE}H0z" fill="#fdfeff"/>${cloud(left+w*.1,top+h*.26,1.1)}${cloud(left+w*.6,top+h*.2,.86)}${cloud(left+w*.08,top+h*.62,.78)}<path d="M0 ${Y+r*.62}Q${SIZE*.3} ${Y+r*.45} ${SIZE*.55} ${Y+r*.64}T${SIZE} ${Y+r*.56}V${SIZE}H0Z" fill="#e3edf9"/>${scene}</g><path d="${d}" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/></svg>`;
}
// 그림을 덮는 흙색 면. 돌려준 붓으로 rub과 left를 부른다.
export function cover(canvas,area,ratio){
  canvas.width=canvas.height=SIZE*ratio;
  const c=canvas.getContext("2d",{willReadFrequently:true}),shape=new window.Path2D(outline(area));
  c.setTransform(ratio,0,0,ratio,0,0);
  c.fillStyle=CLAY;c.fill(shape);
  c.save();c.clip(shape);
  for(let i=0;i<900;i++){
    c.fillStyle=i%5<3?"#c9ab8a":"#efdcc6";
    c.beginPath();c.arc(Math.random()*SIZE,Math.random()*SIZE,.5+Math.random()*1.5,0,7);c.fill();
  }
  c.restore();
  c.lineWidth=2.6;c.lineJoin="round";c.strokeStyle=CLAY_EDGE;c.stroke(shape);
  const [x,y]=center(area),name=shortName(area);
  c.font=`700 ${Math.max(20,Math.min(46,area.r*fit(area).k*.42))}px "Pretendard Variable",sans-serif`;
  c.textAlign="center";c.textBaseline="middle";
  c.fillStyle="#f3e4d2";c.fillText(name,x,y+1.5);
  c.fillStyle="#7d5c3b";c.fillText(name,x,y);
  return c;
}
// 손가락이 지나간 자리를 지운다. 가장자리는 흙이 떨어진 듯 거칠게 남긴다.
export function rub(c,[x0,y0],[x1,y1]){
  const width=17,steps=Math.max(1,Math.ceil(Math.hypot(x1-x0,y1-y0)/2.5));
  c.save();
  c.globalCompositeOperation="destination-out";c.lineCap="round";c.lineWidth=width*1.45;
  c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1+.01);c.stroke();
  for(let i=0;i<=steps*5;i++){
    const at=i/(steps*5),a=Math.random()*6.28,r=width*(.62+Math.random()*.42);
    c.beginPath();c.arc(x0+(x1-x0)*at+Math.cos(a)*r,y0+(y1-y0)*at+Math.sin(a)*r,.6+Math.random()*2.6,0,7);c.fill();
  }
  c.restore();
}
// 아직 덮여 있는 점의 수.
export function left(c){
  const {data}=c.getImageData(0,0,c.canvas.width,c.canvas.height);
  let n=0;
  for(let i=3;i<data.length;i+=32)if(data[i]>99)n++;
  return n;
}

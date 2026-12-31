// 조각을 얻을 때의 빛기둥, 고리, 반짝임. 화면 전체를 덮는 캔버스 하나에 그린다.
export const calm=()=>matchMedia("(prefers-reduced-motion:reduce)").matches;
const GOLD="255,205,90",FRAME=16.7;
export class Effects{
  parts=[];beam=0;frame=0;light=GOLD;
  constructor(canvas){this.c=canvas.getContext("2d");}
  resize(){
    const ratio=Math.min(1,window.devicePixelRatio||1),{canvas}=this.c,w=Math.round(innerWidth*ratio),h=Math.round(innerHeight*ratio);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    this.c.setTransform(ratio,0,0,ratio,0,0);
  }
  run(){
    if(this.frame)return;
    this.last=performance.now();
    this.frame=requestAnimationFrame(this.step);
  }
  stop(){
    cancelAnimationFrame(this.frame);
    this.frame=0;this.parts=[];this.beam=0;
    this.resize();this.c.clearRect(0,0,innerWidth,innerHeight);
  }
  // 긁을 때 날리는 가루.
  dust(x,y){
    if(calm())return;
    for(let i=0;i<2;i++)this.parts.push({x,y,vx:(Math.random()-.5)*3,vy:-Math.random()*2.5,fall:.22,life:1,fade:.035,size:1.5+Math.random()*2.5,color:i?"#c9ab8a":"#efdcc6"});
    this.run();
  }
  burst(x,y,light=GOLD){
    if(calm())return;
    Object.assign(this,{x,y,light,beam:1});
    const colors=["#fff","#ffe9a3",`rgb(${light})`],many=innerWidth<500?70:100;
    for(let i=0;i<many;i++){
      const a=Math.random()*6.283,v=2+Math.random()*9,star=i%3===0;
      this.parts.push({star,x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-1.5,fall:.05,life:1,fade:.009+Math.random()*.014,size:star?6+Math.random()*13:1.5+Math.random()*2.5,color:colors[i%3],turn:Math.random()});
    }
    // 터진 뒤에도 조각 둘레에서 잠시 반짝인다.
    for(let i=0;i<26;i++)this.parts.push({star:true,x:x+(Math.random()-.5)*330,y:y+(Math.random()-.5)*330,vx:0,vy:-.25,fall:0,life:1.5+Math.random()*2.5,fade:.02,size:7+Math.random()*13,color:colors[i%2],turn:0});
    this.run();
  }
  drawStar(p){
    const c=this.c,size=p.size*(.55+.45*Math.sin(p.life*9+p.turn*5));
    c.save();c.translate(p.x,p.y);c.rotate(p.turn*.3);c.beginPath();
    for(let i=0;i<8;i++){const a=i*Math.PI/4,r=i%2?size*.17:size;c.lineTo(Math.cos(a)*r,Math.sin(a)*r);}
    c.closePath();c.fill();c.restore();
  }
  drawBeam(){
    const c=this.c,b=this.beam,past=1-b,h=innerHeight,w=Math.min(1,past/.12)*(60+150*past)*Math.min(1,b*2.2)+.1;
    const shade=c.createLinearGradient(this.x-w,0,this.x+w,0);
    for(const [at,color] of [[0,`rgba(${this.light},0)`],[.35,`rgba(${this.light},${.45*b})`],[.5,`rgba(255,250,225,${Math.min(1,b*1.3)})`],[.65,`rgba(${this.light},${.45*b})`],[1,`rgba(${this.light},0)`]])shade.addColorStop(at,color);
    c.globalCompositeOperation="lighter";
    c.fillStyle=shade;c.fillRect(this.x-w,0,w*2,h);
    c.lineWidth=16*b;c.strokeStyle=`rgba(${this.light},${b*.8})`;
    c.beginPath();c.arc(this.x,this.y,40+past*620,0,7);c.stroke();
    c.globalCompositeOperation="source-over";
  }
  step=(now)=>{
    // 화면이 밀리면 now가 시작한 시각보다 앞설 수 있다. 거꾸로 가면 고리의 반지름이 음수가 되어 멈춘다.
    const c=this.c,d=Math.max(0,Math.min(40,now-this.last))/FRAME;
    this.last=now;
    this.resize();c.clearRect(0,0,innerWidth,innerHeight);
    if(this.beam>0){this.drawBeam();this.beam-=.0125*d;}
    this.parts=this.parts.filter(p=>(p.life-=p.fade*d)>0);
    for(const p of this.parts){
      p.vy+=p.fall*d;p.vx*=.985;p.x+=p.vx*d;p.y+=p.vy*d;
      c.globalAlpha=Math.min(1,p.life);c.fillStyle=p.color;
      if(p.star)this.drawStar(p);
      else{c.beginPath();c.arc(p.x,p.y,p.size,0,7);c.fill();}
    }
    c.globalAlpha=1;
    this.frame=this.parts.length||this.beam>0?requestAnimationFrame(this.step):0;
    if(!this.frame)c.clearRect(0,0,innerWidth,innerHeight);
  };
}

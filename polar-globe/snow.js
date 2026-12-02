export function mountGlobe(root){
  const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d');
  let motes=[],lastShake=-Infinity,raf=0;
  const tau=Math.PI*2;
  const range=(a,b)=>a+Math.random()*(b-a);
  const sprites=new Map();
  function crystal(size,type){
    const key=size+':'+type;
    if(sprites.has(key))return sprites.get(key);
    const art=document.createElement('canvas');art.width=art.height=64;
    const pen=art.getContext('2d');pen.translate(32,32);pen.strokeStyle=type?'#ebf7ff':'#fff';pen.lineWidth=4;pen.lineCap='round';
    for(let a=0;a<6;a++){pen.rotate(tau/6);pen.beginPath();pen.moveTo(0,0);pen.lineTo(0,-26);pen.moveTo(0,-12);pen.lineTo(-7,-20);pen.moveTo(0,-12);pen.lineTo(7,-20);pen.stroke();}
    sprites.set(key,art);return art;
  }
  function frame(now){
    raf=0;const t=(now-lastShake)/1000;
    const dpr=Math.max(1,Math.min(3,(root.clientWidth*devicePixelRatio)/512)),dim=Math.round(512*dpr);
    if(canvas.width!==dim){canvas.width=canvas.height=dim;}
    const scale=dim/512;ctx.setTransform(scale,0,0,scale,0,0);ctx.clearRect(0,0,512,512);
    const shake=t<1.45?12*Math.sin(tau*(4.15*t-.33*t*t))*(1-Math.exp(-28*t))*Math.exp(-2.65*t)*Math.min(1,(1.45-t)/.20):0;
    root.style.transform=shake?'translateX('+(100*shake/512)+'%)':'';
    ctx.save();ctx.beginPath();ctx.ellipse(255,223,193,193,0,0,tau);ctx.clip();ctx.beginPath();ctx.rect(52,25,410,350);ctx.clip();
    motes=motes.filter(p=>now<p.end);
    for(const p of motes){
      const age=(now-p.start)/1000;if(age<=0)continue;
      const rising=age<p.rise,u=rising?age/p.rise:(age-p.rise)/p.fall;
      const y=rising?p.y+(p.top-p.y)*Math.sin(u*Math.PI/2):p.top+(p.finishY-p.top)*Math.pow(u,1.42);
      let x=rising?p.x+(p.endX-p.x)*u+p.side*p.sweep*Math.sin(u*Math.PI):p.endX;
      x+=p.drift*(Math.sin(age*p.speed*2.5+p.phase)-Math.sin(p.phase))*(1-Math.exp(-age*3));
      const wall=189*Math.sqrt(Math.max(0,1-((y-224)/193)**2));x=255+wall*Math.tanh((x-255)/Math.max(1,wall));
      ctx.save();ctx.translate(x,y);ctx.rotate(p.phase+age*p.spin);ctx.globalAlpha=p.alpha*Math.max(0,Math.min(1,age/.16,(p.rise+p.fall-age)/.5))*(.9+.1*Math.sin(p.phase+age*3));
      ctx.drawImage(p.sprite,-p.size/2,-p.size/2,p.size,p.size);ctx.restore();
    }
    ctx.restore();if(motes.length||t<1.45)raf=requestAnimationFrame(frame);
  }
  return function shake(){
    const now=performance.now();lastShake=now;motes=motes.slice(-490);
    for(let i=0;i<245;i++){const side=i%2?-1:1,x=255+side*range(14,132),y=i%9?range(310,367):range(185,295),start=now+range(0,740),rise=range(.68,1.96),fall=range(4,8);
      const roll=Math.random(),size=roll<.23?2:roll<.65?3:roll<.90?4:roll<.99?5:6;
      motes.push({x,y,start,rise,fall,end:start+1000*(rise+fall),side,size,sprite:crystal(size,i%2),top:Math.max(50,y-(i%5?range(56,260):range(210,303))),endX:Math.max(102,Math.min(402,x+range(-62,62))),finishY:range(319,367),sweep:range(19,66),phase:range(0,tau),drift:range(6,25),spin:range(-4,4),speed:range(.48,1.08),alpha:range(.70,.99)});
    }
    if(!raf)raf=requestAnimationFrame(frame);
  };
}
/* Underwater Takeover • all coordinates are in a 540 by 960 portrait space.
   The light atlas contains 36 frames of refracted rays cast through a moving
   wave field. Each frame has falloff built into its lower edge. */
(() => {
  const {sin,cos,PI,min,max,abs,pow} = Math, TAU=2*PI;
  const W=540,H=960;
  const clamp=x=>max(0,min(1,x));
  const ease=x=>clamp(x)**2*(3-2*clamp(x));
  let seed=482;
  const rnd=()=> (seed=Math.imul(16807,seed)>>>0)/4294967296;
  const dust=Array.from({length:90},()=>[rnd()*W,rnd()*H,7+rnd()*27,rnd()*6,.3+1.2*rnd()**2]);
  const air=Array.from({length:34},()=>[rnd()*W,rnd()*1080,65+rnd()*96,rnd()*6,1.3+6.2*rnd()**3]);
  const spray=Array.from({length:65},()=>[rnd()*W,rnd(),rnd()*TAU,.5+2*rnd()**3]);
  const shafts=Array.from({length:17},()=>[rnd()*640-35,4+68*rnd()**1.7,.025+rnd()*.074,rnd()*TAU]);
  // Tail hinge, field of view and crossing times vary independently.
  const swimmers=[
    [41,0,392,204,.232,110,1.33,6.95,1,694,-121,29],
    [53,216,370,193,.278,92,3.55,10.85,-1,329,-58,35],
    [61,415,353,224,.164,83,6.48,12.94,1,742,-114,-34]
  ];
  function bubble(c,x,y,r,phase) {
    c.save(); c.translate(x,y); c.scale(r*(1+.075*sin(phase)),r*(.92-.068*sin(phase)));
    const g=c.createRadialGradient(0,0,.03,0,0,1);
    g.addColorStop(0,'rgba(215,255,255,.02)');g.addColorStop(.61,'rgba(200,250,255,.04)');
    g.addColorStop(.82,'rgba(14,90,131,.33)');g.addColorStop(.93,'rgba(166,242,255,.54)');
    g.addColorStop(1,'rgba(249,255,255,.3)');
    c.fillStyle=g;c.beginPath();c.arc(0,0,1,0,TAU);c.fill();
    c.strokeStyle='rgba(241,255,255,.94)';c.lineCap='round';c.lineWidth=.174;
    c.beginPath();c.arc(0,0,.77,3.76,4.66);c.stroke();
    c.strokeStyle='rgba(183,239,255,.75)';c.lineWidth=.1;
    c.beginPath();c.arc(0,0,.9,.39,1.5);c.stroke(); c.restore();
  }
  function shimmer(c,img,t,y) {
    // Bright moving shafts come from the same offscreen light.
    for(const [u,width,a,phi] of shafts){
      const x=u+7*sin(t*.69+phi),dx=(x-127)*.54-75+24*sin(t*.62);
      const b=c.createLinearGradient(x,y,x+dx,y+650);
      b.addColorStop(0,'rgba(138,228,255,'+a*.20+')');b.addColorStop(.75,'rgba(110,216,255,0)');
      c.fillStyle=b;
      for(let k=0;k<5;k++){
        const l=width*(.15*k-.34)-k*.26, r=width-l;
        c.beginPath();c.moveTo(x+l,y);c.lineTo(x+r,y);
        c.lineTo(x+dx+r*1.8,y+650);c.lineTo(x+dx+l*1.8,y+650);c.fill();
      }
    }
    if (!img) return;
    function refract(time,alpha,x,z,w,h) {
      c.save(); c.translate(x,z);c.scale(1,Math.sign(h));
      for(let j=0;j<2;j++){
        const n=(Math.floor(time)+j)%36;
        c.globalAlpha=alpha*(1-abs(time-Math.floor(time)-j));
        c.drawImage(img,216*(n%6)+1,108*Math.floor(n/6)+1,214,106,0,0,w,abs(h));
      }
      c.restore();
    }
    refract(8.4*t,.23,-47+27*sin(t*.8),y,635,265);
    refract(7.6*t+13,.078,-144+47*cos(t*.6),H+9,799,-309);
  }
  function fish(c,img,t,v,i){
    let [sx,sy,sw,sh,joint,L,start,end,dir,y0,rise,bend]=v;
    const u=(t-start)/(end-start);
    if(u<0||u>1) return;
    // Velocity and the beat of the caudal fin both vary with short glides.
    const p=u+.042*sin(u*TAU+i)-.042*sin(i)+.012*sin(3*TAU*u);
    const x=W/2+dir*(p-.5)*(W+L*1.58);
    const y=y0+rise*u+bend*sin(TAU*u+i)+5*sin(13*u);
    const vx=(W+L*1.58)*(1+.042*TAU*cos(u*TAU+i)+.036*TAU*cos(3*TAU*u));
    const vy=rise+bend*TAU*cos(TAU*u+i)+65*cos(13*u);
    const beat=15*t+i+.58*sin(3*TAU*u)+.46*sin(2.1*t);
    const scale=L/sw*(.98+.06*sin(6*u+i));
    const hinge=Math.round(sw*joint);
    c.save(); c.translate(x,y); c.scale(dir*scale,scale);
    c.rotate(Math.atan2(vy,vx)+.019*sin(beat));
    c.globalAlpha=i===1?.9:.96;
    c.translate(hinge-sw/2,0);
    // The caudal fin pivots in depth at the narrow peduncle, projecting
    // shorter as it sweeps out of the image plane. The head stays rigid.
    c.save();
    c.rotate(.085*cos(beat));
    c.scale(.99-.32*sin(beat)**2,1-.04*cos(beat));
    c.drawImage(img,sx,sy,hinge+5,sh,-hinge,-sh/2,hinge+5,sh);
    c.restore();
    c.drawImage(img,sx+hinge,sy,sw-hinge,sh,0,-sh/2,sw-hinge,sh);
    c.restore();
  }
  function puffer(c,img,t){
    if (!img || t<2.5 || t>=10) return;
    // The puffer sculls forward, easing to a hover on its turn.
    const u=(t-2.5)/7.5;
    const p=u-.15*(sin(TAU*(u-.45))+sin(TAU*.45));
    const x=646-752*p,y=135+12*sin(1.93*(t-5.9))+3*sin(3.7*t);
    // 12 frames for swimming, 24 for turning and 12 for hovering head on.
    const f=Math.floor((t-2.5)*24);
    const i=f<48?f%12:f<72?12+f-48:f<96?36+f%12:f<120?36-(f-96):(120-f%12)%12;
    const approach=ease((t-4.2)/1.58)*(1-ease((t-6.2)/1.58));
    const side=164+21*approach;
    c.save();c.translate(x,y);
    c.rotate(-.062*cos(1.93*(t-5.9))+.024*sin(4.1*t));
    c.globalAlpha=.98;
    c.drawImage(img,288*(i%8),288*Math.floor(i/8),288,288,-side/2,-side/2,side,side);
    c.restore();
  }
  function jelly(c,img,t){
    const u=(t-2.72)/10.87;
    if(u<0||u>1) return;
    const phase=TAU*(t-2.72)*.62;
    const pulse=pow(.5+.5*cos(phase),2.2);
    const x=388-101*u+40*sin(TAU*u-1.66), y=1055-u*1365-14*sin(phase-.9);
    const size=160+5*sin(3*u);
    c.save(); c.translate(x,y); c.rotate(.118*cos(TAU*u-1.7)-.08+.024*sin(phase));
    const glow=c.createRadialGradient(0,0,4,0,0,size*.8);
    glow.addColorStop(0,'rgba(235,210,255,.37)');
    glow.addColorStop(.41,'rgba(164,123,255,.20)');
    glow.addColorStop(.68,'rgba(89,174,255,.066)');
    glow.addColorStop(1,'rgba(116,208,255,0)');
    c.fillStyle=glow;c.fillRect(-size,-size,2*size,2*size);
    c.scale(size/420,size/420);
    // Contract the swimming bell on its power stroke. The trailing skirt
    // and tentacles respond to the resulting flow with increasing delay.
    c.globalAlpha=.91;const k=1-.118*pulse;
    c.drawImage(img,505,0,420,226,-210*k,-158-26*pulse,420*k,226+26*pulse);
    let top=68, center=0, width=420*k;
    for(let sy=226;sy<640;sy+=18){
      const z=(sy-226)/414,seg=min(18,640-sy);
      const next=420*(1-.118*(1-z)*pulse+.071*z*sin(phase-4*z));
      const flow=sin(phase-5*z)*.155+sin(2.55*t-5*z)*.205+.11*cos(TAU*u-1.7);
      const slope=flow*min(1,z*1.8);
      c.save(); c.translate(center,top); c.transform(1,0,slope,1,0,0);
      c.drawImage(img,505,sy,420,seg,-width/2,-.68,width,seg+.87); c.restore();
      top+=seg; center+=seg*slope; width=next;
    }
    c.restore();
  }
  function line(c,z){
    c.beginPath();c.moveTo(0,z[0]);
    for(let j=1;j<z.length;j++) c.lineTo(j*3,z[j]);
  }
  function band(c,upper,lower,fill){
    line(c,upper);for(let j=lower.length-1;j>=0;j--)c.lineTo(j*3,lower[j]);
    c.closePath(); c.fillStyle=fill;c.fill();
  }
  window.fx=window.fx||{};
  window.fx.water=function(c,t,w,h,assets){
    if(t<=0||t>=15) return;
    const a=assets['water.webp'],caustic=assets['water-light.webp'];
    const level=ease(t/2.52)*(1-ease((t-12.05)/2.92));
    const y=H+47-(H+93)*level;
    const wind=1-.59*level;
    const z=[],back=[],lip=[],wave=[];
    for(let j=0;j<=180;j++){
      const x=j*3;
      z[j]=y+wind*(17*sin(.016*x+4.6*t)+9*cos(.029*x-5.85*t)+3.6*sin(.063*x+7*t)+1.1*cos(.161*x-8*t));
      back[j]=z[j]-11+wind*(12*sin(.023*x-4.2*t)+6*cos(.047*x+5*t));
      lip[j]=z[j]+3+wind*(2.1*sin(.063*x-7*t)+.9*cos(.19*x+8*t));
      wave[j]=z[j]+10+wind*(6*cos(.035*x+7*t)+3*sin(.074*x-10*t));
    }
    c.save(); c.scale(w/W,h/H);
    const surface=y>-26;
    if(surface) {
      band(c,back,z,'rgba(48,165,251,.29)'); line(c,back);
      c.strokeStyle='rgba(212,254,255,.51)'; c.lineWidth=1.2;c.stroke();
    }
    c.save();line(c,z); c.lineTo(W,H);c.lineTo(0,H);c.closePath();c.clip();
    const g=c.createLinearGradient(0,y-27,0,max(y+52,H));
    g.addColorStop(0,'rgba(33,185,255,.255)');g.addColorStop(.3,'rgba(5,123,255,.27)');
    g.addColorStop(.74,'rgba(0,86,232,.30)');g.addColorStop(1,'rgba(0,54,189,.325)');
    c.fillStyle=g;c.fillRect(0,0,W,H);
    shimmer(c,caustic,t,y-27);
    c.fillStyle='rgba(176,243,255,.44)';
    c.beginPath();
    for(const [x0,y0,v,p,r] of dust){
      const x=x0+8*sin(t*.85+p),dy=1040-((t*v+y0)%1040);
      if(dy<y-30)continue; c.moveTo(x+r,dy);c.arc(x,dy,r,0,TAU);
    }
    c.fill();
    if(a){jelly(c,a,t);for(let i=0;i<3;i++)fish(c,a,t,swimmers[i],i)}
    puffer(c,assets['puffer.webp'],t);
    for(const [x0,y0,v,p,r] of air) {
      const x=x0+10*sin(2.43*t+p)+5*cos(t*.64+p),dy=1090-((v*t+y0)%1130);
      if(dy<y-30||dy>970) continue;
      bubble(c,x,dy,r,5*t+p);
      if(r>4)bubble(c,x-6,dy+r*2.84,r*.36,5*t+p);
    }
    c.restore();
    if(surface){
      const glint=c.createLinearGradient(0,0,W,0);
      for(let j=0;j<=42;j++)glint.addColorStop(j/42,'rgba(204,251,255,'+(.14+.68*(.5+.5*sin(j*.83+5*t)*cos(j*1.31-3*t)))+')');
      band(c,z,wave,'rgba(4,101,171,.23)');band(c,z,lip,glint);
      line(c,z); c.strokeStyle='rgba(236,255,255,.86)';c.lineWidth=1.5;c.stroke();
      line(c,wave); c.strokeStyle='rgba(181,247,255,.35)';c.lineWidth=.82;c.stroke();
      for(let j=0;j<13;j++){
        const row=z.map((value,k)=>value+(wave[k]-value)*(j-6)/6+
          2.5*sin(.172*k+7*j+5*t)*sin(k*.47-4*t));
        line(c,row); c.strokeStyle=j%4?'rgba(229,255,255,.095)':'rgba(0,57,109,.088)';
        c.lineWidth=j%3?.68:1.46;c.stroke();
      }
      for(const [x0,d,p,r] of spray){
        const x=max(0,min(W,x0+8*sin(4*t+p)));
        const cy=z[Math.round(x/3)]+d*d*45*(.86+.39*sin(t*4+p))-2;
        if(cy<0||cy>962)continue;
        if(r>1.4)bubble(c,x,cy,r,p+t*4);
        else {c.fillStyle='rgba(234,255,255,.64)'; c.beginPath();c.arc(x,cy,r,0,TAU);c.fill()}
      }
    }
    c.restore();
  };
})();

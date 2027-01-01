/* Boba on the other side of the glass. Distances in thousandths of screen width. */
(function(){
  'use strict';
  const clamp = x => Math.max(0,Math.min(1,x));
  const ramp = (a,b,t) => clamp((t-a)/(b-a));
  const ease = x => x*x*(3-2*x);
  const s = (a,b,t) => ease(ramp(a,b,t));
  const pulse = (start,peak,end,t) => s(start,peak,t) * (1-s(peak,end,t));
  const ring = (t,start) => t<start ? 0 : Math.sin((t-start)*33)*Math.exp(-(t-start)*13);
  const cache = new WeakMap();
  // Clean edges around the neck, wrists and eyelids once, before playing.
  function prepare(photo){
    function plate(x,y,w,h,opaqueUntil,clearAt){
      const el=typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w,h) : document.createElement('canvas');
      el.width=w; el.height=h;
      const d=el.getContext('2d');
      d.drawImage(photo,x,y,w,h,0,0,w,h);
      if(opaqueUntil!=null){
        d.globalCompositeOperation='destination-in';
        const g=d.createLinearGradient(0,opaqueUntil,0,clearAt);
        g.addColorStop(0,'#000');g.addColorStop(1,'transparent');
        d.fillStyle=g;d.fillRect(0,0,w,h);
      }
      return el;
    }
    const v={
      head:plate(0,0,904,862,772,862),
      chest:plate(0,617,904,637,65,0),
      mouth:plate(608,1254,330,330),
      paws:[plate(901,0,340,620,489,612),plate(901,625,340,622,487,615)],
      lids:[plate(37,1254,250,210),plate(329,1254,250,210)]
    };
    for (const lid of v.lids){
      const c=lid.getContext('2d');
      c.globalCompositeOperation='destination-in';
      const g=c.createRadialGradient(125,105,76,125,105,105);
      g.addColorStop(0,'#000');g.addColorStop(1,'transparent');
      c.fillStyle=g;c.fillRect(0,0,250,210);
    }
    const neck=v.head.getContext('2d');
    neck.globalCompositeOperation='destination-out';
    const feather=neck.createLinearGradient(0,623,0,752);
    feather.addColorStop(0,'transparent');feather.addColorStop(1,'#000');
    neck.fillStyle=feather;
    neck.fillRect(0,620,208,260);neck.fillRect(719,620,185,260);
    const mouth=v.mouth.getContext('2d');
    mouth.globalCompositeOperation='destination-in';
    const g=mouth.createRadialGradient(165,181,98,165,181,148);
    g.addColorStop(0,'#000');g.addColorStop(1,'transparent');
    mouth.fillStyle=g;mouth.fillRect(0,0,330,330);
    cache.set(photo,v);
    return v;
  }
  function lids(d,v,q) {
    if(q<.01)return;
    for(let k=0;k<2;k++){
      d.save();
      d.translate(k?495:203,358);
      const upper=111-84*(1-q), lower=111+80*(1-q);
      const arch=1-q, outer=k?-22:22;
      d.beginPath();
      d.moveTo(0,0);d.lineTo(0,upper-outer);
      d.quadraticCurveTo(125,upper-55*arch,250,upper+outer);
      d.lineTo(250,0);d.closePath();
      d.moveTo(0,210);d.lineTo(250,210);d.lineTo(250,lower+outer);
      d.quadraticCurveTo(125,lower+47*arch,0,lower-outer);d.closePath();
      d.clip();
      d.drawImage(v.lids[k],0,0);
      d.restore();
    }
  }
  const pads=[[-83,-1,21,31,-.5],[-31,-61,23,32,-.19],[35,-60,23,31,.19],[86,0,22,29,.51],[0,60,52,30,0]];
  function pressure(d,a){
    // Diffuse contact of the raised pads against glass.
    if(a<.001)return;
    d.save();
    d.globalAlpha=a;
    for(const [x,y,rx,ry,r] of pads){
      d.save();d.translate(x,y);d.rotate(r);d.scale(rx,ry);
      const g=d.createRadialGradient(-.03,-.15,.05,0,0,1);
      g.addColorStop(0,'rgba(255,233,218,.23)');g.addColorStop(.82,'rgba(251,237,241,.105)');
      g.addColorStop(1,'rgba(216,221,255,0)');
      d.fillStyle=g;d.fillRect(-1,-1,2,2);d.restore();
    }
    d.restore();
  }
  function pose(t,side){
    const L=side===-1;
    const tap=L?.32:.78, grab=L?2.64:3.27;
    const emerge=s(tap-.32,tap,t), reach=s(grab-.48,grab,t);
    const lift=pulse(grab-.64,grab-.45,grab,t);
    const contact=clamp(emerge*(1-lift*1.5))*(1-s(7.12,7.58,t));
    const strain=s(5.07,5.42,t)* (1-s(6.1,7.21,t));
    const step= s(5.21,5.45,t+(L?.06:-.05))*66 + s(5.77,6.09,t+(L?-.06:.08))*88;
    const fall=ramp(5.85, L?7.45:7.31,t);
    const slip=step+fall*fall*705;
    const x=500+side*(205+101*emerge+39*reach+25*lift+4*strain*Math.sin(20*t)+27*fall);
    const y=2030-emerge*(L?598:634)+lift*89-reach*(L?362:416)+s(tap,grab-.4,t)*37
      +s(grab,5.21,t)*29+slip +4*strain*Math.sin(17*t+side)-9*(ring(t,tap)+ring(t,grab));
    const r=side*(.10+.064*reach+.17*lift+.085*(1-emerge)+.08*fall-.038*strain);
    const size=(.92+.046*reach)*(1-.115*lift);
    const press=contact*.049+.09*(ring(t,tap)+ring(t,grab));
    return {x,y,r,size,contact,press};
  }
  // A few hairline glints trail the slipping claws; they fade from the top.
  function tracks(d,t,side){
    if(t<5.15 || t>7.97)return;
    d.save();
    const duration=1.13;
    const first=Math.max(5.15,t-duration), last=Math.min(t,7.47);
    const A=pose(first,side), B=pose(last,side);
    if(B.y-A.y < 8){d.restore();return;}
    const fading=(1-s(7.39,7.97,t))*s(5.15,5.42,t);
    d.lineCap='round';
    for(let i=0;i<4;i++){
      const u=(i-1.5)*50, top=(i===0||i===3)?25:82;
      const y0=A.y-top+i*6, y1=B.y-top, xd=u+side*16;
      const g=d.createLinearGradient(0,y0,0,y1);
      g.addColorStop(0,'rgba(227,252,255,0)');g.addColorStop(.51,'rgba(207,236,255,.18)');
      g.addColorStop(.94,'rgba(230,249,255,.85)');g.addColorStop(1,'rgba(255,255,255,.2)');
      d.beginPath(); d.moveTo(A.x+xd,y0);
      d.bezierCurveTo(A.x+xd+side*6,y0*.57+y1*.43,B.x+xd-side*5,y0*.36+y1*.64,B.x+xd,y1);
      d.globalAlpha=fading*.11;
      d.lineWidth=9;d.strokeStyle='#aabdd7';d.stroke();
      d.globalAlpha=fading*.81;
      d.lineWidth=(i===1?2.6:1.65);d.strokeStyle=g;d.stroke();
    }
    d.restore();
  }
  function paw(d,v,t,side){
    const {x,y,r,size,contact,press}=pose(t,side);
    if(y>1940)return;
    d.save();
    d.translate(x,y);d.rotate(r);d.scale(size*(1+press),size*(1-press*.35));
    // Upper wrist and foreleg meet at the carpus. The elbow folds inward.
    const p=v.paws[side<0?0:1], a=side<0?156:163;
    const len=1+.61*clamp((1560-y)/450);
    d.save();
    d.translate(-a,120);
    d.transform(1,0,-side*.178,1,0,0);
    d.drawImage(p,0,260,340,360,0,0,340,360*len);
    d.restore();
    d.drawImage(p,0,0,340,261,-a,-140,340,261);
    pressure(d,contact);
    d.restore();
  }
  function portrait(d,v,t){
    const peek=s(.72,1.44,t), climb=s(2.02,2.87,t), crest=s(2.96,3.74,t);
    const slip=s(5.24,5.54,t)*112+s(5.85,6.18,t)*115;
    const fall=ramp(5.93,7.65,t);
    const breathe=Math.sin(t*4.3);
    const lean=pulse(3.6,4.36,5.36,t);
    const x=491-39*pulse(.9,1.65,2.5,t)+45*pulse(2.19,2.85,3.79,t)
      -26*lean+26*pulse(4.65,5.34,6.58,t)-34*fall+4*Math.sin(t*5.4);
    const y=2360-774*peek-350*climb-257*crest-22*lean+24*pulse(1.4,1.92,2.15,t)
      +slip+1294*fall*fall+5*breathe-14*ring(t,1.42)-23*ring(t,3.74);
    if(y>2320)return;
    const tilt=.108*pulse(.94,1.65,2.22,t)-.092*pulse(2.3,2.8,3.4,t)+
      .217*pulse(3.62,4.13,4.91,t)-.171*pulse(4.64,5.29,6.0,t)-.08*fall+.008*breathe;
    const size=1.014+.118*climb+.085*lean+.005*breathe;
    d.save();
    d.translate(x-tilt*240,y);
    // Anchor the shoulders while the head pivots at the base of the neck.
    d.scale(size,size);
    d.drawImage(v.chest,-464,152,904,Math.max(637,(1810-y)/size-152));
    d.restore();
    d.save();
    d.translate(x,y);d.scale(size,size);d.rotate(tilt);d.translate(-464,-465);
    d.drawImage(v.head,0,0);
    const blink=Math.max(s(1.68,1.75,t)*(1-s(1.79,1.92,t)),s(4.71,4.8,t)*(1-s(4.9,5.07,t)),s(6.11,6.17,t)*(1-s(6.21,6.3,t)));
    lids(d,v,blink);
    // Jaw opens with the recorded meow; the upper incisors stay in place.
    const cry=s(3.88,4.065,t)*(1-s(4.56,4.78,t));
    if(cry>.001){
      const jaw=.1+.9*cry*(1-.165*pulse(4.22,4.38,4.55,t));
      d.globalAlpha=s(0,.3,cry);
      d.drawImage(v.mouth,0,0,330,136,320,526,330,136);
      d.drawImage(v.mouth,0,135,330,195,320,661,330,195*jaw);
    }
    d.restore();
  }
  window.fx.boba=function(d,t,w,h,assets){
    const photo=assets['boba.webp'];
    if(!photo || t<=0 || t>=8)return;
    const v=cache.get(photo)||prepare(photo);
    d.save();
    d.scale(w/1000,h/1777.778);
    portrait(d,v,t);
    for(const side of [-1,1]){
      tracks(d,t,side);
      paw(d,v,t,side);
    }
    d.restore();
  };
})();

/* Boba and the firefly. Distances in thousandths of screen width. */
(function(){
  'use strict';
  const clamp = x => Math.max(0,Math.min(1,x));
  const ramp = (a,b,t) => clamp((t-a)/(b-a));
  const ease = x => x*x*(3-2*x);
  const s = (a,b,t) => ease(ramp(a,b,t));
  const pulse = (start,peak,end,t) => s(start,peak,t) * (1-s(peak,end,t));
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
      head:plate(0,0,904,1254),
      chest:plate(0,617,904,637,65,0),
      mouth:plate(608,1254,330,330),
      paws:[plate(901,0,340,620),plate(901,625,340,622)],
      lids:[plate(37,1254,250,210),plate(329,1254,250,210)]
    };
    for (const lid of v.lids){
      const c=lid.getContext('2d');
      c.globalCompositeOperation='destination-in';
      const g=c.createRadialGradient(125,105,76,125,105,105);
      g.addColorStop(0,'#000');g.addColorStop(1,'transparent');
      c.fillStyle=g;c.fillRect(0,0,250,210);
    }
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
  const {sin,cos,PI,max,hypot}=Math;
  // Cubic paths in screen space. Tangents vanish on reversals so the cat can
  // hold still in anticipation, then accelerate into a single quick stroke.
  function path(keys,t){
    let i=0;
    while(i<keys.length-2 && keys[i+1][0]<t)i++;
    const A=keys[i], B=keys[i+1], dur=B[0]-A[0];
    const z=clamp((t-A[0])/dur),u=1-z;
    return A.slice(1).map((_,j)=>{
      const n=j+1;
      function tangent(k){
        const p=keys[k-1],q=keys[k],r=keys[k+1];
        if(!p||!r)return 0;
        const a=(q[n]-p[n])/(q[0]-p[0]),b=(r[n]-q[n])/(r[0]-q[0]);
        return a*b<=0?0:2*a*b/(a+b)
      }
      return u*u*(1+2*z)*A[n]+z*z*(1+2*u)*B[n]+dur*z*u*(u*tangent(i)-z*tangent(i+1));
    })
  }
  // Flight, recoil and escape. At 3.03 and 5.76 the insect just touches a toe.
  const flight=[
    [0,-100,975],[.53,211,812],[.94,427,907],[1.45,637,828],
    [1.77,700,892],[2.15,775,815],[2.43,842,842],[2.73,831,919],
    [3.03,739,961],[3.25,609,677],[3.58,692,552],[3.98,601,590],
    [4.53,406,697],[4.92,239,613],[5.19,154,728],[5.48,194,896],
    [5.76,253,962],[5.99,402,702],[6.28,576,605],[6.61,561,480],
    [6.98,736,402],[7.26,797,251],[7.84,1108,171],[8,1200,90]
  ];
  function bug(t){
    const a=path(flight,t);
    return [a[0]+sin(19*t)*5,a[1]+sin(15*t)*7]
  }
  function firefly(d,t){
    const [x,y]=bug(t),[x0,y0]=bug(t-.03);
    const b=.78+.22*sin(t*8.5),angle=.7*Math.tanh((x-x0)*.06);
    d.save();d.translate(x,y);d.rotate(angle);
    const light=d.createRadialGradient(0,8,0,0,8,75);
    light.addColorStop(0,'rgba(255,252,176,.95)');
    light.addColorStop(.15,'rgba(255,213,57,.7)');
    light.addColorStop(.44,'rgba(255,181,39,.19)');
    light.addColorStop(1,'rgba(255,175,25,0)');
    d.globalAlpha=b;d.fillStyle=light;d.fillRect(-77,-70,154,155);
    d.globalAlpha=1;
    for(const k of [-1,1]){
      d.save();d.scale(k,1);d.rotate(-.56+.52*sin(t*92)+.16*cos(t*40));
      const wing=d.createLinearGradient(0,0,33,0);wing.addColorStop(0,'#fff2b8ca');wing.addColorStop(1,'#c0d7ff75');
      d.beginPath();d.moveTo(0,-3);d.bezierCurveTo(42,-27,46,8,17,4);d.closePath();
      d.fillStyle=wing;d.fill();d.strokeStyle='#fff3c9dc';d.lineWidth=1.5;d.stroke();
      d.beginPath();d.moveTo(0,-3);d.lineTo(32,-4);d.strokeStyle='#f4eddfa0';d.lineWidth=1;d.stroke();d.restore();
      d.beginPath();d.moveTo(k*3,-13);d.quadraticCurveTo(k*4,-19,k*11,-21);
      d.strokeStyle='#51351b';d.lineWidth=1.8;d.stroke()
    }
    d.fillStyle='#35211a';d.strokeStyle='#ffcf7a';d.lineWidth=1.2;
    d.beginPath();d.ellipse(0,-10,6,7,0,0,2*PI);d.fill();d.stroke();
    d.beginPath();d.ellipse(0,3,9,14,0,0,2*PI);d.fill();d.stroke();
    d.shadowColor='#ffb71c';d.shadowBlur=12;
    d.fillStyle='#ffe450';d.beginPath();d.ellipse(0,12,8.6,10,0,0,2*PI);d.fill();
    d.fillStyle='#fffeda';d.beginPath();d.ellipse(0,13,6.9*b,7.4*b,0,0,2*PI);d.fill();
    d.restore();
  }
  // Move each iris inside a fixed lid aperture. The head follows the gaze with a small delay.
  function watch(d,v,lookX,lookY,t){
    if(!v.eyes)v.eyes=[[347,460],[612,463]].map(([x,y])=>{
      const p=typeof OffscreenCanvas==='function'?new OffscreenCanvas(132,132):document.createElement('canvas');
      p.width=p.height=132;
      const c=p.getContext('2d');c.drawImage(v.head,x-66,y-66,132,132,0,0,132,132);
      c.globalCompositeOperation='destination-in';c.scale(.91,1);
      const g=c.createRadialGradient(66/.91,66,44,66/.91,66,56);
      g.addColorStop(0,'black');g.addColorStop(1,'transparent');c.fillStyle=g;c.fillRect(0,0,160,132);return p
    });
    for(let k=0;k<2;k++){
      d.save();d.beginPath();
      if(k===0){d.moveTo(279,462);d.bezierCurveTo(280,387,392,387,402,471);d.bezierCurveTo(397,542,278,538,279,462)}
      else{d.moveTo(558,473);d.bezierCurveTo(565,388,675,383,677,467);d.bezierCurveTo(675,540,562,540,558,473)}
      d.closePath();d.clip();
      const x=(k?612:347)+lookX,y=(k?463:460)+lookY;
      d.drawImage(v.eyes[k],x-66,y-66);
      d.fillStyle='rgba(255,223,118,'+(.45+.15*sin(t*8))+')';
      d.beginPath();d.arc(x+lookX*.92,y+lookY-2,3.1,0,2*PI);d.fill();d.restore()
    }
  }
  const headTrack=[
    [0,394,2260,0,.82],[.48,394,2260,0,.82],[.98,411,1772,-.08,.82],
    [1.29,467,1618,-.105,.84],[1.6,485,1640,-.056,.845],
    [2.09,470,1475,.091,.85],[2.42,446,1410,.095,.86],
    [2.66,405,1470,.04,.875],[2.99,407,1163,-.12,.935],[3.16,417,1136,-.14,.94],
    [3.56,454,1256,-.03,.92],[3.84,493,1294,.035,.9],[4.22,521,1250,.138,.925],
    [4.68,550,1295,-.116,.903],[5.1,556,1350,-.098,.88],
    [5.37,598,1450,-.026,.865],[5.72,583,1147,.12,.945],[5.89,565,1135,.15,.946],
    [6.32,527,1273,.039,.91],[6.68,516,1242,-.06,.9],[7.03,540,1285,-.144,.885],
    [7.18,557,1268,-.105,.887],[7.62,606,1890,.06,.86],[7.88,624,2240,.015,.846]
  ];
  function pose(t){
    const [x,y,rot,size]=path(headTrack,t),[bx,by]=bug(t-.07);
    const dx=bx-x,dy=by-y;
    return {x:x+4*sin(7*t),y:y+4*sin(4*t),rot,size,
      lookX:14*Math.tanh(dx/230)+rot*6,lookY:11*Math.tanh(dy/420)}
  }
  function portrait(d,v,t,p){
    const {x,y,rot,size,lookX,lookY}=p;
    if(y>2220)return;
    d.save();
    d.translate(x,y);d.scale(size,size);d.rotate(rot);d.translate(-464,-465);
    d.drawImage(v.head,0,0);
    watch(d,v,lookX,lookY,t);
    const blink=max(s(1.74,1.806,t)*(1-s(1.83,1.927,t)),s(3.49,3.56,t)*(1-s(3.59,3.7,t)),
       s(4.84,4.92,t)*(1-s(4.95,5.04,t)),s(6.4,6.48,t)*(1-s(6.51,6.64,t)));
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
  // Only one front paw ever enters the frame. The two strokes alternate sides.
  // Path from the shoulder in local coordinates: lateral, vertical, roll and apparent size.
  const stroke=[
    [-.49,144,726,.25,.63],[-.34,193,489,.4,.67],[-.225,264,308,.49,.732],
    [-.124,399,119,.3,.855],[-.052,410,-48,.037,.94],[0,352,-119,-.29,1.006],
    [.057,270,-130,-.52,1.01],[.14,208,-24,-.69,.96],[.227,193,165,-.54,.844],
    [.343,212,362,-.27,.747],[.49,179,645,-.01,.645],[.61,168,757,.04,.61]
  ];
  function articulation(p,side,time){
    const [dx,dy,roll,scale]=path(stroke,time),a=side*roll;
    const x=p.x+side*dx,y=p.y+dy;
    const wristX=x-sin(a)*94*scale,wristY=y+cos(a)*94*scale;
    const shoulderX=p.x-p.rot*400+side*183*p.size,shoulderY=p.y+435*p.size+side*180*p.rot;
    const stretch=s(.02,1,(shoulderY-wristY+72)/472);
    const elbowX=shoulderX+side*(24+51*stretch+13*sin((time+.12)*15));
    const elbowY=max(wristY+105,shoulderY+164-253*stretch);
    return {x,y,a,scale,wristX,wristY,elbowX,elbowY,shoulderX,shoulderY}
  }
  function forepaw(d,v,p,side,time){
    if(time<-.49||time>.61)return;
    const {x,y,a,scale,wristX,wristY,elbowX,elbowY,shoulderX,shoulderY}=articulation(p,side,time);
    if(y>1930)return;
    const index=side===1?0:1,pivot=side===1?157:164;
    const dist=hypot(elbowX-wristX,elbowY-wristY);
    const joint=Math.atan2(wristX-elbowX,elbowY-wristY);
    const band=s(-.41,-.21,time)*(1-s(.33,.49,time));
    if(!v.shoulder){
      const c=typeof OffscreenCanvas==='function'?new OffscreenCanvas(290,310):document.createElement('canvas');
      c.width=290;c.height=310;
      const g=c.getContext('2d');
      g.drawImage(v.chest,36,246,290,310,0,0,290,310);
      g.globalCompositeOperation='destination-in';
      const fade=g.createRadialGradient(145,155,110,145,155,127);
      fade.addColorStop(0,'black');fade.addColorStop(1,'transparent');g.fillStyle=fade;g.fillRect(0,0,290,310);v.shoulder=c;
      // The ends of the fur sleeves round over each joint to preserve a
      // continuous silhouette as the wrist sweeps across the face.
      v.forelegs=v.paws.map((pic,i)=>{
        const pad=typeof OffscreenCanvas==='function'?new OffscreenCanvas(340,371):document.createElement('canvas');
        pad.width=340;pad.height=371;
        const c=pad.getContext('2d');c.drawImage(pic,0,-240);
        c.globalCompositeOperation='destination-out';
        const x=i?164:157;
        for(const top of [true,false]){
          const y=top?103:268,cap=c.createRadialGradient(x,y,92,x,y,103);
          cap.addColorStop(0,'transparent');cap.addColorStop(1,'black');c.fillStyle=cap;
          c.fillRect(0,top?0:y,340,103);
        }
        for(const side of [-1,1]){
          const g=c.createLinearGradient(x+side*92,0,x+side*103,0);
          g.addColorStop(0,'transparent');g.addColorStop(1,'black');c.fillStyle=g;c.fillRect(0,103,340,165)
        }
        return pad
      });
      v.wrists=v.paws.map((pic,i)=>{
        const pad=typeof OffscreenCanvas==='function'?new OffscreenCanvas(340,328):document.createElement('canvas');
        pad.width=340;pad.height=328;const c=pad.getContext('2d');c.drawImage(pic,0,0);
        const mid=i?164:157;const edge=c.createRadialGradient(mid,147,124,mid,147,141);
        edge.addColorStop(0,'transparent');edge.addColorStop(1,'black');c.globalCompositeOperation='destination-out';c.fillStyle=edge;
        c.fillRect(0,147,340,181);return pad
      })
    }
    // The elbow flexes against the chest and rolls forward into the stroke.
    const armLength=hypot(elbowX-shoulderX,elbowY-shoulderY);
    d.save();d.translate((elbowX+shoulderX)/2,(elbowY+shoulderY)/2);
    d.rotate(Math.atan2(elbowX-shoulderX,shoulderY-elbowY));
    d.globalAlpha=band;d.drawImage(v.shoulder,-121,-132-armLength*.5,242,264+armLength);d.restore();
    d.save();d.translate(wristX,wristY);d.rotate(joint);
    const width=.70+.24*scale;
    d.drawImage(v.forelegs[index],-pivot*width,-88*scale,340*width,dist+183*scale);d.restore();
    d.save();d.translate(x,y);d.rotate(a);
    const strike=pulse(-.04,0,.085,time);
    d.scale(scale*(1+strike*.032),scale*(1-strike*.046));
    d.drawImage(v.wrists[index],-pivot,-140);
    const gleam=pulse(-.09,-.01,.115,time);
    if(gleam>0){
      d.globalAlpha=gleam;
      const glow=d.createRadialGradient(-30*side,-94,0,-30*side,-94,106);
      glow.addColorStop(0,'rgba(255,223,122,.55)');glow.addColorStop(.35,'rgba(255,180,64,.22)');glow.addColorStop(1,'rgba(255,187,83,0)');
      d.fillStyle=glow;d.fillRect(-141,-204,282,230)
    }
    d.restore();
  }
  window.fx.boba=function(d,t,w,h,assets){
    const photo=assets['boba.webp'];if(!photo||t<=0||t>=8)return;
    const v=cache.get(photo)||prepare(photo);
    d.save();d.scale(w/1000,h/1777.778);
    const p=pose(t);
    portrait(d,v,t,p);
    const side=t<4.4?1:-1,offset=t-(side===1?3.03:5.76);
    if(offset>-.04&&offset<.115)firefly(d,t);
    forepaw(d,v,p,side,offset);
    if(offset<=-.04||offset>=.115)firefly(d,t);
    d.restore();
  };
})();

/* Screen Shatter. Shared fracture boundaries, cached glass faces and a tumbling release. */
(() => {
  'use strict';
  const W=900, H=1600, X=385, Y=646, TAU=2*Math.PI;
  const {sin,cos,abs,min,max,sqrt,hypot}=Math;
  const clamp=x=>min(1,max(0,x));
  const lerp=(a,b,t)=>a*(1-t)+b*t;
  const point=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t)];
  const polar=(a,r)=>[X+cos(a)*r,Y+sin(a)*r];
  let seed;
  function rand(){seed=Math.imul(seed,1664525)+1013904223|0; return (seed>>>0)/4294967296}
  const range=(a,b)=>lerp(a,b,rand());
  function layer(w,h){
    if(typeof OffscreenCanvas==='function')return new OffscreenCanvas(w,h);
    let c=document.createElement('canvas');c.width=w;c.height=h;return c;
  }
  const freeze=c=>typeof c.transferToImageBitmap==='function'?c.transferToImageBitmap():c;
  function line(pts,close=false){
    let p=new Path2D();p.moveTo(...pts[0]);
    for(let i=1;i<pts.length;i++)p.lineTo(...pts[i]);
    if(close)p.closePath();
    return p;
  }
  function trim(poly){
    for(let [i,b,sign] of [[0,-2,1],[1,-2,1],[0,W+2,-1],[1,H+2,-1]]){
      let a=poly[poly.length-1],pts=[];
      for(const v of poly){
        let inside=(v[i]-b)*sign>=0;
        if(inside!==((a[i]-b)*sign>=0))pts.push(point(a,v,(b-a[i])/(v[i]-a[i])));
        if(inside)pts.push(v);a=v;
      }
      poly=pts;
    }
    return poly;
  }
  // Jagged, tapered breaks. Larger deflections are sparse kinks along the seam.
  function fissure(a,b,rough){
    let dx=b[0]-a[0],dy=b[1]-a[1],l=hypot(dx,dy);
    if(l<4)return [a,b];
    let t=range(.26,.74),d=range(-1,1)*rough;
    let m=[a[0]+t*dx-d*dy,a[1]+t*dy+d*dx];
    let k=min(.14,max(.025,rough*.76+range(-.01,.034)));
    let left=fissure(a,m,k),right=fissure(m,b,k);
    left.pop();return left.concat(right);
  }
  function mesh(){
    let cells=[],rays=[],weights=[.32,1.3,.87,.17,1.18,1.02,.5,.87,1.5,.23,.97,1.25,.4,1.4,.95,.3,.82,.9,1.25,.23,1.72,.78,.65,1.2,.2,.59,1.05,1.4,.84];
    let n=weights.length,k=TAU/weights.reduce((a,b)=>a+b,0);
    let theta=-.125;
    const layers=[0,8,20,40,72,119,190,300,465,700,1010,1350];
    for(let i=0;i<n;i++){
      let amp=k*min(weights[i],weights[(i+n-1)%n]);
      let ray=[],v=[X,Y],drift=range(-.09,.09);
      for(let j=1;j<layers.length;j++){
        let r=layers[j]*range(.803,1.18);
        let a=theta+amp*range(-.235,.235)+drift*(r/1350)+.027*sin(theta*7+.01*r);
        let u=polar(a,r);
        ray.push(fissure(v,u,min(.058,amp*.27)*range(.4,1.5)));
        v=u;
      }
      rays.push(ray);theta+=weights[i]*k;
    }
    for(let i=0;i<n;i++){
      let left=rays[i],right=rays[(i+1)%n],bottom=[[X,Y]],a=[],b=[],j0=0;
      for(let j=0;j<left.length;j++){
        a.push(...left[j].slice(1));b.push(...right[j].slice(1));
        if(rand()>[.61,.67,.69,.52,.42,.49,.31,.39,.31,.22,1][j] && j-j0<4)continue;
        let cap=fissure(a[a.length-1],b[b.length-1],range(.026,.11));
        let raw=[...bottom,...a,...cap.slice(1,-1),...b.slice().reverse()];
        let poly=trim(raw);
        if(poly.length>2){
          let c=[0,0],area=0;
          let last=poly[poly.length-1];
          for(const v of poly){
            let f=last[0]*v[1]-last[1]*v[0];
            area+=f;c[0]+=(last[0]+v[0])*f;c[1]+=(last[1]+v[1])*f;last=v;
          }
          if(abs(area)>1.5){
            let x=c[0]/(3*area),y=c[1]/(3*area);
            let theta=Math.atan2(y-Y,x-X),ca=cos(theta),sa=sin(theta);
            let u=Infinity,v=u,e=-u,f=-v;
            for(let [px,py] of poly){
              let i=(px-x)*ca+(py-y)*sa,j=-(px-x)*sa+(py-y)*ca;
              u=min(u,i);v=min(v,j);e=max(e,i);f=max(f,j);
            }
            let w=Math.ceil(e-u)+10,h=Math.ceil(f-v)+10;
            let d=hypot(x-X,y-Y), size=sqrt(abs(area)*.5);
            let lag=1.81+.00064*d+.22*(1-y/H)+range(-.07,.34);
            if(y<245)lag+=.24+.28*sin(i*11.9)**2;
            if(d<60 && rand()<.5)lag-=range(.1,.65);
            let kick=1.4/(1+size*.006);
            cells.push({x,y,theta,w,h,u:u-5,v:v-5,d,poly,size,lag,
              dx:(ca*range(50,235)+range(-52,52))*kick,dy:sa*range(85,210)*kick-range(15,165),
              g:range(1130,2090),spin:range(-1.7,1.7)*kick,flip:range(1.7,7.4)*kick,
              axis:range(0,TAU),z:range(-.25,.35),shine:range(.12,.33)});
          }
        }
        bottom=cap.slice().reverse();a=[];b=[];j0=j+1;
      }
    }
    return cells;
  }

  function stroke(g,p,color,width,alpha){
    g.globalAlpha=alpha;g.strokeStyle=color;g.lineWidth=width;g.stroke(p);
  }
  // Interior slivers follow the direction of stress, then branch and taper.
  function branch(g,a,b,width,opacity){
    let f=fissure(a,b,range(.033,.087));
    let p=line(f);
    stroke(g,p,'#011426',width*2.15,.62*opacity);
    g.save();g.translate(-.65*width,-.46*width);
    stroke(g,p,'#effaff',width,opacity);g.restore();
    if(f.length>16){
      let v=f[Math.floor(f.length*range(.22,.7))];
      let theta=Math.atan2(b[1]-a[1],b[0]-a[0])+range(-.36,.36);
      let len=hypot(v[0]-b[0],v[1]-b[1])*range(.52,.92);
      let e=[v[0]+cos(theta)*len,v[1]+sin(theta)*len];
      stroke(g,line(fissure(v,e,.038)),'#eefcff',.55,opacity*.87);
    }
  }
  function etch(g,c,sparks){
    let {x,y,u,v,d,poly,theta,size}=c;
    let core=clamp(1-d/92);
    const path=line(poly,true);
    g.save();
    g.translate(-u,-v);g.rotate(-theta);g.translate(-x,-y);
    g.lineJoin='round';g.lineCap='round';
    // Faint blue coating with one slanted reflection on the face.
    let tint=g.createLinearGradient(x-size*.7,y-size*.45,x+size*.7,y+size*.45);
    tint.addColorStop(0,'rgba(180,232,255,.055)');
    tint.addColorStop(.43,'rgba(220,247,255,.012)');
    tint.addColorStop(.48,'rgba(192,237,255,.042)');
    tint.addColorStop(1,'rgba(124,193,235,.012)');
    g.fillStyle=tint;g.globalAlpha=rand()**2;g.fill(path);
    let br=range(.52,1.35)+core*1.2;
    stroke(g,path,'#001427',3.8*br,.17+core*.1);
    stroke(g,path,'#070f1d',1.95*br,.46+core*.15);
    g.save();g.clip(path);
    let count=Math.floor(range(0,2.2)+size*.008+core*4);
    for(let j=0;j<count;j++){
      let i=Math.floor(poly.length*rand()), a=poly[i];
      let e=poly[(i+Math.floor(poly.length*range(.14,.73)))%poly.length];
      let b=point(e,[x,y],range(-.18,.54));
      branch(g,a,b,range(.4,1.07),range(.24,.93));
      if(rand()<.37)branch(g,a,point(b,e,range(.025,.19)),.5,.54);
    }
    g.restore();
    // Slim bright ridges and reflective chips along each fractured edge.
    g.save();g.translate(-.66*br,-.53*br);
    stroke(g,path,'#dbf5ff',br*.88,range(.31,.81));
    g.restore();
    let a=poly[poly.length-1],ch=rand(),hl=rand();
    for(const b of poly){
      let dx=b[0]-a[0],dy=b[1]-a[1],l=hypot(dx,dy);
      if(l<.04 || l>14){a=b;continue}
      if(rand()<.064)hl=rand();
      if(rand()<.026)ch=rand();
      let light=abs(.68*dx/l-.73*dy/l);
      let amt=clamp(hl*.65+light*.36+core*.5);
      if(rand()<.32+amt*.43){
        let ax=dy/l*br,ay=-dx/l*br;
        let u=range(.3,1.55);
        let edge=[a[0]+ax*u,a[1]+ay*u],m=[b[0]+ax*u,b[1]+ay*u];
        stroke(g,line([edge,m]),rand()<.24?'#95dfff':'#ffffff',range(.45,1.27)*br,amt);
        if(rand()<.022+core*.085+ch**7*.08){
          let z=range(1,4.8)*br;
          let facet=[[a[0]-ax*z,a[1]-ay*z],a,[b[0]+dx,b[1]+dy]];
          g.fillStyle=rand()<.77?'#e7f8ff':'#27415b';g.globalAlpha=range(.25,.92);
          g.fill(line(facet,true));
          if(rand()<.3)sparks.push([b[0],b[1],c.lag,range(.26,2.66),range(2.1,6.4)]);
        }
      }
      a=b;
    }
    // Coarse outline only for the flashes of reflected light as a shard rotates.
    c.face=line(poly.filter((_,i)=>i%max(1,Math.floor(poly.length/18))===0).map(p=>[p[0]-x,p[1]-y]),true);
    g.restore();c.poly=null;
  }
  function drawFace(g,c,t){
    const {x,y,w,h,u,v,theta,lag,axis}=c;
    let dt=max(0,t-lag);
    let px=x+c.dx*dt,py=y+dt*(c.dy+c.g*dt*.5);
    if(py>H+w+h+40||px<-w-h-50||px>W+w+h+50)return;
    g.save();g.translate(px,py);
    if(dt){
      let a=dt*c.flip*(.52+.48*min(1,dt*3)),f=cos(a),z=1+c.z*min(1,dt);
      g.globalAlpha=clamp((4.95-t)/.29);
      g.rotate(dt*c.spin+axis);g.scale(z,z*f);g.rotate(-axis);
      let gleam=Math.pow(1-abs(f-.32),8);
      if(gleam>.003){
        g.fillStyle='#e7faff';g.globalAlpha*=gleam*c.shine;g.fill(c.face);
        stroke(g,c.face,'#f1fcff',1.4,clamp(gleam*.72)*clamp((4.95-t)/.29));
        g.globalAlpha=clamp((4.95-t)/.29);
      }
    }
    g.rotate(theta);g.drawImage(c.tile,u,v);g.restore();
  }
  let baked;
  function prepare(){
    if(baked)return;
    seed=73588;
    let pieces=mesh(),plate=layer(W,H);
    let p=plate.getContext('2d'),sparks=[],chips=[];
    for(const c of pieces){
      const tile=layer(c.w,c.h);
      etch(tile.getContext('2d'),c,sparks);
      c.tile=freeze(tile);
      drawFace(p,c,0);
    }
    plate=freeze(plate);
    for(let i=0;i<320;i++){
      let ang=range(0,TAU),first=i<68,force=range(75,660);
      let [x,y]=polar(ang,first?range(0,14):rand()**1.9*920);
      let s=range(.66,first?4.6:9.3);
      chips.push({x,y,s,dx:force*cos(ang),dy:force*sin(ang)-range(42,232),
        spin:range(-14,14),g:range(460,1100),time:first?range(.03,.18):range(1.88,2.66),
        life:first?range(.27,.8):range(.47,1.79),tilt:range(.15,.97)});
    }
    // Lingering slivers peel off the top edge after the main release.
    for(let i=0;i<34;i++){
      chips.push({x:range(0,W),y:range(-76,2),s:range(2,10),dx:range(-107,120),dy:range(100,318),
        spin:range(-12,12),g:range(585,920),time:range(2.98,3.42),
        life:range(1.13,1.62),tilt:range(.1,.94)});
    }
    baked={pieces,plate,sparks,chips};
  }
  function glass(g,t,w,h){
    if(t<0||t>=4.95)return;
    prepare();
    const {pieces,plate,sparks,chips}=baked;
    g.save();g.scale(w/W,h/H);
    if(t<1.17){
      g.save();
      if(t<.43){
        let rim=[];
        for(let i=0;i<112;i++){
          let a=i*TAU/112;
          let r=(20+t*4450)*(.84+.106*cos(7*a)+.08*sin(19*a)+.064*sin(42*a));
          rim.push(polar(a,r));
        }
        g.clip(line(rim,true));
      }
      g.drawImage(plate,0,0);g.restore();
    }else for(let c of pieces)drawFace(g,c,t);
    if(t<.27){
      let impact=g.createRadialGradient(X,Y,1,X,Y,55+t*438);
      impact.addColorStop(0,'#fff');impact.addColorStop(.18,'#dcf8ffd6');impact.addColorStop(1,'#a5dfff00');
      g.fillStyle=impact;g.globalAlpha=.88*(1-t/.27)**2;g.fillRect(X-200,Y-200,400,400);
    }
    g.fillStyle='#fff';
    for(const [x,y,release,when,s] of sparks){
      let k=1-abs(t-when)*8.5;
      if(k<=0||t>=release)continue;
      g.globalAlpha=k*k*.88;
      g.fillRect(x-s,y-.55,s*2,1.1);g.fillRect(x-.47,y-s*.75,.94,s*1.5);
    }
    for(let c of chips){
      let a=t-c.time;if(a<0||a>c.life)continue;
      let x=c.x+a*c.dx,y=c.y+a*(c.dy+c.g*a);
      if(x<0||y<0||y>H||x>W)continue;
      g.save();g.translate(x,y);g.rotate(c.spin*a);
      let width=cos(a*c.spin*1.5);
      g.scale(c.s,c.s*width);
      g.beginPath();g.moveTo(-1,-.25);g.lineTo(c.tilt,-.43);g.lineTo(1,.36);g.lineTo(-.28,c.tilt);g.closePath();
      g.globalAlpha=(.35+.55*(1-abs(width)))*clamp((c.life-a)*5)*clamp((4.95-t)*5);
      g.fillStyle=width>0?'#e1f7ff':'#749cb1';g.fill();
      g.lineWidth=1.3/c.s;g.strokeStyle='#fff';g.stroke();g.restore();
    }
    g.restore();
  }
  glass.prepare=prepare;
  window.fx.glass=glass;
})();

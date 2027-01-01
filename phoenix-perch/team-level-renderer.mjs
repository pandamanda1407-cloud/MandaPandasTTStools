import {readFileSync} from 'node:fs';

const effect = readFileSync(new URL('./team-level-dance.js', import.meta.url), 'utf8');

// The stream renderer is supplied by the creator Site. Extend its existing dance
// and its two canvas passes so the LIVE source and its captured frames match.
export function withTeamLevelDance(source) {
  source=source
    .replace(/let str=intro\?'Make a wish[^']*':'Happy 10th, Big Red!';/,"let str='Happy 10th Birthday, Big Red!';")
    .replace("const intro=1-ramp(t,2.02,2.67),end=", "const intro=0,end=")
    .replace("ctx.drawImage(this.reels[sheet],sx,sy,w,h,dx,dy,w,h)","featherFollow(ctx,this.reels[sheet],sx,sy,w,h,dx,dy,343,dy+h-184,t,'birthday')")
    .replace("ctx.drawImage(this.juvenile,sx,sy,w,h,left+x*scale,top+y*scale,w*scale,h*scale);","ctx.save();ctx.translate(left,top);ctx.scale(scale,scale);featherFollow(ctx,this.juvenile,sx,sy,w,h,x,y,clip.collar[i][0]/8,clip.collar[i][1]/8,bird.clock,'rest');ctx.restore();")
    .replace("g.translate(-384,-631);\n g.drawImage(image,sx,sy,w,h,dx,dy,w,h);","g.translate(-384,-631);\n if(bird.age>=10&&clip.collar?.[i]&&['dance','levelUp','celebrate','sweeterTogether','yummy2027'].includes(bird.action))featherFollow(g,image,sx,sy,w,h,dx,dy,clip.collar[i][0]/8,clip.collar[i][1]/8,bird.clock,'dance');else g.drawImage(image,sx,sy,w,h,dx,dy,w,h);")
    .replace('mast(g,t);glass(g,t);','mast(g,t);if(window.perchDrop){g.fillStyle=metallic(g,0,3.5);g.fillRect(-3.5,-51,7,100)}g.translate(0,window.perchDrop||0);glass(g,t);')
    .replace('yearPlaque(g,t);','if(window.perchDrop==null)yearPlaque(g,t);')
    +'\n;window.addEventListener("DOMContentLoaded",'+centralParty.toString()+',{once:true});\n';
  source+='\n'+featherFollow.toString()+'\n';
  source=source
    .replace('costume(this.ctx,tick,clip,i,this.sheet,this.sceneImage);','costume(this.ctx,tick,clip,i,this.sheet,this.sceneImage,this);')
    .replace('costume(g,t,clip,i,image,art) {','costume(g,t,clip,i,image,art,wearer) {')
    .replace('giftGleam(g,103,25,','if(wearer&&nyeDress(wearer))galaLook(g,wearer,clip.outfit[i],[720,692,178,0],false);giftGleam(g,103,25,')
    .replace('1000 33px','900 33px')
    .replace('const winter=!replaceOutfit','const winter=!nyeDress(this)&&!replaceOutfit')
    .replace('if(!track||(!winter&&!headwear))return;',`if(track&&nyeDress(this)){
     this.ctx.save();this.ctx.translate(left,top);this.ctx.scale(scale,scale);
     const front=this.action==='fire'?1-hold(frame,143,154,207,220):1;
     galaLook(this.ctx,this,track,collar,!headwear&&this.action!=='mask',front);
     this.ctx.restore();
    }
    if(!track||(!winter&&!headwear))return;`)
    .replace('this.christmasHat||this.choreography?.headwear','nyeDress(this)||this.christmasHat||this.choreography?.headwear')
    .replace('clip.separateForeground||this.christmasHat','clip.separateForeground||nyeDress(this)||this.christmasHat')
    .replace('top=this.christmasHat?', 'top=(nyeDress(this)||this.christmasHat)?')
    .replace('if(bird.christmasHat)bird.drawOutfit(clip.outfit[i],clip.collar[i],null,i,0,0,1,art,frame);','if(nyeDress(bird)||bird.christmasHat)bird.drawOutfit(clip.outfit[i],clip.collar[i],null,i,0,0,1,art,frame);')
    .replace('if(bird.christmasHat||bird.choreography?.headwear)bird.drawOutfit(clip.outfit[i]', 'if(nyeDress(bird)||bird.christmasHat||bird.choreography?.headwear)bird.drawOutfit(clip.outfit[i]')
    .replace('// A sliver of breathing room','galaLook(g,bird,clip.outfit[i],clip.collar[i],false); // A sliver of breathing room')
    .replace('dy-clip.cell*631/720,w,h);','dy-clip.cell*631/720,w,h);snowGala(g,bird,i,clip,false);')
    .replace('dy-(o.cork?571.84:631)*clip.cell/720,w,h);','dy-(o.cork?571.84:631)*clip.cell/720,w,h);snowGala(g,bird,i,clip,o.cork);')
    +'\nconst galaSnow='+JSON.stringify(galaSnow)+';\n'+[nyeDress,galaLook,snowGala].map(f=>f.toString()).join('\n')+'\n';
  source+='\n;window.addEventListener("DOMContentLoaded",'+setupPerchLayout.toString()+',{once:true});\n';
  if(source.includes('function syncPopcorn(')){
    source=source.replace('function syncPopcorn(','function retiredRoomSnack(')
      .replace('function paintPopGoal(','function retiredSnackPanel(')
      .replace('this.action=name;this.t=0;', "if(this.birthdayGrown&&opts.age===9)opts={...opts,age:10};this.action=name;this.t=0;")
      .replace('this.popGoal&&(this.clock<this.popGoal.until||this.clock<this.shower?.start+3.45)?','this.popGoal?')
      +'\n'+[birthdayCount,syncPopcorn,paintPopGoal,birthdayDemo].map(f=>f.toString()).join('\n')
      +'\n;window.addEventListener("DOMContentLoaded",birthdayDemo,{once:true});\n';
  }
  if (source.includes('function phoenixTeamLevelDance(')) return source;
  const start = /this\.choreography\s*=\s*null\s*;\s*this\.sceneImage\s*=\s*null\s*;/;
  const behind = /if\s*\(\s*this\.development\s*\)\s*this\.ctx\.translate\(\s*stepX\s*,\s*stepY\s*\)\s*;/;
  const front = /this\.ctx\.restore\(\)\s*;\s*this\.lastFrame\s*=\s*id\b/;
  if (![start, behind, front].every(pattern => pattern.test(source))) {
    throw new Error('The upstream Phoenix motion interface changed.');
  }
  const draw = foreground => 'drawPhoenixTeamPaper(this.ctx,this.choreography,left+stepX,top+stepY,scale,' + foreground + ');';
  return source
    .replace(start, match => match + "if(name==='levelUp')this.choreography=phoenixTeamLevelDance(this.key);")
    .replace(behind, match => draw(false) + match)
    .replace(front, match => draw(true) + match) + '\n' + effect;
}

// New Year only. The clock never controls growth or saved age.
function centralParty(){
 const demo=preview&&parent===window&&new URLSearchParams(location.search).get('midnight')==='2027';
 if(preview&&!demo)return;
 // Central, Mountain and Pacific midnight on January 1.
 const targets=[6,7,8].map(hour=>Date.parse('2027-01-01T0'+hour+':00:00Z'));
 let index=0;
 let offset=0,active=false,started=false,done=false,wasYear=false;
 let end=targets[0], last=0, seenBefore=false;
 const clock=()=>Date.now()+offset;
 const surface=document.createElement('canvas');
 surface.style.cssText='position:absolute;pointer-events:none;z-index:5;display:block';
 const g=surface.getContext('2d');
 const colors=['#ffcd55','#fff5d4','#ff638e','#78efff','#bf92ff'];
 const pad=v=>String(v).padStart(2,'0');
 function label(txt,x,y,size,width){
  g.font='1000 '+size+'px "Arial Black","Segoe UI",sans-serif';
  g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
  const gold=g.createLinearGradient(0,y-size*.45,0,y+size*.5);
  ['#fffefa','#ffe489','#ffae39','#ffed99'].forEach((c,i)=>gold.addColorStop(i/3,c));
  g.strokeStyle='#32143d';g.lineWidth=size*.16;g.strokeText(txt,x,y,width);
  g.fillStyle=gold;g.fillText(txt,x,y,width)
 }
 function draw(t){
  const box=bird.canvas.getBoundingClientRect(),size=Math.min(box.width,box.height);
  if(!size)return;
  const n=Math.max(480,Math.min(1100,Math.round(size*devicePixelRatio)));
  if(surface.width!==n)surface.width=surface.height=n;
  Object.assign(surface.style,{width:size+'px',height:size+'px',left:(box.left+(box.width-size)/2)+'px',top:(box.bottom-size)+'px'});
  g.setTransform(n/320,0,0,n/320,0,0);g.clearRect(0,0,320,320);
  if(t<0){
   const s=Math.ceil(-t),drop=Math.max(0,1+t/10);
   window.perchDrop=t>=-10?drop*92:null;
   if((bird.red?.draw||bird.action==='trendingFigure')&&typeof drawNewYearBall==='function')drawNewYearBall(g,bird.clock);
   if(t>=-10){
    // Keep the digits fixed at the base, independent of the glass.
    const beat=Math.exp(-6*(t+Math.ceil(-t)));
    g.save();g.translate(69,259);
    const gradient=(a,b,c)=>{const p=g.createLinearGradient(0,-29,0,29);p.addColorStop(0,a);p.addColorStop(.52,b);p.addColorStop(1,c);return p};
    function rim(w,h,fill){
     g.beginPath();g.moveTo(-w+10,-h);g.lineTo(w-10,-h);g.lineTo(w,-h+10);g.lineTo(w,h-10);g.lineTo(w-10,h);g.lineTo(-w+10,h);g.lineTo(-w,h-10);g.lineTo(-w,-h+10);g.closePath();g.fillStyle=fill;g.fill()
    }
    g.shadowColor='#ffbb52';g.shadowBlur=10+12*beat;
    rim(54,30,'#351832');g.shadowBlur=0;
    rim(52,28,gradient('#fff8ce','#de9143','#fff3ad'));
    rim(49,25,gradient('#58306f','#231138','#3d1749'));
    for(const sign of [-1,1]){
     g.save();g.translate(39*sign,0);g.rotate(Math.PI/4);g.fillStyle='#ffe3a1';g.fillRect(-3,-3,6,6);g.restore()
    }
    label(String(s),0,2,44+3*beat,60);g.restore()
   }else{
    const value=[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(pad).join(':');
    g.beginPath();g.roundRect(4,175,130,34,10);g.fillStyle='#28143bf7';g.fill();g.lineWidth=2;g.strokeStyle='#ffd579';g.stroke();
    label(value,69,193,26,121);
   }
   return
  }
  g.globalAlpha=Math.min(1,(32-t)/2);
  for(let i=0;i<110;i++){
   const x=(i*137.6+Math.sin(i+t*2)*12+320)%320,y=((t*(38+i%42)+i*73)%360)-20;
   if((x>72&&x<248&&y>70&&y<250)||y>t*140)continue;
   g.save();g.translate(x,y);g.rotate(i+t*3);g.fillStyle=colors[i%5];g.fillRect(-1,-3,2.6,6*Math.cos(i+t*4));g.restore()
  }
  for(let i=0;i<5;i++){
   const j=Math.floor(t/1.65-i/5),u=t/1.65-i/5-j;
   if(j<0)continue;
   const x=i%2?262+21*Math.cos(j+i):51+24*Math.sin(j*7+i),y=55+46*(1+Math.sin(j*3+i*11));
   g.save();g.globalAlpha*=1-u*u;
   for(let k=0;k<48;k++){
    const a=k*Math.PI/24,r=(16+(k%3)*22)*(1-(1-u)**3);
    g.strokeStyle=colors[(i+j+k%2)%5];g.lineWidth=1.6;
    g.beginPath();g.moveTo(x+Math.cos(a)*r*.8,y+Math.sin(a)*r*.8+30*u*u);g.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r+34*u*u);g.stroke()
   }
   g.restore()
  }
  if(t<5||t>24){
   label('HAPPY NEW YEAR',160,262,22,280);label('2027',160,295,46,235)
  }
  g.globalAlpha=1
 }
 function tick(){
  const now=clock();
  while(now>=end+32000){
   if(active)bird.newYear=wasYear;
   window.perchDrop=null;
   if(demo||++index===targets.length){surface.remove();done=true;return}
   end=targets[index];
   started=seenBefore=false;
   bird.midnightReady=bird.midnightStars=bird.midnightFinale=false;
   g?.clearRect(0,0,surface.width,surface.height);
   if(active&&end>now+15000)calibrate()
  }
  const t=(now-end)/1000;
  if(t>=-12&&t<0&&!bird.midnightReady&&bird.milestone&&typeof preparePartySpecs==='function'&&typeof prepareStar==='function'){
   bird.midnightReady=true;
   const next={age:bird.age,milestone:bird.milestone,propImages:bird.propImages};
   const specs=preparePartySpecs(next),star=prepareStar(next);
   for(const frame of [specs.image,specs.glasses,star.image])frame?.decode?.().catch(()=>{});
  }
  if(!active){wasYear=bird.newYear;active=true;document.body.append(surface)}
  if(t<0){seenBefore=true;bird.newYear=true}
  else if(!started){
   started=true;window.perchDrop=null;bird.newYear=false;
   if(seenBefore||t<2){
    bird.busy=true;
    bird.start('partyhead2027');
    bird.queue.unshift({name:'grandestAdventure',count:1},{name:'dance',count:1})
   }
   bird.start('fireworks')
  }
  if(t>=14&&!bird.midnightStars){bird.midnightStars=true;bird.start('starFall')}
  if(t>=23&&!bird.midnightFinale){bird.midnightFinale=true;bird.start('fireworks')}
  if(t<-10||performance.now()-last>30){last=performance.now();draw(t)}
  if(t<-11)setTimeout(tick,Math.min(400,Math.max(10,(1-Math.ceil(-t)-t)*1000+3)));
  else requestAnimationFrame(tick)
 }

 if(demo){
  document.title='Big Red • 2027 New Year rehearsal';
  document.body.style.background='radial-gradient(ellipse at center,#482652,#100b22 75%)';
  end=clock()+15000;requestAnimationFrame(tick);return
 }
 // Date is an absolute instant. Only correct significant local clock skew.
 async function calibrate(){
  if(started||done)return;
  try{
   const sent=Date.now(),res=await fetch('/health',{cache:'no-store',signal:AbortSignal.timeout(4000)});
   const server=Date.parse(res.headers.get('Date')),lag=Date.now()-sent;
   const skew=server+500+lag/2-Date.now();
   if(res.ok&&lag<1800&&Number.isFinite(skew)&&!started&&Math.abs(clock()-end)>15000)
    offset=Math.abs(skew)>1200?skew:0;
  }catch{}
  if(clock()<end-15000)setTimeout(calibrate,60000)
 }
 function ready(){
  if(!bird.age)return setTimeout(ready,100);
  tick();calibrate()
 }
 ready()
}

// Keep the 3D pose as the shoulder track. The wrists lead the primaries,
// with a slower settling motion on folded wings. All units are atlas pixels.
function featherFollow(g,img,sx,sy,w,h,x,y,cx,cy,time,mode){
 const idle=mode==='rest',party=mode==='birthday';
 const pad=54,W=w+2*pad,H=h+2*pad;
 const smooth=v=>v<0?0:v>1?1:v*v*(3-2*v);
 const fall=(a,b,v)=>smooth((v-a)/(b-a));
 const sin=Math.sin;
 const gain=party?fall(3.9,5.8,time):1;
 if(!gain||!img?.naturalWidth||featherFollow.disabled)return g.drawImage(img,sx,sy,w,h,x,y,w,h);
 const canvas=featherFollow.surface??=document.createElement('canvas');
 if(canvas.width<850){canvas.width=canvas.height=880}
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.clearRect(0,0,W,H);ctx.drawImage(img,sx,sy,w,h,pad,pad,w,h);
 const X=cx-x+pad,Y=cy-y+pad,top=Math.max(1,Math.floor(Y-145));
 let frame;
 try{frame=ctx.getImageData(0,top,W,H-top)}catch{featherFollow.disabled=true;return g.drawImage(img,sx,sy,w,h,x,y,w,h)}
 const src=frame.data,out=ctx.createImageData(W,H-top),pixels=out.data;
 const a=new Uint32Array(src.buffer),b=new Uint32Array(pixels.buffer);b.set(a);
 const length=party?161:190;
 for(const side of [-1,1]){
  const extent=side<0?cx-x:x+w-cx;
  const spread=idle?0:fall(137,222,extent);
  const pace=idle?2.65:party?7.38:6.28;
  const phase=pace*time+side*.29;
  const sigh=sin(phase*.54+.4);
  const lift=sin(phase-.9),tip=sin(phase-1.67);
  const fold=gain*(1-spread)*(idle?19+13*lift+5*sigh:10+7*lift);
  const first=Math.max(1,Math.floor(side<0?X-extent-45:X+47));
  const last=Math.min(W-2,Math.ceil(side<0?X-47:X+extent+45));
  for(let u=first;u<=last;u++){
   const d=(u-X)*side,outer=fall(90,197,d),base=fall(47,89,d);
   const wrist=fall(66,161,d),bend=fall(115,245,d);
   const dy=spread*gain*(wrist*(12*lift-6)+bend*(25*tip+10));
   const dx=spread*gain*bend*(6*sin(phase-.6)-4);
   const tail=side<0?1-fall(126,178,d):1;
   const border=Y-top+5-outer*142;
   for(let v=Math.max(1,Math.floor(border));v<H-top-1;v++){
    const pos=v*W+u;
    const depth=(v+top-Y)/length;
    const tips=smooth((depth-.03)*.96);
    const flex=base*tips*tail;
    const edge=fall(border,border+58,v);
    const drift=fold*flex;
    const xx=u-side*(dx*edge+drift*(1.68-.80*tips));
    const yy=v-dy*edge+drift*.76;
    const l=xx|0,m=yy|0;
    if(l<0||m<0||l>=W-1||m>=H-top-1){b[pos]=0;continue}
    const q=m*W+l;
    if(!(a[q]|a[q+1]|a[q+W]|a[q+W+1])){b[pos]=0;continue}
    const f=xx-l,r=yy-m;
    for(let k=0;k<4;k++){
     const p=q*4+k;
     pixels[pos*4+k]=(1-r)*(src[p]*(1-f)+src[p+4]*f)+r*(src[p+W*4]*(1-f)+src[p+W*4+4]*f)
    }
   }
  }
 }
 ctx.putImageData(out,0,top);
 g.drawImage(canvas,0,0,W,H,x-pad,y-pad,W,H)
}

function nyeDress(b){
 return b.age===9 && (Date.now()<Date.parse('2027-01-01T06:00:00-06:00')||location.pathname==='/preview'&&location.search.includes('midnight=2027'))
}
function galaLook(g,b,head,neck,hat=true,front=1){
 if(!head||!nyeDress(b))return;
 const [a,r,c,d,x,y]=head,roll=Math.atan2(r,a),scale=Math.hypot(a,r)/256;
 const [nx,ny,nw,nr]=neck||[x+68*c/32,y+68*d/32,scale*256,roll*64];
 function silk(x,y,u,v,...colors){
  const grad=g.createLinearGradient(x,y,u,v);colors.forEach((s,i)=>grad.addColorStop(i/(colors.length-1),s));return grad
 }
 function shape(path,paint,line='#231329',w=.85){
  const p=new Path2D(path);g.fillStyle=paint;g.fill(p);
  if(line){g.strokeStyle=line;g.lineWidth=w;g.stroke(p)}
 }
 function oval(x,y,w,h,fill,stroke){
  g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fillStyle=fill;g.fill();
  if(stroke){g.lineWidth=.9;g.strokeStyle=stroke;g.stroke()}
 }
 function sparkle(x,y,rad){
  g.save();g.translate(x,y);g.scale(rad,rad);shape('M0 -1 Q.07 -.1 .8 0 Q.08 .09 0 1 Q-.07 .1 -.8 0 Q-.09 -.1 0 -1','#fff9da',null);g.restore()
 }
 g.save();g.lineJoin='round';
 const shimmer=.5+.5*Math.sin(b.clock*4);
 if(front>0){
  g.save();g.translate(nx/8,ny/8);g.rotate(nr/256);g.scale(nw/256*front,nw/256);
  const satin=silk(-21,0,18,3,'#101122','#504364','#191626','#443653','#10101d');
  const gold=silk(0,-7,0,11,'#fff7c0','#f2a421','#fff1a5','#c67313','#ffdd69');
  shape('M-20 -3 Q-23 9 -15 24 Q-8 32 0 34 Q10 32 16 22 Q21 10 19 -3 L0 0 Z',satin,'#5c2923');
  shape('M-14 -3 L0 24 L14 -3 Z',silk(-12,0,14,0,'#f3c68d','#fffdf3','#fff8e3','#e2b76e'),'#c78431');
  for(const sign of [-1,1]){
   g.save();g.scale(sign,1);
   shape('M10 -2 L21 0 L16 8 L20 10 L0 29 L8 11 Z',satin,'#edb754',.65);
   shape('M0 1 Q12 -8 16 -7 Q20 -4 17 9 Q16 14 1 6 Z',gold,'#783911',1);
   shape('M3 3 Q12 0 15 1 L6 4 L14 8 Z','#a75216a0',null);
   g.restore()
  }
  oval(0,3,5,5,'#381628','#ffcf55');oval(0,3,3.5,3.5,'#cd2743');sparkle(-1,1.5,2.4);
  oval(0,13,1.8,1.8,'#231c30','#f3c762');oval(0,19,1.45,1.45,'#231c30');
  sparkle(13,-4,1.7+shimmer*2);g.restore()
 }
 if(hat){
  g.save();g.translate(x/8,y/8);g.rotate(roll);g.scale(scale,scale);g.translate(-20,1);g.rotate(-.34);
  const metal=silk(-29,0,28,0,'#bc6817','#ffe88e','#fffabf','#e2962e','#ffe48c','#af5419');
  const velvet=silk(-25,-15,22,-14,'#151023','#453657','#17142c','#0b0c18','#393047','#161122');
  oval(0,2,33,8,'#14112b','#e2a733');
  shape('M-20 2 L-25 -31 Q-3 -39 24 -31 L20 2 Q0 11 -20 2Z',velvet,'#21132c',1.3);
  oval(-.5,-31,24.4,5.3,'#352942','#e5ab42');
  shape('M-21 -10 Q0 -3 21 -10 L20 0 Q0 8 -20 0 Z',metal,'#c17822',.6);
  for(let i=0;i<14;i++){const px=-19+i*2.9,py=-14-(i*7%12);oval(px,py,.55,.55,i%3?'#ffdd8c':'#ffffff')}
  g.save();g.translate(-13,-5);g.rotate(.18);shape('M0 -8 L2 -3 L8 -2 L4 2 L5 8 L0 5 L-5 8 L-4 2 L-8 -2 L-2 -3 Z','#ffda54','#a45710');sparkle(-1,-1,5);g.restore();
  sparkle(17,-31,2+4*shimmer);sparkle(-25,2,4-shimmer*2);g.restore()
 }
 g.restore()
}
function snowGala(g,b,i,clip,cork){
 if(!nyeDress(b))return;
 const [x,y,u,v,h,k,z]=galaSnow[cork?1:0][i],a=545*Math.cos(h/100),r=545*Math.sin(h/100);
 g.save();g.scale(clip.cell/720,clip.cell/720);g.translate(-384,cork?-571.84:-631);
 galaLook(g,b,[a,r,-r,a,x*8,y*8],[u*8,v*8,609,k*2.56],true,Math.max(0,z/100));g.restore()
}
const galaSnow=[[[370,327,388,468,-24,0,100],[381,328,395,468,-25,2,100],[392,330,401,469,-25,4,99],[402,332,407,471,-25,5,97],[411,334,412,473,-24,7,95],[418,337,416,476,-23,8,93],[424,339,419,478,-22,8,91],[427,340,421,480,-22,9,90],[428,340,422,481,-23,9,89],[428,340,423,481,-23,9,89],[426,339,422,481,-24,9,90],[422,337,420,480,-25,9,91],[418,335,418,478,-26,9,93],[412,333,414,476,-26,8,95],[405,330,409,473,-25,7,97],[396,328,404,471,-25,6,99],[387,327,398,470,-24,4,100],[376,327,391,468,-24,2,100],[365,327,384,468,-24,0,99],[354,328,377,468,-24,-2,98],[344,330,370,469,-24,-3,95],[334,333,364,471,-24,-5,92],[327,336,359,473,-24,-6,89],[321,338,355,476,-23,-6,86],[317,340,352,478,-22,-7,83],[315,342,350,480,-20,-7,81],[314,342,349,481,-18,-7,80],[315,342,349,481,-16,-8,80],[317,341,349,481,-14,-8,81],[320,339,351,480,-13,-8,83],[324,337,354,478,-12,-7,85],[329,334,357,476,-13,-7,88],[334,331,362,473,-15,-6,91],[342,329,367,471,-18,-5,94],[350,328,374,470,-20,-3,97],[360,327,381,468,-23,-2,99],[370,327,388,468,-24,0,100],[375,328,391,468,-26,0,100],[382,329,396,469,-26,0,99],[391,331,401,470,-26,1,97],[401,332,407,472,-24,2,94],[413,333,413,474,-23,4,88],[423,335,419,476,-21,5,80],[430,337,423,479,-21,5,69],[431,339,425,482,-22,3,54],[427,341,423,485,-24,0,35],[417,344,418,487,-25,-5,12],[404,346,410,490,-25,-11,-14],[391,347,400,491,-21,-17,-40],[382,348,390,492,-12,-20,-64],[378,349,382,493,0,-19,-84],[380,349,375,493,14,-15,-96],[384,350,371,492,27,-9,-99],[387,350,367,491,37,-2,-94],[385,350,364,490,41,4,-79],[378,350,360,489,40,7,-58],[367,349,356,487,35,9,-34],[355,347,353,485,27,8,-8],[345,344,352,483,18,6,17],[340,340,353,480,10,4,39],[338,337,356,478,3,3,57],[341,334,360,476,-3,2,71],[346,331,366,473,-8,2,81],[351,328,371,472,-12,1,89],[357,327,376,470,-16,1,94],[361,326,380,469,-19,1,97],[366,326,384,468,-22,0,99],[370,327,388,468,-24,0,100]],[[370,268,388,409,-24,0,100],[387,268,392,409,-19,7,100],[404,270,397,411,-12,14,97],[422,274,401,413,-4,21,93],[439,280,404,416,4,28,86],[455,288,407,419,13,35,78],[469,297,408,423,23,43,68],[482,308,408,427,34,50,56],[493,320,407,431,44,57,43],[500,332,404,434,55,65,28],[505,343,400,436,66,72,13],[508,353,394,437,77,79,-3],[508,361,388,435,88,85,-19],[507,367,381,432,99,92,-35],[505,370,374,427,110,98,-50],[502,371,368,420,120,105,-64],[500,371,363,411,132,112,-76],[498,370,359,401,143,119,-86],[498,369,356,390,156,127,-93],[498,369,355,379,169,136,-96],[499,372,356,369,182,146,-96],[499,376,358,360,196,157,-92],[499,384,361,352,211,170,-84],[498,394,364,346,224,184,-73],[495,406,368,343,237,200,-58],[489,420,372,341,249,216,-41],[481,435,375,341,260,233,-21],[470,450,377,342,269,249,0],[458,463,378,344,276,265,22],[444,474,379,346,282,279,43],[430,482,379,348,286,292,62],[417,488,379,350,289,303,78],[404,492,378,351,290,314,90],[392,494,378,351,292,-306,97],[380,494,378,351,295,-298,99],[368,493,379,351,299,-290,96],[356,491,380,350,305,-283,88],[343,486,382,349,-314,-276,76],[330,479,385,348,-302,-267,59],[316,470,388,347,-287,-258,40],[303,458,392,347,-271,-248,19],[292,443,397,348,-252,-237,-3],[283,426,401,349,-233,-225,-25],[277,409,407,352,-213,-213,-45],[274,393,412,357,-193,-200,-62],[274,379,416,363,-173,-188,-77],[277,367,419,371,-155,-175,-88],[280,360,421,380,-138,-163,-96],[282,355,421,390,-123,-151,-99],[284,353,419,400,-110,-141,-99],[285,353,415,410,-98,-130,-94],[284,353,409,419,-88,-121,-87],[281,353,403,426,-79,-111,-76],[278,352,396,431,-72,-103,-64],[275,350,388,435,-65,-94,-49],[272,346,382,437,-60,-86,-33],[271,340,376,437,-56,-78,-17],[271,333,371,435,-52,-71,0],[273,325,368,433,-49,-63,16],[277,317,366,430,-47,-56,32],[283,308,366,426,-45,-49,46],[291,300,366,423,-43,-41,59],[300,292,368,419,-41,-34,71],[312,285,371,416,-39,-27,81],[324,278,374,413,-37,-20,88],[339,273,378,411,-33,-14,94],[354,270,383,410,-29,-7,98],[370,268,388,409,-24,0,100]]];

function setupPerchLayout(){
 const mode=new URLSearchParams(location.search).get('tomato');
 const receiver=preview&&mode==='face',demo=preview&&mode==='demo';
 // Inset the FORT perch for mobile cropping, keeping its feet at the same height.
 const compact=mode==='fort'||(!preview&&mode!=='fullscreen'&&Math.abs(innerWidth/innerHeight-9/16)<.015);
 const full=compact||demo||receiver||location.hash==='#face'||mode==='portrait';
 if(receiver||full){
  const style=document.createElement('style');
  style.textContent=receiver?'body>*{visibility:hidden!important}':
   compact?'#scene{position:absolute!important;left:7.8%!important;top:20%!important;width:43vw!important;height:43vw!important}':
   '#scene{position:absolute!important;left:9.5%!important;top:22%!important;width:28.5vw!important;height:28.5vw!important}';
  document.head.append(style);
  if(!receiver)bird.resize()
 }
}

// Store each room's high water mark separately so a reload, reconnect or
// repeated poll never credits a streak twice. The first poll baselines old gifts.
function birthdayCount(saved,goal){
 const room='room:'+String(goal.room||'');
 const state=saved||{total:0,rooms:{}};
 if(!goal.room||!Number.isSafeInteger(goal.total)||goal.total<0)return state;
 const previous=state.rooms[room]??(saved?0:goal.total);
 state.total=Math.min(5000,state.total+Math.max(0,goal.total-previous));
 state.rooms[room]=Math.max(previous,goal.total);
 return state
}
function syncPopcorn(b,goal,sync){
 if(!goal||!Number.isSafeInteger(goal.total)||goal.total<0)return;
 const demo=location.pathname==='/preview';
 const key='bigred.birthday.10.v1';
 let saved=b.birthdayState;
 if(!demo){
  try{
   const stored=JSON.parse(localStorage.getItem(key));
   if(stored?.rooms&&Number.isSafeInteger(stored.total)&&stored.total>=0&&stored.total<=5000&&(!saved||stored.total>=saved.total))saved=stored
  }catch{}
 }
 const before=JSON.stringify(saved);
 const state=b.birthdayState=demo?{total:Math.min(5000,goal.total),rooms:{}}:birthdayCount(saved,goal);
 const save=()=>{if(!demo)try{localStorage.setItem(key,JSON.stringify(state))}catch{}};
 if(before!==JSON.stringify(state))save();
 b.popPending=0;
 const total=state.total;
 if(state.played){
  if(!b.tenParty&&b.age===9){b.birthdayGrown=true;changeAge(10);b.start('watch')}
  b.popGoal=null;return
 }
 if(b.age!==9||b.tenParty){b.popGoal=null;return}
 const old=b.popGoal;
 if(!old||old.total!==total){
  b.popGoal={total,add:old&&!sync?total-old.total:0,at:b.clock,until:b.clock+2};
  b.lastFrame=''
 }
 if(total===5000&&!b.birthdayTimer){
  b.birthdayTimer=setTimeout(()=>{
   b.birthdayTimer=null;
   if(b.age!==9||b.tenParty||b.birthdayState.total!==5000||b.birthdayState.played)return;
   b.popGoal=null;b.birthdayGrown=true;b.newYear=false;
   b.enqueue('grow',10);
   if(b.tenParty){b.birthdayState.played=true;if(!demo)try{localStorage.setItem(key,JSON.stringify(b.birthdayState))}catch{}}
  },1900)
 }
}

function paintPopGoal(b){
 if(b.age!==9||b.tenParty||!b.popGoal)return;
 const p=b.popGoal,t=b.clock-p.at,lit=Math.floor(p.total/500);
 if(!['walk','watch'].includes(b.action)&&p.total<5000)return;
 const g=b.screen,{width:w,height:h}=b.canvas,size=Math.min(w,h);
 g.save();g.globalCompositeOperation='source-over';
 g.translate((w-size)/2,h-size);g.scale(size/320,size/320);
 const fill=(x,y,w,h,r,c)=>{g.fillStyle=c;g.beginPath();g.roundRect(x,y,w,h,r);g.fill()};
 const oval=(x,y,w,h,c)=>{g.fillStyle=c;g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fill()};
 const grad=(x,y,X,Y,...cs)=>{const a=g.createLinearGradient(x,y,X,Y);cs.forEach((c,i)=>a.addColorStop(i/(cs.length-1),c));return a};
 const gold=grad(217,0,312,0,'#ac5b22','#fff7b5','#ffbc43','#fff4b6','#be641c');
 const icing=grad(220,0,310,0,'#da7996','#fff3da','#fffbe9','#ffbbad');
 const jam=grad(219,0,310,0,'#8f164d','#ff517f','#fd335d','#a60d45');
 g.save();g.translate(-4,0);
 oval(265,276,49,7,'#431638');oval(265,274,49,6,gold);oval(265,272,45,5,'#ffe2c3');
 fill(221,237,88,36,8,'#551433');fill(223,238,84,34,7,jam);
 oval(265,268,42,7,jam);
 for(const y of [249,260]){
  g.strokeStyle='#ffd586';g.lineWidth=3;g.beginPath();g.ellipse(265,y,41,6,0,0,Math.PI);g.stroke()
 }
 for(let i=0;i<9;i++)fill(222+i*9.6,236,9,11+Math.sin(i*4)*4,4,icing);
 oval(265,236,45,10,'#762047');oval(265,235,44,9,icing);
 for(let i=0;i<13;i++)oval(226+i*6.5,238+5*Math.sin(i*Math.PI/12),2,1.7,i%2?'#fb4277':'#ffa42b');
 for(let i=0;i<10;i++){
  const x=229+i*8,y=234+(i%2)*4-19;
  const c=['#ff487c','#35c5dd','#af75ff','#ff8d29','#58dbc8'][i%5];
  fill(x-3.4,y-1,6.8,21,2,'#462041');fill(x-2.5,y,5,19,1.6,c);
  for(let k=0;k<3;k++){g.strokeStyle='#fff7db';g.lineWidth=1.6;g.beginPath();g.moveTo(x-2,y+5+k*5);g.lineTo(x+2,y+2+k*5);g.stroke()}
  fill(x-.8,y-4,1.6,5,1,'#401629');
  if(i<lit){
   g.save();g.translate(x,y-4);g.rotate(.12*Math.sin(8*b.clock+i));
   g.shadowColor='#ffac14';g.shadowBlur=4;
   g.beginPath();g.moveTo(0,-11);g.bezierCurveTo(-12,4,10,3,0,-11);g.fillStyle='#ff9617';g.fill();
   oval(0,-4,2.2,3.6,'#fffec0');g.restore()
  }
 }
 g.restore();
 const label=(txt,x,y,sz,width)=>{
  g.font='bold '+sz+'px "Arial Black","Segoe UI",sans-serif';g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
  g.strokeStyle='#32143d';g.lineWidth=sz*.14;g.strokeText(txt,x,y,width);
  g.fillStyle=grad(0,y-sz*.5,0,y+sz*.5,'#fffce4','#ffdf79','#ffb94f');g.fillText(txt,x,y,width)
 };
 fill(7,280,306,39,18,grad(0,280,0,319,'#fffaca','#f7ae3d','#ffe6a9'));
 fill(9,282,302,35,16,grad(0,282,0,317,'#522557','#160d30'));
 label('Super Pops',82,299,23,130);label(p.total.toLocaleString('en-US')+' / 5,000',230,299,23,143);
 for(let i=0;i<10;i++){
  fill(30+26*i,312,24,3,1.5,'#704073');
  const fraction=Math.max(0,Math.min(1,p.total/500-i));
  if(fraction)fill(30+26*i,312,24*fraction,3,1.5,'#ffcf52')
 }
 if(p.add>0&&t<1.8){g.globalAlpha=Math.min(1,(1.8-t)*3);label(lit>Math.floor((p.total-p.add)/500)?lit+' / 10':'+'+p.add,265,187-15*t,22,87)}
 g.restore()
}
function birthdayDemo(){
 if(location.pathname!=='/preview'||new URLSearchParams(location.search).get('candles')!=='10')return;
 bird.newYear=false;bird.nextWave=bird.nextPractice=bird.nextToddlerMove=Infinity;
 document.title='Big Red • 5,000 Super Pops birthday rehearsal';
 document.body.style.background='radial-gradient(ellipse at center,#482652,#100b22 75%)';
 let n=0;
 syncPopcorn(bird,{total:0},true);
 const demo=setInterval(()=>{
  syncPopcorn(bird,{total:++n*500},false);
  if(n===10)clearInterval(demo)
 },1100)
}

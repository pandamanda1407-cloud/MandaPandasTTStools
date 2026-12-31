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
    .replace('yearPlaque(g,t);','if(!window.perchDrop)yearPlaque(g,t);')
    +'\n;window.addEventListener("DOMContentLoaded",'+centralParty.toString()+',{once:true});\n';
  source+='\n'+featherFollow.toString()+'\n';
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

// The server clock is sampled on the existing, authenticated Studio poll.
function centralParty(){
 const demo=preview&&parent===window&&new URLSearchParams(location.search).get('midnight')==='2027';
 if(preview&&!demo)return;
 const target=Date.parse('2027-01-01T00:00:00-06:00');
 let offset=0,active=false,started=false,done=false,wasYear=false,eligible=false;
 let end=target, last=0, seenBefore=false;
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
   window.perchDrop=drop*104;
   if((bird.red?.draw||bird.action==='trendingFigure')&&typeof drawNewYearBall==='function')drawNewYearBall(g,bird.clock);
   if(t>=-10){
    const y=73+drop*104;
    g.beginPath();g.arc(69,y,43,-Math.PI/2,Math.PI*1.5);g.fillStyle='#201136ad';g.fill();
    g.beginPath();g.arc(69,y,42,-Math.PI/2,-Math.PI/2+Math.PI*2*(1-drop));g.strokeStyle='#fff29e';g.lineWidth=2;g.stroke();
    label(s,69,y,65+8*((t+10)%1),74)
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
  }else if(t>12.9)label('HAPPY 10TH BIRTHDAY, BIG RED!',160,304,21,292);
  g.globalAlpha=1
 }
 function tick(){
  const t=(clock()-end)/1000;
  if(t>=32){
   if(!bird.tenParty&&bird.age===9){changeAge(10);bird.start('watch')}
   if(active)bird.newYear=wasYear;
   surface.remove();done=true;return
  }
  if(t>=-12&&eligible&&!bird.midnightReady&&bird.milestone&&typeof prepareRunway==='function'&&typeof redAction==='function'){
   bird.midnightReady=true;
   const next={age:10,milestone:bird.milestone};
   const cake=prepareRunway(next),dance=redAction(next,'dance');
   for(const frame of [cake.image,cake.finale,dance?.image])frame?.decode?.().catch(()=>{});
  }
  if(!active){wasYear=bird.newYear;active=true;document.body.append(surface)}
  if(t<0){seenBefore=true;bird.newYear=true}
  else if(!started){
   started=true;window.perchDrop=0;bird.newYear=false;
   for(const item of bird.queue)if(item.age===9)item.age=10;
   if(eligible&&bird.age===9&&!bird.tenParty&&(seenBefore||t<2)){
    bird.busy=true;bird.start('grow',{age:10});
    bird.queue.unshift({name:'sweeterTogether',count:1,age:10},{name:'dance',count:1,age:10});
   }else if(bird.age===9&&!bird.tenParty){changeAge(10);bird.start('watch')}
   bird.start('fireworks')
  }
  if(t>=14&&!bird.midnightStars){bird.midnightStars=true;bird.start('starFall')}
  if(t>=23&&!bird.midnightFinale){bird.midnightFinale=true;bird.start('fireworks')}
  if(t<-10||performance.now()-last>30){last=performance.now();draw(t)}
  if(t<-11)setTimeout(tick,Math.min(400,Math.max(10,(1-Math.ceil(-t)-t)*1000+3)));
  else requestAnimationFrame(tick)
 }

 if(demo){
  document.title='Big Red • Midnight rehearsal';
  document.body.style.background='radial-gradient(ellipse at center,#482652,#100b22 75%)';
  eligible=true;end=clock()+15000;requestAnimationFrame(tick);return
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
 calibrate();
 const enqueue=bird.enqueue?.bind(bird);
 bird.enqueue=function(name,age,...args){
  if(name==='grow'&&age===10&&(started||done)&&(this.age===10||this.tenParty))return;
  return enqueue(name,age,...args)
 };
 const oldSet=bird.setAge.bind(bird),oldStart=bird.start.bind(bird);
 bird.setAge=function(age){oldSet(age===9&&(started||done)?10:age)};
 bird.start=function(name,opts={}){
  if(this.tenParty&&name==='watch'&&this.t<this.end-.15&&this.busy===false){this.busy=true;return}
  if((started||done)&&opts.age===9)opts.age=10;
  return oldStart(name,opts)
 };
 function ready(){
  if(!bird.age)return setTimeout(ready,100);
  eligible=bird.age===9;
  if(bird.age>=9)tick()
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

'use strict';
const API='https://manda-sabotage-events.pandamanda1407.chatgpt.site/v1/';
const titles={flash:'Flashbang',glass:'Screen Shatter',water:'Underwater Takeover',boba:'Boba Attack'};
const duration={flash:7,glass:5,water:15,boba:8}, defaultVol={flash:35,glass:55,water:65,boba:65};
const key=location.hash.slice(1);
const kinds=Object.keys(titles);
window.fx={};
fx.flash=(ctx,t,w,h)=>{
  // One continuous exposure. The periphery recovers first.
  const x=Math.max(0,(t-.85)/(duration.flash-.85));
  const bloom=Math.pow(1-Math.min(x,1),1.42)*(1+.46*x);
  if(!bloom)return;
  const g=ctx.createRadialGradient(w*.52,h*.455,0,w*.52,h*.455,Math.hypot(w*.56,h*.56));
  g.addColorStop(0,'rgba(255,255,255,'+Math.min(.988,bloom*(1.04+.18*x))+')');
  g.addColorStop(.56,'rgba(255,254,249,'+Math.min(.98,bloom)+')');
  g.addColorStop(1,'rgba(229,240,255,'+bloom*(.89-.22*x)+')');
  ctx.fillStyle=g;ctx.fillRect(0,0,w,h)
};
async function sync(op,params){
 const ctrl=new AbortController(), timer=setTimeout(()=>ctrl.abort(),7200);
 try{
   const r=await fetch(API+op,{method:'POST',body:JSON.stringify({key,...params}),credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:ctrl.signal});
   const data=await r.json();
   if(!r.ok)throw new Error(data.error||'Connection unavailable.');
   return data;
 }finally{clearTimeout(timer)}
}
const effectSound=k=>k+'.mp3'+((k==='boba'||k==='flash')?'?v=swat7':'');
function createPlayer(canvas,onSound,onEnd){
 const ctx=canvas.getContext('2d',{alpha:true}), images={}, sounds={};
 let frame=0,playing='',session=0;
 // A separate download keeps the other effects ready even on a slow source.
 const puffer=new Image();puffer.onload=()=>{images['puffer.webp']=puffer};puffer.src='puffer.webp?v=blue1';
 const preload=Promise.all(['boba.webp','boba-lift.webp','boba-face.webp','water.webp','water-light.webp'].map(name=>new Promise((ok,fail)=>{
    const pic=new Image();pic.onload=()=>{images[name]=pic;ok()};pic.onerror=fail;pic.src=name+(name.startsWith('boba')?'?v=swat7':'')
 }))).then(()=>{fx.glass.prepare()});
 for(const k of kinds){
    const a=new Audio();a.preload='auto';a.src=effectSound(k);sounds[k]=a;
 }
 const clear=()=>ctx.clearRect(0,0,canvas.width,canvas.height)
 const stop=()=>{
    ++session;cancelAnimationFrame(frame);clear();
    if(playing){const a=sounds[playing];a.pause();a.currentTime=0}
    playing=''
 }
 function play(k,volume){
   stop();
   const stamp=session, start=performance.now(),a=sounds[k];
   playing=k;a.volume=volume/100;a.currentTime=0;
   if(volume>0)a.play().then(()=>{if(stamp===session)onSound('ok')}).catch(e=>{
    if(stamp===session&&e.name!=='AbortError')onSound(e.name==='NotAllowedError'?'blocked':'error')
   })
   function loop(now){
    if(session!==stamp)return;
    const t=Math.max(0,(now-start)/1000);
    if(t>=duration[k]){stop();onEnd?.();return}
    clear();ctx.save();
    try{fx[k](ctx,t,canvas.width,canvas.height,images)}finally{ctx.restore()}
    frame=requestAnimationFrame(loop)
   }
   loop(start);
 }
 return {preload,play,stop,volume:(k,v)=>{if(playing===k)sounds[k].volume=v/100}}
}

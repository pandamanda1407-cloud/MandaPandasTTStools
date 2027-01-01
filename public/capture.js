'use strict';
const surface=document.querySelector('canvas');
const client=Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
let audio='unknown',beat=0,seen=0,playing=0,backoff=0,ends=0,retired=false;
const report=s=>{audio=s;beat=0};
const player=createPlayer(surface,report,()=>playing=0);
// Test the actual media permission without making an audible sound. A normal
// user gesture can re-check permissions if the first attempt was denied.
function checkAudio(){
 if(audio==='ok'||playing||retired)return;
 const test=new Audio('permission.wav');
 test.play().then(()=>{if(!playing)report('ok')}).catch(err=>{
   if(!playing&&err.name==='NotAllowedError')report('blocked')
 })
}
document.addEventListener('pointerdown',checkAudio,true);
document.addEventListener('keydown',checkAudio,true);
document.addEventListener('visibilitychange',()=>{beat=0});
window.addEventListener('pagehide',()=>{
 retired=true;
 player.stop();
 if(key)navigator.sendBeacon(API+'screen',JSON.stringify({key,client,command:'leave'}))
});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
async function receive(){
 if(retired)return;
 try{
  const tell=performance.now()-beat>5000||!beat;
  const previousAudio=audio;
  const info=await sync('screen',{client,...(tell?{beat:audio,visible:!document.hidden}:{})});
  if(retired)return;
  if(tell&&previousAudio===audio)beat=performance.now();
  const job=info.queue.find(j=>j.start<=info.now);
  if(playing&&!info.queue.some(j=>j.id===playing)&&!job&&performance.now()<ends-1150){
    player.stop();playing=0
  }
  if(job&&job.id>seen){
    seen=job.id;
    if(info.now-job.start<2500){
      playing=job.id;ends=performance.now()+duration[job.kind]*1000;
      player.play(job.kind,info.emit===false?0:info.settings[job.kind]?.volume??defaultVol[job.kind])
    }
  }
  if(playing&&job)player.volume(job.kind,info.emit===false?0:info.settings[job.kind]?.volume??defaultVol[job.kind]);
  backoff=0;
  document.title='Screen Sabotage • '+(job?titles[job.kind]:'Ready');
 }catch{backoff=Math.min(8000,backoff*1.6+900);document.title='Screen Sabotage • Reconnecting'}
 setTimeout(receive,backoff||520)
}
if(key){
 checkAudio();
 player.preload.then(receive).catch(()=>setTimeout(()=>location.reload(),12000))
}else document.title='Screen Sabotage • Use the full Studio link';

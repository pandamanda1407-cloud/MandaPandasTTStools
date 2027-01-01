'use strict';
const surface=document.querySelector('canvas');
let audio='unknown',beat=0,seen=0,playing=0,backoff=0;
const player=createPlayer(surface,s=>{audio=s;beat=0},()=>playing=0);
async function receive(){
 try{
  const tell=performance.now()-beat>6000||!beat;
  const info=await sync('screen',tell?{beat:audio}:{});
  if(tell)beat=performance.now();
  const job=info.queue.find(j=>j.start<=info.now);
  if(playing&&!info.queue.some(j=>j.id===playing)&&!job){
    // A cleared queue may be a stop command or the tail of a normal full-length effect.
    if(performance.now()<ends-1150){player.stop();playing=0}
  }
  if(job&&job.id>seen){
    seen=job.id;
    if(info.now-job.start<2500){
      playing=job.id;ends=performance.now()+duration[job.kind]*1000;
      player.play(job.kind,info.settings[job.kind]?.volume??defaultVol[job.kind]);
    }
  }
  if(playing&&job)player.volume(job.kind,info.settings[job.kind]?.volume??defaultVol[job.kind]);
  backoff=0;
  document.title='Screen Sabotage • '+(job?titles[job.kind]:'Ready');
 }catch{backoff=Math.min(8000,backoff*1.6+900);document.title='Screen Sabotage • Reconnecting'}
 setTimeout(receive,backoff||520)
}
let ends=0;
if(key)player.preload.then(receive).catch(()=>setTimeout(()=>location.reload(),12000));
else document.title='Screen Sabotage • Use the full Studio link';

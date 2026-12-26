// One sound source per LIVE board. The host only plays explicit private tests.
function makeWheelSound(){
 let context,buffer,active,sources=[],audioStart
 const bytes=fetch('/wheel.wav').then(r=>r.ok?r.arrayBuffer():null).catch(()=>null)
 function enable(){
   try{
     if(!context){
       context=new AudioContext({latencyHint:'interactive'})
       buffer=bytes.then(b=>b&&context.decodeAudioData(b)).catch(()=>null)
     }
     if(context.state!=='running')context.resume().catch(()=>{})
   }catch{}
 }
 function stop(){
   for(const node of sources)try{node.stop()}catch{}
   sources=[];active=null
 }
 async function sync(spin,now){
   if(!spin){if(active)stop();return}
   if(active===spin.id)return
   stop()
   active=spin.id
   if(spin.landed||now-spin.start>=spin.duration)return
   audioStart=performance.now()-(now-spin.start)
   enable()
   if(!context)return
   const sample=await buffer
   if(!sample||active!==spin.id)return
   if(context.state!=='running'){
     const playWhenReady=()=>{
       if(context.state!=='running')return
       context.removeEventListener('statechange',playWhenReady)
       if(active===spin.id)schedule(spin,sample)
     }
     context.addEventListener('statechange',playWhenReady)
   }else schedule(spin,sample)
 }
 function schedule(spin,sample){
   const elapsed=(performance.now()-audioStart)/1000,duration=spin.duration/1000
   if(elapsed>=duration)return
   const base=context.currentTime-elapsed
   function cue(at,from,len,volume,speed=1){
     if(at<elapsed-.012)return
     const src=context.createBufferSource(),gain=context.createGain()
     src.buffer=sample;src.playbackRate.value=speed;gain.gain.value=volume
     src.connect(gain).connect(context.destination)
     src.start(Math.max(context.currentTime,base+at),from,len)
     sources.push(src)
   }
   // Invert the strip's easing curve at each half-box boundary.
   const distance=Math.max(20,spin.slots.length+2)
   let last=-1
   for(let k=0;k<distance;k++){
     const remaining=1-(k+.5)/distance
     const t=remaining>.5?(1-remaining)/2:1-.75*Math.cbrt(2*remaining)
     if(duration*t-last<.038)continue
     last=duration*t
     cue(last,0,.055,.60+.30*t,1.12-.24*t+(k%2)*.07)
   }
   const coal=spin.slots[spin.index].coal
   cue(duration-.025,0,.055,.92,.78)
   if(coal)cue(duration,.10,.35,.90)
   else cue(duration,.50,.55,.85)
 }
 return {sync,enable}
}

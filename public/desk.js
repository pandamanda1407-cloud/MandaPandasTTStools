'use strict';
const $=s=>document.querySelector(s);
const paths={
 monitor:'M3 4h18v13H3z M8 21h8m-4-4v4',stop:'M5 5h14v14H5z',
 close:'M6 6l12 12M6 18 18 6',repeat:'M3 12a9 9 0 1 0 3-6L3 9 M3 3v6h6',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l3 2',
 play:'M6 4.5v15L19 12z', send:'M8 8a5.6 5.6 0 0 0 0 8 M16 8a5.6 5.6 0 0 1 0 8 M5 5a10 10 0 0 0 0 14 M19 5a10 10 0 0 1 0 14 M13.5 12a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
 gift:'M2.5 8h19v4h-19z M4.5 12v9h15v-9 M12 8v13 M12 8C11-2 0 4 7 8h5c1-10 12-4 5 0z',
 link:'M10 14a4.7 4.7 0 0 0 6.7 0l3.1-3.1a4.7 4.7 0 1 0-6.7-6.7L11 6.3M14 10a4.7 4.7 0 0 0-6.7 0l-3.1 3.1a4.7 4.7 0 1 0 6.7 6.7l2.1-2.1',
 edit:'M4 16 16.6 3.4a2 2 0 0 1 2.8 0l1.2 1.2a2 2 0 0 1 0 2.8L8 20l-5 1 1-5z M14.5 5.5l4 4',
 copy:'M9 9h12v12H9z M15 6V3H3v12h3',
 shield:'M12 2 4 5v6c0 5 3 8 8 11 5-3 8-6 8-11V5z M8.5 12l2.5 2.5 4.5-5',
 volume:'M3 9h4l5-5v16l-5-5H3z M15.5 8.5a5 5 0 0 1 0 7 M18.5 5a10 10 0 0 1 0 14',
 mute:'M3 9h4l5-5v16l-5-5H3z M16 9l6 6m-6 0 6-6'
};
const icon=name=>'<svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="1.8" fill="'+(name==='stop'?'currentColor':'none')+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
let state,priv,editKind,previewKind,toastTimer,preloaded=false,rev=0;
const msg=$('#message');
function say(s){
 clearTimeout(toastTimer);(document.querySelector('dialog[open]')||document.body).append(msg);
 msg.textContent=s;msg.hidden=false;toastTimer=setTimeout(()=>msg.hidden=true,2700);
}
function warn(s=''){$('#notice').textContent=s;$('#notice').hidden=!s}
const modal=id=>{msg.hidden=true;$(id).showModal()}
for(const d of document.querySelectorAll('dialog')){
 d.addEventListener('close',()=>{if(msg.parentNode===d){msg.hidden=true;document.body.append(msg)}})
 d.addEventListener('click',e=>{const r=d.getBoundingClientRect();if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close()})
}
const player=createPlayer($('#sample canvas'),s=>{
 if(s!=='ok')$('#note').textContent='Audio unavailable'
},()=>$('#note').textContent='Preview ended');
player.preload.then(()=>preloaded=true).catch(()=>warn('Preview files could not load. Refresh this page.'));
const cards={},volumes={...defaultVol},stored={},dirty={};
const studio=()=>priv?location.origin+'/studio.html#'+priv.screen:'';
const hook=k=>priv?API+'gift/'+k+'/'+priv.keys[k]:'';
async function copy(str,name,field){
 if(!str){say('Open your private dashboard link to connect.');return}
 try{await navigator.clipboard.writeText(str);say(name+' copied')}
 catch{
   if(!field)return false;
   field.focus();field.select();
   say(document.execCommand('copy')?name+' copied':'Select the link and copy it.')
 }
}
const owner=()=>{if(priv)return true;say(key?'Waiting for the connection.':'Use your private dashboard link.');return false};
function showGift(k){
 if(!owner())return;editKind=k;
 $('#assignTitle').textContent=titles[k];$('#gift').value=state.settings[k]?.gift||'';
 $('#hookURL').value=hook(k);$('#audioDownload').href=effectSound(k);modal('#assign')
}
function showPreview(k){
 if(!preloaded){say('Loading preview. Try again in a moment.');return}
 previewKind=k;$('#previewTitle').textContent=titles[k];
 if(!$('#preview').open)modal('#preview');
 $('#note').textContent='Sample scene';player.play(k,volumes[k])
}
$('#preview').onclose=()=>{player.stop();previewKind=''}
$('#replay').onclick=()=>showPreview(previewKind)
function displayVolume(k,v){
 const r=cards[k];volumes[k]=v;
 r.input.value=v;r.input.style.setProperty('--value',v+'%');
 r.out.textContent=v+'%';r.speaker.innerHTML=icon(v?'volume':'mute');
 r.speaker.setAttribute('aria-label',(v?'Mute ':'Unmute ')+titles[k]);
 if(v)stored[k]=v;
 if(previewKind===k)player.volume(k,v)
}
function setVolume(k,v){
 displayVolume(k,v);
 if(!priv)return;
 const token=dirty[k]=Date.now()+Math.random();
 setTimeout(async()=>{
   if(dirty[k]!==token)return;
   try{await mutate({command:'set',kind:k,volume:v})}
   finally{if(dirty[k]===token)delete dirty[k]}
 },240)
}
kinds.forEach((k,i)=>{
 const el=document.createElement('article'),t=titles[k];
 el.innerHTML='<div class="banner" style="--pos:'+([.28,33.42,66.58,99.72][i])+'%"><h3>'+t+'</h3><span class="duration">'+icon('clock')+duration[k]+' sec</span></div>'+
 '<div class="options"><div class="giftrow"><button class="plain gift" aria-label="Edit '+t+' gift">'+icon('gift')+'<span></span>'+icon('edit')+'</button><button class="plain copy" aria-label="Copy '+t+' webhook">'+icon('link')+'Copy webhook</button></div><div class="receipt" hidden></div>'+
 '<div class="actions"><div class="volume"><button class="plain speaker"></button><input aria-label="'+t+' volume" type="range" min="0" max="100"><output></output></div>'+
 '<button class="preview" aria-label="Preview '+t+'">'+icon('play')+'Preview</button>'+
 '<button class="primary send" aria-label="Send '+t+' live">'+icon('send')+'<span>Send live</span></button></div></div>';
 $('#grid').append(el);
 const q=s=>el.querySelector(s),r=cards[k]={el,receipt:q('.receipt'),input:q('input'),out:q('output'),speaker:q('.speaker'),gift:q('.gift'),send:q('.send')};
 r.input.oninput=()=>setVolume(k,+r.input.value);
 r.speaker.onclick=()=>setVolume(k,volumes[k]?0:stored[k]||defaultVol[k]);
 r.gift.onclick=()=>showGift(k);q('.copy').onclick=async()=>{if(owner()&&await copy(hook(k),t+' webhook')===false)showGift(k)};
 q('.preview').onclick=()=>showPreview(k);
 r.send.onclick=()=>{
   if(!owner())return;
   if(!state.connected){modal('#settings');return}
   if(k==='flash'){modal('#confirmFlash');return}
   send(k)
 };
});
$('#setup').onclick=()=>modal('#settings');
$('#copyStudio').onclick=()=>copy(studio(),'Studio link',$('#studioURL'));
$('#copyHook').onclick=()=>copy(hook(editKind),'Webhook',$('#hookURL'));
$('#back').onclick=()=>$('#confirmFlash').close();
$('#confirm').onclick=()=>{$('#confirmFlash').close();send('flash')};
$('#edit').onsubmit=async e=>{
 e.preventDefault();if(!owner())return;
 if(await mutate({command:'set',kind:editKind,gift:$('#gift').value.trim()})){
   $('#assign').close();say('Gift label saved. Link it in TikOps.')
 }
};
$('#halt').onclick=async()=>{if(owner()&&await mutate({command:'stop'}))say('Effects stopped. Queue cleared.')};
const fallback={ctx:null,clips:{},on:false,last:0,source:null};
function stopFallback(){
  if(fallback.source){try{fallback.source.stop()}catch{}}
  fallback.source=null
}
function backupState(s){
  const list=s.audioSources||[];
  const host=s.audioHost==='studio'?'Studio':s.audioHost==='mobile'?'Mobile browser':'Browser';
  const info=$('#sourceInfo');
  const audioHelp=s.sound==='ok'?' accepted audio playback.':s.sound==='unknown'?' is waiting for an audio check.':s.sound==='error'?' could not load audio.':' blocked playback.';
  const extra=list.length>1?' Other copies stay silent.':'';
  info.textContent=s.connected?host+audioHelp+extra:'Waiting for a Studio source.';
  if(s.refreshNeeded)info.textContent+=' Refresh your existing source once for the new animation and timing.';
  const blocked=s.connected&&(s.sound==='blocked'||s.sound==='error');
  $('#backup').hidden=!blocked;
  if(!blocked){if(fallback.on)stopFallback();fallback.on=false;return}
  const btn=$('#useBackup');
  btn.textContent=fallback.on?'Turn off backup':'Play sound here';
  $('#reason').textContent=fallback.on?'Backup audio is on. Keep this tab open on your streaming PC and include its audio in your mix.':s.sound==='error'?'The source could not load the sound. Refresh the source or play audio here.':'A source blocked automatic sound. Click inside the source once or play sound here on your streaming PC.';
  const job=s.queue.find(j=>j.start<=s.now);
  if(!fallback.on||!job){if(!s.queue.length)stopFallback();return}
  const k=job.kind;
  if(fallback.last!==job.id){
    stopFallback();fallback.last=job.id;
    if(s.now-job.start>2500||!fallback.clips[k])return;
    const ctx=fallback.ctx,source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=fallback.clips[k];gain.gain.value=volumes[k]/100;
    source.connect(gain).connect(ctx.destination);fallback.source=source;fallback.gain=gain;
    source.start()
  }
  if(fallback.source)fallback.gain.gain.value=volumes[k]/100
}
$('#useBackup').onclick=async()=>{
 if(fallback.on){stopFallback();fallback.on=false;backupState(state);return}
 try{
  $('#useBackup').disabled=true;
  const ctx=fallback.ctx||new AudioContext();fallback.ctx=ctx;
  await ctx.resume();
  await Promise.all(kinds.map(async k=>{
    if(!fallback.clips[k])fallback.clips[k]=await ctx.decodeAudioData(await (await fetch(effectSound(k))).arrayBuffer());
  }))
  fallback.on=true;fallback.last=state.queue[0]?.id||0;backupState(state);
  say('Backup audio starts with the next effect.')
 }catch{say('Audio unavailable. Download the sound from the gift settings.')}
 finally{$('#useBackup').disabled=false}
};

function render(s){
 state=s;
 if(s.screen){priv={screen:s.screen,keys:s.keys};$('#studioURL').value=studio()}
 const live=s.connected;
 $('#state').textContent=live?'Studio connected':key?'Studio offline':'Preview only';
 $('#status').className=live?'on':'';
 $('#halt').classList.toggle('busy',!!s.queue.length);
 const active=s.queue.find(j=>j.start<=s.now);
 $('#now').textContent=(active?titles[active.kind]+' playing':'')+(s.queue.length>1?' · '+(s.queue.length-1)+' queued':'');
 for(const k of kinds){
   const r=cards[k],gift=s.settings[k]?.gift??(k==='water'?'Glowing Jellyfish':'');
   const received=s.receipts?.[k];
   r.receipt.hidden=!received;
   if(received){
     const when=new Date(received);
     const today=new Date(s.now).toDateString()===when.toDateString();
     r.receipt.textContent='Webhook received '+(today?'':when.toLocaleDateString()+' ')+when.toLocaleTimeString([], {hour:'numeric',minute:'2-digit',second:'2-digit'});
   }
   r.gift.querySelector('span').textContent=gift||'Assign gift';r.gift.title=gift||'Assign gift';r.gift.classList.toggle('chosen',!!gift);
   if(!dirty[k]&&r.input!==document.activeElement)displayVolume(k,s.settings[k]?.volume??defaultVol[k]);
   const lock=k==='flash'&&(s.cool>0||s.queue.length>0);
   r.send.disabled=!!lock;r.send.querySelector('span').textContent=lock?s.cool>0?Math.ceil(s.cool/1000)+'s wait':'Busy':'Send live';
   r.el.classList.toggle('active',active?.kind===k);
 }
 backupState(s);
 if(priv)warn(s.refreshNeeded?'Refresh your existing Studio source once to load the new Boba and 7-second Flashbang. Your link stays the same.':'')
}
let serial=0;
async function mutate(data){
 let n=++serial;
 try{
   const s=await sync('desk',data);
   if(n>rev){render(s);rev=n}
   return true
 }catch(err){say(err.message||'Unable to save changes.');return false}
}
async function send(k){
 try{const r=await sync('desk',{command:'send',kind:k});say(titles[k]+(r.queued?' queued':' sent'));await mutate({command:'read'})}
 catch(err){say(err.message||'Could not send the effect.')}
}
async function poll(){
 const n=++serial;
 try{
  const s=await sync('desk',{command:priv?'read':'init'});
  if(n>rev){render(s);rev=n}
 }catch(e){
   if(n>rev){$('#status').className='lost';$('#state').textContent='Reconnecting';warn('Connection unavailable. Check your private dashboard link. Previews still work here.')}
 }
 setTimeout(poll,fallback.on?520:document.hidden?4400:state?.queue.length||state?.cool?800:2000)
}
render({settings:{},queue:[],connected:false});
if(key){$('#state').textContent='Connecting';poll()}
else warn('Preview mode. Open your private dashboard link to manage gifts and send effects live.')
window.addEventListener('hashchange',()=>location.reload());

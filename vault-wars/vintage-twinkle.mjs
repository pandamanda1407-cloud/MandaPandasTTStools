import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {TikTokLiveConnection,WebcastEvent,ControlEvent} from 'tiktok-live-connector';
const site=new URL(process.env.TREE_SITE).origin,secret=process.env.TREE_RELAY_SECRET;
if(!secret)throw new Error('Missing relay configuration');
const overlayPage="<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"referrer\" content=\"no-referrer\"><title>Vintage Twinkle · Stream overlay</title><style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;background:transparent;overflow:hidden}vintage-tree{display:block;width:100%;height:100%}vintage-tree[hidden]{display:none}</style><vintage-tree hidden train-audio role=\"img\" aria-label=\"Christmas gift goal tree\"></vintage-tree><script type=\"module\" src=\"/tree.js?v=50\"></script><script>\nconst token=location.hash.slice(1),tree=document.querySelector('vintage-tree');let last=0;\nasync function refresh(){let delay=2500;try{\n const r=await fetch('/api/view',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(9000)});\n if(r.status===404||r.status===403){last=0;tree.hidden=true;return}if(!r.ok)throw Error();\n const s=await r.json();if(!s.goal)throw Error();tree.setAttribute('ornaments',JSON.stringify(s.ornaments||[]));tree.setAttribute('star-look',JSON.stringify(s.starLook||{}));tree.setAttribute('star-name',s.starName||'');tree.toggleAttribute('star-leader',!!s.starHasLeader);tree.setAttribute('frame-layout',JSON.stringify(s.frameLayout||{}));tree.toggleAttribute('snow-enabled',!!s.snow);tree.setAttribute('snow-start',s.snow?s.completedAt||0:0);tree.setAttribute('snow-until',s.renewAt||0);if(s.showCounter&&s.counterText)tree.setAttribute('counter-text',s.counterText);else tree.removeAttribute('counter-text');tree.setAttribute('tree-size',s.treeSize||'medium');\n tree.setAttribute('counter-font',s.counterFont||'basic');tree.setAttribute('counter-size',s.counterSize||100);tree.setAttribute('counter-color',s.counterColor||'#fff8e8');\n tree.setAttribute('tree-style',s.treeStyle||'vintage');tree.setAttribute('led-mode',s.ledMode||'rainbow');tree.setAttribute('led-color',s.ledColor||'#ab70ff');tree.setAttribute('sections',s.sections);tree.setAttribute('step',Math.min(s.sections,Math.floor(s.count*s.sections/s.goal)));tree.hidden=false;customElements.whenDefined('vintage-tree').then(()=>tree.dispatchEvent(new CustomEvent('twinkle-train-state',{detail:s.trainRide})));last=Date.now();if(s.renewAt>last)delay=Math.min(delay,s.renewAt-last+30)\n}catch{if(Date.now()-last>120000)tree.hidden=true}finally{setTimeout(refresh,delay)}}\nif(/^[a-f0-9]{32}$/.test(token))refresh();\n</script></html>\n";
const feeds=new Map();
let storageReady=false;
async function call(payload){
 const response=await fetch(site+'/api/relay',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+secret},body:JSON.stringify(payload),signal:AbortSignal.timeout(8500)});
 if(!response.ok)throw new Error('Storage temporarily unavailable');
 return response.json();
}
// Wire IDs are strings in the current protocol; "0" means absent.
function wireId(...values){
 for(const v of values){if(v!=null&&String(v).trim()&&String(v)!=='0')return String(v)}
 return '';
}
function nameField(...values){
 for(const value of values)if(typeof value==='string'&&value.trim())return value.trim();
 return '';
}
function giftSender(data,texts){
 const user=data.user||{};
 const senderHandle=nameField(user.uniqueId,user.displayId,data.uniqueId);
 const senderId=wireId(user.userId,user.id,user.idStr,data.userId,user.secUid,data.secUid);
 let displayName=nameField(user.nickname,data.nickname);
 if(!displayName&&(senderId||senderHandle)){
  // Some gift presentations carry a richer copy of the sender, alongside
  // the recipient. Only use a nickname from a matching account.
  for(const text of texts){
   for(const part of text?.pieces||[]){
    const candidate=part.userValue?.user;
    if(!candidate)continue;
    const candidateId=wireId(candidate.userId,candidate.id,candidate.idStr,candidate.secUid);
    const candidateHandle=nameField(candidate.uniqueId,candidate.displayId);
    const sameUser=senderId&&candidateId?candidateId===senderId:
     Boolean(senderHandle&&candidateHandle&&candidateHandle.toLowerCase()===senderHandle.toLowerCase());
    if(sameUser)displayName=nameField(candidate.nickname);
    if(displayName)break;
   }
   if(displayName)break;
  }
 }
 return {senderId,senderHandle,displayName};
}
function giftReceipt(data,roomGifts){
 const gift=data.gift||{},details=data.giftDetails||{};
 const texts=[data.common?.displayText,data.displayTextForAnchor,data.trayDisplayText];
 const piece=texts.flatMap(text=>text?.pieces||[]).find(part=>part.giftValue)?.giftValue;
 const giftId=wireId(data.giftId,gift.id,details.id,piece?.giftId);
 const info=roomGifts.get(giftId)||data.extendedGiftInfo||{};
 const name=gift.name||details.giftName||details.name||info.name||piece?.nameRef?.defaultPattern||'';
 if(!giftId&&!name)return null;
 const {senderId,senderHandle,displayName}=giftSender(data,texts);
 const sender=senderHandle||displayName;
 // Keep the previous receipt key when an in-flight streak crosses a deploy.
 const oldUser=data.user||{};
 const streakSender=wireId(oldUser.userId,oldUser.id,oldUser.secUid,oldUser.uniqueId,oldUser.displayId,oldUser.nickname,senderId,sender);
 const msg=wireId(data.common?.msgId,data.event?.msgId,data.common?.messageId,data.msgId);
 const group=wireId(data.groupId);
 const kind=Number(details.giftType||gift.giftType||details.type||gift.type||info.type||0);
 const repeat=Number(data.repeatCount)||Number(data.comboCount)||1;
 const count=Number.isSafeInteger(repeat)&&repeat>0&&repeat<=1000000?repeat:1;
 const combo=kind===1||gift.combo===true||details.combo===true||info.combo===true||count>1;
 const cumulative=Boolean(combo&&group&&giftId&&streakSender);
 // Without a stable group key only the terminal update is safe for a
 // streakable gift. Never discard an ordinary gift for lacking a username.
 if(kind===1&&!cumulative&&!Number(data.repeatEnd))return null;
 const event=cumulative?'combo:'+streakSender+':'+giftId+':'+group:msg?'gift:'+msg:randomUUID();
 return {event,observedAt:Date.now(),quantity:count,cumulative,giftId,name,sender,senderId,senderHandle,displayName,
  coins:Number(gift.diamondCount||details.diamondCount||info.diamond_count||info.diamondCount||0)};
}
function listen(row){
 let socket,retry,timer,attempt=0,stopped=false,sending=false,status='Connecting',lastStatus='',heartbeat=0;
 const queue=[];
 function later(fn,delay){return setTimeout(fn,delay)}
 async function flush(){
  if(sending||!queue.length||stopped)return;
  sending=true;
  try{
   while(queue.length&&!stopped){
    const head=queue[0];
    if(head.action){
     await call({...head,session:row.session});
     queue.shift();continue;
    }
    const batch=[];
    for(const item of queue){
     if(item.action||item.room!==head.room||batch.length===50)break;
     batch.push(item.event);
    }
    const result=await call({action:'gifts',session:row.session,room:head.room,events:batch});
    if(row.gift==='group:live-fest'){
     const giftIds=[...new Set(batch.map(e=>/^\d+$/.test(e.giftId)?e.giftId:'name-only'))];
     console.info('Fest goal delivery',JSON.stringify({giftIds,updates:batch.length,matched:result.matched??null}));
    }
    queue.splice(0,batch.length);
   }
  }catch{/* A failed request stays at the front for the next timer tick. */}
  finally{sending=false}
 }
 function join(){
  if(stopped)return;
  const conn=new TikTokLiveConnection(row.handle,{processInitialData:false,enableExtendedGiftInfo:false});
  socket=conn;let closed=false,room='';
  const early=[],roomGifts=new Map();
  function drainEarly(){
   for(const item of early)if(room||item.event)queue.push({room,...item});
   early.length=0;
  }
  function registerRoom(data){
   if(room)return;
   const info=data?.roomInfo||conn.roomInfo;
   const ids=[data?.common?.roomId,data?.event?.roomId,data?.roomId,conn.roomId,
    info?.data?.id_str,info?.id_str,info?.data?.id,info?.id];
   for(const id of ids){
    if(typeof id==='number'&&!Number.isSafeInteger(id))continue;
    const value=String(id??'').trim();
    if(!/^[1-9]\d{0,31}$/.test(value))continue;
    room=value;queue.push({action:'room',room});
    drainEarly();return;
   }
  }
  function finishRoom(data){
   if(early.length)registerRoom(data);
   // If this socket ends without any room evidence, preserve goal credits
   // only. Never assign its unidentified gifts to the next socket's star.
   if(early.length)drainEarly();
   void flush();
  }
  const close=()=>{try{Promise.resolve(conn.disconnect()).catch(()=>{})}catch{}};
  const retryOn=message=>{
   if(closed||stopped)return;closed=true;finishRoom();status=message;close();
   retry=later(join,Math.min(90000,5000*(2**Math.min(attempt++,5))));
  };
  conn.on(WebcastEvent.GIFT,data=>{
   if(stopped||closed)return;
   registerRoom(data);
   const event=giftReceipt(data,roomGifts);
   if(event){if(room)queue.push({room,event});else early.push({event})}
   void flush();
  });
  conn.on(WebcastEvent.CHAT,data=>{
   if(stopped||closed||!row.resetSenderId||typeof data.comment!=='string'||data.comment.trim()!=='!reset')return;
   // TikTok IDs exceed JavaScript's safe integer range. Ignore imprecise numbers.
   const numericId=(...parts)=>parts.filter(v=>typeof v!=='number'||Number.isSafeInteger(v))
    .map(v=>String(v??'')).find(v=>/^[1-9]\d{0,31}$/.test(v));
   const senderId=numericId(data.user?.userId,data.user?.idStr,data.user?.id,data.userId);
   const messageId=numericId(data.common?.msgId,data.event?.msgId,data.common?.messageId,data.msgId);
   if(senderId!==row.resetSenderId||!messageId)return;
   registerRoom(data);
   const item={action:'resetCommand',text:'!reset',senderId,messageId};
   if(room)queue.push({room,...item});else early.push(item);
   void flush();
  });
  const roomEvidence=data=>{
   if(room||closed||stopped)return;
   registerRoom(data);void flush();
  };
  conn.on(WebcastEvent.ROOM_USER,roomEvidence);
  conn.on(WebcastEvent.CONTROL_MESSAGE,roomEvidence);
  conn.on(ControlEvent.ERROR,()=>{});
  conn.on(ControlEvent.DISCONNECTED,()=>retryOn('Disconnected · retrying'));
  conn.on(WebcastEvent.STREAM_END,data=>{if(!stopped&&!closed){registerRoom(data);retryOn('Waiting for next LIVE')}});
  conn.connect().then(state=>{
   if(stopped||closed)return close();
   registerRoom(state);
   // An unavailable gift list must never interrupt the LIVE connection.
   if(conn.fetchAvailableGifts)void conn.fetchAvailableGifts().then(list=>{
    if(!closed&&!stopped&&Array.isArray(list))for(const gift of list)roomGifts.set(String(gift.id),gift);
   }).catch(()=>{});
   attempt=0;status='Connected';void flush();
  }).catch(err=>{
   const reason=String(err?.name)+' '+String(err?.message);
   retryOn(/offline|not live|not found/i.test(reason)?'Channel offline · retrying':/rate|sign|quota|api.?key/i.test(reason)?'LIVE provider unavailable · retrying':'Connection unavailable · retrying');
  });
 }
 timer=setInterval(async()=>{
  await flush();if(stopped || (status==='Stream ended'&&queue.length))return;
  if(status!==lastStatus||Date.now()-heartbeat>25000){
   const sent=status;try{await call({action:'status',session:row.session,status:sent});lastStatus=sent;heartbeat=Date.now()}catch{}
  }
 },1700);
 join();
 return {update(next){row=next},stop(){stopped=true;clearTimeout(retry);clearInterval(timer);try{Promise.resolve(socket?.disconnect()).catch(()=>{})}catch{}}};
}
let syncing=false;
async function sync(){
 if(syncing)return;syncing=true;
 try{const rows=await call({action:'list'});storageReady=true;const active=new Set(rows.map(r=>r.session));
  for(const [id,feed] of feeds)if(!active.has(id)){feed.stop();feeds.delete(id)}
  for(const row of rows){
   const feed=feeds.get(row.session);
   if(feed)feed.update(row);else feeds.set(row.session,listen(row));
  }
 }catch{storageReady=false}finally{syncing=false}
}
const allowed=new Map([['/tree.js','/tree.js'],['/tree/ornament-trio.webp','/tree/ornament-trio.webp'],['/train-ride.mp3','/train-ride.mp3'],['/tree/on.webp','/tree/on.webp'],['/tree/off.webp','/tree/off.webp'],['/api/view','/api/view']]);
for(const style of ['storybook','pine','spruce']){
 for(const state of ['off','on']){
  const path='/tree/'+style+'-'+state+'.webp';allowed.set(path,path);
 }
}
for(const name of ['basic','thin','cursive','bold','christmas']){
 const path='/fonts/'+name+'.woff2';allowed.set(path,path);
}
http.createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/overlay'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','Referrer-Policy':'no-referrer'});return res.end(overlayPage)}
  if(path==='/ready'){res.writeHead(storageReady?200:503,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify({ready:storageReady}))}
  if(path==='/health'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end('{"ok":true}')}
  if(path==='/wake'&&req.method==='POST'&&req.headers.authorization==='Bearer '+secret){void sync();res.writeHead(202);return res.end()}
  if(path==='/'){res.writeHead(302,{Location:site+'/'});return res.end()}
  if(req.method!=='GET'||!allowed.has(path)){res.writeHead(404);return res.end()}
  if(path==='/api/view'&&!/^Bearer [a-f0-9]{32}$/.test(req.headers.authorization||'')){res.writeHead(404);return res.end()}
  const target=allowed.get(path);
  const upstream=await fetch(site+target,{headers:path==='/api/view'?{Authorization:req.headers.authorization}:{},redirect:'manual',signal:AbortSignal.timeout(12000)});
  const cache=path==='/api/view'?'no-store':((path.startsWith('/tree/')||path.startsWith('/fonts/'))?'public,max-age=86400':'no-cache');
  res.writeHead(upstream.status,{'Content-Type':upstream.headers.get('content-type')||'text/plain','Cache-Control':cache,'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
  res.end(Buffer.from(await upstream.arrayBuffer()));
 }catch{res.writeHead(503);res.end('Waking up. Please retry.')}
}).listen(Number(process.env.PORT||10000),'0.0.0.0',()=>{console.log('Vintage Twinkle relay ready');void sync()});
setInterval(sync,12000);

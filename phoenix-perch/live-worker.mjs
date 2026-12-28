// The connector runs in its own process so switching channels also cancels an in-flight connection.
import { TikTokLiveConnection } from 'tiktok-live-connector';
import { chatCommand } from './chat-command.mjs';

const channel=process.argv[2];
const client=new TikTokLiveConnection(channel,{processInitialData:false,enableExtendedGiftInfo:false});
const knownBadges=new Map(),catalog=new Map();
const emit=msg=>{if(process.connected)process.send(msg)};
const id=v=>v!=null && String(v)!=='0'?String(v):'';
const levelOf=u=>Number(u?.fansClubInfo?.fansLevel)||Number(u?.fansClub?.data?.level)||
  Number(u?.badgeList?.find(b=>Number(b.sceneType)===10)?.privilegeLogExtra?.level)||0;
const identity=u=>({handle:u?.uniqueId||u?.displayId||'',userId:id(u?.userId)||id(u?.id)});
const room=()=>id(client.roomId);
function badge(user){
  const level=levelOf(user),who=identity(user),key=who.userId||who.handle;
  if(!key||!room()||!Number.isSafeInteger(level)||level<1||level>100||knownBadges.get(key)===level)return;
  if(knownBadges.size>=20000&&!knownBadges.has(key))knownBadges.delete(knownBadges.keys().next().value);
  knownBadges.set(key,level);emit({type:'badge',room:room(),level,...who});
}
client.on('gift',e=>{
  const recipient=String(e.toUser?.uniqueId||e.toUser?.displayId||'').trim().replace(/^@/,'');
  if(recipient&&recipient.toLowerCase()!==channel.toLowerCase())return;
  badge(e.user);
  const details=e.giftDetails||{};
  const giftId=id(e.giftId)||id(e.gift?.id)||id(e.gift?.giftId)||id(details.id)||id(details.giftId)||id(e.extendedGiftInfo?.id);
  const extra=catalog.get(giftId)||e.extendedGiftInfo;
  // Only type 1 sends a separate end-of-streak packet. A combo flag or group
  // ID can also appear on one-shot gifts like Fruit Friends and Chasing the Dream.
  const giftType=[e.gift?.type,e.gift?.giftType,details.type,details.giftType,e.giftType,
    extra?.type,extra?.giftType,e.extendedGiftInfo?.type].map(Number).find(type=>type>0);
  const streak=giftType===1;
  if(streak&&Number(e.repeatEnd)!==1)return;
  const who=identity(e.user);
  const group=id(e.groupId);
  const transaction=streak&&group?'combo/'+(who.userId||who.handle)+'/'+giftId+'/'+group:
    id(e.orderId)||id(e.common?.msgId)||id(e.event?.msgId)||id(e.msgId)||id(e.logId)||(group?'combo/'+(who.userId||who.handle)+'/'+giftId+'/'+group:'');
  const quantity=Number(e.repeatCount??e.comboCount??1);
  // Decoded gift packets use zero for an omitted price; the room catalog has the unit value.
  const packetCoins=Number(e.gift?.diamondCount||details.diamondCount);
  const unitCoins=packetCoins>0?packetCoins:(extra?.diamond_count??extra?.diamondCount);
  const banner=e.gift?.giftPanelBanner?.displayText;
  const catalogBanner=extra?.giftPanelBanner?.displayText??extra?.gift_panel_banner?.display_text;
  const themeText=[e.gift?.describe,extra?.describe,banner?.key,banner?.defaultPattern,
    catalogBanner?.key,catalogBanner?.defaultPattern,catalogBanner?.default_pattern]
    .filter(value=>typeof value==='string').map(value=>value.slice(0,160)).join(' ');
  emit({type:'gift',room:room()||id(e.common?.roomId),giftId,name:[e.gift?.name,e.giftName,details.giftName,details.name,extra?.name,e.extendedGiftInfo?.name]
      .find(value=>typeof value==='string'&&value.trim())?.trim()||'',
    diamonds:unitCoins,themeText,
    count:Number.isSafeInteger(quantity)&&quantity>0?quantity:1,transaction,...who});
});
client.on('chat',e=>{
  badge(e.user);
  const match=chatCommand(e);
  if(!match)return;
  emit({type:'command',...match,room:room()||id(e.common?.roomId),
    messageId:id(e.common?.msgId)||id(e.event?.msgId)||id(e.msgId),...identity(e.user)});
});
for(const type of ['member','like','social'])client.on(type,e=>badge(e.user));
client.on('barrage',e=>{
  if(Number(e.msgType)!==10&&e.scene!=='fans_upgrade')return;
  const user=e.fansLevelParam?.user||e.user||e.content?.pieces?.find(p=>p.userValue?.user)?.userValue?.user;
  const level=Number(e.fansLevelParam?.currentGrade)||levelOf(user)||Number(e.privilegeLogExtra?.level);
  emit({type:'upgrade',room:room(),level,...identity(user),messageId:id(e.common?.msgId)});
});
let finished=false;
function end(message,delay=0){
  if(finished)return;finished=true;
  if(process.connected)process.send({type:'ended',message,delay},()=>process.exit(0));else process.exit(0);
}
client.on('streamEnd',()=>end('Stream ended. Waiting for your next LIVE.',45000));
client.on('disconnected',()=>end('Connection lost. Reconnecting.'));
client.on('error',()=>{}); // connect() rejects on setup errors. The socket emits disconnected on close.
process.on('disconnect',()=>process.exit(0));
try{
  const info=await client.connect();emit({type:'connected',room:id(info.roomId)});
  // Catalog enrichment is optional; a catalog outage must not block listening.
  client.fetchAvailableGifts().then(items=>{
    for(const item of Array.isArray(items)?items:[])catalog.set(String(item.id),item);
    if(catalog.size)emit({type:'catalog',gifts:Array.from(catalog,([id,item])=>({id,name:item.name}))});
  }).catch(()=>{});
}catch(err){
  const text=String(err?.message||'');
  if(err?.reason==='Rate Limited'||/\b429\b|rate limit/i.test(text))end('Connection service rate limit. Waiting to retry.',Math.max(60000,err.retryAfter||0));
  else if(/offline|not live|isn.t online|not currently live/i.test(text))end('Waiting for @'+channel+' to go LIVE.',45000);
  else if(/\b401\b|api key|unauthorized|\b403\b/i.test(text))end('Connection service refused access. Check the optional Euler Stream key.',120000);
  else end('Could not reach this LIVE. Check the @username and connection. Retrying.');
}

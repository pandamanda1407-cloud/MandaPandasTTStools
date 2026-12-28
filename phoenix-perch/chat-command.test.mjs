import test from 'node:test';
import assert from 'node:assert/strict';
import { TikTokLiveConnection } from 'tiktok-live-connector';
import { WebcastChatMessage, UserIdentity, User, UserAttr, BadgeStruct } from 'tiktok-live-proto/v3';
import { chatCommand } from './chat-command.mjs';

test('the installed connector delivers a decoded tomato chat command', async () => {
  const client = new TikTokLiveConnection('testchannel', {processInitialData:false});
  const matches = [];
  client.on('chat', chat => matches.push(chatCommand(chat)?.command==='!tomato'));

  for (const content of ['!tomato', '  !ToMaTo ', 'throw a tomato', '!tomatoes']) {
    const packet = WebcastChatMessage.decode(new Uint8Array());
    packet.content = content;
    const data = WebcastChatMessage.decode(WebcastChatMessage.encode(packet).finish());
    await client.processDecodedData({type: 'WebcastChatMessage', data});
  }
  assert.deepEqual(matches, [true, true, false, false]);
});

test('legacy chat events and missing text', () => {
  assert.deepEqual(chatCommand({comment: '!tomato'}), {command:'!tomato'});
  assert.equal(chatCommand({}), undefined);
});

const packet=(type,fields)=>Object.assign(type.decode(new Uint8Array()),fields);
test('only the sender’s current TikTok moderator status releases Boba',async()=>{
  const client=new TikTokLiveConnection('testchannel',{processInitialData:false});
  const received=[];
  client.on('chat',chat=>received.push(chatCommand(chat)));
  const mod=packet(UserIdentity,{isModeratorOfAnchor:true});
  const badged=sceneType=>packet(BadgeStruct,{sceneType});
  async function send(allowed,user={},userIdentity,content='!freethekitty',extra={}){
    const msg=packet(WebcastChatMessage,{content,user:packet(User,user),userIdentity,...extra});
    const data=WebcastChatMessage.decode(WebcastChatMessage.encode(msg).finish());
    await client.processDecodedData({type:'WebcastChatMessage',data});
    assert.equal(received.length,1);
    assert.deepEqual(received.pop(),allowed?{command:'!freethekitty',isModerator:true}:undefined);
  }
  await send(true,{uniqueId:'sender'},mod,'  !FreeTheKitty ');
  await send(false,{uniqueId:'sender'});
  await send(true,{userAttr:packet(UserAttr,{isAdmin:true})});
  await send(true,{userAttr:packet(UserAttr,{isSuperAdmin:true})});
  await send(true,{badgeList:[badged(10),badged(1)]});
  await send(false,{nickname:'Moderator',badgeList:[4,8,10,12].map(badged)},
    packet(UserIdentity,{isGiftGiverOfAnchor:true,isSubscriberOfAnchor:true}));
  await send(false,{},undefined,'!freethekitty',{atUser:packet(User,{badgeList:[badged(1)]})});
  await send(false,{},mod,'!freethekitty please');
  await send(false,{},mod,'chat !freethekitty');
  assert.equal(chatCommand({comment:'!freethekitty',userIdentity:{isModeratorOfAnchor:'false'}}),undefined);
});

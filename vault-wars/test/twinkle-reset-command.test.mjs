import assert from 'node:assert/strict';
import test from 'node:test';
import {deserializeMessage, WebcastChatMessage, User, CommonMessageData} from 'tiktok-live-connector';
import {readTreeReset} from '../twinkle-reset-command.mjs';

const sender='7000000000000000001', message='7100000000000000002';
function fromWire(content, id=sender, msgId=message) {
  const empty=new Uint8Array();
  const chat={...WebcastChatMessage.decode(empty),content, user:{...User.decode(empty),id},
    common:{...CommonMessageData.decode(empty),msgId,roomId:'1234'}};
  return deserializeMessage('WebcastChatMessage', WebcastChatMessage.encode(chat).finish());
}
const expected={action:'resetCommand',text:'!reset',senderId:sender,messageId:message};

test('the installed connector decodes an eligible LIVE chat message as a reset',()=>{
  assert.deepEqual(readTreeReset(fromWire(' !reset '),sender),expected);
});
test('other messages, other accounts, and missing IDs cannot reset',()=>{
  for(const chat of [fromWire('!reset now'),fromWire('!reset','7000000000000000002'),fromWire('!reset',sender,'0')])
    assert.equal(readTreeReset(chat,sender),null);
  assert.equal(readTreeReset(fromWire('!reset'),''),null);
});
test('older comment-format packets still work and imprecise IDs are ignored',()=>{
  const chat={comment:'!reset',user:{userId:sender},common:{msgId:message}};
  assert.deepEqual(readTreeReset(chat,sender),expected);
  assert.equal(readTreeReset({...chat,user:{userId:Number(sender)}},sender),null);
});

test('either listed account can reset, but a matching display name alone grants no access',()=>{
  const second='7000000000000000002', allowed=[sender,second];
  for(const id of allowed)assert.equal(readTreeReset(fromWire('!reset',id),allowed)?.senderId,id);
  const outsider=fromWire('!reset','7000000000000000003');
  outsider.user.nickname='Caitlin';
  assert.equal(readTreeReset(outsider,allowed),null);
  assert.equal(readTreeReset(fromWire('!reset'),[]),null);
});

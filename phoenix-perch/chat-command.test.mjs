import test from 'node:test';
import assert from 'node:assert/strict';
import { TikTokLiveConnection } from 'tiktok-live-connector';
import { WebcastChatMessage } from 'tiktok-live-proto/v3';
import { isTomatoCommand } from './chat-command.mjs';

test('the installed connector delivers a decoded tomato chat command', async () => {
  const client = new TikTokLiveConnection('testchannel', {processInitialData:false});
  const matches = [];
  client.on('chat', chat => matches.push(isTomatoCommand(chat)));

  for (const content of ['!tomato', '  !ToMaTo ', 'throw a tomato', '!tomatoes']) {
    const packet = WebcastChatMessage.decode(new Uint8Array());
    packet.content = content;
    const data = WebcastChatMessage.decode(WebcastChatMessage.encode(packet).finish());
    await client.processDecodedData({type: 'WebcastChatMessage', data});
  }
  assert.deepEqual(matches, [true, true, false, false]);
});

test('legacy chat events and missing text', () => {
  assert.equal(isTomatoCommand({comment: '!tomato'}), true);
  assert.equal(isTomatoCommand({}), false);
});

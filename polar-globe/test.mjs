import {spawn} from 'node:child_process';import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';import {randomBytes} from 'node:crypto';
const port=18472,key=randomBytes(24).toString('hex'),origin='http://127.0.0.1:'+port;
const child=spawn(process.execPath,['polar-globe/server.mjs'],{env:{...process.env,PORT:String(port),GLOBE_GIFT_KEY:key},stdio:'inherit'});let feed;
try{let health;for(let n=0;n<100;n++){try{health=await (await fetch(origin+'/health')).json();break;}catch{await delay(50);}}assert.equal(health?.artworkBytes,3216266);
 const html=await (await fetch(origin+'/overlay')).text();assert.match(html,/background:transparent/);assert.match(html,/polar-bear.webm/);
 const art=await fetch(origin+'/polar-bear.webm',{headers:{Range:'bytes=0-7'}});assert.equal(art.status,206);assert.equal((await art.arrayBuffer()).byteLength,8);
 feed=await fetch(origin+'/events',{signal:AbortSignal.timeout(5000)});const reader=feed.body.getReader();await reader.read();assert.equal((await fetch(origin+'/gift/galaxy/invalid',{method:'POST'})).status,404);
 assert.equal((await fetch(origin+'/gift/galaxy/'+key,{method:'POST'})).status,204);assert.match(new TextDecoder().decode((await reader.read()).value),/event: galaxy/);await reader.cancel();console.log('PASS: verified overlay, byte ranges, protected webhook, Galaxy event delivery.');}finally{child.kill('SIGTERM');}
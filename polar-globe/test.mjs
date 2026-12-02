import {spawn} from 'node:child_process';import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';import {randomBytes} from 'node:crypto';
// Preserve a creator-uploaded public WebM in the next build image when available.
if(process.env.RENDER_EXTERNAL_URL){
 const {readFile,writeFile}=await import('node:fs/promises');
 const {createHash}=await import('node:crypto');
 try{await readFile('polar-globe/Polar-Bear-Clear-Glass.webm');}
 catch{try{const r=await fetch(new URL('/polar-bear.webm',process.env.RENDER_EXTERNAL_URL),{signal:AbortSignal.timeout(6500)});
 if(r.ok&&Number(r.headers.get('content-length'))===3216266){const b=Buffer.from(await r.arrayBuffer());
 if(createHash('sha256').update(b).digest('hex')==='cb3dd18a39f51fb5e4d74ca005274365565ee07f0b4e9995da099ba30c916ede')await writeFile('polar-globe/polar-bear.webm',b);}
 else await r.body?.cancel();}catch{}}
}
const port=18472,key=randomBytes(24).toString('hex'),origin='http://127.0.0.1:'+port;
const child=spawn(process.execPath,['polar-globe/server.mjs'],{env:{...process.env,PORT:String(port),GLOBE_GIFT_KEY:key,GLOBE_TEST:'1'},stdio:'inherit'});let feed;
try{let health;for(let n=0;n<100;n++){try{health=await (await fetch(origin+'/health')).json();break;}catch{await delay(50);}}assert(health?.ready);assert(['hosted','desktop'].includes(health.mode));
 const html=await (await fetch(origin+'/overlay')).text();assert.match(html,/background:transparent/);assert.match(html,/polar-bear.webm/);
 if(health.mode==='hosted'){const art=await fetch(origin+'/polar-bear.webm',{headers:{Range:'bytes=0-7'}});assert.equal(art.status,206);assert.equal((await art.arrayBuffer()).byteLength,8);}else{assert.match(html,/127\.0\.0\.1:17482/);}
 feed=await fetch(origin+'/events',{signal:AbortSignal.timeout(5000)});const reader=feed.body.getReader();await reader.read();assert.equal((await fetch(origin+'/gift/galaxy/invalid',{method:'POST'})).status,404);
 assert.equal((await fetch(origin+'/gift/galaxy/'+key,{method:'POST'})).status,204);assert.match(new TextDecoder().decode((await reader.read()).value),/event: galaxy/);await reader.cancel();console.log('PASS: transparent overlay, artwork routing, protected webhook and Galaxy event delivery.');}finally{child.kill('SIGTERM');}
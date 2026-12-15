import './test-settling.mjs';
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
 const html=await (await fetch(origin+'/overlay')).text();assert.match(html,/background:transparent/);
 assert.match(html,/<img src="\/polar-bear-idle\.webp"/);assert.doesNotMatch(html,/<video\b/);
 const idle = await fetch(origin+'/polar-bear-idle.webp');
 assert.equal(idle.status,200);
 assert.equal(idle.headers.get('content-type'),'image/webp');
 const image = Buffer.from(await idle.arrayBuffer());
 assert.equal(image.toString('ascii',8,12),'WEBP');
 let loops, frames = 0;
 for(let offset = 12; offset + 8 <= image.length;){
   const type = image.toString('ascii',offset,offset+4);
   const size = image.readUInt32LE(offset+4);
   assert(offset+8+size <= image.length);
   if(type === 'ANIM') loops = image.readUInt16LE(offset+12);
   if(type === 'ANMF') frames++;
   offset += 8 + size + (size % 2);
 }
 assert.equal(loops,0,'The bear should keep moving between gifts');
 assert(frames>1,'The idle artwork must contain animated poses');
 const settled=await fetch(origin+'/settled-globe.webp');assert.equal(settled.status,200);
 assert.equal(settled.headers.get('content-type'),'image/webp');
 assert.equal(Buffer.from(await settled.arrayBuffer()).toString('ascii',8,12),'WEBP');
 if(health.mode==='hosted'){const art=await fetch(origin+'/polar-bear.webm',{headers:{Range:'bytes=0-7'}});assert.equal(art.status,206);assert.equal((await art.arrayBuffer()).byteLength,8);}else{assert.match(html,/127\.0\.0\.1:17482/);}
 feed=await fetch(origin+'/events',{signal:AbortSignal.timeout(5000)});const reader=feed.body.getReader();await reader.read();assert.equal((await fetch(origin+'/gift/galaxy/invalid',{method:'POST'})).status,404);
 const hook=origin+'/gift/galaxy/'+key;
 const preflight=await fetch(hook,{method:'OPTIONS',headers:{Origin:'https://tikops.io','Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'}});
 assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),'*');
 assert.equal((await fetch(hook,{method:'HEAD'})).status,405);
 assert.equal((await fetch(origin+'/gift/galaxy/invalid')).status,404);
 let previous=0;
 for(const method of ['GET','POST']){
   const result=await fetch(hook,{method});assert.equal(result.status,200);assert.equal((await result.json()).ok,true);
   const msg=new TextDecoder().decode((await reader.read()).value);assert.equal((msg.match(/event: galaxy/g)||[]).length,1);
   const id=Number(msg.match(/id: (\d+)/)[1]);assert(id>previous);previous=id;
 }await reader.cancel();console.log('PASS: transparent overlay, artwork routing, protected webhook and Galaxy event delivery.');}finally{child.kill('SIGTERM');}

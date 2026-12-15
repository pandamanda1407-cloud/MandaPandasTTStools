import http from 'node:http';
import {createReadStream,readFileSync,statSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {timingSafeEqual,createHash} from 'node:crypto';
const dir=fileURLToPath(new URL('./',import.meta.url)), key=process.env.GLOBE_GIFT_KEY;
if(!key||key.length<32)throw Error('Missing globe gift credential');
const peers=new Set();let latest=0;
const files=new Map([['/',['overlay.html','text/html; charset=utf-8']],['/overlay',['overlay.html','text/html; charset=utf-8']],['/studio',['studio.html','text/html; charset=utf-8']],['/snow.js',['snow.js','text/javascript; charset=utf-8']],['/polar-bear.webm',['polar-bear.webm','video/webm']]]);
const artworkFile=join(dir,'polar-bear.webm'),digest='cb3dd18a39f51fb5e4d74ca005274365565ee07f0b4e9995da099ba30c916ede',sizeExpected=3216266;
files.set('/settled-globe.webp',['settled-globe.webp','image/webp']);
files.set('/polar-bear-idle.webp',['polar-bear-idle.webp','image/webp']);
const githubMedia='https://raw.githubusercontent.com/pandamanda1407-cloud/MandaPandasTTStools/polar-bear-globe/polar-globe/Polar-Bear-Clear-Glass.webm';
function valid(data){return data.length===sizeExpected&&createHash('sha256').update(data).digest('hex')===digest;}
let artwork=null,nextProbe=0,probe=null,uploadBusy=false;
for(const name of ['Polar-Bear-Clear-Glass.webm','polar-bear.webm']){try{const b=readFileSync(join(dir,name));if(valid(b)){artwork=b;break;}}catch{}}
async function collect(stream){const chunks=[];let size=0;for await(const c of stream){size+=c.length;if(size>sizeExpected)throw Error('Oversized');chunks.push(c);}return Buffer.concat(chunks);}
async function refresh(){
 if(artwork||process.env.GLOBE_TEST==='1'||Date.now()<nextProbe)return;if(probe)return probe;
 nextProbe=Date.now()+15000;probe=(async()=>{try{const r=await fetch(githubMedia,{signal:AbortSignal.timeout(8500),headers:{'User-Agent':'Polar-Bear-Globe'}});if(!r.ok){await r.body?.cancel();return;}const buf=await collect(r.body);if(valid(buf))artwork=buf;}catch{}finally{probe=null;}})();return probe;
}
async function receiveArt(req,res){if(artwork)return send(res,200,'Globe artwork is ready.');if(uploadBusy)return send(res,409,'An upload is already in progress.');if(Number(req.headers['content-length'])!==sizeExpected)return send(res,422,'Select the original Polar-Bear-Clear-Glass.webm.');uploadBusy=true;
 try{const b=await collect(req);if(!valid(b))return send(res,422,'Select the original Polar-Bear-Clear-Glass.webm.');artwork=b;try{writeFileSync(artworkFile,b);}catch{}send(res,201,'Globe artwork is ready.');}catch{if(!res.headersSent)send(res,422,'Upload incomplete.');}finally{uploadBusy=false;}}

let lastActive=0;
function send(res,code,data,type='text/plain'){res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store'}).end(data);}
function credentialsMatch(value){const a=Buffer.from(value),b=Buffer.from(key);return a.length===b.length&&timingSafeEqual(a,b);}
async function handle(req,res){
 const path=new URL(req.url,'http://localhost').pathname;
 res.setHeader('Referrer-Policy','no-referrer');
 if(path==='/artwork'&&req.method==='POST')return receiveArt(req,res);
 if(path.startsWith('/gift/galaxy/')){
   const token=path.slice('/gift/galaxy/'.length);
   if(!credentialsMatch(token))return send(res,404,'');
   // Desktop webhook actions can issue a plain GET. Other clients use POST.
   res.setHeader('Access-Control-Allow-Origin','*');
   if(req.method==='OPTIONS'){
     res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
     res.setHeader('Access-Control-Allow-Headers','Content-Type');
     return send(res,204,'');
   }
   if(req.method!=='GET' && req.method!=='POST'){
     res.setHeader('Allow','GET, POST, OPTIONS');
     return send(res,405,'Use GET or POST');
   }
   latest=Math.max(latest+1,Date.now());lastActive=Date.now();
   for(const p of peers)p.write('id: '+latest+'\nevent: galaxy\ndata: {}\n\n');
   console.log('Galaxy webhook accepted via '+req.method+'; overlay connections='+peers.size);
   return send(res,200,JSON.stringify({ok:true}),'application/json');
 }
 if(req.method!=='GET'&&req.method!=='HEAD')return send(res,405,'');
 if(path==='/health'||path==='/ready'){if(!artwork)await refresh();return send(res,200,JSON.stringify({app:'polar-bear-galaxy',artworkBytes:artwork?.length??0,mode:artwork?'hosted':'desktop',ready:true}),'application/json');}
 if(path==='/events'&&req.method==='GET'){
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'});res.write('retry: 1500\n: connected\n\n');
   if(req.headers['last-event-id']&&Number(req.headers['last-event-id'])<latest&&Date.now()-lastActive<2000)res.write('id: '+latest+'\nevent: galaxy\ndata: {}\n\n');
   peers.add(res);res.on('close',()=>peers.delete(res));return;
 }
 const asset=files.get(path);if(!asset)return send(res,404,'');
 const file=join(dir,asset[0]),isBear=asset[0]==='polar-bear.webm';if(isBear&&!artwork){await refresh();if(!artwork)return send(res,404,'Original globe is on the stream PC.');}const size=isBear?artwork.length:statSync(file).size;let start=0,end=size-1,status=200;
 const headers={'Content-Type':asset[1],'Content-Length':size,'Accept-Ranges':'bytes','Cache-Control':asset[0].endsWith('webm')?'public, max-age=86400':'no-cache'};
 if(req.headers.range){const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);if(!m||Number(m[1])>=size||(m[2]&&Number(m[2])<Number(m[1])))return res.writeHead(416,{'Content-Range':'bytes */'+size}).end();
 start=Number(m[1]);if(m[2])end=Math.min(Number(m[2]),end);status=206;headers['Content-Range']='bytes '+start+'-'+end+'/'+size;headers['Content-Length']=end-start+1;}
 res.writeHead(status,headers);if(req.method==='HEAD')return res.end();if(isBear)return res.end(artwork.subarray(start,end+1));const stream=createReadStream(file,{start,end});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
}
const server=http.createServer((req,res)=>handle(req,res).catch(()=>{if(!res.headersSent)send(res,500,'Unable to load globe.');else res.destroy();}));const timer=setInterval(()=>{for(const p of peers)p.write(': keepalive\n\n');},15000);timer.unref();
server.listen(Number(process.env.PORT)||10000,'0.0.0.0');
process.on('SIGTERM',()=>{for(const peer of peers)peer.end();server.close();});
// Verify the public routing independently of build-time tests. Only read-only routes are checked.
if(process.env.RENDER_EXTERNAL_URL&&!process.env.GLOBE_TEST){
 const verify=async()=>{
   try{
     const origin=process.env.RENDER_EXTERNAL_URL;
     const [page,h]=await Promise.all([fetch(new URL('/overlay',origin),{signal:AbortSignal.timeout(15000)}),fetch(new URL('/ready',origin),{signal:AbortSignal.timeout(15000)})]);
     const text=await page.text(),state=await h.json();
     if(!page.ok||!h.ok||!text.includes('Polar Bear Galaxy Globe')||state.app!=='polar-bear-galaxy')throw Error('Wrong route');
     console.log('Public .com verified: overlay HTTP '+page.status+', playback '+state.mode+', original artwork bytes '+state.artworkBytes);
   }catch{console.log('Public routing check unavailable');}
 };
 setTimeout(verify,20000).unref();setTimeout(verify,55000).unref();
}

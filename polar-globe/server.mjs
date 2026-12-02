import http from 'node:http';
import {createReadStream,readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {timingSafeEqual} from 'node:crypto';
const dir=fileURLToPath(new URL('./',import.meta.url)), key=process.env.GLOBE_GIFT_KEY;
if(!key||key.length<32)throw Error('Missing globe gift credential');
const peers=new Set();let latest=0;
const files=new Map([['/',['overlay.html','text/html; charset=utf-8']],['/overlay',['overlay.html','text/html; charset=utf-8']],['/studio',['studio.html','text/html; charset=utf-8']],['/snow.js',['snow.js','text/javascript; charset=utf-8']],['/polar-bear.webm',['polar-bear.webm','video/webm']]]);
const media=statSync(join(dir,'polar-bear.webm')).size;
let lastActive=0;
function send(res,code,data,type='text/plain'){res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store'}).end(data);}
function credentialsMatch(value){const a=Buffer.from(value),b=Buffer.from(key);return a.length===b.length&&timingSafeEqual(a,b);}
function handle(req,res){
 const path=new URL(req.url,'http://localhost').pathname;
 res.setHeader('Referrer-Policy','no-referrer');
 if(path.startsWith('/gift/galaxy/')){
   const token=path.slice('/gift/galaxy/'.length);
   if(!credentialsMatch(token))return send(res,404,'');
   if(req.method!=='POST')return send(res,405,'Use POST');
   latest=Math.max(latest+1,Date.now());lastActive=Date.now();
   for(const p of peers)p.write('id: '+latest+'\nevent: galaxy\ndata: {}\n\n');
   return send(res,204,'');
 }
 if(req.method!=='GET'&&req.method!=='HEAD')return send(res,405,'');
 if(path==='/health')return send(res,200,JSON.stringify({app:'polar-bear-galaxy',artworkBytes:media,ready:true}),'application/json');
 if(path==='/events'&&req.method==='GET'){
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'});res.write('retry: 1500\n: connected\n\n');
   if(req.headers['last-event-id']&&Number(req.headers['last-event-id'])<latest&&Date.now()-lastActive<2000)res.write('id: '+latest+'\nevent: galaxy\ndata: {}\n\n');
   peers.add(res);res.on('close',()=>peers.delete(res));return;
 }
 const asset=files.get(path);if(!asset)return send(res,404,'');
 const file=join(dir,asset[0]),size=statSync(file).size;let start=0,end=size-1,status=200;
 const headers={'Content-Type':asset[1],'Content-Length':size,'Accept-Ranges':'bytes','Cache-Control':asset[0].endsWith('webm')?'public, max-age=86400':'no-cache'};
 if(req.headers.range){const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);if(!m||Number(m[1])>=size||(m[2]&&Number(m[2])<Number(m[1])))return res.writeHead(416,{'Content-Range':'bytes */'+size}).end();
 start=Number(m[1]);if(m[2])end=Math.min(Number(m[2]),end);status=206;headers['Content-Range']='bytes '+start+'-'+end+'/'+size;headers['Content-Length']=end-start+1;}
 res.writeHead(status,headers);if(req.method==='HEAD')return res.end();const stream=createReadStream(file,{start,end});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
}
const server=http.createServer(handle);const timer=setInterval(()=>{for(const p of peers)p.write(': keepalive\n\n');},15000);timer.unref();
server.listen(Number(process.env.PORT)||10000,'0.0.0.0');
process.on('SIGTERM',()=>{for(const peer of peers)peer.end();server.close();});
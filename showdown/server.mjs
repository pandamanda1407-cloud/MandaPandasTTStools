import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {timingSafeEqual} from 'node:crypto'
import {createGame} from './game.mjs'
import {createLive} from './live.mjs'

const deck=JSON.parse(readFileSync('./questions.json','utf8').replace(/^\uFEFF/,''))
const secret=process.env.HOST_KEY
if(!secret||secret.length<32)throw Error('Set HOST_KEY')
const key=Buffer.from('Bearer '+secret)
const assets=new Map()
assets.set('/wheel-sound.js',[readFileSync('wheel-sound.js'),'text/javascript'])
assets.set('/wheel.wav',[readFileSync('wheel.wav'),'audio/wav'])
for(const [path,file,type] of [['/','stage.html','text/html'],['/studio','stage.html','text/html'],['/host','host.html','text/html'],['/velvet.webp','velvet.webp','image/webp']])
  assets.set(path,[readFileSync(file),type])
const listeners=new Set()
const game=createGame(deck,broadcast)
let lastContact=Date.now(),lastConnect=0
const live=createLive(game.incoming,()=>{
 if(!live.status().connected)game.disconnected()
},game.tree)
function sendState(res){res.write('data: '+JSON.stringify(game.state())+'\n\n')}
function broadcast(){for(let res of listeners)sendState(res)}
setInterval(()=>game.expire(),100)
setInterval(()=>{
 if(Date.now()-lastContact>30*60*1000&&live.status().channel)live.stop()
 for(const r of listeners){if(r.writableLength>65536)r.destroy();else sendState(r)}
},12000)
function hostView(){return {...game.state(true),live:live.status(),channel:process.env.CHANNEL||'',screens:listeners.size}}
const server=createServer(async(req,res)=>{
 const path=req.url.split('?')[0]
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Robots-Tag','noindex, nofollow')
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'unsafe-inline' 'self'; style-src 'unsafe-inline' 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; object-src 'none'")
 function json(x,status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(x))}
 if(req.method==='GET'||req.method==='HEAD'){
   if(assets.has(path)){
     const [b,type]=assets.get(path)
     if(type==='image/webp')res.setHeader('Cache-Control','public,max-age=86400')
     res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Content-Length':b.length})
     return res.end(b)
   }
   if(path==='/healthz')return json({ready:true,questions:deck.length})
   if(path==='/state')return json(game.state())
   if(path==='/events'&&req.method==='GET'){
     if(listeners.size>=120)return res.writeHead(503).end()
     res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no'})
     listeners.add(res);res.on('close',()=>listeners.delete(res));sendState(res);return
   }
 }
 if(path!=='/control')return res.writeHead(404).end()
 const supplied=Buffer.from(req.headers.authorization||'')
 if(supplied.length!==key.length||!timingSafeEqual(supplied,key))return json({error:'Open your original private dashboard link.'},403)
 lastContact=Date.now()
 if(req.method==='GET')return json(hostView())
 if(req.method!=='POST'||req.headers['content-type']!=='application/json')return json({error:'Invalid request.'},400)
 try{
   let data=''
   req.setEncoding('utf8')
   for await(const chunk of req){data+=chunk;if(data.length>512000)return json({error:'Too large.'},413)}
   const d=JSON.parse(data)
   if(d.cmd==='previewTree')return json({...hostView(),exampleSpin:game.preview(d.kind)})
   if(d.cmd==='connect'){
     if(Date.now()-lastConnect<4000)throw Error('Please wait a moment.')
     live.start(d.channel);lastConnect=Date.now()
   }else if(d.cmd==='disconnect')live.stop()
   else {
     if(['start','go','resume'].includes(d.cmd)&&!live.status().connected)throw Error('Connect to your LIVE first.')
     game.act(d)
   }
   json(hostView())
 }catch(e){json({error:String(e.message).slice(0,110)},400)}
})
server.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('Showdown ready • '+deck.length+' questions'))

// Read-only display. All answers, timing, scores and spins remain on the original server.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
const origin='https://manda-christmas-showdown.onrender.com'
const stage=readFileSync('stage.html')
const files=new Map([
 ['/',[stage,'text/html; charset=utf-8']],
 ['/studio',[stage,'text/html; charset=utf-8']],
 ['/wheel-sound.js',[readFileSync('wheel-sound.js'),'text/javascript; charset=utf-8']],
 ['/wheel.wav',[readFileSync('wheel.wav'),'audio/wav']],
 ['/velvet.webp',[readFileSync('velvet.webp'),'image/webp']]
])
createServer(async(req,res)=>{
 const path=req.url.split('?')[0]
 res.setHeader('Cache-Control','no-store, no-transform')
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'unsafe-inline' 'self'; style-src 'unsafe-inline' 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; object-src 'none'")
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('X-Robots-Tag','noindex')
 res.setHeader('X-Content-Type-Options','nosniff')
 if(!['GET','HEAD'].includes(req.method))return res.writeHead(405).end()
 if(path==='/healthz')return res.writeHead(200).end('ok')
 const file=files.get(path)
 if(file)return res.writeHead(200,{'Content-Type':file[1],'Content-Length':file[0].length}).end(file[0])
 if(path!=='/events'&&path!=='/state')return res.writeHead(404).end()
 const events=path==='/events',controller=new AbortController()
 res.on('close',()=>controller.abort())
 if(events){
  res.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no'})
  res.write('retry: 1800\n\n')
 }
 const timer=setTimeout(()=>controller.abort(),events?90000:10000)
 try{
   const response=await fetch(origin+path,{signal:controller.signal,redirect:'error',headers:{Accept:events?'text/event-stream':'application/json'}})
   clearTimeout(timer)
   if(!response.ok||!response.headers.get('content-type')?.startsWith(events?'text/event-stream':'application/json'))throw Error()
   if(!events)res.writeHead(200,{'Content-Type':'application/json'})
   await pipeline(Readable.fromWeb(response.body),res)
 }catch{
   if(!res.headersSent)res.writeHead(503)
   res.end()
 }finally{clearTimeout(timer);controller.abort()}
}).listen(process.env.PORT||3000,'0.0.0.0')

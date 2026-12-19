const http = require('node:http')
const html = `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Stream ten minutes</title>
<style>
body{margin:0;height:100vh;display:grid;place-items:center;overflow:hidden;background:transparent}
section{font-size:min(24vw,62vh);position:relative;--accent:#ffb82f;color:#f4f4df;width:3.65em;text-align:center;padding:.16em 0 .18em;background:repeating-linear-gradient(0deg,#0002 0 1px,transparent 1px 4px),linear-gradient(118deg,#373e34,#121715 60%,#232b27);clip-path:polygon(0 .17em,.17em 0,100% 0,100% calc(100% - .17em),calc(100% - .17em) 100%,0 100%);box-shadow:inset 0 0 0 .016em #87907c,inset 0 0 .2em #0009}
section:before,section:after{content:"";position:absolute;top:30%;height:32%;width:.075em;background:repeating-linear-gradient(-55deg,var(--accent) 0 .042em,transparent .042em .065em)}
section:before{left:.09em}section:after{right:.09em}
strong{display:block;font:1000 1em/1.06 Impact,"Arial Black",Arial,sans-serif;transform:scaleX(.84);font-variant-numeric:tabular-nums;letter-spacing:.035em;mask-image:linear-gradient(black 48%,transparent 48% 50%,black 50%)}
div{height:.067em;width:83%;margin:.06em auto 0;background:#ffffff30;mask:repeating-linear-gradient(90deg,black 0 3.45%,transparent 3.45% 4%)}
i{display:block;height:100%;background:var(--accent);transform-origin:left}
[hidden]{display:none!important}
output{font:600 17px/1.5 system-ui,sans-serif;color:#f4f4df;background:#1b2421;padding:18px 26px;border-left:4px solid #ffb82f}
</style>
<output hidden aria-live="polite"></output><section hidden><strong></strong><div><i></i></div></section>
<script>
const box=document.querySelector('section'), digits=document.querySelector('strong'), bar=document.querySelector('i')
let deadline=0
const origin='https://manda-stream-ten.onrender.com'
const params=new URLSearchParams(location.search)
const check=params.get('check')==='1'
const status=document.querySelector('output')
if(check){status.hidden=false; status.textContent='Connecting to the 10-minute timer…'}
let source=null, nextTry=0, retryDelay=1200, lastEvent=0, generation=0
let poll=0, pending=false
function showStatus(message){
 if(check) status.textContent=message
}
function accept(value,channel){
 if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>600000) return
 deadline=performance.now()+value
 generation++
 showStatus('10-minute timer · '+channel+' · '+(value?'Counting down':'Ready'))
 draw()
}
// Only render timer data. A server loading screen, HTML error or timeout
// must never become the browser source or erase an in-progress countdown.
async function resync(){
 if(pending) return
 pending=true
 const snapshot=generation
 const controller=new AbortController()
 const timeout=setTimeout(()=>controller.abort(),12000)
 try{
  const response=await fetch(origin+'/state',{cache:'no-store',credentials:'omit',signal:controller.signal})
  if(!response.ok||!(response.headers.get('content-type')||'').includes('application/json')) return
  const data=await response.json()
  if(snapshot===generation) accept(data.remaining,'Synced')
 }catch(_){}
 finally{clearTimeout(timeout);pending=false}
}
function retry(){
 if(source){source.close();source=null}
 if(nextTry) return
 showStatus('10-minute timer · Reconnecting…')
 nextTry=setTimeout(connect,retryDelay)
 retryDelay=Math.min(15000,Math.round(retryDelay*1.65))
 resync()
}
function connect(){
 clearTimeout(nextTry);nextTry=0
 if(source) source.close()
 lastEvent=Date.now()
 try{
  const active=source=new EventSource(origin+'/events')
  active.onmessage=e=>{
   if(source!==active||!/^\\d+$/.test(e.data)||Number(e.data)>600000) return
   lastEvent=Date.now()
   retryDelay=1200
   accept(Number(e.data),'Connected')
  }
  active.onerror=()=>{if(active===source)retry()}
 }catch(_){retry()}
}
function resume(){
 if(document.hidden)return
 if(!source||Date.now()-lastEvent>24000) connect()
 resync()
}
function watch(){
 if(source&&Date.now()-lastEvent>30000) retry()
 if(!source||Date.now()-lastEvent>12000||Date.now()-poll>120000){
  poll=Date.now()
  resync()
 }
}
function draw(){
 const ms=deadline-performance.now()
 box.hidden=ms<=0
 if(box.hidden)return
 const s=Math.ceil(ms/1000)
 digits.textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
 box.style.setProperty('--accent',s<=10?'#ff4535':'#ffb82f')
 digits.style.color=s<=10?'#ff5946':''
 bar.style.transform='scaleX('+Math.min(1,ms/600000)+')'
}
setInterval(draw,50)

if(params.get('preview')==='1'){
 // An isolated browser preview. No request is sent to the live timer.
 accept(600000,'Preview')
}else{
 connect()
 poll=Date.now()
 setInterval(watch,3000)
 window.addEventListener('online',resume)
 document.addEventListener('visibilitychange',resume)
 window.addEventListener('pageshow',event=>{if(event.persisted)resume()})
}
</script>`
if(process.argv[2]==='--build-display'){
 const fs=require('node:fs')
 fs.mkdirSync('dist',{recursive:true})
 fs.writeFileSync('dist/index.html',html)
 process.exit(0)
}
const key = process.env.TIMER_KEY
if (!key || key.length < 24) throw Error('Set TIMER_KEY')
let end = 0
const clients = new Set()
function sync(res) {
  res.write('data: '+Math.max(0,end-Date.now())+'\n\n')
}
setInterval(()=>clients.forEach(sync), 10000)
const server=http.createServer((req,res)=>{
 const path=req.url.split('?')[0]
 res.setHeader('Cache-Control','no-store, no-transform')
 res.setHeader('X-Robots-Tag','noindex')
 if(path==='/overlay'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
  return res.end(html)
 }
 if(path==='/events'||path==='/state'){
  res.setHeader('Access-Control-Allow-Origin','https://manda-ten-display.onrender.com')
 }
 if(path==='/state'){
  res.writeHead(200,{'Content-Type':'application/json'})
  return res.end(JSON.stringify({remaining:Math.max(0,end-Date.now())}))
 }
 if(path==='/events'){
  res.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no'})
  clients.add(res)
  res.on('close',()=>clients.delete(res))
  return sync(res)
 }
 if(path==='/stop/'+key && req.method==='POST'){end=0;clients.forEach(sync);return res.end('Stopped')}
 if(path==='/start/'+key && ['GET','POST'].includes(req.method)){
  req.resume()
  end=Date.now()+600000
  clients.forEach(sync)
  res.writeHead(200,{'Content-Type':'application/json'})
  return res.end(JSON.stringify({ok:true,seconds:600}))
 }
 if(path==='/')return res.end('Stream ten minutes ready')
 res.writeHead(404).end()
})
server.keepAliveTimeout=65000
server.headersTimeout=66000
server.listen(process.env.PORT||3000,'0.0.0.0')

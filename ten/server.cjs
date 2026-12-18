const http = require('node:http')
const key = process.env.TIMER_KEY
if (!key || key.length < 24) throw Error('Set TIMER_KEY')
let end = 0
const clients = new Set()
function sync(res) {
  res.write('data: '+Math.max(0,end-Date.now())+'\n\n')
}
setInterval(()=>clients.forEach(sync), 10000)
const html = `<!doctype html><meta charset="utf-8"><title>Stream ten minutes</title>
<style>
body{margin:0;height:100vh;display:grid;place-items:center;overflow:hidden;background:transparent}
section{font-size:min(24vw,62vh);position:relative;--accent:#ffb82f;color:#f4f4df;width:3.65em;text-align:center;padding:.16em 0 .18em;background:repeating-linear-gradient(0deg,#0002 0 1px,transparent 1px 4px),linear-gradient(118deg,#373e34,#121715 60%,#232b27);clip-path:polygon(0 .17em,.17em 0,100% 0,100% calc(100% - .17em),calc(100% - .17em) 100%,0 100%);box-shadow:inset 0 0 0 .016em #87907c,inset 0 0 .2em #0009}
section:before,section:after{content:"";position:absolute;top:30%;height:32%;width:.075em;background:repeating-linear-gradient(-55deg,var(--accent) 0 .042em,transparent .042em .065em)}
section:before{left:.09em}section:after{right:.09em}
strong{display:block;font:1000 1em/1.06 Impact,"Arial Black",Arial,sans-serif;transform:scaleX(.84);font-variant-numeric:tabular-nums;letter-spacing:.035em;mask-image:linear-gradient(black 48%,transparent 48% 50%,black 50%)}
div{height:.067em;width:83%;margin:.06em auto 0;background:#ffffff30;mask:repeating-linear-gradient(90deg,black 0 3.45%,transparent 3.45% 4%)}
i{display:block;height:100%;background:var(--accent);transform-origin:left}
</style>
<section hidden><strong></strong><div><i></i></div></section>
<script>
const box=document.querySelector('section'), digits=document.querySelector('strong'), bar=document.querySelector('i')
let deadline=0
const events=new EventSource('/events')
events.onmessage=e=>{deadline=performance.now()+Number(e.data); draw()}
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
</script>`
http.createServer((req,res)=>{
 const path=req.url.split('?')[0]
 res.setHeader('Cache-Control','no-store, no-transform')
 res.setHeader('X-Robots-Tag','noindex')
 if(path==='/overlay'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
  return res.end(html)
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
}).listen(process.env.PORT||3000,'0.0.0.0')

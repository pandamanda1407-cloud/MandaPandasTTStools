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
section{font-size:min(18vw,53vh);color:white;background:linear-gradient(150deg,#261939f7,#0f091df7);padding:.13em .32em .23em;border:.022em solid var(--accent);border-radius:.36em;--accent:#dab4ff}
strong{font:900 1em/1.1 Arial,sans-serif;font-variant-numeric:tabular-nums;letter-spacing:.015em}
div{height:.055em;border-radius:1em;background:#ffffff32;overflow:hidden}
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
 box.style.setProperty('--accent',s<=10?'#ff767f':'#dab4ff')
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

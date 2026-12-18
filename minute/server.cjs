const http = require('node:http')
const key = process.env.TIMER_KEY
if (!key || key.length < 24) throw Error('Set TIMER_KEY')
let end = 0
const clients = new Set()
function sync(res) {
  res.write('data: '+Math.max(0,end-Date.now())+'\n\n')
}
setInterval(()=>clients.forEach(sync), 10000)
const html = `<!doctype html><meta charset="utf-8"><title>Stream minute</title>
<style>
body{margin:0;height:100vh;display:grid;place-items:center;overflow:hidden;background:transparent}
section{width:min(97vw,240vh);filter:drop-shadow(0 3px 3px #000a);color:#f5f4e8}
svg{display:block;width:100%}
.accent{fill:var(--accent)}
</style>
<section hidden><svg viewBox="0 0 400 154" xmlns="http://www.w3.org/2000/svg">
<defs>
<linearGradient id="metal" x2=".23" y2="1"><stop stop-color="#434b48"/><stop offset=".48" stop-color="#212727"/><stop offset="1" stop-color="#111516"/></linearGradient>
<pattern id="stripe" width="9" height="10" patternUnits="userSpaceOnUse" patternTransform="skewX(-28)"><rect width="5" height="10" fill="white"/></pattern>
<pattern id="ticks" width="11" height="14" patternUnits="userSpaceOnUse"><rect width="9" height="14" fill="white"/></pattern>
<mask id="segments"><rect x="35" y="120" width="330" height="11" fill="url(#ticks)"/></mask>
<mask id="cut"><rect width="400" height="154" fill="white"/><path d="M0 66H400" stroke="black" stroke-width="2.5"/></mask>
</defs>
<path d="M24 4H336L345 13H395V124L369 150H60L51 141H5V23Z" fill="url(#metal)" stroke="#070909" stroke-width="5"/>
<path d="M10 136V25L26 9H333L342 18H390V122L367 145H62L53 136Z" stroke="#89918a" stroke-width="1.5" fill="none"/>
<path class="accent" d="M5 53V23L24 4H91V9H26L10 25V53ZM395 94V124L369 150H307V145H367L390 122V94Z"/>
<path fill="#090d0dcc" d="M48 22H343L356 35V111H44V26Z"/>
<path fill="url(#stripe)" opacity=".53" d="M118 7H204V14H118ZM217 137H291V143H217Z"/>
<path class="accent" d="M21 53L34 66L21 79ZM379 53L366 66L379 79ZM161 44H175V58H161ZM161 75H175V89H161Z"/>
<g id="digits" fill="currentColor" fill-rule="evenodd" mask="url(#cut)"></g>
<g mask="url(#segments)"><rect x="35" y="120" width="330" height="11" fill="#525954"/><rect id="bar" class="accent" x="35" y="120" width="330" height="11"/></g>
</svg></section>
<script>
const shapes=[
'M9 0H45L54 9V67L45 76H9L0 67V9ZM16 14V62H38V14Z',
'M6 12L22 0H37V62H50V76H6V62H20V20L6 28Z',
'M0 9L9 0H45L54 9V37L45 46H16V62H54V76H0V41L9 32H38V14H16V22H0Z',
'M0 0H45L54 9V31L47 38L54 45V67L45 76H0V62H38V45H12V31H38V14H0Z',
'M0 0H16V40H33V0H49V40H54V54H49V76H33V54H0Z',
'M0 0H54V14H16V30H45L54 39V67L45 76H0V62H38V44H0Z',
'M9 0H52V14H16V30H45L54 39V67L45 76H9L0 67V9ZM16 44V62H38V44Z',
'M0 0H54V14L29 76H11L36 14H0Z',
'M9 0H45L54 9V31L47 38L54 45V67L45 76H9L0 67V45L7 38L0 31V9ZM16 14V31H38V14ZM16 45V62H38V45Z',
'M9 0H45L54 9V67L45 76H2V62H38V46H9L0 37V9ZM16 14V32H38V14Z'
]
let last=-1

const box=document.querySelector('section'), digits=document.querySelector('#digits'), bar=document.querySelector('#bar')
let deadline=0
const events=new EventSource('/events')
events.onmessage=e=>{deadline=performance.now()+Number(e.data); draw()}
function draw(){
 const ms=deadline-performance.now()
 box.hidden=ms<=0
 if(box.hidden)return
 const s=Math.ceil(ms/1000)
 if(s!==last){
  last=s
  const numbers=[Math.floor(s/60),Math.floor(s%60/10),s%10]
  digits.innerHTML=numbers.map((n,i)=>'<path transform="translate('+[89,194,257][i]+' 29)" d="'+shapes[n]+'"/>').join('')
  box.style.setProperty('--accent',s<=10?'#ff4534':'#ffb32e')
  box.style.color=s<=10?'#ff5946':'#f5f4e8'
 }
 bar.setAttribute('width',Math.min(330,ms*330/60000))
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
  end=Date.now()+60000
  clients.forEach(sync)
  res.writeHead(200,{'Content-Type':'application/json'})
  return res.end(JSON.stringify({ok:true,seconds:60}))
 }
 if(path==='/')return res.end('Stream minute ready')
 res.writeHead(404).end()
}).listen(process.env.PORT||3000,'0.0.0.0')

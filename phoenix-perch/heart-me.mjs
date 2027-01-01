import {createConnection} from 'node:net';
import {createHash} from 'node:crypto';

// Commit the receipt and capped count together, including on relay retries.
const commit=`
local n=tonumber(redis.call('GET',KEYS[1]) or '0')
local finished=redis.call('GET',KEYS[3]) or '0'
if n<tonumber(ARGV[1]) then
 n=tonumber(ARGV[1])
 finished=ARGV[2]
end
for i=3,#ARGV,2 do
 if n<5000 and redis.call('SADD',KEYS[2],ARGV[i])==1 then
  n=math.min(5000,n+tonumber(ARGV[i+1]))
  if n==5000 then finished=redis.call('TIME')[1] end
 end
end
redis.call('MSET',KEYS[1],n,KEYS[3],finished)
return tostring(n)..':'..finished
`;
function birthdayStore(args){
 const fields=['EVAL',commit,'3','bigred10:total','bigred10:receipts','bigred10:finished',...args].map(String);
 const packet='*'+fields.length+'\r\n'+fields.map(s=>'$'+Buffer.byteLength(s)+'\r\n'+s+'\r\n').join('');
 return new Promise((resolve,reject)=>{
  const socket=createConnection({host:process.env.BIRTHDAY_STORE_HOST,port:6379});
  const timer=setTimeout(()=>socket.destroy(Error('timeout')),4500);
  let reply='';
  socket.on('connect',()=>socket.write(packet));
  socket.on('error',reject);
  socket.on('close',()=>{clearTimeout(timer);reject(Error('closed'))});
  socket.on('data',chunk=>{
   reply+=chunk;
   if(reply.startsWith('-'))return socket.destroy(Error('store error'));
   const m=reply.match(/^\$\d+\r\n(\d+):(\d+)\r\n$/);
   if(m){resolve(m[1]+':'+m[2]);socket.destroy()}
  })
 })
}
function birthdayLedger(write=birthdayStore){
 let value='',busy=false,retry=false;
 const pending=new Map();
 async function flush(){
  if(busy||retry)return;
  busy=true;
  try{
   do{
    const batch=[...pending.entries()].slice(0,128);
    const next=await write([...(value||'0:0').split(':'),...batch.flat()]);
    if(next!==value)console.log('Birthday saved',next.split(':')[0]);
    value=next;
    for(const [key] of batch)pending.delete(key)
   }while(pending.size)
  }catch{
   if(!retry)console.log('Birthday store retry');
   retry=true;setTimeout(()=>{retry=false;void flush()},10000).unref()
  }finally{busy=false}
 }
 void flush();
 setInterval(flush,60000).unref();
 return {
  current:()=>value,
  add(e){
   const key=e.transaction||e.deliveryId,amount=Number(e.count??1);
   if(!key||value.startsWith('5000:')||!Number.isSafeInteger(amount)||amount<1||amount>1000000)return;
   pending.set(createHash('sha256').update(String(key)).digest('hex'),amount);
   void flush()
  }
 }
}
// Heart Me is a companion Studio effect. The owner Site remains the only
// source of scores, gift rules and live state. Stop adding this layer when
// the upstream artwork gains the same named reaction.
let publicGoal;
export function heartFeed(config,uuid,now=Date.now){
  const goal=config.source&&config.channel&&process.env.BIRTHDAY_STORE_HOST&&process.env.RENDER_EXTERNAL_URL?birthdayLedger():null;
  if(goal)publicGoal=goal;
  const recent=new Map();
  const seen=new Map();
  function prune(){
    const t=now();
    for(const [id,expires] of recent)if(expires<t)recent.delete(id);
    for(const [id,expires] of seen)if(expires<t)seen.delete(id);
  }
  return {
    delivered(row,events){
      if(!config.channel||config.channel!==row.channel)return;
      for(const e of events){
        if(e.type!=='gift')continue;
        const id=String(e.giftId||'').trim();
        if(id==='16690'||((!id||id==='0')&&/^super[ _-]*pop(?:ular|s)?$/i.test(String(e.name||'').trim())))goal?.add(e);
        const named=/^heart[ _-]*me[!.]?$/i.test(String(e.name||'').trim());
        if(id!=='7934'&&!((!id||id==='0')&&named))continue;
        prune();
        const k=e.transaction||e.deliveryId;
        if(!k||seen.has(k))continue;
        seen.set(k,now()+120000);
        recent.set(uuid(),now()+12000);
        if(recent.size>16)recent.delete(recent.keys().next().value);
        if(seen.size>2048)seen.delete(seen.keys().next().value);
      }
    },
    headers(reporter,headers){
      if(!reporter||reporter!==config.source)return;
      prune();
      if(goal?.current())headers['x-perch-birthday']=goal.current();
      if(recent.size)headers['x-perch-heart-me']=[...recent.keys()].join(',');
    }
  };
}

export function withHeartMe(source){
  if(source.includes('function drawHeartMe(')||source.includes('const perchThanks='))return source;
  const start='function redAction(bird,name){';
  const love='function redAffection(g,bird,clip,i,t){';
  if(![start,love,'function drawRedGesture(','function drawNineGift('].every(s=>source.includes(s)))return source;
  return source.replace(start,start+"\n if(name==='handHeart'&&perchThanks.pending())return perchThanks.wrap(bird,name);")
    .replace(love,love+"\n if(bird.red?.showHeartMe)perchThanks.foreground(g,clip,i,t);")
    +'\nconst perchThanks=('+installHeartMe.toString()+')();\n';
}

export function withThanksPreview(src){
  src=src.replace('syncPopcorn(bird,data.popcorn,data.sync)',"syncPopcorn(bird,data.popcorn,data.sync,res.headers.get('x-perch-birthday'))");
  const number=publicGoal?.current()?.split(':')[0]||'null';
  src='//birthday='+number+'\n'+src.replace('if(preview){', "const cakeOnly=preview&&new URLSearchParams(location.search).get('birthday')==='goal';if(cakeOnly){showBirthdayCake("+number+")}else if(preview){")
   .replace('new ResizeObserver(()=>bird.resize()).observe(document.documentElement);','if(!cakeOnly)new ResizeObserver(()=>bird.resize()).observe(document.documentElement);')
   .replace(/bird\.run\(\);\s*$/, 'if(!cakeOnly)bird.run();')+'\n'+showBirthdayCake.toString()+'\n';
  // Keep rehearsals on the existing isolated two-age player, off the live feed.
  const choice="const chili=options.get('gift')==='9383';";
  const play="bird.start(chili?'chili':'trendingFigure')";
  if(!src.includes(choice)||!src.includes(play))return src;
  return src.replace(choice,"const thanksPreview=options.get('gift')==='7934'&&typeof perchThanks!=='undefined';\n  const chili=thanksPreview||options.get('gift')==='9383';")
    .replace("document.title=chili?", "document.title=thanksPreview?'Big Red | Heart Me':chili?")
    .replace("if(chili)heading.lastChild.textContent='Big Red tries a chili';","if(chili)heading.lastChild.textContent=thanksPreview?'Big Red says thanks':'Big Red tries a chili';")
    .replace(play,"if(thanksPreview)perchThanks.play(bird);else "+play);
}

// This function runs on the existing Studio canvas. Use the native two-wing
// hold for both ages, with a separate prop and speech bubble for Heart Me.
function installHeartMe(){
  let starting=false, icon;
  function heart(g,t) {
    const path=(s,fill,outline,width=6)=>{
      const p=new Path2D(s);
      if(outline){g.lineWidth=width;g.strokeStyle=outline;g.stroke(p)}
      g.fillStyle=fill;g.fill(p);
    };
    const oval=(x,y,w,h,c,a=0)=>{
      g.fillStyle=c;g.beginPath();g.ellipse(x,y,w,h,a,0,Math.PI*2);g.fill();
    };
    const stops=(gradient,colors)=>{
      for(const [p,c] of colors)gradient.addColorStop(p,c);
      return gradient;
    };
    g.save();g.lineCap='round';g.lineJoin='round';
    const rim='M555 425 C719 292 912 418 926 580 C946 728 821 909 733 939 Q697 954 638 938 C447 887 248 747 269 580 C289 443 428 384 555 425Z';
    const gold=stops(g.createLinearGradient(425,400,652,920),[[0,'#ff9622'],[.25,'#ffeb7a'],[.56,'#fff9aa'],[.7,'#ffb12d'],[1,'#fff764']]);
    path(rim,gold,'#ad351d',13);
    const red=stops(g.createRadialGradient(498,552,22,611,636,316),[[0,'#ff6761'],[.48,'#ff2937'],[.74,'#ff0021'],[.93,'#ff561d'],[1,'#ffa745']]);
    g.save();g.translate(55,12);g.scale(.933,.94);path(rim,red);g.clip(new Path2D(rim));
    const gleam=stops(g.createLinearGradient(610,404,610,651),[[0,'#ffedb396'],[.29,'#fffabc40'],[1,'#ffd56c00']]);
    g.fillStyle=gleam;g.fillRect(220,330,760,380);
    const glint=stops(g.createRadialGradient(836,508,0,836,508,100),[[0,'#fffffb'],[.3,'#fff4bd'],[1,'#ffce7400']]);
    g.fillStyle=glint;g.fillRect(730,400,210,220);oval(836,510,19,28,'#fffef2',-.35);
    g.lineWidth=13;g.strokeStyle='#fff7cbbd';g.beginPath();g.moveTo(305,563);g.bezierCurveTo(331,451,452,407,530,441);g.stroke();
    g.restore();
    g.save();g.translate(-29,-10);
    const blink=hold(t,1.8,1.89,1.94,2.05);
    for(const [x,y] of [[591,563],[761,525]]){
      oval(x,y,29,42-34*blink,'#491728',-.33);
      if(blink<.5)oval(x-6,y-16,7,8,'#fff9da',-.3);
    }
    for(const [x,y] of [[496,690],[539,682],[845,617],[878,609]])oval(x,y,8,33,'#fff6d7',-.55);
    const mouth='M577 668 Q577 649 609 644 L793 606 Q838 600 831 644 C818 760 648 787 595 711 Q580 691 577 668Z';
    path(mouth,'#93071d');g.clip(new Path2D(mouth));
    oval(705,743,78,47,'#ff3951',-.18);oval(717,723,41,8,'#ff7a74',-.16);
    path('M602 622 L792 581 Q814 659 780 666 L740 673 Q722 677 710 669 Q707 684 654 692 Q614 697 602 622Z','#fffef5');
    g.restore();
    g.save();g.translate(-18,7+9*Math.sin(t*5.4));
    const crown='M406 308 L446 321 L446 261 L512 280 L558 220 L598 273 L624 242 L617 309 Q600 356 455 374 Q434 368 406 308Z';
    path(crown,stops(g.createLinearGradient(528,234,540,368),[[0,'#fffdeb'],[.33,'#ffed75'],[.73,'#ffc52b'],[1,'#fff795']]),'#df780c',10);
    path('M491 331 L550 304 L532 337Z','#9c4b07');
    g.strokeStyle='#fffab6';g.lineWidth=10;g.beginPath();g.moveTo(451,354);g.quadraticCurveTo(531,351,604,306);g.stroke();
    g.restore();
    for(const [x,y,d] of [[862,340,0],[307,859,1.7],[579,282,3.2]]){
      g.save();g.translate(x,y);g.rotate(.23);
      const s=.84+.22*Math.sin(6*t+d);g.scale(s,s);
      path('M0 -58 Q6 -9 46 0 Q8 7 0 62 Q-8 9 -46 0 Q-5 -11 0 -58Z','#ffffb7','#ffc541',7);
      g.restore();
    }
    g.restore();
  }
  function thanks(g,t,age){
    const p=hold(t,.46,.71,3.08,3.4);
    if(!p)return;
    const size=p+.055*hump(t,.68,.93);
    g.save();g.translate(66,(age===9?68:37)+1.55*Math.sin(4*t));
    g.translate(39,24);g.scale(size,size);g.translate(-39,-24);g.globalAlpha*=p;
    const path=new Path2D('M-55 0 Q-55 -24 -28 -24 L27 -24 Q56 -24 56 0 Q56 16 42 21 Q43 29 51 37 Q33 36 22 24 L-28 24 Q-55 24 -55 0Z');
    g.lineJoin='round';g.strokeStyle='#502035';g.lineWidth=4.5;g.stroke(path);
    g.fillStyle='#ffaf62';g.fill(path);
    g.save();g.translate(0,-2);g.scale(.983,.916);g.fillStyle='#fffbee';g.fill(path);g.restore();
    g.fillStyle='#632036';g.font='900 25px "Trebuchet MS",Arial,sans-serif';
    g.textAlign='center';g.fillText('thanks',0,7,99);g.restore();
  }
  function draw(g,actor,t){
    const proxy=Object.create(actor);
    proxy.red={...actor.red,draw:null,showHeartMe:true};
    // The younger bird draws an image between two animated feather layers.
    if(proxy.red.key==='nine'){
      if(!icon){
        icon=document.createElement('canvas');icon.width=icon.height=426;
        Object.defineProperty(icon,'naturalWidth',{value:icon.width});
      }
      const cg=icon.getContext('2d');
      cg.clearRect(0,0,426,426);cg.save();cg.scale(.55,.55);cg.translate(-209,-191);
      heart(cg,t);cg.restore();proxy.sceneImage=icon;
    }
    drawRedGesture(g,proxy,t);
    thanks(g,t,actor.age);
  }
  function foreground(g,clip,i,t){
    const point=clip.heart?.[i];
    if(!point||point[2]<=1)return;
    const [x,y,r]=point;
    g.save();g.translate(x,y);g.scale(r/315,r/315);g.translate(-596,-660);
    heart(g,t);g.restore();
  }
  function play(actor){
    starting=true;
    try{actor.busy=true;actor.start('handHeart')}
    finally{starting=false}
  }
  function wrap(actor,name){
    starting=false;
    return {...redAction(actor,name),draw};
  }
  if(location.pathname==='/overlay'){
    // The normal gift event still reaches the owner's tally exactly once.
    // Observe only the read-only live response from this same Studio origin.
    const previous=window.fetch;
    const seen=new Set();
    const pending=[];
    let timer;
    function next(){
      timer=null;
      const now=Date.now();
      while(pending.length&&pending[0]<now)pending.shift();
      if(!pending.length)return;
      if(typeof bird!=='undefined'&&bird.age>=9&&!bird.busy&&!bird.tenParty&&!bird.queue?.length&&bird.action==='watch'){
        pending.shift();
        play(bird);
      }
      if(pending.length)timer=setTimeout(next,180);
    }
    window.fetch=function(...args){
      const request=previous.apply(this,args);
      const raw=args[0]?.url||String(args[0]);
      if(raw==='/live'||raw.startsWith('/live?')||raw.startsWith(location.origin+'/live')){
        request.then(response=>{
          if(!response.ok)return;
          const ids=response.headers.get('x-perch-heart-me');
          if(!ids)return;
          for(const id of ids.split(',')){
            if(seen.has(id))continue;
            seen.add(id);
            if(seen.size>128)seen.delete(seen.keys().next().value);
            if(pending.length<12)pending.push(Date.now()+55000);
          }
          if(!timer)timer=setTimeout(next,120);
        }).catch(()=>{});
      }
      return request;
    };
  }
  return {play,wrap,foreground,pending:()=>starting};
}

// One read-only startup check for the configured public capture. No user
// identifiers, query parameters, responses or tokens are written to logs.
export async function checkStudio(config,origin){
  if(!origin||!config.source||!/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin))return;
  const {Script}=await import('node:vm');
  for(const delay of [18000,20000,35000]){
    await new Promise(resolve=>setTimeout(resolve,delay));
    const checked=[];
    const read=async(path,headers={})=>{
      const r=await fetch(origin+path,{headers,redirect:'error',signal:AbortSignal.timeout(22000)});
      if(!r.ok)throw Error();
      if(path==='/live')console.log('Birthday sync',r.headers.get('x-perch-birthday')||'waiting');
      checked.push(path.split('?')[0]);
      return r.text();
    };
    try{
      const motion=await read('/motion.js');
      if(!motion.includes('const perchThanks=')&&!motion.includes('function drawHeartMe('))throw Error();
      new Script(motion);
      const [scene,page,demo,live]=await Promise.all([
        read('/scene.js'),read('/overlay?perch='+encodeURIComponent(config.source)),
        read('/preview?birthday=goal'),read('/live',{'x-perch-reporter':config.source})
      ]);
      new Script(scene);
      const state=JSON.parse(live);
      console.log('Birthday overlay',scene.includes('Super Pop Birthday Goal')&&scene.includes('if(cakeOnly)'),scene.includes('x-perch-birthday'),!!state.popcorn);
      if(!state.sync||!state.age||!page.includes('motion.js')||!demo.includes('scene.js')||!scene.includes('7934'))throw Error();
      console.log('Heart Me checks passed: signed-out Studio, preview, motion, scene and live sync. Age',state.age);
      return;
    }catch{ console.log('Heart Me checks pending. Loaded:',checked.join(' ')); }
  }
}

function showBirthdayCake(initial){
 document.title='Super Pop Birthday Goal';
 const demo=new URLSearchParams(location.search).get('rehearsal')==='1';
 const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
 const curve='M86 121 C86 53 219 38 280 101 C341 38 474 53 474 121 C474 178 352 208 280 249 C208 208 86 178 86 121Z';
 const front='M86 121 C86 178 208 208 280 249 C352 208 474 178 474 121';
 const colors={
  rim:['#fffcd1','#ffb325','#b56613','#ffe181'],panel:['#57238e','#321366','#200b46'],
  top:['#e5cdff','#c79aff','#aa74eb'],
  side:['#4b1696','#8950ec','#b17bff','#8b42df','#6c2ac3','#a668ff','#7735cf','#481492'],
  cream:['#d8b1a0','#fff3d2','#fffef0','#fff0cf','#c98e82'],
  grape:['#5524bc','#aa65ff','#ddaeff','#8846ed','#5520b6'],
  gold:['#ba5701','#fffebe','#ffcf04','#f58b00']
 };
 const grad=Object.entries(colors).map(([id,cs])=>`<linearGradient id="${id}" ${['rim','top','panel'].includes(id)?'x2="0" y2="1"':''}>${cs.map((c,i)=>`<stop offset="${i/(cs.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`).join('');
 const palette=['#ff4625','#ff8a08','#ffdb13','#65d914','#09cf92','#04cdec','#2380ff','#5450ff','#a144ff','#ff7512'];
 const places=[[154,101],[230,110],[330,110],[406,101],[193,146],[263,143],[367,146],[230,181],[332,181],[289,211]];
 const candles=places.map(([x,y],i)=>{
  const h=64-(i>6?7:0),c=palette[i];
  return `<g transform="translate(${x} ${y})">
   <ellipse rx="15" ry="5" fill="#420a8470"/><ellipse rx="11" ry="4" fill="#ede1ff"/>
   <g transform="translate(0 ${-h})">
    <rect x="-8" width="16" height="${h}" rx="4" fill="${c}" stroke="#3a1366" stroke-width="1.4"/>
    ${repeat(4,j=>`<path d="M-7 ${j*14+11}l14 -9v6l-14 9Z" fill="#fff" opacity=".26"/>`)}
    <rect x="-8" width="16" height="${h}" rx="4" fill="url(#wax)"/>
    <ellipse rx="8" ry="3.5" fill="${c}" stroke="#fff3bd" stroke-width="1.4"/>
    <path d="M0 0q-2 -6 0 -10" fill="none" stroke="#3e1a43" stroke-width="2.7"/>
    <g class="fire" style="display:none;animation-delay:-${.3*i}s"><circle cy="-18" r="26" fill="url(#halo)"/><path d="M0 -6C-16 -7 -5 -25 2 -34C2 -24 18 -11 0 -6" fill="#ff9704" stroke="#ffca18" stroke-width="1.6"/><path d="M0 -6Q-8 -9 1 -24Q9 -10 0 -6" fill="#fffde2"/></g>
   </g></g>`
 }).join('');
 const shell=(id)=>`<g id="swirl${id}"><path d="M-13 5C-17 -6 -6 -12 2 -11C12 -10 12 -1 18 1C7 5 3 15 -8 10Q-12 9 -13 5" fill="url(#${id})" stroke="${id==='cream'?'#d2a47d':'#6724b8'}" stroke-width="1"/>
 ${repeat(4,j=>`<path d="M${-11+j*2} ${-3+j*4}Q-3 ${-14+j*6} 14 1Q-2 ${-9+j*6} ${-11+j*2} ${-3+j*4}" fill="#fff" opacity=".52"/>`)}</g>`;
 const star=(x,y,s,r)=>`<use href="#candy" transform="translate(${x} ${y}) rotate(${r}) scale(${s})"/>`;
 document.body.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 -26 560 510" style="display:block" role="img" aria-label="Super Pop Birthday Goal">
 <style>.fire{animation:lick .62s ease-in-out infinite alternate}@keyframes lick{to{transform:skewX(6deg) scaleY(.88)}}</style>
 <defs>${grad}
 <linearGradient id="wax"><stop stop-opacity=".3"/><stop offset=".24" stop-color="white" stop-opacity=".55"/><stop offset=".55" stop-opacity="0"/><stop offset="1" stop-opacity=".32"/></linearGradient>
 <radialGradient id="halo"><stop stop-color="#ffda3a"/><stop offset="1" stop-color="#ffaf00" stop-opacity="0"/></radialGradient>
 ${shell('cream')}${shell('grape')}
 <path id="candy" d="M0 -14L5 -5L15 -3L8 4L9 14L0 9L-9 14L-8 4L-15 -3L-5 -5Z" fill="url(#rim)" stroke="#ac5800" stroke-linejoin="round" stroke-width="2"/>
 <path id="edge" d="${front}"/><clipPath id="cap"><path d="${curve}"/></clipPath>
 <clipPath id="sideCut"><path d="${front}v82C474 260 352 290 280 331C208 290 86 260 86 203Z"/></clipPath>
 </defs>
 <g transform="translate(0 -10)">
 <path d="${curve}" transform="translate(0 88)" fill="url(#rim)" stroke="#853a09" stroke-width="13"/>
 <path d="${curve}" transform="translate(0 83)" fill="#fff0ac" stroke="url(#rim)" stroke-width="13"/>
 <g clip-path="url(#sideCut)"><rect x="70" y="117" width="420" height="225" fill="url(#side)"/><g id="sugarSides"/></g>
 <g id="basePipe"/>
 <path id="surface" d="${curve}" fill="url(#top)" stroke="#6120ae" stroke-width="4"/>
 <g id="sugarTop" clip-path="url(#cap)"/>
 <g id="outerPipe"/><g id="innerPipe"/>
 ${candles}</g><g transform="translate(280 334) scale(.9) translate(-280 -360)">
 <rect x="12" y="360" width="536" height="140" rx="46" fill="url(#rim)" stroke="#421877" stroke-width="4"/>
 <rect x="19" y="367" width="522" height="126" rx="40" fill="url(#panel)" stroke="#ffefa4" stroke-width="2"/>
 <g text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-weight="900">
 <text x="280" y="410" font-size="37" fill="#fff7e7" textLength="463" lengthAdjust="spacingAndGlyphs">Super Pop Birthday Goal</text>
 <text id="amount" x="280" y="463" font-size="54" fill="#ffdc81">… / 5,000</text></g>
 ${repeat(10,i=>`<rect x="${65+i*43}" y="475" width="39" height="9" rx="4" fill="#754cac"/><rect class="bar" x="${65+i*43}" y="475" width="0" height="9" rx="4" fill="url(#rim)"/>`)}
 </g></svg>`;
 const byId=id=>document.getElementById(id);
 const edge=byId('edge'),surface=byId('surface');
 function pipe(path,id,n,dy,size,kind){
  const length=path.getTotalLength();
  byId(id).innerHTML=repeat(n,i=>{
   const d=(i+.5)*length/n,p=path.getPointAtLength(d),q=path.getPointAtLength(d+.8);
   const angle=Math.atan2(q.y-p.y,q.x-p.x)*180/Math.PI;
   return `<use href="#swirl${kind}" transform="translate(${p.x} ${p.y+dy}) rotate(${angle}) scale(${size})"/>`
  })
 }
 pipe(edge,'basePipe',23,77,.86,'cream');
 pipe(surface,'outerPipe',36,9,1.07,'grape');
 pipe(surface,'innerPipe',42,-5,.88,'cream');
 let seed=142;
 function rnd(){seed=seed*16807%2147483647;return seed/2147483647}
 function sugar(x,y,i){
  const c=palette[Math.floor(rnd()*palette.length)];
  return `<g transform="translate(${x},${y}) rotate(${rnd()*180})"><rect x="-3" y="-3" width="${i%3?13:7}" height="7" rx="3.5" fill="${c}" stroke="#58226d66" stroke-width="1"/><path d="M0 -1h${i%3?6:1}" stroke="white" stroke-width="1.8" opacity=".55"/></g>`
 }
 byId('sugarTop').innerHTML=repeat(113,i=>sugar(100+360*rnd(),70+164*rnd(),i));
 byId('sugarSides').innerHTML=repeat(53,i=>{
  const p=edge.getPointAtLength((i+.4)*edge.getTotalLength()/53);
  return sugar(p.x,p.y+22+41*rnd(),i)
 })+repeat(5,i=>{
  const p=edge.getPointAtLength((i+.5)*edge.getTotalLength()/5);
  return star(p.x,p.y+42,.89,i*17-32)
 });
 let last=-1;
 function draw(n){
  if(!Number.isInteger(n)||n<0||n>5000||n<=last)return;
  last=n;
  document.getElementById('amount').textContent=n.toLocaleString('en-US')+' / 5,000';
  document.querySelectorAll('.fire').forEach((g,i)=>g.style.display=n>=(i+1)*500?'':'none');
  document.querySelectorAll('.bar').forEach((g,i)=>g.setAttribute('width',39*Math.min(1,Math.max(0,n/500-i))));
  if(!demo)try{localStorage.setItem('cake10',String(n))}catch{}
 }
 if(demo){draw(0);const timer=setInterval(()=>{draw(last+500);if(last===5000)clearInterval(timer)},1200);return}
 try{const v=localStorage.getItem('cake10');if(v!==null)draw(Number(v))}catch{}
 if(initial!==null)draw(initial);
 async function update(){
  try{
   const res=await fetch('/scene.js',{cache:'no-store',signal:AbortSignal.timeout(7000)});
   if(res.ok){const m=(await res.text()).match(/^\/\/birthday=(\d+)/);if(m)draw(Number(m[1]))}
  }catch{}finally{if(last<5000)setTimeout(update,3500)}
 }
 if(last<5000)setTimeout(update,last<0?250:3000)
}

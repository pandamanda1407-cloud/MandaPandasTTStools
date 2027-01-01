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
 const colors={
  cake:['#102957','#14589d','#269ad0','#1874bc','#103d83','#101f55'],
  vanilla:['#b57731','#f6d592','#fff7da','#fff0c4','#e5b56a','#ad712d'],
  cream:['#d59e52','#fff7d5','#fffdf1','#fff4d2','#dca963'],
  gold:['#a94f19','#ffbd40','#fffbb9','#ffac24','#fffecd','#ac5718'],
  rim:['#fffada','#ffc054','#a44412','#ffdd77'],
  glaze:['#fffaf3','#fff2c9','#e8bf7a'],

  panel:['#203968','#11234a','#0b1534'],
  aqua:['#036988','#60fff4','#0dc9cc','#0068a1'],
  violet:['#482496','#d4bcff','#9063ef','#46179e'],
  sky:['#164bb6','#99edff','#388eff','#223da0'],
  mango:['#c35b0d','#fff397','#ffb517','#c26906']
 };
 const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
 const grad=Object.entries(colors).map(([id,cs])=>`<linearGradient id="${id}" ${['rim','glaze','panel'].includes(id)?'x2="0" y2="1"':''}>${cs.map((c,i)=>`<stop offset="${i/(cs.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`).join('');
 const use=(id,x,y,s=1,r=0)=>`<use href="#${id}" transform="translate(${x} ${y}) rotate(${r}) scale(${s})"/>`;
 const pearl=(x,y,r)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="url(#pearl)"/>`;
 function tier(y,r,h){
  const l=280-r,u=280+r;
  return `<g transform="translate(0 ${y})">
  <path d="M${l} 0H${u}v${h}a${r} 26 0 0 1 -${2*r} 0Z" fill="url(#${r===148?'vanilla':'cake'})" stroke="#763511" stroke-width="3"/>
  ${[h-10,h-4].map(k=>`<path d="M${l} ${k}a${r} 26 0 0 0 ${2*r} 0" fill="none" stroke="url(#gold)" stroke-width="4"/>`).join('')}
  ${repeat(7,i=>{
   const x=l+i*2*r/7,w=2*r/7,a=32+19*Math.sin(i*Math.PI/7),b=32+19*Math.sin((i+1)*Math.PI/7);
   return `<path d="M${x} ${a}q${w/2} 39 ${w} ${b-a}" fill="none" stroke="url(#gold)" stroke-width="4"/>`+pearl(x,a+3,5)
  })}
  <path d="M${l} 0 Q280 -55 ${u} 0 v19 ${repeat(14,i=>{
   const w=r/7,k=9+14*Math.abs(Math.sin(i*7)),a=19+22*Math.sin((i+1)*Math.PI/14);
   return `Q${u-w*(i+.5)} ${a+k} ${u-w*(i+1)} ${a}`
  })}Z" fill="url(#glaze)" stroke="#c19043" stroke-width="2"/>
  <ellipse cx="280" cy="0" rx="${r}" ry="25" fill="url(#cream)"/>
  ${repeat(23,i=>use('puff',280-(r-6)*Math.cos(Math.PI*i/22),19*Math.sin(Math.PI*i/22),r/188))}
  </g>`
 }
 const candles=repeat(10,i=>{
  const x=154+28*i,y=122-17*Math.pow((i-4.5)/4.5,2),h=y-48-10*Math.cos(i*1.37);
  const tint=['aqua','violet','mango','sky','aqua','violet','sky','mango','violet','aqua'][i];
  return `<g transform="translate(${x},${y-h})">
   <rect x="-7" width="14" height="${h}" fill="url(#${tint})" rx="4" stroke="#35326c" stroke-width="1.25"/>
   <rect x="-8" y="2" width="16" height="5" rx="2" fill="url(#gold)"/>
   <path d="M-4 10V${h-6}" stroke="white" stroke-opacity=".42" stroke-width="1.6"/>
   ${use('wish',0,21,.34)}${pearl(0,36,2.5)}${use('wish',0,49,.22)}
   <ellipse rx="7" ry="2.5" fill="#fff7db"/><path d="M0 0q2 -5 -1 -9" stroke="#362540" fill="none" stroke-width="2.5"/>
   <g class="fire" style="display:none;animation-delay:-${i*.23}s"><circle cy="-20" r="34" fill="url(#halo)"/><path d="M0 -6Q-19 -9 2 -35Q19 -9 0 -6" fill="#ff9016" stroke="#ffcf47" stroke-width="2"/><path d="M0 -6Q-9 -9 1 -24Q10 -9 0 -6" fill="#fffad2"/></g></g>`
 });
 document.body.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 -26 560 510" style="display:block" role="img" aria-label="Super Pop Birthday Goal">
 <style>.fire{animation:lick .67s ease-in-out infinite alternate}.shine{animation:shine 1.8s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:center}@keyframes lick{to{transform:skewX(7deg) scaleY(.86)}}@keyframes shine{to{opacity:.45;transform:scale(.48)}}</style>
 <defs>${grad}
 <radialGradient id="halo"><stop stop-color="#ffbf05"/><stop offset="1" stop-color="#ffba00" stop-opacity="0"/></radialGradient>
 <radialGradient id="pearl" cx=".35" cy=".25" r=".75"><stop stop-color="white"/><stop offset=".45" stop-color="#ffdc66"/><stop offset="1" stop-color="#a84c10"/></radialGradient>
 <g id="puff"><path d="M-19 5Q-18 -7 -5 -9Q0 -10 3 -17Q9 -13 10 -9C31 4 14 13 0 12Q-20 12 -19 5" fill="url(#cream)" stroke="#d4a352" stroke-width="1.4"/><path d="M-12 6Q-14 -1 4 -11Q-6 1 -4 9M5 9Q10 2 7 -7Q17 4 5 9" fill="#fffdf2"/></g>
 <path id="wish" d="M0 -20L6 -7L21 -5L10 5L13 20L0 13L-13 20L-10 5L-21 -5L-6 -7Z" fill="url(#rim)" stroke="#ab680c" stroke-width="1.5"/>
 <path id="star" d="M0 -25Q3 -3 19 0Q3 3 0 25Q-3 3 -19 0Q-3 -3 0 -25" fill="#fff1ad" stroke="#ffaf39" stroke-width="2"/>
 </defs>
 <g transform="translate(0 -40) translate(280 360) scale(.80) translate(-280 -360)">
 ${[[61,111,1],[92,57,.55],[486,78,.9],[521,163,.6],[40,219,.5],[503,300,.7],[41,317,.82]].map(([x,y,s],i)=>`<g transform="translate(${x} ${y})"><g class="shine" style="animation-delay:-${i*.55}s">${use('star',0,0,s)}</g></g>`).join('')}
 <ellipse cx="280" cy="341" rx="231" ry="34" fill="url(#rim)" stroke="#743410" stroke-width="4"/>
 <ellipse cx="280" cy="334" rx="227" ry="30" fill="url(#gold)"/>
 ${tier(230,197,95)}${tier(108,148,96)}${candles}
 ${repeat(11,i=>use('puff',144+27.2*i,114+21*Math.sin(Math.PI*i/10),.81))}
 ${repeat(15,i=>use('puff',93+26.7*i,222+21*Math.sin(Math.PI*i/14),1.01))}
 ${repeat(5,i=>use("wish",280+(i-2)*52,251-Math.pow(i-2,2)*3,i===2?1.14:.67,(i-2)*9))}
 ${repeat(27,i=>pearl(85+15*i,323+25*Math.sin(Math.PI*i/26),6))}

 </g><g transform="translate(280 320) scale(.9) translate(-280 -360)">
 <rect x="12" y="360" width="536" height="140" rx="46" fill="url(#rim)" stroke="#101e44" stroke-width="4"/>
 <rect x="19" y="367" width="522" height="126" rx="40" fill="url(#panel)" stroke="#ffefa4" stroke-width="2"/>
 <g text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-weight="900">
 <text x="280" y="410" font-size="37" fill="#fff7e7" textLength="463" lengthAdjust="spacingAndGlyphs">Super Pop Birthday Goal</text>
 <text id="amount" x="280" y="463" font-size="54" fill="#ffdc81">… / 5,000</text></g>
 ${repeat(10,i=>`<rect x="${65+i*43}" y="475" width="39" height="9" rx="4" fill="#40517c"/><rect class="bar" x="${65+i*43}" y="475" width="0" height="9" rx="4" fill="url(#rim)"/>`)}
 </g></svg>`;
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

// Heart Me is a companion Studio effect. The owner Site remains the only
// source of scores, gift rules and live state. Stop adding this layer when
// the upstream artwork gains the same named reaction.
export function heartFeed(config,uuid,now=Date.now){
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
      checked.push(path.split('?')[0]);
      return r.text();
    };
    try{
      const motion=await read('/motion.js');
      if(!motion.includes('const perchThanks=')&&!motion.includes('function drawHeartMe('))throw Error();
      new Script(motion);
      const [scene,page,demo,live]=await Promise.all([
        read('/scene.js'),read('/overlay?perch='+encodeURIComponent(config.source)),
        read('/preview?gift=7934'),read('/live',{'x-perch-reporter':config.source})
      ]);
      new Script(scene);
      const state=JSON.parse(live);
      if(!state.sync||!state.age||!page.includes('motion.js')||!demo.includes('scene.js')||!scene.includes('7934'))throw Error();
      console.log('Heart Me checks passed: signed-out Studio, preview, motion, scene and live sync. Age',state.age);
      return;
    }catch{ console.log('Heart Me checks pending. Loaded:',checked.join(' ')); }
  }
}

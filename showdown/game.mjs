import {randomUUID,randomInt} from 'node:crypto'
export const clean=s=>typeof s!=='string'?'':Array.from(s.replace(/[\u0000-\u001f\u007f\u200b\u202a-\u202e\u2066-\u2069]/g,'').trim()).slice(0,64).join('')
export const norm=s=>String(s).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f'’]/g,'').replace(/&/g,' and ').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/^(?:a|an|the) /,'').replace(/ /g,'')
export function match(item,input){
 let s=norm(input)
 return s?item.answers.find(a=>a.some(x=>norm(x)===s))?.[0]:null
}
export function createGame(deck,publish=()=>{}){
 let showTop=false
 function leaders(){
   const totals=new Map()
   for(const {name,id,points} of wins){
     const k=id||name
     totals.set(k,{name,points:(totals.get(k)?.points||0)+points})
   }
   return [...totals.values()].sort((a,b)=>b.points-a.points).slice(0,5)
 }
 const categories=['All categories',...new Set(deck.map(i=>i.category))]
 const available=(c=category)=>deck.map((_,i)=>i).filter(i=>!used.has(i)&&(c===categories[0]||deck[i].category===c))
 let used=new Set(),category=categories[0],seconds=30,points=1,idx=0,phase='ready',until=0,left=0,start=0,winner=null,wins=[],round=randomUUID(),sample=false,revision=0
 function draw(first=false){
   let pool=available()
   if(!pool.length)return -1
   return pool[first?0:randomInt(pool.length)]
 }
 function pick(i){
   idx=i;winner=null;phase=i<0?'done':'ready';left=until=start=0;round=randomUUID()
 }
 function run(){
   if(phase!=='ready'||idx===-1)return
   used.add(idx);start=Date.now();until=seconds?start+seconds*1000:0;phase='playing'
 }
 function expire(){
   if(phase==='playing'&&until&&Date.now()>=until){phase='time';until=0;update()}
 }
 function update(){revision++;publish()}
 function award(name,answer,handle='',id=''){
   name=clean(name)
   if(!name||!name.replace(/[\s\u200c\u200d\ufe0f]/g,''))throw Error('Enter a display name.')
   if(winner||!['playing','paused','time','reveal'].includes(phase))throw Error('That round is closed.')
   winner={name,answer,points,handle:clean(handle),id:clean(String(id)),round}
   if(!sample)wins.push(winner)
   phase='won';until=0
 }
 function incoming({name,handle,id,comment,at}){
   expire()
   if(!sample&&phase==='playing'&&Number.isFinite(at)&&at>=Math.floor(start/1000)*1000&&clean(name)){
     const hit=match(deck[idx],comment)
     if(hit){award(name,hit,handle,id);update()}
   }
 }
 function act(data){
   expire()
   if(data.round!==round)throw Error('Round changed. Try again.')
   const {cmd}=data
   if(cmd==='leaderboard'&&typeof data.visible==='boolean'){
     showTop=data.visible;publish();return
   }
   if(cmd==='reset'){
     showTop=false
     used.clear();wins=[];category=categories[0];seconds=30;points=1;sample=false;pick(0)
   }else if(cmd==='restore'&&revision===0){
     if(!Array.isArray(data.used)||!Array.isArray(data.wins))throw Error('Invalid game')
     used=new Set(data.used.filter(i=>Number.isInteger(i)&&deck[i]))
     wins=data.wins.slice(-deck.length).filter(w=>clean(w?.name)&&[1,2,5].includes(w?.points)).map(w=>({name:clean(w.name),points:w.points,id:clean(w.id),handle:clean(w.handle)}))
     pick(draw())
   }else if(cmd==='set'&&['ready','done'].includes(phase)){
     if(categories.includes(data.category)&&category!==data.category){category=data.category;pick(draw())}
     if([0,15,20,30,45,60,90].includes(data.seconds))seconds=data.seconds
     if([1,2,5].includes(data.points))points=data.points
   }else if(cmd==='start'&&phase==='ready'){run()}
   else if(cmd==='pause'&&phase==='playing'){left=until?until-Date.now():0;phase='paused';until=0}
   else if(cmd==='resume'&&phase==='paused'){phase='playing';start=Date.now();until=seconds?start+Math.max(1,left):0}
   else if(cmd==='reveal'&&['playing','time','paused'].includes(phase)){phase='reveal';until=0}
   else if(cmd==='undo'&&phase==='won'){if(!sample)wins.pop();phase='reveal';winner=null}
   else if(cmd==='next'||cmd==='skip'||cmd==='go'){
     if(idx>=0)used.add(idx)
     points=1;pick(draw())
     if(cmd==='go')run()
   }else if(cmd==='end'){if(phase!=='ready'){points=1;pick(draw())}}
   else throw Error('This action is unavailable right now.')
   update()
 }
 function state(host=false){
   const item=deck[idx],hidden=['ready','done'].includes(phase),revealed=['reveal','won'].includes(phase)
   let out={revision,round,phase,until,left,seconds,points,now:Date.now(),category:hidden?'':item.category,q:hidden?'':item.q,
     answers:revealed?item.answers.map(a=>a[0]):[],winner:winner?.name||'',answer:winner?.answer||''}
   if(showTop)out.top5=leaders()
   if(host)Object.assign(out,{item,selected:category,categories,remaining:available().length,used:[...used],wins,total:deck.length})
   return out
 }
 return {act,state,expire,incoming}
}

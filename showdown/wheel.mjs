import {randomInt,randomUUID} from 'node:crypto'

// A spin is fixed once, on the server. Only public labels and point totals go on stream.
export function makeSpin(totals,sender,roll=randomInt,preview=''){
 const pool=[...totals.values()].filter(p=>p.points>0)
 for(let i=pool.length-1;i>0;i--){const j=roll(i+1);[pool[i],pool[j]]=[pool[j],pool[i]]}
 const others=pool.filter(row=>row.id!==sender.id)
 // Space the three coal boxes throughout the strip. Keep the odds stable on small boards.
 const slots=[]
 for(let i=0;i<3;i++){
   slots.push({coal:true})
   slots.push(...pool.slice(Math.floor(i*pool.length/3),Math.floor((i+1)*pool.length/3)))
 }
 const noTransfer=!others.length||preview==='coal'||(!preview&&roll(7)===0)
 const victim=noTransfer?null:others[roll(others.length)]
 const index=victim?slots.indexOf(victim):slots.indexOf(slots.filter(row=>row.coal)[roll(3)])
 const visible={id:randomUUID(),start:Date.now(),duration:6000,settle:4000,landed:false,index,
   sender:{name:sender.name,points:totals.get(sender.id)?.points||0},
   slots:slots.map(p=>p.coal?{coal:true}:{name:p.id===sender.id?sender.name:p.name,points:p.points,self:p.id===sender.id})}
 return {visible,sender,victim}
}

export function standings(totals){
 return [...totals.values()].filter(row=>row.points>0).sort((a,b)=>b.points-a.points)
}
export function credit(totals,person,delta){
 const id=person.id||person.name
 const points=(totals.get(id)?.points||0)+delta
 if(points<0)throw Error('This point has already moved to another player.')
 if(points)totals.set(id,{id,name:person.name,points})
 else totals.delete(id)
}
export function land(totals,spin){
 if(spin.visible.landed)return
 if(spin.victim){
   credit(totals,spin.victim,-1)
   credit(totals,spin.sender,1)
 }
 spin.visible.landed=true
}

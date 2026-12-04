import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {writeFileSync} from 'node:fs';
import {createCanvas,loadImage} from '@napi-rs/canvas';

const root='https://manda-phoenix-perch.onrender.com';
async function asset(path,bytes=false){
 const response=await fetch(root+path,{signal:AbortSignal.timeout(90000)});
 assert.equal(response.status,200,path);
 return bytes?Buffer.from(await response.arrayBuffer()):response.text();
}
const [motion,manifest,studio,scene,listener]=await Promise.all([asset('/motion.js'),asset('/clips.js'),asset('/studio'),asset('/scene.js'),asset('/overlay')]);
assert.ok(studio.includes('data-action="levelUp"'));
assert.ok(motion.includes('function phoenixTeamLevelDance('),'new effect must be present in the deployed script');
assert.ok(listener.includes('/motion.js'));
assert.match(scene,/enqueue/);
const c={console,Image:class{},requestAnimationFrame:fn=>{c.frame=fn},allDurations:{levelUp:5.5,dance:5},artStage:n=>n?1:0};
c.clips=runInNewContext(manifest+';clips',c);
const start=motion.indexOf('class Firebird{');
const Type=runInNewContext(motion.slice(start,motion.indexOf('\n}',start)+2)+';Firebird',c);
runInNewContext(motion.slice(motion.indexOf('function phoenixTeamLevelDance(')),c);
const sheet=createCanvas(640,320),g=sheet.getContext('2d');
for(const age of [0,1]){
 const bird=Object.create(Type.prototype),canvas=createCanvas(160,160);
 canvas.style={visibility:'visible'};
 const pose=createCanvas(160,160);
 Object.assign(bird,{canvas,entry:createCanvas(160,160),pose,ctx:pose.getContext('2d'),screen:canvas.getContext('2d'),age,hatchAge:0,restPosition:0,images:new Map(),queue:[],fx:[],clock:0,nextPractice:999,nextWave:999,nextToddlerMove:999});
 const key=age?'toddlerLevelUp':'levelUp',clip=c.clips[key];
 const textures=new Map();
 for(const clipKey of [key,age?'toddlerWatch':'watch']){
   const atlas=await loadImage(await asset('/clips/'+clipKey+'.webp',true));
   Object.defineProperty(atlas,'complete',{value:true});
   Object.defineProperty(atlas,'naturalWidth',{value:atlas.width});textures.set(clipKey,atlas);
 }
 bird.sheetFor=name=>textures.get(name);bird.drawGround=()=>{};bird.featherStage=()=>0;
 bird.enqueue('levelUp',age);
 assert.equal(bird.key,key); assert.equal(bird.choreography.paper.length,296);
 const seen=[];
 bird.run();
 for(let i=0;i<=159;i++){
   c.frame(i*1000/30);
   if([0,20,62,116].includes(i)){
     const pixels=bird.screen.getImageData(0,0,160,160).data;
     let solid=0,transparent=0;
     for(let p=3;p<pixels.length;p+=4){solid+=pixels[p]>60;transparent+=pixels[p]===0}
     assert.ok(solid>350 && transparent>5000,'visible Phoenix on transparent background');
     const x=seen.length*160;g.drawImage(canvas,x,age*160);seen.push(solid);
   }
 }
 assert.equal(seen.length,4);
 bird.start('dance'); assert.equal(bird.choreography,null);
 console.log(key,'real art:',clip.n,'frames at',clip.fps,'fps. Opaque pixel counts at four beats:',seen.join(', '));
}
writeFileSync('team-level-contact.webp',sheet.toBuffer('image/webp',75));
const thumb=createCanvas(240,120),tc=thumb.getContext('2d');tc.drawImage(sheet,0,0,160,160,0,0,120,120);tc.drawImage(sheet,480,0,160,160,120,0,120,120);
console.log('PERCH_QA_THUMB '+thumb.toBuffer('image/webp',65).toString('base64'));
console.log('PASS: both Phoenix ages rendered the live team dance at 160px.');

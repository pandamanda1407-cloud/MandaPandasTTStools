import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script, runInNewContext} from 'node:vm';
import {withTeamLevelDance} from './team-level-renderer.mjs';

const root='https://manda-phoenix-perch.onrender.com';
async function asset(path) {
  const r=await fetch(root + path,{signal:AbortSignal.timeout(90000)});
  assert.equal(r.status,200); return r.text();
}
const source=await asset('/motion.js');
const motion=withTeamLevelDance(source);
new Script(motion);
const classStart=motion.indexOf('class Firebird{');
const classEnd=motion.indexOf('\n}',classStart)+2;
const scope={clips:{},allDurations:{levelUp:5.5,dance:4},Image:class{},console};
const clip={n:166,fps:30,d:5.5004};
for(const key of ['watch','levelUp','toddlerWatch','toddlerLevelUp','toddlerDance'])scope.clips[key]=clip;
runInNewContext(readFileSync(new URL('./team-level-dance.js',import.meta.url),'utf8'),scope);
const Type=runInNewContext(motion.slice(classStart,classEnd)+';Firebird',scope);
for(const age of [0,1]){
  const bird=Object.create(Type.prototype);
  Object.assign(bird,{age,hatchAge:0,images:new Map(),queue:[],restPosition:0,clock:0,nextPractice:60,nextWave:30,nextToddlerMove:10});
  bird.sheetFor=()=>({});
  bird.enqueue('levelUp',age);
  assert.equal(bird.key,age?'toddlerLevelUp':'levelUp');
  assert.ok(bird.choreography?.teamLevel);
  assert.equal(bird.queue.length,0);
  assert.ok(bird.end>=5.5);
  bird.start('dance');
  assert.equal(bird.key,'toddlerDance');assert.equal(bird.choreography,null);
}
const lines=source.split('\n'), classLine=lines.findIndex(l=>l.includes('class Firebird'));
console.log(lines.slice(classLine+235,classLine+410).join('\n'));
const dance=scope.phoenixTeamLevelDance('levelUp');
assert.equal(dance.paper.length,296);
let drawings=0, depth=0, peak=0;
const ctx={globalAlpha:1, save(){depth++},restore(){depth--}, translate(x,y){assert.ok(Number.isFinite(x+y));drawings++},
  rotate(){},setTransform(){},beginPath(){},moveTo(){},quadraticCurveTo(){},bezierCurveTo(){},fill(){},stroke(){},fillRect(){}};
for(let i=0;i<=165;i++){
  const t=i/30, pose=dance.sample(t,clip);
  assert.ok(Math.abs(pose.i-i)<=1); assert.ok(Number.isFinite(pose.x+pose.y+pose.angle));
  drawings=0;
  for(const front of [false,true])scope.drawPhoenixTeamPaper(ctx,dance,0,0,1,front);
  assert.equal(depth,0);
  if(i===0||i===165)assert.equal(drawings,0);
  peak=Math.max(peak,drawings);
}
assert.ok(peak>120);
console.log('PASS: stream renderer accepts the effect; 296 pieces and three hops.');

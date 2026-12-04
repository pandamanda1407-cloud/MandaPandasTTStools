import assert from 'node:assert/strict';
import {Script, runInNewContext} from 'node:vm';
import {withTeamLevelDance} from './team-level-renderer.mjs';

const base='https://manda-phoenix-perch.onrender.com';
const res=await fetch(base+'/motion.js',{signal:AbortSignal.timeout(90000)});
assert.equal(res.status,200);
const source=await res.text();
for (const line of source.split('\n').filter(line => /choreography|class Firebird|^\s*(start|run|draw)\(|this\.lastFrame=id|ctx\.translate\(stepX/.test(line))) {
  // Motion is a public static asset. These lines describe the renderer interface.
  console.log(line.trim().slice(0,1000));
}
const lines=source.split('\n');
const start=lines.findIndex(l=>l.includes('class Firebird'));
console.log(lines.slice(start,start+235).join('\n'));
const motion=withTeamLevelDance(source);
new Script(motion);
const scope={};
runInNewContext(motion.slice(motion.indexOf('function phoenixTeamLevelDance('))+';globalThis.createDance=phoenixTeamLevelDance;globalThis.drawPaper=drawPhoenixTeamPaper;',scope);
const dance=scope.createDance(), clip={n:166,fps:30};
assert.equal(dance.paper.length,296);
let drawings=0, depth=0, peak=0;
const ctx={globalAlpha:1, save(){depth++},restore(){depth--}, translate(x,y){assert.ok(Number.isFinite(x+y));drawings++},
  rotate(){},setTransform(){},beginPath(){},moveTo(){},quadraticCurveTo(){},bezierCurveTo(){},fill(){},stroke(){},fillRect(){}};
for(let i=0;i<=165;i++){
  const t=i/30, pose=dance.sample(t,clip);
  assert.ok(Math.abs(pose.i-i)<=1); assert.ok(Number.isFinite(pose.x+pose.y+pose.angle));
  drawings=0;
  for(const front of [false,true])scope.drawPaper(ctx,dance,0,0,1,front);
  assert.equal(depth,0);
  if(i===0||i===165)assert.equal(drawings,0);
  peak=Math.max(peak,drawings);
}
assert.ok(peak>120);
console.log('PASS: stream renderer accepts the effect; 296 pieces and three hops.');

import test from 'node:test';
import assert from 'node:assert/strict';
import {heartFeed,withHeartMe,withThanksPreview} from './heart-me.mjs';

test('only this feed and Heart Me can trigger, without recounting combos or retries',()=>{
  let t=0,id=0;
  const route=heartFeed({channel:'mine',source:'verified'},()=>String(++id),()=>t);
  const poll=source=>{
    const h={};
    route.headers(source,h);
    return h['x-perch-heart-me'];
  };
  const batch=[['7934','',1],['','Heart Me',2],['7934','Heart Me',1],['5586','Hearts',3],
    ['5660','Hand Heart',4],['6968','Hand Heart',5],['0','Heart',6],['0','Heart Me!',7],
    ['123','Heart Me',8]].map(([giftId,name,transaction])=>({type:'gift',name,giftId,transaction,count:10}));
  route.delivered({channel:'other'},batch);
  assert.equal(poll('verified'),undefined);
  route.delivered({channel:'mine'},batch);
  route.delivered({channel:'mine'},batch);
  assert.equal(poll('verified'),'1,2,3');
  assert.equal(poll('other'),undefined);
  t=13000;
  assert.equal(poll('verified'),undefined);
});

test('an updated native player can take over without duplicate reactions',()=>{
  const version='function drawHeartMe(g,bird,t){}';
  assert.equal(withHeartMe(version),version);
  assert.equal(withThanksPreview(version),version);
});

import assert from 'node:assert/strict';
import {mountGlobe} from './snow.js';

// Drive the same animation callback as a browser, counting the crystals drawn
// each frame. Include gifts during the lift, the snowfall and the quiet pause.
let nextFrame, draws = 0, peakDraws = 0;
let sampleDescent = false;
const beforeTurn = [], afterTurn = [];
let trackX;
const lingering = [0, 0, 0, 0, 0, 0];
function drawCrystal(_sprite, x, y, size) {
  draws++;
  if (trackX) trackX.push(x);
  if (sampleDescent && y < 255) lingering[size]++;
}
const pen = new Proxy({}, {
  get: (_, name) => name === 'drawImage' ? drawCrystal : () => {}
});
const makeCanvas = () => ({getContext: () => pen});
globalThis.document = {createElement: makeCanvas};
globalThis.devicePixelRatio = 1;
globalThis.requestAnimationFrame = fn => {
  assert.equal(nextFrame, undefined, 'Only one animation loop should be active');
  nextFrame = fn;
  return 1;
};
const root = {style: {}, clientWidth: 512, querySelector: makeCanvas};
const galaxy = mountGlobe(root);
assert.equal(nextFrame, undefined);
galaxy();
let wasHeld = false, pickups = 0, lastSnow = -Infinity, gapGiftSent = false;
const firstStroke = new Map();
for (let ms = 0; ms <= 125000; ms += ms < 3000 ? 20 : 50) {
  if (ms === 300 || ms === 3200) galaxy();
  if (!nextFrame) break;
  const run = nextFrame;
  nextFrame = undefined;
  draws = 0;
  sampleDescent = ms === 13000;
  trackX = ms === 2200 ? beforeTurn : ms === 3600 ? afterTurn : null;
  run(ms);
  peakDraws = Math.max(peakDraws, draws);
  const held = Boolean(root.style.transform);
  if (held) {
    const match = /^translateY\(([-.\d]+)%\)$/.exec(root.style.transform);
    assert(match, 'The globe should move on the vertical axis only');
    const y = Number(match[1]) * 512 / 100;
    assert(y >= -30 && y <= 0, 'Keep the rim inside the overlay and the base above its resting height');
    if (ms <= 2000) firstStroke.set(ms, y);
  }
  if (held && !wasHeld) {
    pickups++;
    assert.equal(draws, 0, 'A new pickup must start with clear glass');
    assert(ms - lastSnow >= 900, 'The snow must settle before another pickup');
  }
  if (draws) lastSnow = ms;
  if (ms === 3200) assert(!held && draws > 0, 'Snow should fall after set-down');
  if (!gapGiftSent && pickups === 1 && !held && !draws && lastSnow > 0) {
    galaxy();
    gapGiftSent = true;
  }
  wasHeld = held;
}
assert(gapGiftSent);
assert(firstStroke.get(680) < -15, 'Lift before the wrist movement');
assert(firstStroke.get(940) - firstStroke.get(1220) > 18, 'A visible upward stroke');
assert(firstStroke.get(1520) - firstStroke.get(1220) > 18, 'A visible downward stroke');
assert.equal(peakDraws, 3264, 'The three snow releases should be visible together at peak density');
// All three pulses are airborne for both snapshots, in the same draw order.
assert.equal(beforeTurn.length, peakDraws);
assert.equal(afterTurn.length, peakDraws);
const sideways = afterTurn.map((x, i) => x - beforeTurn[i]);
assert(sideways.filter(dx => dx < -30).length > 400, 'A visible current should carry flakes to the left');
assert(sideways.filter(dx => dx > 30).length > 400, 'A visible return current should carry flakes to the right');
assert(lingering.reduce((total, count) => total + count, 0) > 250, 'Snow should still be drifting through mid-globe thirteen seconds after the gift');
assert(lingering[2] > 20 && lingering[2] > 4 * lingering[5], 'Fine crystals should still be aloft after larger flakes have mostly landed');
assert.equal(pickups, 4, 'Every queued Galaxy gets one complete pickup');
assert.equal(nextFrame, undefined);
assert.equal(draws, 0);
assert.equal(root.style.transform, '');
console.log('PASS: four Galaxy gifts play separately with clear, still glass between shakes.');

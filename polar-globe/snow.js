const pickup = .68;
const wrist = 1.32;
const setDown = .78;
const snowfallSeconds = 60;
const shakeDuration = pickup + wrist + setDown;
const quietAfterLanding = .90;
// The base stays above its resting position throughout both wrist strokes.
// Heights are measured in pixels in the original 512-pixel artwork.
const verticalMotion = [
  [0, 0], [pickup, -20],
  [pickup + .26, -5], [pickup + .54, -28],
  [pickup + .84, -7], [pickup + 1.10, -24],
  [pickup + wrist, -17], [pickup + wrist + setDown, 0]
];
const tau = Math.PI * 2;
const crystalAngles = 8;
const range = (min, max) => min + Math.random() * (max - min);

function smooth(u) {
  return u * u * (3 - 2 * u);
}

function snowbankHeight(column) {
  const foot = 148 * Math.tanh((column - 255) / 145);
  return 363 - 34 * (foot / 145) ** 2;
}

function offsetAt(points, seconds) {
  for (let i = 1; i < points.length; i++) {
    const [end, to] = points[i];
    if (seconds > end) continue;
    const [start, from] = points[i - 1];
    return from + (to - from) * smooth((seconds - start) / (end - start));
  }
  return 0;
}

function crystalSprite(color, angle) {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 24;
  const pen = sprite.getContext('2d');
  pen.translate(12, 12);
  pen.rotate(angle);
  pen.strokeStyle = color;
  pen.lineWidth = 2.1;
  pen.lineCap = 'round';
  for (let branch = 0; branch < 6; branch++) {
    pen.rotate(tau / 6);
    pen.beginPath();
    pen.moveTo(0, 0);
    pen.lineTo(0, -9.8);
    pen.moveTo(-2.8, -7.6);
    pen.lineTo(0, -4.6);
    pen.lineTo(2.8, -7.6);
    pen.stroke();
  }
  pen.beginPath();
  pen.arc(0, 0, 2.6, 0, tau);
  pen.fillStyle = color;
  pen.fill();
  return sprite;
}

export function mountGlobe(root) {
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  // Six identical arms repeat every 60 degrees. Cache the turns so an entire
  // globe of spinning crystals can draw without rotating the canvas per flake.
  const sprites = ['#fff', '#e8f7ff'].map(color =>
    Array.from({length: crystalAngles}, (_, i) => crystalSprite(color, i * tau / (6 * crystalAngles)))
  );
  let particles = [];
  let liftedAt = -Infinity;
  let pendingGifts = 0;
  let readyAt = -Infinity;
  let active = false;
  let animationFrame = 0;

  function release(at, count, lift, clockwiseShare) {
    for (let i = 0; i < count; i++) {
      // Each pulse feeds two overlapping rolls. The angle describes motion
      // around the liquid in depth, projected as a wide, tilted oval.
      const direction = Math.random() < clockwiseShare ? 1 : -1;
      const center = 255 + direction * range(10, 67) + range(-18, 18);
      const radius = range(65, 155);
      const heading = range(-.25, Math.PI + .25);
      const depth = range(0, 13);
      const floor = snowbankHeight(center + radius * Math.cos(heading)) - depth;
      const y = floor - range(0, 8);
      const start = at + range(0, .28);
      const roll = Math.random();
      const size = roll < .24 ? 2 : roll < .68 ? 3 : roll < .93 ? 4 : 5;
      // Lift some snow close to the rim while the rest fills the space
      // around the bear and above the snowbank.
      const liftFraction = i % 3 === 0 ? range(.76, 1) : range(.18, 1);
      const top = y - Math.min(lift, y - range(41, 66)) * liftFraction;
      // A current needs longer to carry a crystal all the way up to the rim.
      const rise = range(.68, 1.05) + (y - top) / range(90, 145);
      const sinkSpeed = (19 + 4.1 * (size - 2)) * range(.88, 1.23);
      const drag = range(.95, 1.65);
      // Distance below the crest is v*t*t/(t+drag). Solve once for the
      // landing time, so each crystal stops exactly on its patch of snow.
      const crossing = (floor - top) / sinkSpeed;
      const fall = (crossing + Math.sqrt(crossing * crossing + 4 * drag * crossing)) / 2;
      // Smaller crystals stay in slow eddies after the heavy flakes fall.
      const carried = Math.random() < [0.78, 0.48, 0.12, 0][size - 2];
      const driftDuration = carried ? liftedAt + shakeDuration + snowfallSeconds - (start + rise) : 0;
      const landed = start + rise + driftDuration + fall;
      particles.push({
        y, size, top, floor, start, rise, fall, landed, end: landed + .40,
        sinkSpeed, drag, driftDuration, center, radius, heading, depth,
        turnRate: direction * range(.79, 1.25), decay: range(6.4, 9),
        rollHeight: radius * range(.32, .68), lean: range(-.7, .7),
        flutter: range(2, 5) * (5 / size), flutterRate: range(.45, .92),
        phase: range(0, tau), spin: range(-1.45, 1.45), alpha: range(.82, 1),
        turns: sprites[i % sprites.length]
      });
    }
  }

  function moveGlobe(now) {
    const elapsed = now - liftedAt;
    if (elapsed >= shakeDuration) {
      root.style.transform = '';
      return false;
    }
    const y = offsetAt(verticalMotion, elapsed);
    root.style.transform = 'translateY(' + y * 100 / 512 + '%)';
    return true;
  }

  function frame(stamp) {
    const now = stamp / 1000;
    if (!active && pendingGifts > 0 && now >= readyAt) {
      pendingGifts--;
      active = true;
      liftedAt = now;
      const start = now + pickup;
      release(start + .07, 1104, 290, .73);
      release(start + .51, 1344, 330, .32);
      release(start + .86, 816, 275, .59);
    }
    const moving = active && moveGlobe(now);
    const dim = Math.round(Math.max(512, Math.min(1536, root.clientWidth * devicePixelRatio)));
    if (canvas.width !== dim) canvas.width = canvas.height = dim;
    ctx.setTransform(dim / 512, 0, 0, dim / 512, 0, 0);
    ctx.clearRect(0, 0, 512, 512);
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(255, 223, 193, 193, 0, 0, tau);
    ctx.clip();
    ctx.beginPath();
    ctx.rect(52, 25, 410, 350);
    ctx.clip();
    particles = particles.filter(p => p.end > now);
    for (const p of particles) {
      const age = now - p.start;
      if (age < 0) continue;
      // Once a flake touches the bank, its position and spin stay fixed
      // while it blends into the snow already on the ground.
      const flight = Math.min(age, p.rise + p.driftDuration + p.fall);
      const sinking = Math.max(0, flight - p.rise);
      let y;
      if (flight < p.rise) {
        const u = flight / p.rise;
        const lift = smooth(u) + .38 * u * (1 - u) ** 2;
        y = p.y + (p.top - p.y) * lift;
      } else {
        const distance = p.floor - p.top;
        const driftAge = Math.min(sinking, p.driftDuration);
        const fallAge = sinking - driftAge;
        const fraction = Math.min(1, p.sinkSpeed * fallAge * fallAge / ((fallAge + p.drag) * distance));
        // Sample the same eddy position at the handoff so a settling flake
        // continues from wherever it was when the minute ended.
        const drift = Math.min(78, distance * .44) * smooth(Math.min(1, driftAge / 4))
          * (.5 + .5 * Math.sin(p.phase + .48 * p.flutterRate * driftAge));
        y = p.top + drift + (distance - drift) * fraction;
      }
      const carry = flight / (flight + 1.25);
      // Integrate a fading angular velocity. Snow continues around the roll
      // and lands where the current carried it, without retracing its ascent.
      const flowTime = -p.decay * Math.expm1(-flight / p.decay)
        + .60 * Math.expm1(-flight / .60);
      const slowCurrent = p.driftDuration ? .32 * (sinking + 3 * Math.expm1(-sinking / 3)) : 0;
      const bearing = p.heading + p.turnRate * (flowTime + slowCurrent);
      const clearance = Math.max(0, p.floor - y);
      const freeWater = smooth(Math.min(1, clearance / 55));
      const flutter = p.flutter * Math.sin(p.phase + p.flutterRate * flight);
      const column = p.center + p.radius * Math.cos(bearing) + carry * freeWater * flutter;
      const bank = snowbankHeight(column) - p.depth;
      y += (bank - p.floor) * (1 - freeWater);
      const headroom = Math.max(0, Math.min(y - 37, bank - y));
      const rollHeight = Math.min(p.rollHeight, .82 * headroom);
      y += rollHeight * Math.sin(bearing + p.lean) * carry * freeWater;
      const wall = 189 * Math.sqrt(Math.max(0, 1 - ((y - 224) / 193) ** 2));
      const insideX = 255 + wall * Math.tanh(1.22 * (column - 255) / Math.max(1, wall));
      const angle = p.phase + p.spin * (1.5 * carry + .13 * flight)
        + .30 * Math.sin(p.phase + p.flutterRate * flight);
      const turn = Math.floor(angle * 6 * crystalAngles / tau);
      const sprite = p.turns[((turn % crystalAngles) + crystalAngles) % crystalAngles];
      ctx.globalAlpha = p.alpha * Math.min(1, age / .12, (p.end - now) / (p.end - p.landed));
      ctx.drawImage(sprite, insideX - p.size / 2, y - p.size / 2, p.size, p.size);
    }
    ctx.restore();
    if (active && !moving && particles.length === 0) {
      active = false;
      readyAt = now + quietAfterLanding;
    }
    animationFrame = active || pendingGifts > 0 ? requestAnimationFrame(frame) : 0;
  }

  return function shake() {
    pendingGifts++;
    if (!animationFrame) animationFrame = requestAnimationFrame(frame);
  };
}

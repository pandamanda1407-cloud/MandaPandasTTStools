const pickup = .68;
const wrist = 1.82;
const setDown = .78;
// Offsets from the held position, in artwork pixels. Vertical turns fall
// between the horizontal ones so the hand traces a shallow, continuous arc.
const across = [[0,0],[.28,12],[.62,-11],[1.00,10],[1.37,-7],[1.64,2],[wrist,0]];
const bob = [[0,0],[.15,-2.8],[.46,1.7],[.81,-2.2],[1.17,1.1],[1.54,-1.3],[wrist,0]];
const tau = Math.PI * 2;
const range = (min, max) => min + Math.random() * (max - min);

function smooth(u) {
  return u * u * (3 - 2 * u);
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

function crystalSprite(color) {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 64;
  const pen = sprite.getContext('2d');
  pen.translate(32, 32);
  pen.strokeStyle = color;
  pen.lineWidth = 5;
  pen.lineCap = 'round';
  for (let branch = 0; branch < 6; branch++) {
    pen.rotate(tau / 6);
    pen.beginPath();
    pen.moveTo(0, 0);
    pen.lineTo(0, -26);
    pen.moveTo(-7, -20);
    pen.lineTo(0, -12);
    pen.lineTo(7, -20);
    pen.stroke();
  }
  return sprite;
}

export function mountGlobe(root) {
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const sprites = ['#fff', '#e8f7ff'].map(crystalSprite);
  let particles = [];
  let liftedAt = -Infinity;
  let shakeCount = 0;
  let nextPickup = 0;
  let lastFlurry = -1;
  let animationFrame = 0;

  function release(at, count, direction, lift) {
    for (let i = 0; i < count; i++) {
      const x = range(111, 401);
      const bank = 363 - 34 * ((x - 255) / 145) ** 2;
      const y = bank - range(0, 15);
      const start = at + range(0, .10);
      const rise = range(.70, 1.48);
      const fall = range(3.4, 6.5);
      const roll = Math.random();
      particles.push({
        x, y, start, rise, fall, end: start + rise + fall,
        top: Math.max(55, y - lift * range(.30, 1)),
        finishY: bank - range(0, 13), sweep: direction * range(15, 44),
        travel: direction * range(8, 23), drift: range(5, 15),
        phase: range(0, tau), spin: range(-3, 3), alpha: range(.74, 1),
        size: roll < .24 ? 2 : roll < .68 ? 3 : roll < .93 ? 4 : 5,
        sprite: sprites[i % sprites.length]
      });
    }
  }

  function lift(now, count) {
    liftedAt = now;
    shakeCount = count;
    nextPickup = 0;
    lastFlurry = -1;
  }

  function moveGlobe(now) {
    let elapsed = now - liftedAt;
    let lowerAt = pickup + shakeCount * wrist;
    if (elapsed >= lowerAt + setDown) {
      root.style.transform = '';
      if (!nextPickup) return false;
      lift(now, nextPickup);
      elapsed = 0;
      lowerAt = pickup + shakeCount * wrist;
    }
    let held = 1, x = 0, y = 0;
    if (elapsed < pickup) {
      held = smooth(elapsed / pickup);
    } else if (elapsed < lowerAt) {
      const cycle = Math.floor((elapsed - pickup) / wrist);
      const age = elapsed - pickup - cycle * wrist;
      x = offsetAt(across, age);
      y = offsetAt(bob, age);
      if (cycle !== lastFlurry) {
        lastFlurry = cycle;
        const start = liftedAt + pickup + cycle * wrist;
        release(start + .07, 47, -1, 175);
        release(start + .34, 55, 1, 228);
        release(start + .70, 40, -1, 193);
        release(start + 1.08, 27, 1, 154);
      }
    } else {
      held = 1 - smooth((elapsed - lowerAt) / setDown);
    }
    x -= 2 * held;
    y -= 24 * held;
    root.style.transform = 'translate(' + x * 100 / 512 + '%,' + y * 100 / 512 + '%) scale(' + (1 + .009 * held) + ')';
    return true;
  }

  function frame(stamp) {
    const now = stamp / 1000;
    const moving = moveGlobe(now);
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
      const rise = Math.min(1, age / p.rise);
      const fall = Math.max(0, (age - p.rise) / p.fall);
      const y = p.y + (p.top - p.y) * Math.sin(rise * Math.PI / 2)
        + (p.finishY - p.top) * fall ** 1.42;
      const x = p.x + p.travel * rise + p.sweep * Math.sin(rise * Math.PI)
        + p.drift * (Math.sin(p.phase + age * 2) - Math.sin(p.phase)) * Math.min(1, age * 2);
      const wall = 189 * Math.sqrt(Math.max(0, 1 - ((y - 224) / 193) ** 2));
      ctx.save();
      ctx.translate(255 + wall * Math.tanh((x - 255) / Math.max(1, wall)), y);
      ctx.rotate(p.phase + age * p.spin);
      ctx.globalAlpha = p.alpha * Math.min(1, age / .12, (p.end - now) / .44);
      ctx.drawImage(p.sprite, -p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    }
    ctx.restore();
    animationFrame = particles.length || moving ? requestAnimationFrame(frame) : 0;
  }

  return function shake() {
    const now = performance.now() / 1000;
    const lowerAt = liftedAt + pickup + shakeCount * wrist;
    if (now < lowerAt) shakeCount++;
    else if (now < lowerAt + setDown) nextPickup++;
    else lift(now, nextPickup + 1);
    if (!animationFrame) animationFrame = requestAnimationFrame(frame);
  };
}

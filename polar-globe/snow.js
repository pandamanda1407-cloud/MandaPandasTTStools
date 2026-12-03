const pickup = .68;
const wrist = 1.32;
const setDown = .78;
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

  function release(at, count, lift) {
    for (let i = 0; i < count; i++) {
      const x = range(100, 410);
      const bank = 363 - 34 * ((x - 255) / 145) ** 2;
      const y = bank - range(0, 15);
      const start = at + range(0, .18);
      const rise = range(.57, 1.36);
      const fall = range(2.5, 4.3);
      const landed = start + rise + fall;
      const roll = Math.random();
      const spread = range(-1, 1);
      // Lift some snow close to the rim while the rest fills the space
      // around the bear and above the snowbank.
      const liftFraction = i % 3 === 0 ? range(.76, 1) : range(.18, 1);
      particles.push({
        x, y, start, rise, fall, landed, end: landed + .40,
        top: y - Math.min(lift, y - range(41, 66)) * liftFraction,
        finishY: bank - range(0, 13), sweep: spread * range(23, 74),
        travel: spread * range(10, 35), drift: range(7, 21),
        phase: range(0, tau), spin: range(-3, 3), alpha: range(.82, 1),
        size: roll < .24 ? 2 : roll < .68 ? 3 : roll < .93 ? 4 : 5,
        turns: sprites[i % sprites.length]
      });
    }
  }

  function moveGlobe(now) {
    const elapsed = now - liftedAt;
    if (elapsed >= pickup + wrist + setDown) {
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
      release(start + .07, 1104, 290);
      release(start + .51, 1344, 330);
      release(start + .86, 816, 275);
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
      const flight = Math.min(age, p.rise + p.fall);
      const rise = Math.min(1, flight / p.rise);
      const fall = Math.min(1, Math.max(0, (flight - p.rise) / p.fall));
      const y = p.y + (p.top - p.y) * Math.sin(rise * Math.PI / 2)
        + (p.finishY - p.top) * smooth(fall);
      const x = p.x + p.travel * rise + p.sweep * Math.sin(rise * Math.PI)
        + p.drift * (Math.sin(p.phase + flight * 2) - Math.sin(p.phase)) * Math.min(1, flight * 2) * (1 - smooth(fall));
      const wall = 189 * Math.sqrt(Math.max(0, 1 - ((y - 224) / 193) ** 2));
      const insideX = 255 + wall * Math.tanh(1.22 * (x - 255) / Math.max(1, wall));
      const turn = Math.floor((p.phase + flight * p.spin) * 6 * crystalAngles / tau);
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

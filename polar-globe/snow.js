// Horizontal travel in the artwork's 512-pixel coordinate system.
// A short pull to the left anticipates the first large stroke.
const strokes = [
  [0, 0], [.23, -10], [.44, 28], [.49, 28], [.73, -26],
  [.78, -26], [1.01, 21], [1.24, -14], [1.45, 7], [1.69, 0]
];
const shakeDuration = strokes[strokes.length - 1][0];
const tau = Math.PI * 2;
const range = (min, max) => min + Math.random() * (max - min);

function offsetAt(seconds, initialOffset) {
  if (seconds < 0 || seconds >= shakeDuration) return 0;
  for (let i = 1; i < strokes.length; i++) {
    const [end, to] = strokes[i];
    if (seconds > end) continue;
    const [start, previous] = strokes[i - 1];
    const from = i === 1 ? initialOffset : previous;
    const u = (seconds - start) / (end - start);
    return from + (to - from) * u * u * (3 - 2 * u);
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
  let lastGift = -Infinity;
  let initialOffset = 0;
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
        finishY: bank - range(0, 13), sweep: direction * range(27, 80),
        travel: direction * range(12, 39), drift: range(5, 18),
        phase: range(0, tau), spin: range(-3, 3), alpha: range(.74, 1),
        size: roll < .24 ? 2 : roll < .68 ? 3 : roll < .93 ? 4 : 5,
        sprite: sprites[i % sprites.length]
      });
    }
  }

  function frame(stamp) {
    const now = stamp / 1000;
    const elapsed = now - lastGift;
    const offset = offsetAt(elapsed, initialOffset);
    root.style.transform = offset ? 'translateX(' + (offset * 100 / 512) + '%)' : '';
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
    animationFrame = particles.length || elapsed < shakeDuration ? requestAnimationFrame(frame) : 0;
  }

  return function shake() {
    const now = performance.now() / 1000;
    initialOffset = offsetAt(now - lastGift, initialOffset);
    lastGift = now;
    particles = particles.filter(p => p.end > now).slice(-400);
    // Snow drags behind the glass on each forceful change of direction.
    release(now + .25, 85, -1, 222);
    release(now + .50, 95, 1, 283);
    release(now + .80, 65, -1, 231);
    if (!animationFrame) animationFrame = requestAnimationFrame(frame);
  };
}

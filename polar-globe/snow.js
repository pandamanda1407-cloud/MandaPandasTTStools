const pickup = .68;
const wrist = 1.32;
const setDown = .78;
const quietAfterLanding = .90;
// Offsets from the held position, in artwork pixels. Vertical turns fall
// between the horizontal ones so the hand traces a shallow, continuous arc.
const across = [[0,0],[.32,12],[.78,-11],[wrist,0]];
const bob = [[0,0],[.20,-2.8],[.54,1.7],[.99,-1.4],[wrist,0]];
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
  let pendingGifts = 0;
  let readyAt = -Infinity;
  let active = false;
  let animationFrame = 0;

  function release(at, count, direction, lift) {
    for (let i = 0; i < count; i++) {
      const x = range(111, 401);
      const bank = 363 - 34 * ((x - 255) / 145) ** 2;
      const y = bank - range(0, 15);
      const start = at + range(0, .10);
      const rise = range(.66, 1.20);
      const fall = range(2.5, 4.3);
      const landed = start + rise + fall;
      const roll = Math.random();
      particles.push({
        x, y, start, rise, fall, landed, end: landed + .40,
        top: Math.max(55, y - lift * range(.30, 1)),
        finishY: bank - range(0, 13), sweep: direction * range(15, 44),
        travel: direction * range(8, 23), drift: range(5, 15),
        phase: range(0, tau), spin: range(-3, 3), alpha: range(.74, 1),
        size: roll < .24 ? 2 : roll < .68 ? 3 : roll < .93 ? 4 : 5,
        sprite: sprites[i % sprites.length]
      });
    }
  }

  function moveGlobe(now) {
    const elapsed = now - liftedAt;
    const lowerAt = pickup + wrist;
    if (elapsed >= lowerAt + setDown) {
      root.style.transform = '';
      return false;
    }
    let held = 1, x = 0, y = 0;
    if (elapsed < pickup) {
      held = smooth(elapsed / pickup);
    } else if (elapsed < lowerAt) {
      const age = elapsed - pickup;
      x = offsetAt(across, age);
      y = offsetAt(bob, age);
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
    if (!active && pendingGifts > 0 && now >= readyAt) {
      pendingGifts--;
      active = true;
      liftedAt = now;
      const start = now + pickup;
      release(start + .07, 47, -1, 175);
      release(start + .39, 55, 1, 228);
      release(start + .83, 34, -1, 175);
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
      ctx.save();
      ctx.translate(255 + wall * Math.tanh((x - 255) / Math.max(1, wall)), y);
      ctx.rotate(p.phase + flight * p.spin);
      ctx.globalAlpha = p.alpha * Math.min(1, age / .12, (p.end - now) / (p.end - p.landed));
      ctx.drawImage(p.sprite, -p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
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

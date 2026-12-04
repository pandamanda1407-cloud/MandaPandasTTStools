// Team level-ups keep the original wing dance and add three increasingly high hops.
function phoenixTeamLevelDance() {
  const beats = [
    {time: 0.24, length: 0.64, height: 12, count: 72},
    {time: 1.57, length: 0.74, height: 19, count: 96},
    {time: 3.04, length: 0.86, height: 26, count: 128}
  ];
  const palette = ['#ffd04c', '#ff72bb', '#a588ff', '#5ce1ff', '#72f5bf', '#fff4c2'];
  let state = 41875;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const paper = [];
  for (const beat of beats) {
    for (let i = 0; i < beat.count; i++) {
      const side = i % 2 ? 1 : -1;
      paper.push({
        start: beat.time + random() * 0.21, life: 1.54 + random() * 0.66,
        x: 160 - side * (97 + random() * 33), y: 202 + random() * 33,
        vx: side * (22 + random() * 104), vy: -(135 + random() * 104),
        gravity: 124 + random() * 52, phase: random() * Math.PI * 2,
        spin: (2.5 + random() * 5) * side, size: 2.3 + random() * 2.1,
        color: palette[Math.floor(random() * palette.length)], shape: i % 11,
        front: i % 4 === 0
      });
    }
  }
  return {
    key: 'team-level-confetti', duration: 5.5, paper, elapsed: 0,
    sample(t, clip) {
      this.elapsed = t;
      let y = 0, x = 0, angle = 0;
      for (const [index, beat] of beats.entries()) {
        const phase = (t - beat.time) / beat.length;
        if (phase < 0 || phase > 1) continue;
        const arc = Math.sin(Math.PI * phase);
        const side = index === 1 ? -1 : 1;
        y = -beat.height * arc;
        x = side * arc * (index === 2 ? 2 : 4);
        angle = side * Math.sin(Math.PI * 2 * phase) * 0.041 * arc;
        break;
      }
      return {i: Math.min(clip.n - 1, Math.max(0, Math.floor(t * clip.fps))),
        x, y, angle, side: 1, lift: -y};
    }
  };
}

function drawPhoenixTeamPaper(ctx, choreography, originX, originY, scale, front) {
  if (choreography?.key !== 'team-level-confetti') return;
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, originX, originY);
  for (const p of choreography.paper) {
    const age = choreography.elapsed - p.start;
    if (p.front !== front || age < 0 || age >= p.life) continue;
    const turn = p.phase + age * p.spin;
    const x = p.x + p.vx * (1 - Math.exp(-0.56 * age)) / 0.56 + Math.sin(turn) * age * 4;
    const y = p.y + p.vy * age + 0.5 * p.gravity * age * age;
    if (front && ((x - 160) / 60) ** 2 + ((y - 143) / 77) ** 2 < 1) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.globalAlpha *= Math.min(1, age / 0.055, (p.life - age) / 0.36);
    ctx.fillStyle = ctx.strokeStyle = p.color;
    if (p.shape === 0) {
      const s = p.size * 1.38;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.quadraticCurveTo(s * 0.15, -s * 0.16, s, 0);
      ctx.quadraticCurveTo(s * 0.16, s * 0.15, 0, s);
      ctx.quadraticCurveTo(-s * 0.15, s * 0.16, -s, 0);
      ctx.quadraticCurveTo(-s * 0.16, -s * 0.15, 0, -s);
      ctx.fill();
    } else if (p.shape === 1 || p.shape === 2) {
      const s = p.size;
      ctx.lineWidth = 1.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-s, -2 * s);
      ctx.bezierCurveTo(2 * s, -s, -2 * s, s, s, 2 * s);
      ctx.stroke();
    } else {
      const w = p.size * (0.32 + 0.68 * Math.abs(Math.cos(turn)));
      ctx.fillRect(-w * 0.5, -p.size, w, p.size * 2);
    }
    ctx.restore();
  }
  ctx.restore();
}

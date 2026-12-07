// The artwork stays unchanged. Only mapped bulbs and the star gain light.
// lights.json coordinates and sizes are fractions of the artwork width/height.
const FONTS = {
  clean: '"Segoe UI", Arial, sans-serif',
  rounded: '"Trebuchet MS", "Segoe UI", sans-serif',
  elegant: 'Georgia, "Times New Roman", serif',
  bold: 'Impact, "Arial Black", "DejaVu Sans Condensed", sans-serif'
};

const DEFAULT_STATE = {
  settings: { gift: { name: 'Rose' }, quantity: 100, showText: true, font: 'clean', textColor: '#fff7ec', textSize: 32 },
  goal: { count: 0, remaining: 100, progress: 0, complete: false }
};

let mappingPromise;
const seededFraction = seed => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};

function loadMapping() {
  mappingPromise ||= fetch('/assets/lights.json', { cache: 'no-cache' })
    .then(r => { if (!r.ok) throw new Error('Light placement unavailable'); return r.json(); })
    .then(data => {
      const validPoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
      const bulbs = (Array.isArray(data.bulbs) ? data.bulbs : []).filter(validPoint).map((p, i) => {
        const seed = i + p.x * 17 + p.y * 29;
        return {
          ...p, size: Math.min(.05, Math.max(.003, Number(p.size) || .012)), phase: Number(p.phase) || i * 2.399,
          // Stable individual periods keep adjacent bulbs from pulsing together.
          twinklePeriod: 2500 + seededFraction(seed) * 3500,
          glintPeriod: 8500 + seededFraction(seed + 73) * 5500,
          glintOffset: seededFraction(seed + 139) * 14000
        };
      }).sort((a, b) => b.y - a.y || a.x - b.x);
      return { ...data, bulbs, star: validPoint(data.star) ? { ...data.star, size: Number(data.star.size) || .14 } : null };
    });
  return mappingPromise;
}

export function giftGoalText(state, previewProgress = null) {
  const settings = state?.settings || DEFAULT_STATE.settings;
  const goal = state?.goal || DEFAULT_STATE.goal;
  const target = Math.max(1, Math.floor(Number(settings.quantity) || Number(goal.target) || 100));
  const preview = typeof previewProgress === 'number' && Number.isFinite(previewProgress);
  const complete = preview ? previewProgress >= 1 : Boolean(goal.complete);
  if (complete) return 'Tree fully lit!';
  const remaining = preview ? Math.max(0, target - Math.round(target * previewProgress)) : Math.max(0, Number(goal.remaining) || 0);
  let name = String(settings.gift?.name || 'gift').trim();
  if (remaining !== 1 && /^(rose|gift|donut|heart|candy cane)$/i.test(name)) name += 's';
  return `${remaining.toLocaleString()} more ${name} to light the tree`;
}

export class TwinkleTree extends HTMLElement {
  constructor() {
    super();
    this._state = DEFAULT_STATE;
    this._preview = null;
    this._mapping = { bulbs: [], star: null };
    this._loaded = false;
    this._lastFrame = 0;
    this._dimensions = { width: 0, height: 0 };
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <style>
        :host{display:block;position:relative;width:100%;height:100%;min-width:0;min-height:0;contain:layout style}
        *{box-sizing:border-box}.shell{height:100%;width:100%;display:grid;grid-template-rows:minmax(0,1fr) auto;gap:2px;overflow:hidden}
        .art{display:flex;align-items:center;justify-content:center;position:relative;min-height:0;min-width:0;overflow:hidden}
        .frame{position:relative;flex:none;opacity:0;transition:opacity .35s ease}.frame.ready{opacity:1}.frame img{display:block;width:100%;height:100%;object-fit:contain;user-select:none;-webkit-user-drag:none}
        canvas{position:absolute;inset:0;display:block;width:100%;height:100%;pointer-events:none}
        .goal-text{position:relative;text-align:center;padding:0 8px 3px;margin:0;max-width:100%;overflow-wrap:anywhere;font-size:var(--text-size,26px);line-height:1.23;font-family:var(--text-font,"Segoe UI",Arial,sans-serif);font-weight:600;color:var(--text-color,#fff7ec);text-shadow:0 2px 5px rgba(0,0,0,.95),0 0 2px rgba(0,0,0,.9),1px 0 1px rgba(0,0,0,.65),-1px 0 1px rgba(0,0,0,.65);letter-spacing:.01em}
        .goal-text.elegant{font-weight:400}.goal-text.bold{font-weight:400;letter-spacing:.025em}.goal-text[hidden]{display:none}
        .loading{position:absolute;left:12%;right:12%;top:45%;text-align:center;font:12px/1.6 "Segoe UI",sans-serif;color:#aac1c4;letter-spacing:.02em}.loading[hidden]{display:none}
        @media(prefers-reduced-motion:reduce){.frame{transition:none}}
      </style>
      <div class="shell"><div class="art"><div class="frame"><img alt="Snowy Christmas tree with red baubles and three small crystal gun ornaments" draggable="false"><canvas aria-hidden="true"></canvas></div><span class="loading">Preparing your tree…</span></div><p class="goal-text"></p></div>`;
    this._art = this.shadowRoot.querySelector('.art');
    this._frame = this.shadowRoot.querySelector('.frame');
    this._image = this.shadowRoot.querySelector('img');
    this._canvas = this.shadowRoot.querySelector('canvas');
    this._context = this._canvas.getContext('2d');
    this._text = this.shadowRoot.querySelector('.goal-text');
    this._loading = this.shadowRoot.querySelector('.loading');
    this._reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._tick = t => {
      if (!this.isConnected) return;
      if (t - this._lastFrame >= 32) {
        if (!document.hidden) this.drawLights(t);
        this._lastFrame = t;
      }
      this._raf = requestAnimationFrame(this._tick);
    };
  }

  connectedCallback() {
    this._resizeObserver.observe(this._art);
    if (!this._image.src) {
      this._image.onload = () => {
        this._loaded = true;
        this._loading.hidden = true;
        this._frame.classList.add('ready');
        this.resize();
        this.dispatchEvent(new CustomEvent('tree-ready'));
      };
      this._image.onerror = () => {
        this._loading.textContent = 'Tree artwork is unavailable. Reopen the app to try again.';
        this.dispatchEvent(new CustomEvent('tree-error'));
      };
      this._image.src = '/assets/tree.png';
      loadMapping().then(mapping => { this._mapping = mapping; this.drawLights(); }).catch(error => {
        console.warn(error.message);
        this.dispatchEvent(new CustomEvent('tree-lights-error'));
      });
    }
    this.renderText();
    cancelAnimationFrame(this._raf);
    this._raf = requestAnimationFrame(this._tick);
  }

  disconnectedCallback() {
    this._resizeObserver.disconnect();
    cancelAnimationFrame(this._raf);
  }

  set state(value) {
    if (!value?.settings || !value?.goal) return;
    this._state = value;
    this.renderText();
    this.drawLights();
  }

  get state() { return this._state; }
  set previewProgress(value) {
    this._preview = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : null;
    this.renderText();
    this.drawLights();
  }
  get previewProgress() { return this._preview; }

  renderText() {
    const settings = this._state.settings || {};
    this._text.hidden = !settings.showText;
    this._text.className = `goal-text ${Object.hasOwn(FONTS, settings.font) ? settings.font : 'clean'}`;
    this._text.style.setProperty('--text-font', FONTS[settings.font] || FONTS.clean);
    this._text.style.setProperty('--text-color', /^#[0-9a-f]{6}$/i.test(settings.textColor) ? settings.textColor : '#fff7ec');
    this._text.textContent = giftGoalText(this._state, this._preview);
    this.resize();
  }

  resize() {
    if (!this.isConnected) return;
    const bounds = this.getBoundingClientRect();
    const textScale = Math.min(1.75, Math.max(.45, bounds.width / 640));
    const textSize = Math.max(12, Math.min(80, (Number(this._state.settings?.textSize) || 32) * textScale));
    this._text.style.setProperty('--text-size', `${textSize}px`);
    if (!this._loaded) return;
    const available = this._art.getBoundingClientRect();
    const ratio = this._image.naturalWidth / this._image.naturalHeight;
    const width = Math.max(0, Math.min(available.width, available.height * ratio));
    const height = ratio ? width / ratio : 0;
    if (!width || !height) return;
    this._frame.style.width = `${width}px`;
    this._frame.style.height = `${height}px`;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pixelWidth = Math.round(width * dpr), pixelHeight = Math.round(height * dpr);
    if (this._canvas.width !== pixelWidth || this._canvas.height !== pixelHeight) {
      this._canvas.width = pixelWidth;
      this._canvas.height = pixelHeight;
    }
    this._dimensions = { width, height, dpr };
    this.drawLights();
  }

  drawLights(time = performance.now()) {
    const { width, height, dpr } = this._dimensions;
    if (!width || !height || !this._context) return;
    const ctx = this._context;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const progress = this._preview ?? Math.max(0, Math.min(1, Number(this._state.goal.progress) || 0));
    const complete = this._preview === null ? Boolean(this._state.goal.complete) : this._preview >= 1;
    const bulbs = this._mapping.bulbs;
    const litCount = complete ? bulbs.length : Math.floor(progress * bulbs.length);
    const reducedMotion = this._reducedMotion.matches;
    const motionTime = reducedMotion ? 0 : time;
    const glints = [];
    for (let i = 0; i < litCount; i++) {
      const b = bulbs[i];
      const x = b.x * width, y = b.y * height;
      const radius = Math.max(.7, b.size * width / 2);
      const wave = .5 + .5 * Math.sin(motionTime * Math.PI * 2 / b.twinklePeriod + b.phase);
      const swell = wave * wave * (3 - 2 * wave);
      const brightness = reducedMotion ? .9 : .29 + .71 * swell;
      const haloRadius = radius * (reducedMotion ? 6 : 4.6 + 2.4 * swell);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((Number(b.angle) || 0) * Math.PI / 180);
      ctx.globalAlpha = brightness;
      const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, haloRadius);
      halo.addColorStop(0, 'rgba(255,228,161,.8)');
      halo.addColorStop(.18, 'rgba(255,185,66,.39)');
      halo.addColorStop(.48, 'rgba(255,166,44,.14)');
      halo.addColorStop(1, 'rgba(255,150,25,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();ctx.arc(0, 0, haloRadius, 0, Math.PI * 2);ctx.fill();
      const core = ctx.createRadialGradient(-radius * .15, -radius * .3, 0, 0, 0, radius * 1.65);
      core.addColorStop(0, '#fffef1');core.addColorStop(.32, '#fff3c4');core.addColorStop(.65, '#ffd77b');core.addColorStop(1, 'rgba(255,164,46,.35)');
      ctx.fillStyle = core;
      ctx.beginPath();ctx.ellipse(0, 0, radius * .8, radius * 1.45, 0, 0, Math.PI * 2);ctx.fill();
      ctx.fillStyle = 'rgba(255,255,240,.8)';
      ctx.beginPath();ctx.ellipse(-radius * .2, -radius * .4, radius * .23, radius * .6, 0, 0, Math.PI * 2);ctx.fill();
      ctx.restore();
      if (!reducedMotion) {
        // A soft, one-second glint stays attached to this earned bulb.
        const position = (motionTime + b.glintOffset) % b.glintPeriod;
        const distance = Math.abs(position - b.glintPeriod / 2);
        if (distance < 500) {
          const pulse = .5 + .5 * Math.cos(Math.PI * distance / 500);
          glints.push({ x, y, radius, strength: pulse * pulse, rotation: b.phase * .17 });
        }
      }
    }
    // Keep sparkle sparse, even when many independent cycles happen to overlap.
    glints.sort((a, b) => b.strength - a.strength);
    for (const glint of glints.slice(0, 3)) this.drawGlint(ctx, glint);
    if (complete && this._mapping.star) this.drawStar(ctx, this._mapping.star, width, height, motionTime);
  }

  drawGlint(ctx, { x, y, radius, strength, rotation }) {
    const reach = radius * (2.2 + strength * 1.3);
    const waist = radius * .24;
    ctx.save();ctx.translate(x, y);ctx.rotate(rotation);
    ctx.globalAlpha = strength * .7;
    ctx.fillStyle = '#fff4d4';ctx.shadowColor = '#ffd58b';ctx.shadowBlur = radius * 1.5;
    ctx.beginPath();ctx.moveTo(0, -reach);
    ctx.quadraticCurveTo(waist, -waist, reach * .7, 0);
    ctx.quadraticCurveTo(waist, waist, 0, reach);
    ctx.quadraticCurveTo(-waist, waist, -reach * .7, 0);
    ctx.quadraticCurveTo(-waist, -waist, 0, -reach);
    ctx.closePath();ctx.fill();ctx.restore();
  }

  drawStar(ctx, star, width, height, time) {
    const x = star.x * width, y = star.y * height, radius = Math.max(8, star.size * width / 2);
    const breathe = .85 + Math.sin(time * .0009) * .08;
    ctx.save();ctx.translate(x, y);ctx.globalAlpha = breathe;
    // Keep the soft halo inside the transparent artwork canvas so a star
    // near its top edge never develops a visibly rectangular glow cutoff.
    const haloRadius = Math.max(radius, Math.min(radius * 1.8, y * .98));
    const halo = ctx.createRadialGradient(0, 0, radius * .15, 0, 0, haloRadius);
    halo.addColorStop(0, 'rgba(255,240,187,.53)');halo.addColorStop(.37, 'rgba(255,207,118,.34)');halo.addColorStop(.7, 'rgba(245,183,71,.10)');halo.addColorStop(1, 'rgba(255,174,55,0)');
    ctx.fillStyle = halo;ctx.beginPath();ctx.arc(0, 0, haloRadius, 0, Math.PI * 2);ctx.fill();
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const r = i % 2 ? radius * .42 : radius; const px = Math.cos(a) * r, py = Math.sin(a) * r; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.closePath();ctx.fillStyle = 'rgba(255,224,153,.3)';ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,203,.82)';ctx.lineWidth = Math.max(.6, radius * .025);ctx.shadowColor = '#ffe2a2';ctx.shadowBlur = radius * .2;ctx.stroke();ctx.shadowBlur = 0;
    const center = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * .45);
    center.addColorStop(0, 'rgba(255,255,238,.95)');center.addColorStop(.17, 'rgba(255,241,194,.75)');center.addColorStop(1, 'rgba(255,220,142,0)');
    ctx.fillStyle = center;ctx.beginPath();ctx.arc(0, 0, radius * .45, 0, Math.PI * 2);ctx.fill();
    ctx.restore();
  }
}

if (!customElements.get('twinkle-tree')) customElements.define('twinkle-tree', TwinkleTree);

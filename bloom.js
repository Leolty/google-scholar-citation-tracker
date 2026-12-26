// The bloom: one dot per citation, oldest at the centre, laid out like the seeds
// of a sunflower. Hollow dots around the edge are what's left to the next milestone.

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const MAX_DOTS = 5000;

class Bloom {
  constructor(canvas, { hole = 78, onHover, onFrame } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.hole = hole;
    this.onFrame = onFrame;
    this.rate = 170;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.front = this.frontTarget = 0; // dots filled so far
    this.lit = this.litTarget = 0;     // dots from here on are highlighted
    this.bands = null;                 // colour by year: [{ from, color }], newest last
    this.bandMix = this.bandTarget = 0;
    this.ripples = [];
    this.pointer = null;
    this.dots = [];
    canvas.addEventListener('pointermove', (e) => {
      const box = canvas.getBoundingClientRect();
      this.pointer = { x: e.clientX - box.left, y: e.clientY - box.top };
      onHover?.(this.pick());
      this.wake();
    });
    canvas.addEventListener('pointerleave', () => { this.pointer = this.picked = null; onHover?.(null); this.wake(); });
    canvas.addEventListener('click', () => { if (this.pointer) this.ripple(this.pointer.x, this.pointer.y); });
  }

  // count: citations now. goal: next milestone.
  layout(count, goal, size = this.canvas.clientWidth, ratio = Math.max(2, devicePixelRatio || 1)) {
    const before = this.dots;
    this.size = size;
    this.canvas.width = this.canvas.height = this.size * ratio;
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.per = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((p) => goal / p <= MAX_DOTS) || 1000;
    this.count = count;
    const total = Math.ceil(goal / this.per);
    const q = 1.3; // below 2, newer dots get a little more room than old ones
    const outer = this.size / 2 - 5;
    const inner = this.hole ** q;
    const span = outer ** q - inner;
    this.dots = Array.from({ length: total }, (_, i) => {
      const r = (inner + (span * (i + 0.5)) / total) ** (1 / q);
      const a = i * GOLDEN_ANGLE;
      const room = Math.sqrt((2 * Math.PI * r * span * r ** (1 - q)) / (total * q));
      return { x: this.size / 2 + r * Math.cos(a), y: this.size / 2 + r * Math.sin(a), a, r: Math.min(13, room * 0.43), on: before[i]?.on ?? 0, lit: before[i]?.lit ?? 0, age: i / Math.max(1, count / this.per) };
    });
  }

  paint(palette) {
    this.palette = palette;
    this.colors = Array.from({ length: 24 }, (_, a) => [palette.old(a / 23), palette.lit(a / 23)]);
    this.wake();
  }

  // front: how many citations to fill in. lit: highlight the ones after this many.
  // bands: true to colour by year.
  show({ front, lit, bands = false, jump = false, rate = 170 }) {
    this.bandTarget = bands && this.bands ? 1 : 0;
    this.rate = rate;
    this.frontTarget = front / this.per;
    this.litTarget = lit / this.per;
    if (jump || this.still) {
      this.front = this.frontTarget;
      this.lit = this.litTarget;
      this.bandMix = this.bandTarget;
      this.dots.forEach((d, i) => { d.on = i < this.front ? 1 : 0; d.lit = i >= this.lit ? 1 : 0; });
    }
    this.wake();
  }

  ripple(x = this.size / 2, y = this.size / 2) {
    if (this.still) return;
    this.ripples.push({ x, y, start: performance.now() });
    this.wake();
  }

  pick() {
    this.picked = null;
    if (!this.pointer) return null;
    let best = null;
    let distance = 14;
    this.dots.forEach((d, i) => {
      const gap = Math.hypot(d.x - this.pointer.x, d.y - this.pointer.y);
      if (gap < distance && i < this.frontTarget) { distance = gap; best = i; }
    });
    this.picked = best;
    return best === null ? null : Math.min(this.count, (best + 1) * this.per);
  }

  wake() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  frame(now) {
    const dt = Math.min(48, now - this.last);
    this.last = now;
    const ease = (rate) => 1 - Math.exp(-dt / rate);
    const moving = this.draw(now, ease);
    this.running = moving;
    if (moving) requestAnimationFrame((t) => this.frame(t));
  }

  draw(now, ease) {
    const { ctx, dots, palette } = this;
    if (!palette) return false;
    let moving = false;
    for (const [key, target, rate] of [['front', this.frontTarget, this.rate], ['lit', this.litTarget, 150]]) {
      const gap = target - this[key];
      // Ease in, but keep a minimum speed so the last few dots don't crawl.
      const step = Math.max(Math.abs(gap) * ease(rate), ease(1000) * 14);
      this[key] = step >= Math.abs(gap) ? target : this[key] + Math.sign(gap) * step;
      if (this[key] !== target) moving = true;
    }
    const mixGap = this.bandTarget - this.bandMix;
    this.bandMix = Math.abs(mixGap) < 0.02 ? this.bandTarget : this.bandMix + mixGap * ease(140);
    if (this.bandMix !== this.bandTarget) moving = true;
    let band = 0;

    this.onFrame?.(Math.round(this.front * this.per));
    this.ripples = this.ripples.filter((r) => now - r.start < 1100);
    if (this.ripples.length) moving = true;

    ctx.clearRect(0, 0, this.size, this.size);
    dots.forEach((d, i) => {
      const on = i < this.front ? 1 : 0;
      const lit = i >= this.lit ? 1 : 0;
      d.on += (on - d.on) * ease(90);
      d.lit += (lit - d.lit) * ease(110);
      if (Math.abs(on - d.on) > 0.01 || Math.abs(lit - d.lit) > 0.01) moving = true;

      let swell = 1;
      let { x, y } = d;
      if (this.pointer) {
        const gap = Math.hypot(x - this.pointer.x, y - this.pointer.y);
        if (gap < 46) swell += 1.1 * (1 - gap / 46) ** 2;
      }
      for (const wave of this.ripples) {
        const age = (now - wave.start) / 1100;
        const edge = Math.abs(Math.hypot(d.x - wave.x, d.y - wave.y) - age * this.size * 1.1);
        if (edge < 34) swell += 0.9 * (1 - edge / 34) * (1 - age);
      }
      if (d.on < 0.98) {
        ctx.globalAlpha = 0.6 * (1 - d.on);
        ctx.fillStyle = palette.ink;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1.2, d.r * 0.27) * swell, 0, 7);
        ctx.fill();
      }
      if (d.on > 0.02) {
        const [dim, bright] = this.colors[Math.min(23, Math.round(Math.min(1, d.age) * 23))];
        const r = d.r * d.on * swell;
        while (this.bands?.[band + 1]?.from <= i * this.per) band++;
        for (const [color, alpha] of [[dim, 1], [this.bands?.[band].color, this.bandMix], [bright, d.lit]]) {
          if (alpha < 0.02 || (color === dim && d.lit > 0.98)) continue;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.ellipse(x, y, r * 1.12, r * 0.9, d.a, 0, 7);
          ctx.fill();
        }
      }
    });
    ctx.globalAlpha = 1;
    const picked = dots[this.picked];
    if (picked) {
      ctx.fillStyle = palette.ground;
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(picked.x, picked.y, Math.max(5, picked.r * 1.9), 0, 7);
      ctx.fill();
      ctx.stroke();
    }
    return moving;
  }
}

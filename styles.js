// The popup's looks. Each one draws the same history its own way, and each has to
// pass one test: cover the numbers, and you can still see where it's heading.
//
// A style is a Scene with two static functions:
//   plan(model, w, h, palette)  works out the layout once. Returns { stops, ... }, where a
//                               stop is a moment you can point at: { x, count, lines }
//   paint(ctx, plan, palette, view)
//     view.built    0 to 1 while it appears
//     view.at       the stop we're looking at; slides between them and rests on the last
//     view.arrived  0 to 1 while new citations land
//     view.landed   how many citations have landed so far
//     view.shown    the count to show
// model: { points, count, goal, range, base }, where base is the count at your last visit

const STYLES = {
  bloom: { name: 'Bloom', note: 'Grows dot by dot' },
  watercolor: { name: 'Watercolor', note: 'Washes on rough paper' },
  ink: { name: 'Ink', note: 'One pull of the brush' },
  oil: { name: 'Oil', note: 'Thick paint, turning sky' },
  print: { name: 'Print', note: 'Three inks and some grain' },
  simple: { name: 'Simple', note: 'One number, one line' },
  poster: { name: 'Poster', note: 'Bigger number, bigger type' },
  journal: { name: 'Journal', note: 'Set like a page from a paper' },
  ticker: { name: 'Ticker', note: 'Your citations as a stock' }
};
const DEFAULT_STYLE = 'bloom';
const styleOf = (data) => (STYLES[data.popupStyle] ? data.popupStyle : DEFAULT_STYLE);

/* Words */

const onDay = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const inMonth = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
const shortDate = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const dayRange = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const betweenDays = (start, end) => dayRange.formatRange(start, end - 1);
const gainText = (gain) => (gain ? formatChange(gain) : 'no change');
const sinceThen = (n) => (n > 0 ? `${formatCount(n)} since then` : n < 0 ? `${formatCount(-n)} fewer since` : 'same as today');

/* Motion */

const clamp = (x) => Math.min(1, Math.max(0, x));
const easeOut = (x) => 1 - (1 - clamp(x)) ** 3;
const easeInOut = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const pop = (x) => 1 + 2.7 * (clamp(x) - 1) ** 3 + 1.7 * (clamp(x) - 1) ** 2; // a little too far, then back
// Item i of n takes its turn as a whole goes from 0 to 1. overlap: how much they share it.
const turnOf = (whole, i, n, overlap = 0.6) => clamp((whole - (1 - overlap) * (i / Math.max(1, n))) / overlap);
const between = (a, b, share) => a + (b - a) * share;

/* The scene every style is built on */

class Scene {
  constructor(host, { onFocus, onCount }) {
    const canvas = (this.canvas = document.createElement('canvas'));
    for (const [name, value] of Object.entries({ role: 'slider', tabindex: 0, 'aria-label': 'Look back in time', 'aria-valuemin': 1 })) canvas.setAttribute(name, value);
    host.replaceChildren(canvas);
    this.ctx = canvas.getContext('2d');
    this.onFocus = onFocus;
    this.onCount = onCount;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.focus = null; // index of the stop you point at

    canvas.addEventListener('pointermove', (e) => {
      const box = canvas.getBoundingClientRect();
      if (this.plan) this.point(e.clientX - box.left, e.clientY - box.top);
    });
    for (const type of ['pointerleave', 'blur']) canvas.addEventListener(type, () => this.leave());
    canvas.addEventListener('keydown', (e) => {
      const last = this.plan.stops.length - 1;
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -Infinity, End: Infinity }[e.key];
      if (!step) return;
      e.preventDefault();
      const stride = Math.max(1, Math.round(last / 30)); // long histories in about 30 presses
      this.look(Math.max(0, Math.min(last, (this.focus ?? last) + step * stride)));
    });
  }

  // from: the count to arrive from, when there are new citations to show off.
  update(model, palette, { intro = false, from = model.count } = {}) {
    const appear = intro || this.model?.range !== model.range;
    const { canvas } = this;
    Object.assign(this, { model, palette, from, focus: null, w: canvas.clientWidth, h: canvas.clientHeight });
    const ratio = Math.max(2, devicePixelRatio || 1);
    canvas.width = this.w * ratio;
    canvas.height = this.h * ratio;
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.plan = this.constructor.plan(model, this.w, this.h, palette);
    this.built = appear && !this.still ? 0 : 1;
    this.arrived = from !== model.count && !this.still ? 0 : 1;
    this.at = this.built ? this.plan.stops.length - 1 : 0;
    canvas.setAttribute('aria-valuemax', this.plan.stops.length);
    this.describe();
    this.render();
    this.wake();
  }

  point(x, y) { this.look(this.constructor.hit(this.plan, x, y)); }
  leave() { this.look(null); }

  // Looks at a stop, or at today with null.
  look(index) {
    if (!this.plan || index === this.focus) return;
    this.focus = index;
    this.describe();
    this.onFocus(index === null ? null : this.plan.stops[index]);
    this.wake();
  }

  describe() {
    const { stops } = this.plan;
    const index = this.focus ?? stops.length - 1;
    this.canvas.setAttribute('aria-valuenow', index + 1);
    this.canvas.setAttribute('aria-valuetext', `${formatCount(stops[index].count)} citations, ${this.focus === null ? 'today' : stops[index].lines.join(', ')}`);
  }

  wake() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame((now) => this.tick(now));
  }

  tick(now) {
    // A replaced scene stops here, so it can't overwrite the next one's number.
    if (!this.canvas.isConnected) return;
    const dt = Math.min(100, Math.max(0, now - this.last)); // keeps to time on a busy computer
    this.last = now;
    const end = this.plan.stops.length - 1;
    const target = this.focus ?? end;
    this.arrived = clamp(this.arrived + dt / 700);
    if (this.built < 1) {
      this.built = clamp(this.built + dt / 380);
      this.at = end * easeInOut(this.built);
    } else {
      const gap = target - this.at;
      this.at = this.still || Math.abs(gap) < 0.01 ? target : this.at + gap * (1 - Math.exp(-dt / 75));
    }
    this.render();
    this.running = this.busy(now) || this.built < 1 || this.arrived < 1 || this.at !== target;
    if (this.running) requestAnimationFrame((next) => this.tick(next));
  }

  // For styles with movement or details of their own
  busy() { return false; }
  extras() { return {}; }

  render() {
    const { ctx, plan, palette, model, from, built, at, arrived } = this;
    const landed = Math.round(between(from, model.count, easeInOut(arrived)));
    const shown = this.focus === null ? model.count : plan.stops[this.focus].count; // the number never waits
    ctx.clearRect(0, 0, this.w, this.h);
    this.constructor.paint(ctx, plan, palette, { built, at, arrived, landed, shown, ...this.extras() });
    if (this.focus === null && !this.naming) this.onCount(shown);
  }

  // The stop nearest the pointer.
  static hit({ stops }, x) {
    return stops.reduce((best, stop, i) => (Math.abs(stop.x - x) < Math.abs(stops[best].x - x) ? i : best), 0);
  }
}

/* Shared layout */

// The history inside the range, starting from the count it began with. Always at least two points.
function lineOf({ points, range }) {
  const from = rangeStart(points, range);
  const inside = points.filter((p) => p.t >= from);
  const line = from > points[0].t ? [{ t: from, v: countAt(points, from) }, ...inside] : inside;
  return line.length > 1 ? line : [{ t: line[0].t - DAY_MS, v: line[0].v }, ...line];
}

const lineStops = (line, x, count) => line.map((p, i) => ({ x: x(p.t), count: p.v, lines: i < line.length - 1 ? [onDay(p.t), sinceThen(count - p.v)] : [onDay(p.t)] }));

// Where a sliding view.at sits on a list of points.
function along(list, at, read) {
  const i = Math.min(list.length - 1, Math.floor(at));
  const next = list[i + 1];
  return next ? between(read(list[i]), read(next), at - i) : read(list[i]);
}

// A scale for things that climb behind the number: whatever sits under the number's
// corner of the card stays below it, and the rest may rise to the top.
const CORNER = { width: 212, height: 112 };
function climb(marks, { floor, top, zero, corner = CORNER.height, width = CORNER.width }) {
  const values = marks.map((m) => m.v);
  const high = Math.max(...values);
  const low = zero ? 0 : Math.min(...values);
  const share = (v) => (high > low ? (v - low) / (high - low) : 0.62); // no change: level, part of the way up
  for (const m of marks) if (m.x < width && share(m.v) > 0) top = Math.max(top, floor - (floor - corner) / share(m.v));
  return (v) => floor - (floor - top) * share(v);
}

// Dates along the bottom: the two ends, or each new year in a long history.
const endMarks = (start, left, right) => [
  { x: left, text: (Date.now() - start > 300 * DAY_MS ? inMonth : shortDate)(start), align: 'left' },
  { x: right, text: 'Today', align: 'right' }
];
function dateMarks(start, end, x, left, right) {
  if (end - start < 500 * DAY_MS) return endMarks(start, left, right);
  const years = [];
  for (let year = new Date(start).getFullYear() + 1; year <= new Date(end).getFullYear(); year++) {
    years.push({ x: Math.max(left, x(new Date(year, 0, 1).getTime())), text: String(year), align: 'left' });
  }
  const every = Math.ceil(years.length / 7);
  return years.filter((y, i) => (years.length - 1 - i) % every === 0 && y.x < right - 26);
}

function writeMarks(ctx, marks, y, font, color) {
  ctx.font = `12px ${font}`;
  ctx.fillStyle = color;
  for (const { x, text, align } of marks) {
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  }
}

/* Bloom: a dot for every citation, oldest at the centre, laid out like the seeds of a
   sunflower. Hollow dots are what's left to the next milestone. The columns below climb
   with your total; sliding along them rewinds the flower. */

const SPIRAL = Math.PI * (3 - Math.sqrt(5)); // how a sunflower packs its seeds
const WAVE_MS = 800; // how long a ripple takes to cross the flower
const PER_DOT = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

class BloomScene extends Scene {
  constructor(host, hooks) {
    super(host, hooks);
    this.ripples = [];
    this.naming = null; // the dot you point at
    this.canvas.addEventListener('click', () => { if (this.pointer) this.ripple(this.pointer.x, this.pointer.y); });
  }

  update(model, palette, options) {
    this.naming = null;
    super.update(model, palette, options);
    this.greeted = this.arrived === 1;
  }

  point(x, y) {
    this.pointer = { x, y };
    const { dots, per, size } = this.plan;
    if (y > size) {
      this.name(null);
      return this.look(this.constructor.hit(this.plan, x));
    }
    this.look(null);
    let nearest = null;
    let distance = 14;
    dots.forEach((d, i) => {
      const gap = Math.hypot(d.x - x, d.y - y);
      if (gap < distance && i * per < this.model.count) { distance = gap; nearest = i; }
    });
    this.name(nearest);
    this.wake();
  }

  leave() {
    this.pointer = null;
    this.name(null);
    this.look(null);
    this.wake();
  }

  name(dot) {
    if (dot === this.naming) return;
    this.naming = dot;
    if (dot === null) return this.onFocus(null);
    const n = Math.min(this.model.count, (dot + 1) * this.plan.per);
    this.onFocus({ title: `#${formatCount(n)}`, lines: ['arrived by', onDay(arrivalOf(this.model.points, n))] });
  }

  ripple(x = this.w / 2, y = this.plan.size / 2) {
    if (this.still) return;
    this.ripples.push({ x, y, start: performance.now() });
    this.wake();
  }

  busy(now) {
    if (!this.greeted) {
      this.greeted = true;
      this.ripple(); // here come the new ones
    }
    this.ripples = this.ripples.filter((r) => now - r.start < WAVE_MS);
    return this.ripples.length > 0;
  }

  extras() { return { pointer: this.pointer, naming: this.naming, ripples: this.ripples, now: performance.now() }; }

  static plan(model, w, h, palette) {
    const { points, range, count } = model;
    const all = range === 'all';
    const goal = nextMilestone(count);
    const per = PER_DOT.find((p) => goal / p <= 5000) ?? Math.ceil(goal / 5000);
    const parts = splitInto(points, range, { 10: 10, 30: 30, 180: 26, all: 48 }[range]);
    const size = Math.min(w, h - 88);
    const middle = w / 2;

    // In the all-time view, dots and columns share a colour per year.
    const thisYear = new Date().getFullYear();
    const firstYear = new Date(points[0].t).getFullYear();
    const shadeOf = (year) => palette.year(thisYear > firstYear ? (year - firstYear) / (thisYear - firstYear) : 1);
    const years = Array.from({ length: thisYear - firstYear + 1 }, (_, i) => ({ from: i ? countAt(points, new Date(firstYear + i, 0, 1).getTime()) : 0, color: shadeOf(firstYear + i) }));

    const q = 1.3; // below 2, so newer dots get a little more room than old ones
    const outer = size / 2 - 5;
    const inner = (size * 0.224) ** q;
    const spread = outer ** q - inner;
    const total = Math.ceil(goal / per);
    let year = 0;
    const dots = Array.from({ length: total }, (_, i) => {
      const r = (inner + (spread * (i + 0.5)) / total) ** (1 / q);
      const a = i * SPIRAL;
      const room = Math.sqrt((2 * Math.PI * r * spread * r ** (1 - q)) / (total * q));
      const age = Math.min(1, (i * per) / count);
      while (years[year + 1]?.from <= i * per) year++;
      return { x: middle + r * Math.cos(a), y: size / 2 + r * Math.sin(a), a, r: Math.min(13, room * 0.43), color: all ? years[year].color : palette.old(Math.round(age * 23) / 23), lit: palette.lit(Math.round(age * 23) / 23) };
    });

    const floor = h - 18;
    const tall = floor - size - 10;
    const totals = [...parts.map((p) => p.to), parts[0].from];
    const low = all ? 0 : Math.min(...totals);
    const high = Math.max(...totals);
    const height = (v) => (high > low ? 5 + (tall - 5) * ((v - low) / (high - low)) : tall * 0.62);
    const step = Math.min(64, w / parts.length);
    const left = w - step * parts.length;
    const columns = parts.map((p, i) => ({ x: left + i * step, y: floor - height(p.to), added: Math.max(0, height(p.to) - height(p.from)), color: all ? shadeOf(new Date(p.start).getFullYear()) : palette.old(0.75) }));
    const x = (t) => left + ((t - parts[0].start) / (parts.at(-1).end - parts[0].start)) * (w - left);
    return {
      size, dots, per, columns, floor, all, wide: step - Math.max(1.5, step * 0.14),
      marks: dateMarks(parts[0].start, parts.at(-1).end, x, 0, w),
      since: all ? Infinity : parts[0].from,
      stops: parts.map((p, i) => ({ x: left + (i + 0.5) * step, count: p.to, from: p.from, lines: [betweenDays(p.start, p.end), gainText(p.gain)] }))
    };
  }

  static paint(ctx, plan, palette, { at, landed, pointer, naming, ripples = [], now = 0 }) {
    const { size, dots, per, columns, stops, floor, wide } = plan;
    const front = Math.min(landed, along(stops, at, (s) => s.count)) / per;
    const looking = at < stops.length - 1 ? stops[Math.round(at)] : null;
    const lit = (looking ? looking.from : plan.since) / per;

    dots.forEach((d, i) => {
      let swell = 1;
      if (pointer) {
        const gap = Math.hypot(d.x - pointer.x, d.y - pointer.y);
        if (gap < 46) swell += 1.1 * (1 - gap / 46) ** 2;
      }
      for (const wave of ripples) {
        const age = (now - wave.start) / WAVE_MS;
        const edge = Math.abs(Math.hypot(d.x - wave.x, d.y - wave.y) - age * size * 1.1);
        if (edge < 34) swell += 0.9 * (1 - edge / 34) * (1 - age);
      }
      ctx.beginPath();
      if (i < front) {
        ctx.fillStyle = i >= lit ? d.lit : d.color;
        ctx.ellipse(d.x, d.y, d.r * 1.12 * swell, d.r * 0.9 * swell, d.a, 0, 7);
        ctx.fill();
      } else {
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = palette.ink;
        ctx.arc(d.x, d.y, Math.max(1.2, d.r * 0.27) * swell, 0, 7);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    });
    const named = dots[naming];
    if (named) {
      ctx.fillStyle = palette.ground;
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(named.x, named.y, Math.max(5, named.r * 1.9), 0, 7);
      ctx.fill();
      ctx.stroke();
    }

    columns.forEach((c, i) => {
      ctx.globalAlpha = 0.28 + 0.72 * clamp(at - i + 1);
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.roundRect(c.x, c.y, wide, floor - c.y, Math.min(3, wide / 3));
      ctx.fill();
      if (plan.all || !c.added) return;
      ctx.fillStyle = palette.lit(0.6); // what this stretch added
      ctx.beginPath();
      ctx.roundRect(c.x, c.y, wide, Math.max(2, c.added), Math.min(3, wide / 3));
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    writeMarks(ctx, plan.marks, floor + 14, palette.mainFont, palette.muted);
  }
}

/* Painted styles: your history is the line of the land, made by the painters in paint.js.
   A plain underpainting shows at once, and the picture is brushed over it. */

class PaintedScene extends Scene {
  // Each painter's habits: how high it reaches, how big its sun is and how much it smooths the line.
  static how = null;

  static plan(model, w, h) {
    const { lead, radius, soft, bars, inset = 0, clear = 14 } = this.how;
    const above = model.card ? 0 : 44; // the buttons
    const foot = h - (model.card ? 34 : 152); // the figures
    const right = w - inset;
    const line = lineOf(model);
    const parts = bars && splitInto(model.points, model.range, bars);
    const start = parts ? parts[0].start : line[0].t;
    const end = parts ? parts.at(-1).end : line.at(-1).t;
    const x = (t) => ((t - start) / Math.max(1, end - start)) * right;
    const marks = parts ? parts.map((p, i) => ({ x: (i * w) / parts.length, v: p.to })) : line.map((p) => ({ x: x(p.t), v: p.v }));
    const reach = [...marks];
    const next = parts ? -1 : marks.findIndex((m) => m.x > CORNER.width);
    if (next > 0) { // a steep stretch has to clear the number too, not just its two ends
      const [a, b] = [marks[next - 1], marks[next]];
      reach.push({ x: CORNER.width - 1, v: between(a.v, b.v, (CORNER.width - a.x) / (b.x - a.x)) });
    }
    const y = climb(reach, { floor: foot - 42, top: above + lead, zero: model.range === 'all', corner: above + CORNER.height + clear });
    for (const m of marks) m.y = y(m.v);

    let top = new Float32Array(w + 1);
    for (let i = 0, p = 0; i <= w; i++) {
      while (marks[p + 1] && marks[p + 1].x <= i) p++;
      const [a, b] = [marks[p], marks[p + 1]];
      top[i] = parts || !b ? a.y : between(a.y, b.y, clamp((i - a.x) / Math.max(0.01, b.x - a.x)));
    }
    for (let pass = 0; pass < 2 && soft; pass++) {
      top = top.map((_, i) => {
        const reach = Math.min(soft, i, w - i); // the ends stay put
        let sum = 0;
        for (let j = i - reach; j <= i + reach; j++) sum += top[j];
        return sum / (2 * reach + 1);
      });
    }

    const stops = parts
      ? parts.map((p, i) => ({ x: ((i + 0.5) * w) / parts.length, count: p.to, lines: [betweenDays(p.start, p.end), gainText(p.gain)] }))
      : lineStops(line, x, model.count);
    const sun = openSky(top, w, above + CORNER.height, radius);
    const tip = { x: Math.min(right, w - 14), y: top[Math.round(right)] };
    const random = randomFrom(21);
    const flecks = [];
    const fresh = Math.min(40, Math.max(0, model.count - (model.base ?? model.count)));
    for (let tries = 0; flecks.length < fresh && tries < 2000; tries++) { // spattered around today, in open sky
      const away = 12 + (50 + tries) * random();
      const angle = Math.PI * (0.35 + 0.85 * random());
      const f = { x: tip.x + Math.cos(angle) * away, y: tip.y - Math.sin(angle) * away * 0.8, r: 1.1 + 2.4 * random() ** 2, turn: random() * 3 };
      const open = f.x > 8 && f.x < w - 6 && f.y > above + 6 && f.y < top[Math.round(f.x)] - 5 && !(f.x < CORNER.width && f.y < above + CORNER.height);
      if (open && flecks.every((o) => Math.hypot(o.x - f.x, o.y - f.y) > o.r + f.r + 2)) flecks.push(f);
    }
    return {
      w, h, top, foot, right, stops, sun, flecks, bars: parts && marks.map((m) => m.y),
      markY: model.card ? h - 12 : foot + 24,
      marks: model.bare ? [] : dateMarks(start, end, x, 18, w - 18)
    };
  }

  // The finished painting, k pixels to every CSS pixel.
  static picture({ w, h, top, foot, right, sun, bars }, palette, k) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
    const line = Float32Array.from({ length: canvas.width }, (_, i) => along(top, Math.min(w, i / k), (y) => y) * k);
    this.how.painter(canvas.getContext('2d'), canvas.width, canvas.height, {
      top: line, k, foot: foot * k, end: right * k, bars: bars?.map((y) => y * k), sun: { x: sun.x * k, y: sun.y * k }, c: palette.paint
    });
    return canvas;
  }

  update(model, palette, options) {
    const previous = this.plan?.picture ?? this.plan?.previous;
    super.update(model, palette, options);
    const { plan } = this;
    if (previous) {
      plan.previous = previous; // stays up until the new one is ready
      this.render();
    }
    const recipe = [this.w, this.h, plan.foot, plan.sun, palette.paint, Array.from(plan.top, Math.round), plan.bars];
    keptPicture(`${this.constructor.how.painter.name}/${model.range}`, recipe, () => this.constructor.picture(plan, palette, 2)).then((picture) => {
      if (this.plan !== plan) return;
      plan.picture = picture;
      this.wake();
    });
  }

  // The painting runs on under the buttons and figures, but only the land itself is a way back in time.
  point(x, y) {
    if (y > 46 && y < this.plan.foot + 30) super.point(x, y);
    else this.look(null);
  }

  tick(now) {
    if (this.plan.picture) return super.tick(now);
    this.running = false;
  }

  static paint(ctx, plan, palette, { built, at, arrived }) {
    const { w, h, top, picture, previous, stops, flecks, marks, markY } = plan;
    const whole = (image) => ctx.drawImage(image, 0, 0, w, h);
    const last = at >= stops.length - 1;
    const x = last ? w : along(stops, at, (s) => s.x);
    ctx.fillStyle = palette.ground;
    ctx.fillRect(0, 0, w, h);
    if (palette.land) {
      ctx.fillStyle = palette.land;
      ctx.beginPath();
      ctx.moveTo(0, h);
      top.forEach((y, i) => ctx.lineTo(i, y));
      ctx.lineTo(w, h);
      ctx.fill();
    }
    if (previous && (built < 1 || !picture)) whole(previous);
    if (picture && last) whole(picture);
    else if (picture) {
      if (built === 1) { // what hasn't happened yet stays a faint sketch
        ctx.globalAlpha = 0.24;
        whole(picture);
      }
      const k = picture.width / w;
      const slice = (from, to, alpha) => {
        const [a, b] = [Math.max(0, Math.round(from)), Math.min(w, Math.round(to))];
        if (b <= a) return;
        ctx.globalAlpha = alpha;
        ctx.drawImage(picture, a * k, 0, (b - a) * k, picture.height, a, 0, b - a, h);
      };
      const wet = built < 1 ? 60 : 20; // the brush's soft edge
      slice(0, x - wet / 2, 1);
      for (let i = 1; i < wet; i += 2) slice(x - wet / 2 + i - 1, x - wet / 2 + i + 1, 1 - easeInOut(i / wet));
      ctx.globalAlpha = 1;
      if (built === 1) {
        ctx.beginPath();
        ctx.arc(x, along(top, x, (y) => y), 5.5, 0, 7);
        ctx.fillStyle = palette.ink;
        ctx.strokeStyle = palette.ground;
        ctx.lineWidth = 2.5;
        ctx.fill();
        ctx.stroke();
      }
    }
    if (picture && last) { // a fleck of paint for each new citation
      ctx.fillStyle = palette.fleck;
      flecks.forEach((f, i) => {
        const size = pop(turnOf(arrived, i, flecks.length)) * f.r;
        if (size <= 0) return;
        ctx.beginPath();
        ctx.ellipse(f.x, f.y, size * 1.12, size * 0.9, f.turn, 0, 7);
        ctx.fill();
      });
    }
    writeMarks(ctx, marks, markY, palette.mainFont, palette.onDeepSoft ?? palette.muted);
  }
}

// Somewhere for the sun: clear of the number, over the land, and as near to today as fits.
function openSky(top, w, corner, r) {
  let best = { score: -Infinity };
  for (let x = r + 12; x <= w - r - 8; x += 6) {
    const roof = x - r < CORNER.width ? corner + r + 4 : corner - 62 + r;
    const room = top[Math.round(x)] - roof;
    const score = Math.min(room, r * 1.5) + x * 0.12;
    if (score > best.score) best = { score, x, y: roof + Math.max(0, Math.min(room - r * 0.7, 90)) * 0.34 };
  }
  return { x: best.x, y: best.y };
}

// Paintings are kept between visits, one per style and range, so only a new count needs painting.
async function keptPicture(slot, recipe, make) {
  let hash = 7;
  for (const letter of JSON.stringify(recipe)) hash = (Math.imul(hash, 31) + letter.charCodeAt(0)) | 0;
  const url = `https://pictures.invalid/${slot}?${hash >>> 0}`;
  let shelf = null;
  try {
    shelf = await caches.open('pictures');
    const kept = await shelf.match(url);
    if (kept) return await createImageBitmap(await kept.blob());
  } catch { /* paint it again */ }
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve))); // the number shows first
  const canvas = make();
  canvas.toBlob(async (blob) => {
    try {
      await shelf?.delete(url, { ignoreSearch: true });
      await shelf?.put(url, new Response(blob));
    } catch { /* no room: it is painted again next time */ }
  }, 'image/webp', 0.94);
  return canvas;
}

class WatercolorScene extends PaintedScene { static how = { painter: watercolor, lead: 34, radius: 25, soft: 2 }; }
class InkScene extends PaintedScene { static how = { painter: ink, lead: 62, radius: 45, soft: 8, inset: 40, clear: 34 }; }
class OilScene extends PaintedScene { static how = { painter: oil, lead: 42, radius: 40, soft: 5 }; }
class PrintScene extends PaintedScene { static how = { painter: print, lead: 40, radius: 72, bars: 10 }; }

/* Simple: one line, labelled where it starts and where it is now */

class SimpleScene extends Scene {
  static plan(model, w, h) {
    const line = lineOf(model);
    const start = line[0].t;
    const span = Math.max(1, line.at(-1).t - start);
    const x = (t) => 4 + ((t - start) / span) * (w - 12);
    const y = climb(line.map((p) => ({ x: Infinity, v: p.v })), { floor: h - 34, top: 12, zero: model.range === 'all' });
    const above = Math.min(...line.filter((p) => x(p.t) < 48).map((p) => y(p.v))) - 11;
    return { w, h, line: line.map((p) => ({ x: x(p.t), y: y(p.v) })), first: { text: formatCount(line[0].v), y: above > 12 ? above : y(line[0].v) + 30 }, marks: endMarks(start, 0, w), stops: lineStops(line, x, model.count) };
  }

  static paint(ctx, { w, h, line, first, marks }, palette, { built, at }) {
    const floor = h - 22;
    const px = along(line, at, (p) => p.x);
    const py = along(line, at, (p) => p.y);
    const trace = () => {
      ctx.beginPath();
      for (const p of line) ctx.lineTo(p.x, p.y);
    };
    // What's after the moment you point at stays, but fades.
    for (const [from, to, alpha] of [[0, px, 1], [px, built < 1 ? px : w, 0.25]]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(from ? from : -4, 0, to - from + (from ? 0 : 4), h);
      ctx.clip();
      ctx.globalAlpha = alpha;
      trace();
      ctx.lineTo(line.at(-1).x, floor);
      ctx.lineTo(line[0].x, floor);
      ctx.fillStyle = palette.wash;
      ctx.fill();
      trace();
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = palette.stroke;
      ctx.stroke();
      ctx.restore();
    }
    writeMarks(ctx, marks, h - 5, palette.mainFont, palette.muted);
    ctx.textAlign = 'left';
    ctx.font = `600 13px ${palette.numberFont}`;
    ctx.fillStyle = palette.ink;
    ctx.fillText(first.text, 0, first.y);
    ctx.beginPath();
    ctx.arc(px, py, 6, 0, 7);
    ctx.fillStyle = palette.stroke;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = palette.ground;
    ctx.stroke();
  }
}

/* Poster: the count at a few moments, each as large as it was. The last fills the width. */

const measuring = document.createElement('canvas').getContext('2d');

class PosterScene extends Scene {
  static plan(model, w, h, palette) {
    const { points, range, count } = model;
    const now = Date.now();
    const days = Math.round((startOfDay(now) - startOfDay(Math.max(points[0].t, rangeStart(points, range)))) / DAY_MS);
    const font = (size) => `900 ${size}px ${palette.numberFont}`;
    measuring.font = font(100);
    measuring.letterSpacing = '-5px';
    const width = (text) => measuring.measureText(text).width / 100;
    const rise = measuring.measureText('0').actualBoundingBoxAscent / 100;
    const long = days > 300 ? inMonth : shortDate;
    const labelled = w - (days > 300 ? 74 : 58); // earlier numbers leave room for their date

    const rowsFor = (n) => {
      const rows = Array.from({ length: n }, (_, i) => {
        const back = Math.round((days * (n - 1 - i)) / Math.max(1, n - 1));
        const t = back ? startOfDay(now, 1 - back) - 1 : now;
        return { t, v: back ? countAt(points, Math.max(t, points[0].t)) : count };
      });
      const high = Math.max(...rows.map((r) => r.v));
      const first = Math.min(...rows.map((r) => r.v));
      const low = range === 'all' ? 0 : first - 0.4 * (high - first);
      rows.forEach((r, i) => {
        const share = high > low ? (r.v - low) / (high - low) : 1;
        const wide = i === n - 1 && share === 1 ? w : labelled * share;
        r.text = formatCount(r.v);
        r.size = Math.min(h * 0.5, Math.max(16, wide / width(r.text)));
      });
      return rows;
    };
    const gap = (r) => 7 + 0.13 * r.size;
    const tail = 0.17; // room for the last comma
    const height = (rows) => rows.reduce((sum, r, i) => sum + r.size * (i < rows.length - 1 ? rise : rise + tail) + (i ? gap(rows[i - 1]) : 0), 0);
    let rows;
    for (let n = Math.min(9, days + 1); n > 0; n--) {
      rows = rowsFor(n);
      if (height(rows) <= h || n <= 4) break;
    }
    // Still too tall when the count barely moved: set the earlier ones smaller.
    const earlier = rows.slice(0, -1);
    const last = height(rows.slice(-1));
    const spaces = 7 * earlier.length;
    const squeeze = Math.min(1, (h - last - spaces) / Math.max(1, height(rows) - last - spaces));
    for (const r of earlier) r.size *= squeeze;
    let y = h - height(rows);
    rows.forEach((r, i) => {
      y += r.size * rise;
      Object.assign(r, { y, rise, wide: width(r.text) * r.size, font: font(r.size), spacing: `${-0.05 * r.size}px`, date: i < rows.length - 1 ? long(r.t) : '' });
      y += gap(r);
    });
    return { w, rows, stops: rows.map((r, i) => ({ x: 0, y: r.y, count: r.v, lines: i < rows.length - 1 ? [onDay(r.t), sinceThen(count - r.v)] : ['today'] })) };
  }

  static hit({ rows }, x, y) {
    const i = rows.findIndex((r) => y < r.y + 5);
    return i < 0 ? rows.length - 1 : i;
  }

  static paint(ctx, { w, rows }, palette, { built, at, shown }) {
    const n = rows.length;
    ctx.textAlign = 'left';
    rows.forEach((r, i) => {
      const enter = easeOut(turnOf(built, i, n, 0.5));
      if (!enter) return;
      const chosen = clamp(1 - Math.abs(at - i));
      ctx.save();
      ctx.beginPath();
      ctx.rect(-6, r.y - r.size * r.rise - 4, w + 12, r.size * (r.rise + 0.22) + 4);
      ctx.clip(); // each number rises out of its own line
      ctx.translate(0, (1 - enter) * r.size * r.rise);
      ctx.font = r.font;
      ctx.letterSpacing = r.spacing;
      const text = i === n - 1 && Math.round(at) === i ? formatCount(shown) : r.text;
      if (text !== r.text) ctx.scale(Math.min(1, r.wide / ctx.measureText(text).width), 1); // some digits are wider
      for (const [color, alpha] of [[palette.row(n > 1 ? i / (n - 1) : 1), 1], [palette.now, chosen]]) {
        if (!alpha) continue;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.fillText(text, -0.045 * r.size, r.y);
      }
      ctx.globalAlpha = 1;
      ctx.letterSpacing = '0px';
      ctx.font = `500 13px ${palette.mainFont}`;
      ctx.fillStyle = palette.ink;
      ctx.fillText(r.date, r.wide + 7, r.y);
      ctx.restore();
    });
  }
}

/* Journal: Figure 1, as a paper would print it, with the current pace carried forward */

class JournalScene extends Scene {
  static plan(model, w, h) {
    const line = lineOf(model);
    const start = line[0].t;
    const now = line.at(-1).t;
    const pace = pacePerDay(model.points);
    const later = now + (now - start) * (pace > 0 ? 0.15 : 0);
    const expected = model.count + (pace * (later - now)) / DAY_MS;
    const values = [...line.map((p) => p.v), expected];
    let low = Math.min(...values);
    let high = Math.max(...values);
    if (high - low < 1) { low = Math.max(0, low - 1); high += 1; }
    const step = niceStep(high - low, 4);
    low = Math.floor(low / step) * step;
    high = Math.ceil(high / step) * step;
    const box = { left: formatCount(high).length * 6.5 + 12, right: w - 1, top: 8, bottom: h - 54 };
    const label = later - start > 300 * DAY_MS ? inMonth : shortDate;
    const x = (t) => box.left + ((t - start) / (later - start)) * (box.right - box.left);
    const y = (v) => box.bottom - ((v - low) / (high - low)) * (box.bottom - box.top);
    return {
      w, h, box, y, now: { x: x(now), y: y(line.at(-1).v) }, end: { x: x(later), y: y(expected) },
      // Counts hold until the next entry, so the line steps. Long gaps are drawn straight.
      line: line.flatMap((p, i) => [...(i && p.t - line[i - 1].t <= 3 * DAY_MS ? [{ x: x(p.t), y: y(line[i - 1].v) }] : []), { x: x(p.t), y: y(p.v), dot: true }]),
      dots: line.length <= 40 ? line.map((p) => ({ x: x(p.t), y: y(p.v) })) : [],
      rows: Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step),
      columns: [{ x: box.left, text: label(start), align: 'left' }, { x: x(now), text: 'Today', align: later > now ? 'center' : 'right' }],
      ahead: later > now,
      stops: lineStops(line, x, model.count).map((s, i) => ({ ...s, y: y(line[i].v) }))
    };
  }

  static paint(ctx, plan, palette, { built, at }) {
    const { w, h, box, y, now, end, line, stops } = plan;
    ctx.strokeStyle = palette.ink;
    ctx.fillStyle = palette.ink;
    ctx.lineWidth = 1;
    ctx.font = `12px ${palette.mainFont}`;
    ctx.textAlign = 'right';
    ctx.beginPath();
    ctx.rect(box.left, box.top, box.right - box.left, box.bottom - box.top);
    for (const v of plan.rows) {
      for (const [from, to] of [[box.left, 5], [box.right, -5]]) {
        ctx.moveTo(from, y(v));
        ctx.lineTo(from + to, y(v));
      }
      ctx.fillText(formatCount(v), box.left - 6, y(v) + 4);
    }
    for (const c of plan.columns) {
      ctx.moveTo(c.x, box.bottom);
      ctx.lineTo(c.x, box.bottom - 5);
    }
    ctx.stroke();
    writeMarks(ctx, plan.columns, box.bottom + 16, palette.mainFont, palette.ink);

    const caption = [['700', 'Figure 1. '], ['400', plan.ahead ? 'Citations to date, and at this pace (dashed).' : 'Citations to date.']];
    const set = (weight) => { ctx.font = `${weight} 13px ${palette.mainFont}`; };
    const wide = caption.map(([weight, text]) => { set(weight); return ctx.measureText(text).width; });
    let left = (w - wide[0] - wide[1]) / 2;
    ctx.textAlign = 'left';
    caption.forEach(([weight, text], i) => { set(weight); ctx.fillText(text, left, h - 8); left += wide[i]; });

    const px = along(stops, at, (s) => s.x);
    const drawn = built < 1 ? px : w;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, drawn + 4, h);
    ctx.clip();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2;
    ctx.strokeStyle = palette.stroke;
    if (plan.ahead && built === 1) {
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(now.x, now.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    for (const p of line) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.fillStyle = palette.ground;
    for (const dot of plan.dots) {
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, 3, 0, 7);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    const py = along(stops, at, (s) => s.y);
    if (built === 1 && at < stops.length - 1) {
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(box.left, py);
      ctx.lineTo(px, py);
      ctx.lineTo(px, box.bottom);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    ctx.arc(px, py, 4.5, 0, 7);
    ctx.fillStyle = palette.stroke;
    ctx.fill();
  }
}

/* Ticker: your citations as a stock. The range buttons below it double as a table of gains. */

class TickerScene extends Scene {
  static plan(model, w, h) {
    const line = lineOf(model);
    const values = line.map((p) => p.v);
    const high = Math.max(...values);
    const low = model.range === 'all' ? 0 : Math.min(...values);
    const axis = Math.max(...values.map((v) => formatCount(v).length)) * 7.3 + 14;
    const box = { right: w - axis - 6, top: 14, bottom: h - 24 };
    const start = line[0].t;
    const x = (t) => ((t - start) / Math.max(1, line.at(-1).t - start)) * box.right;
    const y = (v) => (high > low ? box.bottom - 6 - ((v - low) / (high - low)) * (box.bottom - 6 - box.top) : (box.top + box.bottom) / 2);
    const step = niceStep(Math.max(1, high - low), 4);
    const rows = [];
    for (let v = Math.ceil(low / step) * step; v <= high; v += step) rows.push({ y: y(v), text: formatCount(v) });
    return { w, h, box, axis, rows, line: line.map((p) => ({ x: x(p.t), y: y(p.v), v: p.v })), marks: dateMarks(start, line.at(-1).t, x, 0, box.right), stops: lineStops(line, x, model.count) };
  }

  static paint(ctx, { w, h, box, axis, rows, line, marks }, palette, { built, at }) {
    const px = along(line, at, (p) => p.x);
    const py = along(line, at, (p) => p.y);
    const value = Math.round(along(line, at, (p) => p.v));
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.grid;
    ctx.textAlign = 'right';
    ctx.font = `12px ${palette.numberFont}`;
    for (const row of rows) {
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(0, row.y);
      ctx.lineTo(box.right, row.y);
      ctx.stroke();
      if (Math.abs(row.y - py) < 17) continue; // the tag sits here
      ctx.fillStyle = palette.muted;
      ctx.fillText(row.text, w - 7, row.y + 4);
    }
    ctx.setLineDash([]);
    writeMarks(ctx, marks, h - 5, palette.mainFont, palette.muted);

    const fill = ctx.createLinearGradient(0, box.top, 0, box.bottom);
    fill.addColorStop(0, palette.haze);
    fill.addColorStop(1, palette.hazeEnd);
    for (const [from, to, alpha] of [[-4, px, 1], [px, built < 1 ? px : w, 0.3]]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(from, 0, to - from, h);
      ctx.clip();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      for (const p of line) ctx.lineTo(p.x, p.y);
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = palette.stroke;
      ctx.stroke();
      ctx.lineTo(line.at(-1).x, box.bottom);
      ctx.lineTo(line[0].x, box.bottom);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    }

    // Crosshair, with the value as a tag on the axis
    ctx.strokeStyle = palette.stroke;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(w - axis, py);
    if (at < line.length - 1) {
      ctx.moveTo(px, box.top - 8);
      ctx.lineTo(px, box.bottom);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = palette.stroke;
    ctx.beginPath();
    ctx.arc(px, py, 3.5, 0, 7);
    ctx.fill();
    ctx.fillRect(w - axis, py - 10, axis, 20);
    ctx.fillStyle = palette.ground;
    ctx.font = `700 12px ${palette.numberFont}`;
    ctx.textAlign = 'right';
    ctx.fillText(formatCount(value), w - 7, py + 4);
  }
}

const SCENES = {
  bloom: BloomScene, watercolor: WatercolorScene, ink: InkScene, oil: OilScene, print: PrintScene,
  simple: SimpleScene, poster: PosterScene, journal: JournalScene, ticker: TickerScene
};

/* A whole card with its number, for saved pictures and the settings gallery */

function paintCard(style, ctx, width, height, model, palette) {
  const Style = SCENES[style];
  const w = 380;
  const h = (w * height) / width;
  const place = (x, y, wide, tall) => {
    ctx.save();
    ctx.translate(x, y);
    const plan = Style.plan({ ...model, card: true }, wide, tall, palette);
    if (Style.picture) plan.picture = Style.picture(plan, palette, width / w);
    Style.paint(ctx, plan, palette, { built: 1, at: plan.stops.length - 1, arrived: 1, landed: model.count, shown: model.count });
    ctx.restore();
    return plan;
  };
  const write = (text, x, y, font, color, align = 'left') => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  };
  const number = (size, x, y, align, weight = 700) => {
    ctx.letterSpacing = `${-0.03 * size}px`;
    write(formatCount(model.count), x, y, `${weight} ${size}px ${palette.numberFont}`, palette.ink, align);
    ctx.letterSpacing = '0px';
  };
  const small = `14px ${palette.mainFont}`;

  ctx.save();
  ctx.scale(width / w, width / w);
  ctx.fillStyle = palette.ground;
  ctx.fillRect(0, 0, w, h);
  if (style === 'bloom') {
    const { size } = place(16, 12, w - 32, h - 24);
    const room = size * 0.4;
    measuring.font = `700 50px ${palette.numberFont}`;
    const fit = Math.min(50, (50 * room) / (measuring.measureText(formatCount(model.count)).width * 0.95));
    number(fit, w / 2, 12 + size / 2 + fit * 0.2, 'center');
    write('citations', w / 2, 12 + size / 2 + fit * 0.2 + 19, small, palette.muted, 'center');
  } else if (style === 'poster') {
    place(20, 20, w - 40, h - 68);
    write('citations', 20, h - 18, `700 15px ${palette.mainFont}`, palette.ink);
  } else if (style === 'journal') {
    number(52, w / 2, 64, 'center', 400);
    write('citations', w / 2, 86, `italic ${small}`, palette.muted, 'center');
    place(20, 104, w - 40, h - 112);
  } else {
    if (style === 'simple' || style === 'ticker') place(20, 112, w - 40, h - 126);
    else place(0, 0, w, h);
    number(58, 18, 66);
    write('citations', 20, 88, small, palette.muted);
  }
  ctx.restore();
}

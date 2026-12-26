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
  garden: { name: 'Garden', note: 'Taller as you grow' },
  simple: { name: 'Simple', note: 'One number, one line' },
  summit: { name: 'Summit', note: 'Your count is the climb' },
  poster: { name: 'Poster', note: 'Bigger number, bigger type' },
  arcade: { name: 'Arcade', note: 'Every gain is a step up' },
  city: { name: 'City', note: 'Lit up by new citations' },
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
// The same "random" number every time, so pictures hold still.
const speckle = (a, b = 0) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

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
    const dt = Math.min(48, Math.max(0, now - this.last));
    this.last = now;
    const end = this.plan.stops.length - 1;
    const target = this.focus ?? end;
    if (this.built < 1) {
      this.built = clamp(this.built + dt / 950);
      this.at = end * easeInOut(this.built);
    } else {
      this.arrived = clamp(this.arrived + dt / 1300);
      const gap = target - this.at;
      this.at = this.still || Math.abs(gap) < 0.01 ? target : this.at + gap * (1 - Math.exp(-dt / 75));
    }
    this.render();
    this.running = this.built < 1 || this.arrived < 1 || this.at !== target || this.busy(now);
    if (this.running) requestAnimationFrame((next) => this.tick(next));
  }

  // For styles with movement or details of their own
  busy() { return false; }
  extras() { return {}; }

  render() {
    const { ctx, plan, palette, model, from, built, at, arrived } = this;
    const landed = Math.round(between(from, model.count, easeInOut(arrived)));
    const shown = this.focus === null ? landed : plan.stops[this.focus].count;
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
    if (!this.greeted && this.built === 1) {
      this.greeted = true;
      this.ripple(); // here come the new ones
    }
    this.ripples = this.ripples.filter((r) => now - r.start < 1100);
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
        const age = (now - wave.start) / 1100;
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

/* Garden: a flower for each stretch of time. Its height is your total by then, its size
   is what that stretch added, and every seed is a citation. */

const MAX_SEEDS = 3000;

class GardenScene extends Scene {
  static plan(model, w, h) {
    const { points, range, count, base = count, bare } = model;
    const parts = splitInto(points, range, { 180: 13, all: 16 }[range] ?? 10);
    const n = parts.length;
    const gains = parts.map((p) => Math.max(0, p.gain));
    // Until the count first changes there is nothing to compare, so one flower holds everything so far.
    if (!bare && points.every((p) => p.v === count)) gains[n - 1] = count;
    const all = gains.reduce((a, b) => a + b, 0);
    const per = PER_DOT.find((p) => all / p <= MAX_SEEDS) ?? Math.ceil(all / MAX_SEEDS);
    const seeds = gains.map((g) => (g && !bare ? Math.max(1, Math.round(g / per)) : 0));
    const largest = n <= 5 ? 46 : range === 'all' ? 37 : 31;
    const pitch = Math.min(7.6, largest / Math.sqrt(Math.max(...seeds) + 0.5));
    const size = (s) => pitch * (Math.sqrt(s) + 0.6);

    const ground = h - 32;
    const right = w - 14 - Math.max(12, size(seeds[n - 1]));
    const left = Math.max(24, size(seeds[0]) + 5);
    const flowers = parts.map((p, i) => ({ ...p, v: p.to, seeds: seeds[i], size: size(seeds[i]), x: n > 1 ? between(left, right, i / (n - 1)) : w * 0.7 }));
    const reach = Math.max(0, ...flowers.filter((f) => f.x < CORNER.width).map((f) => f.size));
    const y = climb(flowers, { floor: ground - 40, top: 12 + size(seeds[n - 1]), zero: range === 'all', corner: 100 + reach });
    for (const f of flowers) f.y = y(f.v);

    const step = parts[n - 1].end - parts[n - 1].start;
    const x = (t) => (n > 1 ? right + ((right - left) / (n - 1)) * ((t - parts[n - 1].end) / step) : left);
    return {
      flowers, ground, pitch, w, h,
      fresh: Math.min(seeds[n - 1], Math.max(0, Math.round((count - base) / per))),
      marks: bare ? [] : dateMarks(parts[0].start, parts[n - 1].end, x, 18, w - 18),
      stops: flowers.map((f) => ({ x: f.x, count: f.to, lines: [betweenDays(f.start, f.end), gainText(f.gain)] }))
    };
  }

  static paint(ctx, { flowers, ground, pitch, fresh, marks, w, h }, palette, { built, at, arrived }) {
    const n = flowers.length;
    ctx.lineCap = 'round';
    flowers.forEach((f, i) => {
      const y = ground - (ground - f.y) * easeOut(turnOf(built, i, n));
      const tall = ground - y;
      const root = f.x - 9 + (speckle(i) - 0.5) * 8;
      f.head = y;
      ctx.globalAlpha = 0.35 + 0.65 * clamp(at - i + 1);
      ctx.strokeStyle = palette.stem;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(root, ground + 2);
      ctx.bezierCurveTo(root - 6, ground - tall * 0.4, f.x - 2, y + tall * 0.4, f.x, y);
      ctx.stroke();
      ctx.fillStyle = palette.leaf;
      for (const side of tall > 70 ? [-1, 1] : [1]) {
        ctx.save();
        ctx.translate(root - 1, ground - tall * 0.36 + side * 11);
        ctx.rotate(side * 0.7 - Math.PI / 2);
        ctx.beginPath();
        ctx.ellipse(9, 0, Math.min(10, tall / 4), 3.6, 0, 0, 7);
        ctx.fill();
        ctx.restore();
      }
    });
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.deep;
    ctx.fillRect(0, ground, w, h - ground);
    writeMarks(ctx, marks, ground + 20, palette.mainFont, palette.onDeepSoft);

    flowers.forEach((f, i) => {
      const open = clamp(at - i + 1);
      const scale = pop(open);
      if (!f.seeds || open < 0.9) {
        ctx.fillStyle = palette.stem;
        ctx.beginPath();
        ctx.ellipse(f.x, f.head - 2, 3.4, 5.6, 0, 0, 7);
        ctx.fill();
      }
      if (!f.seeds || scale <= 0) return;
      if (f.seeds > 24) {
        ctx.fillStyle = palette.ground; // a clear edge where flowers overlap
        ctx.beginPath();
        ctx.arc(f.x, f.head, (f.size + 1) * scale, 0, 7);
        ctx.fill();
      }
      const chosen = Math.abs(at - i) < 0.5;
      const settled = f.seeds - (i === n - 1 ? fresh : 0);
      let shade = -1;
      for (let k = 0; k < f.seeds; k++) {
        const r = pitch * Math.sqrt(k + 0.4) * scale;
        const a = k * SPIRAL + i;
        const landed = k < settled ? 1 : easeOut(turnOf(arrived, k - settled, fresh, 0.5));
        const next = Math.floor((k / f.seeds) * 12);
        if (next !== shade) {
          shade = next;
          ctx.fillStyle = (chosen ? palette.today : palette.petal)(shade / 11);
        }
        if (landed < 1) ctx.globalAlpha = landed;
        ctx.beginPath();
        ctx.arc(f.x + r * Math.cos(a), f.head + r * Math.sin(a) - (1 - landed) * 90, pitch * 0.79 * scale, 0, 7);
        ctx.fill();
        if (landed < 1) ctx.globalAlpha = 1;
      }
    });
  }
}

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

/* Summit: the total is the mountain. Every band of colour is the same number of
   citations, and the next peak is the next one of those. */

class SummitScene extends Scene {
  static plan(model, w, h) {
    const line = lineOf(model);
    const { count } = model;
    const values = line.map((p) => p.v);
    const least = model.range === 'all' ? 0 : Math.min(...values);
    const most = Math.max(...values);
    // With no change yet, the next peak is the next milestone.
    const flat = most === least;
    const step = flat ? nextMilestone(count) - count : niceStep(most - least, 6);
    const low = flat ? count - 2 * step : Math.floor(least / step) * step;
    const next = flat ? count + step : (Math.floor(most / step) + 1) * step;
    const peak = w * 0.73;
    const start = line[0].t;
    const span = Math.max(1, line.at(-1).t - start);
    const x = (t) => ((t - start) / span) * peak;
    const floor = h - 26;
    const y = climb([...line.map((p) => ({ x: x(p.t), v: p.v })), { x: 0, v: low }, { x: w, v: next }], { floor, top: 44 });
    const ridge = line.map((p) => ({ x: x(p.t), y: y(p.v) }));

    const pace = pacePerDay(model.points);
    const ahead = Math.min(w - 30, Math.max(peak + 52, pace > 0 ? x(line.at(-1).t + ((next - count) / pace) * DAY_MS) : w));
    const levels = [];
    for (let v = low + step; v < next; v += step) {
      const i = line.findIndex((p) => p.v >= v);
      const [a, b] = [line[Math.max(0, i - 1)], line[Math.max(0, i)]];
      const t = between(a.t, b.t, b.v > a.v ? (v - a.v) / (b.v - a.v) : 0); // where the ridge crosses it
      const level = { v, y: y(v), x: i > 0 ? x(t) : 0, date: (model.range === 'all' ? inMonth : shortDate)(b.t) };
      // Name a level only where there is open sky beside it.
      level.named = level.x > 78 && !(level.y < CORNER.height + 24 && level.x - 74 < CORNER.width) && !(levels.at(-1)?.named && levels.at(-1).y - level.y < 32);
      levels.push(level);
    }
    return { w, h, ridge, levels, growing: pace > 0, next: { x: ahead, y: y(next), text: formatCount(next) }, floor, marks: dateMarks(start, line.at(-1).t, x, 18, peak + 20), stops: lineStops(line, x, count) };
  }

  static paint(ctx, plan, palette, { built, at }) {
    const { w, h, ridge, levels, next, floor } = plan;
    const rise = easeOut(built);
    const up = (y) => floor - (floor - y) * rise;
    const named = clamp(built * 3 - 2);
    const top = ridge.at(-1);

    ctx.fillStyle = palette.sun; // rising behind today
    ctx.beginPath();
    ctx.arc(top.x + 4, up(top.y) + 34, Math.min(92, top.y + 30) * rise, 0, 7);
    ctx.fill();

    // The next peak, still in the haze
    ctx.fillStyle = palette.ghost;
    ctx.beginPath();
    ctx.moveTo(top.x - 60, h);
    ctx.lineTo(next.x, up(next.y));
    ctx.lineTo(next.x + 18, up(next.y + 34));
    ctx.lineTo(next.x + 34, up(next.y + 46));
    ctx.lineTo(w + 40, up(next.y + 120));
    ctx.lineTo(w + 40, h);
    ctx.fill();

    // The mountain, a band of colour per level, with its far side in shadow
    const drop = h - top.y;
    const flank = [[0.05, 0.10], [0.16, 0.24], [0.22, 0.38], [0.36, 0.56], [0.44, 0.74], [0.60, 1.02]].map(([dx, dy]) => [top.x + dx * drop * 0.62, top.y + dy * drop]);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (const p of ridge) ctx.lineTo(p.x, up(p.y));
    for (const [x, y] of flank) ctx.lineTo(x, up(y));
    ctx.lineTo(flank.at(-1)[0], h);
    ctx.clip();
    const bands = levels.length + 1;
    for (let i = bands - 1; i >= 0; i--) {
      ctx.fillStyle = i === bands - 1 && bands > 1 ? palette.snow : palette.band(bands > 2 ? i / (bands - 2) : 0.5);
      ctx.fillRect(0, i === bands - 1 ? 0 : up(levels[i].y), w, h);
    }
    ctx.fillStyle = palette.shadow;
    ctx.beginPath();
    ctx.moveTo(top.x, up(top.y));
    for (const [dx, dy] of [[-0.03, 0.14], [0.05, 0.26], [0, 0.42], [0.10, 0.6], [0.06, 0.8], [0.16, 1.02]]) ctx.lineTo(top.x + dx * drop * 0.5, up(top.y + dy * drop));
    ctx.lineTo(w, h);
    ctx.lineTo(w, 0);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = palette.deep;
    ctx.fillRect(0, floor, w, h - floor);
    writeMarks(ctx, plan.marks, h - 8, palette.mainFont, palette.onDeepSoft);

    // The way there, and what you passed on the way up
    ctx.globalAlpha = named;
    ctx.strokeStyle = palette.muted;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.setLineDash([0.5, 6]);
    ctx.beginPath();
    if (plan.growing) {
      ctx.moveTo(top.x + 6, up(top.y) - 2);
      ctx.lineTo(next.x - 2, up(next.y) - 3);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = palette.ink;
    ctx.font = `600 12px ${palette.mainFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(next.text, Math.min(next.x, w - 24), up(next.y) - 9);
    ctx.textAlign = 'right';
    const x = along(ridge, at, (p) => p.x);
    const y = up(along(ridge, at, (p) => p.y));
    for (const level of levels) {
      if (!level.x) continue;
      ctx.fillStyle = palette.ink;
      ctx.beginPath();
      ctx.arc(level.x, up(level.y), 3, 0, 7);
      ctx.fill();
      // Step aside for the flag.
      if (!level.named || (x > level.x - 86 && x < level.x && y > up(level.y) - 4 && y < up(level.y) + 66)) continue;
      ctx.font = `700 14px ${palette.numberFont}`;
      ctx.fillText(formatCount(level.v), level.x - 9, up(level.y) - 15);
      ctx.font = `12px ${palette.mainFont}`;
      ctx.fillStyle = palette.muted;
      ctx.fillText(level.date, level.x - 9, up(level.y) - 1);
    }
    ctx.globalAlpha = 1;

    // Your flag: at today's height, or wherever you point
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x, y + 1);
    ctx.lineTo(x, y - 34);
    ctx.stroke();
    ctx.fillStyle = palette.flag;
    ctx.beginPath();
    ctx.moveTo(x + 1, y - 35);
    ctx.lineTo(x + 25, y - 27);
    ctx.lineTo(x + 1, y - 19);
    ctx.fill();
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

/* Arcade: a staircase, one column per stretch of time, and you on top of it */

// Pixel art, one character per pixel.
const DIGITS = {
  0: '01110 10001 10011 10101 11001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110', 2: '01110 10001 00001 00110 01000 10000 11111',
  3: '11110 00001 00001 01110 00001 00001 11110', 4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
  6: '01110 10000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000', 8: '01110 10001 10001 01110 10001 10001 01110',
  9: '01110 10001 10001 01111 00001 00001 01110', ',': '00 00 00 00 00 01 10', '+': '000 000 010 111 010 000 000'
};
const SCHOLAR = ['hhhhhhhhhhh', '..hhhhhhh.c', '..sssssss.c', '..skssskscc', '..sssssss..', '...sssss...', '.rrrrwrrrr.', '.rrrrwrrrr.', '.srrrwrrrs.', '..rrrrrrr..', '...kk.kk...'];
const COIN = ['.ooo.', 'oyyyo', 'oywyo', 'oywyo', 'oyyyo', '.ooo.'];

function pixels(ctx, rows, x, y, unit, colorOf) {
  rows.forEach((row, j) => [...row].forEach((dot, i) => {
    const color = colorOf(dot);
    if (!color) return;
    ctx.fillStyle = color;
    ctx.fillRect(x + i * unit, y + j * unit, unit + 0.2, unit + 0.2);
  }));
}
const pixelText = (text) => [...text].filter((ch) => DIGITS[ch]).map((ch) => DIGITS[ch].split(' '));
const pixelWidth = (glyphs) => glyphs.reduce((sum, g) => sum + g[0].length + 1, -1);
function writePixels(ctx, text, x, y, unit, color) {
  for (const glyph of pixelText(text)) {
    pixels(ctx, glyph, x, y, unit, (dot) => dot === '1' && color);
    x += (glyph[0].length + 1) * unit;
  }
}

class ArcadeScene extends Scene {
  static plan(model, w, h) {
    const { points, range, count, base = count } = model;
    const parts = splitInto(points, range, { 180: 13, all: 16 }[range] ?? 10);
    const n = parts.length;
    const wide = Math.min(30, Math.floor((w - 44) / n));
    const tall = Math.round(wide / 2);
    const left = n > 5 ? 14 : w - 30 - n * wide;
    const floor = h - 24;
    const columns = parts.map((p, i) => ({ ...p, v: p.to, x: left + i * wide }));
    const y = climb(columns, { floor: floor - tall, top: 132, zero: range === 'all', corner: 132 });
    for (const c of columns) {
      c.blocks = Math.max(1, Math.floor((floor - y(c.v)) / tall + 0.01));
      c.y = floor - c.blocks * tall;
    }
    const digits = formatCount(count);
    const x = (t) => left + (n * wide * (t - parts[0].start)) / (parts[n - 1].end - parts[0].start);
    return {
      w, h, columns, wide, tall, floor, digits,
      unit: Math.min(8, Math.floor((w - 40) / pixelWidth(pixelText(digits)))),
      won: count - base,
      marks: dateMarks(parts[0].start, parts[n - 1].end, x, 18, w - 18),
      stops: columns.map((c) => ({ x: c.x + wide / 2, count: c.to, lines: [betweenDays(c.start, c.end), gainText(c.gain)] }))
    };
  }

  static paint(ctx, plan, palette, { built, at, arrived, shown }) {
    const { w, h, columns, wide, tall, floor, unit, won } = plan;
    // Stars by night, clouds by day
    if (palette.night) {
      for (let i = 0; i < 44; i++) {
        const size = i % 4 ? 2 : 4;
        ctx.fillStyle = palette.speck;
        ctx.globalAlpha = 0.35 + 0.65 * speckle(i, 3);
        ctx.fillRect(Math.floor(speckle(i) * (w / 4)) * 4, Math.floor(speckle(i, 9) * (h / 4 - 20)) * 4, size, size);
      }
      ctx.globalAlpha = 1;
    } else {
      const clear = 18 + pixelWidth(pixelText(plan.digits)) * unit < w - 110;
      for (const [x, y, u] of [[18, 150, 5], [118, 118, 4], ...(clear ? [[w - 92, 34, 5]] : [])]) pixels(ctx, ['...###....', '.######.#.', '##########'], x, y, u, (dot) => dot === '#' && palette.speck);
    }

    writePixels(ctx, formatCount(shown), 18 + unit * 0.5, 14 + unit * 0.5, unit, palette.echo);
    writePixels(ctx, formatCount(shown), 18, 14, unit, palette.ink);

    columns.forEach((c, i) => {
      const drop = easeOut(turnOf(built, i, columns.length, 0.35));
      if (!drop) return;
      ctx.globalAlpha = 0.3 + 0.7 * clamp(at - i + 1);
      for (let row = 0; row < c.blocks; row++) {
        const y = Math.round(between(-tall * (c.blocks - row), c.y + row * tall, drop));
        const cap = row === 0;
        ctx.fillStyle = cap ? palette.cap : palette.brick;
        ctx.fillRect(c.x, y, wide, tall);
        ctx.fillStyle = cap ? palette.edge : palette.lit;
        ctx.fillRect(c.x, y, wide, 2);
        ctx.fillStyle = palette.dim;
        ctx.fillRect(c.x, y + tall - 2, wide, 2);
        ctx.fillRect(c.x + ((c.blocks - row) % 2 ? wide / 2 : wide) - 2, y, 2, tall);
      }
    });
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.deep;
    ctx.fillRect(0, floor, w, h - floor);
    writeMarks(ctx, plan.marks, h - 7, palette.mainFont, palette.onDeepSoft);

    // You, hopping from step to step
    const hop = Math.sin(Math.PI * (at % 1)) * 12;
    const u = 2.5;
    const x = along(columns, at, (c) => c.x) + wide / 2;
    const y = along(columns, at, (c) => c.y) - hop;
    const landing = built === 1 && arrived < 1;
    const bounce = landing ? Math.abs(Math.sin(arrived * Math.PI * 4)) * 7 : 0;
    const top = y - SCHOLAR.length * u - bounce;
    const inks = { h: palette.hat, s: palette.skin, k: palette.eye, r: palette.robe, w: palette.shine, c: palette.coin };
    pixels(ctx, SCHOLAR, x - 5.5 * u, top, u, (dot) => inks[dot]);

    // New citations: a coin each, up to eight, then the total won
    if (!won || built < 1) return;
    if (landing && won > 0) {
      const coins = Math.min(8, won);
      for (let i = 0; i < coins; i++) {
        const life = turnOf(arrived, i, coins, 0.35);
        if (life <= 0 || life >= 1) continue;
        ctx.globalAlpha = 1 - life ** 4;
        pixels(ctx, COIN, x - 5 + ((i % 3) - 1) * 16, top - 8 - easeOut(life) * 34, 2.2, (dot) => ({ o: palette.coinEdge, y: palette.coin, w: palette.shine })[dot]);
      }
      ctx.globalAlpha = 1;
    } else if (at > columns.length - 1.02 && won > 0) {
      const text = formatChange(won);
      const size = pixelWidth(pixelText(text)) * 2.5;
      const left = Math.min(w - size - 10, x - size / 2);
      writePixels(ctx, text, left + 1.5, top - 24.5, 2.5, palette.coinEdge);
      writePixels(ctx, text, left, top - 26, 2.5, palette.coin);
    }
  }
}

/* City: a tower for each stretch of time, as tall as your total by then, with a lit
   window for every citation that stretch added */

class CityScene extends Scene {
  static plan(model, w, h) {
    const { points, range, count, base = count } = model;
    const parts = splitInto(points, range, { 180: 13, all: 16 }[range] ?? 10);
    const n = parts.length;
    const wide = Math.min(64, w / n);
    const left = w - n * wide;
    const floor = h - 26;
    const towers = parts.map((p, i) => ({ ...p, v: p.to, x: left + i * wide }));
    const y = climb(towers, { floor: floor - (range === 'all' ? 26 : 40), top: 74, zero: range === 'all', corner: CORNER.height + 16 });
    for (const t of towers) t.y = y(t.v);

    const gains = parts.map((p) => Math.max(0, p.gain));
    if (points.every((p) => p.v === count)) gains[n - 1] = count; // nothing to compare yet, so light them all
    // Windows as large as they can be while every citation still gets one.
    const grid = (pitch) => towers.map((t) => ({ across: Math.max(1, Math.floor((wide - 3) / pitch)), down: Math.max(1, Math.floor((floor - t.y - 9) / (pitch * 1.15))) }));
    const holds = (pitch) => grid(pitch).every((g, i) => g.across * g.down >= gains[i] * 1.2);
    const pitch = [11, 10, 9, 8, 7, 6.2, 5.4].find(holds) ?? 5.4;
    const grids = grid(pitch);
    const fullest = Math.max(...grids.map((g, i) => gains[i] / (g.across * g.down)));
    const per = PER_DOT.find((p) => p >= fullest) ?? Math.ceil(fullest);
    towers.forEach((t, i) => {
      const { across, down } = grids[i];
      const inset = (wide - across * pitch) / 2;
      const lit = gains[i] ? Math.max(1, Math.round(gains[i] / per)) : 0;
      t.windows = Array.from({ length: across * down }, (_, k) => ({ x: t.x + inset + (k % across) * pitch + pitch * 0.2, y: t.y + 8 + Math.floor(k / across) * pitch * 1.15, order: speckle(k + 1, i + 1) }))
        .sort((a, b) => a.order - b.order); // the first ones are lit
      t.lit = lit;
      t.roof = Math.floor(speckle(i, 5) * 4);
    });
    const x = (t) => left + (n * wide * (t - parts[0].start)) / (parts[n - 1].end - parts[0].start);
    return {
      w, h, towers, wide, floor, pitch,
      fresh: Math.min(towers[n - 1].lit, Math.max(0, Math.round((count - base) / per))),
      marks: dateMarks(parts[0].start, parts[n - 1].end, x, 18, w - 18),
      stops: towers.map((t) => ({ x: t.x + wide / 2, count: t.to, lines: [betweenDays(t.start, t.end), gainText(t.gain)] }))
    };
  }

  static paint(ctx, { w, h, towers, wide, floor, pitch, fresh, marks }, palette, { built, at, arrived }) {
    const n = towers.length;
    const sky = ctx.createLinearGradient(0, 0, 0, floor);
    sky.addColorStop(0, palette.ground);
    sky.addColorStop(1, palette.horizon);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    if (palette.night) {
      ctx.fillStyle = palette.muted;
      for (let i = 0; i < 40; i++) {
        ctx.globalAlpha = 0.25 + 0.5 * speckle(i, 2);
        ctx.fillRect(speckle(i) * w, speckle(i, 7) * h * 0.6, 1.5, 1.5);
      }
      ctx.globalAlpha = 1;
    }
    towers.forEach((t, i) => {
      const rise = easeOut(turnOf(built, i, n));
      const sink = (1 - rise) * (floor - t.y);
      const seen = clamp(at - i + 1);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, floor);
      ctx.clip();
      ctx.translate(0, sink);
      ctx.globalAlpha = 0.25 + 0.75 * seen;
      ctx.fillStyle = i % 2 ? palette.tower : palette.towerToo;
      ctx.fillRect(t.x, t.y, wide + 0.4, floor - t.y);
      const middle = t.x + wide / 2;
      if (t.roof === 1) ctx.fillRect(middle - 0.75, t.y - 15, 1.5, 16);
      if (t.roof === 2) ctx.fillRect(t.x + wide * 0.2, t.y - 4, wide * 0.6, 5);
      if (t.roof === 3) ctx.fillRect(t.x + wide * 0.58, t.y - 6, wide * 0.24, 7);
      const chosen = Math.abs(at - i) < 0.5;
      const old = i === n - 1 ? t.lit - fresh : t.lit;
      const isOn = (k) => k < t.lit && seen > 0.5 && (k < old || turnOf(arrived, k - old, fresh, 0.2) === 1);
      for (const on of [false, true]) {
        ctx.fillStyle = on ? (chosen ? palette.bright : palette.glow) : palette.dark;
        t.windows.forEach((win, k) => { if (isOn(k) === on) ctx.fillRect(win.x, win.y, pitch * 0.62, pitch * 0.7); });
      }
      ctx.restore();
    });
    ctx.fillStyle = palette.deep;
    ctx.fillRect(0, floor, w, h - floor);
    writeMarks(ctx, marks, h - 8, palette.mainFont, palette.onDeepSoft);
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
  bloom: BloomScene, garden: GardenScene, simple: SimpleScene, summit: SummitScene, poster: PosterScene,
  arcade: ArcadeScene, city: CityScene, journal: JournalScene, ticker: TickerScene
};

/* A whole card with its number, for saved pictures and the settings gallery */

function paintCard(style, ctx, width, height, model, palette) {
  const Style = SCENES[style];
  const w = 380;
  const h = (w * height) / width;
  const place = (x, y, wide, tall) => {
    ctx.save();
    ctx.translate(x, y);
    const plan = Style.plan(model, wide, tall, palette);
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
    else if (style === 'arcade') place(0, 10, w, h - 10);
    else place(0, 0, w, h);
    if (style === 'arcade') write('CITATIONS', 18, 100, `700 11px ${palette.mainFont}`, palette.muted);
    else {
      number(58, 18, 66);
      write('citations', 20, 88, small, palette.muted);
    }
  }
  ctx.restore();
}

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

// Four kinds of four, in the order they are shown.
const KINDS = {
  Clean: 'A line you can read at a glance',
  Detailed: 'Comparisons and figures',
  Graphic: 'Bold shapes and big type',
  Painted: 'Watercolor, print, ink and oil'
};
const STYLES = {
  curve: { name: 'Curve', note: 'A line, its dots and a scale', kind: 'Clean' },
  milestones: { name: 'Milestones', note: 'The day you passed each round number', kind: 'Clean' },
  beads: { name: 'Beads', note: 'The more it added, the bigger the bead', kind: 'Clean' },
  simple: { name: 'Simple', note: 'One number, one line', kind: 'Clean' },
  pace: { name: 'Pace', note: 'Whether you’re speeding up', kind: 'Detailed' },
  versus: { name: 'Versus', note: 'You against the time before', kind: 'Detailed' },
  journal: { name: 'Journal', note: 'Set like a page from a paper', kind: 'Detailed' },
  ticker: { name: 'Ticker', note: 'Your citations as a stock', kind: 'Detailed' },
  levels: { name: 'Levels', note: 'One solid shape, cut at round numbers', kind: 'Graphic' },
  bloom: { name: 'Bloom', note: 'Grows dot by dot', kind: 'Graphic' },
  arcade: { name: 'Arcade', note: 'Pixels, one step up at a time', kind: 'Graphic' },
  poster: { name: 'Poster', note: 'Bigger number, bigger type', kind: 'Graphic' },
  garden: { name: 'Garden', note: 'Watercolor flowers', kind: 'Painted' },
  city: { name: 'City', note: 'A print, lit by new citations', kind: 'Painted' },
  bamboo: { name: 'Bamboo', note: 'Ink and brush, joint by joint', kind: 'Painted' },
  hillside: { name: 'Hillside', note: 'Oil paint, turning sky', kind: 'Painted' }
};
const DEFAULT_STYLE = 'curve';
const RENAMED = { watercolor: 'garden', ink: 'bamboo', oil: 'hillside', print: 'city' }; // as 3.4.0 called them
const styleOf = ({ popupStyle }) => [popupStyle, RENAMED[popupStyle]].find((style) => Object.hasOwn(STYLES, style)) ?? DEFAULT_STYLE;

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
    const dt = Math.min(100, Math.max(0, now - this.last)); // keeps to time on a busy computer
    this.last = now;
    const end = this.plan.stops.length - 1;
    const target = this.focus ?? end;
    this.arrived = clamp(this.arrived + dt / this.constructor.arrival);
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

  static arrival = 700; // milliseconds for new citations to land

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

/* Painted styles. Each is its own picture, made its own way by a painter in paint.js:
   Garden in watercolor, Bamboo in ink, City as a print and Hillside in oil. The ground
   shows at once, and the finished picture is brushed over it. */

class PaintedScene extends Scene {
  // Where things go in a w by h card: under the buttons, and above the figures.
  static room(model, h) {
    const above = model.card ? 0 : 44;
    return { above, foot: h - (model.card ? 34 : 152), corner: above + CORNER.height, markY: model.card ? h - 12 : h - 128 };
  }

  // Things in a row, each as tall as your total was at the end of its stretch of time.
  static row(model, w, h, most, { top, clear, zero = 40, place }) {
    const { points, range, bare } = model;
    const { above, foot, corner, markY } = this.room(model, h);
    const parts = splitInto(points, range, most[range] ?? 10);
    const gains = parts.map((p) => Math.max(0, p.gain));
    // Until the count first changes there is nothing to compare, so the last one holds everything so far.
    if (!bare && points.every((p) => p.v === model.count)) gains[parts.length - 1] = model.count;
    const things = parts.map((p, i) => ({ v: p.to, gain: gains[i] }));
    const { pitch, left, reach } = place(things); // reach: how far a thing spreads to its left
    const y = climb(things.map((t) => ({ x: t.x - (t.size ?? reach), v: t.v })), { floor: foot - zero, top: above + top, zero: range === 'all', corner: corner + clear });
    for (const t of things) t.y = y(t.v);
    const x = (t) => left + pitch * (parts.length * (t - parts[0].start)) / (parts.at(-1).end - parts[0].start);
    return {
      w, h, foot, things, y,
      markY, marks: bare ? [] : dateMarks(parts[0].start, parts.at(-1).end, x, 18, w - 18),
      stops: parts.map((p, i) => ({ x: things[i].x, edge: left + pitch * (i + 1), count: p.to, lines: [betweenDays(p.start, p.end), gainText(p.gain)] }))
    };
  }

  // Up to 40 places around today, in open sky, where new citations land.
  static scatter(model, { w, h }, tip, roof, gap) {
    const { above, corner } = this.room(model, h);
    const random = randomFrom(21);
    const spots = [];
    const fresh = Math.min(40, Math.max(0, model.count - (model.base ?? model.count)));
    for (let tries = 0; spots.length < fresh && tries < 2000; tries++) {
      const away = 12 + (50 + tries) * random();
      const angle = Math.PI * (0.35 + 0.85 * random());
      const f = { x: tip.x + Math.cos(angle) * away, y: tip.y - Math.sin(angle) * away * 0.8, r: random(), turn: random() * 6.28 };
      const open = f.x > 10 && f.x < w - 10 && f.y > above + 8 && f.y < roof(f.x) && !(f.x < CORNER.width && f.y < corner);
      if (open && spots.every((o) => Math.hypot(o.x - f.x, o.y - f.y) > gap)) spots.push(f);
    }
    return spots;
  }

  // The finished painting, k pixels to every CSS pixel.
  static picture({ w, h, drawn }, palette, k) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
    this.painter(canvas.getContext('2d'), canvas.width, canvas.height, k, drawn, palette.paint);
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
    const recipe = [chrome.runtime.getManifest().version, this.w, this.h, palette.paint, plan.drawn];
    keptPicture(`${this.constructor.name}/${model.range}`, recipe, () => this.constructor.picture(plan, palette, 2)).then((picture) => {
      if (this.plan !== plan) return;
      plan.picture = picture;
      this.wake();
    });
  }

  // The painting runs on under the buttons and figures, but only the picture itself is a way back in time.
  point(x, y) {
    if (y > 46 && y < this.plan.foot + 30) super.point(x, y);
    else this.look(null);
  }

  tick(now) {
    if (this.plan.picture) return super.tick(now);
    this.running = false;
  }

  static paint(ctx, plan, palette, { built, at, arrived }) {
    const { w, h, picture, previous, stops, news, marks, markY, line } = plan;
    const whole = (image) => ctx.drawImage(image, 0, 0, w, h);
    const last = at >= stops.length - 1;
    const x = last ? w : along(stops, at, (s) => s.edge ?? s.x);
    ctx.fillStyle = palette.ground;
    ctx.fillRect(0, 0, w, h);
    if (line && palette.land) {
      ctx.fillStyle = palette.land;
      ctx.beginPath();
      ctx.moveTo(0, h);
      line.forEach((y, i) => ctx.lineTo(i, y));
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
      if (built === 1 && line) {
        ctx.beginPath();
        ctx.arc(x, along(line, x, (y) => y), 5.5, 0, 7);
        ctx.fillStyle = palette.ink;
        ctx.strokeStyle = palette.ground;
        ctx.lineWidth = 2.5;
        ctx.fill();
        ctx.stroke();
      }
    }
    if (picture && last) { // each new citation, landing
      news.forEach((spot, i) => {
        const landed = turnOf(arrived, i, news.length);
        if (landed > 0) this.land(ctx, spot, landed, palette);
      });
    }
    writeMarks(ctx, marks, markY, palette.mainFont, palette.onDeepSoft);
  }
}

/* Garden: watercolor flowers. Each is as tall as your total by then and as large as what its
   stretch of time added, with seeds for the citations. New citations are loose petals. */

class GardenScene extends PaintedScene {
  static painter = watercolor;

  static plan(model, w, h) {
    const most = { 180: 9, all: 9 };
    const plan = this.row(model, w, h, most, { top: 50, clear: 40, place: (things) => {
      const n = things.length;
      const most = Math.max(1, ...things.map((t) => t.gain));
      const largest = n < 6 ? 46 : 38;
      for (const t of things) t.size = t.gain ? 12 + (largest - 12) * Math.sqrt(t.gain / most) : 9;
      const right = w - 12 - Math.max(20, things[n - 1].size);
      const left = Math.max(22, things[0].size - 4);
      const pitch = n > 1 ? Math.min(84, (right - left) / (n - 1)) : 0;
      things.forEach((t, i) => { t.x = right - pitch * (n - 1 - i); });
      return { pitch, left: right - pitch * (n - 0.5) };
    } });
    const { things, foot } = plan;
    const per = PER_DOT.find((p) => Math.max(...things.map((t) => t.gain)) / p <= 44) ?? Infinity;
    const flowers = things.map((t, i) => ({ x: t.x, y: t.y, size: t.size, root: t.x - 7 + (speckle(i) - 0.5) * 12, seeds: t.gain && !model.bare ? Math.max(1, Math.round(t.gain / per)) : t.gain ? 9 : 0 }));
    const tip = flowers.at(-1);
    const roof = (x) => Math.min(foot - 10, ...flowers.filter((f) => Math.abs(f.x - x) < f.size + 8).map((f) => f.y - f.size - 6));
    return { ...plan, drawn: { flowers, foot }, news: this.scatter(model, plan, tip, roof, 9) };
  }

  static land(ctx, { x, y, r, turn }, landed, palette) {
    const long = 3.4 + 2.6 * r;
    ctx.save();
    ctx.translate(x + (1 - easeOut(landed)) * 26, y - (1 - easeOut(landed)) * 34);
    ctx.rotate(turn + (1 - landed) * 2);
    ctx.globalAlpha = 0.72 * clamp(landed * 3);
    ctx.fillStyle = palette.fleck;
    ctx.beginPath();
    ctx.moveTo(-long, 0);
    ctx.bezierCurveTo(-long * 0.3, -long * 0.95, long, -long * 0.8, long, 0);
    ctx.bezierCurveTo(long * 0.8, long * 0.6, -long * 0.2, long * 0.5, -long, 0);
    ctx.fill();
    ctx.restore();
  }
}

/* Bamboo: brush and ink. A stalk grows by joints, and every joint is the same number of
   citations, so tall ones really hold more. New citations are leaves on the wind. */

class BambooScene extends PaintedScene {
  static painter = ink;

  static plan(model, w, h) {
    const plan = this.row(model, w, h, { 180: 9, all: 9 }, { top: 26, clear: 14, zero: 44, place: (things) => {
      const n = things.length;
      const pitch = Math.min(58, (w - 40) / n);
      const left = w - 20 - pitch * n;
      things.forEach((t, i) => { t.x = left + pitch * (i + 0.5); });
      return { pitch, left, reach: 34 };
    } });
    const { things, foot, y } = plan;
    const [low, high] = [Math.min(...things.map((t) => t.v)), Math.max(...things.map((t) => t.v))];
    const one = high > low ? (y(low) - y(high)) / (high - low) : 0; // pixels for each citation
    const per = PER_DOT.map((p) => p * one).find((p) => p >= 34) ?? 46;
    const most = Math.max(1, ...things.map((t) => t.gain));
    const stalks = things.map((t) => ({ x: t.x, y: t.y, leaves: t.gain ? 3 + Math.round(11 * (t.gain / most)) : 0 }));
    const roof = (x) => Math.min(foot - 10, ...stalks.filter((s) => Math.abs(s.x - x) < 30).map((s) => s.y - 12));
    const { above, corner } = this.room(model, h);
    // The seal goes where the paper is empty.
    const seal = [{ x: 34, y: corner + 26 }, { x: w - 34, y: above + 32 }].find((spot) => stalks.every((s) => Math.abs(s.x - spot.x) > 56 || s.y > spot.y + 34)) ?? null;
    return {
      ...plan, drawn: { stalks, joint: per, wide: Math.min(13, 6 + 60 / things.length), foot, seal },
      news: this.scatter(model, plan, stalks.at(-1), roof, 14)
    };
  }

  static land(ctx, { x, y, r, turn }, landed, palette) {
    const long = 6 + 6 * r;
    ctx.save();
    ctx.translate(x + (1 - easeOut(landed)) * 40, y - (1 - easeOut(landed)) * 20);
    ctx.rotate(-0.5 + Math.sin(turn) * 0.7 + (1 - landed) * 2);
    ctx.globalAlpha = 0.9 * clamp(landed * 3);
    ctx.fillStyle = palette.fleck;
    ctx.beginPath();
    ctx.moveTo(-long, 0);
    ctx.quadraticCurveTo(-long * 0.3, -long * 0.34, long, long * 0.1);
    ctx.quadraticCurveTo(-long * 0.2, long * 0.26, -long, 0);
    ctx.fill();
    ctx.restore();
  }
}

/* City: a three-ink print. A tower for each stretch of time, as tall as your total by then,
   with windows lit by the citations it added. New ones light up as you open it. */

class CityScene extends PaintedScene {
  static painter = print;

  static plan(model, w, h) {
    let wide = 0;
    const plan = this.row(model, w, h, { 180: 13, all: 13 }, { top: 40, clear: 24, zero: 56, place: (things) => {
      wide = Math.min(64, w / things.length);
      const left = w - wide * things.length;
      things.forEach((t, i) => { t.x = left + wide * (i + 0.5); });
      return { pitch: wide, left, reach: wide / 2 };
    } });
    const { things, foot } = plan;
    const face = wide * 0.7;
    // Windows as large as they can be while every citation still gets one, or else each stands for a few.
    const grid = (pitch) => things.map((t) => ({ across: Math.max(1, Math.floor((face - 2) / pitch)), down: Math.max(1, Math.floor((foot - t.y - 10) / (pitch * 1.3))) }));
    const pitch = [9, 8, 7, 6.2, 5.4, 4.8].find((p) => grid(p).every((g, i) => g.across * g.down >= things[i].gain * 1.12)) ?? 4.8;
    const grids = grid(pitch);
    const fullest = Math.max(...grids.map((g, i) => things[i].gain / (0.9 * g.across * g.down)));
    const per = Math.max(1, Math.ceil(fullest));
    const lit = things.map((t) => (t.gain ? Math.max(1, Math.round(t.gain / per)) : 0));
    const last = things.length - 1;
    const fresh = Math.min(lit[last], Math.max(0, Math.round((model.count - (model.base ?? model.count)) / per)));
    let news = [];
    const towers = things.map((t, i) => {
      const { across, down } = grids[i];
      const left = t.x - wide / 2;
      const inset = (face - across * pitch) / 2 + pitch * 0.22;
      const windows = Array.from({ length: across * down }, (_, k) => ({ x: left + inset + (k % across) * pitch, y: t.y + 9 + Math.floor(k / across) * pitch * 1.3, order: speckle(k + 1, i + 1) })).sort((a, b) => a.order - b.order);
      const on = i === last ? lit[i] - fresh : lit[i];
      if (i === last) news = windows.slice(on, lit[i]).map(({ x, y }) => ({ x, y, size: pitch }));
      return { x: left, y: t.y, roof: Math.floor(speckle(i, 5) * 4), windows: windows.map(({ x, y }, k) => ({ x: +x.toFixed(1), y: +y.toFixed(1), on: k < on })) };
    });
    return { ...plan, per, drawn: { towers, wide, pitch, foot }, news };
  }

  static land(ctx, { x, y, size }, landed, palette) {
    const glow = 1 - landed;
    ctx.fillStyle = palette.fleck;
    ctx.globalAlpha = 0.4 * glow;
    ctx.fillRect(x - size * glow, y - size * glow, size * (0.56 + 2 * glow), size * (0.74 + 2 * glow));
    ctx.globalAlpha = 1;
    ctx.fillRect(x, y, size * 0.56, size * 0.74);
  }
}

/* Hillside: oil paint. The land is your history, under a sky that turns around the sun. */

class HillsideScene extends PaintedScene {
  static painter = oil;

  static plan(model, w, h) {
    const { above, foot, corner, markY } = this.room(model, h);
    const line = lineOf(model);
    const [start, end] = [line[0].t, line.at(-1).t];
    const x = (t) => ((t - start) / Math.max(1, end - start)) * w;
    const marks = line.map((p) => ({ x: x(p.t), v: p.v }));
    const reach = [...marks];
    const next = marks.findIndex((m) => m.x > CORNER.width);
    if (next > 0) { // a steep stretch has to clear the number too, not just its two ends
      const [a, b] = [marks[next - 1], marks[next]];
      reach.push({ x: CORNER.width - 1, v: between(a.v, b.v, (CORNER.width - a.x) / (b.x - a.x)) });
    }
    const y = climb(reach, { floor: foot - 42, top: above + 42, zero: model.range === 'all', corner: corner + 14 });

    const rough = Array.from({ length: w + 1 }, (_, i) => {
      while (marks[1]?.x <= i) marks.shift();
      const [a, b] = marks;
      return b ? between(y(a.v), y(b.v), clamp((i - a.x) / Math.max(0.01, b.x - a.x))) : y(a.v);
    });
    const soften = (list) => list.map((_, i) => {
      const reach = Math.min(5, i, w - i); // the ends stay put
      let sum = 0;
      for (let j = i - reach; j <= i + reach; j++) sum += list[j];
      return sum / (2 * reach + 1);
    });
    const top = soften(soften(rough));
    return {
      w, h, foot, line: top, drawn: { top, foot, sun: openSky(top, w, corner, 40) },
      news: this.scatter(model, { w, h }, { x: w - 14, y: top[w] }, (x) => top[Math.round(x)] - 5, 8),
      markY, marks: dateMarks(start, end, x, 18, w - 18), stops: lineStops(line, x, model.count)
    };
  }

  static land(ctx, { x, y, r, turn }, landed, palette) {
    const size = pop(landed) * (1.1 + 2.4 * r * r);
    ctx.fillStyle = palette.fleck;
    ctx.beginPath();
    ctx.ellipse(x, y, size * 1.12, size * 0.9, turn, 0, 7);
    ctx.fill();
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
    shelf = await caches.open('paintings');
    const kept = await shelf.match(url);
    if (kept) return await createImageBitmap(await kept.blob());
  } catch { /* paint it again */ }
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve))); // the number shows first
  const canvas = make();
  canvas.toBlob(async (blob) => {
    try {
      await shelf?.delete(url, { ignoreSearch: true });
      await shelf?.put(url, new Response(blob));
      await caches.delete('pictures'); // where 3.4.0 kept its own
    } catch { /* no room: it is painted again next time */ }
  }, 'image/webp', 0.94);
  return canvas;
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
  static arrival = 1000; // the coins wait for the stairs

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
    const tossed = clamp((arrived - 0.38) / 0.62);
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
    const bounce = landing ? Math.abs(Math.sin(tossed * Math.PI * 4)) * 7 : 0;
    const top = y - SCHOLAR.length * u - bounce;
    const inks = { h: palette.hat, s: palette.skin, k: palette.eye, r: palette.robe, w: palette.shine, c: palette.coin };
    pixels(ctx, SCHOLAR, x - 5.5 * u, top, u, (dot) => inks[dot]);

    // New citations: a coin each, up to eight, then the total won
    if (!won || built < 1) return;
    if (landing && won > 0) {
      const coins = Math.min(8, won);
      for (let i = 0; i < coins; i++) {
        const life = turnOf(tossed, i, coins, 0.35);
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

/* The clean line charts: Curve, Milestones, Pace, Versus, Beads and Levels. Each answers
   its own question, and they share one honest curve. */

// Gives each point its slope, so the smooth line through all of them never rises or dips
// between two points more than the points do (a monotone cubic).
function bend(pts) {
  const rise = pts.slice(1).map((p, i) => (p.y - pts[i].y) / Math.max(1e-6, p.x - pts[i].x));
  pts.forEach((p, i) => {
    const a = rise[i - 1] ?? rise[i];
    const b = rise[i] ?? a;
    const before = i ? p.x - pts[i - 1].x : 1;
    const after = pts[i + 1] ? pts[i + 1].x - p.x : 1;
    p.m = a * b > 0 ? (3 * (before + after)) / ((2 * after + before) / a + (after + 2 * before) / b) : 0;
  });
  return pts;
}
function traceBend(ctx, pts) {
  pts.forEach((p, i) => {
    if (!i) return ctx.lineTo(p.x, p.y);
    const o = pts[i - 1];
    const third = (p.x - o.x) / 3;
    ctx.bezierCurveTo(o.x + third, o.y + o.m * third, p.x - third, p.y - p.m * third, p.x, p.y);
  });
}
// The spot on the line at a sliding view.at
function onBend(pts, at) {
  const i = Math.min(pts.length - 1, Math.floor(at));
  const [a, b] = [pts[i], pts[i + 1]];
  if (!b) return { x: a.x, y: a.y };
  const s = at - i;
  const wide = b.x - a.x;
  return {
    x: a.x + wide * s,
    y: a.y * (1 + 2 * s) * (1 - s) ** 2 + wide * a.m * s * (1 - s) ** 2 + b.y * s * s * (3 - 2 * s) + wide * b.m * s * s * (s - 1)
  };
}

// Draws once up to the moment you point at, and once, faded, after it.
function thenFaded(ctx, x, { built }, w, h, fade, draw) {
  for (const [from, to, alpha] of [[-20, x, 1], [x, built < 1 ? x : w + 20, fade]]) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(from, -20, to - from, h + 40);
    ctx.clip();
    ctx.globalAlpha = alpha;
    draw();
    ctx.restore();
  }
}

// Round numbers to rule a chart with. The scale starts on one and ends at the highest value.
function rulesFor(values, count) {
  let low = Math.min(...values);
  let high = Math.max(...values);
  if (high - low < 2) { low = Math.max(0, low - 1); high += 1; }
  const step = niceStep(high - low, count);
  low = Math.floor(low / step) * step;
  const rows = [];
  for (let v = low; v <= high; v += step) rows.push(v);
  return { low, high, rows, step };
}

// Dates under a line: today, then back from it as often as they fit.
function datesUnder(spots, x, left, right, gap = 58) {
  const long = spots.at(-1).t - spots[0].t > 300 * DAY_MS;
  const years = spots.at(-1).t - spots[0].t > 900 * DAY_MS;
  const text = years ? (t) => String(new Date(t).getFullYear()) : long ? (t) => new Date(t).toLocaleDateString(undefined, { month: 'short' }) : shortDate;
  if (years) return dateMarks(spots[0].t, spots.at(-1).t, x, left, right).map((m) => ({ ...m, align: 'center' }));
  const marks = [{ x: right, text: 'Today', align: 'right' }];
  const every = Math.ceil(gap / ((x(spots.at(-1).t) - x(spots[0].t)) / (spots.length - 1)));
  for (let i = spots.length - 1 - every; i >= 0; i -= every) {
    const mark = { x: Math.max(left + 14, x(spots[i].t)), text: text(spots[i].t), align: 'center' };
    if (x(spots[i].t) > left - 1 && mark.x < right - 52 && mark.text !== marks.at(-1).text) marks.push(mark);
  }
  return marks;
}

// A range longer than the history is all of it.
const rangeWithin = ({ points, range }) => (rangeStart(points, range) < startOfDay(points[0].t) ? 'all' : range);

function disc(ctx, x, y, r, fill, ring, width = 2) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (ring) { ctx.lineWidth = width; ctx.strokeStyle = ring; ctx.stroke(); }
}
// New citations: one ring opens around today and is gone.
function ping(ctx, x, y, color, arrived) {
  if (arrived >= 1) return;
  ctx.save();
  ctx.globalAlpha = 0.7 * (1 - arrived);
  disc(ctx, x, y, 6 + 18 * easeOut(arrived), null, color, 2);
  ctx.restore();
}
const spotStops = (spots, count) => spots.map((p, i) => ({ x: p.x, count: p.v, lines: i < spots.length - 1 ? [onDay(p.t), sinceThen(count - p.v)] : [onDay(p.t)] }));

/* Curve: the chart most people have in mind. A line, its dots, a few numbers beside it. */

class CurveScene extends Scene {
  static plan(model, w, h) {
    const spots = momentsOf(model.points, model.range, 13);
    const { low, high, rows } = rulesFor(spots.map((p) => p.v), 4);
    const left = formatCount(rows.at(-1)).length * 7 + 12;
    const right = w - 7;
    const top = 12;
    const bottom = h - 26;
    const start = spots[0].t;
    const x = (t) => left + 6 + ((t - start) / (spots.at(-1).t - start)) * (right - left - 6);
    const y = (v) => bottom - ((v - low) / (high - low)) * (bottom - top);
    for (const p of spots) { p.x = x(p.t); p.y = y(p.v); }
    return { w, h, left, bottom, spots: bend(spots), rows: rows.map((v) => ({ y: y(v), text: formatCount(v) })), marks: datesUnder(spots, x, left, w), stops: spotStops(spots, model.count) };
  }

  static paint(ctx, { w, h, left, bottom, spots, rows, marks }, palette, view) {
    const here = onBend(spots, view.at);
    const last = spots.length - 1;
    ctx.lineWidth = 1;
    ctx.font = `12px ${palette.numberFont}`;
    ctx.textAlign = 'left';
    for (const [i, row] of rows.entries()) {
      ctx.strokeStyle = i ? palette.rule : palette.floor;
      ctx.beginPath();
      ctx.moveTo(left, Math.round(row.y) + 0.5);
      ctx.lineTo(w, Math.round(row.y) + 0.5);
      ctx.stroke();
      ctx.fillStyle = palette.muted;
      ctx.fillText(row.text, 0, row.y + 4);
    }
    writeMarks(ctx, marks, h - 4, palette.mainFont, palette.muted);
    if (view.built === 1 && view.at < last - 0.02) {
      ctx.strokeStyle = palette.stroke;
      ctx.beginPath();
      ctx.moveTo(here.x, here.y);
      ctx.lineTo(here.x, bottom);
      ctx.stroke();
    }
    thenFaded(ctx, here.x, view, w, h, 0.3, () => {
      ctx.beginPath();
      traceBend(ctx, spots);
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.strokeStyle = palette.stroke;
      ctx.stroke();
    });
    spots.forEach((p, i) => {
      if (view.built < 1 && i > view.at) return;
      disc(ctx, p.x, p.y, 3.6, palette.ground, i > view.at + 0.5 ? palette.pale : palette.stroke, 2);
    });
    ping(ctx, here.x, here.y, palette.stroke, view.arrived);
    disc(ctx, here.x, here.y, 6, palette.stroke, palette.ground, 2.5);
  }
}

/* Milestones: no axis. The line carries its own round numbers, each with the day you passed it. */

class MilestonesScene extends Scene {
  static plan(model, w, h, palette) {
    const { points, range, count } = model;
    const spots = momentsOf(points, range, 13);
    const [start, end] = [spots[0], spots.at(-1)];
    const { step } = rulesFor(spots.map((p) => p.v), 5);
    const passed = [];
    let best = start.v;
    for (const p of points) {
      if (p.t <= start.t || p.v <= best) continue;
      const value = Math.floor(p.v / step) * step;
      // On the day's own spot, so a short range doesn't kink
      const t = Math.min(end.t, startOfDay(p.t, 1) - 1);
      if (value > best) passed.push({ t, v: countAt(points, t), value });
      best = p.v;
    }
    const near = (end.t - start.t) / 30;
    if (passed.at(-1)?.t === end.t) spots.pop();
    const all = [...spots.filter((s) => !passed.some((p) => Math.abs(p.t - s.t) < near) || s === start || s === end), ...passed].sort((a, b) => a.t - b.t);

    // The next one, if there's room to draw it to scale.
    const pace = pacePerDay(points);
    const next = (Math.floor(count / step) + 1) * step;
    const wait = ((next - count) / pace) * DAY_MS;
    const share = wait / (end.t - start.t);
    const ahead = pace > 0 && share > 0.045 && share < 0.32 ? { t: end.t + wait, v: next, value: next } : null;

    const values = all.map((p) => p.v);
    const low = Math.min(...values);
    const high = Math.max(...values, ahead?.v ?? 0);
    const [top, bottom] = [16, h - 42];
    const x = (t) => 5 + ((t - start.t) / ((ahead?.t ?? end.t) - start.t)) * (w - 13);
    const y = (v) => (high > low ? bottom - ((v - low) / (high - low)) * (bottom - top) : (top + bottom) / 2);
    for (const p of [...all, ...(ahead ? [ahead] : [])]) { p.x = x(p.t); p.y = y(p.v); }
    const label = (end.t - start.t > 300 * DAY_MS ? inMonth : shortDate);
    measuring.font = `600 15px ${palette.numberFont}`;
    // With no round number passed, say where it started.
    const marked = passed.length || start.v === count ? passed : [{ ...start, value: start.v }];
    const tags = [...marked, ...(ahead ? [ahead] : [])].map((p) => {
      const wide = measuring.measureText(formatCount(p.value)).width;
      return { ...p, wide, left: p.x > wide + (p === ahead ? 150 : 96), text: p === ahead ? `around ${label(p.t)}` : label(p.t + (p.t === start.t ? 1 : 0)), order: Math.max(0, all.indexOf(p)), ahead: p === ahead, falling: p.v > count };
    });
    return { w, h, spots: bend(all), tags, end, ahead, stops: spotStops(all, count).map((s, i) => (all[i].value ? { ...s, lines: [`passed ${formatCount(all[i].value)} on ${onDay(all[i].t)}`] } : s)),
      marks: endMarks(start.t + 1, 0, w).map((m) => (m.text === 'Today' && ahead ? { x: end.x, text: 'Today', align: end.x > w - 24 ? 'right' : 'center' } : m)) };
  }

  static paint(ctx, { w, h, spots, tags, end, ahead, marks }, palette, view) {
    const here = onBend(spots, view.at);
    writeMarks(ctx, marks, h - 4, palette.mainFont, palette.muted);
    thenFaded(ctx, here.x, view, end.x, h, 0.3, () => {
      ctx.beginPath();
      traceBend(ctx, spots);
      ctx.lineWidth = 1.75;
      ctx.lineCap = 'round';
      ctx.strokeStyle = palette.stroke;
      ctx.stroke();
    });
    if (ahead && view.built === 1) {
      ctx.setLineDash([1.5, 5]);
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.75;
      ctx.strokeStyle = palette.stroke;
      ctx.beginPath();
      ctx.moveTo(end.x, end.y);
      ctx.lineTo(ahead.x, ahead.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const tag of tags) {
      if (view.built < 1 && (tag.ahead || tag.order > view.at)) continue;
      ctx.globalAlpha = !tag.ahead && tag.order > view.at + 0.5 ? 0.35 : 1;
      disc(ctx, tag.x, tag.y, tag.ahead ? 4 : 4.5, tag.ahead ? palette.ground : palette.stroke, tag.ahead ? palette.stroke : palette.ground, tag.ahead ? 1.75 : 2);
      const side = tag.left ? -1 : 1;
      const y = tag.y + (tag.left || tag.falling ? -4 : 21); // the line is never above to the left, or below to the right
      ctx.textAlign = tag.left ? 'right' : 'left';
      ctx.font = `600 15px ${palette.numberFont}`;
      ctx.fillStyle = tag.ahead ? palette.muted : palette.ink;
      ctx.fillText(formatCount(tag.value), tag.x + side * 9, y);
      ctx.font = `italic 13px ${palette.mainFont}`;
      ctx.fillStyle = palette.muted;
      ctx.fillText(tag.text, tag.x + side * (tag.wide + 16), y);
      ctx.globalAlpha = 1;
    }
    ping(ctx, here.x, here.y, palette.stroke, view.arrived);
    disc(ctx, here.x, here.y, 6, palette.stroke, palette.ground, 2.5);
  }
}

/* Pace: the total above, and what each stretch added below. Every bar covers the same number of days. */

class PaceScene extends Scene {
  static plan(model, w, h) {
    const parts = splitInto(model.points, rangeWithin(model), 17, Date.now(), [1, 2, 7, 14, 30, 91, 182, 365]);
    const values = [parts[0].from, ...parts.map((p) => p.to)];
    const { low, high, rows } = rulesFor(values, 3);
    const right = w - 14 - formatCount(high).length * 7;
    const slot = right / parts.length;
    const line = { top: 10, bottom: Math.round(h * 0.54) };
    const bars = { top: line.bottom + 46, bottom: h - 24 };
    const y = (v) => line.bottom - ((v - low) / (high - low)) * (line.bottom - line.top);
    const spots = bend(values.map((v, i) => ({ x: 4 + i * ((right - 4) / parts.length), y: y(v), v })));
    const most = Math.max(1, ...parts.map((p) => p.gain));
    const least = Math.min(0, ...parts.map((p) => p.gain));
    const by = (v) => bars.bottom - ((v - least) / (most - least)) * (bars.bottom - bars.top);
    const days = Math.round((parts.at(-1).end - parts.at(-1).start) / DAY_MS);
    const mean = parts.reduce((sum, p) => sum + p.gain, 0) / parts.length;
    return { w, h, right, slot, line, bars, spots, parts, rows: rows.map((v) => ({ y: y(v), text: formatCount(v) })), zero: by(0), by, mean, days,
      marks: endMarks(Math.max(parts[0].start, model.points[0].t), 0, right),
      stops: parts.map((p, i) => ({ x: spots[i + 1].x - slot / 2, count: p.to, lines: [gainText(p.gain), days === 1 ? onDay(p.start) : betweenDays(p.start, p.end)] })) };
  }

  static hit({ stops, slot }, x) { return Math.max(0, Math.min(stops.length - 1, Math.floor((x - stops[0].x + slot / 2) / slot))); }

  static paint(ctx, plan, palette, view) {
    const { w, h, right, slot, line, bars, spots, parts, rows, by, zero, mean, days, marks } = plan;
    const chosen = Math.round(view.at);
    ctx.lineWidth = 1;
    ctx.font = `12px ${palette.numberFont}`;
    ctx.textAlign = 'right';
    for (const row of rows) {
      ctx.strokeStyle = palette.rule;
      ctx.beginPath();
      ctx.moveTo(0, Math.round(row.y) + 0.5);
      ctx.lineTo(right, Math.round(row.y) + 0.5);
      ctx.stroke();
      ctx.fillStyle = palette.muted;
      ctx.fillText(row.text, w, row.y + 4);
    }
    // The line, with the stretch you point at in colour
    ctx.lineCap = ctx.lineJoin = 'round';
    const here = onBend(spots, view.at + 1);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-10, -10, (view.built < 1 ? here.x : w) + 10, h);
    ctx.clip();
    ctx.beginPath();
    traceBend(ctx, spots);
    ctx.lineWidth = 2;
    ctx.strokeStyle = palette.ink;
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(here.x - slot, -10, slot, h);
    ctx.clip();
    ctx.beginPath();
    traceBend(ctx, spots);
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = palette.stroke;
    ctx.stroke();
    ctx.restore();
    ping(ctx, here.x, here.y, palette.stroke, view.arrived);
    disc(ctx, here.x, here.y, 5, palette.stroke, palette.ground, 2);

    ctx.textAlign = 'left';
    ctx.font = `600 12px ${palette.mainFont}`;
    ctx.fillStyle = palette.ink;
    ctx.fillText(`New every ${{ 1: 'day', 7: 'week', 14: '2 weeks', 91: '3 months', 182: '6 months', 365: 'year' }[days] ?? `${days} days`}`, 0, line.bottom + 24);
    parts.forEach((p, i) => {
      const grown = view.built < 1 ? easeOut(turnOf(view.built, i, parts.length)) : 1;
      const [a, b] = [zero, between(zero, by(p.gain), grown)];
      const tall = Math.abs(a - b);
      ctx.save();
      ctx.beginPath();
      if (tall < 1) ctx.rect(i * slot + 1.5, zero - 1, slot - 3, 1);
      else ctx.roundRect(i * slot + 1.5, Math.min(a, b), slot - 3, tall, p.gain > 0 ? [2, 2, 0, 0] : [0, 0, 2, 2]);
      ctx.clip();
      ctx.fillStyle = i === chosen ? palette.dim : palette.pale;
      ctx.fillRect(i * slot, 0, slot, h);
      ctx.fillStyle = palette.stroke; // whatever beats your average
      if (mean > 0) ctx.fillRect(i * slot, 0, slot, by(mean));
      ctx.restore();
    });
    if (view.built === 1) {
      const p = parts[chosen];
      ctx.font = `600 12px ${palette.numberFont}`;
      const text = formatChange(p.gain) || '0';
      const half = ctx.measureText(text).width / 2;
      ctx.textAlign = 'center';
      ctx.fillStyle = palette.ink;
      const x = Math.min(right - half, Math.max(half, (chosen + 0.5) * slot));
      const under = parts.filter((_, i) => (i + 1) * slot > x - half - 2 && i * slot < x + half + 2); // it can be wider than its bar
      ctx.fillText(text, x, Math.min(zero, ...under.map((q) => by(q.gain)), mean > 0 ? by(mean) : h) - 6); // clear of the average too
    }
    if (mean > 0 && view.built === 1) {
      const y = Math.round(by(mean)) + 0.5;
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = palette.ink;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.textAlign = 'right';
      ctx.fillStyle = palette.muted;
      ctx.font = `12px ${palette.numberFont}`;
      ctx.fillText('avg', w, y - 1);
      ctx.fillText(mean < 10 ? mean.toFixed(1) : formatCount(Math.round(mean)), w, y + 12);
    }
    writeMarks(ctx, marks, h - 4, palette.mainFont, palette.muted);
  }
}

/* Versus: this stretch against the ones before it, all starting from zero. The gap is your lead. */

class VersusScene extends Scene {
  static plan(model, w, h, palette) {
    const { points } = model;
    const range = rangeWithin(model);
    const now = Date.now();
    const first = points[0].t;
    const tracked = Math.round((startOfDay(now, 1) - startOfDay(first)) / DAY_MS);
    const long = range === 'all' ? (tracked >= 730 ? 365 : Math.max(1, Math.floor(tracked / 2))) : Number(range);
    const lapStart = (k) => startOfDay(now, 1 - long * (k + 1));
    // Only stretches tracked from start to end, or the comparison wouldn't be fair
    const laps = [0, 1, 2, 3, 4].slice(0, range === 'all' ? 5 : 2).filter((k) => !k || lapStart(k) >= startOfDay(first));
    const beats = Math.min(long, 12);
    const runs = laps.map((k) => {
      const start = Math.max(lapStart(k), first);
      return Array.from({ length: beats + 1 }, (_, i) => {
        const t = i ? startOfDay(lapStart(k), Math.round((i * long) / beats)) - 1 : start;
        return { share: i / beats, t, v: countAt(points, t) - countAt(points, start) };
      });
    });
    const values = runs.flat().map((p) => p.v);
    const { low, high, rows } = rulesFor([0, ...values], 3);
    measuring.font = `700 18px ${palette.numberFont}`;
    const [left, right, top, bottom] = [2, w - 14 - Math.max(...runs.map((run) => measuring.measureText(formatChange(run.at(-1).v)).width)), 12, h - 26];
    const x = (s) => left + s * (right - left);
    const y = (v) => bottom - ((v - low) / (high - low)) * (bottom - top);
    for (const run of runs) { for (const p of run) { p.x = x(p.share); p.y = y(p.v); } bend(run); }
    // The numbers at the ends, pushed apart where they'd touch
    const ends = runs.map((run, i) => ({ i, y: run.at(-1).y, text: formatChange(run.at(-1).v) || '0' })).sort((a, b) => a.y - b.y);
    ends.forEach((e, i) => { e.at = i ? Math.max(e.y, ends[i - 1].at + 16) : e.y; });
    const over = ends.at(-1).at - (bottom + 2);
    if (over > 0) for (let i = ends.length - 1; i >= 0; i--) ends[i].at = Math.min(ends[i].at, (ends[i + 1]?.at ?? bottom + 18) - 16);
    const [mine, theirs] = runs;
    const span = long === 365 ? '12 months' : long === 1 ? 'day' : `${long} days`;
    return { w, h, right, bottom, runs, ends, rows: rows.map((v) => ({ y: y(v), text: formatCount(v), v })), span,
      stops: mine.map((p, i) => ({ x: p.x, count: countAt(points, p.t), lines: [onDay(p.t), theirs ? `${formatChange(p.v) || 0}, against ${formatChange(theirs[i].v) || 0} by then` : gainText(p.v)] })) };
  }

  static paint(ctx, { w, h, right, bottom, runs, ends, rows, span }, palette, view) {
    const [mine, theirs] = runs;
    const here = onBend(mine, view.at);
    const reach = view.built < 1 ? here.x : w;
    for (const row of rows) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = row.v ? palette.rule : palette.floor;
      ctx.beginPath();
      ctx.moveTo(0, Math.round(row.y) + 0.5);
      ctx.lineTo(right, Math.round(row.y) + 0.5);
      ctx.stroke();
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(-10, -20, reach + 10, h + 40);
    ctx.clip();
    if (theirs) {
      // Your lead in colour, a lag in grey
      const side = (run, edge) => {
        ctx.beginPath();
        ctx.moveTo(run[0].x, edge);
        traceBend(ctx, run);
        ctx.lineTo(run.at(-1).x, edge);
        ctx.closePath();
      };
      for (const [a, b, fill] of [[h, 0, palette.wash], [0, h, palette.lag]]) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-10, -20, here.x + 10, h + 40);
        ctx.clip();
        side(mine, a);
        ctx.clip();
        side(theirs, b);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.lineCap = ctx.lineJoin = 'round';
    runs.slice(1).reverse().forEach((run, i, all) => {
      ctx.beginPath();
      traceBend(ctx, run);
      ctx.lineWidth = 2;
      ctx.strokeStyle = i === all.length - 1 ? palette.past : palette.older;
      ctx.stroke();
    });
    ctx.restore();
    thenFaded(ctx, here.x, view, w, h, 0.25, () => {
      ctx.beginPath();
      traceBend(ctx, mine);
      ctx.lineWidth = 4;
      ctx.strokeStyle = palette.stroke;
      ctx.stroke();
    });
    if (theirs && view.built === 1) {
      const then = onBend(theirs, view.at);
      ctx.beginPath();
      ctx.moveTo(here.x, here.y);
      ctx.lineTo(then.x, then.y);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = palette.stroke;
      ctx.stroke();
      disc(ctx, then.x, then.y, 4.5, palette.past, palette.ground, 2);
    }
    ping(ctx, here.x, here.y, palette.stroke, view.arrived);
    disc(ctx, here.x, here.y, 7, palette.stroke, palette.ground, 2.5);
    if (view.built === 1) {
      ctx.textAlign = 'left';
      for (const e of ends) {
        ctx.font = `700 ${e.i ? 14 : 18}px ${palette.numberFont}`;
        ctx.fillStyle = e.i ? palette.muted : palette.ink;
        ctx.fillText(e.text, right + 12, e.at + 5);
      }
    }
    // The key says which is which.
    ctx.font = `13px ${palette.mainFont}`;
    ctx.textAlign = 'left';
    let x = 0;
    for (const [color, text, wide] of [[palette.stroke, `last ${span}`, 4], ...(theirs ? [[palette.past, `the ${span} before`, 2.5]] : []), ...(runs.length > 2 ? [[palette.older, 'and earlier', 2.5]] : [])]) {
      ctx.lineWidth = wide;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(x + 2, h - 8);
      ctx.lineTo(x + 14, h - 8);
      ctx.stroke();
      ctx.fillStyle = palette.muted;
      ctx.fillText(text, x + 20, h - 4);
      x += ctx.measureText(text).width + 34;
    }
  }
}

/* Beads: a string of beads. Where one hangs is your total, and how big it is, what it added. */

class BeadsScene extends Scene {
  static plan(model, w, h) {
    const parts = splitInto(model.points, rangeWithin(model), 13, Date.now(), [1, 3, 7, 14, 30]);
    const values = parts.map((p) => p.to);
    const [low, high] = [Math.min(...values, parts[0].from), Math.max(...values)];
    const widest = Math.min(19, (w / parts.length) * 0.5);
    const most = Math.max(1, ...parts.map((p) => Math.abs(p.gain)));
    const [top, bottom] = [widest + 22, h - 44 - widest];
    const y = (v) => (high > low ? bottom - ((v - low) / (high - low)) * (bottom - top) : (top + bottom) / 2);
    const edge = widest * 1.12 + 1; // the one you point at swells a little
    const x = (i) => edge + (parts.length > 1 ? i / (parts.length - 1) : 1) * (w - 2 * edge);
    const spots = parts.map((p, i) => ({ x: x(i), y: y(p.to), r: p.gain ? Math.max(4, widest * Math.sqrt(Math.abs(p.gain) / most)) : 2.5, gain: p.gain, v: p.to }));
    if (spots.length === 1) spots.unshift({ ...spots[0], x: edge, y: y(parts[0].from), r: 2.5, gain: 0 });
    const days = Math.round((parts.at(-1).end - parts.at(-1).start) / DAY_MS);
    const stops = spots.map((s, i) => { const p = parts[Math.max(0, i - spots.length + parts.length)]; return { x: s.x, count: s.v, lines: [gainText(p.gain), days === 1 ? onDay(p.start) : betweenDays(p.start, p.end)] }; });
    return { w, h, spots: bend(spots), stops, marks: endMarks(Math.max(parts[0].start, model.points[0].t), 0, w) };
  }

  static paint(ctx, { w, h, spots, marks }, palette, view) {
    const here = onBend(spots, view.at);
    const chosen = Math.round(view.at);
    writeMarks(ctx, marks, h - 4, palette.mainFont, palette.muted);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-10, -10, (view.built < 1 ? here.x : w) + 20, h + 20);
    ctx.clip();
    ctx.beginPath();
    traceBend(ctx, spots);
    ctx.lineWidth = 2;
    ctx.strokeStyle = palette.string;
    ctx.stroke();
    ctx.restore();
    spots.forEach((p, i) => {
      const grown = view.built < 1 ? pop(clamp((view.at - i + 1) / 2)) : 1;
      if (grown <= 0) return;
      const near = Math.max(0, 1 - Math.abs(view.at - i));
      const r = p.r * grown * (1 + 0.12 * near);
      if (p.gain < 0) disc(ctx, p.x, p.y, Math.max(0.5, r - 1), palette.ground, palette.stroke, 2);
      else disc(ctx, p.x, p.y, r, i === chosen ? palette.stroke : palette.bead);
    });
    ping(ctx, here.x, here.y, palette.stroke, view.arrived);
    if (view.built === 1) {
      const p = spots[chosen];
      const text = formatChange(p.gain) || '0';
      ctx.font = `700 15px ${palette.numberFont}`;
      const half = ctx.measureText(text).width / 2;
      // Clear of the line: above and to the left where it climbs, below where it falls
      const climbs = spots[chosen + 1]?.y < p.y - 3;
      const falls = !climbs && spots[chosen - 1]?.y < p.y - 3;
      ctx.textAlign = 'center';
      ctx.fillStyle = palette.ink;
      ctx.fillText(text, Math.min(w - half, Math.max(half, p.x - (climbs || falls ? half : 0))), falls ? p.y + p.r + 18 : p.y - p.r - 8);
    }
  }
}

/* Levels: one solid shape. Each white rule starts on the day you passed that number. */

class LevelsScene extends Scene {
  static plan(model, w, h) {
    const spots = momentsOf(model.points, model.range, 12);
    const values = spots.map((p) => p.v);
    const base = model.card ? h - 34 : h - 118;
    const [start, end] = [spots[0].t, spots.at(-1).t];
    const x = (t) => ((t - start) / (end - start)) * (w - 26);
    for (const p of spots) p.x = x(p.t);
    const y = climb(spots, { floor: base - 34, top: 76, zero: model.range === 'all', corner: 150, width: 230 });
    for (const p of spots) p.y = y(p.v);
    bend(spots);
    const { rows } = rulesFor(values, 5);
    const rules = rows.filter((v) => v > values[0] || model.range === 'all').map((v) => {
      const i = spots.findIndex((p) => p.v >= v);
      return { y: y(v), v, text: formatCount(v), i };
    }).filter((r) => r.i >= 0 && r.v > 0);
    return { w, h, base, spots, rules, marks: datesUnder(spots, x, 20, w - 20, 70), stops: spotStops(spots, model.count) };
  }

  // The canvas is the whole popup, but the buttons and figures on it aren't the chart.
  point(x, y) {
    if (y > 46 && y < this.plan.base + 4) super.point(x, y);
    else this.look(null);
  }

  static paint(ctx, { w, h, base, spots, rules, marks }, palette, view) {
    const here = onBend(spots, view.at);
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(-2, h);
      ctx.lineTo(-2, spots[0].y);
      traceBend(ctx, spots);
      ctx.lineTo(w + 2, spots.at(-1).y);
      ctx.lineTo(w + 2, h);
      ctx.closePath();
    };
    ctx.save();
    const lift = view.built < 1 ? 1 - easeOut(view.built) : 0;
    ctx.translate(0, lift * 60);
    shape();
    ctx.fillStyle = palette.stroke;
    ctx.fill();
    ctx.clip();
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.cut;
    ctx.fillStyle = palette.onDeep;
    ctx.font = `600 12px ${palette.numberFont}`;
    ctx.textAlign = 'right';
    for (const rule of rules) {
      const y = Math.round(rule.y) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      if (rule.y - spots.at(-1).y > 16) ctx.fillText(rule.text, w - 16, y + 15);
    }
    ctx.restore();
    writeMarks(ctx, marks, base - 4, palette.mainFont, palette.onDeepSoft);
    if (view.built === 1) {
      spots.forEach((p, i) => { if (i && i < spots.length - 1) disc(ctx, p.x, p.y, 3.5, palette.ground, palette.stroke, 2.5); });
      if (view.at < spots.length - 1.02) {
        ctx.beginPath();
        ctx.moveTo(here.x, here.y);
        ctx.lineTo(here.x, base - 20);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = palette.onDeep;
        ctx.stroke();
      }
      ping(ctx, here.x, here.y, palette.stroke, view.arrived);
      disc(ctx, here.x, here.y, 7, palette.ground, palette.stroke, 4);
    }
  }
}

const SCENES = {
  curve: CurveScene, milestones: MilestonesScene, pace: PaceScene, versus: VersusScene, beads: BeadsScene, levels: LevelsScene,
  bloom: BloomScene, garden: GardenScene, arcade: ArcadeScene, city: CityScene, bamboo: BambooScene,
  hillside: HillsideScene, simple: SimpleScene, poster: PosterScene, journal: JournalScene, ticker: TickerScene
};

/* A whole card with its number, for saved pictures and the settings gallery */

// `bare` leaves out the number, for the tiles in the style menu.
function paintCard(style, ctx, width, height, model, palette, bare = false) {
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
    if (['Clean', 'Detailed'].includes(STYLES[style].kind)) place(20, 112, w - 40, h - 126);
    else if (style === 'arcade') place(0, 10, w, h - 10);
    else place(0, 0, w, h);
    if (style === 'arcade') write('CITATIONS', 18, 100, `700 11px ${palette.mainFont}`, palette.muted);
    else if (!bare) {
      number(style === 'milestones' ? 66 : 58, 18, 66, 'left', style === 'milestones' ? 400 : 700);
      write('citations', 20, 88, small, palette.muted);
    }
  }
  ctx.restore();
}

/* Tiles for the style menu: each style in 78 × 60, always climbing the same way, so you know it at
   a glance whatever your own history looks like. Charts are drawn for this size, pictures are cropped. */

const MINI = { w: 78, h: 60 };
const MINI_CLIMB = [0, 0.05, 0.13, 0.28, 0.42, 0.66, 0.8, 1];
const miniLine = (left, right, top, bottom, climb = MINI_CLIMB) =>
  bend(climb.map((share, i) => ({ x: left + (i / (climb.length - 1)) * (right - left), y: bottom - share * (bottom - top) })));

const MINI_CHARTS = {
  curve(p, { rule, line }) {
    for (const y of [15, 31, 47]) rule(p.rule, 9, y, 69);
    const spots = miniLine(11, 66, 12, 47);
    line(spots, p.stroke, 1.75);
    for (const s of spots.slice(0, -1)) disc(this, s.x, s.y, 2.1, p.ground, p.stroke, 1.3);
    disc(this, spots.at(-1).x, spots.at(-1).y, 3.2, p.stroke);
  },
  milestones(p, { rule, line }) {
    const spots = miniLine(8, 60, 18, 50);
    line(spots, p.stroke, 1.2);
    for (const i of [3, 5]) {
      disc(this, spots[i].x, spots[i].y, 2.4, p.stroke);
      rule(p.ink, spots[i].x - 14, spots[i].y - 2, spots[i].x - 5, 2);
      rule(p.muted, spots[i].x - 24, spots[i].y - 2, spots[i].x - 16, 1);
    }
    disc(this, spots.at(-1).x, spots.at(-1).y, 3, p.stroke);
    disc(this, 69, 11, 2.2, null, p.stroke, 1.2);
  },
  beads(p, { line }) {
    const spots = miniLine(9, 66, 15, 46);
    line(spots, p.string, 1.2);
    spots.forEach((s, i) => disc(this, s.x, s.y, [1.8, 2.4, 3, 4.6, 3.6, 5.4, 4, 5.6][i], i < 7 ? p.bead : p.stroke));
  },
  simple(p, { line, under }) {
    const spots = miniLine(8, 67, 13, 46);
    under(spots, p.wash, 52);
    line(spots, p.stroke, 2.4);
    disc(this, 67, 13, 3.4, p.stroke, p.ground, 1.5);
  },
  pace(p, { line }) {
    const spots = miniLine(9, 68, 9, 27);
    line(spots, p.ink, 1.5);
    disc(this, 68, 9, 2.6, p.stroke);
    [4, 6, 9, 8, 13, 11, 16, 19].forEach((tall, i) => {
      const x = 9 + i * 7.6;
      this.fillStyle = p.pale;
      this.fillRect(x, 53 - Math.min(tall, 9), 5.8, Math.min(tall, 9));
      this.fillStyle = p.stroke;
      if (tall > 9) this.fillRect(x, 53 - tall, 5.8, tall - 9);
    });
  },
  versus(p, { rule, line }) {
    rule(p.floor, 8, 50, 70);
    const mine = miniLine(9, 64, 11, 50, [0, 0.18, 0.3, 0.52, 0.68, 0.84, 1]);
    const theirs = miniLine(9, 64, 28, 50, [0, 0.14, 0.36, 0.5, 0.74, 0.9, 1]);
    this.beginPath();
    traceBend(this, mine);
    for (const s of [...theirs].reverse()) this.lineTo(s.x, s.y);
    this.fillStyle = p.wash;
    this.fill();
    line(theirs, p.past, 1.4);
    line(mine, p.stroke, 2.4);
    disc(this, 64, 28, 2.2, p.past);
    disc(this, 64, 11, 3.4, p.stroke);
  },
  journal(p, { rule, line }) {
    this.lineWidth = 0.9;
    this.strokeStyle = p.ink;
    this.strokeRect(14.5, 8.5, 51, 33);
    for (const y of [17, 25, 33]) rule(p.ink, 14.5, y, 17.5, 0.9);
    line(miniLine(15, 54, 15, 40), p.stroke, 1.5);
    this.setLineDash([2, 2]);
    line(miniLine(54, 65, 10, 15, [0, 1]), p.stroke, 1.2);
    this.setLineDash([]);
    rule(p.ink, 20, 50, 34, 1.6);
    rule(p.muted, 36, 50, 60, 1);
  },
  ticker(p, { rule, line, under }) {
    this.setLineDash([1.5, 2]);
    for (const y of [18, 31, 44]) rule(p.grid, 0, y, 60);
    this.setLineDash([]);
    const spots = miniLine(0, 58, 15, 47, [0, 0.12, 0.08, 0.3, 0.42, 0.36, 0.7, 0.82, 1]);
    const haze = this.createLinearGradient(0, 12, 0, 56);
    haze.addColorStop(0, p.haze);
    haze.addColorStop(1, p.hazeEnd);
    under(spots, haze, 56);
    line(spots, p.stroke, 1.6);
    this.fillStyle = p.stroke;
    this.fillRect(61, 11, 17, 8);
  },
  levels(p, { line, under }) {
    const spots = miniLine(0, 68, 11, 48);
    under([...spots, { x: 79, y: 11, m: 0 }], p.stroke, 61);
    this.save();
    this.clip();
    for (const y of [24, 36]) { this.fillStyle = p.cut; this.fillRect(0, y, 78, 1); }
    this.restore();
    for (const s of spots.slice(1, -1)) disc(this, s.x, s.y, 1.8, p.ground, p.stroke, 1.2);
    disc(this, 68, 11, 3.4, p.ground, p.stroke, 2);
  },
  poster(p) {
    // Each number as wide as its share of the last, all on one left edge.
    for (const [text, size, y, color] of [['338', 10.5, 14, p.row(0.4)], ['723', 19, 29.5, p.row(0.8)], ['1,284', 28, 52, p.now]]) {
      this.font = `900 ${size}px ${p.numberFont}`;
      this.letterSpacing = `${-0.05 * size}px`;
      this.fillStyle = color;
      this.fillText(text, 6, y, 68);
    }
    this.letterSpacing = '0px';
  }
};
// The most telling part of a whole card: left, top and width, on a card 380 wide.
const MINI_CROPS = { bloom: [52, 8, 276], arcade: [176, 96, 204], garden: [128, 14, 252], city: [128, 20, 252], bamboo: [128, 8, 252], hillside: [128, 40, 252] };
const miniStory = () => Array.from({ length: 900 }, (_, i) => ({ t: Date.now() - (899 - i) * DAY_MS, v: Math.round(1240 * ((i + 40) / 939) ** 2 + 6 * Math.sin(i)) }));

function paintMini(style, canvas, palette) {
  const sharp = Math.max(2, devicePixelRatio || 1);
  canvas.width = MINI.w * sharp;
  canvas.height = MINI.h * sharp;
  const ctx = canvas.getContext('2d');
  if (MINI_CROPS[style]) {
    const [left, top, wide] = MINI_CROPS[style];
    const zoom = canvas.width / wide;
    const card = document.createElement('canvas');
    card.width = Math.round(380 * zoom);
    card.height = Math.round(400 * zoom);
    paintCard(style, card.getContext('2d'), card.width, card.height, { points: miniStory(), count: 1284, range: 'all' }, palette, true);
    ctx.drawImage(card, -left * zoom, -top * zoom);
    return;
  }
  ctx.scale(sharp, sharp);
  ctx.fillStyle = palette.ground;
  ctx.fillRect(0, 0, MINI.w, MINI.h);
  ctx.lineCap = ctx.lineJoin = 'round';
  MINI_CHARTS[style].call(ctx, palette, {
    line(spots, color, width) {
      ctx.beginPath();
      traceBend(ctx, spots);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
    },
    under(spots, color, floor) {
      ctx.beginPath();
      traceBend(ctx, spots);
      ctx.lineTo(spots.at(-1).x, floor);
      ctx.lineTo(spots[0].x, floor);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    },
    rule(color, from, y, to, width = 1) {
      ctx.beginPath();
      ctx.moveTo(from, y);
      ctx.lineTo(to, y);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  });
}

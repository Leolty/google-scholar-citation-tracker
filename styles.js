// The popup's looks. Each one draws the same history its own way.
//
// A scene has update(model, palette, { intro }) and calls onFocus with
// { count, lines } while you point at something, or null when you stop.
// model: { points, count, goal, buckets, range, news }

const STYLES = {
  bloom: { name: 'Bloom', note: 'A dot for every citation' },
  simple: { name: 'Simple', note: 'One number, one line' },
  calendar: { name: 'Calendar', note: 'Your busy days at a glance' },
  ridges: { name: 'Ridges', note: 'A mountain line per month' },
  poster: { name: 'Poster', note: 'Big type filled by your growth' },
  journal: { name: 'Journal', note: 'Set like a page from a paper' }
};
const DEFAULT_STYLE = 'bloom';
const styleOf = (data) => (STYLES[data.popupStyle] ? data.popupStyle : DEFAULT_STYLE);

const onDay = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const inMonth = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
const gainText = (gain) => (gain ? formatChange(gain) : 'no change');
const easeOut = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;

/* Bloom */

class BloomScene {
  constructor(host, { onFocus, onCount }) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'bloom';
    this.canvas.setAttribute('role', 'img');
    host.replaceChildren(this.canvas);
    this.onFocus = onFocus;
    this.focused = false;
    this.bloom = new Bloom(this.canvas, {
      onHover: (n) => this.pointAt(n),
      // A replaced bloom may still be settling; it no longer owns the number.
      onFrame: (shown) => { if (this.focused !== 'dot' && this.canvas.isConnected) onCount(shown); }
    });
  }

  static dress(bloom, { points }, palette) {
    const bands = points.length ? yearBands(points) : [{ year: 0, from: 0 }];
    bloom.bands = bands.map((b, i) => ({ ...b, color: palette.year(bands.length > 1 ? i / (bands.length - 1) : 1) }));
    bloom.paint(palette);
  }

  static resting({ count, range, buckets }) {
    return { front: count, lit: range === 'all' ? count : buckets[0]?.from ?? 0, bands: range === 'all' };
  }

  update(model, palette, { intro = false } = {}) {
    const { bloom } = this;
    const grew = this.model && model.count > this.model.count;
    this.model = model;
    bloom.layout(model.count, model.goal);
    BloomScene.dress(bloom, model, palette);
    const each = bloom.per === 1 ? 'one dot each' : `one dot for every ${bloom.per}`;
    this.canvas.title = bloom.per === 1 ? '' : `Each dot is ${bloom.per} citations`;
    this.canvas.setAttribute('aria-label',
      `${formatCount(model.count)} citations, ${each}. ${formatCount(model.goal - model.count)} to go until ${formatCount(model.goal)}.`);

    if (!intro || bloom.still || !(model.news?.base < model.count)) {
      this.rest();
      if (grew) bloom.ripple();
      return;
    }
    // Bloom to where you left off, then let the new ones arrive.
    this.rest({ front: model.news.base });
    setTimeout(() => {
      if (!this.focused) this.rest({ rate: 380 });
      bloom.ripple();
      if (nextMilestone(model.news.base) <= model.count) [260, 520].forEach((ms) => setTimeout(() => bloom.ripple(), ms));
    }, 800);
  }

  rest(options) {
    this.focused = false;
    this.bloom.show({ ...BloomScene.resting(this.model), ...options });
  }

  pointAt(n) {
    if (n === null) {
      if (this.focused === 'dot') { this.rest(); this.onFocus(null); }
      return;
    }
    const arrival = arrivalOf(this.model.points, n);
    if (!arrival) return;
    this.focused = 'dot';
    this.onFocus({ title: `#${formatCount(n)}`, lines: [arrival.exact ? `arrived ${onDay(arrival.t)}` : `by ${inMonth(arrival.t)}`], t: arrival.t });
  }

  // Rewinds to the end of a bar, or back to today with null.
  rewind(bucket) {
    if (!bucket) return this.rest();
    this.focused = 'bar';
    this.bloom.show({ front: bucket.to, lit: bucket.from, rate: 90 });
  }

  static paint(ctx, size, model, palette, hole) {
    const canvas = document.createElement('canvas');
    const copy = new Bloom(canvas, { hole });
    copy.still = true;
    copy.layout(model.count, model.goal, size, 1);
    BloomScene.dress(copy, model, palette);
    copy.show(BloomScene.resting(model));
    copy.draw(0, () => 1);
    ctx.drawImage(canvas, 0, 0);
  }
}

/* Simple */

class SimpleScene {
  constructor(host) {
    this.host = host;
    host.replaceChildren();
    host.classList.add('chart');
  }

  update(model) {
    renderChart(this.host, pointsInRange(model));
  }

  static paint(ctx, w, h, model, palette) {
    const points = lineInRange(model);
    const { x, y } = curve(points, w, h, { top: 0.12, bottom: 0.88, side: w * 0.06 });
    ctx.beginPath();
    points.forEach((p) => ctx.lineTo(x(p.t), y(p.v)));
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, w / 80);
    ctx.strokeStyle = palette.stroke;
    ctx.stroke();
    ctx.lineTo(x(points.at(-1).t), h);
    ctx.lineTo(x(points[0].t), h);
    ctx.fillStyle = palette.wash;
    ctx.fill();
  }
}

// The history inside the chosen range, starting from the count it began with.
function pointsInRange({ points, range, buckets }) {
  const from = range === 'all' ? 0 : buckets[0].start;
  const inside = points.filter((p) => p.t >= from);
  return from > points[0].t ? [{ t: from, v: countAt(points, from) }, ...inside] : inside;
}

// The same, with at least two points, so there is always a line to draw.
function lineInRange(model) {
  const points = pointsInRange(model);
  return points.length > 1 ? points : [{ t: points[0].t - DAY_MS, v: points[0].v }, ...points];
}

const nearestTo = (points, t) => points.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));

// Scales for a line through points. top and bottom are shares of the height.
function curve(points, w, h, { top, bottom, side = 0, zero = false }) {
  const values = points.map((p) => p.v);
  let low = zero ? 0 : Math.min(...values);
  let high = Math.max(...values);
  if (low === high) { low -= 1; high += 1; }
  const start = points[0].t;
  const span = Math.max(1, points.at(-1).t - start);
  return {
    x: (t) => side + ((t - start) / span) * (w - 2 * side),
    y: (v) => h * (bottom - ((v - low) / (high - low)) * (bottom - top)),
    time: (px) => start + ((px - side) / (w - 2 * side)) * span
  };
}

/* Styles drawn on a canvas: subclasses plan the layout once, then paint it */

class CanvasScene {
  constructor(host, { onFocus }) {
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('role', 'img');
    host.replaceChildren(this.canvas);
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.focus = null;
    const point = (focus) => {
      if (focus?.key === this.focus?.key) return;
      this.focus = focus;
      onFocus(focus);
      if (!this.playing) this.render(1);
    };
    this.canvas.addEventListener('pointermove', (e) => {
      const box = this.canvas.getBoundingClientRect();
      if (this.plan) point(this.constructor.hit(this.plan, e.clientX - box.left, e.clientY - box.top));
    });
    this.canvas.addEventListener('pointerleave', () => point(null));
  }

  update(model, palette, { intro = false } = {}) {
    const animate = !this.still && (intro || this.range !== model.range);
    this.range = model.range;
    this.palette = palette;
    this.model = model;
    this.focus = null;
    const w = (this.w = this.canvas.clientWidth);
    const h = (this.h = this.canvas.clientHeight);
    const ratio = Math.max(2, devicePixelRatio || 1);
    this.canvas.width = w * ratio;
    this.canvas.height = h * ratio;
    this.ctx = this.canvas.getContext('2d');
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.plan = this.constructor.plan(model, w, h);
    this.canvas.setAttribute('aria-label', `${formatCount(model.count)} citations. ${this.constructor.about}`);
    cancelAnimationFrame(this.playing);
    if (!animate) return this.render(1);
    const start = performance.now();
    const step = (now) => {
      const progress = Math.min(1, (now - start) / 750);
      this.playing = progress < 1 ? requestAnimationFrame(step) : 0;
      this.render(progress);
    };
    this.playing = requestAnimationFrame(step);
  }

  render(progress) {
    this.ctx.clearRect(0, 0, this.w, this.h);
    this.constructor.paint(this.ctx, this.plan, this.palette, { progress, focus: this.focus });
  }
}

/* Calendar: days as a wall calendar, half a year as six small months, everything as years of months */

function firstWeekday() {
  try {
    const locale = new Intl.Locale(navigator.language);
    return (locale.getWeekInfo?.() ?? locale.weekInfo).firstDay % 7;
  } catch { return 0; }
}

class CalendarScene extends CanvasScene {
  static about = 'A calendar shaded by citations gained.';

  static plan({ points, range, buckets }, w, h) {
    const now = Date.now();
    const cells = [];
    const texts = [];
    const add = (start, end, box) => {
      if (start > now) return;
      cells.push({ start, end, ...box, ...gainIn(points, start, end), known: end > points[0].t });
    };
    const first = firstWeekday();
    const column = (t) => (new Date(t).getDay() - first + 7) % 7;
    const weekday = (i, style) => new Date(2023, 0, 1 + first + i).toLocaleDateString(undefined, { weekday: style });

    if (range === 'all') {
      const from = new Date(points[0].t).getFullYear();
      const years = new Date(now).getFullYear() - from + 1;
      const left = 40;
      const cw = (w - left) / 12;
      const ch = Math.min(46, (h - 20) / years);
      for (let m = 0; m < 12; m++) {
        texts.push({ x: left + cw * (m + 0.5), y: 11, text: new Date(2023, m, 1).toLocaleDateString(undefined, { month: 'narrow' }), align: 'center' });
        for (let y = 0; y < years; y++) {
          add(new Date(from + y, m, 1).getTime(), new Date(from + y, m + 1, 1).getTime(), { x: left + cw * m, y: 20 + ch * y, w: cw, h: ch });
        }
      }
      for (let y = 0; y < years; y++) texts.push({ x: 0, y: 20 + ch * (y + 0.5) + 4, text: String(from + y) });
    } else if (range === '180') {
      const today = new Date(now);
      const mw = (w - 2 * 18) / 3;
      const c = Math.min(mw / 7, (h / 2 - 26) / 6);
      for (let i = 0; i < 6; i++) {
        const month = new Date(today.getFullYear(), today.getMonth() - 5 + i, 1);
        const x = (i % 3) * (mw + 18);
        const y = i < 3 ? 6 : h / 2 + 12;
        const lead = column(month.getTime());
        texts.push({ x, y: y + 12, text: month.toLocaleDateString(undefined, { month: 'long' }) });
        for (let d = 0; ; d++) {
          const day = new Date(month.getFullYear(), month.getMonth(), d + 1);
          if (day.getMonth() !== month.getMonth()) break;
          const at = lead + d;
          add(day.getTime(), startOfDay(day.getTime(), 1), { x: x + (at % 7) * c, y: y + 20 + Math.floor(at / 7) * c, w: c, h: c });
        }
      }
    } else {
      const days = buckets.map((b) => b.start);
      const lead = column(days[0]);
      const rows = Math.ceil((lead + days.length) / 7);
      const cw = w / 7;
      const ch = Math.min(52, (h - 20) / rows);
      for (let i = 0; i < 7; i++) texts.push({ x: cw * (i + 0.5), y: 11, text: weekday(i, 'short'), align: 'center' });
      days.forEach((start, i) => {
        const at = lead + i;
        add(start, startOfDay(start, 1), { x: (at % 7) * cw, y: 20 + Math.floor(at / 7) * ch, w: cw, h: ch, day: new Date(start).getDate() });
      });
    }
    return { cells, texts, most: Math.max(1, ...cells.map((c) => c.gain)) };
  }

  static hit(plan, px, py) {
    const cell = plan.cells.find((c) => px >= c.x && px < c.x + c.w && py >= c.y && py < c.y + c.h);
    if (!cell?.known) return null;
    const label = cell.end - cell.start > 7 * DAY_MS ? inMonth(cell.start) : onDay(cell.start);
    return { key: cell.start, count: cell.to, lines: [label, gainText(cell.gain)] };
  }

  static paint(ctx, plan, palette, { progress, focus }) {
    ctx.font = `12px ${palette.mainFont}`;
    ctx.fillStyle = palette.muted;
    for (const { x, y, text, align = 'left' } of plan.texts) {
      ctx.textAlign = align;
      ctx.fillText(text, x, y);
    }
    ctx.textAlign = 'center';
    plan.cells.forEach((cell, i) => {
      const { x, y, w, h, gain, day } = cell;
      const shown = easeOut(progress * 2 - i / plan.cells.length);
      const gap = Math.min(w, h) > 24 ? 2 : 1;
      const inset = gap + ((1 - shown) * Math.min(w, h)) / 2;
      if (shown <= 0) return;
      ctx.beginPath();
      ctx.roundRect(x + inset, y + inset, Math.max(0, w - 2 * inset), Math.max(0, h - 2 * inset), Math.min(w, h) * 0.2);
      const heat = gain > 0 ? 0.18 + 0.82 * Math.sqrt(gain / plan.most) : 0;
      ctx.fillStyle = heat ? palette.heat(heat) : palette.raised;
      ctx.globalAlpha = cell.known ? 1 : 0.45;
      ctx.fill();
      ctx.globalAlpha = 1;
      if (focus?.key === cell.start) {
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (!day || shown < 0.9) return;
      ctx.fillStyle = heat > palette.heatFlip ? palette.onHeat : palette.ink;
      if (gain) {
        ctx.font = `700 15px ${palette.numberFont}`;
        ctx.fillText(formatChange(gain), x + w / 2, y + h / 2 + 5);
      } else {
        ctx.fillStyle = palette.muted;
        ctx.font = `12px ${palette.mainFont}`;
        ctx.fillText(day, x + w / 2, y + h / 2 + 4);
      }
    });
  }
}

/* Ridges: each month is a mountain line, the latest in front, a peak for every busy day */

class RidgeScene extends CanvasScene {
  static about = 'Mountain lines, one per month, with a peak for every busy day.';

  static plan({ points, range, buckets }, w, h) {
    const now = new Date();
    const age = (now - points[0].t) / DAY_MS;
    const monthly = age > 90;
    const count = monthly ? Math.min(16, Math.ceil(age / 30.4) + 1) : Math.max(4, Math.ceil(age / 7));
    const size = monthly ? 31 : 7;
    const top = h * 0.44;
    const layers = Array.from({ length: count }, (_, i) => {
      const back = count - 1 - i;
      const start = monthly
        ? new Date(now.getFullYear(), now.getMonth() - back, 1).getTime()
        : startOfDay(now.getTime(), -6 - 7 * back);
      const days = Array.from({ length: size }, (_, d) => {
        const from = startOfDay(start, d);
        const gain = gainIn(points, from, startOfDay(start, d + 1));
        return { start: from, known: from <= now.getTime() && from >= startOfDay(points[0].t), ...gain, gain: from > now.getTime() ? 0 : Math.max(0, gain.gain) };
      });
      return { days, base: top + (h - top) * (count > 1 ? i / (count - 1) : 1), depth: count > 1 ? i / (count - 1) : 1 };
    });
    const smooth = (days, i) => ((days[i - 1] ?? days[i]).gain + 2 * days[i].gain + (days[i + 1] ?? days[i]).gain) / 4;
    const most = Math.max(1, ...layers.flatMap((l) => l.days.map((_, i) => smooth(l.days, i))));
    for (const layer of layers) layer.heights = layer.days.map((_, i) => (smooth(layer.days, i) / most) * h * 0.30);
    return { layers, w, h, from: range === 'all' ? Infinity : buckets[0].start };
  }

  static hit(plan, px, py) {
    for (const layer of [...plan.layers].reverse()) {
      const at = (px / plan.w) * (layer.days.length - 1);
      const i = Math.max(0, Math.min(layer.days.length - 1, Math.round(at)));
      if (py < layer.base - layer.heights[i] - 4) continue;
      const day = layer.days[i];
      return day.known ? { key: day.start, count: day.to, lines: [onDay(day.start), gainText(day.gain)] } : null;
    }
    return null;
  }

  static paint(ctx, plan, palette, { progress, focus }) {
    const { layers, w, h, from } = plan;
    for (const [n, layer] of layers.entries()) {
      const rise = easeOut(progress * 1.8 - (n / layers.length) * 0.8);
      const x = (i) => (i / (layer.days.length - 1)) * w;
      const y = (i) => layer.base - layer.heights[i] * rise + (1 - rise) * 26;
      const crest = (stop = layer.days.length - 1) => {
        ctx.beginPath();
        ctx.moveTo(0, y(0));
        for (let i = 1; i <= stop; i++) {
          const mid = (x(i - 1) + x(i)) / 2;
          ctx.bezierCurveTo(mid, y(i - 1), mid, y(i), x(i), y(i));
        }
      };
      crest();
      ctx.lineTo(w, h + 40);
      ctx.lineTo(0, h + 40);
      ctx.fillStyle = palette.ridge(layer.depth);
      ctx.globalAlpha = rise;
      ctx.fill();
      ctx.globalAlpha = 1;
      // A bright crest on the part of the range you picked.
      const firstDay = layer.days.findIndex((d) => d.start >= from);
      const lastDay = layer.days.findLastIndex((d) => d.known);
      if (firstDay >= 0 && lastDay > firstDay) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x(firstDay), 0, x(lastDay) - x(firstDay), h);
        ctx.clip();
        crest();
        ctx.strokeStyle = palette.crest;
        const latest = n === layers.length - 1;
        ctx.lineWidth = latest ? 2.5 : 1.25;
        ctx.globalAlpha = rise * (latest ? 1 : 0.45);
        ctx.stroke();
        ctx.restore();
      }
      const i = focus ? layer.days.findIndex((d) => d.start === focus.key) : -1;
      if (i >= 0) {
        ctx.beginPath();
        ctx.arc(Math.max(6, Math.min(w - 6, x(i))), Math.min(h - 6, y(i)), 5, 0, 7);
        ctx.fillStyle = palette.crest;
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
      }
    }
  }
}

/* Poster: the number as large as it goes, filled by the growth curve */

class PosterScene extends CanvasScene {
  static about = 'The number, filled up by its growth over time.';

  static plan(model, w, h) {
    const points = lineInRange(model);
    return { w, h, count: model.count, points, ...curve(points, w, h, { top: 0.08, bottom: 0.9, zero: model.range === 'all' }) };
  }

  static hit(plan, px) {
    const near = nearestTo(plan.points, plan.time(Math.max(0, Math.min(plan.w, px))));
    return { key: near.t, count: near.v, point: near, lines: [onDay(near.t), `${formatCount(near.v)} citations`] };
  }

  // Sized by today's count, so the digits hold still while you look back.
  static digits(ctx, count, { w, h, count: today }, family) {
    const length = String(today).length;
    const perRow = length <= 3 ? length : Math.ceil(length / 2);
    const split = (n) => {
      const text = String(n).padStart(length, '0');
      return [text.slice(0, perRow), text.slice(perRow)].filter(Boolean);
    };
    const font = (size) => `900 ${size}px ${family}`;
    ctx.font = font(200);
    ctx.letterSpacing = '-8px';
    const measure = (row) => {
      const m = ctx.measureText(row);
      return { row, left: m.actualBoundingBoxLeft / 200, wide: (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / 200, rise: m.actualBoundingBoxAscent / 200 };
    };
    const room = w * 0.94;
    const gap = h * 0.035;
    const usual = split(today).map(measure);
    const widest = Math.max(...usual.map((m) => m.wide));
    const rise = Math.max(...usual.map((m) => m.rise));
    const size = Math.min((h - gap * (usual.length - 1)) / (rise * usual.length), room / widest);
    const stretch = Math.min(1.16, room / (widest * size));
    const top = (h - rise * size * usual.length - gap * (usual.length - 1)) / 2;
    return split(count).map(measure).map((m, i) => {
      const wide = Math.min(stretch, room / (m.wide * size));
      return { text: m.row, font: font(size), spacing: `${-0.04 * size}px`, stretch: wide, x: w * 0.03 + m.left * size * wide, y: top + rise * size * (i + 1) + gap * i };
    });
  }

  static paint(ctx, plan, palette, { progress, focus }) {
    const { w, h, points, x, y } = plan;
    const lines = PosterScene.digits(ctx, focus?.count ?? plan.count, plan, palette.numberFont);
    const write = (color) => {
      ctx.textAlign = 'left';
      ctx.fillStyle = color;
      for (const line of lines) {
        ctx.font = line.font;
        ctx.letterSpacing = line.spacing;
        ctx.save();
        ctx.translate(line.x, line.y);
        ctx.scale(line.stretch, 1);
        ctx.fillText(line.text, 0, 0);
        ctx.restore();
      }
      ctx.letterSpacing = '0px';
    };
    write(palette.ghost);
    const rise = easeOut(progress);
    const lift = (v) => h - (h - y(v)) * rise;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, h);
    points.forEach((p) => ctx.lineTo(x(p.t), lift(p.v)));
    ctx.lineTo(w, h);
    ctx.clip();
    write(palette.fill);
    ctx.restore();
    if (focus?.point) {
      const px = x(focus.point.t);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, y(focus.point.v), 6, 0, 7);
      ctx.fillStyle = palette.ground;
      ctx.fill();
      ctx.stroke();
    }
  }
}

/* Journal: Figure 1, as a paper would print it */

class JournalScene extends CanvasScene {
  static about = 'Figure 1: citations over time.';

  static plan(model, w, h) {
    const points = lineInRange(model);
    const values = points.map((p) => p.v);
    let low = Math.min(...values);
    let high = Math.max(...values);
    if (low === high) { low = Math.max(0, low - 1); high += 1; }
    const step = niceStep(high - low, 4);
    low = Math.floor(low / step) * step;
    high = Math.ceil(high / step) * step;
    const start = points[0].t;
    const end = points.at(-1).t;
    const box = { left: formatCount(high).length * 6.5 + 12, right: w - 12, top: 8, bottom: h - 54 };
    const label = end - start > 300 * DAY_MS ? inMonth : (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return {
      w, h, box, points, label,
      x: (t) => box.left + ((t - start) / (end - start)) * (box.right - box.left),
      y: (v) => box.bottom - ((v - low) / (high - low)) * (box.bottom - box.top),
      time: (px) => start + ((px - box.left) / (box.right - box.left)) * (end - start),
      rows: Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step),
      columns: [0, 0.5, 1].map((share) => start + share * (end - start))
    };
  }

  static hit(plan, px) {
    const near = nearestTo(plan.points, plan.time(px));
    return { key: near.t, count: near.v, point: near, lines: [onDay(near.t)] };
  }

  static paint(ctx, plan, palette, { progress, focus }) {
    const { w, h, box, points, label, x, y } = plan;
    ctx.strokeStyle = ctx.fillStyle = palette.ink;
    ctx.lineWidth = 1;
    ctx.font = `12px ${palette.mainFont}`;
    ctx.beginPath();
    ctx.rect(box.left, box.top, box.right - box.left, box.bottom - box.top);
    ctx.textAlign = 'right';
    for (const v of plan.rows) {
      ctx.moveTo(box.left, y(v));
      ctx.lineTo(box.left + 5, y(v));
      ctx.moveTo(box.right, y(v));
      ctx.lineTo(box.right - 5, y(v));
      ctx.fillText(formatCount(v), box.left - 6, y(v) + 4);
    }
    plan.columns.forEach((t, i) => {
      ctx.moveTo(x(t), box.bottom);
      ctx.lineTo(x(t), box.bottom - 5);
      ctx.textAlign = ['left', 'center', 'right'][i];
      ctx.fillText(label(t), x(t), box.bottom + 16);
    });
    ctx.stroke();

    const title = 'Figure 1. ';
    const text = `Citations, ${label(points[0].t)} to ${label(points.at(-1).t)}.`;
    ctx.textAlign = 'left';
    ctx.font = `700 13px ${palette.mainFont}`;
    const bold = ctx.measureText(title).width;
    ctx.font = `13px ${palette.mainFont}`;
    const from = (w - bold - ctx.measureText(text).width) / 2;
    ctx.fillText(text, from + bold, h - 8);
    ctx.font = `700 13px ${palette.mainFont}`;
    ctx.fillText(title, from, h - 8);

    // Counts hold until the next entry, so the line steps. Long gaps are drawn straight.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, box.left + (box.right - box.left + 8) * easeOut(progress), h);
    ctx.clip();
    ctx.beginPath();
    points.forEach((p, i) => {
      if (i && p.t - points[i - 1].t <= 3 * DAY_MS) ctx.lineTo(x(p.t), y(points[i - 1].v));
      ctx.lineTo(x(p.t), y(p.v));
    });
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2;
    ctx.strokeStyle = palette.stroke;
    ctx.stroke();
    const dots = points.length <= 40 ? points : [points.at(-1)];
    for (const p of dots) {
      ctx.beginPath();
      ctx.arc(x(p.t), y(p.v), 3, 0, 7);
      ctx.fillStyle = palette.ground;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();

    if (!focus?.point) return;
    const px = x(focus.point.t);
    const py = y(focus.point.v);
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(box.left, py);
    ctx.lineTo(px, py);
    ctx.lineTo(px, box.bottom);
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(px, py, 4.5, 0, 7);
    ctx.fillStyle = palette.stroke;
    ctx.fill();
  }
}

const SCENES = { bloom: BloomScene, simple: SimpleScene, calendar: CalendarScene, ridges: RidgeScene, poster: PosterScene, journal: JournalScene };

// Draws a style into any canvas context, for the settings gallery and saved pictures.
function paintStyle(style, ctx, w, h, model, palette) {
  const Scene = SCENES[style];
  if (Scene === SimpleScene) SimpleScene.paint(ctx, w, h, model, palette);
  else Scene.paint(ctx, Scene.plan(model, w, h), palette, { progress: 1, focus: null });
}

// Everything the popup says about your history is worked out here. No page or storage access.

const startOfDay = (t, offset = 0) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime();
};

// Citations at a moment. Between entries a few days apart this holds the last
// known count; across longer gaps it assumes steady growth.
function countAt(points, t) {
  if (!points.length || t < points[0].t) return 0;
  let low = 0;
  let high = points.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (points[mid].t <= t) low = mid; else high = mid - 1;
  }
  const a = points[low];
  const b = points[low + 1];
  if (!b || b.t - a.t <= 3 * DAY_MS) return a.v;
  return Math.round(a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t));
}

// Citations before and after a stretch of time. What came before tracking began isn't a gain.
function gainIn(points, start, end) {
  const first = points[0];
  if (end <= first.t) return { from: 0, to: 0, gain: 0 };
  const from = start < first.t ? first.v : countAt(points, start);
  const to = countAt(points, end - 1);
  return { from, to, gain: to - from };
}

// Splits a range into days, weeks or months: [{ start, end, from, to, gain }]
function toBuckets(points, range, now = Date.now()) {
  if (!points.length) return [];
  const edges = [startOfDay(now, 1)];
  const span = (now - points[0].t) / DAY_MS;
  if (range === 'all' && span > 200) {
    const first = points[0].t;
    for (let d = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), 1); ; d.setMonth(d.getMonth() - 1)) {
      edges.push(d.getTime());
      if (d.getTime() <= first) break;
    }
  } else {
    const days = range === 'all' ? Math.max(7, Math.ceil(span) + 1) : Number(range);
    const step = days > 60 ? 7 : 1;
    const count = Math.ceil(days / step);
    for (let i = 1; i <= count; i++) edges.push(startOfDay(now, 1 - Math.min(days, i * step)));
  }
  edges.reverse();
  return edges.slice(1).map((end, i) => {
    const start = edges[i];
    return { start, end, ...gainIn(points, start, end) };
  });
}

// The next round number worth waiting for: 3,000 after 2,647, or 150 after 120.
function nextMilestone(count) {
  if (count < 10) return 10;
  const step = 10 ** Math.floor(Math.log10(count)) / 2;
  return Math.floor(count / step) * step + step;
}

function pacePerDay(points, now = Date.now()) {
  const last = points.at(-1);
  const start = Math.max(points[0].t, now - 60 * DAY_MS);
  const days = (last.t - start) / DAY_MS;
  return days < 5 ? 0 : (last.v - countAt(points, start)) / days;
}

// Round numbers already passed, for the history page: [{ value, t }]
function passedMilestones(points) {
  const best = Math.max(...points.map((p) => p.v));
  const list = [];
  for (let power = 10; power <= best; power *= 10) {
    for (const value of [power, 2 * power, 5 * power]) if (value <= best) list.push({ value, ...arrivalOf(points, value) });
  }
  return list;
}

// Where each year starts, counted in citations: [{ year, from }]
function yearBands(points, now = Date.now()) {
  const bands = [];
  for (let year = new Date(points[0].t).getFullYear(); year <= new Date(now).getFullYear(); year++) {
    bands.push({ year, from: countAt(points, new Date(year, 0, 1).getTime()) });
  }
  return bands;
}

// When the nth citation showed up: { t, exact }. "exact" means to the day.
function arrivalOf(points, n) {
  const i = points.findIndex((p) => p.v >= n);
  if (i < 0) return null;
  return { t: points[i].t, exact: i > 0 && points[i].t - points[i - 1].t <= 2 * DAY_MS };
}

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

// Midnight at the start of a range, or the very first entry for all time.
const rangeStart = (points, range, now = Date.now()) => (range === 'all' ? points[0].t : startOfDay(now, 1 - Number(range)));

// Cuts a range into at most this many equal stretches of whole days, ending today.
// Leaves out the ones before tracking began: [{ start, end, from, to, gain }]
function splitInto(points, range, most, now = Date.now()) {
  const days = Math.round((startOfDay(now, 1) - startOfDay(rangeStart(points, range, now))) / DAY_MS);
  const step = Math.ceil(days / most);
  return Array.from({ length: Math.ceil(days / step) }, (_, i) => {
    const start = startOfDay(now, 1 - Math.min(days, (i + 1) * step));
    const end = startOfDay(now, 1 - i * step);
    return { start, end, ...gainIn(points, start, end) };
  }).filter((s) => s.end > points[0].t).reverse();
}

// How this range compares with what came before it.
// { doubled: t } for all time, or { before: n, steady } for a number of days.
function trendOf(points, range, now = Date.now()) {
  if (range === 'all') {
    const doubled = arrivalOf(points, Math.ceil(points.at(-1).v / 2));
    return doubled && doubled > points[0].t ? { doubled } : {};
  }
  const start = rangeStart(points, range, now);
  const earlier = startOfDay(start, -Number(range));
  if (earlier < startOfDay(points[0].t)) return {};
  const gain = gainIn(points, start, now + 1).gain;
  const before = gainIn(points, earlier, start).gain;
  return { before, steady: Math.abs(gain - before) <= 0.05 * Math.abs(before) };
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
    for (const value of [power, 2 * power, 5 * power]) if (value <= best) list.push({ value, t: arrivalOf(points, value) });
  }
  return list;
}

// When the nth citation showed up.
const arrivalOf = (points, n) => points.find((p) => p.v >= n)?.t ?? null;

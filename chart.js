// Small SVG line chart with a hover readout.

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(name, attrs = {}, text) {
  const el = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  if (text !== undefined) el.textContent = text;
  return el;
}

function niceStep(range, count) {
  const raw = range / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = [1, 2, 5, 10].find((u) => u * power >= raw) * power;
  return Math.max(1, unit);
}

// points: [{ t: timestamp, v: number }] sorted by time. marks: moments to point out on the line.
function renderChart(host, points, marks = []) {
  host.replaceChildren();
  const width = host.clientWidth;
  const height = host.clientHeight;
  if (!points.length || !width || !height) return;

  const values = points.map((p) => p.v);
  let low = Math.min(...values);
  let high = Math.max(...values);
  if (low === high) { low = Math.max(0, low - 1); high += 1; }
  const step = niceStep(high - low, height > 200 ? 4 : 3);
  low = Math.floor(low / step) * step;
  high = Math.ceil(high / step) * step;

  let start = points[0].t;
  let end = points.at(-1).t;
  if (start === end) { start -= DAY_MS; end += DAY_MS; }

  const left = high.toLocaleString().length * 6.5 + 10;
  const right = 8;
  const top = 10;
  const bottom = 24;
  const x = (t) => left + ((t - start) / (end - start)) * (width - left - right);
  const y = (v) => top + (1 - (v - low) / (high - low)) * (height - top - bottom);

  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`, width, height, role: 'img',
    'aria-label': `Citations from ${formatCount(values[0])} to ${formatCount(values.at(-1))}`
  });

  for (let v = low; v <= high; v += step) {
    svg.append(
      svgEl('line', { class: 'grid', x1: left, x2: width - right, y1: y(v), y2: y(v) }),
      svgEl('text', { class: 'tick', x: left - 8, y: y(v) + 4, 'text-anchor': 'end' }, v.toLocaleString())
    );
  }

  const long = end - start > 300 * DAY_MS;
  const label = (t) => new Date(t).toLocaleDateString(undefined,
    long ? { month: 'short', year: 'numeric' } : { month: 'short', day: 'numeric' });
  const tickCount = width > 560 ? 6 : 3;
  let previous = '';
  for (let i = 0; i < tickCount; i++) {
    const t = start + ((end - start) * i) / (tickCount - 1);
    const text = label(t);
    if (text === previous) continue;
    previous = text;
    const anchor = i === 0 ? 'start' : i === tickCount - 1 ? 'end' : 'middle';
    svg.append(svgEl('text', { class: 'tick', x: x(t), y: height - 6, 'text-anchor': anchor }, text));
  }

  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join('');
  const last = points.at(-1);
  if (points.length > 1) {
    svg.append(
      svgEl('path', { class: 'area', d: `${path}L${x(last.t)} ${y(low)}L${x(points[0].t)} ${y(low)}Z` }),
      svgEl('path', { class: 'line', d: path })
    );
  }
  svg.append(svgEl('circle', { class: 'dot', cx: x(last.t), cy: y(last.v), r: 4 }));

  for (const mark of marks) svg.append(svgEl('circle', { class: 'mark', cx: x(mark.t), cy: y(points.find((p) => p.t === mark.t).v), r: 4.5 }));

  const guide = svgEl('line', { class: 'guide', y1: top, y2: height - bottom, visibility: 'hidden' });
  const marker = svgEl('circle', { class: 'dot', r: 4, visibility: 'hidden' });
  svg.append(guide, marker);

  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  const tipValue = document.createElement('strong');
  const tipDate = document.createElement('span');
  tip.append(tipValue, tipDate);

  svg.addEventListener('pointermove', (event) => {
    const px = event.clientX - svg.getBoundingClientRect().left;
    const near = points.reduce((a, b) => (Math.abs(x(b.t) - px) < Math.abs(x(a.t) - px) ? b : a));
    const cx = x(near.t);
    guide.setAttribute('x1', cx);
    guide.setAttribute('x2', cx);
    marker.setAttribute('cx', cx);
    marker.setAttribute('cy', y(near.v));
    guide.setAttribute('visibility', 'visible');
    marker.setAttribute('visibility', 'visible');
    tipValue.textContent = formatCount(near.v);
    tipDate.textContent = new Date(near.t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    tip.hidden = false;
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.min(width - half, Math.max(half, cx))}px`;
  });
  svg.addEventListener('pointerleave', () => {
    tip.hidden = true;
    guide.setAttribute('visibility', 'hidden');
    marker.setAttribute('visibility', 'hidden');
  });

  host.append(svg, tip);
}

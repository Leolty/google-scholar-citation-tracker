// How the painted styles are made. Every pixel is worked out the way the material behaves:
// pigment absorbs light and pools at the edge of a wash, a brush runs dry, thick paint
// catches the light, and print is one ink over another.
//
// Each painter fills a W × H pixel canvas. scene: { top, k, foot, sun, c }
//   top   the height of your history at every pixel column
//   k     pixels per CSS pixel
//   foot  where the picture makes room for the figures
//   sun   { x, y }, somewhere in open sky
//   c     colours, from palette.js

/* Noise, always the same so a picture never changes between visits */

const TILE = 256;
const WRAP = TILE - 1;

function noiseTile(cells, octaves, seed, gain = 0.5) {
  const out = new Float32Array(TILE * TILE);
  const lo = new Int32Array(TILE);
  const hi = new Int32Array(TILE);
  const mix = new Float32Array(TILE);
  const random = randomFrom(seed);
  let amp = 1;
  let sum = 0;
  for (let n = cells; octaves-- && n <= TILE; n *= 2, amp *= gain) {
    const grid = Float32Array.from({ length: n * n }, random);
    for (let x = 0; x < TILE; x++) {
      const f = (x * n) / TILE;
      lo[x] = f;
      hi[x] = (lo[x] + 1) % n;
      mix[x] = (f - lo[x]) ** 2 * (3 - 2 * (f - lo[x]));
    }
    for (let y = 0, i = 0; y < TILE; y++) {
      const a = lo[y] * n;
      const b = hi[y] * n;
      for (let x = 0; x < TILE; x++, i++) {
        const p = grid[a + lo[x]] + (grid[a + hi[x]] - grid[a + lo[x]]) * mix[x];
        const q = grid[b + lo[x]] + (grid[b + hi[x]] - grid[b + lo[x]]) * mix[x];
        out[i] += amp * (p + (q - p) * mix[y]);
      }
    }
    sum += amp;
  }
  return out.map((v) => v / sum);
}

function randomFrom(seed) {
  let s = seed * 7919 + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const TILES = { flow: [3, 4, 3], drift: [4, 4, 11], blot: [9, 3, 5], grain: [56, 3, 7, 0.7] };
const tiles = {};
const noise = (name) => (tiles[name] ??= noiseTile(...TILES[name]));
const pick = (tile, x, y) => tile[(y & WRAP) * TILE + (x & WRAP)];

/* Light */

const pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
function rgbOf(css) {
  pixel.fillStyle = css;
  pixel.fillRect(0, 0, 1, 1);
  return pixel.getImageData(0, 0, 1, 1).data;
}
// The light a pigment takes away, so layers simply add up.
const absorbed = (css) => Array.from(rgbOf(css)).slice(0, 3).map((v) => -Math.log(Math.max(4, v) / 255));
const LIT = new Uint8ClampedArray(4096).map((_, i) => Math.round(255 * Math.exp(-i / 512)));
const ramp = (a, b, x) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };

// Runs shade(x, y, out) over every pixel, where out is the light absorbed in red, green and blue.
function develop(ctx, W, H, paper, shade) {
  const image = ctx.createImageData(W, H);
  const px = new Uint32Array(image.data.buffer);
  const grain = noise('grain');
  const [r, g, b] = absorbed(paper);
  const out = new Float32Array(3);
  for (let y = 0, i = 0; y < H; y++) {
    for (let x = 0; x < W; x++, i++) {
      const tooth = (grain[(y & WRAP) * TILE + (x & WRAP)] - 0.5) * 0.055;
      out[0] = r + tooth;
      out[1] = g + tooth;
      out[2] = b + tooth;
      shade(x, y, out);
      const R = out[0] <= 0 ? 0 : out[0] >= 7.99 ? 4095 : (out[0] * 512) | 0;
      const G = out[1] <= 0 ? 0 : out[1] >= 7.99 ? 4095 : (out[1] * 512) | 0;
      const B = out[2] <= 0 ? 0 : out[2] >= 7.99 ? 4095 : (out[2] * 512) | 0;
      px[i] = 0xff000000 | (LIT[B] << 16) | (LIT[G] << 8) | LIT[R];
    }
  }
  ctx.putImageData(image, 0, 0);
}

/* Watercolor: ridges of transparent wash. Each dries darker at its edge, settles into the
   paper's grain and drifts between two pigments while it's wet. The furthest ridge is
   your history; the nearer ones are shares of it. */

function watercolor(ctx, W, H, { top, k, foot, sun, c }) {
  const flow = noise('flow'); const drift = noise('drift'); const blot = noise('blot'); const grain = noise('grain');
  const ridge = (share, bumps, seed) => Float32Array.from(top, (y, x) => foot - (foot - y) * share + (pick(drift, x * 0.4 / k * 2, seed * 61) - 0.5) * bumps * k);
  const washes = c.washes.map(([a, b], i) => ({
    a: absorbed(a), b: absorbed(b), top: i ? ridge([0, 0.80, 0.57, 0.31][i], [0, 44, 60, 52][i], i + 1) : top,
    dense: c.dense[i], edge: [0.62, 0.5, 0.42, 0.4][i], fall: [96, 78, 66, 60][i] * k, keep: c.sky && i > 1 ? 0.75 : [0.12, 0.10, 0.10, 0.18][i]
  }));
  const EDGE = 48;
  const rim = Float32Array.from({ length: EDGE }, (_, d) => Math.exp(-d / (1.3 * k)) + 0.4 * Math.exp(-d / (6 * k)));
  for (const w of washes) w.thin = Float32Array.from({ length: H + 1 }, (_, d) => w.dense * (w.keep + (1 - w.keep) * Math.exp(-d / w.fall)));
  const sky = c.sky && c.sky.map(absorbed);
  const disc = absorbed(c.sun); const halo = absorbed(c.halo); const R = 25 * k;
  const highest = washes.reduce((low, w) => Math.min(low, ...w.top), H) - 20 * k;
  develop(ctx, W, H, c.paper, (x, y, out) => {
    const at = (y & WRAP) * TILE + (x & WRAP);
    const wide = ((y >> 1) & WRAP) * TILE + ((x >> 1) & WRAP);
    const f = flow[wide]; const d2 = drift[wide]; const m = blot[at] - 0.5; const g = grain[at] - 0.5;
    const dx = x - sun.x; const dy = y - sun.y;
    let away = 1e9;
    if (dx < 130 * k && dx > -130 * k && dy < 130 * k && dy > -130 * k) away = Math.sqrt(dx * dx + dy * dy) + m * 1.4 * k + (f - 0.5) * 7 * k + (d2 - 0.5) * 5 * k;
    if (sky) { // night: one deep wash, with the moon left as bare paper
      const open = away < 1e9 ? ramp(R - k, R + k, away) * (0.55 + 0.45 * ramp(R, R * 4.6, away)) : 1;
      const v = open * (1.22 - 0.62 * ramp(0, foot, y) + 0.34 * (f - 0.5) + 0.12 * m) * (1 + g * 0.7) + (away < R + 14 * k && away > R ? 0.2 * rim[Math.min(EDGE - 1, (away - R) | 0)] : 0);
      const q = ramp(0.1, 0.95, 0.75 * (y / foot) + 0.5 * (d2 - 0.5));
      for (let j = 0; j < 3; j++) out[j] += v * (sky[0][j] + (sky[1][j] - sky[0][j]) * q);
    } else if (away < 1e9) {
      const glow = Math.exp(-Math.max(0, away - R * 0.7) / (R * 1.35)) * (0.3 + 0.8 * d2) * 0.34;
      const inside = R - away;
      const v = inside > -1 ? ramp(-1, 1, inside) * (0.72 * (0.45 + f) + 0.4 * rim[inside < 0 ? 0 : inside > EDGE - 1 ? EDGE - 1 : inside | 0]) * (1 + g) : 0;
      for (let j = 0; j < 3; j++) out[j] += glow * halo[j] + v * disc[j];
    }
    if (y < highest) return;
    // The painting dissolves into wet paper above the figures.
    const wet = sky ? 1 : ramp(0, 1, (foot + 12 * k - y) / (62 * k) - (f - 0.5) * 0.8 - m * 0.22);
    if (wet === 0) return;
    for (let i = 0; i < washes.length; i++) {
      const w = washes[i];
      const deep = y - w.top[x] + m * 5 * k + g * 2 * k;
      if (deep <= -1) continue;
      const n = deep < 0 ? 0 : deep | 0;
      const pool = i & 1 ? d2 : f; const other = i & 1 ? f : d2;
      let v = w.thin[n] * (0.4 + 1.2 * pool) * (1 + m * 0.25);
      if (n < EDGE) v += w.edge * rim[n] * (0.25 + 0.75 * ramp(0.32, 0.56, other));
      v *= wet * (deep < 1 ? (deep + 1) / 2 : 1) * (1 + g * 1.1);
      const q = ramp(0.32, 0.68, other + m * 0.12);
      out[0] += v * (w.a[0] + (w.b[0] - w.a[0]) * q);
      out[1] += v * (w.a[1] + (w.b[1] - w.a[1]) * q);
      out[2] += v * (w.a[2] + (w.b[2] - w.a[2]) * q);
    }
  });
}

/* Ink: your history as one pull of a loaded brush. It presses in, thins, then runs dry
   towards today, so the paper shows between the bristles. */

function ink(ctx, W, H, { top, k, foot, sun, c, end }) {
  const flow = noise('flow'); const drift = noise('drift'); const blot = noise('blot'); const grain = noise('grain');
  const trail = new Float32Array(W * H); // ink left on each pixel
  const start = 20 * k;
  const path = []; // a point every half pixel along the line, however steep it gets
  for (let x = start + 1, from = { x: start, y: top[start | 0] }, spare = 0; x <= end; x++) {
    const to = { x, y: top[Math.round(x)] };
    const gap = Math.hypot(to.x - from.x, to.y - from.y);
    for (; spare < gap; spare += 0.5) path.push({ x: from.x + ((to.x - from.x) * spare) / gap, y: from.y + ((to.y - from.y) * spare) / gap });
    spare -= gap;
    from = to;
  }
  const long = path.length / 2;
  const steps = Math.ceil(long * 1.5);
  const reach = Math.round(14 * k);
  for (let i = 0; i <= steps; i++) {
    const d = (i / steps) * long;
    const p = Math.min(path.length - 1, Math.round(d * 2));
    const a = path[Math.max(0, p - reach)]; const b = path[Math.min(path.length - 1, p + reach)];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / l; const ny = (b.x - a.x) / l;
    const s = d / long; const from = d / k; const left = (long - d) / k;
    // pressing in, easing off, then leaning into the finish
    const press = Math.sqrt(1 - (1 - Math.min(1, (from + 0.6) / 15)) ** 2) * (1 - 0.40 * ramp(14, 90, from) + 0.62 * ramp(0.25, 1, s)) * (1 + 0.10 * (pick(drift, d * 0.22, 40) - 0.5));
    const half = 17 * k * press;
    const dry = 0.02 + 0.60 * ramp(0.22, 1.02, s) + 0.10 * (pick(flow, d * 0.3, 90) - 0.5);
    const wide = Math.ceil(half * 2.6);
    for (let j = 0; j <= wide; j++) {
      const v = (j / wide) * 2 - 1;
      const lane = (v + 1) * 62; // which bristle
      const hair = pick(grain, d * 0.045 / k * 2, lane * 1.7) * 0.6 + pick(blot, d * 0.09 / k * 2, lane * 2.3 + 77) * 0.6;
      const e = Math.abs(v);
      if (left < 17 * pick(blot, 9, lane * 3) + 9 * e * e) continue; // bristles lift one by one
      if (from < 5 * (v + 1) * 0.5 + 2.5 * pick(blot, 31, lane)) continue;
      const inked = ramp(-0.02, 0.11, hair - dry - 0.16 * e ** 5) * (e > 0.93 ? (1 - e) / 0.07 : 1);
      if (inked <= 0) continue;
      const x = path[p].x + nx * v * half; const y = path[p].y + ny * v * half;
      const x0 = Math.floor(x); const y0 = Math.floor(y);
      if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) continue;
      const tone = inked * (0.88 + 0.20 * hair + 0.10 * ramp(0.8, 1, e) - 0.12 * s);
      const fx = x - x0; const fy = y - y0; const q = y0 * W + x0;
      const touch = (i, share) => { const t = tone * Math.min(1, share * 1.9); if (t > trail[i]) trail[i] = t; };
      touch(q, (1 - fx) * (1 - fy) + 0.12); touch(q + 1, fx * (1 - fy) + 0.12); touch(q + W, (1 - fx) * fy + 0.12); touch(q + W + 1, fx * fy + 0.12);
    }
  }
  const black = absorbed(c.ink); const mist = absorbed(c.mist); const disc = absorbed(c.sun); const R = 45 * k;
  develop(ctx, W, H, c.paper, (x, y, out) => {
    const at = (y & WRAP) * TILE + (x & WRAP); const wide = ((y >> 1) & WRAP) * TILE + ((x >> 1) & WRAP);
    const g = grain[at] - 0.5; const f = flow[wide]; const m = blot[at] - 0.5;
    const fiber = (pick(blot, x >> 2, y * 2) - 0.5) * 0.03 + (f - 0.5) * 0.05;
    out[0] += fiber; out[1] += fiber; out[2] += fiber * 1.3;
    const dx = x - sun.x; const dy = y - sun.y; const away = R - Math.sqrt(dx * dx + dy * dy) - m * 0.9 * k - (drift[wide] - 0.5) * 5 * k;
    if (away > -1) { const v = ramp(-1, 1, away) * (0.86 + 0.2 * f + g * 0.22 + 0.10 * Math.exp(-away / (2 * k))); for (let j = 0; j < 3; j++) out[j] = c.gold ? out[j] * (1 - Math.min(1, v)) + disc[j] * v : out[j] + v * disc[j]; }
    const deep = y - top[x < end ? x : end | 0] - 6 * k + (drift[wide] - 0.5) * 22 * k;
    if (deep > 0 && y < foot + 10 * k) { // the pale wash that settles below
      const v = ramp(0, 26 * k, deep) * Math.exp(-deep / (74 * k)) * (0.25 + 0.9 * drift[wide]) * ramp(start, start + 60 * k, x) * ramp(end + 26 * k, end - 40 * k + 1, x) ** 0 * (1 - ramp(end - 30 * k, end + 22 * k, x + (f - 0.5) * 60 * k)) * (1 - ramp(foot - 70 * k, foot + 8 * k, y + (f - 0.5) * 50 * k));
      for (let j = 0; j < 3; j++) out[j] += v * mist[j];
    }
    const o = y * W + x;
    const t = trail[o] * 0.5 + ((trail[o - 1] + trail[o + 1] + trail[o - W] + trail[o + W]) || 0) * 0.125;
    if (t > 0) { const v = t * (1 + g * 0.5); for (let j = 0; j < 3; j++) out[j] = c.gold ? out[j] * (1 - Math.min(1, v * 1.25)) + black[j] * (0.8 + 0.4 * f) * Math.min(1, v * 1.25) : out[j] + v * black[j]; }
  });
}

/* Oil: short loaded strokes that climb the land and turn around the sun. */

function loadedStrokes(L, T, count) { // a sheet of strokes: where the paint is, and where its ridges catch the light
  const sheet = () => Object.assign(document.createElement('canvas'), { width: L, height: T * count }).getContext('2d');
  const [body, light, shadow] = [sheet(), sheet(), sheet()];
  const [B, Li, S] = [body, light, shadow].map((s) => s.createImageData(L, T * count));
  const blot = noise('blot'); const grain = noise('grain');
  const height = new Float32Array(L);
  const above = new Float32Array(L);
  for (let n = 0; n < count; n++) {
    above.fill(0);
    for (let y = 0; y < T; y++) {
      const lane = y * 5 + n * 57;
      const from = 0.02 + 0.07 * pick(blot, 7, lane * 2); const to = 0.97 - 0.27 * pick(blot, 91, lane * 2.4);
      let before = 0;
      for (let x = 0; x < L; x++) {
        const u = x / (L - 1);
        const bend = ((n % 3) - 1) * 0.42 * (1 - (2 * u - 1) ** 2); // some strokes curve
        const v = Math.min(1.2, Math.abs(((y / (T - 1)) * 2 - 1) * 1.32 - bend + (((n % 3) - 1) * 0.21)));
        const hair = pick(blot, (x >> 2) + n * 40, lane * 1.5) * 0.7 + pick(grain, (x >> 3) + n * 90, lane) * 0.55;
        const a = ramp(0, 0.03, u - from) * ramp(0, 0.05, to - u) * ramp(0, 0.18, 1 - 0.16 * pick(blot, x * 2, n * 31) - v) * ramp(0.28, 0.40, hair + (1 - u) * 0.36);
        const h = a * (0.3 + hair * 0.9 + 0.4 * ramp(0.7, 0.95, v) + 0.35 * ramp(0.72, 0.92, u));
        const tilt = (h - above[x]) * 1.6 + (h - before) * 0.6;
        const i = ((n * T + y) * L + x) * 4;
        B.data[i + 3] = 255 * a;
        Li.data[i] = Li.data[i + 1] = Li.data[i + 2] = 255;
        Li.data[i + 3] = 255 * a * Math.min(0.42, Math.max(0, tilt * 0.8));
        S.data[i + 3] = 255 * a * Math.min(0.36, Math.max(0, -tilt));
        above[x] = before = h;
      }
    }
  }
  body.putImageData(B, 0, 0); light.putImageData(Li, 0, 0); shadow.putImageData(S, 0, 0);
  return (css) => {
    const [r, g, b] = rgbOf(css);
    const s = sheet();
    s.drawImage(body.canvas, 0, 0);
    s.globalCompositeOperation = 'source-in';
    s.fillStyle = css;
    s.fillRect(0, 0, L, T * count);
    s.globalCompositeOperation = 'source-atop';
    s.globalAlpha = 0.25 + 0.75 * ((r + 2 * g + b) / 1020); // dark paint shines less
    s.drawImage(light.canvas, 0, 0);
    s.globalAlpha = 1;
    s.drawImage(shadow.canvas, 0, 0);
    return s.canvas;
  };
}

function oil(ctx, W, H, { top, k, foot, sun, c }) {
  const L = 104; const T = 24; const KINDS = 6;
  const load = loadedStrokes(L, T, KINDS);
  const [sky, land, glow] = [c.sky, c.land, c.glow].map((set) => set.map(load));
  const flow = noise('flow'); const drift = noise('drift'); const random = randomFrom(9);
  const w = W / k; const h = H / k; const hill = (x) => top[Math.max(0, Math.min(W - 1, Math.round(x * k)))] / k;
  const s = { x: sun.x / k, y: sun.y / k };
  const stroke = (sheet, x, y, angle, long, thick) => {
    const cos = Math.cos(angle) * k; const sin = Math.sin(angle) * k; const way = random() < 0.5 ? -1 : 1;
    ctx.setTransform(cos * way, sin * way, -sin, cos, x * k, y * k);
    ctx.drawImage(sheet, 0, Math.floor(random() * KINDS) * T, L, T, -long / 2, -thick / 2, long, thick);
  };
  const shade = (set, v) => set[Math.max(0, Math.min(set.length - 1, Math.floor(v * set.length)))];
  // toned ground, so gaps between strokes belong
  ctx.fillStyle = c.underSky; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = c.underLand; ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x < W; x += 4) ctx.lineTo(x, top[x]); ctx.lineTo(W, top[W - 1]); ctx.lineTo(W, H); ctx.fill();
  const spots = [];
  for (let y = -4; y < h + 8; y += 9.5) for (let x = -8; x < w + 12; x += 15) spots.push([x + random() * 14, y + random() * 9]);
  for (const [x, y] of spots) {
    if (y > hill(x) + 6) continue;
    const dx = x - s.x; const dy = y - s.y; const near = Math.exp(-Math.hypot(dx, dy) / 60);
    const wind = (pick(flow, x * 0.8, y * 0.9) - 0.5) * 3 - 0.15; const round = Math.atan2(dy, dx) + Math.PI / 2;
    const angle = Math.atan2(Math.sin(wind) * (1 - near) + Math.sin(round) * near * 1.3, Math.cos(wind) * (1 - near) + Math.cos(round) * near * 1.3);
    const calm = x < 215 && y < 118 ? 0.3 : 1; // quieter behind the number
    stroke(shade(sky, 0.62 + (y / foot * k - 0.5) * 0.25 + calm * ((random() - 0.5) * 0.45 + (pick(drift, x * 1.5, y * 1.5) - 0.5) * 1.1)), x, y, angle, 32 + random() * 16, 9 + random() * 3);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = c.glow.at(-2); ctx.beginPath(); ctx.arc(sun.x, sun.y, 17 * k, 0, 7); ctx.save(); ctx.globalAlpha = s.y + 17 < hill(s.x) ? 1 : 0; ctx.fill(); ctx.restore();
  for (let ring = 46; ring >= 0; ring -= 5.5) { // the sun, laid on last and thickest
    const around = Math.max(1, Math.round((ring * 6.6) / 17));
    for (let i = 0; i < around; i++) {
      const a = (i / around) * 6.283 + ring; const x = s.x + Math.cos(a) * ring; const y = s.y + Math.sin(a) * ring;
      const far = ring > 22 ? random() * 12 : 0;
      if (y > hill(x) + 4 || (ring > 22 && random() < (ring - 14) / 38)) continue;
      stroke(shade(glow, 0.99 - (ring + far) / 50), x + Math.cos(a) * far, y + Math.sin(a) * far, a + Math.PI / 2 + (random() - 0.5) * 0.35, ring > 22 ? 20 + random() * 12 : 24, ring > 22 ? 8 : 12);
    }
  }
  for (const [x, y0] of spots) {
    const t = hill(x); const deep = y0 - t;
    if (deep < -3) continue;
    const y = Math.max(t + 3, y0); const slope = Math.atan2(hill(x + 7) - hill(x - 7), 14);
    const low = ramp(0, 1, (y - (foot / k - 40)) / 70); // darker and calmer under the figures
    const angle = slope * Math.exp(-deep / 150) * (1 - low * 0.6) + (random() - 0.5) * 0.26 + (pick(flow, x * 0.9, y * 1.2) - 0.5) * 1.1 * Math.min(1, deep / 60);
    const v = 0.97 - 0.62 * Math.min(1, deep / 230) + ((random() - 0.5) * 0.4 + (pick(drift, x * 1.2, y * 1.2) - 0.5) * 0.7) * (1 - 0.65 * low);
    stroke(shade(land, v * (1 - 0.72 * low) ), x, y, angle, 32 + random() * 18, 9 + random() * 4);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/* Print: a few flat inks shaded with grain. Where they overlap they make a new colour, and
   they never quite line up. */

function print(ctx, W, H, { k, foot, sun, c, bars: tops }) {
  const flow = noise('flow'); const grain = noise('grain'); const random = randomFrom(4);
  const [warm, main, dark] = [c.warm, c.main, c.dark].map(absorbed);
  const wide = Math.min(W / tops.length, 64 * k); const left = W - wide * tops.length; const r = wide / 2; const R = 72 * k;
  const inBar = (x, y) => { // how far down a bar this is, or -1
    if (x < left || y >= foot) return -1;
    const i = Math.min(tops.length - 1, ((x - left) / wide) | 0); const down = y - tops[i];
    if (down < 0) return -1;
    if (down < r) { const dx = x - left - (i + 0.5) * wide; const dy = down - r; if (dx * dx + dy * dy > r * r) return -1; }
    return down;
  };
  const S = [warm, main, dark];
  develop(ctx, W, H, c.paper, (x, y, out) => {
    const at = (y & WRAP) * TILE + (x & WRAP); const worn = 0.9 + 0.25 * (flow[at] - 0.5) + 0.35 * (grain[at] - 0.5);
    const lay = (inkOf) => { for (let j = 0; j < 3; j++) out[j] = c.opaque ? out[j] * 0.06 + S[inkOf][j] * worn : out[j] + worn * S[inkOf][j]; };
    const dx = x - 1.5 * k - sun.x; const dy = y + 1.5 * k - sun.y;
    if (dx * dx + dy * dy < R * R && random() < 0.22 + 0.78 * ramp(-1, 1, dy / R)) lay(0);
    if (y >= foot + 2 * k) return;
    const a = inBar(x, y);
    if (a >= 0 && random() < 1 - 0.88 * ramp(0, 225 * k, a)) lay(1);
    const b = inBar(x + 1.5 * k, y - k);
    if (b >= 0) { const u = (((x + 1.5 * k - left) % wide) - r) / r; if (random() < 0.96 * ramp(36 * k, 320 * k, b) + 0.6 * ramp(0.05, 1, u)) lay(2); }
  });
}

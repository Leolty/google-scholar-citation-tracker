// How the painted styles are made. Every pixel is worked out the way the material behaves:
// pigment absorbs light and pools at the edge of a wash, a brush runs dry, thick paint
// catches the light, and print is one ink over another.
//
// Each painter fills a W × H pixel canvas: painter(ctx, W, H, k, scene, c)
//   k      pixels per CSS pixel
//   scene  what to paint, in CSS pixels, from the plans in styles.js
//   c      pigments, from palette.js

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

function oil(ctx, W, H, k, scene, c) {
  const top = Float32Array.from({ length: W }, (_, x) => { const at = Math.min(scene.top.length - 1.001, x / k); const i = at | 0; return (scene.top[i] + (scene.top[i + 1] - scene.top[i]) * (at - i)) * k; });
  const foot = scene.foot * k;
  const sun = { x: scene.sun.x * k, y: scene.sun.y * k };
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


/* Many separate strokes: each adds the light it absorbs to a sheet, which is developed at the end */

class Sheet {
  constructor(W, H) {
    this.W = W;
    this.H = H;
    this.light = [0, 1, 2].map(() => new Float32Array(W * H));
    this.kept = new Float32Array(W * H); // paper masked off from the night wash
  }

  // Lays shade(x, y) of pigment over a box. shade may set this.mix, from pigment a to b, and this.keep.
  lay(x0, y0, x1, y1, a, b, shade) {
    const { W, H, light: [R, G, B], kept } = this;
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(W - 1, Math.ceil(x1)); y1 = Math.min(H - 1, Math.ceil(y1));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0, i = y * W + x0; x <= x1; x++, i++) {
        this.mix = 0;
        this.keep = 0;
        const v = shade(x, y);
        if (this.keep > kept[i]) kept[i] = this.keep;
        if (v <= 0) continue;
        const q = this.mix;
        R[i] += v * (a[0] + (b[0] - a[0]) * q);
        G[i] += v * (a[1] + (b[1] - a[1]) * q);
        B[i] += v * (a[2] + (b[2] - a[2]) * q);
      }
    }
  }
}

// One pointed stroke, such as a leaf: from x, y towards angle, swelling at belly (0 to 1).
function blade(sheet, x, y, angle, long, wide, bend, belly, a, b, shade) {
  const cos = Math.cos(angle); const sin = Math.sin(angle);
  const ex = x + cos * long; const ey = y + sin * long; const room = wide + Math.abs(bend) * long + 2;
  const power = Math.log(0.5) / Math.log(belly);
  sheet.lay(Math.min(x, ex) - room, Math.min(y, ey) - room, Math.max(x, ex) + room, Math.max(y, ey) + room, a, b, (px, py) => {
    const dx = px - x; const dy = py - y;
    const u = (dx * cos + dy * sin) / long;
    if (u <= 0 || u >= 1) return 0;
    const side = (dy * cos - dx * sin) - bend * long * u * u;
    const half = wide * Math.sin(Math.PI * u ** power) ** 0.9;
    const inside = half - Math.abs(side);
    return inside > -1 ? shade(u, side / (half + 0.01), Math.min(1, (inside + 1) / 2), inside, px, py) : 0;
  });
}

/* Watercolor: flowers. Petals are separate transparent washes, so they darken where they
   overlap. Each dries with a dark rim, and a deeper pigment bleeds out from the heart. */

function watercolor(ctx, W, H, k, { flowers, foot }, c) {
  const flow = noise('flow'); const drift = noise('drift'); const blot = noise('blot'); const grain = noise('grain');
  const sheet = new Sheet(W, H);
  const [petal, blush, today, flare, heart, stem, moss] = [c.petal, c.blush, c.today, c.flare, c.heart, c.stem, c.moss].map(absorbed);
  const paint = (pool, inside, x, y) => (0.30 + 0.95 * pool) * (1 + (pick(grain, x, y) - 0.5) * 1.1) + 0.85 * Math.exp(-Math.max(0, inside) / (0.9 * k)) + 0.25 * Math.exp(-Math.max(0, inside) / (4 * k));

  flowers.forEach((f, n) => {
    const random = randomFrom(n * 13 + 5);
    const far = 0.55 + 0.45 * ((n + 1) / flowers.length); // older ones are fainter
    const [hx, hy, R, root] = [f.x * k, f.y * k, f.size * k, f.root * k];
    const ground = (foot - 4 + 7 * random()) * k;
    // stem: one stroke, so its width and its water vary
    const sway = (random() - 0.5) * 14 * k;
    const middle = (y) => { const t = (y - hy) / (ground - hy); return hx + (root - hx) * t * t + sway * Math.sin(Math.PI * t) * (1 - t * 0.3); };
    sheet.lay(Math.min(hx, root) - 16 * k, hy, Math.max(hx, root) + 16 * k, ground, stem, moss, (x, y) => {
      const t = (y - hy) / (ground - hy);
      const half = (1.05 + 0.9 * t + 0.7 * (pick(drift, 9, y / k * 3 + n * 50) - 0.5)) * k;
      const inside = half - Math.abs(x - middle(y));
      if (inside <= -1) return 0;
      sheet.mix = ramp(0.3, 0.7, pick(flow, x, y * 0.7 + n * 40));
      sheet.keep = 0.9 * Math.min(1, inside + 1) * (1 - ramp(0.86, 1, t));
      return far * 0.75 * Math.min(1, inside + 1) * paint(pick(drift, x, y + n * 31), inside, x, y) * (1 - 0.75 * ramp(0.86, 1, t));
    });
    const tall = ground - hy;
    const leaves = tall > 150 * k ? 3 : tall > 60 * k ? 2 : 1;
    for (let i = 0; i < leaves; i++) {
      const way = (i + n) % 2 ? 1 : -1;
      const y = ground - tall * (0.16 + 0.17 * i + 0.05 * random());
      const long = Math.min(tall * 0.55, (34 + 16 * random()) * k);
      blade(sheet, middle(y), y, -Math.PI / 2 + way * (0.55 + 0.3 * random()), long, long * 0.15, way * 0.16, 0.42, stem, moss, (u, v, edge, inside, px, py) => {
        sheet.mix = ramp(0.35, 0.65, pick(flow, px + n * 60, py));
        sheet.keep = edge * 0.9;
        const rib = Math.abs(v) < 0.09 && u < 0.85 ? 0.35 : 1;
        return far * edge * rib * (v * way > 0 ? 0.92 : 0.6) * paint(pick(drift, px, py + n * 20), inside, px, py) * 0.85;
      });
    }
    // head
    const newest = n === flowers.length - 1;
    const [body, deep] = newest ? [today, flare] : [petal, blush];
    if (!f.seeds) { // nothing new in this stretch: still a bud
      for (const turn of [-0.28, 0, 0.28]) blade(sheet, hx, hy + 7 * k, -Math.PI / 2 + turn, 15 * k, 3.6 * k, turn * 0.5, 0.45, turn ? stem : body, deep, (u, v, edge, inside, px, py) => { sheet.keep = edge; sheet.mix = 0.3; return far * edge * 0.8 * paint(0.5, inside, px, py); });
      return;
    }
    const tilt = random() * 6.28; const flat = 0.66 + 0.30 * random(); const warmth = 0.34 * (random() - 0.35);
    const rings = R > 15 * k ? [[1, 6 + Math.floor(random() * 2), 0.52], [0.66, 5, 0.62]] : [[1, 5, 0.6]];
    rings.forEach(([share, count, breadth], ring) => {
      for (let p = 0; p < count; p++) {
        const angle = tilt + ring * 0.5 + ((p + 0.35 * (random() - 0.5)) / count) * 2 * Math.PI;
        const cos = Math.cos(angle); const sin = Math.sin(angle);
        const long = R * share * (0.92 + 0.2 * random()); const wide = R * share * breadth * (0.9 + 0.25 * random());
        const wet = 0.75 + 0.5 * random(); const seed = n * 47 + p * 29 + ring * 90;
        const [mx, my] = [hx + cos * long * 0.55, hy + sin * long * 0.55 * flat];
        const [rx, ry] = [0.62 * long * Math.abs(cos) + 1.25 * wide * Math.abs(sin), (0.62 * long * Math.abs(sin) + 1.25 * wide * Math.abs(cos)) * flat];
        sheet.lay(mx - rx, my - ry, mx + rx, my + ry, body, deep, (x, y) => {
          const dx = x - hx; const dy = (y - hy) / flat;
          const u = (dx * cos + dy * sin) / long;
          if (u <= 0 || u > 1.15) return 0;
          const v = (dy * cos - dx * sin) / (wide * (0.42 + 0.62 * u));
          if (v > 1.2 || v < -1.2) return 0;
          const ragged = (pick(flow, x / k * 2.4 + seed, y / k * 2.4) - 0.5) * 0.36 + (pick(blot, x / k * 1.6, y / k * 1.6 + seed) - 0.5) * 0.12;
          const notch = 0.16 * Math.exp(-((v / 0.16) ** 2)) * ramp(0.7, 1, u);
          const e = Math.sqrt(((u - 0.52) / 0.5) ** 2 + v * v) + ragged + notch;
          const inside = (1 - e) * wide * 0.8;
          if (inside <= -1) return 0;
          const edge = Math.min(1, (inside + 1) / 2);
          const bleed = Math.exp(-((u / 0.42) ** 2));
          const vein = 0.86 + 0.32 * pick(grain, v * 26 + seed * 3, u * 9);
          sheet.keep = edge;
          sheet.mix = Math.max(0, Math.min(1, warmth + bleed * 0.95 + 0.5 * ramp(0.42, 0.72, pick(drift, x + seed, y))));
          return far * edge * wet * vein * (0.52 * paint(pick(flow, x + seed * 3, y + seed), inside, x, y) + 0.55 * bleed) * (0.72 + 0.35 * (1 - u));
        });
      }
    });
    // heart, with a seed for each citation
    const eye = Math.max(2.2 * k, R * 0.15);
    sheet.lay(hx - eye * 1.6, hy - eye * 1.6, hx + eye * 1.6, hy + eye * 1.6, heart, heart, (x, y) => {
      const inside = eye - Math.hypot(x - hx, (y - hy) / flat) + (pick(blot, x, y) - 0.5) * 3 * k;
      return inside > -1 ? far * Math.min(1, inside + 1) * (0.9 + 0.5 * pick(drift, x, y)) : 0;
    });
    for (let i = 0; i < f.seeds; i++) {
      const away = eye * 1.25 + (R * 0.42 - eye * 1.25) * Math.sqrt((i + 0.5) / f.seeds) * (0.85 + 0.3 * random());
      const x = hx + Math.cos(i * 2.39996) * away; const y = hy + Math.sin(i * 2.39996) * away * flat; const r = (0.62 + 0.4 * random()) * k;
      sheet.lay(x - r - 1, y - r - 1, x + r + 1, y + r + 1, heart, heart, (px, py) => 1.15 * far * Math.max(0, Math.min(1, r - Math.hypot(px - x, py - y) + 0.5)));
    }
  });

  // grass, in quick flicks out of one wet wash
  const lawn = randomFrom(77);
  for (let i = 0; i < 54; i++) {
    const x = (i + lawn()) * (W / 54); const long = (12 + 26 * lawn() ** 2) * k;
    blade(sheet, x, (foot + 6) * k, -Math.PI / 2 + (lawn() - 0.5) * 0.8, long, 1.5 * k, (lawn() - 0.5) * 0.5, 0.3, stem, moss, (u, v, edge, inside, px, py) => { sheet.mix = pick(drift, px, py); sheet.keep = edge * 0.6; return edge * 0.55 * (1 - u * 0.6) * (0.5 + pick(flow, px, py)); });
  }
  const night = c.night?.map(absorbed);
  const [mistA, mistB] = [c.air, c.stem].map(absorbed);
  const { light: [R, G, B], kept } = sheet;
  const F = foot * k;
  develop(ctx, W, H, c.paper, (x, y, out) => {
    const i = y * W + x;
    const f = pick(flow, x >> 1, y >> 1); const d = pick(drift, x >> 1, y >> 1); const g = pick(grain, x, y) - 0.5; const m = pick(blot, x, y) - 0.5;
    if (night) {
      const v = (1 - kept[i] * 0.94) * (1.25 - 0.35 * ramp(0, F, y) + 0.36 * (f - 0.5) + 0.12 * m + 0.5 * ramp(F - 24 * k, F + 22 * k, y + (d - 0.5) * 26 * k)) * (1 + g * 0.32);
      const q = ramp(0.15, 0.95, 0.8 * (y / F) + 0.5 * (d - 0.5));
      for (let j = 0; j < 3; j++) out[j] += v * (night[0][j] + (night[1][j] - night[0][j]) * q);
    } else {
      // a breath of colour behind the flowers, and the lawn dissolving into bare paper
      const air = 0.17 * ramp(0.45, 0.72, f * 0.6 + d * 0.4) * ramp(0.05 * W, 0.7 * W, x) * ramp(130 * k, 260 * k, y) * (1 - ramp(F - 60 * k, F, y));
      const lawnWash = 0.55 * ramp(F - 20 * k, F + 2 * k, y + (d - 0.5) * 20 * k) * (1 - ramp(F - 2 * k, F + 13 * k, y + (f - 0.5) * 26 * k + m * 6 * k)) * (0.35 + 0.9 * d) * (1 + g);
      for (let j = 0; j < 3; j++) out[j] += air * mistA[j] + lawnWash * mistB[j];
    }
    out[0] += R[i]; out[1] += G[i]; out[2] += B[i];
  });
}

/* Ink: bamboo. Each stalk is a column of single upward pulls, one for every joint, with the
   brush loaded on one side. Older stalks are thinner ink. Leaves are one press and flick. */

function ink(ctx, W, H, k, { stalks, joint, wide, foot, seal }, c) {
  const flow = noise('flow'); const drift = noise('drift'); const blot = noise('blot'); const grain = noise('grain');
  const sheet = new Sheet(W, H);
  const black = absorbed(c.ink); const mist = absorbed(c.mist); const stamp = absorbed(c.seal);
  const F = foot * k; const half = (wide * k) / 2; const step = joint * k;
  const leaf = (x, y, angle, long, tone, seed) => blade(sheet, x, y, angle, long, long * 0.105, 0.10 * Math.sign(Math.cos(angle)), 0.30, black, black, (u, v, edge, inside, px, py) => {
    const dry = ramp(0.55, 1, u) * 0.75;
    const hair = pick(grain, u * 22 + seed * 9, v * 14 + seed * 31);
    return tone * edge * (0.86 + 0.3 * pick(drift, px, py)) * ramp(dry - 0.35, dry - 0.05, hair + 0.18);
  });
  stalks.forEach((s, n) => {
    const random = randomFrom(n * 17 + 3);
    const age = (n + 1) / stalks.length;
    const tone = 0.30 + 0.80 * age ** 1.5;
    const lean = (random() - 0.5) * 0.035;
    const axis = (y) => s.x * k + (F - y) * lean + Math.sin(y / (90 * k) + n * 2) * 1.6 * k;
    const girth = half * (0.86 + 0.14 * age);
    const top = s.y * k;
    for (let low = F, j = 0; low - top > 3 * k; low -= step, j++) {
      const high = Math.max(top, low - step);
      const gap = 1.5 * k; const [y0, y1] = [high + gap, low - gap];
      const span = Math.max(1, y1 - y0);
      sheet.lay(axis(y0) - girth * 1.5, y0 - 1, axis(y0) + girth * 1.5, y1 + 1, black, black, (x, y) => {
        const t = (y1 - y) / span; // how far up the pull
        const flare = 1 + 0.20 * Math.exp(-(1 - t) * span / (3.2 * k)) + 0.16 * Math.exp((-t * span) / (3.2 * k));
        const g = girth * flare * (0.97 + 0.10 * (pick(drift, n * 40, y / k * 2) - 0.5));
        const v = (x - axis(y)) / g;
        const inside = (1 - Math.abs(v)) * g;
        const end = Math.min(t, 1 - t) * span - 1.1 * k * v * v;
        if (inside <= -1 || end <= -1) return 0;
        const hair = pick(grain, (v + 1.2) * 15 + n * 37 + j * 11, y * 0.045 / k * 2) * 0.62 + pick(blot, (v + 1.2) * 21 + j * 50, y * 0.08 / k * 2 + n * 9) * 0.5;
        const load = 0.34 + 0.72 * Math.abs(v + 0.12) ** 1.7 + (v > 0 ? 0.16 : 0); // edges carry more ink than the middle
        const flying = ramp(0.02, 0.26, hair - 0.30 * ramp(0.25, 0.95, t) * (1 - 0.6 * Math.abs(v)) - 0.10);
        return tone * load * flying * Math.min(1, (inside + 1) / 2) * Math.min(1, (end + 1) / 2) * (0.85 + 0.35 * pick(flow, x, y)) * (1 - 0.96 * ramp(F - 52 * k, F - 3 * k, y));
      });
      if (high > top) { // the joint: one dark tick, hooked at both ends
        sheet.lay(axis(high) - girth * 1.5, high - 4 * k, axis(high) + girth * 1.5, high + 4 * k, black, black, (x, y) => {
          const v = (x - axis(high)) / (girth * 1.24);
          if (Math.abs(v) > 1) return 0;
          const thick = (0.75 + 0.75 * v * v) * k;
          const inside = thick - Math.abs(y - high + (0.3 - v ** 4) * 2.1 * k);
          return inside > -1 ? tone * 1.1 * Math.min(1, (inside + 1) / 2) * (0.7 + 0.5 * pick(grain, x, y)) : 0;
        });
      }
    }
    // sprays of leaves, more for a better stretch
    let left = s.leaves;
    for (let spray = 0; left > 0; spray++) {
      const way = (spray + n) % 2 ? 1 : -1;
      const y = Math.min(F - 30 * k, top + spray * step * (step < 34 * k ? 2 : 1));
      if (spray && y - top > (F - top) * 0.62) break;
      const x = axis(y) + way * girth * (spray ? 0.9 : 0);
      const reach = (7 + 7 * random()) * k;
      const [tx, ty] = [x + way * reach, y - reach * 0.55];
      blade(sheet, x, y, Math.atan2(ty - y, tx - x), Math.hypot(tx - x, ty - y) * 1.1, 0.9 * k, 0, 0.4, black, black, (u, v, edge) => tone * edge);
      const count = Math.min(left, 3 + Math.floor(random() * 3));
      for (let i = 0; i < count; i++) {
        const spread = (i / Math.max(1, count - 1) - 0.42) * 1.5;
        leaf(tx + (random() - 0.5) * 3 * k, ty + (random() - 0.5) * 3 * k, Math.PI / 2 - way * (0.62 + spread * 0.75), (24 + 17 * random()) * k * (0.78 + 0.3 * age), tone * (0.8 + 0.4 * random()), n * 9 + spray * 5 + i);
      }
      left -= count;
    }
  });
  const { light: [R, G, B] } = sheet;
  const side = 27 * k; const [sx, sy] = seal ? [seal.x * k, seal.y * k] : [-1e4, -1e4];
  const mark = (u, v) => [-0.21, 0.23].some((at) => { // a pair of quotation marks, cut into the stone
    const [a, b] = [u - at, v + 0.10];
    return a * a + b * b < 0.021 || (b > 0 && b < 0.36 && a < 0.15 - b * 0.35 && a > 0.10 - b * 0.95);
  });
  develop(ctx, W, H, c.paper, (x, y, out) => {
    const i = y * W + x;
    const f = pick(flow, x >> 1, y >> 1); const d = pick(drift, x >> 1, y >> 1); const m = pick(blot, x, y) - 0.5; const g = pick(grain, x, y) - 0.5;
    const fiber = (pick(blot, x >> 2, y * 2) - 0.5) * 0.03 + (f - 0.5) * 0.05;
    out[0] += fiber; out[1] += fiber; out[2] += fiber * 1.3;
    // mist, lying low between the stalks
    const v = 0.20 * ramp(F - 150 * k, F - 30 * k, y + (d - 0.5) * 120 * k) * (1 - ramp(F - 34 * k, F + 10 * k, y + (f - 0.5) * 40 * k)) * (0.2 + 1.1 * d);
    for (let j = 0; j < 3; j++) out[j] += v * mist[j];
    if (R[i] || G[i] || B[i]) {
      if (c.gold) { // metal covers the paper instead of soaking in
        const cover = Math.min(1, R[i] / Math.max(0.05, black[0]) * 1.15);
        const tone = 0.82 + 0.45 * f;
        for (let j = 0; j < 3; j++) out[j] = out[j] * (1 - cover) + black[j] * tone * cover;
      } else { const wet = 1 + g * 0.45; out[0] += R[i] * wet; out[1] += G[i] * wet; out[2] += B[i] * wet; }
    }
    const [u, w] = [(x - sx) / side, (y - sy) / side];
    if (Math.abs(u) < 0.56 && Math.abs(w) < 0.56) {
      const corner = Math.max(Math.abs(u), Math.abs(w), (Math.abs(u) + Math.abs(w)) * 0.60) + m * 0.05 + (f - 0.5) * 0.05;
      if (corner < 0.5 && !mark(u, w) && pick(grain, x, y) + 0.5 * pick(blot, x, y) > 0.42) for (let j = 0; j < 3; j++) out[j] = (c.gold ? out[j] * 0.1 : out[j]) + stamp[j] * (0.86 + 0.3 * f);
    }
  });
}

/* Print: a city, pulled in three inks. The sky is halftone dots, the shadows are grain, the
   lit windows are holes in both dark inks, and nothing quite lines up. */

function print(ctx, W, H, k, { towers, wide, pitch, foot }, c) {
  const flow = noise('flow'); const grain = noise('grain'); const random = randomFrom(4);
  const [warm, main, dark] = [c.warm, c.main, c.dark].map(absorbed);
  const inks = [warm, main, dark];
  const F = foot * k;
  // plates: which ink goes where. 1 face, 2 side, 3 unlit window, 4 lit window, 5 roof
  const plate = new Uint8Array(W * H); const depth = new Uint16Array(W * H);
  const fill = (x, y, w, h, value, top) => {
    const [x0, x1, y0, y1] = [Math.max(0, Math.round(x * k)), Math.min(W, Math.round((x + w) * k)), Math.max(0, Math.round(y * k)), Math.min(H, Math.round((y + h) * k), F)];
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { plate[j * W + i] = value; if (top !== undefined) depth[j * W + i] = Math.max(0, j - top * k); }
  };
  for (const t of towers) {
    const face = wide * 0.70;
    if (t.roof === 1) { fill(t.x + face * 0.5 - 1, t.y - 20, 2, 21, 5); fill(t.x + face * 0.22, t.y - 6, face * 0.56, 7, 5); }
    if (t.roof === 2) fill(t.x + face * 0.14, t.y - 6, wide * 0.62, 7, 5);
    if (t.roof === 3) { fill(t.x + face * 0.2, t.y - 11, face * 0.5, 7, 5); fill(t.x + face * 0.26, t.y - 4, 1.4, 5, 5); fill(t.x + face * 0.58, t.y - 4, 1.4, 5, 5); }
    fill(t.x, t.y, face, foot - t.y, 1, t.y);
    fill(t.x + face, t.y + 3, wide - face, foot - t.y - 3, 2, t.y);
    for (const win of t.windows) fill(win.x, win.y, pitch * 0.56, pitch * 0.74, win.on ? 4 : 3);
  }
  const cell = 7 * k; const root = Math.SQRT1_2;
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : plate[y * W + x]);
  const slip = Math.round(1.1 * k);
  develop(ctx, W, H, c.paper, (x, y, out) => {
    const n = (y & WRAP) * TILE + (x & WRAP);
    const worn = 0.92 + 0.22 * (flow[n] - 0.5) + 0.30 * (grain[n] - 0.5);
    const lay = (i, share = 1) => { for (let j = 0; j < 3; j++) out[j] = c.opaque ? out[j] * (1 - 0.94 * share) + inks[i][j] * worn * share : out[j] + worn * inks[i][j] * share; };
    if (y >= F) return;
    // the sky's screen of dots, swelling towards the skyline
    const sky = ramp(0.26, 1.02, y / F + 0.06 * (flow[((y >> 2) & WRAP) * TILE + ((x >> 2) & WRAP)] - 0.5));
    const a = (x + y) * root / cell; const b = (x - y) * root / cell;
    const da = a - Math.round(a); const db = b - Math.round(b);
    const dot = (0.74 * Math.sqrt(sky) - Math.sqrt(da * da + db * db)) * cell;
    if (dot > -0.5 && sky > 0.012) lay(0, Math.min(1, dot + 0.5));
    const here = at(x, y); const over = at(x - slip, y + (slip >> 1));
    if (here === 4) return lay(0);
    if (here === 1 || here === 2 || here === 3 || here === 5) lay(1);
    if (over === 2 || over === 5) lay(2);
    else if (over === 3) lay(2, 0.9);
    else if (over === 1 && random() < 0.40 * ramp(10 * k, 330 * k, depth[(y + (slip >> 1)) * W + x - slip])) lay(2);
  });
}

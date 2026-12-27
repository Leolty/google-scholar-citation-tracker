// Turns the saved colour into a full palette for each style.

const THEMES = {
  amber: '#f59e0b', azure: '#0ea5e9', emerald: '#059669', amethyst: '#8b5cf6',
  ruby: '#dc2626', graphite: '#475569', coral: '#f97316', indigo: '#4f46e5'
};

function hexToOklch(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}

// Every style has ground, raised, ink, muted, stroke and wash. Styles whose picture
// runs on under the figures add deep, onDeep and onDeepSoft. Painted styles have paint, the
// pigments for paint.js, and land, a first coat for the ground. The rest is their own.
function paletteFor({ theme, hueShift = 0, depth = 100 }, dark, style) {
  const base = hexToOklch(THEMES[theme] || THEMES.amber);
  const h = (base.h + hueShift + 360) % 360;
  const k = (depth / 100) * Math.min(1, base.c / 0.13); // graphite stays grey
  const at = (l, c, hue) => `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${((hue + 360) % 360).toFixed(1)})`;
  const color = (l, c, dh = 0) => at(l, c * k, h + dh);
  const shade = (100 - depth) / 1000; // depth also nudges the ground lighter or darker
  const cool = h > 110 && h < 265;
  const turn = cool ? 38 : -46; // shadows lean towards the neighbouring deeper hue

  const looks = {
    // old: dots by age, first to latest. lit: highlighted dots. year: a colour per year, ending in the highlight.
    bloom: () => {
      const lit = dark ? (a) => color(0.84 + 0.12 * a, 0.14 - 0.09 * a, cool ? -10 : 14) : (a) => color(0.96 + 0.03 * a, 0.045 - 0.025 * a, cool ? -10 : 14);
      return dark
        ? { ground: color(0.24 + shade, 0.062), raised: color(0.32 + shade, 0.075), ink: color(0.96, 0.03), muted: color(0.80, 0.055), lit,
            old: (a) => color(0.43 + 0.21 * a, 0.12 + 0.05 * a, turn * 0.8 * (1 - a)), year: (a) => (a >= 1 ? lit(0.6) : color(0.40 + 0.36 * a, 0.12 + 0.06 * a, turn * (1.3 - 1.3 * a))) }
        : { ground: color((cool ? 0.80 : 0.81) + shade, cool ? 0.115 : 0.155), raised: color(0.87 + shade, 0.09), ink: color(0.23, 0.07, turn * 0.7), muted: color(0.37, 0.09, turn * 0.6), lit,
            old: (a) => color(0.29 + 0.24 * a, 0.10 + 0.11 * a, turn * (1.05 - 0.25 * a)), year: (a) => (a >= 1 ? lit(0.6) : color(0.27 + 0.40 * a, 0.10 + 0.13 * a, turn * (1.25 - 0.7 * a))) };
    },

    // Transparent washes on white paper. At night the flowers are masked off, so they glow against a dark wash.
    garden: () => {
      const paper = 'oklch(0.978 0.011 85)';
      const petals = { paper, petal: color(0.74, 0.16, turn * 0.1), blush: color(0.60, 0.18, turn * 0.95), today: color(0.62, 0.21, turn), flare: color(0.45, 0.17, turn * 2), heart: color(0.30, 0.08, turn * 2.6), air: color(0.80, 0.10, turn * 0.6),
        stem: at(0.56, 0.12, 130), moss: at(0.42, 0.08, 155) };
      return dark
        ? { ground: 'oklch(0.30 0.075 268)', raised: 'oklch(0.40 0.08 268)', ink: '#fbf6ea', muted: '#dcd6e8', deep: 'oklch(0.22 0.06 268)', onDeep: '#fbf6ea', onDeepSoft: '#d3cde0', fleck: color(0.80, 0.14, turn),
            paint: { ...petals, night: ['oklch(0.33 0.10 268)', 'oklch(0.40 0.08 230)'] } }
        : { ground: paper, raised: color(0.92, 0.035), ink: color(0.27, 0.07, turn * 1.6), muted: color(0.43, 0.06, turn * 1.6), deep: paper, onDeep: color(0.27, 0.07, turn * 1.6), onDeepSoft: color(0.44, 0.05, turn * 1.6), fleck: color(0.66, 0.20, turn), paint: petals };
    },

    // Black ink on rice paper, or gold on indigo. Only the seal takes the theme.
    bamboo: () => {
      const seal = at(0.58, 0.21 * k, h > 55 && h < 110 ? 30 : h);
      const paper = dark ? 'oklch(0.24 0.055 268)' : 'oklch(0.955 0.020 88)';
      const [ink, soft] = dark ? ['#f3e6c4', '#cdbf9a'] : ['#1b191d', '#5a554f'];
      return { ground: paper, raised: dark ? 'oklch(0.33 0.06 268)' : 'oklch(0.90 0.025 88)', ink, muted: soft, deep: paper, onDeep: ink, onDeepSoft: soft, fleck: seal,
        paint: { paper, seal, ...(dark ? { gold: true, ink: 'oklch(0.84 0.115 86)', mist: 'oklch(0.55 0.06 268)' } : { ink: 'oklch(0.20 0.012 290)', mist: 'oklch(0.50 0.012 260)' }) } };
    },

    // Land in your colour under a sky of its opposite.
    hillside: () => {
      const sky = (dark ? [0.24, 0.29, 0.34, 0.40, 0.47, 0.55] : [0.60, 0.66, 0.71, 0.76, 0.81, 0.86]).map((l, i) => color(l, 0.092, 165 + (i % 3) * 15));
      const land = (dark ? [0.17, 0.21, 0.26, 0.32, 0.38, 0.46, 0.56] : [0.29, 0.36, 0.45, 0.55, 0.64, 0.72, 0.80]).map((l, i) => color(l, (dark ? 0.07 : 0.12) + 0.012 * i, i * 11 - 52));
      const underSky = color(dark ? 0.28 : 0.71, 0.08, 175);
      const underLand = color(dark ? 0.20 : 0.38, 0.10, -45);
      return { ground: underSky, land: underLand, raised: color(dark ? 0.38 : 0.80, 0.08, 175), ink: dark ? '#ffffff' : color(0.17, 0.05, 190), muted: dark ? '#e8e8f4' : color(0.23, 0.06, 190),
        deep: color(dark ? 0.18 : 0.30, 0.09, -50), onDeep: '#fff8ea', onDeepSoft: '#fbeeda', fleck: color(0.95, 0.09, 12),
        paint: { sky, land, underSky, underLand, glow: [0.80, 0.86, 0.90, 0.94, 0.97].map((l, i) => color(l, 0.14 - 0.02 * i, 10 + i * 4)) } };
    },

    // Three inks: a light one, a strong one and a deep one that prints the type too.
    city: () => {
      const warm = dark ? color(0.86, 0.13, 15) : color(0.82, 0.16, 15);
      const main = dark ? color(0.70, 0.19, -42) : color(0.65, 0.20, -42);
      if (dark) {
        const paper = color(0.22, 0.05, 200);
        return { ground: paper, raised: color(0.32, 0.06, 200), ink: '#f7f0df', muted: '#cfcbd6', deep: paper, onDeep: '#f7f0df', onDeepSoft: '#cfcbd6', fleck: color(0.93, 0.12, 20),
          paint: { opaque: true, paper, warm, main, dark: color(0.42, 0.13, 205) } };
      }
      const paper = 'oklch(0.955 0.022 90)';
      const type = color(0.30, 0.10, 190);
      return { ground: paper, raised: 'oklch(0.90 0.028 90)', ink: type, muted: color(0.42, 0.08, 190), deep: paper, onDeep: type, onDeepSoft: color(0.42, 0.08, 190), fleck: color(0.90, 0.14, 20),
        paint: { paper, warm, main, dark: color(0.43, 0.13, 190) } };
    },

    curve: () => { const look = plain(); return { ...look, ...rules(), pale: color(dark ? 0.46 : 0.84, dark ? 0.08 : 0.07) }; },
    milestones: () => ({ ...plain(0.55), ...(dark ? { ground: 'oklch(0.215 0.008 70)', raised: 'oklch(0.29 0.01 70)', ink: '#f3efe6', muted: '#b3aca0' } : { ground: 'oklch(0.982 0.007 85)', raised: 'oklch(0.94 0.012 85)', ink: '#26221c', muted: '#6d665b' }) }),
    pace: () => ({ ...plain(), ...rules(), pale: color(dark ? 0.38 : 0.88, dark ? 0.06 : 0.05), dim: color(dark ? 0.52 : 0.77, dark ? 0.09 : 0.09) }),
    versus: () => ({ ...plain(0.62), ...rules(), lag: dark ? 'rgb(255 255 255 / 0.09)' : 'rgb(0 0 0 / 0.07)', past: dark ? '#8b8e94' : '#8f9297', older: dark ? '#4a4c51' : '#d3d5d8' }),
    beads: () => (dark
      ? { ground: color(0.25 + shade, 0.045, turn * 0.5), raised: color(0.33, 0.06, turn * 0.5), ink: color(0.96, 0.02), muted: color(0.80, 0.04), stroke: color(0.86, 0.13), string: color(0.55, 0.08), bead: color(0.62, 0.13) }
      : { ground: color(0.935 + shade, 0.035), raised: color(0.88, 0.055), ink: color(0.27, 0.07, turn * 0.6), muted: color(0.44, 0.07, turn * 0.5), stroke: color(0.50, 0.18, turn * 0.5), string: color(0.70, 0.09), bead: color(0.74, 0.145) }),
    levels: () => {
      const main = dark ? color(0.50, 0.15) : color(cool ? 0.485 : 0.535, 0.17, turn * 0.35);
      return { ...plain(), stroke: main, cut: 'rgb(255 255 255 / 0.38)', deep: main, onDeep: '#ffffff', onDeepSoft: color(0.965, 0.02) };
    },

    simple: () => plain(),
    journal: () => plain(0.52),

    poster: () => (dark
      ? { ground: color(0.27, 0.09, turn * 0.3), raised: color(0.34, 0.10, turn * 0.3), ink: color(0.97, 0.03), muted: color(0.82, 0.07), row: (a) => color(0.58 + 0.07 * a, 0.15, turn * 0.6 * (1 - a)), now: color(0.93, 0.07, turn * -0.3) }
      : { ground: color(cool ? 0.675 : 0.705, 0.18, turn * 0.25), raised: color(0.77, 0.14, turn * 0.3), ink: color(0.08, 0.03, turn), muted: color(0.265, 0.08, turn), row: (a) => color(0.28 + 0.10 * a, 0.11 + 0.04 * a, turn * (1 - 0.35 * a)), now: color(0.995, 0.008) }),

    // A few flat colours, like an old cartridge.
    arcade: () => ({
      night: dark,
      brick: color(dark ? 0.47 : 0.56, 0.16, turn * 0.25), lit: color(dark ? 0.58 : 0.68, 0.16, turn * 0.15), dim: color(dark ? 0.31 : 0.38, 0.11, turn * 0.4),
      cap: dark ? color(0.80, 0.15) : color(0.36, 0.14, turn * 0.4), edge: dark ? color(0.96, 0.05) : color(0.48, 0.16, turn * 0.3), shine: color(0.97, 0.02), deep: color(dark ? 0.14 : 0.25, 0.06, turn * 0.4), onDeep: color(0.97, 0.02), onDeepSoft: color(0.82, 0.06),
      coin: 'oklch(0.86 0.17 90)', coinEdge: 'oklch(0.62 0.14 65)', skin: 'oklch(0.86 0.07 65)', eye: 'oklch(0.20 0.02 280)', hat: dark ? color(0.97, 0.02) : 'oklch(0.20 0.02 280)', robe: at(0.62, 0.20, h + 165),
      ...(dark
        ? { ground: color(0.20, 0.055, turn * 0.4), raised: color(0.30, 0.08), ink: color(0.97, 0.03), muted: color(0.80, 0.08), echo: color(0.44, 0.15, turn * 0.25), speck: color(0.72, 0.06) }
        : { ground: color(0.89, 0.06), raised: color(0.83, 0.08), ink: color(0.24, 0.08, turn * 0.5), muted: color(0.37, 0.10, turn * 0.4), echo: color(0.985, 0.02), speck: color(0.965, 0.025) })
    }),

    // A trading terminal is dark at any hour.
    ticker: () => ({
      ground: color(0.155, 0.008), raised: color(0.225, 0.015), ink: color(0.96, 0.01), muted: color(0.70, 0.04), stroke: color(0.83, 0.16), grid: color(0.36, 0.02),
      haze: color(0.75, 0.16).replace(')', ' / 0.42)'), hazeEnd: color(0.75, 0.16).replace(')', ' / 0.02)'), up: 'oklch(0.80 0.18 150)', down: 'oklch(0.74 0.16 25)'
    })
  };

  // Hairlines for a chart: the scale, and the line it stands on.
  function rules() { return dark ? { rule: '#313337', floor: '#55585e' } : { rule: '#e9e9e6', floor: '#b9babb' }; }

  // White paper, or the same in the dark, with the theme in the line.
  function plain(deepest = 0.68) {
    const stroke = dark ? color(Math.max(0.72, base.l), base.c * 0.9) : color(Math.min(deepest, base.l) + shade, Math.max(base.c, 0.13));
    return { stroke,
      ...(dark ? { ground: '#1c1d1f', raised: '#2a2b2e', ink: '#f0f0ee', muted: '#a3a6ab' } : { ground: '#ffffff', raised: '#f3f3f1', ink: '#1b1c1e', muted: '#63666b' }) };
  }

  const look = looks[style]();
  const stroke = look.stroke ?? look.ink;
  return { stroke, wash: `color-mix(in srgb, ${stroke} 14%, transparent)`, ...look };
}

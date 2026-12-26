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
// runs on under the figures add deep, onDeep and onDeepSoft. The rest is their own.
function paletteFor({ theme, hueShift = 0, depth = 100 }, dark, style = 'garden') {
  const base = hexToOklch(THEMES[theme] || THEMES.amber);
  const h = (base.h + hueShift + 360) % 360;
  const k = (depth / 100) * Math.min(1, base.c / 0.13); // graphite stays grey
  const at = (l, c, hue) => `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${((hue + 360) % 360).toFixed(1)})`;
  const color = (l, c, dh = 0) => at(l, c * k, h + dh);
  const leaf = (l, c) => at(l, c * k, 128);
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

    garden: () => (dark
      ? { ground: color(0.23 + shade, 0.045, turn * 0.4), raised: color(0.31, 0.06, turn * 0.4), ink: color(0.96, 0.03), muted: color(0.80, 0.05),
          petal: (a) => color(0.44 + 0.34 * a, 0.13 + 0.05 * a, turn * (1 - 1.25 * a)), today: (a) => color(0.80 + 0.12 * a, 0.15 - 0.05 * a, turn * -0.2),
          stroke: color(0.78, 0.17, turn * -0.2), stem: leaf(0.52, 0.09), leaf: leaf(0.60, 0.11), deep: leaf(0.17, 0.025), onDeep: color(0.96, 0.03), onDeepSoft: color(0.80, 0.04) }
      : { ground: color(0.955 + shade / 2, 0.034), raised: color(0.90, 0.06), ink: color(0.25, 0.07, turn * 0.8), muted: color(0.42, 0.08, turn * 0.7),
          petal: (a) => color(0.36 + (cool ? 0.30 : 0.35) * a, 0.12 + 0.09 * a, turn * (1 - 1.25 * a)), today: (a) => color((cool ? 0.48 : 0.56) + 0.12 * a, 0.23, turn * 0.5),
          stroke: color(0.57, 0.21, turn * 0.4), stem: leaf(0.47, 0.10), leaf: leaf(0.53, 0.12), deep: leaf(0.33, 0.065), onDeep: color(0.97, 0.025), onDeepSoft: color(0.87, 0.05) }),

    simple: () => plain(),
    journal: () => plain(0.52),

    summit: () => {
      const band = dark ? (a) => color(0.17 + 0.38 * a, 0.05 + 0.08 * a, turn * 0.6 * (1 - a)) : (a) => color(0.31 + 0.41 * a, 0.08 + 0.07 * a, turn * 0.7 * (1 - a));
      return { band, deep: band(0), onDeep: color(0.97, 0.02), onDeepSoft: color(0.85, 0.05), flag: at(0.64, 0.22, h + 165), shadow: color(0.26, 0.13, turn * 0.5).replace(')', ' / 0.32)'),
        ...(dark
          ? { ground: color(0.25 + shade, 0.06, turn * -0.2), raised: color(0.33, 0.07), ink: color(0.96, 0.03), muted: color(0.82, 0.05), sun: color(0.32, 0.075), snow: color(0.93, 0.02), ghost: color(0.40, 0.08) }
          : { ground: color(0.90 + shade, 0.065, turn * -0.3), raised: color(0.85, 0.08), ink: color(0.24, 0.07, turn * 0.7), muted: color(0.38, 0.08, turn * 0.5), sun: color(0.965, 0.045), snow: color(0.99, 0.008), ghost: color(0.82, 0.075, turn * -0.2) }) };
    },

    poster: () => (dark
      ? { ground: color(0.27, 0.09, turn * 0.3), raised: color(0.34, 0.10, turn * 0.3), ink: color(0.97, 0.03), muted: color(0.82, 0.07), row: (a) => color(0.58 + 0.07 * a, 0.15, turn * 0.6 * (1 - a)), now: color(0.93, 0.07, turn * -0.3) }
      : { ground: color(cool ? 0.675 : 0.705, 0.18, turn * 0.25), raised: color(0.77, 0.14, turn * 0.3), ink: color(0.08, 0.03, turn), muted: color(0.265, 0.08, turn), row: (a) => color(0.28 + 0.10 * a, 0.11 + 0.04 * a, turn * (1 - 0.35 * a)), now: color(0.995, 0.008) }),

    city: () => ({
      night: dark, glow: dark ? 'oklch(0.85 0.13 85)' : 'oklch(0.88 0.13 88)', bright: 'oklch(0.97 0.09 95)', onDeep: color(0.97, 0.02), onDeepSoft: color(0.84, 0.05),
      ...(dark
        ? { ground: color(0.20 + shade, 0.05, turn * 0.2), horizon: color(0.47, 0.13, turn * 0.5), raised: color(0.30, 0.07), ink: color(0.97, 0.03), muted: color(0.83, 0.05), tower: color(0.155, 0.035, turn * 0.2), towerToo: color(0.185, 0.04, turn * 0.2), dark: color(0.25, 0.045, turn * 0.2), deep: color(0.11, 0.025, turn * 0.2) }
        : { ground: color(0.92 + shade / 2, 0.045), horizon: color(0.77, 0.13, turn * 0.5), raised: color(0.86, 0.07), ink: color(0.24, 0.07, turn * 0.6), muted: color(0.39, 0.09, turn * 0.5), tower: color(0.30, 0.08, turn * 0.5), towerToo: color(0.34, 0.09, turn * 0.5), dark: color(0.40, 0.095, turn * 0.5), deep: color(0.20, 0.055, turn * 0.5) })
    }),

    // A trading terminal is dark at any hour.
    ticker: () => ({
      ground: color(0.155, 0.008), raised: color(0.225, 0.015), ink: color(0.96, 0.01), muted: color(0.70, 0.04), stroke: color(0.83, 0.16), grid: color(0.36, 0.02),
      haze: color(0.75, 0.16).replace(')', ' / 0.42)'), hazeEnd: color(0.75, 0.16).replace(')', ' / 0.02)'), up: 'oklch(0.80 0.18 150)', down: 'oklch(0.74 0.16 25)'
    }),

    arcade: () => ({
      night: dark,
      brick: color(dark ? 0.47 : 0.56, 0.16, turn * 0.25), lit: color(dark ? 0.58 : 0.68, 0.16, turn * 0.15), dim: color(dark ? 0.31 : 0.38, 0.11, turn * 0.4),
      cap: dark ? color(0.80, 0.15) : color(0.36, 0.14, turn * 0.4), edge: dark ? color(0.96, 0.05) : color(0.48, 0.16, turn * 0.3), shine: color(0.97, 0.02), deep: color(dark ? 0.14 : 0.25, 0.06, turn * 0.4), onDeep: color(0.97, 0.02), onDeepSoft: color(0.82, 0.06),
      coin: 'oklch(0.86 0.17 90)', coinEdge: 'oklch(0.62 0.14 65)', skin: 'oklch(0.86 0.07 65)', eye: 'oklch(0.20 0.02 280)', hat: dark ? color(0.97, 0.02) : 'oklch(0.20 0.02 280)', robe: at(0.62, 0.20, h + 165),
      ...(dark
        ? { ground: color(0.20, 0.055, turn * 0.4), raised: color(0.30, 0.08), ink: color(0.97, 0.03), muted: color(0.80, 0.08), echo: color(0.44, 0.15, turn * 0.25), speck: color(0.72, 0.06) }
        : { ground: color(0.89, 0.06), raised: color(0.83, 0.08), ink: color(0.24, 0.08, turn * 0.5), muted: color(0.37, 0.10, turn * 0.4), echo: color(0.985, 0.02), speck: color(0.965, 0.025) })
    })
  };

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

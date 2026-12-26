// Turns the saved accent into a full palette: a coloured ground, ink, and dot colours.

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

// old(a): dots by age, 0 (first) to 1 (latest). lit(a): highlighted dots.
// year(a): a band per year for the all-time view, ending in the highlight colour.
function paletteFor({ theme, hueShift = 0, depth = 100 }, dark) {
  const base = hexToOklch(THEMES[theme] || THEMES.amber);
  const h = (base.h + hueShift + 360) % 360;
  const k = (depth / 100) * Math.min(1, base.c / 0.13); // graphite stays grey
  const color = (l, c, dh = 0) => `oklch(${l.toFixed(3)} ${(c * k).toFixed(3)} ${((h + dh + 360) % 360).toFixed(1)})`;
  const shade = (100 - depth) / 1000; // depth also nudges the ground lighter or darker
  const cool = h > 110 && h < 265;
  const turn = cool ? 38 : -46; // seeds lean towards the neighbouring deeper hue
  const palette = dark
    ? {
        ground: color(0.24 + shade, 0.062), raised: color(0.32 + shade, 0.075), ink: color(0.96, 0.03), muted: color(0.80, 0.055),
        old: (a) => color(0.43 + 0.21 * a, 0.12 + 0.05 * a, turn * 0.8 * (1 - a)),
        lit: (a) => color(0.84 + 0.12 * a, 0.14 - 0.09 * a, cool ? -10 : 14)
      }
    : {
        ground: color((cool ? 0.80 : 0.81) + shade, cool ? 0.115 : 0.155), raised: color(0.87 + shade, 0.09),
        ink: color(0.23, 0.07, turn * 0.7), muted: color(0.37, 0.09, turn * 0.6),
        old: (a) => color(0.29 + 0.26 * a, 0.10 + 0.11 * a, turn * (1.05 - 0.25 * a)),
        lit: (a) => color(0.96 + 0.03 * a, 0.045 - 0.025 * a, cool ? -10 : 14)
      };
  palette.year = (a) => (a >= 1 ? palette.lit(0.6)
    : dark ? color(0.40 + 0.36 * a, 0.12 + 0.06 * a, turn * (1.3 - 1.3 * a))
      : color(0.27 + 0.40 * a, 0.10 + 0.13 * a, turn * (1.25 - 0.7 * a)));
  return palette;
}

// Shared by every page: storage, formatting, theme and fonts.
// Storage keys and value formats match 2.x, so existing data keeps working.

const $ = (id) => document.getElementById(id);
const DAY_MS = 24 * 60 * 60 * 1000;

const getStored = (keys) => chrome.storage.local.get(keys);
const setStored = (values) => chrome.storage.local.set(values);

// Counts are stored as strings, sometimes with separators ("1,234").
const toNumber = (count) => parseInt(String(count).replace(/[^\d]/g, ''), 10);
const formatCount = (n) => (Number.isFinite(n) ? n.toLocaleString() : '–');
const formatChange = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toLocaleString();

const byTime = (a, b) => a.timestamp - b.timestamp;
const pad2 = (n) => String(n).padStart(2, '0');

// Local calendar date and time. toISOString() would give the UTC date instead.
function localDate(timestamp) {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function localTime(timestamp) {
  const d = new Date(timestamp);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function relativeTime(timestamp) {
  if (!timestamp) return 'never';
  const minutes = Math.floor((Date.now() - timestamp) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

/* Theme */

const THEMES = {
  amber: '#f59e0b',
  azure: '#0ea5e9',
  emerald: '#059669',
  amethyst: '#8b5cf6',
  ruby: '#dc2626',
  graphite: '#475569',
  coral: '#f97316',
  indigo: '#4f46e5'
};

function hexToHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const diff = max - min;
  const l = (max + min) / 2;
  if (!diff) return [0, 0, l * 100];
  const s = diff / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === r) h = ((g - b) / diff + 6) % 6;
  else if (max === g) h = (b - r) / diff + 2;
  else h = (r - g) / diff + 4;
  return [h * 60, s * 100, l * 100];
}

function accentColor(theme, hueShift = 0, depth = 100) {
  let [h, s, l] = hexToHsl(THEMES[theme] || THEMES.amber);
  const d = depth / 100;
  h = (h + hueShift + 360) % 360;
  s = Math.min(100, s * d);
  l = d > 1 ? Math.max(10, l * (2 - d)) : Math.min(70, l * (2 - d));
  return `hsl(${h.toFixed(1)} ${s.toFixed(1)}% ${l.toFixed(1)}%)`;
}

function themeTuning(data) {
  const theme = THEMES[data.theme] ? data.theme : 'amber';
  const saved = (data.themeSettings || {})[theme];
  return {
    theme,
    hueShift: saved?.hueShift ?? data.themeHueShift ?? 0,
    depth: saved?.depth ?? data.themeDepth ?? 100
  };
}

/* Fonts */

const SYSTEM_FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
const FONTS = {
  main: {
    System: SYSTEM_FONT,
    Inter: "'Inter', 'SF Pro Display', system-ui, sans-serif",
    'DM Sans': "'DM Sans', sans-serif",
    'Work Sans': "'Work Sans', sans-serif",
    Poppins: "'Poppins', sans-serif",
    'Libre Baskerville': "'Libre Baskerville', 'Georgia', 'Times New Roman', serif",
    Merriweather: "'Merriweather', serif",
    'Crimson Text': "'Crimson Text', serif",
    'Playfair Display': "'Playfair Display', serif"
  },
  number: {
    System: SYSTEM_FONT,
    Nunito: "'Nunito', sans-serif",
    Montserrat: "'Montserrat', sans-serif",
    'Space Grotesk': "'Space Grotesk', sans-serif",
    'Plus Jakarta Sans': "'Plus Jakarta Sans', sans-serif",
    Lato: "'Lato', sans-serif",
    'Open Sans': "'Open Sans', sans-serif",
    'JetBrains Mono': "'JetBrains Mono', monospace",
    'Fira Code': "'Fira Code', monospace",
    'Source Code Pro': "'Source Code Pro', monospace"
  }
};

const fontName = (type, value) =>
  Object.keys(FONTS[type]).find((name) => FONTS[type][name] === value) || 'System';

// Loads only the chosen font. The system font needs no network request.
function loadFont(name) {
  const id = `font-${name.replace(/\s/g, '-')}`;
  if (name === 'System' || $(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${name.replace(/\s/g, '+')}:wght@400;700&display=swap`;
  document.head.append(link);
}

/* Apply saved appearance now, and again whenever it changes on any page */

const APPEARANCE_KEYS = ['theme', 'themeSettings', 'themeHueShift', 'themeDepth', 'mainFont', 'numberFont'];

async function applyAppearance() {
  const data = await getStored(APPEARANCE_KEYS);
  const { theme, hueShift, depth } = themeTuning(data);
  const style = document.documentElement.style;
  style.setProperty('--accent-base', accentColor(theme, hueShift, depth));
  for (const [type, key] of [['main', 'mainFont'], ['number', 'numberFont']]) {
    const name = fontName(type, data[key]);
    loadFont(name);
    style.setProperty(`--${type}-font`, FONTS[type][name]);
  }
}

applyAppearance();
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && APPEARANCE_KEYS.some((key) => key in changes)) applyAppearance();
});

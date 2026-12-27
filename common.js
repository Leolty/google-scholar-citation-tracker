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

/* Theme (colours come from palette.js) */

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

const APPEARANCE_KEYS = ['popupStyle', 'theme', 'themeSettings', 'themeHueShift', 'themeDepth', 'mainFont', 'numberFont'];

const darkMode = matchMedia('(prefers-color-scheme: dark)');
// What System means in styles with a typeface of their own.
const MONO = "ui-monospace, 'SF Mono', Menlo, Consolas, monospace";
const STYLE_FONTS = {
  journal: "Charter, 'Bitstream Charter', Cambria, Georgia, serif",
  arcade: MONO,
  ticker: MONO,
  milestones: "'Iowan Old Style', 'Palatino Linotype', Palatino, Constantia, Georgia, serif",
  versus: "'DIN Alternate', Bahnschrift, 'Helvetica Neue', Arial, sans-serif",
  beads: "'Avenir Next', 'Century Gothic', 'Segoe UI', sans-serif",
  levels: "'Helvetica Neue', Helvetica, Arial, sans-serif"
};
let appearance;

// Colours and fonts for a style, in the theme you picked.
function lookFor(style) {
  const font = (type) => {
    const name = fontName(type, appearance[`${type}Font`]);
    return (name === 'System' && STYLE_FONTS[style]) || FONTS[type][name];
  };
  return { ...paletteFor(appearance.tuning, darkMode.matches, style), mainFont: font('main'), numberFont: font('number') };
}
const currentPalette = () => lookFor(appearance.style);

// Dresses the page in a style.
function wear(style, palette) {
  const page = document.documentElement;
  page.dataset.style = style;
  page.toggleAttribute('data-painted', Boolean(palette.paint));
  for (const name of ['ground', 'raised', 'ink', 'muted', 'stroke', 'wash', 'deep', 'onDeep', 'onDeepSoft', 'up', 'down']) {
    page.style.setProperty(`--${name}`, palette[name] ?? '');
  }
}

function useAppearance(data) {
  appearance = { ...data, tuning: themeTuning(data), style: styleOf(data) };
  const style = document.documentElement.style;
  const palette = currentPalette();
  wear(appearance.style, palette);
  for (const type of ['main', 'number']) {
    loadFont(fontName(type, data[`${type}Font`]));
    style.setProperty(`--${type}-font`, palette[`${type}Font`]);
  }
  document.dispatchEvent(new Event('appearance'));
}

async function applyAppearance() {
  const data = await getStored(APPEARANCE_KEYS);
  localStorage.setItem('appearance', JSON.stringify(data));
  useAppearance(data);
}

// Storage is asynchronous, so start from the last known look to avoid a flash of the wrong colour.
useAppearance(JSON.parse(localStorage.getItem('appearance') || '{}'));
applyAppearance();
darkMode.addEventListener('change', () => useAppearance(appearance));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && APPEARANCE_KEYS.some((key) => key in changes)) applyAppearance();
});

/* Shared by the popup and settings */

// Accepts a bare ID or a full profile link.
function parseScholarId(input) {
  const text = input.trim();
  const id = text.match(/[?&]user=([^&#\s]+)/)?.[1] ?? text;
  return /^[\w-]+$/.test(id) ? id : '';
}

const toPoints = (history) =>
  history.map((e) => ({ t: e.timestamp, v: toNumber(e.count) })).filter((p) => Number.isFinite(p.v)).sort((a, b) => a.t - b.t);

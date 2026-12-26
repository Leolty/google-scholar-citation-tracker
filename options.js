function setStatus(message, kind = '') {
  $('status').textContent = message;
  $('status').className = kind;
}

function readScholarId() {
  const id = parseScholarId($('scholarId').value);
  if (!id) setStatus('Enter your Scholar profile link, or the ID after “user=” in it.', 'bad');
  return id;
}

$('profileForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const scholarId = readScholarId();
  if (!scholarId) return;
  const updateInterval = Number($('updateInterval').value);
  if (!Number.isInteger(updateInterval) || updateInterval < 5 || updateInterval > 1440) {
    setStatus('Choose a whole number of minutes from 5 to 1,440.', 'bad');
    return;
  }

  const before = await getStored(['scholarId', 'citationHistory']);
  await setStored({ scholarId, updateInterval });
  await chrome.alarms.create('periodicUpdate', { periodInMinutes: updateInterval });
  $('scholarId').value = scholarId;
  setStatus('Saved. Checking your profile…');

  const result = await chrome.runtime.sendMessage({ action: 'updateCitations' });
  if (!result?.success) {
    setStatus(`Saved, but the check failed: ${result?.error || 'unknown error'}`, 'bad');
    return;
  }
  const switched = before.scholarId && before.scholarId !== scholarId && before.citationHistory?.length;
  setStatus(`Saved. ${result.citations} citations.` +
    (switched ? ' Your history still includes entries from the previous profile.' : ''), 'good');
});

$('test').addEventListener('click', async () => {
  const scholarId = readScholarId();
  if (!scholarId) return;
  $('test').disabled = true;
  setStatus('Testing…');
  const result = await chrome.runtime.sendMessage({ action: 'testConnection', scholarId });
  $('test').disabled = false;
  if (result?.success) setStatus(`Connected. ${result.citations} citations.`, 'good');
  else setStatus(`Couldn’t connect: ${result?.error || 'unknown error'}`, 'bad');
});

/* Appearance: saved as soon as it changes */

let theme = 'amber';

function showTheme(data) {
  const tuning = themeTuning(data);
  theme = tuning.theme;
  for (const button of $('themes').children) {
    button.setAttribute('aria-pressed', String(button.dataset.theme === theme));
  }
  $('themeHue').value = tuning.hueShift;
  $('themeDepth').value = tuning.depth;
  $('hueValue').textContent = `${tuning.hueShift}°`;
  $('depthValue').textContent = `${tuning.depth}%`;
}

async function saveTheme(name, tuning) {
  const { themeSettings = {} } = await getStored(['themeSettings']);
  const { hueShift, depth } = tuning || themeSettings[name] || { hueShift: 0, depth: 100 };
  const data = {
    theme: name,
    themeSettings: { ...themeSettings, [name]: { hueShift, depth } },
    themeHueShift: hueShift,
    themeDepth: depth
  };
  await setStored(data);
  showTheme(data);
}

for (const name of Object.keys(THEMES)) {
  const button = document.createElement('button');
  button.dataset.theme = name;
  button.title = name[0].toUpperCase() + name.slice(1);
  button.setAttribute('aria-label', button.title);
  button.addEventListener('click', () => saveTheme(name));
  $('themes').append(button);
}

function paintSwatches() {
  for (const button of $('themes').children) {
    const palette = paletteFor({ theme: button.dataset.theme }, darkMode.matches);
    for (const [name, color] of [['g', palette.ground], ['o', palette.old(0.8)], ['l', palette.lit(0.5)]]) {
      button.style.setProperty(`--${name}`, color);
    }
  }
}

/* Styles: live previews of your own history, in your colour */

const PREVIEW = { w: 220, h: 200 };
let sample = null;

async function loadSample() {
  let points = toPoints((await getStored(['citationHistory'])).citationHistory || []);
  if (points.length < 2) {
    // Nothing recorded yet, so preview with a made-up history.
    points = Array.from({ length: 400 }, (_, i) => ({ t: Date.now() - (400 - i) * DAY_MS, v: Math.round(1240 * ((i + 40) / 440) ** 2 + 6 * Math.sin(i)) }));
  }
  const count = points.at(-1).v;
  sample = { points, count, goal: nextMilestone(count), range: '180', buckets: toBuckets(points, '180'), news: null };
  paintStyles();
}

for (const [name, { name: title, note }] of Object.entries(STYLES)) {
  const button = document.createElement('button');
  button.dataset.style = name;
  const canvas = document.createElement('canvas');
  canvas.width = PREVIEW.w * 2;
  canvas.height = PREVIEW.h * 2;
  const label = document.createElement('strong');
  label.textContent = title;
  const text = document.createElement('span');
  text.textContent = note;
  button.append(canvas, label, text);
  button.addEventListener('click', () => setStored({ popupStyle: name }));
  $('styles').append(button);
}

function paintStyles() {
  if (!sample) return;
  const { w, h } = PREVIEW;
  for (const button of $('styles').children) {
    const style = button.dataset.style;
    button.setAttribute('aria-pressed', String(style === appearance.style));
    const palette = lookFor(style);
    const ctx = button.firstElementChild.getContext('2d');
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.fillStyle = palette.ground;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    const number = (size, x, y, align = 'left', weight = 700) => {
      ctx.fillStyle = palette.ink;
      ctx.textAlign = align;
      ctx.font = `${weight} ${size}px ${palette.numberFont}`;
      ctx.fillText(formatCount(sample.count), x, y);
    };
    if (style === 'bloom') {
      // A sixth of the dots, so they stay visible at this size.
      const small = Object.fromEntries(['count', 'goal'].map((k) => [k, Math.ceil(sample[k] / Math.max(1, sample.goal / 500))]));
      const share = small.count / sample.count;
      const points = sample.points.map((p) => ({ ...p, v: p.v * share }));
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.translate(w - 180, h - 180);
      BloomScene.paint(ctx, 360, { ...small, points, range: '180', buckets: [{ from: sample.buckets[0].from * share }] }, palette, 88);
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      number(24, w / 2, h / 2 + 8, 'center');
    } else if (style === 'poster') {
      ctx.translate(8, 14);
      paintStyle(style, ctx, w - 16, h - 28, sample, palette);
    } else if (style === 'ridges') {
      paintStyle(style, ctx, w, h, { ...sample, range: '30', buckets: toBuckets(sample.points, '30') }, palette);
      number(32, 14, 42);
    } else if (style === 'journal') {
      number(38, w / 2, 46, 'center', 400);
      ctx.translate(14, 62);
      ctx.scale(0.6, 0.6);
      paintStyle(style, ctx, (w - 28) / 0.6, (h - 70) / 0.6, { ...sample, range: 'all' }, palette);
    } else {
      number(32, 16, 44);
      const top = style === 'simple' ? 70 : 62;
      ctx.translate(style === 'simple' ? 0 : 16, top);
      if (style === 'simple') paintStyle(style, ctx, w, h - top, { ...sample, range: 'all' }, palette);
      else {
        ctx.scale(0.54, 0.54);
        paintStyle(style, ctx, (w - 32) / 0.54, (h - top - 12) / 0.54, sample, palette);
      }
    }
    ctx.restore();
  }
}

document.addEventListener('appearance', () => { paintSwatches(); paintStyles(); });
document.fonts.addEventListener('loadingdone', paintStyles);
paintSwatches();
loadSample();

for (const id of ['themeHue', 'themeDepth']) {
  $(id).addEventListener('input', () =>
    saveTheme(theme, { hueShift: Number($('themeHue').value), depth: Number($('themeDepth').value) }));
}
$('resetColors').addEventListener('click', () => saveTheme(theme, { hueShift: 0, depth: 100 }));
$('randomColors').addEventListener('click', () => saveTheme(theme, {
  hueShift: Math.floor(Math.random() * 61) - 30,
  depth: Math.floor(Math.random() * 101) + 50
}));

for (const [type, key] of [['main', 'mainFont'], ['number', 'numberFont']]) {
  $(key).append(...Object.keys(FONTS[type]).map((name) => new Option(name)));
  $(key).addEventListener('change', () => setStored({ [key]: FONTS[type][$(key).value] }));
}

$('modes').addEventListener('change', (event) => setStored({ recordMode: event.target.value }));

getStored(['scholarId', 'updateInterval', 'recordMode', ...APPEARANCE_KEYS]).then((data) => {
  $('scholarId').value = data.scholarId || '';
  $('updateInterval').value = data.updateInterval || 30;
  $('mainFont').value = fontName('main', data.mainFont);
  $('numberFont').value = fontName('number', data.numberFont);
  document.querySelector(`[name=recordMode][value=${data.recordMode === 'all' ? 'all' : 'daily'}]`).checked = true;
  showTheme(data);
});

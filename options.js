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
    const palette = paletteFor({ theme: button.dataset.theme }, darkMode.matches, 'bloom');
    for (const [name, color] of [['g', palette.ground], ['o', palette.old(0.9)], ['l', palette.lit(1)]]) {
      button.style.setProperty(`--${name}`, color);
    }
  }
}

/* Styles: live previews of your own history, in your colour */

const PREVIEW = { w: 440, h: 460 };
let sample = null;

async function loadSample() {
  let points = toPoints((await getStored(['citationHistory'])).citationHistory || []);
  if (points.length < 2) {
    // Nothing recorded yet, so preview with a made-up history.
    points = Array.from({ length: 900 }, (_, i) => ({ t: Date.now() - (900 - i) * DAY_MS, v: Math.round(1240 * ((i + 40) / 940) ** 2 + 6 * Math.sin(i)) }));
  }
  sample = { points, count: points.at(-1).v, range: 'all' };
  paintStyles();
}

const groups = Object.fromEntries(Object.entries(KINDS).map(([kind, about]) => {
  const row = document.createElement('div');
  row.className = 'kind';
  const heading = document.createElement('h3');
  heading.textContent = kind;
  const text = document.createElement('p');
  text.textContent = about;
  const label = document.createElement('div');
  label.append(heading, text);
  const four = document.createElement('div');
  four.className = 'four';
  four.setAttribute('role', 'group');
  four.setAttribute('aria-label', `${kind} styles`);
  row.append(label, four);
  $('styles').append(row);
  return [kind, four];
}));

const cards = Object.entries(STYLES).map(([name, { name: title, note, kind }]) => {
  const button = document.createElement('button');
  button.dataset.style = name;
  const canvas = document.createElement('canvas');
  canvas.width = PREVIEW.w;
  canvas.height = PREVIEW.h;
  const label = document.createElement('strong');
  label.textContent = title;
  const text = document.createElement('span');
  text.textContent = note;
  button.append(canvas, label, text);
  button.addEventListener('click', () => setStored({ popupStyle: name }));
  groups[kind].append(button);
  return button;
});

// One card a frame, round and round until all are up to date, so the sliders never stutter.
let unpainted = 0;
let nextCard = 0;

function paintStyles() {
  if (!sample) return;
  for (const card of cards) card.setAttribute('aria-pressed', String(card.dataset.style === appearance.style));
  if (!unpainted) requestAnimationFrame(paintNext);
  unpainted = cards.length;
}

function paintNext() {
  const card = cards[nextCard];
  const { style } = card.dataset;
  paintCard(style, card.firstElementChild.getContext('2d'), PREVIEW.w, PREVIEW.h, sample, lookFor(style));
  nextCard = (nextCard + 1) % cards.length;
  unpainted--;
  if (unpainted) requestAnimationFrame(paintNext);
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

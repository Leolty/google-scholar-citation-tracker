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

// A live bloom of your own citations in the header, so every change shows straight away.
const preview = new Bloom($('preview'), { hole: 62 });
async function drawPreview() {
  const points = toPoints((await getStored(['citationHistory'])).citationHistory || []);
  const count = points.at(-1)?.v || 900;
  preview.layout(count, nextMilestone(count));
  preview.paint(currentPalette());
  preview.show({ front: count, lit: points.length ? countAt(points, Date.now() - 90 * DAY_MS) : 760 });
}
document.addEventListener('appearance', () => { paintSwatches(); preview.paint(currentPalette()); });
paintSwatches();
drawPreview();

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

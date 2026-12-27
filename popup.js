const STALE_MS = 30 * 60 * 1000;
const VISIT_GAP_MS = 30 * 60 * 1000; // reopening within this time counts as the same visit
const RANGES = ['10', '30', '180', 'all'];

let model = null;    // what every style draws from; see styles.js
let range = '10';
let scene = null;
let sceneStyle = '';
let lastUpdated = 0;

/* The number and the line under it */

// Shrinks the number when needed, so any count in any font fits.
function setCount(text, refit = false) {
  const el = $('count');
  const resized = refit || text.length !== el.textContent.length;
  el.textContent = text;
  if (!resized) return;
  el.style.fontSize = '';
  const room = sceneStyle === 'bloom' ? 136 : 200;
  if (el.offsetWidth > room) el.style.fontSize = `${Math.floor((parseFloat(getComputedStyle(el).fontSize) * room) / el.offsetWidth)}px`;
}

function setCaption(...lines) {
  $('caption').replaceChildren(...lines.map((line) => {
    const span = document.createElement('span');
    span.textContent = line;
    return span;
  }));
}

function sinceLabel(t) {
  const days = Math.round((startOfDay(Date.now()) - startOfDay(t)) / DAY_MS);
  if (days < 1) return 'since earlier today';
  if (days === 1) return 'since yesterday';
  if (days < 7) return `since ${new Date(t).toLocaleDateString(undefined, { weekday: 'long' })}`;
  return `since ${shortDate(t)}`;
}

function restingCaption() {
  const { news, count } = model;
  if (!news) return 'citations';
  const gained = count - news.base;
  if (gained < 0) return `${formatCount(-gained)} fewer ${sinceLabel(news.since)}`;
  const passed = nextMilestone(news.base);
  if (passed <= count) return `You passed ${formatCount(passed)}!`;
  return `${formatCount(gained)} new ${sinceLabel(news.since)}`;
}

// Says what you're pointing at, or how things stand with null.
function describe(focus) {
  if (!model) return;
  if (!focus) {
    setCount(formatCount(model.count));
    return setCaption(restingCaption());
  }
  setCount(focus.title ?? formatCount(focus.count));
  setCaption(...focus.lines);
}

/* Styles */

function showStyle() {
  if (scene && sceneStyle === appearance.style) return;
  sceneStyle = appearance.style;
  scene = new SCENES[sceneStyle]($('scene'), {
    onFocus: describe,
    onCount: (shown) => setCount(formatCount(shown))
  });
  const label = `Switch style (now ${STYLES[sceneStyle].name})`;
  $('style').title = label;
  $('style').setAttribute('aria-label', label);
  setCount($('count').textContent, true);
}

function drawScene(options) {
  if (model) scene.update(model, currentPalette(), options);
}

// Built when first opened, so it costs nothing until then. The pictures follow your colours, one a frame.
let tileLook = '';

function openStyleMenu() {
  const menu = $('styleMenu');
  if (!menu.childElementCount) {
    for (const kind of Object.keys(KINDS)) {
      const group = document.createElement('div');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', kind);
      const heading = document.createElement('p');
      heading.textContent = kind;
      group.append(heading, ...Object.keys(STYLES).filter((style) => STYLES[style].kind === kind).map((style) => {
        const button = document.createElement('button');
        button.dataset.pick = style;
        button.title = STYLES[style].note;
        button.append(document.createElement('canvas'), STYLES[style].name);
        return button;
      }));
      menu.append(group);
    }
  }
  const buttons = [...menu.querySelectorAll('button')];
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.pick === sceneStyle));
  const look = JSON.stringify([appearance.tuning, darkMode.matches]);
  if (look === tileLook) return;
  tileLook = look;
  const next = (i) => {
    if (look !== tileLook || !buttons[i]) return;
    const style = buttons[i].dataset.pick;
    paintMini(style, buttons[i].firstElementChild, lookFor(style));
    // Charts are quick enough to draw together.
    if (MINI_CHARTS[style]) next(i + 1); else requestAnimationFrame(() => next(i + 1));
  };
  next(0);
}

function showUpdated() {
  $('updated').textContent = lastUpdated ? `Updated ${relativeTime(lastUpdated)}` : 'Refresh';
}

/* Figures */

function renderFacts() {
  const { points, count, goal } = model;
  for (const button of $('ranges').children) {
    button.setAttribute('aria-pressed', String(button.dataset.days === range));
    renderQuote(button);
  }
  const start = rangeStart(points, range);
  const { gain } = gainIn(points, start, Date.now() + 1);
  const perDay = gain / Math.max(1, (Date.now() - Math.max(start, points[0].t)) / DAY_MS);
  const rate = perDay >= 0.1 ? `${perDay.toFixed(1)} a day` : '';
  const { doubled, before, steady } = trendOf(points, range);
  const all = range === 'all';
  const doubledOn = doubled && (Date.now() - doubled < 300 * DAY_MS ? shortDate : inMonth)(doubled);

  // Not just how many, but whether that's more than usual.
  const compared = steady ? 'a steady pace' : before < 0 || gain < 0 ? `after ${formatChange(before) || 0} before` : `${gain > before ? 'up' : 'down'} from ${formatCount(before)}`;
  $('change').textContent = gain ? formatChange(gain) : 'No change';
  $('changeNote').textContent = all
    ? doubled ? `in all, doubled since ${doubledOn}` : ['since you started', rate].filter(Boolean).join(', ')
    : [`in ${range} days`, before === undefined ? rate : compared].filter(Boolean).join(', ');
  $('changeNote').title = before === undefined ? '' : `${formatChange(before) || 0} in the ${range} days before`;

  const pace = pacePerDay(points);
  const wait = (goal - count) / pace;
  const when = Date.now() + wait * DAY_MS;
  $('goal').textContent = formatCount(goal);
  $('goalNote').textContent = pace > 0 && wait < 3650
    ? `around ${wait < 300 ? shortDate(when) : inMonth(when)}`
    : `${formatCount(goal - count)} to go`;

  // The journal says the same in a sentence.
  const period = all ? 'since tracking began' : `in the past ${range} days`;
  const change = gain > 0 ? `${formatCount(gain)} of them ${period}` + (!(before >= 0) ? '' : `, against ${formatCount(before)} in the ${range} before`)
    : gain < 0 ? `${formatCount(-gain)} fewer than ${all ? 'when tracking began' : `${range} days ago`}` : `with no change ${period}`;
  const growth = doubled ? ` The count has doubled since ${doubledOn}.` : '';
  const ahead = pace > 0 && wait < 3650
    ? `At this pace it reaches ${formatCount(goal)} ${$('goalNote').textContent}.`
    : `The next milestone, ${formatCount(goal)}, is ${formatCount(goal - count)} away.`;
  $('abstract').lastChild.textContent = ` This work has been cited ${formatCount(count)} times, ${change}.${growth} ${ahead}`;
}

// The ticker shows every range at once: its gain, and how that compares with the one before.
function renderQuote(button) {
  const { points } = model;
  const { days } = button.dataset;
  const { gain } = gainIn(points, rangeStart(points, days), Date.now() + 1);
  const { doubled, before, steady } = trendOf(points, days);
  const months = Math.round((Date.now() - doubled) / (30.4 * DAY_MS));
  const change = before > 0 ? Math.round((gain / before - 1) * 100) : null;
  const [amount, compared] = button.querySelectorAll('small');
  amount.textContent = formatChange(gain);
  compared.className = !change || steady ? '' : change > 0 ? 'up' : 'down';
  compared.textContent = doubled ? `2× in ${months > 1 ? `${months} mo` : 'weeks'}` : change === null ? '–' : `${change > 0 ? '▲' : change < 0 ? '▼' : ''} ${Math.abs(change)}%`;
}

function showError(message) {
  $('error').textContent = message || '';
  $('error').hidden = !message;
}

/* Loading and refreshing */

async function readNews(seen, count) {
  const now = Date.now();
  const sameVisit = seen && now - seen.at < VISIT_GAP_MS;
  const base = sameVisit ? seen.base : seen?.count;
  const since = sameVisit ? seen.since : seen?.at;
  await setStored({ lastSeen: { count, at: now, base: base ?? count, since: since ?? now } });
  return Number.isFinite(base) && base !== count ? { base, since } : null;
}

// Before the first count: a painting of what's to come, whatever style is chosen.
function showPromise() {
  const palette = lookFor('garden');
  wear('garden', palette);
  const points = Array.from({ length: 60 }, (_, i) => ({ t: startOfDay(Date.now(), i - 59), v: Math.round(4 + 0.05 * i ** 2.1 + 9 * Math.sin(i / 5)) }));
  scene ??= new GardenScene($('scene'), { onFocus() {}, onCount() {} });
  scene.canvas.inert = true;
  scene.update({ points, range: 'all', count: points.at(-1).v, bare: true }, palette, { intro: true });
  setCaption('waiting for your first update');
}

async function render() {
  const data = await getStored([
    'scholarId', 'citations', 'lastUpdated', 'lastError', 'lastErrorTime', 'citationHistory', 'preferredTimeRange', 'lastSeen',
    ...APPEARANCE_KEYS
  ]);
  const points = toPoints(data.citationHistory || []);
  const saved = toNumber(data.citations ?? '');
  const total = Number.isFinite(saved) ? saved : points.at(-1)?.v;
  // The newest count may not be in the history yet, because "once a day" keeps the first one.
  if (Number.isFinite(total) && total !== points.at(-1)?.v) {
    points.push({ t: Math.max(data.lastUpdated || 0, (points.at(-1)?.t || 0) + 1), v: total });
  }
  if (RANGES.includes(data.preferredTimeRange)) range = data.preferredTimeRange;

  const empty = !points.length;
  const needsSetup = !data.scholarId && empty;
  $('setup').hidden = !needsSetup;
  for (const id of ['facts', 'ranges', 'save', 'style']) $(id).hidden = empty;
  for (const id of ['refresh', 'profile']) $(id).style.visibility = data.scholarId ? '' : 'hidden';
  $('readout').hidden = needsSetup;
  lastUpdated = data.lastUpdated;
  showUpdated();
  showError(data.lastErrorTime > (data.lastUpdated || 0) ? `Last update failed: ${data.lastError}` : '');

  document.documentElement.toggleAttribute('data-empty', empty);
  if (empty) {
    showPromise();
    return data;
  }

  const first = !model;
  const before = model?.count;
  const news = await readNews(data.lastSeen, total);
  model = { points, count: total, goal: nextMilestone(total), range, news, base: news?.base ?? total };
  if (first) {
    scene = null;
    useAppearance(data);
  }
  showStyle();
  renderFacts();
  describe(null);
  drawScene({ intro: first, from: first ? model.base : before });
  return data;
}

async function refresh() {
  const icon = $('refresh').firstElementChild;
  $('refresh').disabled = true;
  icon.classList.add('spin');
  $('updated').textContent = 'Checking…';
  try {
    const response = await chrome.runtime.sendMessage({ action: 'updateCitations' });
    await render();
    if (!response?.success) showError(`Update failed: ${response?.error || 'unknown error'}`);
  } catch (error) {
    showError(`Update failed: ${error.message}`);
  }
  $('refresh').disabled = false;
  icon.classList.remove('spin');
}

/* Save as a picture: 1200 × 1200, in the current style */

function savePicture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1200;
  paintCard(sceneStyle, canvas.getContext('2d'), 1200, 1200, { ...model, base: model.count }, currentPalette());
  canvas.toBlob((blob) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${model.count}-citations-${localDate(Date.now())}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
}

/* Events */

$('ranges').addEventListener('click', (event) => {
  const days = event.target.closest('button')?.dataset.days;
  if (!days) return;
  range = days;
  setStored({ preferredTimeRange: days });
  model = { ...model, range };
  renderFacts();
  describe(null);
  drawScene();
});
$('setup').addEventListener('submit', async (event) => {
  event.preventDefault();
  const scholarId = parseScholarId($('setupId').value);
  if (!scholarId) return showError('That doesn’t look like a profile link. It should contain “user=” and your ID.');
  await setStored({ scholarId });
  $('setup').hidden = true;
  await refresh();
});
document.addEventListener('appearance', () => {
  if (!model) return;
  const switched = sceneStyle !== appearance.style;
  showStyle();
  describe(null);
  drawScene({ intro: switched });
});
// Web fonts arrive late; measure and draw again once they do.
document.fonts.addEventListener('loadingdone', () => {
  setCount($('count').textContent, true);
  drawScene();
});
$('refresh').addEventListener('click', refresh);
$('styleMenu').addEventListener('beforetoggle', ({ newState }) => { if (newState === 'open') openStyleMenu(); });
$('styleMenu').addEventListener('click', ({ target }) => {
  const popupStyle = target.closest('button')?.dataset.pick;
  if (!popupStyle) return;
  setStored({ popupStyle });
  $('styleMenu').hidePopover();
});
$('save').addEventListener('click', savePicture);
$('settings').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('history').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('history.html') }));
$('profile').addEventListener('click', async () => {
  const { scholarId } = await getStored(['scholarId']);
  chrome.tabs.create({ url: `https://scholar.google.com/citations?user=${encodeURIComponent(scholarId)}` });
});

render().then((data) => {
  if (data.scholarId && Date.now() - (data.lastUpdated || 0) > STALE_MS) refresh();
});

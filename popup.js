const STALE_MS = 30 * 60 * 1000;
const VISIT_GAP_MS = 30 * 60 * 1000; // reopening within this time counts as the same visit
const RANGES = { 10: 'in 10 days', 30: 'in 30 days', 180: 'in 180 days', all: 'since you started' };

let model = null;    // what every style draws from; see styles.js
let range = '10';
let scene = null;
let sceneStyle = '';
let focused = false; // the number is describing something you point at
let counting = 0;
let lastUpdated = 0;
let naming = 0;

const shortDate = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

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

function countUp(from, to) {
  cancelAnimationFrame(counting);
  if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) return setCount(formatCount(to));
  const start = performance.now();
  const step = (now) => {
    const progress = easeOut((now - start) / 900);
    if (!focused) setCount(formatCount(Math.round(from + (to - from) * progress)));
    if (progress < 1) counting = requestAnimationFrame(step);
  };
  counting = requestAnimationFrame(step);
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

function rest() {
  focused = false;
  $('bars').classList.remove('scrubbing');
  $('bars').setAttribute('aria-valuenow', model.buckets.length);
  $('bars').setAttribute('aria-valuetext', 'Today');
  setCaption(restingCaption());
  if (sceneStyle !== 'bloom') setCount(formatCount(model.count)); // the bloom counts by itself
}

function describe(focus) {
  if (!model) return;
  if (!focus) return rest();
  focused = true;
  setCount(focus.title ?? formatCount(focus.count));
  setCaption(...focus.lines);
  if (sceneStyle === 'bloom') markBar(model.buckets.findIndex((b) => focus.t >= b.start && focus.t < b.end));
}

/* Styles */

function showStyle() {
  if (scene && sceneStyle === appearance.style) return;
  sceneStyle = appearance.style;
  focused = false;
  cancelAnimationFrame(counting);
  $('scene').className = '';
  scene = new SCENES[sceneStyle]($('scene'), {
    onFocus: describe,
    onCount: (shown) => { if (model) setCount(formatCount(shown)); }
  });
  const label = `Switch style (now ${STYLES[sceneStyle].name})`;
  $('style').title = label;
  $('style').setAttribute('aria-label', label);
  setCount($('count').textContent, true);
}

function drawScene(options) {
  if (!model) return;
  scene.update(model, currentPalette(), options);
  if (sceneStyle === 'bloom') renderBars();
}

async function nextStyle() {
  const names = Object.keys(STYLES);
  const popupStyle = names[(names.indexOf(sceneStyle) + 1) % names.length];
  await setStored({ popupStyle });
  // Say its name for a moment.
  if ($('refresh').disabled) return;
  $('updated').textContent = STYLES[popupStyle].name;
  clearTimeout(naming);
  naming = setTimeout(() => { if (!$('refresh').disabled) showUpdated(); }, 1500);
}

function showUpdated() {
  $('updated').textContent = lastUpdated ? `Updated ${relativeTime(lastUpdated)}` : 'Refresh';
}

/* Bars under the bloom: gains over time, and a way to rewind it */

function markBar(index) {
  $('bars').classList.toggle('scrubbing', index >= 0);
  [...$('bars').children].forEach((bar, i) => bar.classList.toggle('now', i === index));
}

function bucketLabel({ start, end }) {
  const days = Math.round((end - start) / DAY_MS);
  if (days <= 1) return shortDate(start);
  return days > 7 ? inMonth(start) : `week to ${shortDate(end - 1)}`;
}

function scrubTo(index) {
  const bucket = model.buckets[index];
  if (!bucket) return;
  focused = true;
  markBar(index);
  $('bars').setAttribute('aria-valuenow', index + 1);
  $('bars').setAttribute('aria-valuetext', `${bucketLabel(bucket)}: ${formatCount(bucket.to)} citations, ${gainText(bucket.gain)}`);
  setCaption(bucketLabel(bucket), gainText(bucket.gain));
  scene.rewind(bucket);
}

function letGo() {
  if (!model) return;
  scene.rewind?.(null);
  rest();
}

function barAt(event) {
  const box = $('bars').getBoundingClientRect();
  const index = Math.floor(((event.clientX - box.left) / box.width) * model.buckets.length);
  return Math.max(0, Math.min(model.buckets.length - 1, index));
}

function renderBars() {
  const { bands } = scene.bloom;
  const most = Math.max(1, ...model.buckets.map((b) => Math.abs(b.gain)));
  $('bars').replaceChildren(...model.buckets.map((bucket, i) => {
    const bar = document.createElement('i');
    bar.style.height = `${Math.max(3, (Math.abs(bucket.gain) / most) * 62)}px`;
    bar.style.setProperty('--i', i);
    // For all time, bars and dots share a colour per year.
    const band = bands.findLast((b) => b.year <= new Date(bucket.start).getFullYear()) || bands[0];
    if (range === 'all') bar.style.setProperty('--c', band.color);
    bar.className = bucket.gain < 0 ? 'down' : bucket.gain ? '' : 'none';
    return bar;
  }));
  $('bars').setAttribute('aria-valuemax', model.buckets.length);
}

/* Figures */

function renderFacts() {
  const { points, buckets, count, goal } = model;
  for (const button of $('ranges').children) {
    button.setAttribute('aria-pressed', String(button.dataset.days === range));
  }
  const gained = buckets.reduce((sum, b) => sum + b.gain, 0);
  const days = Math.min(range === 'all' ? Infinity : Number(range), (Date.now() - points[0].t) / DAY_MS);
  const perDay = gained / Math.max(1, days);
  $('change').textContent = gained ? formatChange(gained) : 'No change';
  $('changeNote').textContent = RANGES[range] + (perDay >= 0.1 ? `, ${perDay.toFixed(1)} a day` : '');

  const pace = pacePerDay(points);
  const wait = (goal - count) / pace;
  const when = Date.now() + wait * DAY_MS;
  $('goal').textContent = formatCount(goal);
  $('goalNote').textContent = pace > 0 && wait < 3650
    ? `around ${wait < 300 ? shortDate(when) : inMonth(when)}`
    : `${formatCount(goal - count)} to go`;

  // The journal says the same in a sentence.
  const period = range === 'all' ? 'since tracking began' : `in the past ${range} days`;
  const change = gained > 0 ? `${formatCount(gained)} of them ${period}` + (perDay >= 0.1 ? ` (${perDay.toFixed(1)} a day)` : '')
    : gained < 0 ? `${formatCount(-gained)} fewer than ${range === 'all' ? 'when tracking began' : `${range} days ago`}` : `with no change ${period}`;
  const ahead = pace > 0 && wait < 3650
    ? `At this pace the count reaches ${formatCount(goal)} ${$('goalNote').textContent}.`
    : `The next milestone, ${formatCount(goal)}, is ${formatCount(goal - count)} away.`;
  $('abstract').lastChild.textContent = ` This work has been cited ${formatCount(count)} times, ${change}. ${ahead}`;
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

async function render() {
  const data = await getStored([
    'scholarId', 'citations', 'lastUpdated', 'lastError', 'lastErrorTime', 'citationHistory', 'preferredTimeRange', 'lastSeen',
    ...APPEARANCE_KEYS
  ]);
  const points = toPoints(data.citationHistory || []);
  const total = toNumber(data.citations ?? points.at(-1)?.v);
  // The newest count may not be in the history yet, because "once a day" keeps the first one.
  if (Number.isFinite(total) && total !== points.at(-1)?.v) {
    points.push({ t: Math.max(data.lastUpdated || 0, (points.at(-1)?.t || 0) + 1), v: total });
  }
  if (RANGES[data.preferredTimeRange]) range = data.preferredTimeRange;

  const empty = !points.length;
  const needsSetup = !data.scholarId && empty;
  $('setup').hidden = !needsSetup;
  for (const id of ['facts', 'bars', 'ranges', 'save', 'style']) $(id).hidden = empty;
  for (const id of ['refresh', 'profile']) $(id).style.visibility = data.scholarId ? '' : 'hidden';
  $('readout').hidden = needsSetup;
  lastUpdated = data.lastUpdated;
  showUpdated();
  showError(data.lastErrorTime > (data.lastUpdated || 0) ? `Last update failed: ${data.lastError}` : '');

  if (empty) {
    // An empty bloom, waiting for its first dots, whatever style comes next.
    document.documentElement.dataset.style = 'bloom';
    scene ??= new BloomScene($('scene'), { onFocus() {}, onCount() {} });
    scene.bloom.layout(0, 700);
    scene.bloom.paint(lookFor('bloom'));
    setCaption('waiting for your first update');
    return data;
  }

  const first = !model;
  const before = model?.count;
  const news = await readNews(data.lastSeen, total);
  model = { points, count: total, goal: nextMilestone(total), range, buckets: toBuckets(points, range), news };
  if (first) {
    if (scene) { scene = null; useAppearance(appearance); } // leaving the empty bloom
    else useAppearance(data);
  }
  showStyle();
  renderFacts();
  rest();
  drawScene({ intro: first });
  if (sceneStyle !== 'bloom') countUp(first ? news?.base ?? total : before, total);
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
  const palette = currentPalette();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1200;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = palette.ground;
  ctx.fillRect(0, 0, 1200, 1200);

  const write = (text, x, y, font, color, align = 'left') => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  };
  const place = (x, y, w, h, scale) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    paintStyle(sceneStyle, ctx, w / scale, h / scale, model, palette);
    ctx.restore();
  };
  const text = formatCount(model.count);
  const big = (size) => `700 ${size}px ${palette.numberFont}`;
  const small = `42px ${palette.mainFont}`;

  if (sceneStyle === 'bloom') {
    ctx.translate(60, 60);
    BloomScene.paint(ctx, 1080, model, palette, 240);
    ctx.translate(-60, -60);
    write(text, 600, 632, big(text.length > 6 ? 118 : 150), palette.ink, 'center');
    write('citations', 600, 696, small, palette.muted, 'center');
  } else if (sceneStyle === 'poster') {
    place(50, 60, 1100, 960, 3);
    write('citations', 90, 1120, `700 56px ${palette.mainFont}`, palette.ink);
  } else if (sceneStyle === 'journal') {
    write(text, 600, 220, `400 180px ${palette.numberFont}`, palette.ink, 'center');
    write('citations', 600, 290, `italic ${small}`, palette.muted, 'center');
    place(80, 360, 1040, 770, 2.9);
  } else {
    if (sceneStyle === 'ridges') place(0, 250, 1200, 950, 3.1);
    else place(90, 330, 1020, 800, 2.93);
    write(text, 88, 210, big(170), palette.ink);
    write('citations', 96, 270, small, palette.muted);
  }

  canvas.toBlob((blob) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${model.count}-citations-${localDate(Date.now())}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
}

/* Events */

$('bars').addEventListener('pointermove', (event) => scrubTo(barAt(event)));
$('bars').addEventListener('pointerleave', letGo);
$('bars').addEventListener('blur', letGo);
$('bars').addEventListener('keydown', (event) => {
  const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -Infinity, End: Infinity }[event.key];
  if (!step) return;
  event.preventDefault();
  const at = Number($('bars').getAttribute('aria-valuenow')) - 1;
  scrubTo(Math.max(0, Math.min(model.buckets.length - 1, at + step)));
});
$('ranges').addEventListener('click', (event) => {
  const days = event.target.dataset.days;
  if (!days) return;
  range = days;
  setStored({ preferredTimeRange: days });
  model = { ...model, range, buckets: toBuckets(model.points, range) };
  renderFacts();
  rest();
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
  rest();
  drawScene({ intro: switched });
});
// Web fonts arrive late; measure and draw again once they do.
document.fonts.addEventListener('loadingdone', () => {
  setCount($('count').textContent, true);
  if (sceneStyle !== 'bloom') drawScene();
});
$('refresh').addEventListener('click', refresh);
$('style').addEventListener('click', nextStyle);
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

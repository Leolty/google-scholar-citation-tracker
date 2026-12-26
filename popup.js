const STALE_MS = 30 * 60 * 1000;
const VISIT_GAP_MS = 30 * 60 * 1000; // reopening within this time counts as the same visit
const RANGES = { 10: 'in 10 days', 30: 'in 30 days', 180: 'in 180 days', all: 'since you started' };

let points = [];
let count = 0;
let buckets = [];
let range = '10';
let news = null;     // { base, since } when the count moved since your last visit
let hovering = false; // the centre is describing a dot or a bar
let opened = false;

const shortDate = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const fullDate = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const monthDate = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });

const bloom = new Bloom($('bloom'), {
  onHover: describeDot,
  onFrame: (shown) => { if (!hovering || hovering === 'bar') setCount(formatCount(shown)); }
});

// Shrinks the number when needed, so any count in any font fits inside the bloom.
function setCount(text, refit = false) {
  const el = $('count');
  const resized = refit || text.length !== el.textContent.length;
  el.textContent = text;
  if (!resized) return;
  el.style.fontSize = '';
  if (el.offsetWidth > 136) el.style.fontSize = `${Math.floor((50 * 136) / el.offsetWidth)}px`;
}
document.fonts.addEventListener('loadingdone', () => setCount($('count').textContent, true));

function showError(message) {
  $('error').textContent = message || '';
  $('error').hidden = !message;
}

/* The centre: total at rest, or whatever you point at */

function sinceLabel(t) {
  const days = Math.round((startOfDay(Date.now()) - startOfDay(t)) / DAY_MS);
  if (days < 1) return 'since earlier today';
  if (days === 1) return 'since yesterday';
  if (days < 7) return `since ${new Date(t).toLocaleDateString(undefined, { weekday: 'long' })}`;
  return `since ${shortDate(t)}`;
}

function restingCaption() {
  if (!news) return 'citations';
  const gained = count - news.base;
  if (gained < 0) return `${formatCount(-gained)} fewer ${sinceLabel(news.since)}`;
  const passed = nextMilestone(news.base);
  if (passed <= count) return `You passed ${formatCount(passed)}!`;
  return `${formatCount(gained)} new ${sinceLabel(news.since)}`;
}

function rest(options = {}) {
  hovering = false;
  $('bars').classList.remove('scrubbing');
  $('bars').setAttribute('aria-valuenow', buckets.length);
  $('bars').setAttribute('aria-valuetext', 'Today');
  $('caption').textContent = restingCaption();
  bloom.show({ front: count, lit: range === 'all' ? count : buckets[0]?.from ?? 0, bands: range === 'all', ...options });
}

function paintBloom(target = bloom) {
  const palette = currentPalette();
  const bands = yearBands(points);
  target.bands = bands.map((b, i) => ({ ...b, color: palette.year(bands.length > 1 ? i / (bands.length - 1) : 1) }));
  target.paint(palette);
}

function describeDot(n) {
  if (!points.length) return;
  if (n === null) {
    if (hovering === 'dot') rest();
    return;
  }
  const arrival = arrivalOf(points, n);
  if (!arrival) return;
  hovering = 'dot';
  setCount(`#${formatCount(n)}`);
  $('caption').textContent = arrival.exact ? `arrived ${fullDate(arrival.t)}` : `by ${monthDate(arrival.t)}`;
  markBar(buckets.findIndex((b) => arrival.t >= b.start && arrival.t < b.end));
}

/* The bars: gains over time, and a way to rewind the flower */

function markBar(index) {
  $('bars').classList.toggle('scrubbing', index >= 0);
  [...$('bars').children].forEach((bar, i) => bar.classList.toggle('now', i === index));
}

function bucketLabel({ start, end }) {
  const days = Math.round((end - start) / DAY_MS);
  if (days <= 1) return shortDate(start);
  return days > 7 ? monthDate(start) : `week to ${shortDate(end - 1)}`;
}

function scrubTo(index) {
  const bucket = buckets[index];
  if (!bucket) return;
  hovering = 'bar';
  markBar(index);
  $('bars').setAttribute('aria-valuenow', index + 1);
  const gain = bucket.gain ? formatChange(bucket.gain) : 'no change';
  $('bars').setAttribute('aria-valuetext', `${bucketLabel(bucket)}: ${formatCount(bucket.to)} citations, ${gain}`);
  $('caption').replaceChildren(bucketLabel(bucket), document.createElement('br'), gain);
  bloom.show({ front: bucket.to, lit: bucket.from, rate: 90 });
}

function barAt(event) {
  const box = $('bars').getBoundingClientRect();
  const index = Math.floor(((event.clientX - box.left) / box.width) * buckets.length);
  return Math.max(0, Math.min(buckets.length - 1, index));
}

const bandFor = (t) => bloom.bands.findLast((b) => b.year <= new Date(t).getFullYear()) || bloom.bands[0];

function renderBars() {
  const most = Math.max(1, ...buckets.map((b) => Math.abs(b.gain)));
  $('bars').replaceChildren(...buckets.map((bucket, i) => {
    const bar = document.createElement('i');
    bar.style.height = `${Math.max(3, (Math.abs(bucket.gain) / most) * 62)}px`;
    bar.style.setProperty('--i', i);
    // For all time, bars and dots share a colour per year.
    if (range === 'all') bar.style.setProperty('--c', bandFor(bucket.start).color);
    bar.className = bucket.gain < 0 ? 'down' : bucket.gain ? '' : 'none';
    return bar;
  }));
  $('bars').setAttribute('aria-valuemax', buckets.length);
}

function renderRange() {
  for (const button of $('ranges').children) {
    button.setAttribute('aria-pressed', String(button.dataset.days === range));
  }
  buckets = toBuckets(points, range);
  const gained = buckets.reduce((sum, b) => sum + b.gain, 0);
  const days = Math.min(range === 'all' ? Infinity : Number(range), (Date.now() - points[0].t) / DAY_MS);
  const perDay = gained / Math.max(1, days);
  $('change').textContent = gained ? formatChange(gained) : 'No change';
  $('changeNote').textContent = RANGES[range] + (perDay >= 0.1 ? `, ${perDay.toFixed(1)} a day` : '');
  renderBars();
}

function renderGoal(goal) {
  const pace = pacePerDay(points);
  const days = (goal - count) / pace;
  $('goal').textContent = formatCount(goal);
  if (pace > 0 && days < 3650) {
    const when = Date.now() + days * DAY_MS;
    $('goalNote').textContent = `around ${days < 300 ? shortDate(when) : monthDate(when)}`;
  } else {
    $('goalNote').textContent = `${formatCount(goal - count)} to go`;
  }
}

/* Loading and refreshing */

async function readNews(data) {
  const now = Date.now();
  const seen = data.lastSeen;
  const sameVisit = seen && now - seen.at < VISIT_GAP_MS;
  const base = sameVisit ? seen.base : seen?.count;
  const since = sameVisit ? seen.since : seen?.at;
  news = Number.isFinite(base) && base !== count ? { base, since } : null;
  await setStored({ lastSeen: { count, at: now, base: base ?? count, since: since ?? now } });
}

async function render() {
  const data = await getStored([
    'scholarId', 'citations', 'lastUpdated', 'lastError', 'lastErrorTime', 'citationHistory', 'preferredTimeRange', 'lastSeen'
  ]);
  points = toPoints(data.citationHistory || []);
  const total = toNumber(data.citations ?? points.at(-1)?.v);
  // The newest count may not be in the history yet, because "once a day" keeps the first one.
  if (Number.isFinite(total) && total !== points.at(-1)?.v) {
    points.push({ t: Math.max(data.lastUpdated || 0, (points.at(-1)?.t || 0) + 1), v: total });
  }
  if (RANGES[data.preferredTimeRange]) range = data.preferredTimeRange;

  const empty = !points.length;
  const needsSetup = !data.scholarId && empty;
  $('setup').hidden = !needsSetup;
  $('stats').hidden = empty;
  for (const id of ['refresh', 'profile']) $(id).style.visibility = data.scholarId ? '' : 'hidden';
  $('save').hidden = empty;
  $('readout').hidden = needsSetup;
  $('updated').textContent = data.lastUpdated ? `Updated ${relativeTime(data.lastUpdated)}` : 'Refresh';
  showError(data.lastErrorTime > (data.lastUpdated || 0) ? `Last update failed: ${data.lastError}` : '');

  if (empty) {
    bloom.layout(0, 700);
    bloom.paint(currentPalette());
    $('caption').textContent = needsSetup ? '' : 'waiting for your first update';
    return data;
  }

  const changed = count !== total;
  count = total;
  await readNews(data);
  const goal = nextMilestone(count);
  bloom.layout(count, goal);
  paintBloom();
  const each = bloom.per === 1 ? 'one dot each' : `one dot for every ${bloom.per}`;
  $('bloom').title = bloom.per === 1 ? '' : `Each dot is ${bloom.per} citations`;
  $('bloom').setAttribute('aria-label', `${formatCount(count)} citations, ${each}. ${formatCount(goal - count)} to go until ${formatCount(goal)}.`);
  renderRange();
  renderGoal(goal);

  if (!opened && !bloom.still && news && count > news.base) {
    // Bloom to where you left off, then let the new ones arrive.
    opened = true;
    rest({ front: news.base });
    setTimeout(() => {
      if (!hovering) rest({ rate: 380 });
      bloom.ripple();
      if (nextMilestone(news.base) <= count) [260, 520].forEach((ms) => setTimeout(() => bloom.ripple(), ms));
    }, 800);
  } else if (!hovering || changed) {
    rest();
    if (opened && changed) bloom.ripple();
  }
  opened = true;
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

/* Save as a picture */

function savePicture() {
  const palette = currentPalette();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1200;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = palette.ground;
  ctx.fillRect(0, 0, 1200, 1200);

  const flower = document.createElement('canvas');
  const copy = new Bloom(flower, { hole: 240 });
  copy.still = true;
  copy.layout(count, nextMilestone(count), 1080, 1);
  paintBloom(copy);
  copy.show({ front: count, lit: range === 'all' ? count : buckets[0].from, bands: range === 'all' });
  copy.draw(0, () => 1);
  ctx.drawImage(flower, 60, 60);

  const style = getComputedStyle(document.documentElement);
  const text = formatCount(count);
  ctx.textAlign = 'center';
  ctx.fillStyle = palette.ink;
  ctx.font = `700 ${text.length > 6 ? 118 : 150}px ${style.getPropertyValue('--number-font')}`;
  ctx.fillText(text, 600, 632);
  ctx.fillStyle = palette.muted;
  ctx.font = `42px ${style.getPropertyValue('--main-font')}`;
  ctx.fillText('citations', 600, 696);

  canvas.toBlob((blob) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${count}-citations-${localDate(Date.now())}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
}

/* Events */

$('bars').addEventListener('pointermove', (event) => scrubTo(barAt(event)));
$('bars').addEventListener('pointerleave', () => rest());
$('bars').addEventListener('blur', () => rest());
$('bars').addEventListener('keydown', (event) => {
  const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -Infinity, End: Infinity }[event.key];
  if (!step) return;
  event.preventDefault();
  const at = Number($('bars').getAttribute('aria-valuenow')) - 1;
  scrubTo(Math.max(0, Math.min(buckets.length - 1, at + step)));
});
$('ranges').addEventListener('click', (event) => {
  const days = event.target.dataset.days;
  if (!days) return;
  range = days;
  setStored({ preferredTimeRange: days });
  renderRange();
  rest();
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
  if (!points.length) return bloom.paint(currentPalette());
  paintBloom();
  if (buckets.length) renderBars();
});
$('refresh').addEventListener('click', refresh);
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

const STALE_MS = 30 * 60 * 1000;
const RANGE_LABELS = { 10: 'in 10 days', 30: 'in 30 days', 180: 'in 180 days', all: 'all time' };

let history = [];
let range = '10';

function showError(message) {
  $('error').textContent = message || '';
  $('error').hidden = !message;
}

function renderRange() {
  for (const button of $('ranges').children) {
    button.setAttribute('aria-pressed', String(button.dataset.days === range));
  }
  const cutoff = range === 'all' ? 0 : Date.now() - Number(range) * DAY_MS;
  const points = toPoints(history.filter((entry) => entry.timestamp >= cutoff));

  $('change').replaceChildren();
  $('chart').classList.toggle('empty', !points.length);
  if (!points.length) {
    $('chart').textContent = history.length
      ? 'No entries in this range.'
      : 'Your chart starts after the first update.';
    return;
  }
  renderChart($('chart'), points);

  const first = points[0];
  const last = points.at(-1);
  const difference = last.v - first.v;
  const days = (last.t - first.t) / DAY_MS;
  const amount = document.createElement('strong');
  amount.textContent = difference ? formatChange(difference) : 'No change';
  amount.className = difference > 0 ? 'good' : difference < 0 ? 'bad' : '';
  const details = [` ${RANGE_LABELS[range]}`];
  if (days > 7 && Math.abs(difference / days) >= 0.1) {
    details.push(`${(difference / days).toFixed(1).replace('-', '−')} per day`);
  }
  const rest = document.createElement('span');
  rest.className = 'muted';
  rest.textContent = details.join(' · ');
  $('change').append(amount, rest);
}

async function render() {
  const data = await getStored([
    'scholarId', 'citations', 'lastUpdated', 'lastError', 'lastErrorTime', 'citationHistory', 'preferredTimeRange'
  ]);
  history = [...(data.citationHistory || [])].sort(byTime);
  if (RANGE_LABELS[data.preferredTimeRange]) range = data.preferredTimeRange;

  const needsSetup = !data.scholarId && !history.length;
  $('setup').hidden = !needsSetup;
  $('stats').hidden = needsSetup;
  $('refresh').hidden = !data.scholarId;
  $('profile').hidden = !data.scholarId;
  if (needsSetup) return data;

  $('count').textContent = formatCount(toNumber(data.citations ?? history.at(-1)?.count));
  $('updated').textContent = `Updated ${relativeTime(data.lastUpdated)}`;
  const failedSinceUpdate = data.lastErrorTime > (data.lastUpdated || 0);
  showError(failedSinceUpdate ? `Last update failed: ${data.lastError}` : '');
  renderRange();
  return data;
}

async function refresh() {
  const button = $('refresh');
  button.disabled = true;
  button.firstElementChild.classList.add('spin');
  try {
    const response = await chrome.runtime.sendMessage({ action: 'updateCitations' });
    await render();
    if (!response?.success) showError(`Update failed: ${response?.error || 'unknown error'}`);
  } catch (error) {
    showError(`Update failed: ${error.message}`);
  }
  button.disabled = false;
  button.firstElementChild.classList.remove('spin');
}

$('ranges').addEventListener('click', (event) => {
  const days = event.target.dataset.days;
  if (!days) return;
  range = days;
  setStored({ preferredTimeRange: days });
  renderRange();
});
$('refresh').addEventListener('click', refresh);
$('settings').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('openSetup').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('history').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('history.html') }));
$('profile').addEventListener('click', async () => {
  const { scholarId } = await getStored(['scholarId']);
  chrome.tabs.create({ url: `https://scholar.google.com/citations?user=${encodeURIComponent(scholarId)}` });
});

render().then((data) => {
  if (data.scholarId && Date.now() - (data.lastUpdated || 0) > STALE_MS) refresh();
});

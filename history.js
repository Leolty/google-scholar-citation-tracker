const ICONS = {
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  delete: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13'
};

let entries = []; // oldest first, as stored
let page = 0;
let editing = null;
let pendingImport = null;
let toastTimer;

const loadEntries = async () => (await getStored(['citationHistory'])).citationHistory || [];
const sameEntry = (a, b) => a.timestamp === b.timestamp && a.count === b.count;

async function render() {
  entries = (await loadEntries()).sort(byTime);
  const size = Number($('pageSize').value);
  const pages = Math.max(1, Math.ceil(entries.length / size));
  page = Math.min(page, pages - 1);

  const hasEntries = entries.length > 0;
  for (const id of ['chart', 'milestones', 'table', 'pager']) $(id).hidden = !hasEntries;
  $('empty').hidden = hasEntries;
  for (const id of ['exportCsv', 'clear']) $(id).disabled = !hasEntries;
  const points = toPoints(entries);
  const milestones = points.length ? passedMilestones(points) : [];
  renderChart($('chart'), points, milestones);
  if (points.length) renderMilestones(points, milestones);

  const end = entries.length - page * size;
  const start = Math.max(0, end - size);
  const rows = [];
  for (let i = end - 1; i >= start; i--) rows.push(renderRow(entries[i], entries[i - 1]));
  $('rows').replaceChildren(...rows);
  $('position').textContent = `${entries.length - end + 1}–${entries.length - start} of ${entries.length}`;
  $('newer').disabled = page === 0;
  $('older').disabled = page >= pages - 1;
}

function renderMilestones(points, passed) {
  const next = nextMilestone(points.at(-1).v);
  const pace = pacePerDay(points);
  const days = (next - points.at(-1).v) / pace;
  const month = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  const items = passed.slice(-5).map((m) => [m.value, month(m.t)]);
  items.push([next, pace > 0 && days < 3650 ? `around ${month(Date.now() + days * DAY_MS)}` : 'next']);
  $('milestones').replaceChildren(...items.map(([value, when], i) => {
    const item = document.createElement('li');
    if (i === items.length - 1) item.className = 'next';
    const number = document.createElement('strong');
    number.className = 'number';
    number.textContent = formatCount(value);
    item.append(number, when);
    return item;
  }));
}

function renderRow(entry, previous) {
  const row = document.createElement('tr');
  const change = previous ? toNumber(entry.count) - toNumber(previous.count) : 0;
  const date = new Date(entry.timestamp);
  const cells = [
    [date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })],
    [date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), 'quiet'],
    [formatCount(toNumber(entry.count)), 'right'],
    [change ? formatChange(change) : '', `right ${change > 0 ? 'good' : 'bad'}`]
  ];
  for (const [text, className = ''] of cells) {
    const cell = row.insertCell();
    cell.textContent = text;
    cell.className = className;
  }
  const actions = row.insertCell();
  for (const [name, label, handler] of [['edit', 'Edit', openEntry], ['delete', 'Delete', deleteEntry]]) {
    const button = document.createElement('button');
    button.className = 'icon';
    button.title = label;
    button.setAttribute('aria-label', `${label} entry from ${cells[0][0]}`);
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('class', 'i');
    icon.setAttribute('viewBox', '0 0 24 24');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', ICONS[name]);
    icon.append(path);
    button.append(icon);
    button.addEventListener('click', () => handler(entry));
    actions.append(button);
  }
  return row;
}

function toast(message, undo) {
  $('toastText').textContent = message;
  $('undo').hidden = !undo;
  $('undo').onclick = async () => { $('toast').hidden = true; await undo(); };
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, undo ? 10000 : 4000);
}

function download(name, type, text) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/* Entries */

function openEntry(entry) {
  editing = entry;
  const timestamp = entry?.timestamp ?? Date.now();
  $('entryTitle').textContent = entry ? 'Edit entry' : 'Add entry';
  $('entryDate').value = localDate(timestamp);
  $('entryTime').value = localTime(timestamp);
  $('entryCount').value = entry ? toNumber(entry.count) : '';
  $('entryDialog').showModal();
}

$('entryForm').addEventListener('submit', async () => {
  const typed = new Date(`${$('entryDate').value}T${$('entryTime').value}`).getTime();
  // Keep the exact original time if only the count changed.
  const unchanged = editing && Math.floor(editing.timestamp / 1000) === Math.floor(typed / 1000);
  const entry = { count: String(toNumber($('entryCount').value)), timestamp: unchanged ? editing.timestamp : typed };
  const history = await loadEntries();
  const index = editing ? history.findIndex((e) => sameEntry(e, editing)) : -1;
  if (index >= 0) history[index] = entry;
  else history.push(entry);
  await setStored({ citationHistory: history.sort(byTime) });
  toast(editing ? 'Entry saved' : 'Entry added');
});

async function deleteEntry(entry) {
  const history = await loadEntries();
  const index = history.findIndex((e) => sameEntry(e, entry));
  if (index < 0) return;
  history.splice(index, 1);
  await setStored({ citationHistory: history });
  toast('Entry deleted', async () => {
    await setStored({ citationHistory: [...(await loadEntries()), entry].sort(byTime) });
  });
}

/* Export and backup */

$('exportCsv').addEventListener('click', () =>
  download(`citation-history-${localDate(Date.now())}.csv`, 'text/csv', historyToCsv(entries)));
$('backup').addEventListener('click', async () =>
  download(`citation-tracker-backup-${localDate(Date.now())}.json`, 'application/json',
    JSON.stringify(await getStored(null), null, 2)));

/* Import */

function resetImport(message = 'A CSV needs the columns date, time and citations.', kind = 'quiet') {
  pendingImport = null;
  $('importSummary').textContent = message;
  $('importSummary').className = kind;
  $('settingsChoice').hidden = true;
  $('importSettings').checked = false;
  $('confirmImport').disabled = true;
}

$('import').addEventListener('click', () => {
  $('importForm').reset();
  resetImport();
  $('importDialog').showModal();
});
$('importFile').addEventListener('change', async () => {
  resetImport();
  const file = $('importFile').files[0];
  if (!file) return;
  try {
    const parsed = parseImport(file.name, await file.text());
    const { history, settings, skipped } = parsed;
    resetImport(`${history.length} entries, ${localDate(history[0].timestamp)} to ${localDate(history.at(-1).timestamp)}.` +
      (skipped ? ` ${skipped} unreadable rows will be skipped.` : ''));
    pendingImport = parsed;
    $('settingsChoice').hidden = !Object.keys(settings).length;
    $('confirmImport').disabled = false;
  } catch (error) {
    resetImport(error.message, 'bad');
  }
});
$('importForm').addEventListener('submit', async () => {
  if (!pendingImport) return;
  const { history: incoming, settings } = pendingImport;
  const before = await loadEntries();
  const replace = $('importForm').elements.importMode.value === 'replace';
  const merged = mergeHistory(before, incoming);
  const restored = $('importSettings').checked ? settings : {};
  await setStored({ ...restored, citationHistory: replace ? incoming : merged.history });
  if (restored.updateInterval) {
    await chrome.alarms.create('periodicUpdate', { periodInMinutes: restored.updateInterval });
  }
  page = 0;
  toast(replace ? `Replaced with ${incoming.length} entries` : `Added ${merged.added} new entries`,
    () => setStored({ citationHistory: before }));
});

/* Delete all */

$('clear').addEventListener('click', () => {
  $('clearForm').reset();
  $('confirmClear').disabled = true;
  $('clearDialog').showModal();
});
$('clearConfirm').addEventListener('input', () => {
  $('confirmClear').disabled = $('clearConfirm').value !== 'DELETE';
});
$('clearForm').addEventListener('submit', async () => {
  if ($('clearConfirm').value !== 'DELETE') return;
  await setStored({ citationHistory: [] });
  toast('All history deleted');
});

/* Page controls */

$('add').addEventListener('click', () => openEntry(null));
$('newer').addEventListener('click', () => { page--; render(); });
$('older').addEventListener('click', () => { page++; render(); });
$('pageSize').addEventListener('change', () => { page = 0; render(); });
for (const button of document.querySelectorAll('[data-close]')) {
  button.addEventListener('click', () => button.closest('dialog').close());
}
new ResizeObserver(() => {
  const points = toPoints(entries);
  renderChart($('chart'), points, points.length ? passedMilestones(points) : []);
}).observe($('chart'));
chrome.storage.onChanged.addListener((changes) => { if (changes.citationHistory) render(); });

render();

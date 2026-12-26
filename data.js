// Reading and writing export files. No page or storage access, so it is easy to test.

const SETTING_KEYS = [
  'scholarId', 'updateInterval', 'recordMode', 'historyLength', 'preferredTimeRange',
  'popupStyle', 'theme', 'themeSettings', 'themeHueShift', 'themeDepth', 'themeIntensity', 'themeContrast',
  'mainFont', 'numberFont'
];

function historyToCsv(history) {
  const rows = [...history].sort(byTime)
    .map((e) => `${localDate(e.timestamp)},${localTime(e.timestamp)},${toNumber(e.count)}`);
  return ['date,time,citations', ...rows].join('\n');
}

function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim());
  const header = (lines.shift() || '').split(',').map((h) => h.trim().toLowerCase());
  const [date, time, stamp, count] = ['date', 'time', 'timestamp', 'citations'].map((h) => header.indexOf(h));
  if (count < 0 || (stamp < 0 && (date < 0 || time < 0))) {
    throw new Error('The CSV needs the columns date, time and citations.');
  }
  // Counts may contain separators ("1,234"), so the last column takes whatever is left.
  const cell = (cols, i) => (i === header.length - 1 ? cols.slice(i).join('') : cols[i] || '').trim();
  return lines.map((line) => {
    const cols = line.split(',');
    const timestamp = date >= 0 && time >= 0
      ? new Date(`${cell(cols, date)}T${cell(cols, time)}`).getTime()
      : Number(cell(cols, stamp));
    return { count: String(toNumber(cell(cols, count))), timestamp };
  });
}

// Returns { history, settings, skipped }
function parseImport(name, text) {
  let entries;
  let settings = {};
  if (name.toLowerCase().endsWith('.csv')) {
    entries = parseCsv(text);
  } else {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('This file isn’t valid JSON.'); }
    if (!Array.isArray(data?.citationHistory)) throw new Error('This file has no citation history in it.');
    entries = data.citationHistory;
    settings = Object.fromEntries(SETTING_KEYS.filter((k) => data[k] !== undefined).map((k) => [k, data[k]]));
  }
  const history = entries
    .filter((e) => e && Number.isFinite(e.timestamp) && e.timestamp > 0 && Number.isFinite(toNumber(e.count)))
    .map((e) => ({ count: String(e.count), timestamp: e.timestamp }))
    .sort(byTime);
  if (!history.length) throw new Error('No usable entries found in this file.');
  return { history, settings, skipped: entries.length - history.length };
}

// Adds entries that aren't already there. CSV files have no milliseconds, so compare by second.
function mergeHistory(current, incoming) {
  const key = (e) => `${Math.floor(e.timestamp / 1000)}|${toNumber(e.count)}`;
  const seen = new Set(current.map(key));
  const added = incoming.filter((e) => !seen.has(key(e)) && seen.add(key(e)));
  return { history: [...current, ...added].sort(byTime), added: added.length };
}

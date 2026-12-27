// The project page. The popup on it is the extension's own, running on a made-up history.

// How each picture is made, and how to read it.
const ABOUT = {
  curve: ['A line and its dots', 'Your total over time, with a scale beside it. The curve never bulges past your real numbers.'],
  milestones: ['Notes on a line', 'The day you passed each round number, and roughly when the next one is due.'],
  beads: ['Beads on a string', 'The more a stretch of time added, the bigger its bead.'],
  simple: ['One line', 'One number, one line. For people who like it quiet.'],
  pace: ['A line and bars', 'Your total above, and what each stretch added below. Full color marks what beat your average.'],
  versus: ['Two lines', 'This stretch of time against the one before it, both starting from zero.'],
  journal: ['A printed page', 'An abstract and a Figure 1, with your current pace carried forward.'],
  ticker: ['A trading screen', 'Your citations as a stock, with the gain for every range.'],
  levels: ['One solid shape', 'Your total filled in, with a rule across it at every round number.'],
  bloom: ['Dots', 'A dot for every citation, the oldest in the middle. The columns below climb with your total.'],
  arcade: ['Pixel art', 'A staircase, with you on top of it. New citations are coins.'],
  poster: ['Big type', 'Your count at a few moments, each printed as large as it was.'],
  garden: ['Watercolor', 'Each flower is as tall as your total was by then, and as large as what it gained.'],
  city: ['Screen print', 'Towers as tall as your total, with windows lit by the citations each one gained.'],
  bamboo: ['Ink and brush', 'Every joint is the same number of citations, so a taller stalk really holds more.'],
  hillside: ['Oil paint', 'The land is your history, under a sky that turns around the sun.']
};

/* A made-up history that ends today at the count you choose */

const STORIES = {
  rising: { name: 'Taking off', days: 1160, at: (u) => u ** 2.7 },
  steady: { name: 'Steady', days: 1500, at: (u) => u },
  hit: { name: 'One big paper', days: 980, at: (u) => 0.16 * u + 0.84 / (1 + Math.exp((0.74 - u) * 24)) },
  slowing: { name: 'Slowing down', days: 1700, at: (u) => 1 - (1 - u) ** 2.4 },
  start: { name: 'Just started', days: 75, at: (u) => u ** 1.3 }
};
let story = 'rising';
let count = 1284;

function historyOf(total, { days, at }) {
  const now = Date.now();
  const fresh = Math.min(total, Math.max(1, Math.min(14, Math.round(total * 0.007)))); // what came in since yesterday
  const sums = [];
  let sum = 0;
  for (let i = 0; i < days; i++) {
    const weekday = new Date(startOfDay(now, i - days + 1)).getDay();
    sum += (at((i + 1) / days) - at(i / days)) * (weekday % 6 ? 1 : 0.35) * (0.15 + 2.6 * speckle(i, 4) ** 2);
    sums.push(sum);
  }
  return sums.map((s, i) => {
    const today = i === days - 1;
    const timestamp = today ? now - 7 * 60000 : startOfDay(now, i - days + 1) + 9 * 3600000;
    return { date: localDate(timestamp), timestamp, count: String(today ? total : Math.min(total - fresh, Math.round((total * s) / sum))) };
  });
}

async function tell() {
  const history = historyOf(count, STORIES[story]);
  const seen = history.at(-2);
  await setStored({
    scholarId: 'demo', citations: String(count), citationHistory: history, lastUpdated: Date.now() - 7 * 60000,
    lastSeen: { count: toNumber(seen.count), at: Date.now() - DAY_MS },
    preferredTimeRange: demo.store.preferredTimeRange ?? 'all'
  });
  showBadge();
  await frame?.contentWindow.render?.();
  paintAll();
}

/* The popup */

let frame = null;

function openPopup() {
  frame = document.createElement('iframe');
  frame.title = 'The extension’s popup';
  frame.scrolling = 'no';
  frame.src = 'app/popup.html';
  frame.addEventListener('load', () => {
    const { body } = frame.contentDocument;
    const fit = () => { $('popup').style.height = `${body.offsetHeight}px`; };
    new ResizeObserver(fit).observe(body);
    fit();
  });
  $('popup').append(frame);
}

const HINT = 'This is the real popup, on a made-up history that ends at your count. Point at the picture to look back in time, or press refresh for new citations. Nothing you type leaves this page.';
const NOTES = {
  history: 'In Chrome, this opens your history: every entry, to edit, import and export.',
  profile: 'In Chrome, this opens your Google Scholar profile.',
  settings: 'In Chrome, this opens the settings: styles, colors, fonts, and how often to check. Here, use the choices above.'
};
let quiet = 0;

function say(text) {
  $('note').textContent = text;
  clearTimeout(quiet);
  if (text !== HINT) quiet = setTimeout(() => say(HINT), 6000);
}
demo.asked = (what) => say(NOTES[what]);

// Refresh finds a few new citations every time. If only.
demo.refresh = async () => {
  await new Promise((resolve) => setTimeout(resolve, 650));
  count += 1 + Math.floor(Math.random() * Math.max(3, Math.min(12, count * 0.004)));
  const history = structuredClone(demo.store.citationHistory);
  history.at(-1).count = String(count);
  await setStored({ citations: String(count), citationHistory: history, lastUpdated: Date.now() });
  showCount();
  showBadge();
  paintAll();
  return { success: true };
};

function showBadge() {
  $('badge').textContent = formatCount(count);
}

/* Every style, painted from the same history, and small as in the extension's own menu */

const CARD = { w: 440, h: 460 };
const styles = Object.keys(STYLES);
const canvases = {};

function choose(style) {
  setStored({ popupStyle: style });
  const { top, bottom } = $('popup').getBoundingClientRect();
  if (top < 0 || bottom > innerHeight + 200) $('stage').scrollIntoView();
}

const make = (tag, props = {}, ...inside) => {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...inside);
  return element;
};

function choice(style, props, ...inside) {
  const button = make('button', { type: 'button', ...props }, ...inside);
  button.dataset.pick = style;
  button.addEventListener('click', () => choose(style));
  return button;
}

for (const [kind, text] of Object.entries(KINDS)) {
  const four = make('div', { className: 'four' });
  const small = make('div');
  for (const style of styles.filter((s) => STYLES[s].kind === kind)) {
    const { name } = STYLES[style];
    const [made, about] = ABOUT[style];
    const card = make('canvas', { width: CARD.w, height: CARD.h });
    const mini = make('canvas');
    canvases[style] = { card, mini };
    four.append(choice(style, {}, card, make('strong', { textContent: name }), ' ', make('em', { textContent: made }), make('span', { textContent: about })));
    small.append(choice(style, { title: name, ariaLabel: name }, mini));
  }
  $('cards').append(make('div', { className: 'kind' }, make('div', {}, make('h3', { textContent: kind }), make('p', { textContent: text })), four));
  $('strip').append(small);
}

// One a frame, round and round until all are up to date, so nothing on the page stutters.
let unpainted = 0;
let next = 0;

function paintAll() {
  if (!unpainted) requestAnimationFrame(paintNext);
  unpainted = styles.length;
}

function paintNext() {
  const style = styles[next];
  const { card, mini } = canvases[style];
  const history = demo.store.citationHistory;
  const look = { ...lookFor(style), ...paletteFor({ theme: demo.colors[style] }, demo.dark.matches, style) };
  paintCard(style, card.getContext('2d'), CARD.w, CARD.h, { points: toPoints(history), count, range: 'all' }, look);
  const wears = `${demo.colors[style]} ${demo.dark.matches}`;
  if (mini.dataset.wears !== wears) paintMini(style, mini, look); // the same whatever the history
  mini.dataset.wears = wears;
  next = (next + 1) % styles.length;
  unpainted--;
  if (unpainted) requestAnimationFrame(() => setTimeout(paintNext));
}

/* Controls */

const press = (buttons, chosen) => { for (const button of buttons) button.setAttribute('aria-pressed', String(chosen(button))); };

function showChoices() {
  press(document.querySelectorAll('[data-pick]'), (b) => b.dataset.pick === appearance.style);
  press($('stories').children, (b) => b.dataset.story === story);
  press($('colors').children, (b) => b.dataset.theme === appearance.tuning.theme);
  press($('light').children, (b) => Boolean(b.dataset.dark) === demo.dark.matches);
  $('title').textContent = STYLES[appearance.style].name;
  [$('medium').textContent, $('about').textContent] = ABOUT[appearance.style];
}

for (const [key, { name }] of Object.entries(STORIES)) {
  const button = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
  button.dataset.story = key;
  $('stories').append(button);
}
for (const [theme, color] of Object.entries(THEMES)) {
  const button = Object.assign(document.createElement('button'), { type: 'button', title: theme[0].toUpperCase() + theme.slice(1) });
  button.setAttribute('aria-label', button.title);
  button.dataset.theme = theme;
  button.style.setProperty('--c', color);
  $('colors').append(button);
}
$('controls').addEventListener('click', ({ target }) => {
  const { story: chosen, theme, dark } = target.closest('button')?.dataset ?? {};
  if (theme) {
    demo.colors[appearance.style] = theme;
    setStored({ theme });
  }
  if (dark !== undefined) demo.dark.set(Boolean(dark));
  if (chosen) {
    story = chosen;
    showChoices();
    tell();
  }
});

/* The number in the headline */

const field = $('count');

function showCount(text = formatCount(count)) {
  if (field.value !== text) field.value = text;
  $('count-size').textContent = text || '0';
}

let typing = 0;
field.addEventListener('input', () => {
  field.parentElement.classList.add('typed');
  // Commas come and go as you type, and the cursor stays after the same digit.
  const before = field.value.slice(0, field.selectionStart).replace(/\D/g, '').length;
  const digits = field.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 7);
  showCount(digits && formatCount(Number(digits)));
  let at = 0;
  for (let seen = 0; seen < before && at < field.value.length; at++) if (/\d/.test(field.value[at])) seen++;
  field.setSelectionRange(at, at);
  if (!(Number(digits) > 0)) return;
  count = Number(digits);
  clearTimeout(typing);
  typing = setTimeout(tell, 250);
});
field.addEventListener('change', () => showCount());
field.addEventListener('keydown', (event) => { if (event.key === 'Enter') field.blur(); });

let painted = '';
document.addEventListener('appearance', () => {
  showChoices();
  const look = JSON.stringify([demo.colors, demo.dark.matches]);
  if (look !== painted && demo.store.citationHistory) paintAll(); // another style changes nothing on the cards
  painted = look;
});

showChoices();
say(HINT);
tell().then(openPopup);

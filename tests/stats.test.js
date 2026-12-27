// The figures the popup shows, worked out from a made-up history.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const context = vm.createContext({});
vm.runInContext(`const DAY_MS = 864e5;${read('stats.js')};globalThis.stats = { splitInto, trendOf, rangeStart, gainIn, nextMilestone, pacePerDay, arrivalOf, passedMilestones, momentsOf, countAt };`, context);
const { splitInto, trendOf, rangeStart, gainIn, nextMilestone, pacePerDay, arrivalOf, passedMilestones, momentsOf, countAt } = context.stats;

const DAY = 864e5;
const now = new Date(2026, 5, 15, 14).getTime();
const history = (days, count) => Array.from({ length: days }, (_, i) => ({ t: now - (days - 1 - i) * DAY - 36e5, v: count(i) }));
const growing = history(700, (i) => Math.round(1300 * (i / 699) ** 2));

for (const [range, most] of [['10', 10], ['30', 10], ['180', 13], ['all', 16]]) {
  test(`the pictures for ${range} days add up to the gain in words`, () => {
    const parts = splitInto(growing, range, most, now);
    assert.ok(parts.length <= most);
    assert.equal(parts.at(-1).to, 1300);
    assert.equal(parts.reduce((sum, part) => sum + part.gain, 0), gainIn(growing, rangeStart(growing, range, now), now + 1).gain);
    parts.slice(1).forEach((part, i) => assert.deepEqual([part.start, part.from], [parts[i].end, parts[i].to]));
  });
}

test('it compares with the period before only when there is enough history', () => {
  assert.equal(trendOf(history(20, (i) => i + 1), '30', now).before, undefined);
  assert.ok(trendOf(history(61, (i) => i + 1), '30', now).before > 0);
});

test('it says when the total doubled, but not if tracking began past halfway', () => {
  const { doubled } = trendOf(growing, 'all', now);
  assert.ok(growing.find((point) => point.t === doubled).v >= 650);
  assert.equal(trendOf(history(50, (i) => 1000 + i), 'all', now).doubled, undefined);
});

test('the next round number', () => {
  const cases = [[0, 10], [9, 10], [10, 15], [99, 100], [100, 150], [2400, 2500], [3000, 3500], [9999, 10000]];
  for (const [count, next] of cases) assert.equal(nextMilestone(count), next);
  assert.equal(passedMilestones(growing).at(-1).value, 1000);
});

test('every citation has a day it arrived', () => {
  for (let n = 1; n <= 1300; n++) assert.ok(arrivalOf(growing, n) <= now);
});

test('a single entry is enough', () => {
  const one = [{ t: now - 1e6, v: 5 }];
  assert.equal(splitInto(one, '10', 10, now).length, 1);
  assert.equal(pacePerDay(one, now), 0);
});

test('every script parses, and the package has everything the pages load', () => {
  const packed = read('package.sh');
  for (const file of packed.match(/\b\w+\.js\b/g)) new vm.Script(read(file), { filename: file });
  for (const page of ['popup.html', 'history.html', 'options.html']) {
    for (const [, file] of read(page).matchAll(/(?:src|href)="([^":#]+\.(?:js|css|png))"/g)) assert.ok(packed.includes(file), `${page} loads ${file}`);
  }
});

for (const range of ['10', '30', '180', 'all']) {
  test(`the clean charts read real totals over ${range} days`, () => {
    const moments = momentsOf(growing, range, 13, now);
    assert.ok(moments.length <= 20 && moments.length >= 6);
    assert.equal(moments.at(-1).v, 1300);
    moments.slice(1).forEach((m, i) => assert.ok(m.t > moments[i].t && m.v >= moments[i].v));
    for (const m of moments) assert.equal(m.v, m === moments.at(-1) ? 1300 : countAt(growing, m.t));
  });
}

test('a day-old history still has a start and an end', () => {
  assert.deepEqual(Array.from(momentsOf(history(1, () => 7), 'all', 13, now), (m) => m.v), [7, 7]);
});

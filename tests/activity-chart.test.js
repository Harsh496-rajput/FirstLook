import test from 'node:test';
import assert from 'node:assert/strict';
import {activityChart} from '../dist/activity-chart.js';

const asOf = '2026-02-05T17:00:00Z';
const commit = date => ({commit: {author: {date}}});
const commits = [
  commit('2026-02-05T23:59:59Z'), commit('2026-02-05T08:00:00Z'),
  commit('2026-01-30T00:00:00Z'), commit('2026-01-29T23:59:59Z'),
  commit('2025-11-08T08:00:00Z'), commit('2025-11-07T23:59:59Z')
];
const rows = html => [...html.matchAll(/<th scope="row">([\d-]+)<\/th><td>(\d+)<\/td>/g)]
  .map(([, date, count]) => [date, Number(count)]);

for (const [days, start, total] of [[7, '2026-01-30', 3], [30, '2026-01-07', 4], [90, '2025-11-08', 5]]) {
  test('discloses a UTC row for each of the last ' + days + ' days', () => {
    const html = activityChart(commits, days, asOf);
    assert.match(html, /<details[^>]*><summary>Daily sampled commits/);
    const daily = rows(html);
    assert.equal(daily.length, days);
    assert.equal(daily[0][0], start);
    assert.deepEqual(daily.at(-1), ['2026-02-05', 2]);
    assert.deepEqual(daily.at(-2), ['2026-02-04', 0]);
    assert.equal(daily.reduce((n, [, count]) => n + count, 0), total);
    const bars = [...html.matchAll(/title="([\d-]+): (\d+) sampled commits"/g)];
    assert.deepEqual(daily, bars.map(([, date, count]) => [date, Number(count)]));
  });
}

test('a successful empty sample has a zero count for every day; a failed sample has no counts', () => {
  const empty = rows(activityChart([], 7, asOf));
  assert.equal(empty.length, 7);
  assert.ok(empty.every(([, count]) => count === 0));
  const failed = activityChart(null, 7, asOf);
  assert.match(failed, /unavailable/i);
  assert.doesNotMatch(failed, /<details|<table|class="chart"/);
});

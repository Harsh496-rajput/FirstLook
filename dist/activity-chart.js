import {asList, daySeries, esc} from './model.js';

export function activityChart(commits, days, reference) {
  if (commits === null) return '<p class="empty">Data unavailable for this endpoint.</p>';

  const bins = daySeries(commits, days, new Date(reference));
  const max = Math.max(1, ...bins.map(b => b.count));
  const total = bins.reduce((sum, b) => sum + b.count, 0);
  const bars = bins.map(({date, count}) =>
    '<div class="baritem" title="' + esc(date + ': ' + count + ' sampled commits') +
    '"><div class="bar" style="height:' + Math.max(1, count / max * 100) + '%"></div></div>'
  ).join('');
  const rows = bins.map(({date, count}) =>
    '<tr><th scope="row">' + esc(date) + '</th><td>' + count + '</td></tr>'
  ).join('');

  return '<div class="chart" aria-hidden="true">' + bars + '</div>' +
    '<div class="chart-labels" aria-hidden="true"><span>' + esc(bins[0].date) + '</span><span>' + esc(bins.at(-1).date) + '</span></div>' +
    '<p class="source-note">' + total + ' observed commits in selected window; only latest ' + asList(commits).length + ' commits loaded. Older days may be undercounted.</p>' +
    '<details class="chart-details"><summary>Daily sampled commits (' + days + ' days)</summary>' +
    '<table class="table" aria-label="Daily sampled commits"><thead><tr><th scope="col">UTC date</th><th scope="col">Sampled commits</th></tr></thead>' +
    '<tbody>' + rows + '</tbody></table></details>';
}

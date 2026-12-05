// QA: daily insight values are dated by the day they cover. Meta's end_time is the start of the
// NEXT day, so a point is end_time minus one day; the example data follows the same convention,
// and Results' daily charts cover the same days as the weekly report.
const test = require('node:test');
const assert = require('node:assert/strict');
const shell = require('./shell.js');
const { kit, NOW } = require('./helpers.js');
const util = require('../js/core/util.js');
const demo = require('../js/demo.js');
const { createApi } = require('../js/api.js');

const days = (values) => values.map((p) => util.localDay(util.parseTime(p.t)));

test('a Meta end_time (start of the next day) dates the value on the day before', async () => {
  const a = createApi({ token: 'EAA' + 'x'.repeat(40), igid: '17841400000000099', now: () => NOW,
    fetch: () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ data: [{ name: 'reach', period: 'day', values: [
      { value: 5, end_time: new Date(2026, 11, 3).toISOString() },
      { value: 7, end_time: new Date(2026, 11, 4).toISOString() },
      { value: 1, end_time: 'not a time' },
    ] }] }) }) });
  const s = await a.insightsSeries('reach', 1, 2);
  assert.deepEqual(days(s.values), ['2026-12-02', '2026-12-03'], 'the unreadable end_time is left out');
  assert.deepEqual(s.values.map((p) => p.v), [5, 7]);
});

test('example data, 7 days: the daily series run over the weekly report\'s days and sum to the period total', async () => {
  const a = createApi({ fetch: demo.createDemoFetch({ kit, now: NOW }), token: demo.TOKEN, igid: demo.IGID, now: () => NOW });
  const series = await a.loadSeries(7);
  const totals = await a.loadTotals(7);
  const w = util.windows(NOW, 7);
  const expected = [];
  for (let i = 6; i >= 0; i--) expected.push(util.addDays(util.localDay(NOW), -1 - i));
  assert.deepEqual(days(series.reach.values), expected);
  assert.deepEqual(days(series.followers.values), expected);
  assert.equal(expected[0], util.localDay(w.since * 1000));
  assert.equal(expected[6], util.localDay(w.until * 1000));
  assert.ok(!expected.includes(util.localDay(NOW)), 'no point for today');
  const sum = series.reach.values.reduce((s, p) => s + p.v, 0);
  assert.equal(sum, totals.totals.reach, 'the bars add up to the reach total');
});

test('Results, example data, last 7 days: reach bars and the followers line match the weekly report header', async () => {
  const app = shell.boot({ hash: '#/results', only: 'results' });
  await shell.settle(150);
  app.ctx.setRange(7);
  await shell.settle(150);
  const OPS = app.window.OPS;
  const now = Date.now();
  const series = app.ctx.data('series');
  const m = OPS.screens.report.model(app.ctx, null, now);
  const reachDays = days(series.reach.values);
  assert.equal(reachDays.length, 7);
  assert.equal(reachDays[0], util.localDay(m.start), 'first bar = the report\'s first day');
  assert.equal(reachDays[6], util.localDay(m.end), 'last bar = the report\'s last day');
  assert.deepEqual(days(series.followers.values), reachDays);
  const total = app.ctx.data('totals');
  const reachTotal = total && total.totals ? total.totals.reach : null;
  assert.ok(reachTotal > 0, 'the reach total loaded');
  assert.equal(series.reach.values.reduce((s, p) => s + p.v, 0), reachTotal);
  // The labels on screen are those days.
  const card = shell.byTestid(app.main(), 'chart-reach')[0];
  const fmt = (d) => app.ctx.date(util.parseLocalDay(d), { day: 'numeric', month: 'short' });
  assert.ok(card.textContent.includes(fmt(reachDays[0])) && card.textContent.includes(fmt(reachDays[6])));
  assert.ok(!card.textContent.includes(fmt(util.localDay(now)) + ':'), 'no bar for today');
});

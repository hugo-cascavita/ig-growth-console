'use strict';
// Period edges on real-shaped Instagram data (corrections 3, item 1). Instagram dates a daily value
// at the end of a Pacific-time day, and the series is asked for up to one second before her local
// midnight: the newest day is not returned and the first value may be the day before the period.
// Neither is a gap. The demo dates its days at local midnight, so these fixtures stand in for a
// real account; the demo data stays as is. Each case sets the process time zone (Node re-reads TZ).

const test = require('node:test');
const assert = require('node:assert/strict');
const shell = require('./shell.js');

const { all, byTestid, settle, liveStorage, graph } = shell;
const hasClass = (n, c) => !!(n.classList && n.classList.contains(c));
const byClass = (root, c) => all(root, (n) => hasClass(n, c));
const keyed = (root, prefix) => all(root, (n) => n.getAttribute && String(n.getAttribute('data-drill-key') || '').startsWith(prefix));
const DAY = 86400e3;

// The UTC instant of midnight in Los Angeles at the start of the given Pacific calendar day.
const LA = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' });
function pacificMidnight(y, m, d) {
  for (const h of [7, 8]) {
    const t = Date.UTC(y, m, d, h);
    if (Number(LA.format(t)) === 0) return t;
  }
  throw new Error('no Pacific midnight');
}
const iso = (t) => new Date(t).toISOString().replace('.000Z', '+0000');

// Instagram's answer for [since, until] (unix seconds): one value per Pacific day whose end falls in
// the window. drop(dayEndMs) leaves a day out.
function pacificValues(since, until, drop) {
  const out = [];
  const start = new Date((since - 2 * 86400) * 1000);
  for (let i = 0; i < 40; i++) {
    const p = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + i));
    const end = pacificMidnight(p.getUTCFullYear(), p.getUTCMonth(), p.getUTCDate());
    if (end < since * 1000 || end > until * 1000) continue;
    if (drop && drop(end)) continue;
    out.push({ value: 100 + (i % 7) * 10, end_time: iso(end) });
  }
  return out;
}

async function boot(tz, drop) {
  process.env.TZ = tz;
  const g = graph();
  const fetch = (w) => {
    const f = g.make(w);
    return (url, init) => f(url, init).then((res) => ({
      status: res.status, ok: res.ok,
      json: () => res.json().then((body) => {
        const u = new URL(String(url));
        if (!/\/insights/.test(u.pathname) || u.searchParams.get('period') !== 'day' || !body || !Array.isArray(body.data)) return body;
        const since = Number(u.searchParams.get('since'));
        const until = Number(u.searchParams.get('until'));
        body.data.forEach((m) => { if (/^(reach|follower_count)$/.test(m.name)) m.values = pacificValues(since, until, drop); });
        return body;
      }),
    }));
  };
  const app = shell.boot({ hash: '#/results', only: 'results', local: liveStorage(), fetch });
  await settle(300);
  return app;
}

// Local day starts, counted back from today.
function localDay(daysAgo) {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo).getTime();
}

// The local day a time falls in (its start).
function dayOf(t) { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }

test.after(() => { delete process.env.TZ; });

for (const tz of ['America/Bogota', 'Africa/Lagos']) {
  test(tz + ': the newest day Instagram has not published and the day before the period are not gaps', async () => {
    const app = await boot(tz);
    for (const [id, prefix] of [['chart-reach', 'reach-day:'], ['chart-followers', 'followers-day:']]) {
      const card = byTestid(app.main(), id)[0];
      const marks = keyed(card, prefix);
      assert.equal(byClass(card, 'bar-none').length, 0, id + ': no dashed bar');
      assert.equal(byTestid(card, 'series-gaps').length, 0, id + ': no gaps note');
      assert.equal(marks[0].getAttribute('data-drill-key'), prefix + localDay(28), id + ': from the first day of the period');
      assert.equal(marks[marks.length - 1].getAttribute('data-drill-key'), prefix + localDay(2), id + ': to the last day Instagram published');
    }
    assert.equal(byClass(byTestid(app.main(), 'chart-reach')[0], 'sowhat-text').length, 1, 'the summary sentence');
    const spark = app.window.OPS.screens.results.shared.tileSpark(app.ctx, 'reach', Date.now());
    assert.ok(spark.values.length >= 3, 'the trend line');
  });

  test(tz + ': a day missing inside the series is still a dashed gap, with the note and no sentence or trend', async () => {
    const gone = localDay(10);
    const app = await boot(tz, (end) => dayOf(end - DAY) === gone);
    const card = byTestid(app.main(), 'chart-reach')[0];
    assert.equal(byClass(card, 'bar-none').length, 1);
    assert.ok(byTestid(card, 'series-gaps')[0]);
    assert.equal(byClass(card, 'sowhat-text').length, 0);
    assert.equal(app.window.OPS.screens.results.shared.tileSpark(app.ctx, 'reach', Date.now()).values.length, 0);
  });

  test(tz + ': three days missing at the end are more than Instagram\'s edge: dashed', async () => {
    const cut = localDay(3);
    const app = await boot(tz, (end) => dayOf(end - DAY) >= cut);
    const card = byTestid(app.main(), 'chart-reach')[0];
    assert.equal(byClass(card, 'bar-none').length, 3, 'the last three days');
    assert.ok(byTestid(card, 'series-gaps')[0]);
    assert.equal(byClass(card, 'sowhat-text').length, 0);
  });
}

test('a series saved before the period was kept draws its bars but no sentence and no trend line', async () => {
  const app = await boot('Africa/Lagos');
  const shared = app.window.OPS.screens.results.shared;
  const s = app.ctx.data('series').reach;
  const old = { values: s.values };
  assert.equal(shared.spanKnown(old), false);
  assert.equal(shared.spanKnown(s), true);
  assert.ok(shared.calendarDays(old).length > 20, 'the bars are drawn');
});

test('edge rule: one empty day at the start and two at the end are trimmed; more are kept', async () => {
  const app = await boot('Africa/Lagos');
  const cal = app.window.OPS.screens.results.shared.calendarDays;
  const from = new Date(2026, 10, 1).getTime();
  const to = new Date(2026, 10, 10).getTime() + DAY - 1000;
  const at = (d) => new Date(2026, 10, d).getTime();
  const series = (days) => ({ values: days.map((d) => ({ t: at(d), v: 5 })), from, to });
  const span = (days) => { const out = cal(series(days)); return [new Date(out[0].t).getDate(), new Date(out[out.length - 1].t).getDate(), out.filter((p) => p.v == null).length]; };
  assert.deepEqual(span([2, 3, 4, 5, 6, 7, 8]), [2, 8, 0], '1 at the start, 2 at the end: not drawn');
  assert.deepEqual(span([3, 4, 5, 6, 7, 8, 9, 10]), [1, 10, 2], '2 at the start: kept, dashed');
  assert.deepEqual(span([1, 2, 3, 4, 5, 6, 7]), [1, 10, 3], '3 at the end: kept, dashed');
  // A value dated the day before the period changes nothing.
  assert.deepEqual(cal({ values: [{ t: at(1) - DAY, v: 9 }].concat(series([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).values), from, to }).length, 10);
});

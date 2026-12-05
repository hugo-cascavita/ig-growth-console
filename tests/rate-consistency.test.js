// R2: "Saves and shares per 100 people reached" is one number wherever it carries that label
// (Home and Results), and its "up/down X%" shows only when the period before is fully loaded.
// R3: the "latest posts" note names the posts it drew from; nothing eligible says "no data yet".
const test = require('node:test');
const assert = require('node:assert/strict');
const analysis = require('../js/core/analysis.js');
const { kit, i18n, media, NOW, DAY } = require('./helpers.js');
const { all, boot, settle } = require('./shell.js');

const EN = i18n('en');

// The value shown on the KPI card whose label is `label`.
function kpi(root, label) {
  const card = all(root, (n) => n.classList.contains('kpi') || (n.attrs.class || '').split(' ').includes('kpi'))
    .concat(all(root, (n) => n.className && String(n.className).split(' ').includes('kpi')))
    .find((n) => n.textContent.startsWith(label));
  assert.ok(card, 'a KPI card labelled ' + label);
  const value = all(card, (n) => String(n.className || '').split(' ').includes('kpi-value'))[0];
  const change = all(card, (n) => /change/.test(String(n.className || '')))[0] || null;
  const note = all(card, (n) => String(n.className || '').split(' ').includes('kpi-note'))[0] || null;
  return { value: value ? value.textContent : null, change: change ? change.textContent : null, note: note ? note.textContent : null };
}

test('R2: Home and Results show the same saves-and-shares number for the same period (demo data)', async () => {
  for (const range of [7, 28, 90]) {
    const app = boot({ hash: '#/home' });
    await settle(150);
    assert.equal(app.ctx.mode, 'demo');
    app.ctx.setRange(range);
    await settle(150);
    app.window.location.hash = '#/home';
    app.fire('hashchange');
    await settle(20);
    const home = kpi(app.main(), EN.t('home.glance_save_share_rate'));
    app.window.location.hash = '#/results';
    app.fire('hashchange');
    await settle(20);
    const results = kpi(app.main(), EN.t('results.kpi_save_share_rate'));
    assert.equal(home.value, results.value, `range ${range}`);
    assert.equal(home.change, results.change, `range ${range}: the same change line`);
    assert.equal(home.note, results.note, `range ${range}: the same note`);
    const media = app.ctx.data('media');
    const r = analysis.periodRates(app.ctx.analysis.list, { now: Date.now(), range, complete: media.complete });
    if (r.enough) {
      // The per-post median, not the account total.
      assert.ok(home.value && home.value !== EN.t('common.not_available'), `range ${range}: Home shows a number (${home.value})`);
      assert.equal(home.value, app.ctx.number(r.cur, 1));
    } else {
      // B2: too few settled posts in the period: the count instead of a number, no change line.
      assert.equal(home.value, null, `range ${range}: no number`);
      assert.equal(home.change, null);
      assert.equal(home.note, EN.t('home.not_enough_posts', { N: r.curN, MIN: r.minN }));
    }
  }
});

test('R2: no up/down against a previous period the capped post list did not fully load', () => {
  const mk = (days, saves) => ({ ...media({ reach: 1000, ts: NOW - days * DAY }), saves, shares: 0 });
  // Posts every 2 days for 56 days: 28 in the 28-day period, 28 in the one before.
  const full = Array.from({ length: 28 }, (_, i) => mk(3 + i * 2, 10 + i));
  const complete = analysis.periodRates(full, { now: NOW, range: 28, complete: true });
  assert.equal(complete.comparable, true);
  assert.ok(complete.prev != null);
  // The same account with the list capped at 20 posts: the period before is only partly there.
  const capped = full.slice(0, 20);
  const cut = analysis.periodRates(capped, { now: NOW, range: 28, complete: false });
  assert.equal(cut.cur, analysis.periodRates(full, { now: NOW, range: 28, complete: true }).cur, 'the current value does not change');
  assert.equal(cut.comparable, false);
  assert.equal(cut.prev, null, 'no previous value, so no change line');
  // A capped list that still reaches past the period before is comparable.
  const deep = full.concat([mk(60, 5)]);
  assert.equal(analysis.periodRates(deep, { now: NOW, range: 28, complete: false }).comparable, true);
  // Fewer than keepMinN rated posts before: not comparable either.
  const few = full.filter((m) => m.ts > NOW - 28 * DAY).concat([mk(40, 5), mk(45, 5)]);
  assert.equal(analysis.periodRates(few, { now: NOW, range: 28, complete: true }).comparable, false);
  // B2: one settled post in the period, many before: no number and no "up 1100%".
  const one = [mk(3, 120)].concat(Array.from({ length: 8 }, (_, i) => mk(30 + i, 10)));
  const lone = analysis.periodRates(one, { now: NOW, range: 28, complete: true });
  assert.equal(lone.cur, null, 'one post gives no number');
  assert.equal(lone.prev, null);
  assert.equal(lone.comparable, false, 'and no change line');
  assert.equal(lone.curN, 1);
  assert.equal(lone.minN, 5);
  // Four is still too few; five is enough.
  assert.equal(analysis.periodRates(full.filter((m) => m.ts > NOW - 9 * DAY), { now: NOW, range: 28, complete: true }).cur, null);
  assert.ok(analysis.periodRates(full.filter((m) => m.ts > NOW - 12 * DAY), { now: NOW, range: 28, complete: true }).cur != null);
  // Posts younger than 48 h are left out; no posts: null, never 0.
  assert.equal(analysis.periodRates([mk(1, 50)], { now: NOW, range: 7, complete: true }).cur, null);
  assert.equal(analysis.periodRates([], { now: NOW, range: 28, complete: true }).cur, null);
});

test('R2: on screen, a capped list gives Home and Results the number without a change line', async () => {
  const { liveStorage, graph } = require('./shell.js');
  const app = boot({ local: liveStorage({ mediaLimit: 30, range: 90 }), fetch: graph().make, hash: '#/home' });
  await settle(200);
  assert.equal(app.ctx.mode, 'live');
  const media = app.ctx.data('media');
  assert.equal(media.complete, false, 'the 30-post cap cut the list');
  const r = analysis.periodRates(app.ctx.analysis.list, { now: Date.now(), range: 90, complete: false });
  assert.equal(r.comparable, false, '30 posts do not reach back 180 days');
  const home = kpi(app.main(), EN.t('home.glance_save_share_rate'));
  assert.equal(home.change, null, 'Home: no up/down');
  app.window.location.hash = '#/results';
  app.fire('hashchange');
  await settle(20);
  const results = kpi(app.main(), EN.t('results.kpi_save_share_rate'));
  assert.equal(results.change, null, 'Results: no up/down');
  assert.equal(home.value, results.value);
});

test('R3: the latest-posts note names how many posts the list was drawn from', () => {
  const T = analysis.THRESHOLDS;
  // 12 settled posts, none in the last 7 days: the list falls back to the latest ones.
  const list = Array.from({ length: 12 }, (_, i) => media({ ageDays: 10 + i }));
  const r = analysis.pullingFor(list, { followers: 1000, now: NOW, since: NOW - 7 * DAY });
  assert.equal(r.latest, true);
  assert.equal(r.from, Math.min(12, T.pullCount * 3));
  assert.ok(r.items.length <= T.pullCount);
  assert.notEqual(r.from, r.items.length, 'the note is not the number shown');
  // Posts exist but none is settled: nothing to draw from.
  const fresh = analysis.pullingFor([media({ ageDays: 0.5 })], { followers: 1000, now: NOW, since: NOW - 7 * DAY });
  assert.equal(fresh.items.length, 0);
  assert.equal(fresh.from, 0);
});

test('R3: on Home, posts that are all too new say "no data yet", not "no posts"', async () => {
  const app = boot({ hash: '#/home' });
  await settle(150);
  // Every post is younger than 48 h.
  app.ctx.analysis.list.forEach((m) => { m.ts = Date.now() - 3600000; });
  app.fire('hashchange');
  await settle(20);
  const empty = all(app.main(), (n) => n.attrs['data-testid'] === 'pull-empty')[0];
  assert.ok(empty, 'the empty line shows');
  assert.ok(empty.textContent.includes(EN.t('results.empty_title')), empty.textContent);
  assert.ok(!empty.textContent.includes(EN.t('posts.empty')));
});

test('M2: Keep/Stop compare with the 90-day saves-and-shares number, and Home labels them "last 90 days"', async () => {
  const app = boot({ hash: '#/home' });
  await settle(150);
  assert.equal(app.ctx.mode, 'demo');
  const list = app.ctx.analysis.list;
  const r90 = analysis.periodRates(list, { now: Date.now(), range: 90, complete: app.ctx.data('media').complete });
  assert.ok(r90.enough, 'the example has enough posts in 90 days');
  const res = app.ctx.analysis.result;
  const items = res.keep.concat(res.stop).filter((f) => f.vars && f.vars.OTHER_RATE != null);
  assert.ok(items.length, 'the example has Keep/Stop items with a comparison');
  for (const f of items) assert.equal(f.vars.OTHER_RATE, r90.cur, f.key);
  // Whatever period the glance shows, both cards say which period they are about.
  for (const range of [7, 28]) {
    app.ctx.setRange(range);
    await settle(150);
    app.window.location.hash = '#/home';
    app.fire('hashchange');
    await settle(20);
    for (const id of ['keep-block', 'stop-block']) {
      const card = all(app.main(), (n) => n.attrs && n.attrs['data-testid'] === id)[0];
      assert.ok(card, id);
      assert.ok(card.textContent.includes(EN.t('app.range_90')), id + ' at range ' + range);
    }
    const glance = all(app.main(), (n) => n.attrs && n.attrs['data-testid'] === 'glance-title')[0];
    assert.equal(glance.textContent, EN.t(range === 7 ? 'home.glance_title' : 'app.range_' + range), 'M11: the glance heading names the period');
  }
});

test('S5: when the posts fail to reload and older ones are shown, Home marks the rate as not fresh', async () => {
  const { liveStorage, graph, notJson, byTestid } = require('./shell.js');
  const local = liveStorage();
  const first = boot({ hash: '#/home', only: 'home', local, fetch: graph().make });
  await settle(150);
  assert.equal(first.ctx.mode, 'live');
  assert.equal(byTestid(first.main(), 'glance-rate-stale').length, 0, 'fresh: no marker');
  const g = graph();
  const failMedia = (window) => { const f = g.make(window); return (url, init) => (/\/media\?/.test(String(url)) ? Promise.resolve(notJson(503)) : f(url, init)); };
  const app = boot({ hash: '#/home', only: 'home', local, fetch: failMedia });
  await settle(150);
  await app.ctx.actions.refresh().catch(() => {});
  await settle(50);
  const media = app.ctx.section('media');
  assert.equal(media.status, 'error');
  assert.ok(media.data, 'older posts are kept');
  app.ctx.rerender();
  await settle(5);
  assert.equal(byTestid(app.main(), 'glance-rate-stale').length, 1, 'the marker shows');
  assert.ok(byTestid(app.main(), 'glance-rate').length, 'the rate card is still there');
});

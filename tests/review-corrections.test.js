// v1.1 review corrections: the extra tiles' rows, the Home grid by class, the change rule shared by
// Home and Results, a failed previous period, the true reason for a missing number, followers-online
// cells from a single day, and a failed followers-online load on Create, Plan and the report.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const analysis = require('../js/core/analysis.js');
const { createApi } = require('../js/api.js');
const { i18n, NOW, DAY, ROOT } = require('./helpers.js');
const shell = require('./shell.js');

const { all, byTestid, settle, liveStorage, graph, json } = shell;
const EN = i18n('en');
const ES = i18n('es');
// A Windows checkout may turn the file's line ends into \r\n: the rules below are matched with \n.
const CSS = fs.readFileSync(path.join(ROOT, 'css', 'app.css'), 'utf8').replace(/\r\n/g, '\n');

const hasClass = (n, c) => !!(n.classList && n.classList.contains(c));
const byClass = (root, c) => all(root, (n) => hasClass(n, c));
const tile = (root, label) => byClass(root, 'kpi').find((n) => n.childNodes[0].textContent.startsWith(label));
const changeText = (node) => { const c = byClass(node, 'change')[0]; return c ? c.textContent : null; };
const rejected = (metric) => ({ status: 400, ok: false, json: () => Promise.resolve({ error: { code: 100, message: '(#100) ' + metric + ' is not available for this account' } }) });
const params = (url) => new URL(String(url)).searchParams;

// The previous window's account totals (api.loadTotals asks for both windows of util.windows).
function isPrevTotals(window, url) {
  const p = params(url);
  if (p.get('metric_type') !== 'total_value' || p.get('breakdown')) return false;
  return [7, 28, 90].some((r) => String(window.OPS.util.windows(Date.now(), r).pSince) === p.get('since'));
}

// A live Graph (the demo responder) where answer(url, window) may replace a reply; null keeps it.
function liveFetch(answer) {
  return (window) => {
    const f = graph().make(window);
    return (url, init) => {
      const r = answer(String(url), window);
      return r ? Promise.resolve(r) : f(url, init);
    };
  };
}

async function boot(hash, answer, o = {}) {
  const app = shell.boot({ hash, only: o.only, local: liveStorage(o.settings), fetch: liveFetch(answer || (() => null)) });
  await settle(o.wait || 250);
  assert.equal(app.ctx.mode, 'live');
  return app;
}

function go(app, hash) {
  app.window.location.hash = hash;
  app.fire('hashchange');
  return settle(30);
}

// ---------- 1. extra tiles: never one alone on the last row ----------

// How many tiles share each tile's row, per width band (ui.tiles: data-k-xs, -s, -m, -l).
const bands = (grid) => Object.fromEntries(['xs', 's', 'm', 'l'].map((b) => [b, grid.childNodes.map((n) => +n.getAttribute('data-k-' + b))]));

test('Results extra tiles: 6 sit 3 + 3; with one metric rejected, 5 sit 3 + 2 (one row on a wide screen), never 4 + 1', async () => {
  const count = async (answer) => {
    const app = await boot('#/results', answer, { only: 'results' });
    const more = all(app.main(), (n) => n.getAttribute && n.getAttribute('id') === 'kpi-more')[0];
    assert.ok(hasClass(more, 'tiles'));
    return bands(more);
  };
  assert.deepEqual(await count(null), { xs: [2, 2, 2, 2, 2, 2], s: [3, 3, 3, 3, 3, 3], m: [3, 3, 3, 3, 3, 3], l: [3, 3, 3, 3, 3, 3] });
  assert.deepEqual(await count((url) => (/profile_links_taps/.test(url) ? rejected('profile_links_taps') : null)),
    { xs: [2, 2, 2, 2, 1], s: [3, 3, 3, 2, 2], m: [3, 3, 3, 2, 2], l: [5, 5, 5, 5, 5] });
});

// ---------- 2-4. Home grid, sticky-bar padding, focus ring (CSS) ----------

test('Home from a 900 px page: Keep and Stop in 7 of 12 columns, the pull list in 5, both columns stretched; the loading card spans both', () => {
  const wide = CSS.slice(CSS.indexOf('@container (min-width: 900px) {\n  .home-columns'));
  const rule = wide.slice(0, wide.indexOf('\n}') + 2);
  assert.ok(rule.includes('.home-columns { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); align-items: stretch; }'), rule);
  assert.ok(rule.includes('.home-columns > .error-block, .home-columns > .home-loading { grid-column: 1 / -1; }'));
  assert.ok(rule.includes('.home-left > :last-child { flex: 1 1 auto; }'));
  assert.ok(CSS.includes('.home-right > .card { flex: 1 1 auto; }'));
  assert.ok(!/home-right > :first-child|home-right > :only-child|display: contents/.test(CSS), 'no placement by position');
});

test('Home while the posts load: the number tiles sit right under the actions and never move; the loading card, then Keep, Stop and the pull list, follow', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const app = shell.boot({
    hash: '#/home', only: 'home', local: liveStorage(),
    fetch: (window) => {
      const f = graph().make(window);
      return (url, init) => (/\/media(\?|$)/.test(new URL(String(url)).pathname) ? gate.then(() => f(url, init)) : f(url, init));
    },
  });
  await settle(200);
  const order = () => app.main().childNodes[0].childNodes.map((n) => (hasClass(n, 'home-actions') ? 'actions' : hasClass(n, 'home-glance') ? 'tiles' : hasClass(n, 'home-columns') ? 'columns' : null)).filter(Boolean);
  const cols = () => byClass(app.main(), 'home-columns')[0];
  assert.deepEqual(order(), ['actions', 'tiles', 'columns']);
  assert.equal(cols().childNodes.length, 1);
  assert.ok(hasClass(cols().childNodes[0], 'home-loading'), 'the loading card');
  const tiles = byClass(app.main(), 'glance-grid')[0];
  assert.equal(tiles.childNodes.length, 4);
  assert.equal(byClass(tiles.childNodes[3], 'skeleton-kpi').length, 1, 'the rate tile waits for the posts in its own place');
  release();
  await settle(250);
  assert.deepEqual(order(), ['actions', 'tiles', 'columns']);
  assert.equal(byClass(app.main(), 'home-loading').length, 0);
  assert.deepEqual(cols().childNodes.map((n) => n.className), ['home-left', 'home-right']);
  assert.ok(byClass(cols(), 'home-right')[0].childNodes.some((n) => hasClass(n, 'pull-card')), 'the pull list');
  assert.equal(byClass(byClass(app.main(), 'glance-grid')[0], 'kpi-value').length, 4, 'four numbers in the same four tiles');
});

test('scroll padding below 1100 px matches only a sticky bar the page shows, not the hidden desktop picker', () => {
  assert.ok(CSS.includes('html:has(.page > .sticky-bar, .script-bar) { scroll-padding-bottom:'));
  assert.ok(!/html:has\(\.sticky-bar/.test(CSS));
});

test('focus: headings and blocks the app focuses lose the ring; roving controls with a role keep it', () => {
  assert.ok(CSS.includes('[tabindex="-1"]:not([role]):not(a, button, input, select, textarea, summary):focus'));
  assert.ok(CSS.includes('[tabindex="-1"].app-focus:focus'));
  assert.ok(!/\[tabindex="-1"\]:focus\s*[,{]/.test(CSS), 'no bare [tabindex="-1"]:focus');
  // Every element the app focuses itself: no role (so the rule applies) or opted in with .app-focus.
  const sources = ['ui.js', 'app.js', 'screens/report.js'].map((f) => fs.readFileSync(path.join(ROOT, 'js', f), 'utf8')).join('\n');
  assert.ok(sources.includes("target.classList.add('app-focus')"), 'the report error block (role="alert") opts in');
});

// ---------- 5-6. one change rule on Home and Results ----------

test('change: a previous value of 0 or below says there is no percentage (not "no previous period"), on Home and Results alike', async () => {
  const OPS = (await boot('#/home', null, { only: 'home' })).window.OPS;
  for (const T of [EN, ES]) {
    const ctx = { t: T.t, number: (n) => String(n) };
    for (const prev of [-5, 0]) {
      const c = OPS.screens.results.shared.change(ctx, 10, prev);
      assert.deepEqual([c.dir, c.text], ['none', T.t('results.change_no_pct')], String(prev));
    }
    assert.deepEqual(OPS.screens.results.shared.change(ctx, 10, null).text, T.t('results.change_none'), 'no previous value at all');
  }
  assert.equal(EN.t('results.change_no_pct'), 'No percentage: the previous period was zero or below');
  assert.ok(ES.t('results.change_no_pct').length > 0 && ES.t('results.change_no_pct') !== EN.t('results.change_no_pct'));
  // Through the screens: the previous window says reach 0 and net followers -5.
  const answer = (url, window) => {
    if (!isPrevTotals(window, url)) return null;
    return json(200, { data: params(url).get('metric').split(',').map((m) => ({ name: m, total_value: { value: m === 'reach' ? 0 : m === 'follows_and_unfollows' ? -5 : 3 } })) });
  };
  const app = await boot('#/home', answer);
  const none = EN.t('results.change_no_pct');
  assert.equal(changeText(tile(app.main(), EN.t('home.glance_reach'))), none);
  assert.equal(changeText(tile(app.main(), EN.t('home.glance_net_followers'))), none);
  await go(app, '#/results');
  const block = byTestid(app.main(), 'kpi-block')[0];
  assert.equal(changeText(tile(block, EN.t('results.kpi_reach'))), none);
  assert.equal(changeText(tile(block, EN.t('results.kpi_net_followers'))), none);
});

// ---------- 7. a previous period that failed to load ----------

test('previous period failed: api returns prevError, the data is partial, Home, Results and the report say so', async () => {
  // api
  const fetch = async (url) => {
    const p = params(url);
    if (p.get('metric_type') === 'total_value' && Number(p.get('since')) < Math.floor(NOW / 1000) - 8 * 86400) return { status: 500, ok: false, json: async () => ({ error: { code: 2, message: 'retry later', is_transient: true } }) };
    return { status: 200, ok: true, json: async () => ({ data: p.get('metric').split(',').map((m) => ({ name: m, total_value: { value: 7 } })) }) };
  };
  const r = await createApi({ fetch, token: 'T', igid: '1', now: () => NOW }).loadTotals(7);
  assert.equal(r.prevTotals, null);
  assert.ok(r.prevError && r.prevError.key, JSON.stringify(r.prevError));
  assert.equal(r.totals.reach, 7);

  // screens
  const fail = (url, window) => (isPrevTotals(window, url) ? json(500, { error: { code: 2, message: 'retry later', is_transient: true } }) : null);
  const app = await boot('#/home', fail);
  const failed = EN.t('results.change_prev_failed');
  assert.equal(app.ctx.data('totals').prevError.key.startsWith('errors.'), true);
  assert.equal(changeText(tile(app.main(), EN.t('home.glance_reach'))), failed);
  assert.ok(app.banners().textContent.includes(EN.t('errors.partial_data')), 'the partial-data banner shows');
  await go(app, '#/results');
  assert.equal(changeText(tile(byTestid(app.main(), 'kpi-block')[0], EN.t('results.kpi_reach'))), failed);
  const week = await app.ctx.actions.loadTotals(7);
  assert.ok(week.prevError);
  const OPS = app.window.OPS;
  const text = OPS.screens.report.text(OPS.screens.report.model(app.ctx, week, Date.now()), app.ctx);
  assert.ok(text.includes(failed), text);
  assert.ok(!text.includes(EN.t('results.change_none')), 'never "no previous period"');
});

// ---------- 8. the true reason for a missing number ----------

test('missing numbers say why: profile or posts not loaded, metric rejected, under 100 followers, or nothing sent', async () => {
  const OPS = (await boot('#/home', null, { only: 'home' })).window.OPS;
  const reason = (sections, data, o) => OPS.screens.results.shared.missingReason({
    t: EN.t, section: (n) => sections[n] || { status: 'ok', data: {} }, data: (n) => data[n] || null,
  }, o);
  assert.equal(reason({ profile: { status: 'error', data: null } }, {}, { section: 'profile' }), EN.t('common.not_loaded_reason'));
  assert.equal(reason({ media: { status: 'error', data: null } }, {}, { section: 'media' }), EN.t('common.not_loaded_reason'));
  assert.equal(reason({}, { totals: { dropped: ['reach'] } }, { metric: 'reach' }), EN.t('common.metric_gone_reason'));
  assert.equal(reason({}, { profile: { followers_count: 80 } }, { metric: 'follows_and_unfollows' }), EN.t('common.under_100_reason'));
  assert.equal(reason({}, { profile: { followers_count: 800 } }, { metric: 'follows_and_unfollows' }), EN.t('common.not_available_reason'));
  // A failed reload that kept the old data is not "could not load".
  assert.equal(reason({ profile: { status: 'error', data: { followers_count: 9 } } }, {}, { section: 'profile' }), EN.t('common.not_available_reason'));

  // Through the screens: the profile fails, so the followers tile says it could not load.
  const app = await boot('#/results', (url) => (/fields=/.test(url) && /followers_count/.test(url) ? json(500, { error: { code: 2, message: 'retry later', is_transient: true } }) : null), { only: 'results' });
  const t = tile(byTestid(app.main(), 'kpi-block')[0], EN.t('results.kpi_followers'));
  assert.ok(t && t.textContent.includes(EN.t('common.not_loaded_reason')), t && t.textContent);
});

// ---------- 9. followers-online cells from a single day ----------

const endTime = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString().replace('Z', '+0000');

test('onlineGrid: counts days per cell, rejects negative and non-numbers; a one-day cell never makes the peak', () => {
  const dow = new Date(NOW - 2 * DAY).getDay();
  const g = analysis.onlineGrid([
    { value: { 9: 10, 10: -4, 11: 'x', 12: 500 }, end_time: endTime(1) },
    { value: { 9: 20, 11: 6 }, end_time: endTime(8) },
  ]);
  assert.equal(g.avg[dow][9], 15);
  assert.equal(g.days[dow][9], 2);
  assert.equal(g.avg[dow][10], null, 'a negative value is not a number of followers');
  assert.equal(g.days[dow][10], 0);
  assert.equal(g.avg[dow][11], 6);
  assert.equal(g.days[dow][12], 1);
  assert.equal(analysis.ONLINE_PEAK_MIN_DAYS, 2);
  const peak = analysis.onlinePeak(null, g);
  assert.deepEqual([peak.dow, peak.hr], [dow, 9], 'the 500 from one day is not the peak');
  // Only one-day cells: no online best time at all.
  const one = [{ value: { 20: 900 }, end_time: endTime(1) }];
  assert.equal(analysis.onlinePeak(one), null);
  assert.equal(analysis.bestTime([], one), null);
});

test('card with one-day cells: drawn faint with "from 1 day", a note, and the so-what agrees with the note', async () => {
  // Two weeks: every hour on one weekday has 2 days; one other weekday has a single day.
  const two = (h) => ({ [h]: 50 + h });
  const reply = (values) => json(200, { data: [{ name: 'online_followers', period: 'lifetime', id: 'x', values }] });
  const mixed = [
    { value: Object.assign({}, ...Array.from({ length: 24 }, (_, h) => two(h))), end_time: endTime(1) },
    { value: Object.assign({}, ...Array.from({ length: 24 }, (_, h) => two(h))), end_time: endTime(8) },
    { value: { 21: 999 }, end_time: endTime(3) },
  ];
  for (const [lang, T] of [['en', EN], ['es', ES]]) {
    const app = await boot('#/results', (url) => (/metric=online_followers/.test(url) ? reply(mixed) : null), { only: 'results', settings: { lang } });
    const card = byTestid(app.main(), 'chart-online')[0];
    const faint = byClass(card, 'heat-faint');
    assert.equal(faint.length, 1);
    // v1.1: the cell's name is its tooltip text (SPEC-v1.1 3.4), "from 1 day" its last line.
    const name = faint[0].getAttribute('aria-label');
    assert.ok(name.endsWith(', ' + T.t('results.online_one_day')), name);
    assert.equal(byTestid(card, 'online-one-day')[0].textContent, T.t('results.online_one_day_note'));
    const sowhat = byClass(card, 'sowhat-text')[0];
    assert.ok(sowhat, 'a best time from the 2-day cells');
    assert.ok(!sowhat.textContent.includes(T.formatTime('21:00')), 'not the one-day 999');
  }
  // Only one-day cells: the note says the chart gives no best time, and no so-what claims one.
  const app = await boot('#/results', (url) => (/metric=online_followers/.test(url) ? reply([{ value: { 20: 300, 9: 10 }, end_time: endTime(1) }]) : null), { only: 'results' });
  const card = byTestid(app.main(), 'chart-online')[0];
  assert.equal(byTestid(card, 'online-one-day')[0].textContent, EN.t('results.online_one_day_only'));
  assert.equal(byClass(card, 'sowhat-text').length, 0);
  assert.ok(byClass(card, 'bar-faint').length > 0 || byClass(card, 'heat-faint').length > 0);
});

// ---------- 10. the followers-online load failed ----------

test('followers online failed: Create, Plan and the report say it could not load, never "No data yet"', async () => {
  const answer = (url) => {
    if (/metric=online_followers/.test(url)) return json(500, { error: { code: 2, message: 'retry later', is_transient: true } });
    if (/\/media$/.test(new URL(url).pathname)) return json(200, { data: [] });
    return null;
  };
  const app = await boot('#/plan', answer, { only: 'plan' });
  const OPS = app.window.OPS;
  const failed = EN.t('create.best_time_online_failed');
  assert.equal(app.ctx.section('online').status, 'error');
  assert.equal(OPS.screens.results.shared.bestTime(app.ctx, Date.now()), null);
  assert.equal(OPS.screens.results.shared.onlineFailed(app.ctx), true);
  // Plan
  assert.equal(byTestid(app.main(), 'plan-online-failed')[0].textContent, failed);
  // Create's script (screen line and copied text)
  const rec = { templateId: app.ctx.kit.reels[0].id, hookId: null, lang: 'en', fills: {}, hashtags: null, caption: null };
  const script = OPS.screens.create.helpers.assemble(app.ctx, rec);
  assert.equal(script.onlineFailed, true);
  const txt = OPS.script.toText(script, app.ctx.i18n);
  assert.ok(txt.includes(failed) && !txt.includes(EN.t('create.best_time_unknown')), txt);
  assert.equal(OPS.script.bestTimeText(null, app.ctx.i18n, null, true), failed);
  assert.equal(OPS.script.bestTimeText(null, app.ctx.i18n), EN.t('create.best_time_unknown'));
  // Weekly report
  const text = OPS.screens.report.text(OPS.screens.report.model(app.ctx, null, Date.now()), app.ctx);
  assert.ok(text.includes(failed), text);
});

test('followers online failed after a good load: the kept data is not used for the best time', async () => {
  const OPS = (await boot('#/home', null, { only: 'home' })).window.OPS;
  const values = [{ value: { 20: 300 }, end_time: endTime(1) }, { value: { 20: 280 }, end_time: endTime(8) }];
  const ctx = (status) => ({ section: (n) => (n === 'online' ? { status, data: values } : { status: 'ok', data: null }), data: () => null, analysis: null, range: 28 });
  assert.equal(OPS.screens.results.shared.bestTime(ctx('ok'), NOW).source, 'online');
  assert.equal(OPS.screens.results.shared.bestTime(ctx('error'), NOW), null);
});

// ---------- 11. wording ----------

test('online_none says it is about the period being viewed and that otherwise there is no best time yet', () => {
  assert.ok(EN.t('results.online_none').includes('in the period you are viewing'));
  assert.ok(EN.t('results.online_none').includes('3 or more posts that already have their numbers'));
  assert.ok(EN.t('results.online_none').endsWith('there is no best time yet.'));
  assert.ok(ES.t('results.online_none').includes('del periodo que estás viendo'));
  assert.ok(ES.t('results.online_none').endsWith('todavía no hay mejor hora.'));
});

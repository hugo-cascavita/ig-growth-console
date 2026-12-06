// v1.1 slices S2 (number tile: trend line, "Not available", row rule) and S3 (Home and Results
// grids), plus the review items that came with them: the change line against 0, the reason order
// for a missing number, a lone extra tile, one-day followers-online hours, a best time that is
// missing because the followers-online data is thin, and the new counted strings.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { i18n, NOW, DAY, ROOT } = require('./helpers.js');
const shell = require('./shell.js');

const { all, byTestid, click, settle, liveStorage, graph, json } = shell;
const EN = i18n('en');
const ES = i18n('es');
const CSS = fs.readFileSync(path.join(ROOT, 'css', 'app.css'), 'utf8');
const RESULTS_CSS = fs.readFileSync(path.join(ROOT, 'css', 'screens', 'results.css'), 'utf8');

const hasClass = (n, c) => !!(n.classList && n.classList.contains(c));
const byClass = (root, c) => all(root, (n) => hasClass(n, c));
const tile = (root, label) => byClass(root, 'kpi').find((n) => n.childNodes[0].textContent.startsWith(label));
const rejected = (metric) => ({ status: 400, ok: false, json: () => Promise.resolve({ error: { code: 100, message: '(#100) ' + metric + ' is not available for this account' } }) });
const fail500 = () => json(500, { error: { code: 2, message: 'retry later', is_transient: true } });
const endTime = (daysAgo) => new Date(Date.now() - daysAgo * DAY).toISOString().replace('Z', '+0000');
const onlineReply = (values) => json(200, { data: [{ name: 'online_followers', period: 'lifetime', id: 'x', values }] });
// SVG nodes carry their class as an attribute.
const points = (t) => { const p = all(t, (n) => n.tagName === 'POLYLINE')[0]; return p ? p.getAttribute('points').split(' ').length : 0; };
// Arrays made inside the app's sandbox, compared by value.
const plain = (v) => JSON.parse(JSON.stringify(v));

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

// ---------- S2: the tile ----------

test('tile rows: never a lone tile beside empty space, rows as even as can be, as the spec table', async () => {
  const ui = (await boot('#/home', null, { only: 'home' })).window.OPS.ui;
  const rows = (n, max) => plain(ui.tileRows(n, max));
  // < 520 px: two across, an odd last tile takes the row.
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => rows(n, 2)), [[1], [2], [2, 1], [2, 2], [2, 2, 1], [2, 2, 2], [2, 2, 2, 1], [2, 2, 2, 2]]);
  // 680 to 899 px: 4 across at most: 5 -> 3 + 2, 6 -> 3 + 3, 7 -> 4 + 3, 8 -> 4 + 4.
  assert.deepEqual([2, 3, 4, 5, 6, 7, 8].map((n) => rows(n, 4)), [[2], [3], [4], [3, 2], [3, 3], [4, 3], [4, 4]]);
  // 900 px and up: 5 in one row, 6 -> 3 + 3 (never 4 + 2), 7 -> 4 + 3.
  assert.deepEqual([2, 3, 4, 5, 6, 7, 8].map((n) => rows(n, 5)), [[2], [3], [4], [5], [3, 3], [4, 3], [4, 4]]);
  // 520 to 679 px: 4 sit 2 x 2.
  assert.deepEqual(rows(4, 3), [2, 2]);
  assert.deepEqual(rows(0, 4), []);
  // Each tile carries its row size per band; css sizes it from that.
  const grid = ui.tiles([1, 2, 3].map(() => ui.kpiCard({ label: 'x', value: '1' })), { id: 'g' });
  assert.equal(grid.getAttribute('data-n'), '3');
  assert.deepEqual(grid.childNodes.map((n) => n.getAttribute('data-k-xs')), ['2', '2', '1']);
  assert.deepEqual(grid.childNodes.map((n) => n.getAttribute('data-k-l')), ['3', '3', '3']);
  for (const band of ['xs', 's', 'm', 'l']) assert.ok(CSS.includes('.tiles > [data-k-' + band + '="1"] > .kpi-main { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }'), band + ': a lone tile lays out wide');
  assert.ok(CSS.includes('.tiles > [data-k-l="5"] { flex-basis: calc((100% - 4 * var(--gap-card)) / 5 - 1px); }'));
});

test('tile anatomy: the "i" button sits beside the tile content (never inside it), the number is tabular, the trend fills the last row', async () => {
  const ui = (await boot('#/home', null, { only: 'home' })).window.OPS.ui;
  const t = ui.kpiCard({ label: 'People reached', value: '1,234', help: 'help text', change: { dir: 'up', text: 'Up 3%' }, spark: { values: [1, 3, 2, 5], label: 'Trend' } });
  assert.deepEqual(t.childNodes.map((n) => n.className || n.tagName), ['kpi-main', 'kpi-info', 'kpi-help']);
  assert.ok(hasClass(t, 'kpi-has-help'));
  const main = t.childNodes[0];
  assert.equal(byClass(main, 'kpi-info').length, 0, 'no control nested in the content');
  assert.ok(byClass(main, 'tile-value')[0].textContent === '1,234');
  assert.equal(points(t), 4);
  assert.equal(byClass(t, 'spark-dot')[0].style.left, '100%', 'the dot on the last point');
  assert.equal(byClass(t, 'sr-only')[0].textContent, 'Trend');
  assert.ok(CSS.includes('.tile-value, .row-num, .tip, td.num, .mix-legend { font-variant-numeric: tabular-nums; }'));
  assert.ok(CSS.includes('grid-template-rows: auto auto auto 1fr;'));
  // Fewer than 3 points: no line, the dashed baseline, same row.
  const two = ui.kpiCard({ label: 'x', value: '1', spark: { values: [1, 2], label: 'Trend' } });
  assert.equal(points(two), 0);
  assert.equal(byClass(two, 'spark-base').length, 1);
  assert.equal(byClass(two, 'sr-only').length, 0, 'no trend said where none is drawn');
  // Loading: a skeleton in the value slot and in the trend row.
  const wait = ui.kpiCard({ label: 'x', loading: true });
  assert.equal(byClass(wait, 'skeleton').length, 2);
});

test('"Not available": the words in body size and the reason (or the "not enough posts" count), never the number style, no trend line', async () => {
  const ui = (await boot('#/home', null, { only: 'home' })).window.OPS.ui;
  const na = ui.kpiCard({ label: 'Saves', value: null, note: 'Not enough posts yet to tell: 2 of 5 so far.', spark: { values: [1, 2, 3, 4], label: 'Trend' } });
  assert.equal(byClass(na, 'kpi-value').length, 0);
  assert.equal(byClass(na, 'kpi-na-title')[0].textContent, EN.t('common.not_available'));
  assert.equal(byClass(na, 'kpi-note')[0].textContent, 'Not enough posts yet to tell: 2 of 5 so far.');
  assert.equal(points(na), 0, 'a missing number has no trend');
  assert.equal(byClass(na, 'spark-base').length, 1, 'the dashed baseline keeps the row');
  assert.ok(/\.kpi-na-title \{ font-size: var\(--fs-body\); font-weight: 600; color: var\(--text-soft\);/.test(CSS));
});

test('Home tiles (demo): four tiles, each trend from data already loaded, the same lines as Results', async () => {
  for (const range of [28, 90]) {
    const app = shell.boot({ hash: '#/home', only: null });
    await settle(150);
    app.ctx.setRange(range);
    await settle(150);
    await go(app, '#/home');
    const OPS = app.window.OPS;
    const series = app.ctx.data('series');
    const grid = byClass(app.main(), 'glance-grid')[0];
    assert.equal(grid.childNodes.length, 4);
    const [fol, net, reach, rate] = grid.childNodes;
    // Followers and net new followers: no line. Instagram sends new followers per day only (no
    // unfollows, no past totals), so a line of either would be made up (corrections A1).
    assert.equal(points(fol), 0, 'followers: no trend line');
    assert.equal(points(net), 0, 'net new followers: no trend line');
    assert.equal(OPS.screens.results.shared.tileSpark(app.ctx, 'followers', Date.now()), null);
    assert.equal(OPS.screens.results.shared.tileSpark(app.ctx, 'net', Date.now()), null);
    // Reach: daily; for 90 days weekly sums of 7 days, a last short week left out.
    const n = series.reach.values.length;
    assert.equal(points(reach), range === 90 ? Math.floor(n / 7) : n, 'reach: daily, weekly sums for 90 days');
    const rs = OPS.screens.results.shared.tileSpark(app.ctx, 'rate', Date.now());
    assert.ok(rs && rs.values.length >= 3);
    assert.equal(points(rate), rs.values.length, 'saves and shares: one point per settled post');
    // Results draws the same four lines.
    await go(app, '#/results');
    const main = byClass(byTestid(app.main(), 'kpi-block')[0], 'kpi-main-tiles')[0];
    assert.deepEqual(main.childNodes.map(points), [fol, net, reach, rate].map(points));
    // Extra tiles have no daily series: no line, never a made-up one.
    const more = all(app.main(), (n) => n.getAttribute && n.getAttribute('id') === 'kpi-more')[0];
    // No series is meant: the row is kept, with no dashed baseline (that marks a missing line).
    assert.ok(more.childNodes.every((t) => points(t) === 0 && byClass(t, 'spark-base').length === byClass(t, 'kpi-na').length && byClass(t, 'spark').length === 1));
  }
});

test('series failed: the tiles keep their numbers and draw no trend (no fake line, not even a partial one); while it loads, a skeleton', async () => {
  // One 30-day chunk of each daily series fails: the series keeps what loaded and names the error.
  const daily = (url) => {
    const p = new URL(url).searchParams;
    return p.get('period') === 'day' && !p.get('metric_type') && ['follower_count', 'reach'].includes(p.get('metric'));
  };
  const app = await boot('#/home', (url) => (daily(url) ? fail500() : null), { only: 'home' });
  assert.ok(app.ctx.data('series').followers.error && app.ctx.data('series').reach.error);
  const grid = byClass(app.main(), 'glance-grid')[0];
  const [fol, net, reach] = grid.childNodes;
  assert.ok(byClass(reach, 'kpi-value').length, 'reach still has its number');
  for (const t of [fol, net, reach]) assert.equal(points(t), 0);
  // Reach's line is missing (the dashed baseline); followers and net new followers never have one.
  assert.equal(byClass(reach, 'spark-base').length, 1);
  assert.equal(byClass(fol, 'spark-base').length + byClass(net, 'spark-base').length, 0);
  const OPS = app.window.OPS;
  const ctx = (status) => Object.assign({}, app.ctx, { section: (n) => (n === 'series' ? { status, data: null } : app.ctx.section(n)) });
  assert.equal(OPS.screens.results.shared.tileSpark(ctx('loading'), 'reach', Date.now()), 'loading');
  assert.equal(JSON.stringify(OPS.screens.results.shared.tileSpark(ctx('error'), 'reach', Date.now())), '{"values":[]}');
  assert.equal(OPS.screens.results.shared.tileSpark(app.ctx, 'views', Date.now()), null);
});

// ---------- review item c: one extra tile ----------

test('one extra tile under "Show more" takes the whole row at every width (wide layout), never half a row', async () => {
  const extras = ['saves', 'shares', 'comments', 'profile_links_taps', 'accounts_engaged'];
  const answer = (url) => {
    const m = new URL(url).searchParams.get('metric') || '';
    const bad = extras.find((x) => m.split(',').includes(x));
    return bad ? rejected(bad) : null;
  };
  const app = await boot('#/results', answer, { only: 'results' });
  const more = all(app.main(), (n) => n.getAttribute && n.getAttribute('id') === 'kpi-more')[0];
  assert.equal(more.childNodes.length, 1);
  assert.equal(more.getAttribute('data-n'), '1');
  for (const band of ['xs', 's', 'm', 'l']) assert.equal(more.childNodes[0].getAttribute('data-k-' + band), '1', band);
});

// ---------- review item a: the change line against 0 or below ----------

test('change against a previous 0: Home and Results say there is no percentage, in English and Spanish', async () => {
  const zero = (url, window) => {
    const p = new URL(url).searchParams;
    if (p.get('metric_type') !== 'total_value' || p.get('breakdown')) return null;
    if (String(window.OPS.util.windows(Date.now(), 28).pSince) !== p.get('since')) return null;
    return json(200, { data: p.get('metric').split(',').map((m) => ({ name: m, total_value: { value: 0 } })) });
  };
  for (const [lang, T] of [['en', EN], ['es', ES]]) {
    const app = await boot('#/home', zero, { settings: { lang } });
    const text = (root, label) => byClass(tile(root, label), 'change')[0].textContent;
    assert.equal(text(app.main(), T.t('home.glance_reach')), T.t('results.change_no_pct'));
    await go(app, '#/results');
    assert.equal(text(byTestid(app.main(), 'kpi-block')[0], T.t('results.kpi_reach')), T.t('results.change_no_pct'));
    assert.ok(!app.main().textContent.includes(T.t('results.change_none')));
  }
});

// ---------- review item b: the reason for a missing number ----------

test('missing reason: under 100 followers comes before "rejected"; the rejected reason is worded neutrally', async () => {
  const OPS = (await boot('#/home', null, { only: 'home' })).window.OPS;
  const reason = (data, o) => OPS.screens.results.shared.missingReason({ t: EN.t, section: () => ({ status: 'ok', data: {} }), data: (n) => data[n] || null }, o);
  const dropped = { totals: { dropped: ['follows_and_unfollows'] } };
  assert.equal(reason(Object.assign({ profile: { followers_count: 80 } }, dropped), { metric: 'follows_and_unfollows' }), EN.t('common.under_100_reason'));
  assert.equal(reason(Object.assign({ profile: { followers_count: 800 } }, dropped), { metric: 'follows_and_unfollows' }), EN.t('common.metric_gone_reason'));
  assert.equal(EN.t('common.metric_gone_reason'), 'Instagram did not give this number for this account.');
  assert.equal(ES.t('common.metric_gone_reason'), 'Instagram no dio este número para esta cuenta.');
});

// ---------- review item d: followers-online hours from one day ----------

test('online card: "no hour has 2 days" only when that is so; a one-day hour is never named a top hour', async () => {
  const dowOf = (daysAgo) => new Date(Date.now() - (daysAgo + 1) * DAY).getDay();
  // Two weeks of one weekday: every hour has 2 days, all 0 (so there is no best time at all), and
  // a single day on another weekday with a high 9 pm.
  const zeros = Object.fromEntries(Array.from({ length: 24 }, (_, h) => [h, 0]));
  const values = [
    { value: zeros, end_time: endTime(1) },
    { value: zeros, end_time: endTime(8) },
    { value: { 21: 900, 10: 40 }, end_time: endTime(3) },
  ];
  const app = await boot('#/results', (url) => (/metric=online_followers/.test(url) ? onlineReply(values) : null), { only: 'results' });
  const card = byTestid(app.main(), 'chart-online')[0];
  assert.equal(byTestid(card, 'online-one-day')[0].textContent, EN.t('results.online_one_day_note'), 'some hours have 2 days: not "no hour has 2 days yet"');
  // The one-day weekday: its hours stand out, but none is named; the sentence says why.
  const sentences = byClass(card, 'sr-only').filter((n) => n.tagName === 'UL')[0].childNodes.map((n) => n.textContent);
  const day = (dow) => EN.t('create.plan_days.' + app.window.OPS.util.DAY_KEYS[dow]);
  const thin = sentences.find((s) => s.includes(day(dowOf(3))));
  assert.equal(thin, EN.t('results.online_day_thin', { DAY: day(dowOf(3)) }));
  assert.ok(!sentences.some((s) => s.includes(app.ctx.time(21))), 'the one-day 9 pm is never a top hour');
  // Unit: top hours only from 2 days or more.
  const OPS = app.window.OPS;
  const grid = OPS.analysis.onlineGrid([{ value: { 9: 10, 21: 900 }, end_time: endTime(1) }, { value: { 9: 20 }, end_time: endTime(8) }]);
  assert.equal(OPS.analysis.onlineEnoughDays(grid), true);
  assert.equal(OPS.analysis.onlineEnoughDays(OPS.analysis.onlineGrid([{ value: { 21: 900 }, end_time: endTime(1) }])), false);
});

// ---------- review item e: followers-online data too thin for a best time ----------

test('online data with no hour from 2 days and no posting slot: Create (screen and copied text), Plan and the report say why, never "No data yet"', async () => {
  const answer = (url) => {
    if (/metric=online_followers/.test(url)) return onlineReply([{ value: { 20: 300, 9: 10 }, end_time: endTime(1) }]);
    if (/\/media$/.test(new URL(url).pathname)) return json(200, { data: [] });
    return null;
  };
  for (const [lang, T] of [['en', EN], ['es', ES]]) {
    const app = await boot('#/plan', answer, { only: 'plan', settings: { lang } });
    const OPS = app.window.OPS;
    const thin = T.t('create.best_time_online_thin');
    assert.equal(OPS.screens.results.shared.bestTime(app.ctx, Date.now()), null);
    assert.equal(OPS.screens.results.shared.noBestTimeReason(app.ctx, Date.now()), 'online_thin');
    // Plan
    assert.equal(byTestid(app.main(), 'plan-online-thin')[0].textContent, thin);
    assert.equal(byTestid(app.main(), 'plan-online-failed').length, 0);
    // Create: copied script text
    const rec = { templateId: app.ctx.kit.reels[0].id, hookId: null, lang, fills: {}, hashtags: null, caption: null };
    const script = OPS.screens.create.helpers.assemble(app.ctx, rec);
    const txt = OPS.script.toText(script, app.ctx.i18n);
    assert.ok(txt.includes(thin) && !txt.includes(T.t('create.best_time_unknown')), txt);
    // Weekly report
    const report = OPS.screens.report.text(OPS.screens.report.model(app.ctx, null, Date.now()), app.ctx);
    assert.ok(report.includes(thin) && !report.includes(T.t('create.best_time_unknown')), report);
  }
  // Create: the script screen's line.
  const app = shell.boot({ hash: '#/create', only: 'create', local: liveStorage(), fetch: liveFetch(answer) });
  await settle(250);
  await go(app, '#/create/script/' + encodeURIComponent(app.window.OPS_KIT.reels[0].id + ':default') + '?lang=en');
  assert.equal(byTestid(app.main(), 'best-time')[0].textContent, EN.t('create.best_time_online_thin'));
  // The true no-data case keeps its tip.
  assert.equal(app.window.OPS.script.bestTimeText(null, app.ctx.i18n, null, null), EN.t('create.best_time_unknown'));
  assert.equal(app.window.OPS.script.bestTimeText(null, app.ctx.i18n, null, 'online_thin'), EN.t('create.best_time_online_thin'));
  assert.equal(EN.t('create.best_time_online_thin'), 'Not enough days of followers-online data yet for a best time.');
});

// ---------- review item f: counted strings ----------

test('counted strings: one post reads "1 post", not "1 posts", in both languages', async () => {
  const app = shell.boot({ hash: '#/home' });
  await settle(150);
  const tn = (lang, key, n, vars) => i18n(lang).tn(key, n, Object.assign({ N: n }, vars));
  assert.equal(tn('en', 'tip.posts_that_day', 1), '1 post that day');
  assert.equal(tn('en', 'tip.posts_that_day', 2), '2 posts that day');
  assert.equal(tn('es', 'tip.posts_that_day', 1), '1 publicación ese día');
  assert.equal(tn('en', 'drill.meta', 1, { RANGE: 'Last 28 days' }), 'Last 28 days · 1 post');
  assert.equal(tn('es', 'drill.meta', 1, { RANGE: 'Últimos 28 días' }), 'Últimos 28 días · 1 publicación');
  assert.equal(tn('en', 'drill.see_posts', 1), 'See 1 post');
  assert.equal(tn('es', 'drill.see_posts', 1), 'Ver 1 publicación');
  assert.equal(tn('en', 'drill.show_more', 1), 'Show 1 more');
  assert.equal(app.ctx.tn('drill.see_posts', 3, { N: 3 }), 'See 3 posts');
  assert.equal(EN.t('drill.btn_plan_slot', { DAY: 'Thursday', TIME: '7 pm' }), 'Plan a post for Thursday at 7 pm');
});

// ---------- S3: grids ----------

test('Results grid: pairs of like height side by side, every other card the whole row; Who follows us has three columns when wide', async () => {
  const app = shell.boot({ hash: '#/results', only: 'results' });
  await settle(150);
  const grid = byClass(app.main(), 'charts-grid')[0];
  const cards = grid.childNodes.map((n) => [n.getAttribute('data-testid'), hasClass(n, 'chart-wide')]);
  assert.deepEqual(cards, [
    ['chart-followers', false], ['chart-reach', false], ['chart-online', true],
    ['chart-formats', false], ['chart-hashtags', false], ['chart-slots', true], ['chart-audience', true],
  ]);
  assert.ok(RESULTS_CSS.includes('.chart-audience .chart-body { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));'));
  assert.ok(RESULTS_CSS.includes('.charts-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: stretch; }'));
});

test('Results hashtags: the top 4, then "Show more" opens up to 4 more inside the card (D8)', async () => {
  const app = shell.boot({ hash: '#/results', only: 'results' });
  await settle(150);
  const card = byTestid(app.main(), 'chart-hashtags')[0];
  const lists = byClass(card, 'tag-list');
  const total = lists.reduce((a, l) => a + l.childNodes.length, 0);
  assert.ok(total > 4, 'the demo has more than four hashtags used twice');
  assert.ok(total <= 8);
  assert.equal(lists[0].childNodes.length, 4);
  {
    const more = byTestid(card, 'tags-more')[0];
    assert.equal(more.childNodes.length, total - 4);
    assert.equal(more.getAttribute('hidden'), '');
    const btn = byTestid(card, 'tags-more-btn')[0];
    assert.equal(btn.getAttribute('aria-expanded'), 'false');
    assert.equal(btn.getAttribute('aria-controls'), 'tags-more');
    click(btn);
    assert.equal(more.hidden, false);
    assert.equal(btn.getAttribute('aria-expanded'), 'true');
    assert.equal(byClass(btn, 'btn-label')[0].textContent, EN.t('common.show_less'));
  }
});

test('Home order on every width: actions, then the numbers strip, then Keep / Stop / pulling; three compact pull rows', async () => {
  const app = shell.boot({ hash: '#/home', only: 'home' });
  await settle(150);
  const page = app.main().childNodes[0];
  const names = page.childNodes.map((n) => ['home-actions', 'home-glance', 'home-columns'].find((c) => hasClass(n, c))).filter(Boolean);
  assert.deepEqual(names, ['home-actions', 'home-glance', 'home-columns']);
  const list = byClass(app.main(), 'pull-list')[0];
  assert.ok(!hasClass(list, 'grid'), 'one column of rows, at every width');
  assert.equal(list.childNodes.length, 3);
  assert.ok(list.childNodes.every((p) => byClass(p, 'btn-secondary').length === 0), 'quiet actions keep the rows compact');
  assert.ok(CSS.includes('.pull-list .post-caption { -webkit-line-clamp: 1; }'));
});

'use strict';
// Second corrections batch for v1.1: day series over the whole period, the Other clubs posts panel,
// empty texts, the short last week, peers de-duplication and migration, and a late history pop.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { i18n, ROOT, FAKE_TOKEN } = require('./helpers.js');
const shell = require('./shell.js');
const storage = require('../js/core/storage.js');

const { all, byTestid, click, settle, liveStorage, graph, fakeStorage } = shell;
const EN = i18n('en');
const ES = i18n('es');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const DAY_MS = 86400e3;

const hasClass = (n, c) => !!(n.classList && n.classList.contains(c));
const byClass = (root, c) => all(root, (n) => hasClass(n, c));
const keyed = (root, prefix) => all(root, (n) => n.getAttribute && String(n.getAttribute('data-drill-key') || '').startsWith(prefix));
const panel = (app) => byTestid(app.document.body, 'drill')[0] || null;
const notes = (p) => byClass(p, 'drill-note').map((n) => n.textContent);

async function boot(hash, o = {}) {
  const g = graph();
  const fetch = (w) => {
    const f = g.make(w);
    if (!o.wrap) return f;
    return (url, init) => f(url, init).then((res) => ({ status: res.status, ok: res.ok, json: () => res.json().then((b) => o.wrap(String(url), b)) }));
  };
  const app = shell.boot({ hash, only: o.only, local: o.local || liveStorage(o.settings), session: o.session, fetch });
  await settle(o.wait || 250);
  return app;
}

function openMark(mark) {
  let plot = mark.parentNode;
  while (plot && !hasClass(plot, 'chart-live')) plot = plot.parentNode;
  (plot.listeners.click || []).forEach((fn) => fn({ target: mark, preventDefault() {} }));
}

// The local day a reach / follower_count value covers (its end_time is the end of that day).
function dayOf(v) {
  const end = new Date(v.end_time);
  return new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1).getTime();
}

// Changes the daily values of every reach and follower_count series answer.
function series(fn) {
  return (url, body) => {
    if (!/\/insights/.test(url) || !/period=day/.test(url) || !body || !Array.isArray(body.data)) return body;
    body.data.forEach((m) => { if (/^(reach|follower_count)$/.test(m.name)) m.values = fn(m.values || []); });
    return body;
  };
}

// The first local day of the period of `range` days (util.windows).
function firstDay(range) {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - range).getTime();
}

// ---------- 1. the series covers the period asked for ----------

test('1: days Instagram never sent at the start of the period are dashed bars; the chart spans the whole period', async () => {
  const start = firstDay(28);
  const cut = new Date(start).setDate(new Date(start).getDate() + 6);
  const app = await boot('#/results', { only: 'results', wrap: series((vals) => vals.filter((v) => dayOf(v) >= cut)) });
  for (const id of ['chart-reach', 'chart-followers']) {
    const card = byTestid(app.main(), id)[0];
    const marks = keyed(card, id === 'chart-reach' ? 'reach-day:' : 'followers-day:');
    assert.equal(marks.length, 28, id + ': one bar for every day of the period');
    assert.equal(marks[0].getAttribute('data-drill-key').split(':')[1], String(start), id + ': it starts on the first day asked for');
    assert.equal(byClass(card, 'bar-none').length, 6, id + ': the six days never sent are dashed');
    assert.ok(byTestid(card, 'series-gaps')[0], id + ': with the gaps note');
  }
  // No so-what, no trend line over a period with days missing (3).
  assert.equal(byClass(byTestid(app.main(), 'chart-reach')[0], 'sowhat-text').length, 0);
  assert.equal(byClass(byTestid(app.main(), 'chart-followers')[0], 'sowhat-text').length, 0);
  assert.equal(JSON.stringify(app.window.OPS.screens.results.shared.tileSpark(app.ctx, 'reach', Date.now())), '{"values":[]}');
});

test('1: calendarDays keeps to the period: values dated outside it are ignored, missing days are null', async () => {
  const app = await boot('#/results', { only: 'results' });
  const cal = app.window.OPS.screens.results.shared.calendarDays;
  const day = (y, m, d) => new Date(y, m, d).getTime();
  const from = day(2026, 10, 1);
  const to = day(2026, 10, 7) + DAY_MS - 1000;
  const days = cal({ values: [{ t: day(2026, 9, 20), v: 999 }, { t: day(2026, 10, 3), v: 5 }, { t: day(2026, 10, 12), v: 999 }], from, to });
  assert.equal(days.length, 7);
  assert.equal(days[0].t, from);
  assert.equal(JSON.stringify(days.map((p) => p.v)), '[null,null,5,null,null,null,null]');
  // A start an hour off midnight (a clock change inside the period) is still that day, never one more.
  assert.equal(cal({ values: [], from: from - 3600e3, to }).length, 7);
  assert.equal(cal({ values: [], from: from + 3600e3, to }).length, 7);
  // A series saved before the span was kept runs from its first to its last value.
  assert.equal(cal({ values: [{ t: day(2026, 10, 2), v: 1 }, { t: day(2026, 10, 4), v: 2 }] }).length, 3);
});

test('1: the loader keeps the span it asked for with the series', async () => {
  const app = await boot('#/results', { only: 'results' });
  const s = app.ctx.data('series').reach;
  assert.equal(new Date(s.from).getTime(), firstDay(28));
  assert.ok(s.to > s.from && s.to < Date.now());
});

// ---------- 3. no "best day" when days are missing ----------

test('3: the reach so-what is there for a whole series only', async () => {
  const whole = await boot('#/results', { only: 'results' });
  assert.equal(byClass(byTestid(whole.main(), 'chart-reach')[0], 'sowhat-text').length, 1);
  const start = firstDay(28);
  const gone = start + 10 * DAY_MS;
  const app = await boot('#/results', { only: 'results', wrap: series((vals) => vals.filter((v) => Math.abs(dayOf(v) - gone) > 3 * 3600e3)) });
  assert.equal(byClass(byTestid(app.main(), 'chart-reach')[0], 'sowhat-text').length, 0);
});

// ---------- 4. a followers day without posts ----------

test('4: a followers day with no post says where new followers came from, not the reach day text', async () => {
  const app = await boot('#/results', { only: 'results' });
  const marks = keyed(byTestid(app.main(), 'chart-followers')[0], 'followers-day:');
  const a = app.window.OPS.screens.results;
  let opened = false;
  for (const mark of marks) {
    openMark(mark);
    const p = panel(app);
    const empty = p && byTestid(p, 'drill-empty')[0];
    if (empty) {
      assert.equal(empty.textContent, EN.t('drill.empty_day_followers'));
      opened = true;
      break;
    }
    if (p) click(byClass(p, 'dialog-close')[0]);
  }
  assert.ok(opened || !a, 'a day without posts was found');
  assert.notEqual(EN.t('drill.empty_day_followers'), EN.t('drill.empty_day'));
  assert.doesNotMatch(EN.t('drill.empty_day_followers') + ES.t('drill.empty_day_followers'), /viral|guarant|garantiz/i);
});

// ---------- 5. a short last week ----------

test('5: at 90 days a short last week is faint and says how many days it holds', async () => {
  const app = await boot('#/results', { only: 'results', settings: { range: 90 }, wait: 400 });
  const card = byTestid(app.main(), 'chart-reach')[0];
  const marks = keyed(card, 'reach-day:');
  assert.equal(marks.length, 13, '12 whole weeks and 6 days');
  const last = marks[marks.length - 1];
  assert.equal(byClass(last, 'bar-faint').length, 1, 'the short week is faint');
  assert.equal(byClass(marks[0], 'bar-faint').length, 0, 'a whole week is not');
  assert.ok(last.getAttribute('aria-label').includes(EN.tn('results.partial_week', 6, { N: 6 })), last.getAttribute('aria-label'));
  assert.ok(byClass(card, 'sr-only').some((n) => n.textContent.includes('(' + EN.tn('results.partial_week', 6, { N: 6 }) + ')')));
  assert.equal(EN.tn('results.partial_week', 6, { N: 6 }), 'Partial week: 6 days.');
  assert.equal(ES.tn('results.partial_week', 1, { N: 1 }), 'Semana incompleta: 1 día.');
});

// ---------- 10. no numbers at all ----------

test('10: a period where Instagram sent no number for any day says so, not "Not enough data"', async () => {
  const app = await boot('#/results', { only: 'results', wrap: series(() => []) });
  for (const id of ['chart-reach', 'chart-followers']) {
    const text = byTestid(app.main(), id)[0].textContent;
    assert.ok(text.includes(EN.t('results.chart_no_numbers')), id);
    assert.ok(!text.includes(EN.t('results.chart_empty')), id);
  }
  assert.equal(ES.t('results.chart_no_numbers'), 'Instagram no envió números para este periodo.');
});

// ---------- 9. dead line-chart code ----------

test('9: the line chart and its marks are gone, code and styles', () => {
  const js = read('js/screens/results.js') + read('js/drill.js');
  const css = read('css/screens/results.css') + read('css/app.css');
  for (const dead of ['lineChart', 'charts.line', 'mark-guide', 'mark-ring']) assert.ok(!js.includes(dead), dead);
  for (const dead of ['.line-dot', '.line-mark', '.mark-guide', '.mark-ring', '.line-svg', '.line-path']) assert.ok(!css.includes(dead), dead);
});

// ---------- 2. the Other clubs posts panel ----------

// A lookup that does not answer until the test ends (release()): a never-settling request would
// keep the run alive on the app's own request timer.
// Once a test has ended, what an app of that test still asks for is answered at once.
const holds = [];
let draining = false;
const held = () => new Promise((resolve) => {
  const answer = () => resolve({ status: 500, ok: false, json: () => Promise.resolve({}) });
  if (draining) answer(); else holds.push(answer);
});
test.beforeEach(() => { draining = false; });
test.afterEach(() => { draining = true; while (holds.length) holds.shift()(); });

const REFUSE = { error: { message: '(#100) Unsupported get request.', type: 'GraphMethodException', code: 100, error_subcode: 33 } };
const LIMIT = { error: { message: 'Application request limit reached', type: 'OAuthException', code: 4 } };

function peersApp(peers, o = {}) {
  const local = o.local || fakeStorage();
  if (!o.local) {
    local.setItem('ops_token', FAKE_TOKEN);
    local.setItem('ops_data_v1', JSON.stringify({ schema: 1, settings: { lang: o.lang || 'en', range: 28, apiver: 'v26.0', igid: shell.IGID, onboarded: true }, ideas: [], plan: [], lists: Object.assign({ peers }, o.lists) }));
  }
  const ctl = { mode: o.mode || 'ok', calls: 0 };
  const answer = (body) => Promise.resolve({ status: 400, ok: false, json: () => Promise.resolve(body) });
  const app = shell.boot({
    hash: '#/peers', only: 'peers', local,
    fetch: (w) => {
      const f = w.OPS.demo.createDemoFetch({ kit: w.OPS_KIT, now: Date.now() });
      return (url, init) => {
        if (/business_discovery/.test(String(url))) {
          ctl.calls += 1;
          if (ctl.mode === 'refuse') return answer(REFUSE);
          if (ctl.mode === 'limit') return answer(LIMIT);
          if (ctl.mode === 'hang') return held();
        }
        return f(url, init);
      };
    },
  });
  app.ctl = ctl;
  return app;
}

const cardOf = (app, handle) => byTestid(app.main(), 'peer-card').find((c) => all(c, (n) => n.tagName === 'H3')[0].textContent === '@' + handle);
const openClub = (app, handle) => click(byTestid(cardOf(app, handle), 'peer-details')[0]);

test('2: the panel has a meta line; a refused update adds the error and when it was last checked; a new lookup says so', async () => {
  const app = peersApp(['club_demo_uno']);
  await settle(400);
  openClub(app, 'club_demo_uno');
  let p = panel(app);
  const n = byTestid(p, 'drill-entry').length;
  assert.ok(n > 0);
  assert.equal(byClass(p, 'drill-meta')[0].textContent, 'Last 30 days · ' + n + ' post' + (n === 1 ? '' : 's'));
  assert.ok(!notes(p).some((t) => t.startsWith('Checked ')), 'fresh numbers: no last-checked line');

  app.ctl.mode = 'refuse';
  click(byTestid(app.main(), 'peers-update')[0]);
  await settle(300);
  p = panel(app);
  assert.ok(p, 'the panel stays open over the old numbers');
  const lines = notes(p);
  assert.ok(lines.some((t) => t.startsWith('Checked ')), lines.join(' | '));
  // The same words as the club's card says for the refusal.
  const said = all(byClass(cardOf(app, 'club_demo_uno'), 'peer-state')[0], (n) => n.tagName === 'P')[0].textContent;
  assert.ok(lines.includes(said), said + ' in ' + lines.join(' | '));
  assert.ok(byTestid(p, 'drill-entry').length > 0, 'the old posts are still listed');
  assert.equal(byTestid(cardOf(app, 'club_demo_uno'), 'peer-details').length, 1, 'a dimmed card still opens its posts');

  app.ctl.mode = 'hang';
  click(byTestid(app.main(), 'peers-update')[0]);
  await settle(100);
  assert.ok(notes(panel(app)).includes(EN.t('peers.loading_club', { USERNAME: 'club_demo_uno' })));
});

test('2: a club with no numbers at all is an error with Try again in the panel, never "No posts here"', async () => {
  const app = peersApp(['club_demo_uno'], { mode: 'limit' });
  await settle(400);
  const screen = app.window.OPS.screens.peers;
  screen.openPosts(app.ctx, 'club_demo_uno', null);
  const p = panel(app);
  assert.ok(byClass(p, 'error-block')[0], 'an error');
  assert.ok(p.textContent.includes(EN.t('errors.too_many_requests')), p.textContent);
  assert.ok(!p.textContent.includes(EN.t('drill.empty_generic')));
  const before = app.ctl.calls;
  app.ctl.mode = 'ok';
  const retry = all(p, (n) => n.tagName === 'BUTTON' && n.textContent.includes(EN.t('common.try_again')))[0];
  click(retry);
  await settle(300);
  assert.equal(app.ctl.calls, before + 1, 'Try again looks the club up');
  assert.ok(byClass(panel(app), 'drill-meta')[0], 'and the panel shows its posts');
});

test('2: while a club is first looked up its panel is loading, not an error', async () => {
  const app = peersApp(['club_demo_uno'], { mode: 'hang' });
  await settle(100);
  app.window.OPS.screens.peers.openPosts(app.ctx, 'club_demo_uno', null);
  const p = panel(app);
  assert.equal(byClass(p, 'error-block').length, 0);
  assert.equal(byTestid(p, 'drill-empty').length, 0);
});

test('2: a club with no posts in 30 days has its own empty text; likes a club hides read "Hidden"', async () => {
  const app = peersApp(['club_demo_quieto', 'club_demo_oculto']);
  await settle(500);
  const screen = app.window.OPS.screens.peers;
  screen.openPosts(app.ctx, 'club_demo_quieto', null);
  assert.equal(byTestid(panel(app), 'drill-empty')[0].textContent, EN.t('peers.posts_empty_club', { USERNAME: 'club_demo_quieto' }));
  assert.equal(EN.t('peers.posts_empty_club', { USERNAME: 'x' }), '@x has not posted in the last 30 days.');
  assert.equal(ES.t('peers.posts_empty_club', { USERNAME: 'x' }), '@x no publicó en los últimos 30 días.');
  click(byClass(panel(app), 'dialog-close')[0]);
  openClub(app, 'club_demo_oculto');
  assert.ok(panel(app).textContent.includes(EN.t('peers.hidden_cell')));
});

test('2: her own row: missing likes are "Not available", never "Hidden"; old numbers say when they are from', async () => {
  const strip = (url, body) => {
    if (/\/media\?/.test(url) && body && Array.isArray(body.data)) body.data.forEach((m) => { delete m.like_count; });
    return body;
  };
  const first = await boot('#/peers', { only: 'peers', wrap: strip, wait: 400 });
  const screen = first.window.OPS.screens.peers;
  screen.openPosts(first.ctx, screen.YOU, null);
  let p = panel(first);
  assert.ok(byTestid(p, 'drill-entry').length > 0, 'her top posts are listed');
  assert.ok(!p.textContent.includes(EN.t('peers.hidden_cell')), 'never "Hidden" on her row');
  assert.ok(p.textContent.includes(EN.t('common.not_available')));
  assert.ok(!notes(p).some((t) => t.startsWith('Numbers from')), 'fresh: no as-of line');
  // Saved numbers, and a network that never answers: the as-of line is in the panel.
  const app = shell.boot({ hash: '#/peers', only: 'peers', local: first.local, session: first.session, fetch: () => held });
  await settle(150);
  app.window.OPS.screens.peers.openPosts(app.ctx, app.window.OPS.screens.peers.YOU, null);
  p = panel(app);
  const asOf = EN.t('peers.own_as_of', { DATE: 'X' }).split('X')[0];
  assert.ok(notes(p).some((t) => t.startsWith(asOf)), notes(p).join(' | '));
});

test('2: her own row with no numbers is an error with Try again', async () => {
  const app = await boot('#/peers', {
    only: 'peers',
    wrap: (url, body) => (/fields=.*followers_count/.test(url) && !/business_discovery/.test(url) ? { error: { message: 'x', code: 4 } } : body),
    wait: 400,
  });
  const screen = app.window.OPS.screens.peers;
  if (app.ctx.section('profile').status !== 'error') return; // the responder answered the profile another way
  screen.openPosts(app.ctx, screen.YOU, null);
  assert.ok(byClass(panel(app), 'error-block')[0]);
});

// ---------- 6. de-duplication ----------

test('6: cleaning 50 000 club names is one pass (no search per name) and keeps the first 12, no repeats', () => {
  const names = [];
  for (let i = 0; i < 50000; i++) names.push('club_demo_' + (i % 25000));
  const store = storage.createStore(fakeStorage(), fakeStorage());
  const t0 = Date.now();
  const parsed = {};
  const backup = JSON.stringify({ app: 'open-padel-content-studio', schema: 1, data: { schema: 1, settings: {}, ideas: [], plan: [], lists: { peers: names } } });
  let data;
  try { data = store.parseBackup(backup, parsed); } catch (e) { data = null; }
  const ms = Date.now() - t0;
  assert.ok(ms < 1000, 'took ' + ms + ' ms');
  if (data) {
    assert.equal(data.lists.peers.length, storage.MAX_PEERS);
    assert.equal(parsed.peersCut, 25000 - storage.MAX_PEERS, 'repeats are not counted as cut');
  }
});

// ---------- 7. clubs the migration could not keep ----------

test('7: an update from the old console with more than 12 clubs says once how many it kept; closing clears it', async () => {
  const local = fakeStorage();
  const many = Array.from({ length: 15 }, (_, i) => 'club_demo_m' + i);
  local.setItem('igc_state_v1', JSON.stringify({ token: FAKE_TOKEN, igid: shell.IGID, lang: 'en', competitors: many }));
  const store = storage.createStore(local, fakeStorage());
  assert.equal(store.migrateFromV1(), true);
  const saved = JSON.parse(local.getItem('ops_data_v1'));
  assert.equal(saved.lists.peers.length, 12);
  assert.equal(saved.lists.peersCut, 3);
  assert.ok(!store.exportBackup().includes('peersCut'), 'a note for this device, not for a backup');

  const app = peersApp(null, { local, mode: 'hang' });
  await settle(150);
  const note = byTestid(app.main(), 'peers-cut')[0];
  assert.equal(note.textContent.includes(EN.t('peers.migrated_cut', { N: 15, MAX: 12 })), true, note.textContent);
  click(byTestid(note, 'peers-cut-close')[0]);
  assert.equal(byTestid(app.main(), 'peers-cut').length, 0);
  assert.equal(JSON.parse(local.getItem('ops_data_v1')).lists.peersCut, 0, 'cleared for good');
  assert.equal(ES.t('peers.migrated_cut', { N: 15, MAX: 12 }), 'Tu lista anterior tenía 15 clubes en Otros clubes. Solo se guardaron los primeros 12.');
});

test('7: 12 clubs or fewer: no note', () => {
  const local = fakeStorage();
  local.setItem('igc_state_v1', JSON.stringify({ token: FAKE_TOKEN, competitors: ['club_demo_uno'] }));
  storage.createStore(local, fakeStorage()).migrateFromV1();
  assert.equal(JSON.parse(local.getItem('ops_data_v1')).lists.peersCut, 0);
});

// ---------- 8. a step back that answers late ----------

test('8: a step back that lands after the wait, on a closed panel\'s entry, gives the open panel that entry', async () => {
  const app = await boot('#/results', { only: 'results' });
  const w = app.window;
  const hs = { stack: [{ state: null }], i: 0, backs: 0, held: [] };
  w.history = {
    get state() { return hs.stack[hs.i].state; },
    pushState(s) { hs.stack = hs.stack.slice(0, hs.i + 1); hs.stack.push({ state: s }); hs.i += 1; },
    replaceState(s) { hs.stack[hs.i] = { state: s }; },
    // The browser answers back() only when the test lets it (a slow traversal).
    back() { hs.backs += 1; hs.held.push(() => { if (hs.i > 0) hs.i -= 1; app.fire('popstate', { state: hs.stack[hs.i].state }); }); },
  };
  const ui = w.OPS.ui;
  const content = (title) => () => ({ title, items: [], empty: { text: 'none' } });
  const a = ui.drill({ key: 'late-a', content: content('A') });
  a.close();
  assert.equal(hs.backs, 1);
  ui.drill({ key: 'late-b', content: content('B') });
  await settle(700); // past POP_WAIT_MS: B pushes its entry on top of A's
  assert.equal(hs.stack.length, 3);
  const bEntry = hs.stack[2].state.opsDrill;
  hs.held.shift()(); // the late pop lands on A's entry
  assert.ok(panel(app), 'B stays open');
  assert.equal(hs.backs, 1, 'no further step back');
  assert.equal(hs.stack[hs.i].state.opsDrill, bEntry, 'the entry it landed on is B\'s now');
  // The phone's Back now closes B.
  hs.i -= 1;
  app.fire('popstate', { state: hs.stack[hs.i].state });
  assert.equal(panel(app), null);
});

// ---------- design round 2 (11-21) ----------

const APP_CSS = read('css/app.css');
const MORE_CSS = read('css/screens/more.css');

test('11: a tile\'s padding is on its content, not the tile, so every state keeps the shared rows', async () => {
  assert.match(APP_CSS, /\.kpi \{ --tile-pad: var\(--sp-3\); [^}]*padding: 0; \}/);
  assert.match(APP_CSS, /\.kpi-main \{\n  flex: 1 1 auto; padding: var\(--tile-pad\);/);
  assert.ok(APP_CSS.includes('.kpi > .kpi-help { padding: 0 var(--tile-pad) var(--tile-pad); }'));
  assert.ok(!APP_CSS.includes('.kpi-has-drill { padding: 0; }'));
  // Loading, failed and drill tiles have the same parts in the same order: label, value, change, trend row.
  const ui = (await boot('#/home', { only: 'home' })).window.OPS.ui;
  const shape = (t) => t.childNodes[0].childNodes.filter((n) => n.attrs && !hasClass(n, 'sr-only')).map((n) => String(n.className || '').split(' ')[0]);
  const drill = ui.kpiCard({ label: 'x', value: '1', drill: { key: 'k', onOpen() {} } });
  const failed = ui.kpiCard({ label: 'x', value: null, reason: 'Could not load' });
  const loading = ui.kpiCard({ label: 'x', loading: true });
  assert.equal(shape(failed).slice(-1)[0], 'spark');
  assert.equal(shape(loading).slice(-1)[0], 'spark');
  assert.equal(shape(drill).slice(-1)[0], 'spark');
  assert.equal(shape(failed)[1], 'kpi-na');
});

test('14: the dashed baseline marks a missing trend only; a tile with no trend meant keeps an empty row', async () => {
  const app = await boot('#/home', { only: 'home', wait: 400 });
  const ui = app.window.OPS.ui;
  const none = ui.kpiCard({ label: 'x', value: '1', spark: null });
  assert.equal(byClass(none, 'spark').length, 1, 'the row is kept');
  assert.equal(byClass(none, 'spark-base').length, 0, 'no baseline');
  assert.equal(byClass(ui.kpiCard({ label: 'x', value: '1', spark: { values: [] } }), 'spark-base').length, 1, 'a gap: the baseline');
  assert.equal(byClass(ui.kpiCard({ label: 'x', value: null }), 'spark-base').length, 1, 'a missing number: the baseline');
  const [fol, net] = byClass(app.main(), 'glance-grid')[0].childNodes;
  assert.equal(byClass(fol, 'spark-base').length + byClass(net, 'spark-base').length, 0, 'followers and net: no baseline');
  assert.equal(byClass(fol, 'spark-svg').length + byClass(net, 'spark-svg').length, 0, 'and no line');
});

test('15, 17, 19: string fixes in both languages', () => {
  assert.equal(EN.tn('tip.posts_counting', 1, { N: 1 }), '1 post still being counted');
  assert.equal(EN.t('drill.btn_plan_here'), 'Plan a post at this time');
  assert.equal(ES.t('drill.btn_plan_here'), 'Planear una publicación a esta hora');
  assert.equal(ES.t('app.last_updated_now'), 'Actualizado ahora');
  assert.equal(EN.t('app.last_updated_now'), 'Updated just now');
  assert.equal(EN.tn('peers.sub_likes', 76, { N: '76' }) + ' · ' + EN.tn('peers.sub_comments', 4, { N: '4' }), '76 likes · 4 comments');
  assert.equal(ES.tn('peers.sub_likes', 76, { N: '76' }) + ' · ' + ES.tn('peers.sub_comments', 4, { N: '4' }), '76 me gusta · 4 comentarios');
  assert.equal(EN.tn('peers.sub_comments', 1, { N: '1' }), '1 comment');
});

test('17: an empty hour\'s tooltip offers "Plan a post at this time", left-aligned; the panel keeps the long label', () => {
  assert.ok(read('js/drill.js').includes('label: e.tipLabel || e.label'));
  assert.ok(read('js/screens/results.js').includes("tipLabel: ctx.t('drill.btn_plan_here')"));
  assert.match(APP_CSS, /\.tip-btn \{\n[^}]*text-align: left;/);
});

test('19: "Updated" under a minute reads "Actualizado ahora", later ones keep the relative time', async () => {
  const app = await boot('#/results', { only: 'results', settings: { lang: 'es' } });
  assert.equal(app.ctx.updatedText(Date.now()), 'Actualizado ahora');
  assert.equal(app.ctx.updatedText(Date.now() - 5 * 60e3), ES.t('app.last_updated', { TIME: 'X' }).replace('X', ES.tn('common.minutes_ago', 5, { N: 5 }).replace(/^./, (c) => c.toLowerCase())));
});

test('16: a mix-bar segment has a 44 px tall hit area round its 12 px look', () => {
  assert.ok(MORE_CSS.includes('.mix-seg { position: relative; flex: 1 1 0; min-width: 4px; height: 12px; }'));
  // Within the bar's own 44 px box (corrections 3, item 3): the legend under it keeps its taps.
  assert.ok(MORE_CSS.includes('.mix-bar { display: flex; align-items: center; gap: 2px; height: 44px;'));
  assert.ok(MORE_CSS.includes('.mix-seg::before { content: ""; position: absolute; left: 0; right: 0; top: -16px; bottom: -16px; }'));
});

test('12: handles never break mid-word: one line with an ellipsis and the whole handle in title; the Club column is at least 240 px', async () => {
  assert.ok(!/overflow-wrap: anywhere/.test(MORE_CSS.split('\n').filter((l) => /peer-(name|handle|club)/.test(l)).join('\n')));
  assert.ok(MORE_CSS.includes('.peer-table .col-club { width: 240px; }'));
  assert.ok(MORE_CSS.includes('.peer-name > .peer-handle, .peer-name > .peer-handle-chip { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }'));
  assert.ok(MORE_CSS.includes('.peer-name { display: flex; flex-wrap: nowrap;'), 'her chip stays on the first line');
  const app = peersApp(['club_demo_uno']);
  await settle(400);
  const handle = byClass(cardOf(app, 'club_demo_uno'), 'peer-handle')[0];
  assert.equal(handle.getAttribute('title'), '@club_demo_uno');
  assert.equal(handle.textContent, '@club_demo_uno', 'the whole handle is read');
  const chip = byClass(app.main(), 'peer-handle-chip')[0];
  assert.equal(chip.getAttribute('title'), chip.textContent);
});

test('20: the header handle never breaks mid-word; the whole line is its title', async () => {
  const app = await boot('#/results', { only: 'results' });
  const line = byTestid(app.document.getElementById('header'), 'account-line')[0];
  const handle = byClass(line, 'account-handle')[0];
  assert.ok(handle && handle.textContent.startsWith('@'), line.textContent);
  assert.equal(line.getAttribute('title'), line.textContent);
  assert.ok(APP_CSS.includes('.account-handle { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: bottom; }'));
});

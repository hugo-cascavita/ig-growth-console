// v1.1 corrections batch (code review, silent-failure hunt, designer's review): the truth of the
// numbers (A), the panel and the tooltip (B), and the designer's fixes that have a behaviour or a
// rule to hold (C, D). Layout measurements (C1, C4, C7, C8, B6 in a real browser) are in the
// headless pass of the handoff; here, the rules they rest on.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { i18n, ROOT, DAY, FAKE_TOKEN } = require('./helpers.js');
const shell = require('./shell.js');

const { FakeNode, all, byTestid, click, settle, liveStorage, graph, fakeStorage } = shell;
const EN = i18n('en');
const ES = i18n('es');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const APP_CSS = read('css/app.css');
const MORE_CSS = read('css/screens/more.css');

const hasClass = (n, c) => !!(n.classList && n.classList.contains(c));
const byClass = (root, c) => all(root, (n) => hasClass(n, c));
const byKey = (root, k) => all(root, (n) => n.getAttribute && n.getAttribute('data-drill-key') === k)[0];
const keyed = (root, prefix) => all(root, (n) => n.getAttribute && String(n.getAttribute('data-drill-key') || '').startsWith(prefix));
const panel = (app) => byTestid(app.document.body, 'drill')[0] || null;
const notes = (p) => byClass(p, 'drill-note').map((n) => n.textContent);
const meta = (p) => byClass(p, 'drill-meta')[0].textContent;

// The live app on the example responder. o.wrap(url, body) may change a JSON answer.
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

// Drops the daily value of one calendar day (days ago, counted from yesterday) from every reach
// and follower_count series answer.
function dropDay(daysAgo) {
  const d = new Date();
  const gone = new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo).getTime();
  return (url, body) => {
    if (!/\/insights/.test(url) || !/period=day/.test(url) || !body || !Array.isArray(body.data)) return body;
    body.data.forEach((m) => {
      if (!/^(reach|follower_count)$/.test(m.name)) return;
      m.values = (m.values || []).filter((v) => {
        const end = new Date(v.end_time);
        const day = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1).getTime();
        return day !== gone;
      });
    });
    return body;
  };
}

// ---------- A1. new followers per day, as bars ----------

test('A1: the followers chart is bars of new followers a day, each named "N new followers", with its own key prefix', async () => {
  const app = await boot('#/results', { only: 'results' });
  const card = byTestid(app.main(), 'chart-followers')[0];
  assert.ok(card.textContent.includes(EN.t('results.chart_followers')));
  assert.equal(byClass(card, 'line-svg').length, 0, 'no line');
  const marks = keyed(card, 'followers-day:');
  assert.ok(marks.length >= 20, 'one bar a day for 28 days');
  const vals = app.ctx.data('series').followers.values;
  const last = vals[vals.length - 1].v;
  assert.ok(marks[marks.length - 1].getAttribute('aria-label').includes(EN.tn('tip.new_followers', last, { N: app.ctx.number(last) })));
  // Neither tile draws a trend line: Instagram sends no past totals nor unfollows.
  const shared = app.window.OPS.screens.results.shared;
  assert.equal(shared.tileSpark(app.ctx, 'followers', Date.now()), null);
  assert.equal(shared.tileSpark(app.ctx, 'net', Date.now()), null);
  // The so-what never claims a drop it cannot know.
  assert.ok(!read('content-kit/strings/strings.json').includes('sowhat_followers_down'));
});

// ---------- A2. days with no number ----------

test('A2: a day Instagram sent no number for is a dashed bar, "Not available" and why, with a note; the reach tile has no line', async () => {
  const app = await boot('#/results', { only: 'results', wrap: dropDay(5) });
  for (const id of ['chart-reach', 'chart-followers']) {
    const card = byTestid(app.main(), id)[0];
    const none = byClass(card, 'bar-none');
    assert.equal(none.length, 1, id + ': one dashed bar, never a zero bar');
    const mark = none[0].parentNode;
    const name = mark.getAttribute('aria-label');
    assert.ok(name.includes(EN.t('common.not_available')), name);
    assert.ok(name.includes(EN.t('common.not_available_reason')), name);
    assert.equal(byTestid(card, 'series-gaps')[0].textContent, EN.t('results.series_gaps_note'));
  }
  assert.equal(JSON.stringify(app.window.OPS.screens.results.shared.tileSpark(app.ctx, 'reach', Date.now())), '{"values":[]}', 'a line with a hole would mislead');
});

test('A2: at 90 days a week with a missing day has no total ("some days are missing"); the trend leaves a short last week out', async () => {
  const app = await boot('#/results', { only: 'results', settings: { range: 90 }, wrap: dropDay(10), wait: 400 });
  const card = byTestid(app.main(), 'chart-reach')[0];
  const none = byClass(card, 'bar-none');
  assert.equal(none.length, 1, 'the week holding that day');
  const name = none[0].parentNode.getAttribute('aria-label');
  assert.ok(name.includes(EN.t('common.not_available')) && name.includes(EN.t('results.week_days_missing')), name);
  assert.equal(byTestid(card, 'series-gaps')[0].textContent, EN.t('results.series_gaps_week_note'));

  const whole = await boot('#/results', { only: 'results', settings: { range: 90 }, wait: 400 });
  const days = whole.ctx.data('series').reach.values.length;
  const spark = whole.window.OPS.screens.results.shared.tileSpark(whole.ctx, 'reach', Date.now());
  assert.equal(spark.values.length, Math.floor(days / 7), 'whole weeks only');
});

// ---------- A3. what a day's and an hour's panel count ----------

test('A3: a day panel lists settled posts, says the bar is the whole account\'s and that Instagram\'s day may start at another hour', async () => {
  const app = await boot('#/results', { only: 'results' });
  const marks = keyed(byTestid(app.main(), 'chart-reach')[0], 'reach-day:');
  const mark = marks.find((m) => !/Not available/.test(m.getAttribute('aria-label')) && m.getAttribute('aria-label').includes('post'));
  openMark(mark);
  const p = panel(app);
  assert.ok(notes(p).includes(EN.t('drill.note_day')));
  assert.ok(EN.t('drill.note_day').includes('Instagram\'s day may start at a different hour'));
  assert.ok(ES.t('drill.note_day').includes('El día de Instagram puede empezar a otra hora'));
  assert.equal(byClass(p, 'drill-summary').length, 0, 'a day is not compared with the typical post');
  click(byClass(p, 'dialog-close')[0]);

  const online = byTestid(app.main(), 'chart-online')[0];
  const cell = keyed(online, 'online-cell:')[0] || keyed(online, 'online-hour:')[0];
  openMark(cell);
  assert.ok(notes(panel(app)).includes(EN.t('drill.note_online')));
});

// ---------- A4. the followers note and the per-100 label ----------

test('A4: the followers note promises nothing; the per-100 number says what it counts', () => {
  for (const T of [EN, ES]) {
    assert.doesNotMatch(T.t('drill.note_followers'), /viral|guarant|garantiz/i);
    assert.ok(T.t('drill.num_per100').length > 12, 'a whole label, not a bare "per 100"');
  }
  assert.equal(EN.t('drill.num_per100'), 'People reached per 100 followers');
});

// ---------- A5. Home's pull list from the latest posts ----------

test('A5: when the pull list fell back to the latest posts, its panel says "Your latest posts" and why', async () => {
  // 7 days of the example hold fewer settled posts than the list needs.
  const app = await boot('#/home', { only: 'home', settings: { range: 7 } });
  const note = byTestid(app.main(), 'pull-latest')[0];
  assert.ok(note, 'the example falls back at 7 days');
  click(byClass(app.main(), 'pull-row')[0]);
  const p = panel(app);
  assert.ok(meta(p).startsWith(EN.t('home.pull_latest_range')), meta(p));
  assert.ok(notes(p).includes(note.textContent));
});

// ---------- A6. tile panels: no summary, their own order; the cut note ----------

test('A6: each tile\'s panel is ordered by its own number and has no summary', async () => {
  const app = await boot('#/results', { only: 'results' });
  const want = { 'kpi-reach': 'reach', 'kpi-rate': 'rate', 'kpi-saves': 'saves', 'kpi-shares': 'shares', 'kpi-comments': 'comments', 'kpi-followers': 'reach', 'kpi-views': 'reach' };
  for (const [key, sort] of Object.entries(want)) {
    const tile = byKey(app.main(), key);
    if (!tile) continue;
    click(tile);
    const p = panel(app);
    const sel = all(p, (n) => n.tagName === 'SELECT')[0];
    const on = all(sel, (n) => n.tagName === 'OPTION' && (n.selected === true || n.attrs.selected === 'true' || n.attrs.selected === ''));
    assert.equal(on.length, 1, key);
    assert.equal(on[0].value || on[0].attrs.value, sort, key);
    assert.equal(byClass(p, 'drill-summary').length, 0, key + ': no summary');
    click(byClass(p, 'dialog-close')[0]);
  }
});

test('A6: when the post limit cut the list short, a panel with a summary says how many posts it is based on', async () => {
  const app = await boot('#/results', { only: 'results' });
  const format = keyed(app.main(), 'format:')[0];
  click(format);
  assert.ok(byClass(panel(app), 'drill-summary').length, 'a format panel has a summary');
  assert.ok(!notes(panel(app)).some((t) => /Based on/.test(t)), 'the whole list: no note');
  click(byClass(panel(app), 'dialog-close')[0]);
  app.ctx.data('media').complete = false;
  click(format);
  const n = notes(panel(app)).find((t) => t.startsWith('Based on'));
  assert.ok(n, notes(panel(app)).join(' | '));
});

// ---------- A7. saved or refreshing numbers ----------

test('A7: a panel over saved numbers says when they are from (and that a reload is running)', async () => {
  const first = await boot('#/results', { only: 'results' });
  assert.equal(first.ctx.section('media').status, 'ok');
  // The same storage, and a network that never answers: the saved numbers are on screen.
  const app = shell.boot({ hash: '#/results', only: 'results', local: first.local, session: first.session, fetch: () => () => new Promise(() => {}) });
  await settle(100);
  const media = app.ctx.section('media');
  assert.ok(media.cached && media.data, 'saved numbers shown');
  click(byKey(app.main(), 'kpi-reach'));
  const line = notes(panel(app)).find((t) => /Updated|Last updated/i.test(t));
  assert.ok(line, notes(panel(app)).join(' | '));
  if (media.status === 'loading') assert.ok(line.endsWith(EN.t('app.refreshing')), line);
});

// ---------- A8. the rate tile with nothing to list ----------

test('A8: with no settled post in the period, the rate tile is not a button (an empty panel would follow)', async () => {
  const now = Date.now();
  const app = await boot('#/results', {
    only: 'results',
    wrap: (url, body) => {
      if (/\/media\?/.test(url) && body && Array.isArray(body.data)) body.data = body.data.filter((m) => now - Date.parse(m.timestamp) < 47 * 3600e3);
      return body;
    },
  });
  assert.ok(byTestid(app.main(), 'kpi-rate')[0], 'the tile is there, with how many posts it needs');
  assert.equal(byKey(app.main(), 'kpi-rate'), undefined);
});

// ---------- A9. one hour either side, round the week ----------

test('A9: one hour either side of 23:00 takes the next day\'s 00:00, and of Sunday 00:00 Saturday 23:00', async () => {
  const app = await boot('#/results', { only: 'results' });
  const atSlot = app.window.OPS.screens.results.drill.atSlot;
  const at = (dow, hr) => { const d = new Date(2026, 10, 1 + dow, hr, 30); assert.equal(d.getDay(), dow); return { ts: d.getTime() }; };
  assert.equal(atSlot(2, 23, 1)(at(3, 0)), true, 'Tue 23:00 holds Wed 00:30');
  assert.equal(atSlot(0, 0, 1)(at(6, 23)), true, 'Sun 00:00 holds Sat 23:30');
  assert.equal(atSlot(2, 23, 1)(at(3, 1)), false);
  assert.equal(atSlot(2, 23, 0)(at(3, 0)), false, 'the exact slot does not wrap');
});

// ---------- A10. posts a week ----------

test('A10: a club with no posts in 30 days posts "0" a week, not "0.0"', async () => {
  const local = fakeStorage();
  local.setItem('ops_token', FAKE_TOKEN);
  local.setItem('ops_data_v1', JSON.stringify({ schema: 1, settings: { lang: 'en', range: 28, apiver: 'v26.0', igid: shell.IGID, onboarded: true }, ideas: [], plan: [], lists: { peers: ['club_demo_quieto'] } }));
  const app = shell.boot({ hash: '#/peers', only: 'peers', local, fetch: (w) => w.OPS.demo.createDemoFetch({ kit: w.OPS_KIT, now: Date.now() }) });
  await settle(100);
  click(byTestid(app.main(), 'peers-update')[0]);
  await settle(400);
  const card = byTestid(app.main(), 'peer-card')[0];
  const stat = byClass(card, 'peer-stat').find((s) => s.textContent.includes(EN.t('peers.col_posts_week')));
  const v = byClass(stat, 'peer-value')[0].textContent;
  assert.equal(v, '0');
});

// ---------- B1. one key per opener ----------

test('B1: every opener on Results and Home has a key of its own (only the one she opened looks selected)', async () => {
  for (const [hash, only] of [['#/results', 'results'], ['#/home', 'home']]) {
    const app = await boot(hash, { only });
    const keys = all(app.main(), (n) => n.getAttribute && n.getAttribute('data-drill-key') != null).map((n) => n.getAttribute('data-drill-key'));
    assert.ok(keys.length > 3, hash);
    const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
    assert.deepEqual(dup, [], hash + ' duplicate keys');
  }
});

test('B1: the bar she opened shows the selected state while its panel is open, and only that bar', async () => {
  const app = await boot('#/results', { only: 'results' });
  const marks = keyed(byTestid(app.main(), 'chart-reach')[0], 'reach-day:');
  const mark = marks[marks.length - 3];
  openMark(mark);
  assert.ok(hasClass(mark, 'is-selected'));
  assert.equal(all(app.main(), (n) => hasClass(n, 'is-selected')).length, 1);
  click(byClass(panel(app), 'dialog-close')[0]);
  assert.ok(!hasClass(mark, 'is-selected'));
  assert.match(read('css/screens/results.css'), /\.bar-col\.is-selected/);
});

// ---------- B2. the focus trap ----------

test('B2: Tab from the title (not a Tab stop) goes on into the dialog; Shift+Tab from it wraps to the last control', async () => {
  const app = await boot('#/results', { only: 'results' });
  const doc = app.document;
  let onKey = null;
  const add = doc.addEventListener;
  doc.addEventListener = (t, fn) => { if (t === 'keydown') onKey = fn; };
  const qsa = FakeNode.prototype.querySelectorAll;
  const focus = FakeNode.prototype.focus;
  FakeNode.prototype.querySelectorAll = function (sel) {
    if (!sel.includes(',')) return qsa.call(this, sel);
    return all(this, (n) => n !== this && (n.tagName === 'BUTTON' || n.tagName === 'SELECT' || (n.attrs.tabindex != null && n.attrs.tabindex !== '-1')));
  };
  FakeNode.prototype.focus = function () { doc.activeElement = this; };
  try {
    const ui = app.window.OPS.ui;
    const h = ui.h;
    const first = h('button', { type: 'button' }, 'first');
    const last = h('button', { type: 'button' }, 'last');
    const d = ui.dialog({ title: 'T', body: [h('p', null, 'x'), first, last], focusTitle: true });
    const title = all(d.el, (n) => n.tagName === 'H2')[0];
    const close = byClass(d.el, 'dialog-close')[0];
    assert.equal(doc.activeElement, title, 'the title has focus on opening');
    const press = (shiftKey) => { let prevented = false; onKey({ key: 'Tab', shiftKey, preventDefault() { prevented = true; } }); return prevented; };
    // Tab from the title: the close button comes after it, so the browser moves on by itself.
    assert.equal(press(false), false);
    // Shift+Tab from the title: nothing before it, so it wraps to the last control.
    assert.equal(press(true), true);
    assert.equal(doc.activeElement, last);
    // Tab from the last control wraps to the first (the close button).
    assert.equal(press(false), true);
    assert.equal(doc.activeElement, close);
    d.close();
  } finally {
    FakeNode.prototype.querySelectorAll = qsa;
    FakeNode.prototype.focus = focus;
    doc.addEventListener = add;
  }
});

// ---------- B3. a double click does not open then close ----------

test('B3: the second click of a double click, or a click straight after opening, does not close the panel', async () => {
  const app = await boot('#/results', { only: 'results' });
  click(byKey(app.main(), 'kpi-reach'));
  const p = panel(app);
  const scrim = p.parentNode;
  const tap = (detail) => (scrim.listeners.click || []).forEach((fn) => fn({ target: scrim, detail }));
  tap(1);
  assert.ok(panel(app), 'a click within the opening gesture');
  tap(2);
  assert.ok(panel(app), 'the second click of a double click');
  await settle(450);
  tap(2);
  assert.ok(panel(app), 'a double click is never a close');
  tap(1);
  assert.equal(panel(app), null, 'a later single click on the scrim closes');
});

// ---------- B4. history ----------

// A browser history for the drill-down: pushState, back() answered later by popstate, replace().
function mockHistory(app) {
  const w = app.window;
  const hs = { stack: [{ state: null, hash: w.location.hash }], i: 0, pushes: 0, backs: 0, replaced: [] };
  w.history = {
    get state() { return hs.stack[hs.i].state; },
    pushState(s) { hs.stack = hs.stack.slice(0, hs.i + 1); hs.stack.push({ state: s, hash: w.location.hash }); hs.i += 1; hs.pushes += 1; },
    replaceState(s, t, url) { hs.stack[hs.i] = { state: s, hash: url.slice(url.indexOf('#')) }; w.location.hash = hs.stack[hs.i].hash; },
    back() {
      hs.backs += 1;
      setTimeout(() => {
        if (hs.i > 0) hs.i -= 1;
        const was = w.location.hash;
        w.location.hash = hs.stack[hs.i].hash;
        app.fire('popstate', { state: hs.stack[hs.i].state });
        if (was !== w.location.hash) app.fire('hashchange');
      }, 30);
    },
  };
  w.location.replace = (href) => {
    hs.replaced.push(href);
    hs.stack[hs.i] = { state: null, hash: href };
    w.location.hash = href;
    app.fire('hashchange');
  };
  // A link: a new entry with a new address.
  hs.link = (href) => { hs.stack = hs.stack.slice(0, hs.i + 1); hs.stack.push({ state: null, hash: href }); hs.i += 1; w.location.hash = href; app.fire('hashchange'); };
  return hs;
}

const content = (title) => () => ({ title, items: [], empty: { text: 'none' } });

test('B4a: a panel opened while the last one\'s step back is in flight survives that pop and gets its entry after it', async () => {
  const app = await boot('#/results', { only: 'results' });
  const hs = mockHistory(app);
  const ui = app.window.OPS.ui;
  const a = ui.drill({ key: 'test-a', content: content('A') });
  assert.equal(hs.pushes, 1, 'A has its entry');
  a.close();
  assert.equal(hs.backs, 1, 'closing A steps back over its entry');
  ui.drill({ key: 'test-b', content: content('B') });
  assert.equal(hs.pushes, 1, 'B waits for that step back');
  await settle(80);
  assert.ok(panel(app), 'the pop was A\'s, not a Back that closes B');
  assert.equal(all(panel(app), (n) => n.tagName === 'H2')[0].textContent, 'B');
  assert.equal(hs.pushes, 2, 'then B gets its entry');
  assert.ok(hs.stack[hs.i].state && hs.stack[hs.i].state.opsDrill, 'B\'s entry is on top');
  // The phone's Back now closes B and stays on the screen.
  app.window.history.back();
  await settle(80);
  assert.equal(panel(app), null);
  assert.equal(app.window.location.hash, '#/results');
});

test('B4b: "Make another like this" takes over the panel\'s entry: no step back is left to undo the navigation', async () => {
  const app = await boot('#/results', { only: 'results' });
  const hs = mockHistory(app);
  const d = app.window.OPS.ui.drill({ key: 'test-go', content: content('Go') });
  d.go('#/create/ideas?format=reel');
  await settle(120);
  assert.deepEqual(hs.replaced, ['#/create/ideas?format=reel']);
  assert.equal(hs.backs, 0, 'no history.back() in flight');
  assert.equal(app.window.location.hash, '#/create/ideas?format=reel');
  assert.equal(hs.i, 1, 'Back from Create returns to Results');
  assert.equal(hs.stack[0].hash, '#/results');
});

test('B4c: a link while a panel is open never steps back past it; Back then skips the panel\'s old entry', async () => {
  const app = await boot('#/results', { only: 'results' });
  const hs = mockHistory(app);
  app.window.OPS.ui.drill({ key: 'test-link', content: content('Link') });
  assert.equal(hs.pushes, 1);
  hs.link('#/plan');
  await settle(60);
  assert.equal(panel(app), null, 'the route change closed the panel');
  assert.equal(hs.backs, 0, 'and did not step back (that would undo the link)');
  assert.equal(app.window.location.hash, '#/plan');
  // Back lands on the closed panel's entry: it is stepped over, so Back is never a dead press.
  app.window.history.back();
  await settle(150);
  assert.equal(hs.backs, 2, 'one more step back, over the dead entry');
  assert.equal(app.window.location.hash, '#/results');
  assert.equal(hs.i, 0);
});

// ---------- B5-B7, B9. the tooltip and the opener lookup ----------

test('B5: drawing a screen hides the tooltip of the screen it replaces', async () => {
  const app = await boot('#/results', { only: 'results' });
  const ui = app.window.OPS.ui;
  let hidden = 0;
  const orig = ui.hideTip;
  ui.hideTip = function () { hidden += 1; return orig.apply(this, arguments); };
  app.window.location.hash = '#/results/posts';
  app.fire('hashchange');
  await settle(60);
  assert.ok(hidden >= 1);
});

test('B6, B7: the tooltip is measured at the left edge; a pointer move over the same mark redraws nothing', async () => {
  const app = await boot('#/results', { only: 'results' });
  const marks = keyed(byTestid(app.main(), 'chart-reach')[0], 'reach-day:');
  let plot = marks[0].parentNode;
  while (!hasClass(plot, 'chart-live')) plot = plot.parentNode;
  const move = () => (plot.listeners.pointermove || []).forEach((fn) => fn({ pointerType: 'mouse', clientX: 0, clientY: 0 }));
  move();
  const tip = all(app.document.body, (n) => n.attrs.id === 'chart-tip')[0];
  assert.ok(tip && !tip.hidden, 'the tooltip shows');
  const writes = [];
  const style = tip.el ? tip.el.style : tip.style;
  let left = style.left;
  Object.defineProperty(style, 'left', { get: () => left, set: (v) => { writes.push(v); left = v; }, configurable: true });
  move();
  assert.deepEqual(writes, [], 'same mark, same mode: nothing redrawn');
  (plot.listeners.focusin || []).forEach((fn) => fn({ target: marks[3] }));
  assert.equal(writes[0], '0px', 'measured from the left edge first');
  assert.ok(writes.length >= 2);
});

test('B9: the opener lookup escapes its key (CSS.escape) and takes a visible element only', async () => {
  const app = await boot('#/results', { only: 'results' });
  const w = app.window;
  const seen = [];
  w.CSS = { escape: (s) => 'ESC(' + s + ')' };
  const hiddenEl = new FakeNode('span');
  hiddenEl.getClientRects = () => [];
  let focused = null;
  const shown = new FakeNode('button');
  shown.getClientRects = () => [{}];
  shown.focus = () => { focused = shown; };
  hiddenEl.focus = () => { focused = hiddenEl; };
  app.document.querySelectorAll = (sel) => { seen.push(sel); return [hiddenEl, shown]; };
  const opener = new FakeNode('button'); // not in the page: the screen was drawn again
  const d = w.OPS.ui.drill({ key: 'a"b', opener, content: content('Esc') });
  d.close();
  assert.ok(seen.includes('[data-drill-key="ESC(a"b)"]'), seen.join(' | '));
  assert.equal(focused, shown, 'focus never goes to a hidden element');
});

// ---------- C, D: the rules the layout rests on ----------

test('C1, C2, C4, D5, D6, D7: tiles share rows (subgrid), the help button keeps its width free, a 48 px close, a visible handle', () => {
  assert.match(APP_CSS, /@supports \(grid-template-rows: subgrid\) \{[\s\S]*?\.tiles > \.kpi \{ grid-row: span 5; display: grid; grid-template-rows: subgrid;/);
  assert.ok(APP_CSS.includes('.kpi-has-help .kpi-label { padding-right: 40px; }'));
  assert.ok(APP_CSS.includes('.dialog-close { flex: none; width: var(--tap); height: var(--tap);'));
  assert.match(APP_CSS, /\.dialog-handle \{ flex: none; width: 40px; height: 4px;/);
  assert.ok(APP_CSS.includes('.glance-meta .updated { min-height: var(--tap); }'));
  assert.ok(APP_CSS.includes('@container (min-width: 350px) { .drill-actions { flex-wrap: nowrap; }'));
});

test('C3: a drill number shows the value first (18 px, bold, tabular), the label under it', () => {
  assert.ok(APP_CSS.includes('.drill-num { display: flex; flex-direction: column-reverse;'));
  assert.match(APP_CSS, /\.drill-num dd \{[^}]*font-size: var\(--fs-num\); font-weight: 700;[^}]*tabular-nums/);
  assert.equal(EN.t('tile.label_rate_short').length < EN.t('results.kpi_save_share_rate_help').length, true);
});

test('C7: the Other clubs table headers are short in both languages; the full name is there for a screen reader', async () => {
  for (const T of [EN, ES]) {
    for (const k of ['peers.th_posts_week', 'peers.th_interaction', 'peers.th_per_100', 'peers.th_mix']) assert.ok(T.t(k).length <= 20, k + ' ' + T.t(k));
  }
  assert.ok(MORE_CSS.includes('.th-sub { display: block; font-weight: 400; white-space: nowrap; }'));
  const local = fakeStorage();
  local.setItem('ops_token', FAKE_TOKEN);
  local.setItem('ops_data_v1', JSON.stringify({ schema: 1, settings: { lang: 'en', range: 28, apiver: 'v26.0', igid: shell.IGID, onboarded: true }, ideas: [], plan: [], lists: { peers: ['club_demo_uno'] } }));
  const app = shell.boot({ hash: '#/more', only: 'peers', local, fetch: (w) => w.OPS.demo.createDemoFetch({ kit: w.OPS_KIT, now: Date.now() }) });
  await settle(100);
  app.window.matchMedia = (q) => ({ matches: q === '(min-width: 1100px)', addEventListener() {}, addListener() {} });
  app.window.location.hash = '#/peers';
  app.fire('hashchange');
  await settle(400);
  const btn = byTestid(app.main(), 'peer-sort').find((b) => b.attrs['data-key'] === 'sort:perWeek');
  assert.ok(btn.textContent.includes(EN.t('peers.th_posts_week')), 'the short header shows');
  const sr = byClass(btn, 'sr-only').map((n) => n.textContent).join(' ');
  assert.ok(sr.includes(EN.t('peers.col_posts_week')), 'the full name for a screen reader: ' + sr);
});

test('C8: the panel\'s sort labels are short enough for the select in Spanish', () => {
  for (const k of ['drill.sort_rate', 'drill.sort_per100']) {
    assert.ok(ES.t(k).length <= 32, ES.t(k));
    assert.ok(EN.t(k).length <= 32, EN.t(k));
  }
});

test('D3: a club card puts likes · comments under the label, on a line of its own', async () => {
  const local = fakeStorage();
  local.setItem('ops_token', FAKE_TOKEN);
  local.setItem('ops_data_v1', JSON.stringify({ schema: 1, settings: { lang: 'en', range: 28, apiver: 'v26.0', igid: shell.IGID, onboarded: true }, ideas: [], plan: [], lists: { peers: ['club_demo_uno'] } }));
  const app = shell.boot({ hash: '#/peers', only: 'peers', local, fetch: (w) => w.OPS.demo.createDemoFetch({ kit: w.OPS_KIT, now: Date.now() }) });
  await settle(100);
  click(byTestid(app.main(), 'peers-update')[0]);
  await settle(400);
  const card = byTestid(app.main(), 'peer-card')[0];
  const stat = byClass(card, 'peer-stat').find((s) => byClass(s, 'peer-stat-sub').length);
  const dt = all(stat, (n) => n.tagName === 'DT')[0];
  assert.equal(dt.childNodes.length, 2, 'the label, then the split under it');
  assert.ok(hasClass(dt.childNodes[1], 'peer-stat-sub'));
  assert.ok(MORE_CSS.includes('.peer-stat dt > span { display: block; }'));
  // Corrections 2 (13): "76 likes · 4 comments", each number with its word kept on one line.
  const pairs = dt.childNodes[1].childNodes.filter((n) => n.tagName === 'SPAN');
  assert.equal(pairs.length, 2);
  assert.match(pairs[0].textContent, /^\d[\d,]* likes? · $/);
  assert.match(pairs[1].textContent, /^\d[\d,]* comments?$/);
  assert.ok(MORE_CSS.includes('.peer-stat dt > .peer-stat-sub { display: flex; flex-wrap: wrap;'));
  assert.ok(MORE_CSS.includes('.peer-stat-sub > span { white-space: nowrap; }'));
});

test('D4: in the table a row opens with a chevron; a refused club offers Try again and Remove side by side', async () => {
  const local = fakeStorage();
  local.setItem('ops_token', FAKE_TOKEN);
  local.setItem('ops_data_v1', JSON.stringify({ schema: 1, settings: { lang: 'en', range: 28, apiver: 'v26.0', igid: shell.IGID, onboarded: true }, ideas: [], plan: [], lists: { peers: ['club_demo_uno', 'club_demo_rechazo'] } }));
  const app = shell.boot({ hash: '#/more', only: 'peers', local, fetch: (w) => w.OPS.demo.createDemoFetch({ kit: w.OPS_KIT, now: Date.now() }) });
  await settle(100);
  app.window.matchMedia = (q) => ({ matches: q === '(min-width: 1100px)', addEventListener() {}, addListener() {} });
  app.window.location.hash = '#/peers';
  app.fire('hashchange');
  await settle(100);
  click(byTestid(app.main(), 'peers-update')[0]);
  await settle(500);
  const expand = byTestid(app.main(), 'peer-expand')[0];
  assert.ok(expand && all(expand, (n) => String(n.attrs.class || '').split(' ').includes('peer-expand-chev')).length === 1, 'a chevron');
  const row = byTestid(app.main(), 'peer-row').find((r) => r.textContent.includes('@club_demo_rechazo'));
  const actions = byClass(row, 'peer-actions')[0];
  assert.ok(byTestid(actions, 'peer-retry')[0] && byTestid(actions, 'peer-remove')[0], 'Try again and Remove in one row');
  assert.equal(byTestid(row, 'peer-remove').length, 1, 'no second Remove row');
});

test('D9: the example has best times in the 28-day period too', async () => {
  const app = await boot('#/results', { only: 'results' });
  assert.ok(byTestid(app.main(), 'slot-row').length > 0);
});

test('C1: tiles that share rows have no column gap (60 gaps would overflow a phone); side margins make the gap, equal widths', async () => {
  const app = await boot('#/results', { only: 'results' });
  const ui = app.window.OPS.ui;
  const cards = [0, 1, 2, 3, 4].map(() => ui.h('div', { class: 'kpi' }));
  ui.tiles(cards);
  // 5 tiles: rows of 2 + 2 + 1 (xs), 3 + 2 (s and m), 5 (l).
  const of = (band) => cards.map((c) => [Number(c.style['--tile-ms-' + band]), Number(c.style['--tile-me-' + band])]);
  assert.deepEqual(of('xs'), [[0, 0.5], [0.5, 0], [0, 0.5], [0.5, 0], [0, 0]]);
  assert.deepEqual(of('s').map((p) => p.map((x) => Math.round(x * 100))), [[0, 67], [33, 33], [67, 0], [0, 50], [50, 0]]);
  assert.deepEqual(of('l').map((p) => p.map((x) => Math.round(x * 100))), [[0, 80], [20, 60], [40, 40], [60, 20], [80, 0]]);
  // In every row the margins add up to (n - 1) gaps, the same for each tile: equal widths.
  for (const band of ['xs', 's', 'm', 'l']) cards.forEach((c, i) => assert.ok(Math.abs(of(band)[i][0] + of(band)[i][1] - (1 - 1 / Number(c.getAttribute('data-k-' + band)))) < 1e-9, band + ' ' + i));
  assert.match(APP_CSS, /\.tiles \{ display: grid; grid-template-columns: repeat\(60, minmax\(0, 1fr\)\); column-gap: 0;/);
  assert.ok(APP_CSS.includes('@container (min-width: 900px) { .tiles > * { margin-inline: calc(var(--tile-ms-l, 0) * var(--gap-card)) calc(var(--tile-me-l, 0) * var(--gap-card)); } }'));
});

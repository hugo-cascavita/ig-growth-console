'use strict';
// Third corrections batch for v1.1 (items 2, 3, 5 to 8; item 1 is tests/series-edges.test.js):
// Back onto a dead panel entry, the pinned tooltip beside its own tap column (D1), the audience
// card below 100 followers (D2), the Home no-data line and compact tile reasons (D3), and the names
// the update from the old console left out.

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
const hasClass = (n, c) => !!(n.classList && n.classList.contains(c));
const byClass = (root, c) => all(root, (n) => hasClass(n, c));
const panel = (app) => byTestid(app.document.body, 'drill')[0] || null;

async function boot(hash, o = {}) {
  const g = graph();
  const fetch = (w) => {
    const f = g.make(w);
    if (!o.wrap) return f;
    return (url, init) => f(url, init).then((res) => ({ status: res.status, ok: res.ok, json: () => res.json().then((b) => o.wrap(String(url), b)) }));
  };
  const app = shell.boot({ hash, only: o.only, local: o.local || liveStorage(o.settings), fetch });
  await settle(o.wait || 300);
  return app;
}

// A profile answer with fewer than 100 followers (her own profile, not a club lookup).
const under100 = (url, body) => {
  if (/business_discovery/.test(url) || !body || typeof body.followers_count !== 'number') return body;
  return Object.assign({}, body, { followers_count: 64 });
};

// ---------- 2. Back onto a dead entry closes the open panel in one press ----------

test('2: with no step back pending or just timed out, Back onto a closed panel\'s entry closes the open panel and steps over the dead entry', async () => {
  const app = await boot('#/results', { only: 'results' });
  const w = app.window;
  // A dead entry under the page: a panel left by a link, its entry never stepped back over.
  const hs = { stack: [{ state: null }, { state: { opsDrill: 'gone' } }], i: 1, backs: 0 };
  w.history = {
    get state() { return hs.stack[hs.i].state; },
    pushState(s) { hs.stack = hs.stack.slice(0, hs.i + 1); hs.stack.push({ state: s }); hs.i += 1; },
    replaceState(s) { hs.stack[hs.i] = { state: s }; },
    back() { hs.backs += 1; if (hs.i > 0) hs.i -= 1; setTimeout(() => app.fire('popstate', { state: hs.stack[hs.i].state }), 0); },
  };
  w.OPS.ui.drill({ key: 'open-b', content: () => ({ title: 'B', items: [], empty: { text: 'none' } }) });
  await settle(20);
  assert.equal(hs.stack.length, 3);
  assert.ok(panel(app));
  // Her Back: the browser pops B's entry and lands on the dead one.
  hs.i -= 1;
  app.fire('popstate', { state: hs.stack[hs.i].state });
  assert.equal(panel(app), null, 'one press closes the open panel');
  assert.equal(hs.backs, 1, 'the dead entry is stepped over');
  await settle(20);
  assert.equal(hs.i, 0);
  assert.equal(panel(app), null);
});

// ---------- 6 (D1). A pinned tooltip never covers its own mark's tap column ----------

test('6 (D1): at 375 on touch the pinned tooltip on the hourly bars clears the tapped column, stays 8 px inside, and a second tap lets go', async () => {
  const app = await boot('#/results', { only: 'results' });
  const doc = app.document;
  const card = byTestid(app.main(), 'chart-online')[0];
  const plot = byClass(card, 'chart-live')[0];
  const marks = byClass(plot, 'mark');
  assert.ok(marks.length >= 24);
  const VW = 375;
  const VH = 667;
  doc.documentElement.clientWidth = VW;
  doc.documentElement.clientHeight = VH;
  const TW = 220;
  const TH = 96;
  const proto = Object.getPrototypeOf(doc.body);
  const before = { w: Object.getOwnPropertyDescriptor(proto, 'offsetWidth'), h: Object.getOwnPropertyDescriptor(proto, 'offsetHeight') };
  Object.defineProperty(proto, 'offsetWidth', { configurable: true, get() { return this.attrs && this.attrs.id === 'chart-tip' ? TW : 0; } });
  Object.defineProperty(proto, 'offsetHeight', { configurable: true, get() { return this.attrs && this.attrs.id === 'chart-tip' ? TH : 0; } });
  try {
    const tip = () => all(doc.body, (n) => n.attrs.id === 'chart-tip')[0];
    // Columns 13 px wide from x = 12; the bar is the lower part of its column.
    const layout = (top, bottom) => marks.forEach((m, k) => {
      const left = 12 + k * 13;
      m.getBoundingClientRect = () => ({ left, right: left + 12, width: 12, top, bottom, height: bottom - top });
      const bar = byClass(m, 'bar')[0];
      if (bar) bar.getBoundingClientRect = () => ({ left, right: left + 12, width: 12, top: bottom - 30, bottom, height: 30 });
    });
    const tap = (k, y) => {
      const r = marks[k].getBoundingClientRect();
      const e = { pointerType: 'touch', clientX: r.left + 6, clientY: y, target: marks[k] };
      (plot.listeners.pointerdown || []).forEach((fn) => fn(e));
      (plot.listeners.pointerup || []).forEach((fn) => fn(e));
    };
    const box = () => {
      const t = tip();
      const left = parseFloat(t.style.left);
      const top = parseFloat(t.style.top);
      return { left, top, right: left + TW, bottom: top + TH };
    };
    const clear = (b, c) => b.right <= c.left || b.left >= c.right || b.bottom <= c.top || b.top >= c.bottom;
    // Plot mid-page, plot near the top (no room above), and a plot taller than the room above and below.
    for (const [top, bottom, k] of [[300, 420, 12], [40, 160, 0], [40, 600, 19], [40, 600, 27]]) {
      layout(top, bottom);
      const i = Math.min(k, marks.length - 1);
      const col = marks[i].getBoundingClientRect();
      const y = Math.round((col.top + col.bottom) / 2);
      tap(i, y);
      assert.equal(tip().hidden, false, 'pinned');
      const b = box();
      assert.ok(clear(b, col), JSON.stringify({ top, bottom, i, b, col }));
      assert.ok(b.left >= 8 && b.right <= VW - 8 && b.top >= 8 && b.bottom <= VH - 8, '8 px inside: ' + JSON.stringify(b));
      // The second tap on the same spot reaches the mark and lets go.
      tap(i, y);
      assert.equal(tip().hidden, true, 'a second tap unpins');
    }
  } finally {
    if (before.w) Object.defineProperty(proto, 'offsetWidth', before.w); else delete proto.offsetWidth;
    if (before.h) Object.defineProperty(proto, 'offsetHeight', before.h); else delete proto.offsetHeight;
  }
});

// ---------- 7 (D2). Below 100 followers the audience card says why, it does not load forever ----------

test('7 (D2): "Who follows us?" below 100 followers says Instagram shares it from 100, with no skeleton', async () => {
  const app = await boot('#/results', { only: 'results', wrap: under100, wait: 400 });
  assert.equal(app.ctx.section('demographics').status, 'ok');
  assert.equal(app.ctx.data('demographics'), null);
  const card = byTestid(app.main(), 'chart-audience')[0];
  assert.ok(card.textContent.includes(EN.t('results.audience_under_100')), 'the reason is shown');
  assert.equal(byClass(card, 'skeleton').length, 0, 'no loading skeleton');
  // The other card fed by a below-100 load says so too.
  const online = byTestid(app.main(), 'online-empty')[0];
  assert.ok(online && online.textContent === EN.t('results.online_under_100'));
});

test('7 (D2): a section that answered with nothing is a gap, never "loading", wherever it is drawn', async () => {
  const app = await boot('#/results', { only: 'results' });
  const ctx = app.ctx;
  const shared = app.window.OPS.screens.results.shared;
  const sec = ctx.section;
  ctx.section = (name) => (name === 'series' ? { status: 'ok', data: null } : sec(name));
  try {
    assert.equal(JSON.stringify(shared.tileSpark(ctx, 'reach', Date.now())), '{"values":[]}');
    ctx.section = (name) => (name === 'series' ? { status: 'loading', data: null } : sec(name));
    assert.equal(shared.tileSpark(ctx, 'reach', Date.now()), 'loading');
  } finally { ctx.section = sec; }
});

// ---------- 8 (D3). The Home no-data line, and reasons kept compact ----------

test('8 (D3): the Home line shows only when nothing came at all, and its words fit any period', async () => {
  // Reach refused, everything else there: the tile says why; no page line.
  const refused = await boot('#/home', {
    only: 'home', wait: 400,
    wrap: (url, body) => {
      if (!/\/insights/.test(url) || !/metric_type=total_value/.test(url) || !body || !Array.isArray(body.data)) return body;
      body.data = body.data.map((m) => (m.name === 'reach' ? { name: 'reach' } : m));
      return body;
    },
  });
  assert.equal(byTestid(refused.main(), 'glance-no-data').length, 0, 'one missing figure is said on its tile only');
  assert.ok(byClass(refused.main(), 'kpi-na').length >= 1);

  // Nothing at all: no figures, no posts, no profile number.
  const empty = await boot('#/home', {
    only: 'home', wait: 400,
    wrap: (url, body) => {
      if (/business_discovery/.test(url) || !body) return body;
      if (typeof body.followers_count === 'number') { const b = Object.assign({}, body); delete b.followers_count; return b; }
      // Totals with no number in them; no day values.
      if (/\/insights/.test(url) && Array.isArray(body.data)) return { data: /metric_type=total_value/.test(url) ? body.data.map((m) => ({ name: m.name })) : [] };
      if (/\/media/.test(url) && Array.isArray(body.data)) return { data: [] };
      return body;
    },
  });
  const line = byTestid(empty.main(), 'glance-no-data')[0];
  assert.ok(line, 'nothing came: the line is there');
  assert.equal(line.textContent, EN.t('home.glance_no_data'));
  assert.equal(EN.t('home.glance_no_data'), 'No numbers from Instagram for this period yet.');
  assert.equal(ES.t('home.glance_no_data'), 'Todavía no hay números de Instagram para este periodo.');
  for (const lang of [EN, ES]) assert.ok(!/week|semana/i.test(lang.t('home.glance_no_data')), 'period-neutral');
});

test('8 (D3): a missing number\'s reason is two lines at most; the "i" shows it whole', async () => {
  const app = await boot('#/home', { only: 'home' });
  const ui = app.window.OPS.ui;
  const t = ui.kpiCard({ label: 'Reach', value: null, reason: EN.t('common.metric_gone_reason') });
  const btn = byClass(t, 'kpi-info')[0];
  const note = byClass(t, 'kpi-note')[0];
  assert.ok(btn, 'every tile with no number has the "i"');
  assert.ok(hasClass(t, 'kpi-has-help'), 'the label keeps clear of it');
  assert.equal(btn.getAttribute('aria-controls'), note.attrs.id);
  assert.equal(note.textContent, EN.t('common.metric_gone_reason'), 'the whole text is in the page for screen readers');
  click(btn);
  assert.equal(btn.getAttribute('aria-expanded'), 'true');
  assert.ok(hasClass(t, 'kpi-open'));
  click(btn);
  assert.ok(!hasClass(t, 'kpi-open'));
  // With help as well, the "i" opens both.
  const h = ui.kpiCard({ label: 'Rate', value: null, note: 'Not enough posts yet', help: 'How it is worked out' });
  const hb = byClass(h, 'kpi-info')[0];
  assert.equal(hb.getAttribute('aria-controls').split(' ').length, 2);
  click(hb);
  assert.equal(byClass(h, 'kpi-help')[0].hidden, false);
  assert.ok(hasClass(h, 'kpi-open'));
  // A tile with a number and no help has no "i".
  assert.equal(byClass(ui.kpiCard({ label: 'Reach', value: '12' }), 'kpi-info').length, 0);
  const css = read('css/app.css');
  assert.ok(css.includes('.kpi .kpi-na > .kpi-note { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden;'));
  assert.ok(css.includes('.kpi.kpi-open .kpi-na > .kpi-note { display: block;'));
});

// ---------- 5. The names the update from the old console left out ----------

function peersApp(local) {
  return shell.boot({
    hash: '#/peers', only: 'peers', local,
    fetch: (w) => w.OPS.demo.createDemoFetch({ kit: w.OPS_KIT, now: Date.now() }),
  });
}

test('5: the note lists the clubs left out; closing clears count and names; a backup carries neither', async () => {
  const local = fakeStorage();
  const many = Array.from({ length: 15 }, (_, i) => 'club_demo_m' + i);
  local.setItem('igc_state_v1', JSON.stringify({ token: FAKE_TOKEN, igid: shell.IGID, lang: 'en', competitors: many }));
  const store = storage.createStore(local, fakeStorage());
  assert.equal(store.migrateFromV1(), true);
  const saved = JSON.parse(local.getItem('ops_data_v1'));
  assert.equal(JSON.stringify(saved.lists.peersCutNames), JSON.stringify(['club_demo_m12', 'club_demo_m13', 'club_demo_m14']));
  const backup = store.exportBackup();
  assert.ok(!backup.includes('peersCutNames') && !backup.includes('club_demo_m13'), 'not in a backup');

  const app = peersApp(local);
  await settle(200);
  const note = byTestid(app.main(), 'peers-cut')[0];
  assert.ok(note);
  const names = '@club_demo_m12, @club_demo_m13, @club_demo_m14';
  assert.ok(note.textContent.includes(EN.tn('peers.migrated_cut_names', 3, { NAMES: names })), note.textContent);
  click(byTestid(note, 'peers-cut-close')[0]);
  const after = JSON.parse(local.getItem('ops_data_v1')).lists;
  assert.equal(after.peersCut, 0);
  assert.equal(after.peersCutNames.length, 0, 'names cleared with the count');
});

test('5: at most 50 names are kept; the rest are counted; one name reads in the singular', () => {
  const local = fakeStorage();
  const many = Array.from({ length: 70 }, (_, i) => 'club_demo_n' + i);
  local.setItem('igc_state_v1', JSON.stringify({ token: FAKE_TOKEN, competitors: many }));
  storage.createStore(local, fakeStorage()).migrateFromV1();
  const lists = JSON.parse(local.getItem('ops_data_v1')).lists;
  assert.equal(lists.peersCut, 58);
  assert.equal(lists.peersCutNames.length, 50);
  assert.equal(lists.peersCutNames[0], 'club_demo_n12');
  // Strings, both languages.
  assert.equal(EN.tn('peers.migrated_cut_names', 1, { NAMES: '@club_demo_a' }), 'Left out: @club_demo_a. To follow it instead, remove a club from the list and add it with the field above.');
  assert.equal(ES.tn('peers.migrated_cut_names', 1, { NAMES: '@club_demo_a' }), 'Quedó fuera: @club_demo_a. Para seguirlo en su lugar, quita un club de la lista y añádelo con el campo de arriba.');
  assert.equal(EN.tn('peers.migrated_cut_names', 2, { NAMES: '@a, @b' }), 'Left out: @a, @b. To follow one of them instead, remove a club from the list and add it with the field above.');
  assert.equal(ES.tn('peers.migrated_cut_names', 2, { NAMES: '@a, @b' }), 'Quedaron fuera: @a, @b. Para seguir a alguno en su lugar, quita un club de la lista y añádelo con el campo de arriba.');
  assert.equal(EN.t('peers.migrated_cut_more', { NAMES: '@a', N: 8 }), '@a and 8 more');
  assert.equal(ES.t('peers.migrated_cut_more', { NAMES: '@a', N: 8 }), '@a y 8 más');
  // Names saved by hand are cleaned like the list (handles only, at most 50).
  const store = storage.createStore(fakeStorage(), fakeStorage());
  const parsed = store.parseBackup(JSON.stringify({ app: 'open-padel-content-studio', schema: 1, data: { schema: 1, settings: {}, ideas: [], plan: [], lists: { peers: [], peersCutNames: many } } }), {});
  assert.ok(!parsed.lists.peersCutNames || parsed.lists.peersCutNames.length <= 50);
});

// v1.1 integration pass: Other clubs and the shared drill-down working together. A paint that
// throws shows an error with Try again; an empty post list that contradicts media_count is
// unknown; a key that may not look clubs up stops the run once; a restore says which clubs the
// 12-club cap leaves out; an Add that hits a stop error stops the queue too, and says what its busy
// button is doing; the neutral "could not be read" note; the cards' top posts in the shared panel;
// the touch action of an online hour with no posts; the panel's sort control on a narrow sheet.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const shell = require('./shell.js');
const storage = require('../js/core/storage.js');
const { createApi, errorKey } = require('../js/api.js');
const { i18n, kit, ROOT, FAKE_TOKEN, memoryStorage } = require('./helpers.js');

const { byTestid, all, click, settle, fakeStorage, json, liveStorage, graph } = shell;
const EN = i18n('en');
const ES = i18n('es');
const hasClass = (n, c) => !!(n.classList && n.classList.contains(c));

// Live mode on the example responder; override(handle, n) answers a club lookup instead.
function live(opts = {}) {
  const local = fakeStorage();
  local.setItem('ops_token', FAKE_TOKEN);
  local.setItem('ops_data_v1', JSON.stringify({
    schema: 1, settings: { lang: opts.lang || 'en', range: 28, apiver: 'v26.0', igid: shell.IGID, onboarded: true },
    ideas: [], plan: [], lists: { peers: opts.peers || [] },
  }));
  const asked = {};
  const make = (window) => {
    const fake = window.OPS.demo.createDemoFetch({ kit: window.OPS_KIT, now: Date.now() });
    return (url, init) => {
      const m = /business_discovery\.username\(([^)]+)\)/.exec(decodeURIComponent(String(url)));
      if (!m) return fake(url, init);
      asked[m[1]] = (asked[m[1]] || 0) + 1;
      return (opts.override && opts.override(m[1], asked[m[1]])) || fake(url, init);
    };
  };
  const app = shell.boot({ hash: '#/peers', only: 'peers', local, fetch: make });
  app.asked = asked;
  return app;
}

function cardOf(app, handle) {
  return byTestid(app.main(), 'peer-card').find((c) => all(c, (n) => n.tagName === 'H3')[0].textContent === '@' + handle);
}

function submitAdd(app, handle) {
  byTestid(app.main(), 'peer-input')[0].value = handle;
  (byTestid(app.main(), 'peer-form')[0].listeners.submit || []).forEach((fn) => fn({ preventDefault() {} }));
}

const panel = (app) => byTestid(app.document.body, 'drill')[0] || null;

// ---------- 1. a paint that throws ----------

test('Other clubs: a paint that throws leaves an error with Try again in the clubs region, not the last paint', async () => {
  const app = live({ peers: ['club_demo_uno'] });
  await settle(400);
  assert.ok(cardOf(app, 'club_demo_uno'));
  const analysis = app.window.OPS.analysis;
  const sortPeers = analysis.sortPeers;
  const logged = [];
  const consoleWas = app.window.console;
  app.window.console = { error: (e) => logged.push(e), log() {}, warn() {} };
  analysis.sortPeers = () => { throw new Error('paint broke'); };
  try {
    const sel = byTestid(app.main(), 'peer-sort-select')[0];
    sel.value = 'per100';
    (sel.listeners.change || []).forEach((fn) => fn({}));
    assert.equal(logged.length, 1, 'logged');
    assert.equal(byTestid(app.main(), 'peer-card').length, 0, 'not frozen on the last paint');
    const block = all(app.main(), (n) => hasClass(n, 'error-block'))[0];
    assert.ok(block, 'an error block');
    assert.ok(block.textContent.includes(EN.t('errors.unknown')));
    const retry = all(block, (n) => n.tagName === 'BUTTON')[0];
    assert.ok(retry.textContent.includes(EN.t('common.try_again')));
    analysis.sortPeers = sortPeers;
    click(retry);
    assert.ok(cardOf(app, 'club_demo_uno'), 'Try again paints the clubs');
    assert.equal(all(app.main(), (n) => hasClass(n, 'error-block')).length, 0);
  } finally {
    analysis.sortPeers = sortPeers;
    app.window.console = consoleWas;
  }
});

// ---------- 2. an empty list from an account with posts ----------

test('loadPeer: an empty post list while media_count says there are posts is unknown (null), never 0 posts', async () => {
  const answer = (bd) => createApi({ fetch: () => Promise.resolve(json(200, { business_discovery: Object.assign({ username: 'club_demo_x', followers_count: 10 }, bd), id: '1' })), token: 'T', igid: '1' });
  const contradicts = await answer({ media_count: 8, media: { data: [] } }).loadPeer('club_demo_x');
  assert.equal(contradicts.media, null);
  assert.equal(contradicts.complete, false);
  const none = await answer({ media_count: 0, media: { data: [] } }).loadPeer('club_demo_x');
  assert.deepEqual(none.media, [], 'no posts at all: an honest 0');
  const unknownCount = await answer({ media: { data: [] } }).loadPeer('club_demo_x');
  assert.deepEqual(unknownCount.media, [], 'nothing contradicts an empty list without a count');
});

test('Other clubs: such a club says Instagram did not send its posts, in both languages', async () => {
  for (const lang of ['en', 'es']) {
    const L = i18n(lang);
    const body = { business_discovery: { username: 'club_demo_vacio', followers_count: 900, media_count: 14, media: { data: [] } }, id: shell.IGID };
    const app = live({ lang, peers: ['club_demo_vacio'], override: () => json(200, body) });
    await settle(400);
    const card = cardOf(app, 'club_demo_vacio');
    assert.ok(card.textContent.includes(L.t('peers.reason_no_media')), card.textContent);
    const weekly = all(card, (n) => n.tagName === 'DD')[1].textContent;
    assert.ok(weekly.includes(L.t('common.not_available')) && !/\b0\b/.test(weekly), weekly);
  }
});

// ---------- 3. a key that may not look clubs up ----------

test('errorKey: a permission refusal of a club lookup (code 10, 200-299) is the key, not "unknown"', () => {
  for (const code of [10, 200, 250, 299]) {
    assert.deepEqual(errorKey({ code, message: 'no permission' }, null, { kind: 'peer', username: 'club_demo_x' }), { key: 'errors.peer_not_enabled' }, String(code));
  }
  assert.equal(errorKey({ code: 300 }, null, { kind: 'peer' }).key, 'errors.unknown');
  assert.equal(errorKey({ code: 10 }, null, { kind: 'reply' }).key, 'errors.reply_not_enabled', 'replies keep theirs');
  assert.equal(EN.t('errors.peer_not_enabled'), 'This key does not allow looking up other clubs. Only the administrator can fix this.');
  assert.equal(ES.t('errors.peer_not_enabled'), 'Esta clave no permite buscar otros clubes. Solo el administrador puede arreglarlo.');
  for (const L of [EN, ES]) assert.doesNotMatch(L.t('errors.peer_not_enabled'), /token|viral/i);
});

test('Update all stops after the first permission refusal instead of failing for every club', async () => {
  const refused = () => json(400, { error: { message: '(#10) Application does not have permission for this action', type: 'OAuthException', code: 10 } });
  const app = live({ peers: ['club_demo_uno', 'padel_demo_dos', 'academia_demo_tres'], override: refused });
  await settle(400);
  assert.equal(Object.values(app.asked).reduce((a, b) => a + b, 0), 1, 'one lookup, then the run stopped');
  const reason = EN.t('peers.state_not_loaded_because', { REASON: EN.t('errors.peer_not_enabled') });
  const waiting = byTestid(app.main(), 'peer-card').filter((c) => c.textContent.includes(reason));
  assert.equal(waiting.length, 2, 'the others say why they are not loaded');
  click(byTestid(app.main(), 'peers-update')[0]);
  await settle(400);
  assert.equal(Object.values(app.asked).reduce((a, b) => a + b, 0), 2, 'Update all: again one lookup, then the stop');
});

// ---------- 4. a restore that the 12-club cap shortens ----------

test('restore: the clubs past the 12-club cap are counted, and the confirmation says so once', async () => {
  const handles = Array.from({ length: 15 }, (_, i) => 'club_demo_n' + i).concat(['club_demo_n0', 'bad name', 'greystar']);
  const store = storage.createStore(memoryStorage(), memoryStorage(), { now: () => Date.now() });
  const d = storage.defaultData();
  d.lists = { peers: handles };
  const text = JSON.stringify({ app: 'open-padel-content-studio', schema: 1, data: d });
  const info = {};
  assert.equal(store.parseBackup(text, info).lists.peers.length, 12);
  assert.equal(info.peersCut, 3, 'repeats, bad names and old leftovers are not counted as cut');
  const fits = {};
  d.lists = { peers: handles.slice(0, 12) };
  store.parseBackup(JSON.stringify({ app: 'open-padel-content-studio', schema: 1, data: d }), fits);
  assert.equal(fits.peersCut, 0);

  const app = shell.boot({ hash: '#/advanced', only: 'advanced', local: liveStorage(), fetch: (w) => graph().make(w) });
  await settle(200);
  assert.equal(app.ctx.actions.previewBackup(text).peersCut, 3);
  const file = all(app.main(), (n) => n.tagName === 'INPUT' && n.attrs.type === 'file')[0];
  file.files = [{ text: () => Promise.resolve(text) }];
  (file.listeners.change || []).forEach((fn) => fn({}));
  await settle(50);
  const dialog = byTestid(app.document.body, 'restore-confirm')[0];
  assert.ok(dialog, 'the restore confirmation');
  const note = byTestid(dialog, 'restore-peers-cut');
  assert.equal(note.length, 1);
  assert.equal(note[0].textContent, EN.t('advanced.restore_peers_cut', { N: 15, MAX: 12 }));
  assert.equal(EN.t('advanced.restore_peers_cut', { N: 15, MAX: 12 }), 'The file has 15 clubs in Other clubs. Only the first 12 are kept.');
  assert.equal(ES.t('advanced.restore_peers_cut', { N: 15, MAX: 12 }), 'El archivo tiene 15 clubes en Otros clubes. Solo se guardan los primeros 12.');
});

// ---------- 5. the add form and the queue ----------

test('Add behind a running Update: the busy button says Loading with a status line; a rate limit from Add stops the queue', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const held = { business_discovery: { username: 'club_demo_uno', followers_count: 4200, media_count: 0 }, id: shell.IGID };
  const app = live({
    peers: ['club_demo_rechazo', 'club_demo_uno'],
    override: (h, n) => (h === 'club_demo_uno' && n === 1 ? gate.then(() => json(200, held)) : null),
  });
  await settle(150);
  // The run is held on club_demo_uno; Add waits its turn.
  submitAdd(app, 'club_demo_limite');
  await settle(20);
  const add = byTestid(app.main(), 'peer-add')[0];
  assert.equal(add.getAttribute('aria-busy'), 'true');
  assert.equal(all(add, (n) => hasClass(n, 'btn-label'))[0].textContent, EN.t('app.loading'));
  const status = byTestid(app.main(), 'peer-add-status')[0];
  assert.equal(status.getAttribute('role'), 'status');
  assert.equal(status.textContent, EN.t('peers.loading_club', { USERNAME: 'club_demo_limite' }));
  assert.equal(app.asked.club_demo_limite, undefined, 'not started: one lookup at a time');
  // Her Try again on the refused club queues behind the Add.
  click(byTestid(cardOf(app, 'club_demo_rechazo'), 'peer-retry')[0]);
  release();
  await settle(400);
  assert.equal(app.asked.club_demo_limite, 1);
  assert.equal(app.asked.club_demo_rechazo, 1, 'the rate limit from Add stopped the queued retry');
  const form = byTestid(app.main(), 'peer-form')[0];
  assert.ok(form.textContent.includes(EN.t('errors.too_many_requests')), form.textContent);
  assert.equal(add.getAttribute('aria-busy'), null, 'not busy any more');
  assert.equal(all(add, (n) => hasClass(n, 'btn-label'))[0].textContent, EN.t('peers.btn_add'));
  assert.equal(status.textContent, '');
  assert.ok(!JSON.parse(app.local.getItem('ops_data_v1')).lists.peers.includes('club_demo_limite'), 'not added');
  // The stop holds like a run's: a later visit looks nothing up on its own.
  app.window.location.hash = '#/more';
  app.fire('hashchange');
  await settle(30);
  app.window.location.hash = '#/peers';
  app.fire('hashchange');
  await settle(200);
  assert.equal(app.asked.club_demo_rechazo, 1);
});

// ---------- 6. the neutral "could not be read" note ----------

test('entries that are not posts and undated posts share one neutral note, in both languages', () => {
  assert.equal(EN.tn('peers.note_unreadable', 2, { N: 2 }), '2 posts Instagram sent could not be read and are not counted.');
  assert.equal(ES.tn('peers.note_unreadable', 1, { N: 1 }), '1 publicación que envió Instagram no se pudo leer y no se cuenta.');
  for (const L of [EN, ES]) assert.doesNotMatch(L.tn('peers.note_unreadable', 2, { N: 2 }) + L.tn('peers.note_unreadable', 1, { N: 1 }), /fecha|date/i);
});

// ---------- 7. the cards' top posts in the shared panel ----------

for (const lang of ['en', 'es']) {
  const L = i18n(lang);
  test('cards (' + lang + '): "Top 3 recent posts" opens the shared panel with likes and comments, the note, and "Make another like this"', async () => {
    const app = live({ lang, peers: ['club_demo_uno', 'club_demo_oculto'] });
    await settle(400);
    const card = cardOf(app, 'club_demo_uno');
    const btn = byTestid(card, 'peer-details')[0];
    assert.equal(btn.tagName, 'BUTTON');
    assert.equal(btn.getAttribute('aria-haspopup'), 'dialog');
    assert.equal(btn.getAttribute('aria-expanded'), 'false');
    assert.equal(byTestid(card, 'peer-post').length, 0, 'no posts in place');
    click(btn);
    const p = panel(app);
    assert.ok(p, 'the drill-down panel');
    assert.equal(btn.getAttribute('aria-expanded'), 'true');
    assert.ok(p.textContent.includes(L.t('drill.title_peer', { USERNAME: 'club_demo_uno' })));
    assert.ok(p.textContent.includes(L.t('peers.not_for_others')));
    const entries = byTestid(p, 'drill-entry');
    assert.equal(entries.length, 3);
    const labels = all(entries[0], (n) => n.tagName === 'DT').map((n) => n.textContent);
    assert.deepEqual(labels, [L.t('posts.col_likes'), L.t('posts.col_comments')], 'two numbers only');
    const make = byTestid(entries[0], 'drill-make')[0];
    assert.ok(make.getAttribute('href').startsWith('#/create/ideas?format='));
    const sel = all(p, (n) => n.tagName === 'SELECT')[0];
    assert.deepEqual(all(sel, (n) => n.tagName === 'OPTION').map((o) => o.textContent),
      [L.t('peers.col_likes_comments'), L.t('posts.col_likes'), L.t('posts.col_comments'), L.t('posts.col_date')]);
    click(all(p, (n) => hasClass(n, 'dialog-close'))[0]);
    assert.equal(panel(app), null);

    // Hidden likes: "Hidden", never 0 and never just "Not available".
    click(byTestid(cardOf(app, 'club_demo_oculto'), 'peer-details')[0]);
    const hid = byTestid(panel(app), 'drill-entry')[0];
    assert.equal(all(hid, (n) => n.tagName === 'DD')[0].textContent, L.t('peers.hidden_cell'));
    click(all(panel(app), (n) => hasClass(n, 'dialog-close'))[0]);
  });
}

// ---------- 8. touch on an online hour with no posts ----------

test('followers online, touch: a pinned hour with no posts offers "Plan a post" in the tooltip, and it goes to the plan', async () => {
  const g = graph();
  const app = shell.boot({ hash: '#/results', only: 'results', local: liveStorage(), fetch: (w) => g.make(w) });
  await settle(250);
  const card = byTestid(app.main(), 'chart-online')[0];
  const grid = all(card, (n) => hasClass(n, 'chart-live') && all(n, (c) => hasClass(c, 'heat-cell')).length > 0)[0];
  const cells = all(grid, (n) => hasClass(n, 'heat-cell') && hasClass(n, 'mark'));
  const DAY = 86400000;
  const now = Date.now();
  const since = now - app.ctx.range * DAY;
  const count = (dow, hr) => app.ctx.analysis.list.filter((m) => {
    const d = new Date(m.ts);
    return m.ts >= since && now - m.ts >= 48 * 3600e3 && d.getDay() === dow && Math.abs(d.getHours() - hr) <= 1;
  }).length;
  const keyOf = (c) => c.getAttribute('data-drill-key').split(':').map(Number).slice(1);
  const tap = (cell) => {
    // The cell is where the finger lands; every other cell is far away.
    cell.getBoundingClientRect = () => ({ left: 500, top: 500, width: 10, height: 10, right: 510, bottom: 510 });
    const e = { pointerType: 'touch', clientX: 505, clientY: 505, target: cell };
    (grid.listeners.pointerdown || []).forEach((fn) => fn(e));
    (grid.listeners.pointerup || []).forEach((fn) => fn(e));
    cell.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 });
  };
  const tip = () => all(app.document.body, (n) => n.attrs.id === 'chart-tip')[0];
  const tipBtn = () => all(tip(), (n) => hasClass(n, 'tip-btn'))[0];

  const empty = cells.find((c) => count(...keyOf(c)) === 0);
  const full = cells.find((c) => count(...keyOf(c)) > 0);
  assert.ok(empty && full);
  tap(full);
  assert.equal(tipBtn().hidden, false);
  const n = count(...keyOf(full));
  assert.equal(tipBtn().textContent, EN.tn('drill.see_posts', n, { N: n }), 'with posts: unchanged');

  tap(empty);
  const [dow, hr] = keyOf(empty);
  assert.equal(tip().hidden, false);
  assert.equal(tipBtn().hidden, false, 'an action on an hour with no posts');
  const plan = EN.t('drill.btn_plan_slot', { DAY: { key: 'create.plan_days.' + ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][dow] }, TIME: '' });
  assert.ok(tipBtn().textContent.startsWith(plan.slice(0, plan.indexOf(' at '))), tipBtn().textContent);
  assert.ok(tipBtn().textContent.length > plan.length, 'with the time: ' + tipBtn().textContent + ' / hour ' + hr);
  // The click the browser sends right after the tap can land on the button drawn under the finger:
  // ignored. Her own press a moment later goes.
  click(tipBtn());
  assert.equal(app.window.location.hash, '#/results', 'the click of the tap itself does not press the button');
  await settle(400);
  click(tipBtn());
  assert.equal(app.window.location.hash, '#/plan');
  assert.equal(tip().hidden, true);
});

// ---------- 9. the panel's sort on a narrow sheet ----------

test('drill panel: below 400 px of panel width the sort label stacks above a full-width select', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css', 'app.css'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(css.includes('.drill-body { container-type: inline-size; }'));
  const at = css.indexOf('@container (max-width: 400px) {');
  assert.ok(at > 0);
  const rule = css.slice(at, css.indexOf('\n}', at));
  assert.ok(rule.includes('.drill-sort { flex-direction: column; align-items: stretch; }'), rule);
  assert.ok(rule.includes('.drill-sort .select { flex: none; width: 100%; max-width: none; padding-left: 12px; padding-right: 12px; font-size: var(--fs-small); }'), rule);
  assert.equal(kit.strings.drill.sort_label.es, 'Ordenar por');
});

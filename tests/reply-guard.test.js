// A public reply is never sent twice: the real shell (ui.js + app.js) and the real Comments screen
// in a sandbox, with a live-looking Graph whose reply POST can be held, failed or paged.
// Also: setDisabled never re-enables on an empty reason, a missing stored error key shows the
// generic error, and an item dropped on save shows the "some items" banner.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT, FAKE_TOKEN, i18n } = require('./helpers.js');
const api = require('../js/api.js');
const storage = require('../js/core/storage.js');

const ORDER = [
  'kit.generated.js',
  'core/util.js', 'core/placeholders.js', 'core/i18n.js', 'core/analysis.js', 'core/ideas.js',
  'core/script.js', 'core/replies.js', 'core/brief.js', 'core/plan.js', 'core/storage.js',
  'api.js', 'demo.js', 'ui.js', 'screens/comments.js', 'app.js',
];
const SOURCES = Object.fromEntries(ORDER.map((f) => [f, fs.readFileSync(path.join(ROOT, 'js', f), 'utf8')]));
const IGID = require('../js/demo.js').IGID;

class FakeNode {
  constructor(tag) {
    this.tagName = String(tag || '').toUpperCase();
    this.childNodes = [];
    this.attrs = {};
    this.style = {};
    this.dataset = {};
    this.listeners = {};
    this.parentNode = null;
    this.text = '';
    this.root = false;
    const set = new Set();
    this.classList = { add: (c) => set.add(c), remove: (c) => set.delete(c), toggle: (c, on) => (on ?? !set.has(c)) ? set.add(c) : set.delete(c), contains: (c) => set.has(c) };
  }
  get firstChild() { return this.childNodes[0] || null; }
  get children() { return this.childNodes; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n.root; }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.childNodes.push(c); return c; }
  insertBefore(c) { return this.appendChild(c); }
  removeChild(c) { this.childNodes = this.childNodes.filter((x) => x !== c); c.parentNode = null; return c; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  hasAttribute(k) { return k in this.attrs; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  removeEventListener() {}
  querySelector() { return null; }
  querySelectorAll() { return []; }
  contains() { return false; }
  focus() {}
  setSelectionRange() {}
  scrollIntoView() {}
  getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; }
  set textContent(v) { this.childNodes = []; this.text = String(v); }
  get textContent() { return this.text + this.childNodes.map((c) => c.textContent).join(''); }
}

function all(node, pred, out = []) {
  if (pred(node)) out.push(node);
  node.childNodes.forEach((c) => all(c, pred, out));
  return out;
}
const byTestid = (node, id) => all(node, (n) => n.attrs['data-testid'] === id);
function click(node) {
  const e = { currentTarget: node, target: node, preventDefault() {}, stopImmediatePropagation() {} };
  (node.listeners.click || []).forEach((fn) => fn(e));
}
function type(textarea, value) {
  textarea.value = value;
  (textarea.listeners.input || []).forEach((fn) => fn({ target: textarea }));
}

function fakeStorage() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    map: m,
  };
}

function liveStorage() {
  const local = fakeStorage();
  local.setItem('ops_token', FAKE_TOKEN);
  local.setItem('ops_data_v1', JSON.stringify({ schema: 1, settings: { lang: 'en', range: 28, apiver: 'v26.0', igid: IGID, onboarded: true }, ideas: [], plan: [], lists: {} }));
  return local;
}

const json = (status, body) => ({ status, ok: status < 400, json: () => Promise.resolve(body) });
const notJson = (status) => ({ status, ok: false, json: () => Promise.reject(new SyntaxError('not json')) });

// The demo responder as a live Graph (profile renamed live_club). onReply(url, init) answers every
// request whose path ends in /replies (POST to send, GET to check).
function graph(onReply) {
  const calls = [];
  const make = (window) => {
    const demo = window.OPS.demo.createDemoFetch({ kit: window.OPS_KIT, now: Date.now() });
    return (url, init) => {
      const u = String(url);
      calls.push({ url: u, method: (init && init.method) || 'GET', body: init && init.body ? String(init.body) : '' });
      if (/\/replies(\?|$)/.test(u)) return onReply(u, init || {});
      return demo(url, init).then((res) => ({
        status: res.status, ok: res.ok,
        json: () => res.json().then((b) => (b && b.username ? Object.assign({}, b, { username: 'live_club' }) : b)),
      }));
    };
  };
  const posts = () => calls.filter((c) => c.method === 'POST' && /\/replies/.test(c.url));
  return { make, calls, posts };
}

function boot(o = {}) {
  const ids = {};
  const document = {
    createElement: (t) => new FakeNode(t),
    createElementNS: (ns, t) => new FakeNode(t),
    createTextNode: (s) => { const n = new FakeNode('#text'); n.text = String(s); return n; },
    getElementById: (id) => { if (!ids[id]) { ids[id] = new FakeNode('div'); ids[id].root = true; } return ids[id]; },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    documentElement: new FakeNode('html'),
    head: new FakeNode('head'),
    body: Object.assign(new FakeNode('body'), { root: true }),
    activeElement: null,
    execCommand: () => false,
  };
  const listeners = {};
  const local = o.local || fakeStorage();
  const session = fakeStorage();
  const window = {
    URL, URLSearchParams, console, Promise, setTimeout, clearTimeout, Date, JSON, Math, AbortController,
    document,
    location: { hash: o.hash || '#/comments', search: '', pathname: '/index.html', protocol: 'https:', reload() {} },
    history: { replaceState(a, b, url) { window.location.hash = url.slice(url.indexOf('#')); } },
    navigator: { userAgent: 'node', standalone: false, onLine: true },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    scrollTo() {},
    scrollY: 0,
    localStorage: local,
    sessionStorage: session,
    fetch: () => Promise.reject(new Error('no network in tests')),
  };
  window.self = window;
  window.window = window;
  vm.createContext(window);
  let ctx = null;
  for (const file of ORDER) {
    if (file === 'app.js') {
      if (o.fetch) window.fetch = o.fetch(window);
      // Every screen is the real Comments screen's renderer; it hands the test the app's ctx.
      const screen = window.OPS.screens.comments;
      const render = screen.render;
      screen.render = (root, c) => { ctx = c; if (/comments/.test(window.location.hash)) render(root, c); };
      window.OPS.screens.home = { render: screen.render };
    }
    vm.runInContext(SOURCES[file], window, { filename: file });
  }
  const fire = (type, e) => (listeners[type] || []).forEach((fn) => fn(e || {}));
  return {
    window, local, fire, document, ids,
    get ctx() { return ctx; },
    main: () => document.getElementById('main'),
    banners: () => document.getElementById('banners'),
  };
}

const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

// The first unanswered comment's card parts, as on screen now.
function card(app) {
  const pending = app.ctx.section('comments').data.pending;
  assert.ok(pending.length, 'there is a comment to answer');
  const id = pending[0].id;
  const ta = all(app.main(), (n) => n.tagName === 'TEXTAREA' && n.dataset.commentId === id)[0];
  assert.ok(ta, 'its reply box is on screen');
  // The Post button sits in the same reply area as the textarea.
  let area = ta.parentNode;
  while (area && !byTestid(area, 'post-reply').length) area = area.parentNode;
  return { id, ta, post: byTestid(area, 'post-reply')[0], area };
}

// Types a reply, taps Post and confirms. Returns the card.
async function sendReply(app, text = 'Thanks for asking!') {
  const c = card(app);
  type(c.ta, text);
  click(c.post);
  const ok = byTestid(app.document.body, 'confirm-ok');
  assert.equal(ok.length, 1, 'the confirm dialog is open');
  click(ok[0]);
  await settle(5);
  return c;
}

test('R1: a repaint while a reply POST is in flight cannot produce a second POST', async () => {
  let releasePost;
  const g = graph((url, init) => (init.method === 'POST'
    ? new Promise((r) => { releasePost = () => r(json(200, { id: '999' })); })
    : Promise.resolve(json(200, { data: [] }))));
  const app = boot({ local: liveStorage(), fetch: g.make });
  await settle(120);
  assert.equal(app.ctx.mode, 'live');
  const first = await sendReply(app, 'Thanks for asking!');
  assert.equal(g.posts().length, 1, 'one POST started');
  assert.equal(app.ctx.replyGuard(first.id), 'sending');

  // Repaints: a comments reload finishing, a full refresh, and a language switch.
  await app.ctx.actions.loadComments(20);
  await app.ctx.actions.refresh();
  await settle(40);
  click(byTestid(app.document.getElementById('header'), 'lang-es')[0]);
  await settle(5);

  const again = card(app);
  assert.notEqual(again.post, first.post, 'the card was rebuilt');
  assert.equal(again.ta.value, 'Thanks for asking!', 'her draft is kept');
  assert.equal(again.post.getAttribute('aria-disabled'), 'true', 'Post is disabled while sending');
  assert.equal(again.post.getAttribute('aria-busy'), 'true', 'and shows it is busy');
  type(again.ta, 'Thanks for asking! Edited');
  assert.equal(again.post.getAttribute('aria-disabled'), 'true', 'typing does not re-enable it (sync)');
  click(again.post);
  assert.equal(byTestid(app.document.body, 'confirm-ok').length, 0, 'no second confirm opens');
  await assert.rejects(app.ctx.actions.postReply(first.id, 'direct'), (e) => e.key === 'errors.reply_unknown');
  assert.equal(g.posts().length, 1, 'still one POST');

  releasePost();
  await settle(20);
  assert.equal(g.posts().length, 1);
  assert.equal(app.ctx.replyGuard(first.id), null, 'outcome known: the guard is gone');
  assert.ok(!app.ctx.section('comments').data.pending.some((x) => x.id === first.id), 'the comment counts as answered');
  const stored = JSON.parse(app.local.getItem('ops_data_v1'));
  assert.deepEqual(stored.lists.replyUnknown, []);
});

test('R1b: a reply whose outcome is unknown stays blocked after a reload, and the store holds only ids', async () => {
  const g = graph((url, init) => Promise.resolve(init.method === 'POST' ? notJson(502) : json(200, { data: [] })));
  const local = liveStorage();
  const app = boot({ local, fetch: g.make });
  await settle(120);
  const c = await sendReply(app, 'Our courts open at 7 secret-reply-text');
  await settle(10);
  assert.equal(app.ctx.replyGuard(c.id), 'unknown', 'a 502 on the POST is "may have been posted"');
  const raw = local.getItem('ops_data_v1');
  const stored = JSON.parse(raw);
  assert.deepEqual(stored.lists.replyUnknown.map((x) => x.id), [c.id]);
  assert.deepEqual(Object.keys(stored.lists.replyUnknown[0]).sort(), ['id', 't']);
  assert.ok(!raw.includes('secret-reply-text'), 'the reply text is never stored');
  const commenter = app.ctx.section('comments').data.pending.find((x) => x.id === c.id).username;
  assert.ok(!raw.includes('"' + commenter + '"'), 'nor the commenter');

  // A reload (a new app on the same storage).
  const g2 = graph((url, init) => Promise.resolve(init.method === 'POST' ? json(200, { id: '1' }) : json(200, { data: [] })));
  const again = boot({ local, fetch: g2.make });
  await settle(120);
  assert.equal(again.ctx.replyGuard(c.id), 'unknown');
  const k = card(again);
  assert.equal(k.id, c.id);
  type(k.ta, 'Sending it again');
  assert.equal(k.post.getAttribute('aria-disabled'), 'true', 'Post is blocked after the reload');
  assert.equal(byTestid(k.area, 'reply-unknown').length, 1, 'and the "check first" banner shows');
  click(k.post);
  assert.equal(byTestid(again.document.body, 'confirm-ok').length, 0);
  assert.equal(g2.posts().length, 0, 'nothing was sent');

  // The check reads every reply, finds none from the club, and lets her send again.
  click(byTestid(k.area, 'reply-check')[0]);
  await settle(20);
  assert.equal(again.ctx.replyGuard(c.id), null);
  assert.deepEqual(JSON.parse(local.getItem('ops_data_v1')).lists.replyUnknown, []);
  assert.equal(card(again).post.getAttribute('aria-disabled'), null, 'Post is enabled again');
});

test('R1b: a send in flight when the page reloads counts as unknown in the new page', async () => {
  const g = graph((url, init) => (init.method === 'POST' ? new Promise(() => {}) : Promise.resolve(json(200, { data: [] }))));
  const local = liveStorage();
  const app = boot({ local, fetch: g.make });
  await settle(120);
  const c = await sendReply(app);
  assert.equal(app.ctx.replyGuard(c.id), 'sending');
  const other = boot({ local, fetch: graph(() => Promise.resolve(json(200, { data: [] }))).make });
  await settle(120);
  assert.equal(other.ctx.replyGuard(c.id), 'unknown');
});

test('R1b: a failed check keeps the guard; an account change clears it', async () => {
  let checkFails = true;
  const g = graph((url, init) => Promise.resolve(init.method === 'POST' ? json(500, { error: { code: 2, message: 'Service temporarily unavailable' } })
    : (checkFails ? notJson(503) : json(200, { data: [] }))));
  const app = boot({ local: liveStorage(), fetch: g.make });
  await settle(120);
  const c = await sendReply(app);
  await settle(10);
  assert.equal(app.ctx.replyGuard(c.id), 'unknown', 'Meta code 2 on the POST is unknown');
  await assert.rejects(app.ctx.actions.checkReply(c.id));
  assert.equal(app.ctx.replyGuard(c.id), 'unknown', 'a failed check changes nothing');
  checkFails = false;
  await app.ctx.actions.changeAccount({ igid: '17841400000000123', apiver: 'v26.0' });
  assert.equal(app.ctx.replyGuard(c.id), null);
  assert.deepEqual(JSON.parse(app.local.getItem('ops_data_v1')).lists.replyUnknown, []);
});

test('R1b: the check pages through every reply, beyond the first 50', async () => {
  const page = (n, from) => Array.from({ length: n }, (_, i) => ({ id: String(from + i), username: 'fan' + (from + i) }));
  const answers = {
    first: { data: page(50, 0), paging: { next: 'https://graph.facebook.com/v26.0/123_4/replies?after=b1&limit=50' } },
    b1: { data: page(50, 50), paging: { next: 'https://graph.facebook.com/v26.0/123_4/replies?after=b2&limit=50' } },
    b2: { data: page(10, 100).concat([{ id: '7', username: 'Live_Club' }]) },
  };
  const urls = [];
  const a = api.createApi({
    token: FAKE_TOKEN, igid: IGID,
    fetch: (url) => { urls.push(String(url)); const m = /after=(b\d)/.exec(url); return Promise.resolve(json(200, answers[m ? m[1] : 'first'])); },
  });
  const names = await a.loadReplies('123_4');
  assert.equal(names.length, 111);
  assert.ok(names.includes('Live_Club'));
  assert.equal(urls.length, 3);
  assert.ok(urls.every((u) => u.startsWith('https://graph.facebook.com/')));

  // A paging link off graph.facebook.com is never followed.
  const evil = api.createApi({
    token: FAKE_TOKEN, igid: IGID,
    fetch: () => Promise.resolve(json(200, { data: page(50, 0), paging: { next: 'https://attacker.example/replies' } })),
  });
  await assert.rejects(evil.loadReplies('123_4'));

  // In the app: a reply found on page 3 is found.
  const g = graph((url, init) => {
    if (init.method === 'POST') return Promise.resolve(notJson(504));
    const m = /after=(b\d)/.exec(url);
    return Promise.resolve(json(200, answers[m ? m[1] : 'first']));
  });
  const app = boot({ local: liveStorage(), fetch: g.make });
  await settle(120);
  const c = await sendReply(app);
  await settle(10);
  assert.equal(app.ctx.replyGuard(c.id), 'unknown');
  assert.equal(await app.ctx.actions.checkReply(c.id), true);
  assert.equal(app.ctx.replyGuard(c.id), null);
  assert.ok(!app.ctx.section('comments').data.pending.some((x) => x.id === c.id));
});

test('R1b: 5xx and Meta codes 1 and 2 on the reply POST are "unknown"; a refusal is not', async () => {
  const post = (res) => api.createApi({ token: FAKE_TOKEN, igid: IGID, fetch: () => Promise.resolve(res) }).postReply('123_4', 'hi');
  const key = (p) => p.then(() => 'ok', (e) => e.key);
  assert.equal(await key(post(notJson(500))), 'errors.reply_unknown');
  assert.equal(await key(post(notJson(503))), 'errors.reply_unknown');
  assert.equal(await key(post(json(502, { error: { code: 100, message: 'x' } }))), 'errors.reply_unknown', 'any 5xx');
  assert.equal(await key(post(json(400, { error: { code: 1, message: 'An unknown error occurred' } }))), 'errors.reply_unknown');
  assert.equal(await key(post(json(400, { error: { code: 2, message: 'Service temporarily unavailable' } }))), 'errors.reply_unknown');
  assert.equal(await key(post(json(400, { error: { code: 100, message: 'Invalid parameter' } }))), 'errors.reply_not_allowed');
  assert.equal(await key(post(json(400, { error: { code: 10, message: 'Permission' } }))), 'errors.reply_not_enabled');
  assert.equal(await key(post(json(200, { id: '1' }))), 'ok');
});

test('setDisabled: an empty or missing reason never enables a button', () => {
  const app = boot({ hash: '#/home' });
  const ui = app.window.OPS.ui;
  let clicks = 0;
  const b = ui.button({ label: 'Go', onClick: () => { clicks++; } });
  ui.setDisabled(b, true, '');
  assert.equal(b.getAttribute('aria-disabled'), 'true');
  ui.setDisabled(b, true);
  assert.equal(b.getAttribute('aria-disabled'), 'true');
  click(b);
  assert.equal(clicks, 0);
  ui.setDisabled(b, false, 'ignored');
  assert.equal(b.getAttribute('aria-disabled'), null);
  // The older (btn, reason) form: an empty string still disables; only null/undefined enables.
  ui.setDisabled(b, '');
  assert.equal(b.getAttribute('aria-disabled'), 'true');
  ui.setDisabled(b, null);
  assert.equal(b.getAttribute('aria-disabled'), null);
  ui.setDisabled(b, 'Pick a post first');
  assert.equal(b.getAttribute('aria-disabled'), 'true');
  // button(): a disabledReason that rendered empty still disables; disabled: false wins.
  assert.equal(ui.button({ label: 'x', disabledReason: '' }).getAttribute('aria-disabled'), 'true');
  assert.equal(ui.button({ label: 'x', disabled: true }).getAttribute('aria-disabled'), 'true');
  assert.equal(ui.button({ label: 'x', disabled: false, disabledReason: 'why' }).getAttribute('aria-disabled'), null);
  assert.equal(ui.button({ label: 'x' }).getAttribute('aria-disabled'), null);
});

test('a missing error key read back from stored data shows the generic error text', () => {
  for (const lang of ['en', 'es']) {
    const t = i18n(lang);
    const generic = t.t('errors.unknown');
    assert.ok(generic);
    assert.equal(t.errorText('errors.renamed_in_a_later_kit'), generic);
    assert.equal(t.errorText(undefined), generic);
    assert.equal(t.errorText('errors.reply_failed'), t.t('errors.reply_failed'));
  }
  // A cached hashtag error with a key the kit no longer has, rendered by the error block.
  const s = storage.sanitize({ schema: 1, settings: {}, ideas: [], plan: [], lists: { hashtagCache: { padel: { t: 1, top: null, recent: [], topError: { key: 'errors.gone_key' } } } } });
  const app = boot({ hash: '#/home' });
  const block = app.window.OPS.ui.errorBlock({ error: s.data.lists.hashtagCache.padel.topError });
  assert.ok(block.textContent.includes(i18n('en').t('errors.unknown')), block.textContent);
});

test('R5: save() never drops an item quietly: a copy is kept and the "some items" banner shows', async () => {
  const local = fakeStorage();
  const told = [];
  const store = storage.createStore(local, fakeStorage(), { onDropped: (n) => told.push(n) });
  const d = storage.defaultData();
  d.ideas = [{ id: 'ok@1', templateId: 'aprende_tip_bandeja', format: 'reel' }, { id: 'bad@1', format: 'reel' }];
  const out = store.save(d);
  assert.equal(out.ideas.length, 1);
  assert.deepEqual(told, [1]);
  const copies = [...local.map.keys()].filter((k) => k.startsWith(storage.CORRUPT_PREFIX));
  assert.equal(copies.length, 1);
  assert.ok(local.getItem(copies[0]).includes('bad@1'), 'the dropped item is in the copy');
  store.save(out);
  assert.deepEqual(told, [1], 'a clean save tells nothing');

  // In the app: the banner appears, with the singular line for one item.
  const app = boot({ local: liveStorage(), fetch: graph(() => Promise.resolve(json(200, { data: [] }))).make });
  await settle(120);
  assert.equal(app.ctx.mode, 'live');
  assert.equal(byTestid(app.banners(), 'banner-storage-dropped').length, 0);
  app.ctx.saved.put({ id: 'bad@2', format: 'reel', fills: {} });
  const banner = byTestid(app.banners(), 'banner-storage-dropped');
  assert.equal(banner.length, 1, 'the banner shows');
  assert.ok(banner[0].textContent.includes(i18n('en').t('app.storage_some_dropped_one', { N: 1 })), banner[0].textContent);
});

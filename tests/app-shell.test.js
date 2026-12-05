// The real shell (ui.js + app.js) in a sandbox, with injectable storage, protocol and fetch, for the
// review fixes: generation guard, period race, account change, two tabs, file://, storage events,
// bad hashes, the screen reset hook, corrupt and blocked storage, and backup restore.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT, FAKE_TOKEN } = require('./helpers.js');

const ORDER = [
  'kit.generated.js',
  'core/util.js', 'core/placeholders.js', 'core/i18n.js', 'core/analysis.js', 'core/ideas.js',
  'core/script.js', 'core/replies.js', 'core/brief.js', 'core/plan.js', 'core/storage.js',
  'api.js', 'demo.js', 'ui.js',
];
const SOURCES = Object.fromEntries(ORDER.concat(['app.js']).map((f) => [f, fs.readFileSync(path.join(ROOT, 'js', f), 'utf8')]));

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
    const set = new Set();
    this.classList = { add: (c) => set.add(c), remove: (c) => set.delete(c), toggle: (c, on) => (on ?? !set.has(c)) ? set.add(c) : set.delete(c), contains: (c) => set.has(c) };
  }
  get firstChild() { return this.childNodes[0] || null; }
  get children() { return this.childNodes; }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.childNodes.push(c); return c; }
  insertBefore(c) { return this.appendChild(c); }
  removeChild(c) { this.childNodes = this.childNodes.filter((x) => x !== c); c.parentNode = null; return c; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  replaceWith(n) { if (this.parentNode) { const p = this.parentNode; p.removeChild(this); p.appendChild(n); } }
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
  scrollIntoView() {}
  getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; }
  set textContent(v) { this.childNodes = []; this.text = String(v); }
  get textContent() { return this.text + this.childNodes.map((c) => c.textContent).join(''); }
}

function fakeStorage() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
    map: m,
  };
}

// o: {local, session, protocol, hash, fetch(window) -> fetch, blocked}
function boot(o = {}) {
  const ids = {};
  const document = {
    createElement: (t) => new FakeNode(t),
    createElementNS: (ns, t) => new FakeNode(t),
    createTextNode: (s) => { const n = new FakeNode('#text'); n.text = String(s); return n; },
    getElementById: (id) => ids[id] || (ids[id] = new FakeNode('div')),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    documentElement: new FakeNode('html'),
    head: new FakeNode('head'),
    body: new FakeNode('body'),
    activeElement: null,
    execCommand: () => false,
  };
  const listeners = {};
  const reloads = [];
  const local = o.local || fakeStorage();
  const session = o.session || fakeStorage();
  const window = {
    URL, URLSearchParams, console, Promise, setTimeout, clearTimeout, Date, JSON, Math, AbortController,
    document,
    location: { hash: o.hash || '#/home', search: '', pathname: '/index.html', protocol: o.protocol || 'https:', reload: () => reloads.push(1) },
    history: { replaceState(a, b, url) { window.location.hash = url.slice(url.indexOf('#')); } },
    navigator: { userAgent: 'node', standalone: false },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    scrollTo() {},
    scrollY: 0,
    fetch: () => Promise.reject(new Error('no network in tests')),
  };
  if (o.blocked) {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('SecurityError'); } });
    Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('SecurityError'); } });
  } else {
    window.localStorage = local;
    window.sessionStorage = session;
  }
  window.self = window;
  window.window = window;
  vm.createContext(window);
  for (const file of ORDER) vm.runInContext(SOURCES[file], window, { filename: file });
  if (o.fetch) window.fetch = o.fetch(window);
  const seen = { resets: {} };
  const stub = (name) => ({
    render: (root, ctx) => { seen.ctx = ctx; seen.rendered = name; },
    reset: () => { seen.resets[name] = (seen.resets[name] || 0) + 1; },
  });
  window.OPS.screens = { home: stub('home'), create: stub('create'), report: stub('report'), hashtags: stub('hashtags') };
  vm.runInContext(SOURCES['app.js'], window, { filename: 'app.js' });
  const fire = (type, e) => (listeners[type] || []).forEach((fn) => fn(e || {}));
  return { window, local, session, seen, reloads, fire, get ctx() { return seen.ctx; } };
}

const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

// The demo responder as a "live" Graph, with the profile renamed so live data is recognisable,
// and a gate that holds every answer until released.
function liveGraph(o = {}) {
  const calls = [];
  let open = !o.held;
  let waiting = [];
  const release = () => { open = true; waiting.forEach((f) => f()); waiting = []; };
  const make = (window) => {
    const demo = window.OPS.demo.createDemoFetch({ kit: window.OPS_KIT, now: Date.now() });
    return (url, init) => {
      calls.push(String(url));
      const answer = () => demo(url, init).then((res) => ({
        status: res.status, ok: res.ok,
        json: () => res.json().then((b) => (b && b.username ? Object.assign({}, b, { username: 'live_club' }) : b)),
      }));
      if (open) return answer();
      return new Promise((resolve) => waiting.push(() => resolve(answer())));
    };
  };
  return { make, calls, release };
}

function liveStorage(igid = window_demoIgid()) {
  const local = fakeStorage();
  local.setItem('ops_token', FAKE_TOKEN);
  local.setItem('ops_data_v1', JSON.stringify({ schema: 1, settings: { lang: 'en', range: 28, apiver: 'v26.0', igid, onboarded: true }, ideas: [], plan: [], lists: {} }));
  return local;
}
function window_demoIgid() { return require('../js/demo.js').IGID; }

test('M1: a mode change during a refresh drops the old answers and leaves refresh usable', async () => {
  const g = liveGraph({ held: true });
  const app = boot({ local: liveStorage(), fetch: g.make });
  await settle();
  assert.equal(app.ctx.mode, 'live');
  assert.equal(app.ctx.refreshing, true);
  app.ctx.actions.enterDemo();
  g.release();
  await settle(80);
  assert.equal(app.ctx.mode, 'demo');
  assert.equal(app.ctx.refreshing, false, 'refresh is not stuck');
  assert.notEqual(app.ctx.section('profile').data.username, 'live_club', 'no live data under the demo');
  assert.ok(app.seen.resets.create >= 1 && app.seen.resets.report >= 1 && app.seen.resets.hashtags >= 1, 'screens were reset');
});

test('period race: 90 -> 7 -> 28 quickly ends with 28-day totals under the 28-day label', async () => {
  const g = liveGraph();
  const app = boot({ local: liveStorage(), fetch: g.make });
  await settle(80);
  app.ctx.setRange(90);
  app.ctx.setRange(7);
  app.ctx.setRange(28);
  await settle(80);
  assert.equal(app.ctx.range, 28);
  const totals = app.ctx.section('totals');
  assert.equal(totals.status, 'ok');
  assert.equal(totals.data.range, 28);
  assert.equal(app.ctx.section('series').data.range, 28);
});

test('M2: changing the account number rebuilds the API, clears the old cache and reloads', async () => {
  const g = liveGraph();
  const app = boot({ local: liveStorage(), fetch: g.make });
  await settle(80);
  assert.ok(app.local.getItem('ops_cache_v1'), 'live data is cached');
  g.calls.length = 0;
  await app.ctx.actions.changeAccount({ igid: '17841400000000123', apiver: 'v25.0' });
  await settle(80);
  assert.ok(g.calls.some((u) => u.includes('/v25.0/17841400000000123')), 'new account and version are used');
  assert.ok(!g.calls.some((u) => u.includes(window_demoIgid())), 'the old account is not loaded');
  const cache = JSON.parse(app.local.getItem('ops_cache_v1') || 'null');
  assert.ok(!cache || cache.igid === '17841400000000123');
  await assert.rejects(app.ctx.actions.changeAccount({ igid: 'https://attacker.example/x?', apiver: 'v26.0' }), (e) => e.key === 'errors.wrong_account');
  await assert.rejects(app.ctx.actions.changeAccount({ igid: '1', apiver: '../evil' }), (e) => e.key === 'errors.invalid_version');
});

test('S-M1: an imported igid or apiver never reaches another host or Graph path', async () => {
  const g = liveGraph();
  const local = fakeStorage();
  local.setItem('ops_token', FAKE_TOKEN);
  local.setItem('ops_data_v1', JSON.stringify({ schema: 1, settings: { lang: 'en', igid: 'https://attacker.example/x?', apiver: '../evil' }, ideas: [], plan: [], lists: {} }));
  const app = boot({ local, fetch: g.make });
  await settle(80);
  assert.ok(g.calls.every((u) => u.startsWith('https://graph.facebook.com/v26.0/')), g.calls.join('\n'));
  assert.ok(!g.calls.some((u) => /attacker|evil/.test(u)));
  assert.notEqual(app.ctx.mode, 'live', 'no valid account: not live');
});

test('M3: two tabs each save an idea and both survive; a storage event refreshes the other tab', async () => {
  const local = fakeStorage();
  const tabA = boot({ local });
  const tabB = boot({ local });
  await settle();
  tabA.ctx.actions.exitDemo();
  tabB.ctx.actions.exitDemo();
  await settle();
  const idea = (id) => ({ id, templateId: 'aprende_tip_bandeja', format: 'reel', pillar: 'aprende', fills: {} });
  tabA.ctx.saved.put(idea('a@1'));
  tabB.ctx.saved.put(idea('b@1'));
  const stored = JSON.parse(local.getItem('ops_data_v1')).ideas.map((x) => x.id).sort();
  assert.deepEqual(stored, ['a@1', 'b@1']);
  tabA.fire('storage', { key: 'ops_data_v1', newValue: local.getItem('ops_data_v1'), storageArea: local });
  assert.deepEqual(tabA.ctx.saved.list().map((x) => x.id).sort(), ['a@1', 'b@1']);
});

test('S-L1: the other tab reloads when the key or the data is erased elsewhere', async () => {
  const g = liveGraph();
  const local = liveStorage();
  const app = boot({ local, fetch: g.make });
  await settle(80);
  app.fire('storage', { key: 'ops_token', newValue: null, storageArea: local });
  assert.equal(app.reloads.length, 1);
  app.fire('storage', { key: 'ops_data_v1', newValue: null, storageArea: local });
  assert.equal(app.reloads.length, 2);
  app.fire('storage', { key: null, storageArea: local });
  assert.equal(app.reloads.length, 3, 'clear() elsewhere');
});

test('S-L1: disconnect and erase reload the page after clearing', async () => {
  const g = liveGraph();
  const app = boot({ local: liveStorage(), fetch: g.make });
  await settle(80);
  app.ctx.actions.disconnect();
  assert.equal(app.local.getItem('ops_token'), null);
  assert.equal(app.reloads.length, 1);
  app.ctx.actions.eraseAll();
  assert.equal(app.local.getItem('ops_data_v1'), null);
  assert.equal(app.reloads.length, 2);
});

test('S-M2: on file:// the key is never remembered and an old remembered key moves to the session', async () => {
  const local = fakeStorage();
  local.setItem('ops_token', FAKE_TOKEN);
  const app = boot({ local, protocol: 'file:' });
  await settle();
  assert.equal(local.getItem('ops_token'), null);
  assert.equal(app.session.getItem('ops_token'), FAKE_TOKEN);
  assert.equal(app.ctx.canRemember, false);
  await app.ctx.actions.connect({ token: FAKE_TOKEN, igid: '17841400000000123', remember: true }).catch(() => {});
  assert.equal(local.getItem('ops_token'), null, 'remember is forced off');
  assert.equal(app.session.getItem('ops_token'), FAKE_TOKEN);
  const https = boot({ protocol: 'https:' });
  await settle();
  assert.equal(https.ctx.canRemember, true);
});

test('S-L3: a hash that does not decode goes to Home instead of throwing', async () => {
  const app = boot();
  await settle();
  app.window.location.hash = '#/create/%E0%A4%A';
  assert.doesNotThrow(() => app.fire('hashchange'));
  await settle();
  assert.equal(app.window.location.hash, '#/home');
  assert.equal(app.seen.rendered, 'home');
});

test('S-L6: in demo the reply rotation and other lists stay in memory', async () => {
  const app = boot();
  await settle();
  assert.equal(app.ctx.mode, 'demo');
  app.ctx.update((d) => { d.lists.rotation.replies = { price_court: 3 }; });
  assert.deepEqual(app.ctx.lists.rotation.replies, { price_court: 3 });
  assert.equal(app.local.length, 0, 'nothing written');
});

test('corrupt stored data: kept aside, a banner, nothing saved until "start fresh"', async () => {
  const local = fakeStorage();
  local.setItem('ops_data_v1', '{broken');
  const app = boot({ local });
  await settle();
  const corrupt = [...local.map.keys()].filter((k) => k.startsWith('ops_data_v1_corrupt_'));
  assert.equal(corrupt.length, 1);
  app.ctx.setSetting('lang', 'es');
  assert.equal(local.getItem('ops_data_v1'), '{broken', 'not overwritten');
  app.ctx.actions.startFresh();
  await settle();
  assert.equal(JSON.parse(local.getItem('ops_data_v1')).schema, 1);
  assert.equal(local.getItem(corrupt[0]), '{broken', 'the copy stays');
});

test('blocked storage: the app runs in memory and cannot remember the key', async () => {
  const app = boot({ blocked: true });
  await settle();
  assert.equal(app.ctx.mode, 'demo');
  assert.equal(app.ctx.canRemember, false);
  app.ctx.saved.put({ id: 'x@1', templateId: 'aprende_tip_bandeja', format: 'reel', fills: {} });
  assert.equal(app.ctx.saved.list().length, 1);
});

test('backup restore: a malformed file is refused with a plain message and the app keeps working', async () => {
  const app = boot();
  await settle();
  app.ctx.actions.exitDemo();
  await settle();
  app.ctx.saved.put({ id: 'keep@1', templateId: 'aprende_tip_bandeja', format: 'reel', fills: {} });
  assert.throws(() => app.ctx.actions.previewBackup('{"app":"open-padel-content-studio","schema":1,"data":{"ideas":"x"}}'), (e) => e.key === 'errors.backup_invalid');
  assert.throws(() => app.ctx.actions.previewBackup('x'.repeat(3 * 1024 * 1024)), (e) => e.key === 'errors.backup_invalid');
  assert.deepEqual(app.ctx.saved.list().map((x) => x.id), ['keep@1']);
  const good = app.ctx.actions.exportBackup();
  const preview = app.ctx.actions.previewBackup(good);
  assert.equal(preview.ideas, 1);
  assert.equal(preview.plan, 0);
});

test('N3: an account change in another tab rebuilds this tab\'s API and drops the old account\'s data and cache', async () => {
  const g = liveGraph();
  const local = liveStorage();
  const app = boot({ local, fetch: g.make });
  await settle(80);
  assert.ok(local.getItem('ops_cache_v1'));
  const d = JSON.parse(local.getItem('ops_data_v1'));
  d.settings.igid = '17841400000000123';
  local.setItem('ops_data_v1', JSON.stringify(d));
  local.removeItem('ops_cache_v1');
  g.calls.length = 0;
  app.fire('storage', { key: 'ops_data_v1', newValue: local.getItem('ops_data_v1'), storageArea: local });
  await settle(80);
  assert.ok(g.calls.length > 0 && g.calls.every((u) => !u.includes('/' + window_demoIgid() + '?') && !u.includes('/' + window_demoIgid() + '/')), g.calls.join('\n'));
  assert.ok(g.calls.some((u) => u.includes('/17841400000000123')), 'the new account is loaded');
  const cache = JSON.parse(local.getItem('ops_cache_v1') || 'null');
  assert.ok(!cache || cache.igid === '17841400000000123', 'nothing of the old account is cached under the new one');
  // A new key from another tab: the API is rebuilt too.
  g.calls.length = 0;
  local.setItem('ops_token', 'EAA' + 'z'.repeat(60));
  app.fire('storage', { key: 'ops_token', newValue: local.getItem('ops_token'), storageArea: local });
  await settle(80);
  assert.ok(g.calls.some((u) => u.includes('EAA' + 'z'.repeat(60))), 'the new key is used');
});

test('N5: one failed call does not put the app offline; three network failures in a row do; Refresh still works', async () => {
  const g = liveGraph();
  let failTags = true;
  let failAll = false;
  const make = (window) => {
    const inner = g.make(window);
    return (url, init) => (failAll || (failTags && String(url).includes('/tags')) ? Promise.reject(new TypeError('Failed to fetch')) : inner(url, init));
  };
  const app = boot({ local: liveStorage(), fetch: make });
  await settle(80);
  assert.equal(app.ctx.section('tagged').status, 'error');
  assert.equal(app.ctx.offline, false, 'one failure is not offline');
  failAll = true;
  await app.ctx.actions.refresh();
  await settle(40);
  assert.equal(app.ctx.offline, true);
  failAll = false;
  failTags = false;
  await app.ctx.actions.refresh();
  await settle(80);
  assert.equal(app.ctx.section('tagged').status, 'ok', 'Refresh retried');
});

test('M4: when the media load fails, comments from before are not shown as current', async () => {
  const g = liveGraph();
  let failMedia = false;
  const make = (window) => {
    const inner = g.make(window);
    return (url, init) => (failMedia && /\/media\?/.test(String(url)) ? Promise.resolve({ status: 500, ok: false, json: async () => ({ error: { code: 2, message: 'down' } }) }) : inner(url, init));
  };
  const app = boot({ local: liveStorage(), fetch: make });
  await settle(80);
  assert.equal(app.ctx.section('comments').status, 'ok');
  failMedia = true;
  await app.ctx.actions.refresh();
  await settle(40);
  const c = app.ctx.section('comments');
  assert.equal(c.status, 'error');
  assert.ok(c.stale && c.data, 'kept, marked as from the last successful load');
  assert.equal(app.ctx.unanswered, null, 'no badge from old comments');
});

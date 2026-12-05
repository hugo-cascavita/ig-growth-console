// Loads the real shell (ui.js + app.js) in a sandbox with a very small fake DOM, to check what the
// shell stores in demo mode. Screens are stubbed: the test only keeps the ctx the shell hands them.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT } = require('./helpers.js');

const ORDER = [
  'kit.generated.js',
  'core/util.js', 'core/placeholders.js', 'core/i18n.js', 'core/analysis.js', 'core/ideas.js',
  'core/script.js', 'core/replies.js', 'core/brief.js', 'core/plan.js', 'core/storage.js',
  'api.js', 'demo.js', 'ui.js',
];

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
  };
}

function boot() {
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
  const window = {
    URL, URLSearchParams, console, Promise, setTimeout, clearTimeout, Date, JSON, Math,
    document, localStorage: fakeStorage(), sessionStorage: fakeStorage(),
    location: { hash: '#/home', search: '', pathname: '/index.html', protocol: 'file:' },
    history: { replaceState() {} },
    navigator: { userAgent: 'node', standalone: false },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    addEventListener() {},
    scrollTo() {},
    scrollY: 0,
    fetch: () => Promise.reject(new Error('no network in tests')),
  };
  window.self = window;
  window.window = window;
  vm.createContext(window);
  for (const file of ORDER) vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', file), 'utf8'), window, { filename: file });
  const seen = {};
  window.OPS.screens = { home: { render: (root, ctx) => { seen.ctx = ctx; } } };
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8'), window, { filename: 'app.js' });
  return { window, ctx: seen.ctx };
}

const settle = () => new Promise((r) => setTimeout(r, 50));

test('demo first run: saving an idea and planning it stores nothing in the browser', async () => {
  const { window, ctx } = boot();
  await settle();
  assert.equal(ctx.mode, 'demo');
  ctx.saved.put({ id: 'reel_1:default@2026-12-04T10:00:00Z', templateId: 'reel_1', format: 'reel', pillar: 'aprende', fills: {} });
  ctx.plan.put({ id: 'p1', date: '2026-12-07', format: 'reel', ideaId: 'reel_1:default@2026-12-04T10:00:00Z', basis: '17900000000003' });
  assert.equal(ctx.saved.list().length, 1);
  assert.equal(ctx.plan.list().length, 4, 'the three example entries (S15) plus this one');
  assert.equal(window.localStorage.length, 0, 'localStorage stays empty');
  assert.equal(window.sessionStorage.length, 0, 'sessionStorage stays empty');
});

test('saved ideas and plan entries come back as copies', async () => {
  const { ctx } = boot();
  await settle();
  ctx.saved.put({ id: 'a', fills: { PRICE: '20' } });
  ctx.saved.get('a').fills.PRICE = 'changed';
  ctx.saved.list()[0].fills.PRICE = 'changed';
  assert.equal(ctx.saved.get('a').fills.PRICE, '20');
  const entry = { id: 'p', date: '2026-12-07', format: 'reel' };
  ctx.plan.put(entry);
  entry.date = '1999-01-01';
  ctx.plan.list().find((e) => e.id === 'p').format = 'story';
  const { updatedAt, ...rest } = ctx.plan.list().find((e) => e.id === 'p');
  assert.deepEqual(rest, { id: 'p', date: '2026-12-07', format: 'reel' });
  assert.match(updatedAt, /^\d{4}-/, 'every change is stamped for the two-tab merge');
});

test('saving an idea recomputes the analysis like planning does', async () => {
  const { ctx } = boot();
  await settle();
  assert.ok(ctx.analysis, 'demo analysis is ready');
  const before = ctx.analysis;
  ctx.saved.put({ id: 'x', templateId: 'reel_1', fills: {} });
  assert.notEqual(ctx.analysis, before);
});

test('loadPeer keeps the club top posts for Create in memory', async () => {
  const { window, ctx } = boot();
  await settle();
  assert.deepEqual([...ctx.peersTop], []);
  await ctx.actions.loadPeer('club_demo_uno');
  const top = ctx.peersTop;
  assert.ok(top.length > 0 && top.length <= 3);
  assert.deepEqual(Object.keys(top[0]).sort(), ['caption', 'comments', 'format', 'likes', 'permalink', 'pillar', 'username']);
  assert.equal(top[0].username, 'club_demo_uno');
  assert.equal(window.localStorage.length, 0);
});

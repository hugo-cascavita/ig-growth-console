// The real app (every script index.html loads, in its order) in a vm sandbox with a small fake DOM,
// injectable storage and fetch. Shared by the shell tests that need real screens.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT, FAKE_TOKEN } = require('./helpers.js');

const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const ORDER = [...INDEX.matchAll(/src="js\/([^"]+)"/g)].map((m) => m[1]);
const SOURCES = Object.fromEntries(ORDER.map((f) => [f, fs.readFileSync(path.join(ROOT, 'js', f), 'utf8')]));
const IGID = require('../js/demo.js').IGID;

class FakeNode {
  constructor(tag) {
    this.tagName = String(tag || '').toUpperCase();
    this.childNodes = [];
    this.attrs = {};
    this.style = { setProperty(k, v) { this[k] = String(v); } };
    this.dataset = {};
    this.listeners = {};
    this.parentNode = null;
    this.text = '';
    this.root = false;
    // classList works on className, as in a browser (h() sets className).
    this.className = '';
    const list = () => String(this.className || '').split(/\s+/).filter(Boolean);
    const put = (c, on) => { const l = list().filter((x) => x !== c); if (on) l.push(c); this.className = l.join(' '); };
    this.classList = { add: (c) => put(c, true), remove: (c) => put(c, false), toggle: (c, on) => put(c, on ?? !list().includes(c)), contains: (c) => list().includes(c) };
  }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get children() { return this.childNodes; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n.root; }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.childNodes.push(c); return c; }
  insertBefore(c) { return this.appendChild(c); }
  removeChild(c) { this.childNodes = this.childNodes.filter((x) => x !== c); c.parentNode = null; return c; }
  replaceChild(n, old) {
    const i = this.childNodes.indexOf(old);
    if (n.parentNode) n.parentNode.removeChild(n);
    if (i < 0) return this.appendChild(n);
    this.childNodes[i] = n; n.parentNode = this; old.parentNode = null;
    return old;
  }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  replaceWith(n) { if (this.parentNode) { const p = this.parentNode; p.removeChild(this); p.appendChild(n); } }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  hasAttribute(k) { return k in this.attrs; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  removeEventListener() {}
  // Simple selectors only: tag, .class, [attr] or [attr="value"] (one of them).
  querySelectorAll(sel) {
    const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(sel);
    const test = m ? (n) => (m[2] === undefined ? m[1] in n.attrs : n.attrs[m[1]] === m[2])
      : sel.startsWith('.') ? (n) => n.classList.contains(sel.slice(1))
        : /^[a-z][a-z0-9]*$/i.test(sel) ? (n) => n.tagName === sel.toUpperCase() : () => false;
    return all(this, (n) => n !== this && test(n));
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  contains() { return false; }
  focus() {}
  blur() {}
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

function liveStorage(settings) {
  const local = fakeStorage();
  local.setItem('ops_token', FAKE_TOKEN);
  local.setItem('ops_data_v1', JSON.stringify({ schema: 1, settings: Object.assign({ lang: 'en', range: 28, apiver: 'v26.0', igid: IGID, onboarded: true }, settings), ideas: [], plan: [], lists: {} }));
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
      if (onReply && /\/replies(\?|$)/.test(u)) return onReply(u, init || {});
      return demo(url, init).then((res) => ({
        status: res.status, ok: res.ok,
        json: () => res.json().then((b) => (b && b.username ? Object.assign({}, b, { username: 'live_club' }) : b)),
      }));
    };
  };
  const posts = () => calls.filter((c) => c.method === 'POST' && /\/replies/.test(c.url));
  return { make, calls, posts };
}

// o: {local, session, hash, fetch(window) -> fetch, only: screen name to render (others render nothing)}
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
  const session = o.session || fakeStorage();
  const window = {
    URL, URLSearchParams, console, Promise, setTimeout, clearTimeout, Date, JSON, Math, AbortController, Intl,
    document,
    location: { hash: o.hash || '#/home', search: '', pathname: '/index.html', protocol: 'https:', reload() {} },
    history: { replaceState(a, b, url) { window.location.hash = url.slice(url.indexOf('#')); } },
    navigator: { userAgent: 'node', standalone: false, onLine: true },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    scrollTo() {},
    scrollY: 0,
    innerWidth: 375,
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
      // Every screen hands the test the app's ctx; only o.only (when given) really renders.
      Object.keys(window.OPS.screens).forEach((name) => {
        const screen = window.OPS.screens[name];
        const render = screen.render;
        screen.render = (root, c, params) => { ctx = c; if (!o.only || o.only === name) render(root, c, params); };
      });
    }
    vm.runInContext(SOURCES[file], window, { filename: file });
  }
  const fire = (type, e) => (listeners[type] || []).forEach((fn) => fn(e || {}));
  return {
    window, local, session, fire, document, ids,
    get ctx() { return ctx; },
    main: () => document.getElementById('main'),
    banners: () => document.getElementById('banners'),
  };
}

const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

module.exports = { FakeNode, all, byTestid, click, type, fakeStorage, liveStorage, json, notJson, graph, boot, settle, IGID, assert };

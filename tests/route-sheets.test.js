// B3: a sheet or dialog never outlives a route change (Back, a link): the real shell and Plan screen.
const test = require('node:test');
const assert = require('node:assert/strict');
const shell = require('./shell.js');

const { all, byTestid, click, settle } = shell;

function openEntrySheet(app) {
  const entry = all(app.main(), (n) => n.tagName === 'BUTTON' && n.dataset.entry)[0];
  assert.ok(entry, 'the example plan shows an entry');
  click(entry);
  assert.equal(byTestid(app.document.body, 'entry-sheet').length, 1, 'the entry sheet is open');
  assert.ok(app.document.getElementById('app').hasAttribute('inert'), 'the page behind is inert');
}

test('B3: going back (hashchange) closes the open Plan entry sheet and #app is no longer inert', async () => {
  const app = shell.boot({ hash: '#/plan', only: 'plan' });
  await settle(120);
  assert.equal(app.ctx.mode, 'demo');
  openEntrySheet(app);
  app.window.location.hash = '#/home';
  app.fire('hashchange');
  await settle(5);
  assert.equal(byTestid(app.document.body, 'entry-sheet').length, 0, 'no sheet left open');
  assert.equal(app.document.getElementById('app').hasAttribute('inert'), false, '#app is not inert');
});

test('B3: a popstate with no hash change also closes it', async () => {
  const app = shell.boot({ hash: '#/plan', only: 'plan' });
  await settle(120);
  openEntrySheet(app);
  app.fire('popstate');
  await settle(5);
  assert.equal(byTestid(app.document.body, 'entry-sheet').length, 0);
  assert.equal(app.document.getElementById('app').hasAttribute('inert'), false);
});

test('M13: the post list keeps one ResizeObserver, disconnects the old one on a re-render and when it leaves', async () => {
  const app = shell.boot({ hash: '#/results/posts', only: 'posts' });
  const made = [];
  app.window.ResizeObserver = class {
    constructor(fn) { this.fn = fn; this.on = false; made.push(this); }
    observe(el) { this.el = el; this.on = true; }
    disconnect() { this.on = false; }
  };
  await settle(120);
  app.ctx.rerender();
  app.ctx.rerender();
  await settle(5);
  const live = made.filter((o) => o.on);
  assert.ok(made.length >= 2, 'the list was drawn more than once');
  assert.equal(live.length, 1, 'one observer per list on screen');
  app.window.location.hash = '#/home';
  app.fire('hashchange');
  await settle(5);
  live[0].fn();
  assert.equal(made.filter((o) => o.on).length, 0, 'gone once the list left the page');
});

// A number Meta did not send (here follows_and_unfollows, which Meta rejects for some accounts) is
// said in body text with its true reason (Meta rejected the metric) on Home and Results, never in the big number style, and the
// main Results row keeps its four tiles so the grid has no gap.
const test = require('node:test');
const assert = require('node:assert/strict');
const shell = require('./shell.js');
const { i18n } = require('./helpers.js');

const { all, byTestid, settle, liveStorage, graph } = shell;
const EN = i18n('en');

function withoutNet(window) {
  const f = graph().make(window);
  return (url, init) => f(url, init).then((res) => {
    if (!/follows_and_unfollows/.test(String(url))) return res;
    return { status: 400, ok: false, json: () => Promise.resolve({ error: { code: 100, message: '(#100) follows_and_unfollows is not available for this account' } }) };
  });
}

const tile = (root, label) => all(root, (n) => n.classList && n.classList.contains('kpi')).find((n) => n.childNodes[0].textContent.startsWith(label));
const has = (node, cls) => all(node, (n) => n.classList && n.classList.contains(cls)).length > 0;

test('Home and Results: a missing number reads "Not available" with a reason, in body text, without a change line', async () => {
  const app = shell.boot({ hash: '#/home', local: liveStorage(), fetch: withoutNet });
  await settle(250);
  assert.equal(app.ctx.mode, 'live');
  const home = tile(app.main(), EN.t('home.glance_net_followers'));
  assert.ok(home, 'Home tile');
  assert.ok(!has(home, 'kpi-value'), 'not in the big number style');
  assert.ok(has(home, 'kpi-na'));
  assert.ok(home.textContent.includes(EN.t('common.not_available')));
  assert.ok(home.textContent.includes(EN.t('common.metric_gone_reason')));
  assert.ok(!has(home, 'change'), 'no "no previous period" line under a missing number');

  app.window.location.hash = '#/results';
  app.fire('hashchange');
  await settle(30);
  const block = byTestid(app.main(), 'kpi-block')[0];
  const mainGrid = block.childNodes.find((n) => n.classList && n.classList.contains('tiles'));
  assert.equal(mainGrid.childNodes.length, 4, 'four main tiles, no gap in the row');
  const res = tile(block, EN.t('results.kpi_net_followers'));
  assert.ok(res && has(res, 'kpi-na') && !has(res, 'kpi-value'));
  assert.ok(res.textContent.includes(EN.t('common.metric_gone_reason')));
  // The other tiles still carry their numbers.
  assert.ok(has(tile(block, EN.t('results.kpi_reach')), 'kpi-value'));
});

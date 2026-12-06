// v1.1 slices S4 (chart marks and the tooltip) and S5 (the drill-down): every entry point opens
// exactly the posts its figure is computed from, the panel's sort, "Show more", missing numbers and
// empty states, the chart-tap toggle gone (G5), and the history entry the phone's Back pops.
const test = require('node:test');
const assert = require('node:assert/strict');
const { i18n, DAY } = require('./helpers.js');
const shell = require('./shell.js');

const { all, byTestid, click, settle, liveStorage, graph } = shell;
const EN = i18n('en');

const hasClass = (n, c) => !!(n.classList && n.classList.contains(c));
const byClass = (root, c) => all(root, (n) => hasClass(n, c));
const byKey = (root, k) => all(root, (n) => n.getAttribute && n.getAttribute('data-drill-key') === k)[0];
const median = (v) => { const s = v.slice().sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const avg = (v) => v.reduce((a, b) => a + b, 0) / v.length;
// Arrays made inside the app's sandbox, compared by value.
const same = (a, b, msg) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg);

async function boot(hash, o = {}) {
  const g = graph();
  const app = shell.boot({ hash, only: o.only, local: liveStorage(o.settings), fetch: (w) => g.make(w) });
  await settle(250);
  assert.equal(app.ctx.mode, 'live');
  return app;
}

// The open panel (one at a time).
const panel = (app) => byTestid(app.document.body, 'drill')[0] || null;

// Every listed post id, after "Show more" until the list is whole.
function listed(app) {
  const p = panel(app);
  assert.ok(p, 'a panel is open');
  for (let i = 0; i < 20; i++) {
    const more = byTestid(p, 'drill-more')[0];
    if (!more) break;
    click(more);
  }
  return byTestid(p, 'drill-entry').map((n) => n.getAttribute('data-id'));
}

// A chart mark is opened the way the keyboard and assistive technology do: a click with no
// pointer before it, on the plot that holds the mark.
function openMark(mark) {
  let plot = mark.parentNode;
  while (plot && !hasClass(plot, 'chart-live')) plot = plot.parentNode;
  assert.ok(plot, 'the mark sits in a live chart');
  (plot.listeners.click || []).forEach((fn) => fn({ target: mark, preventDefault() {} }));
}

function closePanel(app) {
  const p = panel(app);
  if (p) click(byClass(p, 'dialog-close')[0]);
}

// The posts the screen's period figures use: settled (48 h), with reach, inside the period.
function periodPosts(app) {
  const now = Date.now();
  const since = now - app.ctx.range * DAY;
  return app.ctx.analysis.list.filter((m) => m.reach > 0 && m.ts >= since && now - m.ts >= 48 * 3600e3);
}
const byId = (app) => new Map(app.ctx.analysis.list.map((m) => [m.id, m]));

test('tiles: reach and followers list the settled posts of the period; the rate tile is the median of exactly its list', async () => {
  const app = await boot('#/results', { only: 'results' });
  const ids = periodPosts(app).map((m) => m.id).sort();
  for (const key of ['kpi-reach', 'kpi-followers']) {
    const opener = byKey(app.main(), key);
    assert.ok(opener, key + ' opens a panel');
    assert.equal(opener.tagName, 'BUTTON');
    assert.equal(opener.getAttribute('aria-haspopup'), 'dialog');
    click(opener);
    assert.equal(opener.getAttribute('aria-expanded'), 'true');
    same(listed(app).slice().sort(), ids, key);
    // A whole-account number: the panel says it is not the sum of these posts.
    const note = key === 'kpi-followers' ? EN.t('drill.note_followers') : EN.t('drill.note_account');
    assert.ok(byClass(panel(app), 'drill-note').some((n) => n.textContent === note), key + ' note');
    closePanel(app);
    assert.equal(panel(app), null);
    assert.equal(opener.getAttribute('aria-expanded'), 'false');
  }
  const rate = byKey(app.main(), 'kpi-rate');
  click(rate);
  const posts = listed(app).map((id) => byId(app).get(id));
  const rates = posts.map((m) => app.window.OPS.analysis.rate(m));
  assert.ok(rates.every((r) => r != null), 'only posts with a rate');
  assert.equal(rates.length, periodPosts(app).filter((m) => app.window.OPS.analysis.rate(m) != null).length);
  assert.equal(byClass(rate, 'kpi-value')[0].textContent, app.ctx.number(median(rates), 1), 'tile = median of the list');
  // A tile's posts are the period's posts: "a typical post here" against "your typical post" would
  // compare the set with itself, so a tile's panel has no summary (corrections A6).
  assert.equal(byClass(panel(app), 'drill-summary').length, 0);
});

test('format, hashtag and best-time rows: the list has the row\'s count and gives the row\'s numbers', async () => {
  const app = await boot('#/results', { only: 'results' });
  const OPS = app.window.OPS;
  const rows = byTestid(app.main(), 'format-row');
  assert.ok(rows.length > 0);
  for (const row of rows) {
    const btn = byClass(row, 'row-btn')[0];
    const format = btn.getAttribute('data-drill-key').slice('format:'.length);
    click(btn);
    const posts = listed(app).map((id) => byId(app).get(id));
    assert.ok(posts.every((m) => m.format === format));
    same(posts.map((m) => m.id).sort(), periodPosts(app).filter((m) => m.format === format).map((m) => m.id).sort());
    assert.ok(row.textContent.includes(app.ctx.number(posts.length) + ' ' + EN.t(posts.length === 1 ? 'common.unit_post' : 'common.unit_posts')), format + ' count');
    const metrics = byClass(row, 'metric').map((n) => n.childNodes[0].textContent);
    assert.equal(metrics[0], app.ctx.number(Math.round(avg(posts.map((m) => m.reach)))), format + ' average reach');
    const rates = posts.map(OPS.analysis.rate).filter((r) => r != null);
    if (rates.length) assert.equal(metrics[1], app.ctx.number(median(rates), 1), format + ' median rate');
    closePanel(app);
  }

  const tags = byTestid(app.main(), 'tag-row');
  assert.ok(tags.length > 0);
  for (const row of tags) {
    const btn = byClass(row, 'row-btn')[0];
    const tag = btn.getAttribute('data-drill-key').slice('hashtag:'.length);
    click(btn);
    const posts = listed(app).map((id) => byId(app).get(id));
    assert.ok(posts.every((m) => m.tags.includes(tag)));
    assert.ok(row.textContent.includes(EN.t('posts.col_times_used') + ' ' + app.ctx.number(posts.length)), tag + ' count');
    assert.equal(byClass(row, 'metric')[0].childNodes[0].textContent, app.ctx.number(Math.round(avg(posts.map((m) => m.reach)))), tag + ' average reach');
    closePanel(app);
  }

  // Best times need 3 posts in a slot: the demo's 90 days have them.
  const app90 = await boot('#/results', { only: 'results', settings: { range: 90 } });
  const slots = byTestid(app90.main(), 'slot-row');
  assert.ok(slots.length > 0);
  for (const row of slots) {
    const btn = byClass(row, 'row-btn')[0];
    const [, dow, hr] = btn.getAttribute('data-drill-key').split(':').map(Number);
    click(btn);
    const posts = listed(app90).map((id) => byId(app90).get(id));
    same(posts.map((m) => m.id).sort(), periodPosts(app90).filter((m) => new Date(m.ts).getDay() === dow && new Date(m.ts).getHours() === hr).map((m) => m.id).sort());
    assert.ok(posts.every((m) => new Date(m.ts).getDay() === dow && new Date(m.ts).getHours() === hr));
    assert.ok(row.textContent.includes(EN.tn('home.sample_size', posts.length, { N: posts.length })), 'slot sample');
    assert.equal(byClass(row, 'metric')[0].childNodes[0].textContent, app.ctx.number(Math.round(avg(posts.map((m) => m.reach)))), 'slot average reach');
    closePanel(app90);
  }
});

test('reach bars: a day lists the settled posts published that day, as many as its tooltip counts', async () => {
  const app = await boot('#/results', { only: 'results' });
  const card = byTestid(app.main(), 'chart-reach')[0];
  const marks = byClass(card, 'mark');
  assert.ok(marks.length >= 7);
  const now = Date.now();
  let opened = 0;
  for (const mark of marks) {
    const key = mark.getAttribute('data-drill-key');
    assert.ok(key.startsWith('reach-day:'), 'the reach chart has its own key prefix');
    const from = Number(key.slice('reach-day:'.length));
    const d = new Date(from);
    const to = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const that = app.ctx.analysis.list.filter((m) => m.ts >= from && m.ts < to);
    const settled = that.filter((m) => now - m.ts >= 48 * 3600e3);
    const fresh = that.length - settled.length;
    // The mark's name is the tooltip text: day, exact value, then the settled posts the panel lists
    // and how many more are still being counted (corrections A3).
    const parts = [];
    if (settled.length || !fresh) parts.push(EN.tn('tip.posts_that_day', settled.length, { N: settled.length }));
    if (fresh) parts.push(EN.tn('tip.posts_counting', fresh, { N: fresh }));
    assert.ok(mark.getAttribute('aria-label').endsWith(parts.join(' · ')), mark.getAttribute('aria-label'));
    if (!settled.length && opened) continue;
    openMark(mark);
    same(listed(app).sort(), settled.map((m) => m.id).sort());
    if (!settled.length) assert.equal(byTestid(panel(app), 'drill-empty')[0].textContent.includes(EN.t('drill.empty_day')), true);
    closePanel(app);
    opened++;
  }
  assert.ok(opened > 1);
});

test('followers online cells: the posts that weekday within an hour; none: the way to plan one', async () => {
  const app = await boot('#/results', { only: 'results' });
  const card = byTestid(app.main(), 'chart-online')[0];
  const cells = byClass(card, 'heat-cell').filter((n) => hasClass(n, 'mark'));
  assert.equal(cells.length, 7 * 24);
  const now = Date.now();
  const since = now - app.ctx.range * DAY;
  // One hour either side, round the week: 23:00 takes the next day's 00:00 (corrections A9).
  const expect = (dow, hr) => app.ctx.analysis.list.filter((m) => {
    const d = new Date(m.ts);
    const diff = Math.abs(d.getDay() * 24 + d.getHours() - (dow * 24 + hr));
    return m.ts >= since && now - m.ts >= 48 * 3600e3 && Math.min(diff, 168 - diff) <= 1;
  }).map((m) => m.id).sort();
  const withPosts = cells.find((c) => { const [, d, h] = c.getAttribute('data-drill-key').split(':').map(Number); return expect(d, h).length > 0; });
  const without = cells.find((c) => { const [, d, h] = c.getAttribute('data-drill-key').split(':').map(Number); return expect(d, h).length === 0; });
  assert.ok(withPosts && without);
  let [, d, h] = withPosts.getAttribute('data-drill-key').split(':').map(Number);
  openMark(withPosts);
  same(listed(app).sort(), expect(d, h));
  closePanel(app);
  [, d, h] = without.getAttribute('data-drill-key').split(':').map(Number);
  openMark(without);
  const empty = byTestid(panel(app), 'drill-empty')[0];
  assert.ok(empty.textContent.includes(EN.t('drill.empty_slot')));
  const plan = byTestid(empty, 'drill-empty-action')[0];
  assert.equal(plan.tagName, 'A');
  assert.equal(plan.getAttribute('href'), '#/plan');
  closePanel(app);
});

test('Home: the three pull rows open one panel with the tapped post first; tiles open theirs', async () => {
  const app = await boot('#/home', { only: 'home' });
  const items = byTestid(app.main(), 'pull-item');
  assert.equal(items.length, 3);
  const rows = items.map((li) => byClass(li, 'row-btn')[0]);
  const ids = rows.map((b) => b.getAttribute('data-drill-key').slice('post:'.length));
  assert.equal(byTestid(app.main(), 'btn-inspire').length, 0, '"Use as inspiration" moved into the panel');
  // Each row prints its three numbers (the demo sends them all), never "Not available" by mistake.
  for (const li of items) {
    const m = byId(app).get(li.childNodes[0].getAttribute('data-drill-key').slice('post:'.length));
    const nums = byClass(li, 'metric').map((n) => n.childNodes[0]);
    assert.equal(nums.length, 3);
    assert.ok(nums.every((b) => b.tagName === 'B'), 'numbers, not "Not available"');
    assert.equal(nums[0].textContent, app.ctx.number(m.saves));
    assert.equal(nums[1].textContent, app.ctx.number(m.shares));
  }
  click(rows[2]);
  const got = listed(app);
  assert.equal(got.length, 3);
  assert.equal(got[0], ids[2], 'the tapped post first');
  same(got.slice().sort(), ids.slice().sort());
  const p = panel(app);
  assert.equal(byTestid(p, 'drill-make').length, 3, 'each post has "Make another like this"');
  assert.ok(byTestid(p, 'drill-make')[0].getAttribute('href').startsWith('#/create/ideas?'));
  closePanel(app);
  for (const key of ['kpi-followers', 'kpi-reach']) assert.ok(byKey(app.main(), key), key + ' on Home');
});

test('the panel: sort high to low with missing numbers last, "Not available" never 0, show 12 then the rest', async () => {
  const app = await boot('#/home', { only: 'home' });
  const ui = app.window.OPS.ui;
  const items = Array.from({ length: 13 }, (_, i) => ({
    id: 'p' + i, type: 'Reel', date: 'd' + i, caption: 'c' + i,
    values: { reach: i === 3 ? null : i * 10, saves: i },
    numbers: [{ key: 'reach', label: 'Reach' }, { key: 'saves', label: 'Saves' }],
  }));
  ui.drill({ key: 't', content: () => ({ title: 'T', items, sort: 'reach', sortOptions: [{ value: 'reach', label: 'Reach' }, { value: 'saves', label: 'Saves' }] }) });
  const p = panel(app);
  let entries = byTestid(p, 'drill-entry');
  assert.equal(entries.length, 12);
  const more = byTestid(p, 'drill-more')[0];
  assert.equal(byClass(more, 'btn-label')[0].textContent, EN.tn('drill.show_more', 1, { N: 1 }));
  assert.equal(EN.tn('drill.show_more', 1, { N: 1 }), 'Show 1 more');
  click(more);
  entries = byTestid(p, 'drill-entry');
  assert.deepEqual(entries.map((n) => n.getAttribute('data-id')), ['p12', 'p11', 'p10', 'p9', 'p8', 'p7', 'p6', 'p5', 'p4', 'p2', 'p1', 'p0', 'p3']);
  const na = entries[12];
  const nums = byClass(na, 'drill-num');
  assert.equal(nums[0].childNodes[1].textContent, EN.t('common.not_available'));
  assert.ok(hasClass(nums[0], 'drill-num-na'));
  assert.equal(byByTag(p, 'SELECT').length, 1, 'a sort control');
  // Another sort: saves, high to low; the sorted number comes first in each entry.
  const sel = byByTag(p, 'SELECT')[0];
  sel.value = 'saves';
  (sel.listeners.change || []).forEach((fn) => fn({ target: sel }));
  entries = byTestid(p, 'drill-entry');
  assert.equal(entries[0].getAttribute('data-id'), 'p12');
  assert.equal(entries[12].getAttribute('data-id'), 'p0');
  assert.equal(byClass(entries[0], 'drill-num')[0].childNodes[0].textContent, 'Saves');
  closePanel(app);

  // Loading, then an error with Try again: the panel stays open.
  let state = 'loading';
  let retried = 0;
  ui.drill({ key: 'u', content: () => (state === 'loading' ? { title: 'T', loading: true } : { title: 'T', error: { error: { key: 'errors.instagram_down' }, onRetry: () => { retried++; } } }) });
  assert.ok(panel(app).textContent.includes(EN.t('app.loading_instagram')));
  assert.equal(byTestid(panel(app), 'drill-entry').length, 0);
  state = 'error';
  ui.drillRefresh();
  assert.ok(panel(app).textContent.includes(EN.t('errors.instagram_down')));
  const retry = all(panel(app), (n) => n.tagName === 'BUTTON' && n.textContent === EN.t('common.try_again'))[0];
  click(retry);
  assert.equal(retried, 1);
  closePanel(app);
});

function byByTag(root, tag) { return all(root, (n) => n.tagName === tag); }

test('the panel takes a history entry: Back closes it on the same screen; the close button takes the entry back once', async () => {
  const app = await boot('#/results', { only: 'results' });
  const w = app.window;
  const log = [];
  w.removeEventListener = () => {};
  w.history.state = null;
  w.history.pushState = (s) => { log.push('push'); w.history.state = s; };
  w.history.back = () => { log.push('back'); w.history.state = null; app.fire('popstate'); };
  const opener = byKey(app.main(), 'kpi-reach');
  click(opener);
  assert.deepEqual(log, ['push']);
  assert.ok(w.history.state.opsDrill);
  // The phone's Back: the browser pops the entry, the shell closes the panel; the address is the same.
  w.history.state = null;
  app.fire('popstate');
  assert.equal(panel(app), null);
  assert.equal(w.location.hash, '#/results');
  assert.deepEqual(log, ['push'], 'no extra step back');
  // Closed by its button: one step back, which pops the panel's own entry.
  click(opener);
  closePanel(app);
  assert.deepEqual(log, ['push', 'push', 'back']);
  assert.equal(panel(app), null);
  assert.equal(w.location.hash, '#/results');
});

test('G5: a tap on a chart no longer toggles its so-what; the so-what opens from its own button only', async () => {
  const app = await boot('#/results', { only: 'results' });
  for (const body of byClass(app.main(), 'chart-body')) assert.equal((body.listeners.click || []).length, 0);
  // Charts with marks are named groups, one Tab stop each.
  for (const plot of byClass(app.main(), 'chart-live')) {
    assert.equal(plot.getAttribute('role'), 'group');
    assert.equal(plot.getAttribute('aria-roledescription'), EN.t('tip.chart_role'));
    const marks = byClass(plot, 'mark');
    assert.equal(marks.filter((m) => m.getAttribute('tabindex') === '0').length, 1);
    assert.ok(marks.every((m) => m.getAttribute('role') === 'img' && m.getAttribute('aria-label')));
  }
});

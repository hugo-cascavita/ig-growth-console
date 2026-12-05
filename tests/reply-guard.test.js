// A public reply is never sent twice: the real shell (ui.js + app.js) and the real Comments screen
// in a sandbox, with a live-looking Graph whose reply POST can be held, failed or paged.
// Also: setDisabled never re-enables on an empty reason, a missing stored error key shows the
// generic error, and an item dropped on save shows the "some items" banner.
const test = require('node:test');
const assert = require('node:assert/strict');
const { FAKE_TOKEN, i18n } = require('./helpers.js');
const api = require('../js/api.js');
const storage = require('../js/core/storage.js');
const shell = require('./shell.js');

const { all, byTestid, click, type, fakeStorage, liveStorage, json, notJson, graph, settle, IGID } = shell;
// The real app with the real Comments screen (the only screen that renders here).
const boot = (o = {}) => shell.boot(Object.assign({ hash: '#/comments', only: 'comments' }, o));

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
  assert.equal(app.ctx.replyGuard(first.id), 'sent', 'outcome known: posted');
  assert.ok(!app.ctx.section('comments').data.pending.some((x) => x.id === first.id), 'the comment counts as answered');
  const stored = JSON.parse(app.local.getItem('ops_data_v1'));
  assert.deepEqual(stored.lists.replyUnknown, []);
  assert.deepEqual(stored.lists.replyAnswered.map((x) => x.id), [first.id]);
});

test('sent: a reply posted here keeps Post blocked after a reload while Meta still lists the comment; pruned after 24 h; cleared on account change', async () => {
  const g = graph((url, init) => Promise.resolve(init.method === 'POST' ? json(200, { id: '999' }) : json(200, { data: [] })));
  const local = liveStorage();
  const app = boot({ local, fetch: g.make });
  await settle(120);
  const c = await sendReply(app, 'See you on court secret-reply-text');
  await settle(10);
  const raw = local.getItem('ops_data_v1');
  const entry = JSON.parse(raw).lists.replyAnswered;
  assert.deepEqual(entry.map((x) => Object.keys(x).sort()), [['id', 't']]);
  assert.ok(!raw.includes('secret-reply-text'));

  // Reload: the demo Graph still lists the comment as unanswered (Meta lagging).
  const g2 = graph(() => Promise.resolve(json(200, { id: '1' })));
  const again = boot({ local, fetch: g2.make });
  await settle(120);
  assert.equal(again.ctx.replyGuard(c.id), 'sent');
  const k = card(again);
  assert.equal(k.id, c.id, 'Meta still lists it');
  type(k.ta, 'A second reply');
  assert.equal(k.post.getAttribute('aria-disabled'), 'true', 'Post stays blocked');
  click(k.post);
  assert.equal(byTestid(again.document.body, 'confirm-ok').length, 0);
  assert.equal(g2.posts().length, 0);

  // 24 h later it no longer counts.
  const d = JSON.parse(local.getItem('ops_data_v1'));
  d.lists.replyAnswered[0].t -= 25 * 3600000;
  local.setItem('ops_data_v1', JSON.stringify(d));
  const later = boot({ local, fetch: graph(() => Promise.resolve(json(200, { data: [] }))).make });
  await settle(120);
  assert.equal(later.ctx.replyGuard(c.id), null);

  // An account change clears the list.
  const fresh = JSON.parse(local.getItem('ops_data_v1'));
  fresh.lists.replyAnswered = [{ id: c.id, t: Date.now() }];
  local.setItem('ops_data_v1', JSON.stringify(fresh));
  const third = boot({ local, fetch: graph(() => Promise.resolve(json(200, { data: [] }))).make });
  await settle(120);
  assert.equal(third.ctx.replyGuard(c.id), 'sent');
  await third.ctx.actions.changeAccount({ igid: '17841400000000123', apiver: 'v26.0' });
  assert.equal(third.ctx.replyGuard(c.id), null);
  assert.deepEqual(JSON.parse(local.getItem('ops_data_v1')).lists.replyAnswered, []);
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
  assert.equal(app.ctx.replyGuard(c.id), 'sent', 'found: it counts as answered here');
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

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
  assert.deepEqual(stored.lists.replyUnknown.filter((x) => !x.off), [], 'no guard left, only the lifted mark');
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

  // A reload (a new app on the same storage), three minutes after the send.
  const aged = JSON.parse(local.getItem('ops_data_v1'));
  aged.lists.replyUnknown[0].t -= 3 * 60000;
  local.setItem('ops_data_v1', JSON.stringify(aged));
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
  assert.deepEqual(JSON.parse(local.getItem('ops_data_v1')).lists.replyUnknown.filter((x) => !x.off), []);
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
  assert.equal(await app.ctx.actions.checkReply(c.id), 'found');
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

test('B1: a check within two minutes of the send that does not find the reply keeps the guard and says "not visible yet"; after two minutes it lifts it', async () => {
  const g = graph((url, init) => Promise.resolve(init.method === 'POST' ? notJson(502) : json(200, { data: [] })));
  const local = liveStorage();
  const app = boot({ local, fetch: g.make });
  await settle(120);
  const c = await sendReply(app);
  await settle(10);
  assert.equal(app.ctx.replyGuard(c.id), 'unknown');
  assert.equal(await app.ctx.actions.checkReply(c.id), 'too_soon');
  assert.equal(app.ctx.replyGuard(c.id), 'unknown', 'a fresh guard is not lifted by "not found"');

  // From the screen: the Check button shows the "not visible yet" toast and Post stays blocked.
  click(byTestid(card(app).area, 'reply-check')[0]);
  await settle(20);
  assert.equal(app.ctx.replyGuard(c.id), 'unknown');
  assert.ok(app.ids['toast-region'].textContent.includes(i18n('en').t('comments.check_not_yet')), app.ids['toast-region'].textContent);
  assert.equal(card(app).post.getAttribute('aria-disabled'), 'true');
  assert.equal(g.posts().length, 1);

  // Two minutes later the same check lifts it.
  const d = JSON.parse(local.getItem('ops_data_v1'));
  d.lists.replyUnknown[0].t -= 2 * 60000 + 1000;
  local.setItem('ops_data_v1', JSON.stringify(d));
  const later = boot({ local, fetch: g.make });
  await settle(120);
  assert.equal(later.ctx.replyGuard(c.id), 'unknown');
  assert.equal(await later.ctx.actions.checkReply(c.id), 'absent');
  assert.equal(later.ctx.replyGuard(c.id), null);
});

test('B1: a reply POST answered 2xx with a body that cannot be read counts as "may have been posted"', async () => {
  const post = (res) => api.createApi({ token: FAKE_TOKEN, igid: IGID, fetch: () => Promise.resolve(res) }).postReply('123_4', 'hi');
  const key = (p) => p.then(() => 'ok', (e) => e.key);
  assert.equal(await key(post({ status: 200, ok: true, json: () => Promise.reject(new SyntaxError('cut off')) })), 'errors.reply_unknown');
  assert.equal(await key(post(notJson(400))), 'errors.instagram_down', 'an unreadable refusal is not "unknown"');

  // In the app the guard stays after such an answer.
  const g = graph((url, init) => Promise.resolve(init.method === 'POST' ? { status: 200, ok: true, json: () => Promise.reject(new SyntaxError('x')) } : json(200, { data: [] })));
  const app = boot({ local: liveStorage(), fetch: g.make });
  await settle(120);
  const c = await sendReply(app);
  await settle(10);
  assert.equal(app.ctx.replyGuard(c.id), 'unknown');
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

test('M12: two tabs merge the reply lists by id, newest time winning, and only for the same account', () => {
  const d = (igid, unknown, answered) => {
    const x = storage.defaultData();
    x.settings.igid = igid;
    x.lists.replyUnknown = unknown;
    x.lists.replyAnswered = answered;
    return x;
  };
  const mine = d(IGID, [{ id: '111', t: 100 }, { id: '222', t: 300, off: true }], [{ id: '333', t: 50 }]);
  const theirs = d(IGID, [{ id: '222', t: 200 }, { id: '444', t: 250 }], [{ id: '333', t: 80 }, { id: '555', t: 90 }]);
  const out = storage.mergeWork(mine, theirs, 1000);
  assert.deepEqual(out.lists.replyUnknown, [{ id: '111', t: 100 }, { id: '444', t: 250 }, { id: '222', t: 300, off: true }],
    'the other tab\'s guard is kept; a guard lifted here after the other tab set it stays lifted');
  assert.deepEqual(out.lists.replyAnswered, [{ id: '333', t: 80 }, { id: '555', t: 90 }]);
  const other = storage.mergeWork(mine, d('17841400000000123', [{ id: '999', t: 5 }], []), 1000);
  assert.deepEqual(other.lists.replyUnknown, mine.lists.replyUnknown, 'another account\'s guards never come in');
});

test('M12: a guard set by another tab survives this tab\'s save', async () => {
  const local = liveStorage();
  const store = storage.createStore(local, fakeStorage());
  const a = store.load();
  const b = store.load();
  a.lists.replyUnknown = [{ id: '111', t: Date.now() }];
  store.save(a);
  b.ideas = [];
  const out = store.save(b);
  assert.deepEqual(out.lists.replyUnknown.map((x) => x.id), ['111']);
});

test('M12: guards survive in sessionStorage when the main store does not read back', async () => {
  const g = graph((url, init) => Promise.resolve(init.method === 'POST' ? notJson(502) : json(200, { data: [] })));
  const local = liveStorage();
  const session = fakeStorage();
  const app = boot({ local, session, fetch: g.make });
  await settle(120);
  const c = await sendReply(app);
  await settle(10);
  assert.equal(app.ctx.replyGuard(c.id), 'unknown');
  // The main store is overwritten with something that does not read back; the key stays.
  local.setItem('ops_data_v1', '{not json');
  const again = boot({ local, session, fetch: g.make });
  await settle(50);
  // She connects the same account again: the guard from this session comes back with it.
  await again.ctx.actions.connect({ token: FAKE_TOKEN, igid: IGID, remember: true }).catch(() => {});
  assert.equal(again.ctx.replyGuard(c.id), 'unknown');
  // And with a readable store that lost the guard, it is merged in on start.
  const fresh = JSON.parse(liveStorage().getItem('ops_data_v1'));
  local.setItem('ops_data_v1', JSON.stringify(fresh));
  const third = boot({ local, session, fetch: g.make });
  await settle(120);
  assert.equal(third.ctx.replyGuard(c.id), 'unknown');
});

test('M12: copies of data left out on save are capped at the newest 3; the backup has no reply lists', () => {
  const local = liveStorage();
  let t = 1000;
  const store = storage.createStore(local, fakeStorage(), { now: () => (t += 10) });
  for (let i = 0; i < 6; i++) {
    const d = store.load();
    d.ideas = [{ id: 'bad@' + i, format: 'reel' }];
    store.save(d);
  }
  const copies = [...local.map.keys()].filter((k) => k.startsWith(storage.CORRUPT_PREFIX)).sort();
  assert.equal(copies.length, 3);
  assert.ok(local.getItem(copies[2]).includes('bad@5'), 'the newest is kept');
  assert.ok(!copies.some((k) => local.getItem(k).includes('bad@0')), 'the oldest went');

  const d = store.load();
  d.lists.replyUnknown = [{ id: '111', t: 1 }];
  d.lists.replyAnswered = [{ id: '222', t: 1 }];
  store.save(d, { replace: true });
  const backup = JSON.parse(store.exportBackup());
  assert.equal('replyUnknown' in backup.data.lists, false);
  assert.equal('replyAnswered' in backup.data.lists, false);
  assert.deepEqual(store.parseBackup(store.exportBackup()).lists.replyUnknown, []);
});

test('S-1/T1: lifted marks never push out a live guard (1 live guard + 150 newer lifted marks)', () => {
  const live = { id: '111', t: 1000 };
  const marks = Array.from({ length: 150 }, (_, i) => ({ id: String(2000 + i), t: 2000 + i, off: true }));
  const d = storage.defaultData();
  d.lists.replyUnknown = [live].concat(marks);
  const kept = storage.sanitize(d).data.lists.replyUnknown;
  assert.deepEqual(kept.filter((x) => !x.off), [live], 'the live guard survives sanitize');
  assert.equal(kept.filter((x) => x.off).length, 100, 'lifted marks are capped at 100');
  assert.equal(kept.filter((x) => x.off)[0].t, 2050, 'the oldest lifted marks go first');

  const local = liveStorage();
  const store = storage.createStore(local, fakeStorage());
  const x = store.load();
  x.lists.replyUnknown = [live].concat(marks);
  const out = store.save(x);
  assert.ok(out.lists.replyUnknown.some((g) => g.id === '111' && !g.off), 'and save');
  assert.ok(JSON.parse(local.getItem('ops_data_v1')).lists.replyUnknown.some((g) => g.id === '111' && !g.off), 'and what is stored');

  // Live guards have their own, larger cap (500), the oldest going first only beyond it.
  const many = Array.from({ length: 510 }, (_, i) => ({ id: String(5000 + i), t: 5000 + i }));
  d.lists.replyUnknown = many;
  const liveKept = storage.sanitize(d).data.lists.replyUnknown;
  assert.equal(liveKept.length, 500);
  assert.equal(liveKept[0].id, '5010');
});

test('T2: another tab\'s save does not wipe a guard this tab holds only in its session mirror', async () => {
  const g = graph((url, init) => Promise.resolve(init.method === 'POST' ? notJson(502) : json(200, { data: [] })));
  const local = liveStorage();
  const app = boot({ local, fetch: g.make });
  await settle(120);
  const c = await sendReply(app);
  await settle(10);
  assert.equal(app.ctx.replyGuard(c.id), 'unknown');
  // This tab's write never reached the store (it failed); another tab saves its copy without the guard.
  const other = JSON.parse(local.getItem('ops_data_v1'));
  other.lists.replyUnknown = [];
  local.setItem('ops_data_v1', JSON.stringify(other));
  app.fire('storage', { key: 'ops_data_v1', newValue: local.getItem('ops_data_v1') });
  await settle(5);
  assert.equal(app.ctx.replyGuard(c.id), 'unknown', 'the guard from the session mirror is kept');
  assert.equal(card(app).post.getAttribute('aria-disabled'), 'true');
});

test('S3: a comment answered from here that Meta still lists shows "Answered" and is not counted as unanswered', async () => {
  const g = graph((url, init) => Promise.resolve(init.method === 'POST' ? json(200, { id: '999' }) : json(200, { data: [] })));
  const local = liveStorage();
  const app = boot({ local, fetch: g.make });
  await settle(120);
  const before = app.ctx.unanswered;
  const c = await sendReply(app);
  await settle(10);
  // Reload: Meta still lists the comment.
  const again = boot({ local, fetch: graph(() => Promise.resolve(json(200, { data: [] }))).make });
  await settle(120);
  assert.equal(again.ctx.replyGuard(c.id), 'sent');
  assert.ok(again.ctx.section('comments').data.pending.some((x) => x.id === c.id), 'Meta still lists it');
  assert.equal(again.ctx.unanswered, before - 1, 'the badge does not count it');
  const EN = i18n('en');
  const k = card(again);
  let art = k.ta; while (art && art.tagName !== 'ARTICLE') art = art.parentNode;
  const status = byTestid(art, 'comment-status')[0];
  assert.equal(status.textContent, EN.t('comments.status_answered'));
  const count = all(again.main(), (n) => n.id === 'cmt-count' || n.attrs.id === 'cmt-count')[0];
  assert.equal(count.textContent, EN.t('comments.unanswered_count', { N: before - 1 }));
  // Others still say Unanswered.
  const others = byTestid(again.main(), 'comment-status').filter((s) => s !== status);
  assert.ok(others.every((s) => s.textContent === EN.t('comments.status_unanswered')));
});

test('item 4: the check matches the club by a username read in this page, case-insensitively; if it cannot be read, the guard stays', async () => {
  let profile = 'old_handle';
  let profileReads = 0;
  const g = graph((url, init) => Promise.resolve(init.method === 'POST' ? notJson(502) : json(200, { data: [{ id: '1', username: 'NEW_Handle' }] })));
  const isProfile = (u) => /fields=id%2Cusername%2Cname|fields=id,username,name/.test(u);
  const make = (window) => {
    const inner = g.make(window);
    return (url, init) => {
      if (isProfile(String(url))) {
        profileReads++;
        if (profile === 'fail') return Promise.resolve(notJson(503));
        return inner(url, init).then((r) => ({ status: r.status, ok: r.ok, json: () => r.json().then((b) => Object.assign({}, b, { username: profile })) }));
      }
      return inner(url, init);
    };
  };
  const local = liveStorage();
  const first = boot({ local, fetch: make });
  await settle(120);
  const c = await sendReply(first);
  await settle(10);
  // A later page: the account read fails, so the profile on screen is the cached one (old handle).
  profile = 'fail';
  const app = boot({ local, fetch: make });
  await settle(120);
  assert.equal(app.ctx.replyGuard(c.id), 'unknown');
  assert.equal(app.ctx.data('profile') && app.ctx.data('profile').username, 'old_handle', 'the cached profile is shown');
  const profileCalls = () => profileReads;
  const before = profileCalls();
  await assert.rejects(app.ctx.actions.checkReply(c.id), 'no username: the check fails');
  assert.equal(profileCalls(), before + 1, 'one fresh account read');
  assert.equal(app.ctx.replyGuard(c.id), 'unknown', 'the guard stays');
  // The handle was renamed; the fresh read gives the new one, and the reply matches in any case.
  profile = 'new_handle';
  assert.equal(await app.ctx.actions.checkReply(c.id), 'found');
  assert.equal(app.ctx.replyGuard(c.id), 'sent');
});

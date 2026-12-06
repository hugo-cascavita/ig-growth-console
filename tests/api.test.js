const test = require('node:test');
const assert = require('node:assert/strict');
const { createApi, errorKey, DEFAULT_APIVER, TOTAL_METRICS } = require('../js/api.js');
const demo = require('../js/demo.js');
const { kit, NOW } = require('./helpers.js');

function recorder(handler) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const out = handler(url, init);
    if (out instanceof Error) throw out;
    return { status: out.status || 200, json: async () => out.body };
  };
  return { calls, fetch };
}

test('every call uses cache:no-store and the v26.0 default', async () => {
  const r = recorder(() => ({ body: { id: '1', username: 'u' } }));
  const api = createApi({ fetch: r.fetch, token: 'T', igid: '1', now: () => NOW });
  await api.loadProfile();
  assert.equal(DEFAULT_APIVER, 'v26.0');
  assert.match(r.calls[0].url, /^https:\/\/graph\.facebook\.com\/v26\.0\/1\?/);
  assert.equal(r.calls[0].init.cache, 'no-store');
});

test('account totals no longer ask for profile_views or website_clicks; reposts is asked', async () => {
  assert.ok(!TOTAL_METRICS.includes('profile_views'));
  assert.ok(!TOTAL_METRICS.includes('website_clicks'));
  assert.ok(TOTAL_METRICS.includes('reposts'));
});

test('error codes map to errors.* keys', () => {
  assert.equal(errorKey({ code: 190, error_subcode: 463 }).key, 'errors.expired_key');
  assert.equal(errorKey({ code: 190, message: 'Error validating access token: Session has expired' }).key, 'errors.expired_key');
  assert.equal(errorKey({ code: 190, message: 'Invalid OAuth access token' }).key, 'errors.invalid_key');
  for (const code of [4, 17, 32]) assert.equal(errorKey({ code }).key, 'errors.too_many_requests');
  assert.deepEqual(errorKey({ code: 100, message: '(#100) profile_views is not valid' }, ['reach', 'profile_views']), { key: 'errors.metric_gone', vars: { METRIC: 'profile_views' } });
  assert.equal(errorKey({ code: 100, message: 'Unsupported get request' }).key, 'errors.unknown');
  assert.equal(errorKey({ code: -1, type: 'OPS_DEMO' }).key, 'errors.demo_action_blocked');
});

test('a thrown fetch is "offline"; a non-JSON or 5xx reply is "instagram_down"', async () => {
  const offline = createApi({ fetch: recorder(() => new TypeError('Failed to fetch')).fetch, token: 'T', igid: '1' });
  await assert.rejects(offline.loadProfile(), (e) => e.key === 'errors.offline');
  const down = createApi({ fetch: async () => ({ status: 502, json: async () => { throw new SyntaxError('x'); } }), token: 'T', igid: '1' });
  await assert.rejects(down.loadProfile(), (e) => e.key === 'errors.instagram_down');
  const expired = createApi({ fetch: recorder(() => ({ status: 400, body: { error: { code: 190, error_subcode: 463, message: 'expired' } } })).fetch, token: 'T', igid: '1' });
  await assert.rejects(expired.loadProfile(), (e) => e.key === 'errors.expired_key' && e.code === 190);
});

test('paged media: the next URL (with the token) is followed but never returned', async () => {
  const api = createApi({ fetch: demo.createDemoFetch({ kit, now: NOW }), token: demo.TOKEN, igid: demo.IGID, now: () => NOW });
  const { media, insightsFailed } = await api.loadMedia(60);
  assert.equal(media.length, 60);
  assert.equal(insightsFailed, 0);
  const json = JSON.stringify(media);
  assert.ok(!json.includes('paging'));
  assert.ok(!json.includes(demo.TOKEN));
  assert.ok(media.every((m) => m.ins && m.ins.reach > 0));
});

test('reach by follow type, totals without dropped metrics, peers and hashtags (demo)', async () => {
  const api = createApi({ fetch: demo.createDemoFetch({ kit, now: NOW }), token: demo.TOKEN, igid: demo.IGID, now: () => NOW });
  const byType = await api.loadReachByFollowType(28);
  assert.ok(byType.non_follower > byType.follower);
  const t = await api.loadTotals(28);
  assert.deepEqual(t.dropped, []);
  assert.ok(t.totals.reach > 0 && t.prevTotals.reach > 0);
  assert.equal(t.totals.profile_views, undefined);
  const peer = await api.loadPeer('club_demo_uno');
  assert.equal(peer.account.username, 'club_demo_uno');
  assert.ok(peer.media.length > 0 && !JSON.stringify(peer).includes('paging'));
  await assert.rejects(api.loadPeer('no_such_club'), (e) => e.key === 'errors.account_not_found' && e.vars.USERNAME === 'no_such_club');
  const ht = await api.lookupHashtag('padel');
  assert.equal(ht.top.length, 12);
  const dbg = await api.debugToken();
  assert.deepEqual(dbg.missing, []);
  assert.equal((await api.findAccounts())[0].username, demo.USERNAME);
});

test('the old metric fallback still drops a metric Meta rejects', async () => {
  let n = 0;
  const r = recorder((url) => {
    n++;
    const metrics = new URL(url).searchParams.get('metric').split(',');
    if (metrics.includes('reposts')) return { status: 400, body: { error: { code: 100, message: '(#100) reposts is not a valid metric' } } };
    return { body: { data: metrics.map((name) => ({ name, total_value: { value: 1 } })) } };
  });
  const api = createApi({ fetch: r.fetch, token: 'T', igid: '1', now: () => NOW });
  const out = await api.insightsTotals(1, 2);
  assert.deepEqual(out._dropped, ['reposts']);
  assert.equal(out.reach, 1);
  assert.equal(n, 2);
});

test('replies are blocked in the demo with errors.demo_action_blocked', async () => {
  const api = createApi({ fetch: demo.createDemoFetch({ kit, now: NOW }), token: demo.TOKEN, igid: demo.IGID, now: () => NOW });
  await assert.rejects(api.postReply('17900000000003_0', 'Hola'), (e) => e.key === 'errors.demo_action_blocked');
});

test('reply and peer errors map in errorKey(), the single source', () => {
  const reply = { kind: 'reply' };
  for (const code of [10, 200, 230, 299]) assert.equal(errorKey({ code }, null, reply).key, 'errors.reply_not_enabled', String(code));
  assert.equal(errorKey({ code: 100 }, null, reply).key, 'errors.reply_not_allowed');
  assert.equal(errorKey({ code: 2 }, null, reply).key, 'errors.reply_failed');
  assert.equal(errorKey({ code: 190 }, null, reply).key, 'errors.invalid_key', 'key problems stay key problems');
  const peer = { kind: 'peer', username: 'x.club' };
  const notFound = { key: 'errors.account_not_found', vars: { USERNAME: 'x.club' } };
  assert.deepEqual(errorKey({ code: 110 }, null, peer), notFound);
  assert.deepEqual(errorKey({ code: 100, error_subcode: 2207013 }, null, peer), notFound);
  assert.deepEqual(errorKey({ code: 100, message: 'x', error_user_msg: 'The user with username: x.club cannot be found.' }, null, peer), notFound);
  // Any other code 100 is a refusal to retry, not a club to remove.
  assert.equal(errorKey({ code: 100 }, null, peer).key, 'errors.unknown');
  assert.equal(errorKey({ code: 100, error_subcode: 33, message: '(#100) Unsupported get request.' }, null, peer).key, 'errors.unknown');
  assert.equal(errorKey({ code: 4 }, null, peer).key, 'errors.too_many_requests');
  assert.equal(errorKey({ code: 100 }).key, 'errors.unknown', 'no context: unchanged');
});

test('a reply error from Graph comes back mapped', async () => {
  const r = recorder(() => ({ status: 400, body: { error: { code: 10, message: 'no permission' } } }));
  const api = createApi({ fetch: r.fetch, token: 'T', igid: '1' });
  await assert.rejects(api.postReply('123_456', 'Hola'), (e) => e.key === 'errors.reply_not_enabled');
});

test('unchecked text never becomes a URL: usernames, hashtags and ids are validated first', async () => {
  const r = recorder(() => ({ body: {} }));
  const api = createApi({ fetch: r.fetch, token: 'T', igid: '1' });
  for (const bad of ['a){media}', 'two words', 'x'.repeat(31), '', 'a/b']) {
    await assert.rejects(api.loadPeer(bad), (e) => e.key === 'errors.account_not_found', bad);
  }
  for (const bad of ['padel miami', 'pa&del', '', 'a/b', 'x#y']) {
    await assert.rejects(api.lookupHashtag(bad), (e) => e.key === 'errors.hashtag_not_found', bad);
  }
  for (const bad of ['c1', '1/replies', '../me', '', '1 2']) {
    await assert.rejects(api.postReply(bad, 'Hola'), (e) => e.key === 'errors.reply_failed', bad);
  }
  const c = await api.loadComments([{ id: 'x/../me' }, { id: '../1' }], 'me');
  assert.deepEqual(c.pending, []);
  assert.equal(r.calls.length, 0, 'nothing was fetched');
  assert.ok(api && require('../js/api.js').validHashtag('pádel_miami2'), 'letters from any script are fine');
});

test('a peer answer with neither an error nor business_discovery is a refusal to retry, not "not found" and not a TypeError', async () => {
  const r = recorder(() => ({ body: { id: '1' } }));
  const api = createApi({ fetch: r.fetch, token: 'T', igid: '1' });
  await assert.rejects(api.loadPeer('ghost.club'), (e) => e.key === 'errors.unknown');
});

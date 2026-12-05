const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('../js/api.js');
const util = require('../js/core/util.js');
const { NOW, FAKE_TOKEN } = require('./helpers.js');

const { createApi, graphUrl, rejectedMetric, TIMEOUT_MS, TOTAL_METRICS } = api;

function recorder(handler) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push(String(url));
    const out = await handler(String(url), init);
    if (out instanceof Error) throw out;
    return { status: out.status || 200, ok: (out.status || 200) < 400, json: async () => out.body };
  };
  return { calls, fetch };
}

const metricsOf = (url) => new URL(url).searchParams.get('metric').split(',');
const ok = (names) => ({ body: { data: names.map((name) => ({ name, total_value: { value: 1 } })) } });
const err = (code, message) => ({ status: 400, body: { error: { code, message } } });

test('api(): the token only goes to https://graph.facebook.com', () => {
  assert.equal(graphUrl('17841/media', 'v26.0'), 'https://graph.facebook.com/v26.0/17841/media');
  assert.equal(graphUrl('https://graph.facebook.com/v26.0/1/media?after=x', 'v26.0'), 'https://graph.facebook.com/v26.0/1/media?after=x');
  for (const bad of [
    'https://attacker.example/x?', 'http://graph.facebook.com/v26.0/1', 'https://graph.facebook.com.attacker.example/x',
    'https://graph.facebook.com:8443/v26.0/1', 'https://user:pw@graph.facebook.com/v26.0/1', 'javascript:alert(1)', 'file:///etc/passwd',
  ]) assert.throws(() => graphUrl(bad, 'v26.0'), (e) => e.key === 'errors.unknown', bad);
});

test('S-M1: a paging.next on another host is refused and the token never leaves', async () => {
  const r = recorder((url) => {
    if (url.includes('/media?') && !url.includes('attacker')) {
      return { body: { data: [{ id: '1', media_type: 'IMAGE', timestamp: '2026-12-01T10:00:00+0000' }], paging: { next: 'https://attacker.example/steal?access_token=' + FAKE_TOKEN } } };
    }
    return { body: { data: [] } };
  });
  const a = createApi({ fetch: r.fetch, token: FAKE_TOKEN, igid: '1', now: () => NOW });
  await assert.rejects(a.loadMedia(100));
  assert.ok(r.calls.every((u) => u.startsWith('https://graph.facebook.com/')), r.calls.join('\n'));
});

test('S-M1: an invalid apiver falls back to the default; an invalid igid fails as wrong_account without a call', async () => {
  const r = recorder(() => ({ body: { id: '1', username: 'u' } }));
  const a = createApi({ fetch: r.fetch, token: 'T', igid: '1', apiver: '../evil' });
  await a.loadProfile();
  assert.match(r.calls[0], /^https:\/\/graph\.facebook\.com\/v26\.0\/1\?/);
  const b = createApi({ fetch: r.fetch, token: 'T', igid: 'https://attacker.example/x?' });
  await assert.rejects(b.loadProfile(), (e) => e.key === 'errors.wrong_account');
  assert.equal(r.calls.length, 1);
});

test('timeout: 20 s by default; a request that never answers is aborted as Instagram not answering, not offline', async () => {
  assert.equal(TIMEOUT_MS, 20000);
  let aborted = false;
  const fetch = (url, init) => new Promise(() => { init.signal.addEventListener('abort', () => { aborted = true; }); });
  const a = createApi({ fetch, token: 'T', igid: '1', timeoutMs: 20 });
  await assert.rejects(a.loadProfile(), (e) => e.key === 'errors.instagram_down' && e.code === 'timeout');
  assert.equal(aborted, true);
});

test('N6: a body that stalls after the headers is aborted too', async () => {
  let aborted = false;
  const fetch = async (url, init) => {
    init.signal.addEventListener('abort', () => { aborted = true; });
    return { status: 200, ok: true, json: () => new Promise(() => {}) };
  };
  const a = createApi({ fetch, token: 'T', igid: '1', timeoutMs: 20 });
  await assert.rejects(a.loadProfile(), (e) => e.code === 'timeout');
  assert.equal(aborted, true);
});

test('N4: a reply POST that times out or loses the connection is "unknown", never offline or failed', async () => {
  const stall = (url, init) => new Promise(() => { init.signal.addEventListener('abort', () => {}); });
  const a = createApi({ fetch: stall, token: 'T', igid: '1', timeoutMs: 20 });
  await assert.rejects(a.postReply('123', 'Thanks!'), (e) => e.key === 'errors.reply_unknown');
  const b = createApi({ fetch: async () => { throw new TypeError('Failed to fetch'); }, token: 'T', igid: '1' });
  await assert.rejects(b.postReply('123', 'Thanks!'), (e) => e.key === 'errors.reply_unknown');
  const r = recorder(() => ({ body: { data: [{ id: '9', username: 'Club.Padel' }] } }));
  assert.deepEqual(await createApi({ fetch: r.fetch, token: 'T', igid: '1' }).loadReplies('123'), ['Club.Padel']);
  assert.match(r.calls[0], /\/123\/replies\?/);
});

test('rejectedMetric reads only the text before "must be one of"', () => {
  const list = ['reach', 'views', 'reposts'];
  assert.equal(rejectedMetric('(#100) metric[2] must be one of the following values: reach, views', list), 'reposts');
  assert.equal(rejectedMetric('(#100) reposts is not valid. It must be one of: reach, views', list), 'reposts');
  assert.equal(rejectedMetric('(#100) The value must be one of the following values: reach, views, reposts', list), null);
  assert.equal(rejectedMetric('(#4) Application request limit reached', list), null, '"reached" is not "reach"');
});

test('insightsTotals: a rate limit is thrown as it is, not taken for a bad metric', async () => {
  const r = recorder(() => err(4, 'Application request limit reached'));
  const a = createApi({ fetch: r.fetch, token: 'T', igid: '1' });
  await assert.rejects(a.insightsTotals(1, 2), (e) => e.key === 'errors.too_many_requests');
  assert.equal(r.calls.length, 1);
});

test('insightsTotals: an unnamed rejection probes the metrics one by one; dropped ones are named', async () => {
  const r = recorder((url) => {
    const m = metricsOf(url);
    if (m.length > 1 || m[0] === 'reposts') return err(100, '(#100) The value must be one of the following values: x');
    return ok(m);
  });
  const a = createApi({ fetch: r.fetch, token: 'T', igid: '1' });
  const out = await a.insightsTotals(1, 2);
  assert.deepEqual(out._dropped, ['reposts']);
  assert.equal(out.reach, 1);
  assert.equal(r.calls.length, 1 + TOTAL_METRICS.length);
});

test('insightsTotals: never {} as a success; throws when every metric is rejected or the answer is empty', async () => {
  const all = recorder(() => err(100, '(#100) The value must be one of the following values: x'));
  await assert.rejects(createApi({ fetch: all.fetch, token: 'T', igid: '1' }).insightsTotals(1, 2));
  const empty = recorder(() => ({ body: { data: [] } }));
  await assert.rejects(createApi({ fetch: empty.fetch, token: 'T', igid: '1' }).insightsTotals(1, 2));
});

test('online followers and demographics: null only below 100 followers; other errors propagate', async () => {
  const r = recorder(() => err(2, 'Service temporarily unavailable'));
  const a = createApi({ fetch: r.fetch, token: 'T', igid: '1' });
  assert.equal(await a.loadOnline(99), null);
  assert.equal(await a.loadDemographics(42), null);
  assert.equal(r.calls.length, 0, 'not even asked');
  await assert.rejects(a.loadOnline(500));
  await assert.rejects(a.loadDemographics(500));
});

test('m5: a hashtag lookup is reported as soon as the search found it; a failed list comes back as failed', async () => {
  const order = [];
  const r = recorder((url) => {
    if (url.includes('ig_hashtag_search')) return { body: { data: [{ id: '178' }] } };
    order.push('list');
    if (url.includes('/top_media')) return err(2, 'down');
    return { body: { data: [{ id: '9', caption: 'x' }] } };
  });
  const a = createApi({ fetch: r.fetch, token: 'T', igid: '1' });
  const out = await a.lookupHashtag('padel', () => order.push('searched'));
  assert.equal(order[0], 'searched');
  assert.equal(out.top, null);
  assert.ok(out.topError && out.topError.key);
  assert.equal(out.recent.length, 1);
  assert.equal(out.recentError, null);
});

test('comments: every received comment carries its time; failed posts and capped lists are counted', async () => {
  const media = [{ id: '1' }, { id: '2' }];
  const r = recorder(() => ({
    body: [
      { code: 200, body: JSON.stringify({ data: [{ id: '11', text: 'hi', username: 'a', timestamp: '2026-12-01T10:00:00+0000' }] }) },
      { code: 500, body: JSON.stringify({ error: { code: 2, message: 'x' } }) },
    ],
  }));
  const a = createApi({ fetch: r.fetch, token: 'T', igid: '1' });
  const out = await a.loadComments(media, 'club');
  assert.equal(out.failedPosts, 1);
  assert.deepEqual(out.received, [{ t: '2026-12-01T10:00:00+0000', answered: false }]);
});

test('Graph timestamps: one parser adds the colon to the offset (iOS Safari)', () => {
  assert.equal(util.parseTime('2026-12-01T15:30:00+0000'), Date.UTC(2026, 11, 1, 15, 30));
  assert.equal(util.parseTime('2026-12-01T10:30:00-0500'), Date.UTC(2026, 11, 1, 15, 30));
  assert.equal(util.parseTime('2026-12-01T15:30:00+00:00'), Date.UTC(2026, 11, 1, 15, 30));
  assert.equal(util.parseTime(5), 5);
  assert.ok(Number.isNaN(util.parseTime(null)));
});

test('S-L4: a copied table cell starting with = + - @ cannot run as a formula', () => {
  assert.equal(util.sheetCell('=HYPERLINK("x")'), "'=HYPERLINK(\"x\")");
  assert.equal(util.sheetCell('+1'), "'+1");
  assert.equal(util.sheetCell('-1'), "'-1");
  assert.equal(util.sheetCell('@club'), "'@club");
  assert.equal(util.sheetCell('a\tb\nc'), 'a b c');
  assert.equal(util.sheetCell('Clase gratis'), 'Clase gratis');
});

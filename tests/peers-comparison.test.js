// Other clubs as a comparison (SPEC-v1.1 5): the summary maths, the plain read and its edges in
// English and Spanish, sorting, every state of a club on the real screen in both languages, and
// lists of clubs stored by older versions.
const test = require('node:test');
const assert = require('node:assert/strict');
const shell = require('./shell.js');
const analysis = require('../js/core/analysis.js');
const demo = require('../js/demo.js');
const { createApi } = require('../js/api.js');
const { i18n, kit, NOW, DAY, FAKE_TOKEN } = require('./helpers.js');

const { byTestid, all, click, settle, fakeStorage, json } = shell;
const T = analysis.THRESHOLDS;
const EN = i18n('en');
const ES = i18n('es');
const say = (L, ref) => (ref ? (typeof ref.n === 'number' ? L.tn(ref.key, ref.n, ref.vars) : L.t(ref.key, ref.vars)) : '');

// Raw Graph media, `ago` days old.
function post(o = {}) {
  const types = { reel: ['VIDEO', 'REELS'], carousel: ['CAROUSEL_ALBUM', 'FEED'], post: ['IMAGE', 'FEED'] };
  const t = types[o.type || 'post'];
  const m = { id: o.id || String(Math.floor(Math.random() * 1e9)), comments_count: o.comments ?? 2, media_type: t[0], media_product_type: t[1], timestamp: new Date(NOW - (o.ago ?? 1) * DAY).toISOString(), permalink: 'https://www.instagram.com/p/x' + (o.id || ''), caption: o.caption || 'caption' };
  if (o.likes !== null) m.like_count = o.likes ?? 20;
  return m;
}

function noBadNumbers(s) {
  for (const [k, v] of Object.entries(s)) {
    if (typeof v === 'number') assert.ok(Number.isFinite(v), k + ' is ' + v);
  }
}

// ---------- maths ----------

test('peerSummary: posts per week, likes and comments apart, per post, per 100 followers, mix, top three', () => {
  const media = [
    post({ id: '1', type: 'reel', likes: 100, comments: 10, ago: 1 }),
    post({ id: '2', type: 'reel', likes: 50, comments: 2, ago: 3 }),
    post({ id: '3', type: 'carousel', likes: 30, comments: 6, ago: 5 }),
    post({ id: '4', type: 'post', likes: 20, comments: 2, ago: 8 }),
    post({ id: '5', type: 'post', likes: 200, comments: 0, ago: 12 }),
    post({ id: '6', type: 'carousel', likes: 0, comments: 0, ago: 29 }),
    post({ id: 'old', type: 'reel', likes: 9999, comments: 999, ago: 31 }),
  ];
  const s = analysis.peerSummary({ username: 'club_x', followers_count: 1000 }, media, NOW);
  noBadNumbers(s);
  assert.equal(s.posts30, 6, 'the post older than 30 days is left out');
  assert.equal(s.perWeek, 6 / (30 / 7));
  assert.equal(s.avgLikes, (100 + 50 + 30 + 20 + 200 + 0) / 6);
  assert.equal(s.avgComments, (10 + 2 + 6 + 2 + 0 + 0) / 6);
  assert.equal(s.perPost, s.avgLikes + s.avgComments);
  assert.equal(s.per100, s.perPost / 1000 * 100);
  assert.deepEqual(s.mix, { reel: 2, carousel: 2, post: 2 });
  assert.equal(s.mixTotal, 6);
  assert.deepEqual(s.top.map((p) => p.id), ['5', '1', '2'], 'by likes + comments, last 30 days only');
  assert.equal(s.top[0].likes, 200);
  assert.deepEqual(s.reasons, { perPost: null, per100: null });
  assert.equal(s.capped, false);
});

test('peerSummary: hidden likes are unknown, not zero, and say so', () => {
  const media = [1, 2, 3, 4].map((d) => post({ id: 'h' + d, likes: null, comments: d, ago: d }));
  const s = analysis.peerSummary({ username: 'hid', followers_count: 500 }, media, NOW);
  noBadNumbers(s);
  assert.equal(s.likesHidden, true);
  assert.equal(s.avgLikes, null);
  assert.equal(s.perPost, null);
  assert.equal(s.per100, null);
  assert.equal(s.reasons.perPost.key, 'peers.likes_hidden');
  assert.deepEqual(s.top.map((p) => p.id), ['h4', 'h3', 'h2'], 'hidden likes: ranked by comments');
  assert.equal(s.top[0].likes, null);

  // Some posts hidden: the averages use the posts with both numbers, and the screen says how many.
  const mixed = [post({ likes: 10, comments: 1 }), post({ likes: 20, comments: 1 }), post({ likes: 30, comments: 1 }), post({ likes: null, comments: 9 })];
  const p = analysis.peerSummary({ username: 'part', followers_count: 100 }, mixed, NOW);
  assert.equal(p.likesHidden, false);
  assert.equal(p.partial, true);
  assert.equal(p.sample, 3);
  assert.equal(p.avgLikes, 20);
  assert.equal(p.avgComments, 1);
});

test('peerSummary: too few posts, no posts, no followers, a cut-short list, junk: never NaN or Infinity', () => {
  const few = analysis.peerSummary({ username: 'few', followers_count: 100 }, [post({ ago: 2 }), post({ ago: 4 })], NOW);
  noBadNumbers(few);
  assert.equal(few.posts30, 2);
  assert.equal(few.perPost, null);
  assert.deepEqual(few.reasons.perPost, { key: 'peers.reason_few_posts', vars: { N: 2, MIN: T.peerMinPosts }, n: 2 });
  assert.equal(EN.tn('peers.reason_few_posts', 1, { N: 1, MIN: 3 }), 'Only 1 post with likes and comments in the last 30 days; an average needs at least 3.');
  assert.ok(ES.tn('peers.reason_few_posts', 1, { N: 1, MIN: 3 }).startsWith('Solo 1 publicación con'));

  const none = analysis.peerSummary({ username: 'none', followers_count: 100 }, [post({ ago: 45 })], NOW);
  noBadNumbers(none);
  assert.equal(none.posts30, 0);
  assert.equal(none.perWeek, 0);
  assert.equal(none.mixTotal, 0);
  assert.equal(none.reasons.perPost.key, 'peers.reason_no_posts');
  assert.deepEqual(none.top, []);

  const three = [post(), post(), post()];
  assert.equal(analysis.peerSummary({ username: 'z', followers_count: 0 }, three, NOW).reasons.per100.key, 'peers.reason_no_followers');
  assert.equal(analysis.peerSummary({ username: 'z' }, three, NOW).reasons.per100.key, 'common.not_available_reason');
  assert.equal(analysis.peerSummary({ username: 'z', followers_count: 0 }, three, NOW).per100, null);

  const full = Array.from({ length: 30 }, (_, i) => post({ ago: i * 0.5 + 0.1 }));
  assert.equal(analysis.peerSummary({ username: 'busy', followers_count: 9 }, full, NOW, { complete: false }).capped, true, 'all 30 in the window: maybe more');
  assert.equal(analysis.peerSummary({ username: 'busy', followers_count: 9 }, full.concat(post({ ago: 40 })), NOW, { complete: false }).capped, false);
  assert.equal(analysis.peerSummary({ username: 'busy', followers_count: 9 }, full, NOW, { complete: true }).capped, false);

  for (const junk of [null, undefined, 'x', [null, 1, 'a', { timestamp: 'never' }, { like_count: 'NaN', comments_count: {}, timestamp: new Date(NOW).toISOString() }]]) {
    const s = analysis.peerSummary(null, junk, NOW);
    noBadNumbers(s);
    assert.equal(s.username, null);
  }
});

test('peerSummary: posts not sent are unknown, never "0 a week" or "no posts", and sort last', () => {
  const s = analysis.peerSummary({ username: 'gone', followers_count: 700 }, null, NOW);
  noBadNumbers(s);
  assert.equal(s.noMedia, true);
  assert.equal(s.followers, 700, 'followers still known');
  for (const k of ['posts30', 'perWeek', 'perPost', 'per100']) assert.equal(s[k], null, k);
  assert.equal(s.mixTotal, 0);
  assert.deepEqual(s.reasons.perPost, { key: 'peers.reason_no_media' });
  assert.deepEqual(s.reasons.per100, { key: 'peers.reason_no_media' });
  const rows = [{ handle: 'a', s }, { handle: 'b', s: analysis.peerSummary({ username: 'b', followers_count: 1 }, [], NOW) }];
  assert.deepEqual(analysis.sortPeers(rows, 'perWeek').map((r) => r.handle), ['b', 'a'], 'a real 0 before an unknown');
  assert.equal(EN.t('peers.reason_no_media'), "Instagram did not send this club's posts.");
});

test('peerSummary: posts with no readable date are counted apart; an unknown type stays out of the mix, never a photo', () => {
  const media = [
    post({ id: '1', type: 'reel' }), post({ id: '2', type: 'post' }), post({ id: '3', type: 'carousel' }),
    Object.assign(post({ id: 'nodate' }), { timestamp: 'not a date' }),
    Object.assign(post({ id: 'nodate2' }), { timestamp: undefined }),
    Object.assign(post({ id: 'odd' }), { media_type: 'UNKNOWN', media_product_type: undefined }),
    Object.assign(post({ id: 'none' }), { media_type: undefined, media_product_type: undefined }),
  ];
  const s = analysis.peerSummary({ username: 'odd', followers_count: 100 }, media, NOW, { dropped: 1 });
  noBadNumbers(s);
  assert.equal(s.posts30, 5, 'the two without a date are not in the 30 days');
  assert.equal(s.unreadable, 3, 'two without a date, one entry that was not a post');
  assert.deepEqual(s.mix, { reel: 1, carousel: 1, post: 1 });
  assert.equal(s.untyped, 2);
  assert.equal(s.top.find((p) => p.id === 'odd') ? s.top.find((p) => p.id === 'odd').format : null, null);
  // Neutral: the count holds undated posts and entries that were not posts alike.
  assert.equal(EN.tn('peers.note_unreadable', 1, { N: 1 }), '1 post Instagram sent could not be read and is not counted.');
  assert.equal(ES.tn('peers.note_unreadable', 3, { N: 3 }), '3 publicaciones que envió Instagram no se pudieron leer y no se cuentan.');
  assert.equal(ES.tn('peers.note_untyped', 2, { N: 2 }), '2 publicaciones de tipo desconocido quedan fuera de los tipos de publicación.');
});

test('sample_part does not claim why a post lacks a number', () => {
  for (const L of [EN, ES]) assert.doesNotMatch(L.t('peers.sample_part', { N: 3, TOTAL: 5 }), /hide|ocultan/);
  assert.equal(EN.t('peers.sample_part', { N: 3, TOTAL: 5 }), 'Likes and comments counted on 3 of 5 posts: on the others Instagram does not show both numbers.');
});

// ---------- the plain read ----------

// A summary-shaped stand-in: posts per week, mix and per 100 followers as the read uses them.
function sum(o) {
  const mix = o.mix || { reel: 1, carousel: 1, post: 1 };
  const posts30 = o.posts30 ?? Math.round((o.perWeek ?? 1) * 30 / 7);
  return { username: o.username || 'club_x', posts30, perWeek: o.perWeek ?? posts30 / (30 / 7), capped: !!o.capped, mix, mixTotal: mix.reel + mix.carousel + mix.post, per100: o.per100 === undefined ? 2 : o.per100 };
}
const read = (L, you, club) => say(L, analysis.peerRead(sum(you), sum(club)));
const clause = (you, club) => analysis.peerRead(sum(you), sum(club)).vars.A.key.replace('peers.', '');

test('plain read: posting frequency, each threshold edge', () => {
  const you = { perWeek: 4 };
  assert.equal(clause(you, { perWeek: 4 * 2.5 }), 'read_times');
  assert.equal(clause(you, { perWeek: 4 * 2.49 }), 'read_twice');
  assert.equal(clause(you, { perWeek: 4 * 1.8 }), 'read_twice');
  assert.equal(clause(you, { perWeek: 4 * 1.79 }), 'read_more');
  assert.equal(clause(you, { perWeek: 4 * 1.25 }), 'read_more');
  assert.equal(clause(you, { perWeek: 4 * 1.24 }), 'read_same');
  assert.equal(clause(you, { perWeek: 4 * 0.8 }), 'read_same');
  assert.equal(clause(you, { perWeek: 4 * 0.79 }), 'read_less');
  assert.equal(clause({ posts30: 0, perWeek: 0 }, { perWeek: 2 }), 'read_more', 'she posted nothing: no division by zero');
  assert.equal(clause({ posts30: 0, perWeek: 0 }, { posts30: 0, perWeek: 0 }), 'read_same');
  assert.equal(read(EN, you, { username: 'a_club', perWeek: 12 }), '@a_club posts 3 times as often as you.');
  assert.equal(read(ES, you, { username: 'a_club', perWeek: 10 }), '@a_club publica 2.5 veces más que tú.');
  assert.equal(read(ES, you, { username: 'a_club', perWeek: 8 }), '@a_club publica el doble que tú.');
});

test('plain read: one type at half the posts or more, per type in Spanish (no "los fotos")', () => {
  const you = { perWeek: 4 };
  // n of 10 posts are of type k; the rest split between the two other types.
  const at = (k, n) => {
    const [a, b] = ['reel', 'carousel', 'post'].filter((x) => x !== k);
    return { perWeek: 4, mix: { [k]: n, [a]: Math.ceil((10 - n) / 2), [b]: Math.floor((10 - n) / 2) } };
  };
  assert.equal(read(EN, you, at('post', 5)), '@club_x posts about as often as you; photos are 50% of their posts.');
  assert.equal(read(ES, you, at('post', 5)), '@club_x publica más o menos lo mismo que tú; las fotos son el 50% de sus publicaciones.');
  assert.equal(read(ES, you, at('reel', 7)), '@club_x publica más o menos lo mismo que tú; los reels son el 70% de sus publicaciones.');
  assert.equal(read(ES, you, at('carousel', 6)), '@club_x publica más o menos lo mismo que tú; los carruseles son el 60% de sus publicaciones.');
  assert.equal(read(EN, you, at('reel', 6)), '@club_x posts about as often as you; Reels are 60% of their posts.');
  for (const L of [EN, ES]) assert.doesNotMatch(read(L, you, at('post', 9)), /los fotos|\{\{/);
  // 49%: no type clause, so interaction per follower is compared instead.
  const club = { perWeek: 4, mix: { reel: 49, carousel: 26, post: 25 }, per100: 2 };
  assert.equal(analysis.peerRead(sum(you), sum(club)).key, 'peers.read_sentence_one');
  // Fewer posts than the minimum: no share is claimed.
  assert.equal(analysis.peerRead(sum(you), sum({ perWeek: 4, mix: { reel: 2, carousel: 0, post: 0 } })).key, 'peers.read_sentence_one');
});

test('plain read: interaction per 100 followers, each edge, skipped when likes are hidden', () => {
  const you = { perWeek: 4, per100: 2 };
  const club = (per100) => ({ perWeek: 4, per100 });
  assert.equal(read(EN, you, club(2.4)), '@club_x posts about as often as you; gets more likes and comments per follower than you.');
  assert.equal(read(EN, you, club(2.39)), '@club_x posts about as often as you.');
  assert.equal(read(EN, you, club(1.61)), '@club_x posts about as often as you.');
  assert.equal(read(ES, you, club(1.6)), '@club_x publica más o menos lo mismo que tú; recibe menos me gusta y comentarios por seguidor que tú.');
  assert.equal(read(EN, you, club(null)), '@club_x posts about as often as you.', 'hidden likes: no per-follower clause');
  assert.equal(read(EN, { perWeek: 4, per100: 0 }, club(1)), '@club_x posts about as often as you; gets more likes and comments per follower than you.');
  assert.equal(analysis.peerRead(null, sum(club(1))), null, 'her numbers missing: nothing is said');
});

test('plain read: a count that may be cut short only makes claims that stay true', () => {
  // Their count may be higher: "less" and "same" could be false; "more" stays true, but never a ratio.
  assert.equal(analysis.peerRead(sum({ perWeek: 4 }), sum({ perWeek: 3, capped: true })), null);
  assert.equal(analysis.peerRead(sum({ perWeek: 4 }), sum({ perWeek: 4, capped: true })), null);
  assert.equal(clause({ perWeek: 4 }, { perWeek: 9, capped: true }), 'read_more', 'twice as often: not claimed');
  assert.equal(clause({ perWeek: 4 }, { perWeek: 14, capped: true }), 'read_more', '3.5 times: not claimed');
  assert.equal(read(EN, { perWeek: 4 }, { username: 'a_club', perWeek: 14, capped: true }), '@a_club posts more often than you.');
  // Her count may be higher: only "less" stays true.
  assert.equal(analysis.peerRead(sum({ perWeek: 7, capped: true }), sum({ perWeek: 9 })), null);
  assert.equal(analysis.peerRead(sum({ perWeek: 7, capped: true }), sum({ perWeek: 7 })), null, 'not "about as often"');
  assert.equal(clause({ perWeek: 7, capped: true }, { perWeek: 2 }), 'read_less');
  // Both may be higher: nothing.
  assert.equal(analysis.peerRead(sum({ perWeek: 7, capped: true }), sum({ perWeek: 2, capped: true })), null);
});

test('plain read: none when the club\'s posts were not sent', () => {
  const club = analysis.peerSummary({ username: 'gone', followers_count: 100 }, null, NOW);
  assert.equal(analysis.peerRead(sum({ perWeek: 4 }), club), null);
});

test('plain read with the example data: the sentence the spec shows', async () => {
  const api = createApi({ fetch: demo.createDemoFetch({ kit, now: NOW }), token: demo.TOKEN, igid: demo.IGID, now: () => NOW });
  const profile = await api.loadProfile();
  const media = await api.loadMedia(60);
  const you = analysis.peerSummary(profile, media.media, NOW, { complete: media.complete });
  const peer = await api.loadPeer('padel_demo_dos');
  const club = analysis.peerSummary(peer.account, peer.media, NOW, { complete: peer.complete });
  assert.equal(club.perWeek, 3.5);
  assert.deepEqual(club.mix, { reel: 5, carousel: 5, post: 5 });
  assert.equal(say(EN, analysis.peerRead(you, club)), '@padel_demo_dos posts less often than you; gets fewer likes and comments per follower than you.');
});

// ---------- sorting ----------

test('sortPeers: highest first, numbers that are missing last, then by name', () => {
  const rows = [
    { handle: 'b', s: { followers: 10, perWeek: 1, perPost: null, per100: 2 } },
    { handle: 'a', s: { followers: 10, perWeek: 3, perPost: 5, per100: null } },
    { handle: 'c', s: null },
    { handle: 'd', s: { followers: 99, perWeek: 2, perPost: 1, per100: 1 } },
  ];
  assert.deepEqual(analysis.sortPeers(rows, 'followers').map((r) => r.handle), ['d', 'a', 'b', 'c']);
  assert.deepEqual(analysis.sortPeers(rows, 'perWeek').map((r) => r.handle), ['a', 'd', 'b', 'c']);
  assert.deepEqual(analysis.sortPeers(rows, 'perPost').map((r) => r.handle), ['a', 'd', 'b', 'c']);
  assert.deepEqual(analysis.sortPeers(rows, 'per100').map((r) => r.handle), ['b', 'd', 'a', 'c']);
  assert.deepEqual(analysis.sortPeers(rows, 'nonsense').map((r) => r.handle), ['d', 'a', 'b', 'c']);
  assert.deepEqual(rows.map((r) => r.handle), ['b', 'a', 'c', 'd'], 'a copy: the list itself is unchanged');
});

// ---------- the request and the example fake ----------

test('loadPeer asks only for what business discovery gives, and the fake answers like Meta', async () => {
  const urls = [];
  const fake = demo.createDemoFetch({ kit, now: NOW });
  const api = createApi({ fetch: (u, i) => { urls.push(String(u)); return fake(u, i); }, token: demo.TOKEN, igid: demo.IGID, now: () => NOW });
  const ok = await api.loadPeer('club_demo_uno');
  const fields = new URL(urls[0]).searchParams.get('fields');
  assert.equal(fields, 'business_discovery.username(club_demo_uno){username,followers_count,media_count,media.limit(30){id,like_count,comments_count,media_type,media_product_type,timestamp,permalink,caption}}');
  assert.deepEqual(Object.keys(ok.account).sort(), ['followers_count', 'media_count', 'username']);
  assert.equal(ok.complete, true);

  const hidden = await api.loadPeer('club_demo_oculto');
  assert.ok(hidden.media.length && hidden.media.every((m) => !('like_count' in m)));
  assert.equal((await api.loadPeer('club_demo_quieto')).media.filter((m) => Date.parse(m.timestamp) > NOW - 30 * DAY).length, 0);
  assert.equal((await api.loadPeer('club_demo_poco')).media.length, 2);
  const why = async (u) => api.loadPeer(u).then(() => null, (e) => e.key);
  assert.equal(await why('club_demo_limite'), 'errors.too_many_requests');
  assert.equal(await why('club_demo_pausa'), 'errors.too_many_requests');
  assert.equal(await why('club_demo_vencido'), 'errors.expired_key');
  assert.equal(await why('personal_demo_x'), 'errors.account_not_found');
  const raw = await (await fake('https://graph.facebook.com/v26.0/' + demo.IGID + '?fields=' + encodeURIComponent('business_discovery.username(personal_demo_x){username}'))).json();
  assert.equal(raw.error.code, 110);
  assert.equal(raw.error.error_subcode, 2207013);
  for (const h of demo.PEER_CASES) assert.match(h, /^club_demo_/, 'fake handles only');
  // A code 100 that does not say "not found" is a refusal to retry.
  assert.equal(await why('club_demo_rechazo'), 'errors.unknown');
  const gone = await api.loadPeer('club_demo_sin_posts');
  assert.equal(gone.media, null, 'posts not sent: unknown');
  assert.equal(gone.account.followers_count, 2100);
});

test('loadPeer: a missing or malformed media list is unknown (media null), an empty account is []; entries that are not posts are counted', async () => {
  const answer = (bd) => createApi({ fetch: () => Promise.resolve(json(200, { business_discovery: Object.assign({ username: 'x_club', followers_count: 10 }, bd), id: '1' })), token: 'T', igid: '1' });
  const cases = [
    [{ media_count: 12 }, null],
    [{}, null],
    [{ media_count: 12, media: {} }, null],
    [{ media_count: 12, media: { data: 'nope' } }, null],
    [{ media_count: 12, media: { data: { 0: {} } } }, null],
    [{ media_count: 0 }, []],
  ];
  for (const [bd, want] of cases) {
    const r = await answer(bd).loadPeer('x_club');
    assert.deepEqual(r.media, want, JSON.stringify(bd));
  }
  const some = await answer({ media_count: 3, media: { data: [post({ id: '1' }), null, 'x', [], post({ id: '2' })] } }).loadPeer('x_club');
  assert.equal(some.media.length, 2);
  assert.equal(some.dropped, 3);
  // No business_discovery and no error: a retry, not "not found".
  const empty = createApi({ fetch: () => Promise.resolve(json(200, { id: '1' })), token: 'T', igid: '1' });
  await assert.rejects(empty.loadPeer('x_club'), (e) => e.key === 'errors.unknown');
});

// ---------- the screen ----------

// Live mode on the example responder (the key is a fake). opts.peers: the stored list;
// opts.override(handle, n): a response to send instead (n: how many times it was asked for);
// opts.own(url): a response for her own account's requests instead; opts.local: storage to reuse.
// app.asked: lookups per handle; app.flight: lookups running now, app.maxFlight: the most at once.
function live(opts = {}) {
  const local = opts.local || fakeStorage();
  if (!opts.local) {
    local.setItem('ops_token', FAKE_TOKEN);
    local.setItem('ops_data_v1', JSON.stringify({
      schema: 1, settings: { lang: opts.lang || 'en', range: 28, apiver: 'v26.0', igid: shell.IGID, onboarded: true },
      ideas: [], plan: [], lists: { peers: opts.peers || [] },
    }));
  }
  const asked = {};
  const stats = { flight: 0, maxFlight: 0 };
  const make = (window) => {
    const fake = window.OPS.demo.createDemoFetch({ kit: window.OPS_KIT, now: Date.now() });
    return (url, init) => {
      const m = /business_discovery\.username\(([^)]+)\)/.exec(decodeURIComponent(String(url)));
      if (!m) return (opts.own && opts.own(String(url))) || fake(url, init);
      asked[m[1]] = (asked[m[1]] || 0) + 1;
      stats.flight += 1;
      stats.maxFlight = Math.max(stats.maxFlight, stats.flight);
      const r = (opts.override && opts.override(m[1], asked[m[1]])) || fake(url, init);
      return Promise.resolve(r).finally(() => { stats.flight -= 1; });
    };
  };
  const app = shell.boot({ hash: opts.hash || '#/peers', only: 'peers', local, fetch: make });
  app.asked = asked;
  app.stats = stats;
  return app;
}

// A lookup answer held until release(): the club's account with a given follower count.
function held(window, user, followers) {
  let release;
  const gate = new Promise((r) => { release = r; });
  const body = { business_discovery: { username: user, followers_count: followers, media_count: 0 }, id: shell.IGID };
  return { response: gate.then(() => json(200, body)), release: () => release() };
}

function go(app, hash) {
  app.window.location.hash = hash;
  app.fire('hashchange');
}

function cardOf(app, handle) {
  return byTestid(app.main(), 'peer-card').find((c) => all(c, (n) => n.tagName === 'H3')[0].textContent === '@' + handle);
}

// No raw key, no "undefined", no NaN or Infinity, in the text or in any attribute.
function clean(app, label) {
  const text = app.main().textContent;
  const attrs = all(app.main(), () => true).flatMap((n) => Object.values(n.attrs)).join(' ');
  for (const s of [text, attrs]) {
    assert.doesNotMatch(s, /undefined|NaN|Infinity|\{\{|\b(peers|common|errors|drill|posts)\.[a-z_]+\b/, label);
  }
}

for (const lang of ['en', 'es']) {
  const L = i18n(lang);
  test('every state of a club renders in ' + lang + ' (cards)', async () => {
    const app = live({
      lang,
      peers: ['club_demo_uno', 'club_demo_oculto', 'club_demo_quieto', 'club_demo_poco', 'personal_demo_x', 'club_demo_sin_posts', 'club_demo_raro', 'club_demo_rechazo', 'club_demo_limite', 'padel_demo_dos'],
    });
    await settle(400);
    clean(app, lang);
    const text = (h) => cardOf(app, h).textContent;
    // You first, under every sort.
    assert.equal(app.main().textContent.indexOf(L.t('peers.read_you')) < app.main().textContent.indexOf('@club_demo_uno'), true);
    const grid = byTestid(app.main(), 'peer-grid')[0];
    assert.equal(grid.childNodes[0].attrs['data-testid'], 'peer-you');

    assert.ok(text('club_demo_uno').includes(L.t('peers.col_followers')));
    assert.ok(text('club_demo_uno').includes(L.t('peers.top_posts')));
    assert.equal(byTestid(cardOf(app, 'club_demo_uno'), 'peer-read').length, 1, 'a plain read');
    assert.ok(text('club_demo_oculto').includes(L.t('peers.hidden_cell')));
    assert.ok(text('club_demo_oculto').includes(L.t('peers.likes_hidden')));
    // No posts in 30 days: said once, no empty bar, no "Top 3" to open.
    assert.equal(text('club_demo_quieto').split(L.t('peers.reason_no_posts')).length, 2, 'the reason once');
    assert.equal(byTestid(cardOf(app, 'club_demo_quieto'), 'peer-mix').length, 0);
    assert.equal(byTestid(cardOf(app, 'club_demo_quieto'), 'peer-details').length, 0);
    assert.ok(text('club_demo_quieto').includes(L.t('common.not_available')));
    // Posts not sent: unknown with the reason, never "0" a week, no plain read.
    const gone = cardOf(app, 'club_demo_sin_posts');
    assert.ok(text('club_demo_sin_posts').includes(L.t('peers.reason_no_media')));
    assert.match(text('club_demo_sin_posts'), /2[,.]100/, 'followers still shown');
    assert.equal(byTestid(gone, 'peer-read').length, 0);
    assert.equal(byTestid(gone, 'peer-mix').length, 0);
    const weekly = all(gone, (n) => n.tagName === 'DD')[1].textContent;
    assert.ok(weekly.includes(L.t('common.not_available')) && !/\b0\b/.test(weekly), weekly);
    // Undated and untyped posts: counted apart, said.
    assert.ok(text('club_demo_raro').includes(L.tn('peers.note_unreadable', 2, { N: 2 })));
    assert.ok(text('club_demo_raro').includes(L.tn('peers.note_untyped', 1, { N: 1 })));
    // A generic code 100: refused with a retry, not "not found".
    assert.ok(text('club_demo_rechazo').includes(L.t('peers.state_refused')));
    assert.equal(byTestid(cardOf(app, 'club_demo_rechazo'), 'peer-retry').length, 1);
    assert.equal(byTestid(cardOf(app, 'club_demo_rechazo'), 'peer-check-name').length, 0);
    assert.ok(text('club_demo_poco').includes(L.tn('peers.reason_few_posts', 2, { N: 2, MIN: 3 })));
    assert.ok(text('personal_demo_x').includes(L.t('peers.state_not_found')));
    assert.ok(text('personal_demo_x').includes(L.t('peers.btn_check_name')));
    assert.ok(text('club_demo_limite').includes(L.t('errors.too_many_requests')));
    assert.ok(text('club_demo_limite').includes(L.t('common.try_again')));
    // The rate limit stopped the queue: the next club says it is not loaded and why, with its buttons.
    assert.ok(text('padel_demo_dos').includes(L.t('peers.state_not_loaded_because', { REASON: L.t('errors.too_many_requests') })), text('padel_demo_dos'));
    assert.equal(byTestid(cardOf(app, 'padel_demo_dos'), 'peer-update').length >= 1, true);
    // Reach, saves and shares are never shown for a club; the note says why.
    assert.ok(app.main().textContent.includes(L.t('peers.not_for_others')));
    assert.ok(app.main().textContent.includes(L.t('peers.period_note')));
    for (const k of ['posts.col_reach', 'posts.col_saves', 'posts.col_shares']) assert.ok(!text('club_demo_uno').includes(L.t(k)), k);

    // Check the name fills in the add field.
    click(byTestid(cardOf(app, 'personal_demo_x'), 'peer-check-name')[0]);
    assert.equal(byTestid(app.main(), 'peer-input')[0].value, 'personal_demo_x');
  });
}

test('a stored club never looked up says "Not loaded yet" (not connected), never a card with only buttons', async () => {
  const local = fakeStorage();
  local.setItem('ops_data_v1', JSON.stringify({ schema: 1, settings: { lang: 'es', onboarded: true, demo: false }, ideas: [], plan: [], lists: { peers: ['club_demo_uno'] } }));
  const app = shell.boot({ hash: '#/peers', only: 'peers', local });
  await settle(120);
  assert.equal(app.ctx.mode, 'none');
  const card = cardOf(app, 'club_demo_uno');
  assert.ok(card.textContent.includes(ES.t('peers.state_not_loaded')));
  const update = byTestid(card, 'peer-update').filter((b) => b.textContent.includes(ES.t('peers.btn_update')));
  assert.ok(update.length && update.every((b) => b.getAttribute('aria-disabled') === 'true'), 'Update says why it cannot run');
  clean(app, 'not connected');
});

test('loading, an expired key, and a refusal after a good load keep the last numbers dimmed', async () => {
  let release;
  const pending = new Promise((r) => { release = r; });
  const app = live({
    peers: ['club_demo_uno', 'club_demo_vencido', 'academia_demo_tres'],
    override: (h, n) => {
      if (h === 'club_demo_uno' && n === 1) return pending.then(() => null);
      if (h === 'club_demo_uno' && n === 3) return Promise.resolve(json(400, { error: { message: '(#4) Application request limit reached', code: 4 } }));
      return null;
    },
  });
  await settle(150);
  const loading = cardOf(app, 'club_demo_uno');
  assert.equal(loading.getAttribute('aria-busy'), 'true');
  assert.ok(loading.textContent.includes(EN.t('peers.loading_club', { USERNAME: 'club_demo_uno' })));
  assert.ok(cardOf(app, 'academia_demo_tres').textContent.includes(EN.t('peers.state_not_loaded')));
  release();
  await settle(300);
  assert.ok(cardOf(app, 'club_demo_vencido').textContent.includes(EN.t('errors.expired_key')));
  assert.ok(cardOf(app, 'academia_demo_tres').textContent.includes(EN.t('peers.state_not_loaded')), 'an expired key stops the queue');

  // club_demo_uno loaded; the next lookup works, the one after is refused: the old numbers stay, dimmed.
  click(byTestid(cardOf(app, 'club_demo_uno'), 'peer-update')[0]);
  await settle(150);
  click(byTestid(cardOf(app, 'club_demo_uno'), 'peer-update')[0]);
  await settle(150);
  const refused = cardOf(app, 'club_demo_uno');
  assert.ok(refused.className.includes('is-refused'));
  assert.ok(refused.textContent.includes(EN.t('errors.too_many_requests')));
  assert.equal(all(refused, (n) => String(n.className).includes('peer-dim')).length, 1);
  assert.ok(refused.textContent.includes(EN.t('peers.col_followers')));
  assert.ok(refused.textContent.includes(EN.t('peers.last_checked', { TIME: { key: 'common.just_now' } })));
  clean(app, 'refused');
});

test('a club no longer found after a good load keeps its old numbers dimmed, with the last-checked line', async () => {
  const app = live({
    peers: ['club_demo_uno'],
    override: (h, n) => (n === 2 ? json(400, { error: { message: 'Invalid user id', code: 110, error_subcode: 2207013 } }) : null),
  });
  await settle(300);
  click(byTestid(cardOf(app, 'club_demo_uno'), 'peer-update')[0]);
  await settle(150);
  const c = cardOf(app, 'club_demo_uno');
  assert.ok(c.className.includes('is-not_found'));
  assert.ok(c.textContent.includes(EN.t('peers.state_not_found')));
  assert.equal(all(c, (n) => String(n.className).includes('peer-dim')).length, 1, 'old numbers dimmed');
  assert.ok(c.textContent.includes(EN.t('peers.col_followers')));
  assert.ok(c.textContent.includes(EN.t('peers.last_checked', { TIME: { key: 'common.just_now' } })));
  assert.equal(byTestid(c, 'peer-read').length, 0, 'no plain read from old numbers');
  clean(app, 'not found after a good load');
});

test('a throw while taking in an answer leaves the club with a retry, never loading, and Update all free', async () => {
  const app = live({ peers: ['club_demo_uno'] });
  await settle(300);
  const errors = [];
  const keep = app.window.console;
  app.window.console = { error: (e) => errors.push(e) };
  app.ctx.actions.loadPeer = () => Promise.resolve(null);
  click(byTestid(cardOf(app, 'club_demo_uno'), 'peer-update')[0]);
  await settle(100);
  app.window.console = keep;
  const c = cardOf(app, 'club_demo_uno');
  assert.ok(c.className.includes('is-refused'), c.className);
  assert.equal(byTestid(c, 'peer-retry').length, 1);
  assert.notEqual(c.getAttribute('aria-busy'), 'true');
  assert.notEqual(byTestid(app.main(), 'peers-update')[0].getAttribute('aria-busy'), 'true');
  assert.ok(errors.length >= 1, 'the throw is logged, not hidden');
});

test('a stopped run stays stopped: no lookups on a later render or visit, the reason shows, and only her action restarts it', async () => {
  const app = live({ peers: ['club_demo_limite', 'club_demo_uno', 'padel_demo_dos'], override: () => null });
  await settle(400);
  assert.deepEqual(app.asked, { club_demo_limite: 1 }, 'the rate limit stopped the run');
  const reason = EN.t('peers.state_not_loaded_because', { REASON: EN.t('errors.too_many_requests') });
  assert.ok(cardOf(app, 'club_demo_uno').textContent.includes(reason));
  go(app, '#/more');
  await settle(50);
  go(app, '#/peers');
  await settle(300);
  assert.deepEqual(app.asked, { club_demo_limite: 1 }, 'no new business_discovery request after a render');
  assert.ok(cardOf(app, 'padel_demo_dos').textContent.includes(reason));
  click(byTestid(cardOf(app, 'club_demo_uno'), 'peer-update')[0]);
  await settle(200);
  assert.equal(app.asked.club_demo_uno, 1, 'her Update runs it');
  assert.ok(cardOf(app, 'club_demo_uno').textContent.includes(EN.t('peers.col_followers')));
  click(byTestid(app.main(), 'peers-update')[0]);
  await settle(400);
  assert.equal(app.asked.club_demo_limite, 2, 'Update all asks again');
});

test('removing a club while its lookup runs writes nothing back; added again, the new answer wins', async () => {
  let first;
  const app = live({
    peers: ['club_demo_uno'],
    override: (h, n) => { if (n === 1) { first = held(app.window, h, 1111); return first.response; } return null; },
  });
  await settle(100);
  assert.equal(cardOf(app, 'club_demo_uno').getAttribute('aria-busy'), 'true');
  click(byTestid(cardOf(app, 'club_demo_uno'), 'peer-remove')[0]);
  click(byTestid(app.document.body, 'confirm-ok')[0]);
  await settle(20);
  assert.equal(cardOf(app, 'club_demo_uno'), undefined);
  // Added again while the old lookup is still out: the add waits its turn (one at a time).
  byTestid(app.main(), 'peer-input')[0].value = 'club_demo_uno';
  (byTestid(app.main(), 'peer-form')[0].listeners.submit || []).forEach((fn) => fn({ preventDefault() {} }));
  await settle(50);
  assert.equal(app.asked.club_demo_uno, 1, 'the add has not started: one lookup at a time');
  first.release();
  await settle(300);
  assert.equal(app.asked.club_demo_uno, 2);
  assert.equal(app.stats.maxFlight, 1);
  const c = cardOf(app, 'club_demo_uno');
  assert.ok(c.textContent.includes('4,200') && !c.textContent.includes('1,111'), c.textContent);
  assert.deepEqual(JSON.parse(app.local.getItem('ops_data_v1')).lists.peers, ['club_demo_uno']);
});

test('a removed club stays removed when its held answer arrives', async () => {
  let first;
  const app = live({ peers: ['club_demo_uno', 'padel_demo_dos'], override: (h, n) => { if (h === 'club_demo_uno' && n === 1) { first = held(app.window, h, 1111); return first.response; } return null; } });
  await settle(100);
  click(byTestid(cardOf(app, 'club_demo_uno'), 'peer-remove')[0]);
  click(byTestid(app.document.body, 'confirm-ok')[0]);
  first.release();
  await settle(300);
  assert.equal(cardOf(app, 'club_demo_uno'), undefined);
  assert.deepEqual(JSON.parse(app.local.getItem('ops_data_v1')).lists.peers, ['padel_demo_dos']);
  assert.ok(!app.main().textContent.includes('@club_demo_uno'));
});

test('a row\'s Update during the run does not look the club up twice, and lookups stay one at a time', async () => {
  let first;
  const app = live({
    peers: ['club_demo_uno', 'padel_demo_dos', 'academia_demo_tres'],
    override: (h, n) => { if (h === 'club_demo_uno' && n === 1) { first = held(app.window, h, 1111); return first.response; } return null; },
  });
  await settle(100);
  const waiting = cardOf(app, 'padel_demo_dos');
  const upd = byTestid(waiting, 'peer-update')[0];
  assert.equal(upd.getAttribute('aria-busy'), 'true', 'already waiting its turn');
  click(upd);
  click(byTestid(app.main(), 'peers-update')[0]);
  await settle(50);
  first.release();
  await settle(400);
  assert.deepEqual(app.asked, { club_demo_uno: 1, padel_demo_dos: 1, academia_demo_tres: 1 });
  assert.equal(app.stats.maxFlight, 1);
});

test('an answer that arrives after a reset (mode or account change) is dropped', async () => {
  let first;
  const app = live({ peers: ['club_demo_uno'], override: (h, n) => { if (n === 1) { first = held(app.window, h, 1111); return first.response; } return null; } });
  await settle(100);
  app.window.OPS.screens.peers.reset();
  go(app, '#/more');
  await settle(20);
  go(app, '#/peers');
  await settle(300);
  assert.equal(app.asked.club_demo_uno, 2, 'the new session looks it up itself');
  first.release();
  await settle(100);
  const c = cardOf(app, 'club_demo_uno');
  assert.ok(c.textContent.includes('4,200') && !c.textContent.includes('1,111'), c.textContent);
});

test('her own numbers from an earlier load: counted as of that load, dimmed, dated, and no club is compared', async () => {
  const first = live({ peers: ['club_demo_uno'] });
  await settle(400);
  assert.equal(byTestid(cardOf(first, 'club_demo_uno'), 'peer-read').length, 1, 'fresh: compared');
  // Next start: her account does not answer (offline), the clubs do.
  const app = live({ local: first.local, own: () => Promise.reject(new TypeError('Failed to fetch')) });
  await settle(400);
  const you = byTestid(app.main(), 'peer-you')[0];
  assert.ok(you.textContent.includes(EN.t('peers.own_as_of', { DATE: '' }).split(':')[0]), you.textContent);
  assert.equal(all(you, (n) => String(n.className).includes('peer-dim')).length, 1, 'dimmed');
  assert.ok(you.textContent.includes(EN.t('peers.col_followers')));
  const club = cardOf(app, 'club_demo_uno');
  assert.ok(club.textContent.includes(EN.t('peers.col_followers')), 'the club itself loaded');
  assert.equal(byTestid(club, 'peer-read').length, 0, 'no club gets a plain read');
  const period = byTestid(app.main(), 'peers-period')[0].textContent;
  assert.ok(period.startsWith(EN.t('peers.period_note_stale', { DATE: 'X' }).split('X')[0]), period);
  clean(app, 'stale own row');
});

test('the add form: a generic code 100 is not "not found" and nothing is added', async () => {
  const app = live({ peers: [] });
  await settle(200);
  byTestid(app.main(), 'peer-input')[0].value = 'club_demo_rechazo';
  (byTestid(app.main(), 'peer-form')[0].listeners.submit || []).forEach((fn) => fn({ preventDefault() {} }));
  await settle(100);
  const form = byTestid(app.main(), 'peer-form')[0];
  assert.ok(form.textContent.includes(EN.t('errors.unknown')), form.textContent);
  assert.ok(!form.textContent.includes(EN.t('errors.account_not_found', { USERNAME: 'club_demo_rechazo' })));
  assert.equal(byTestid(app.main(), 'peer-card').length, 0);
});

test('stored clubs are lower case, without repeats and at most 12, and no more than 12 are looked up', async () => {
  const storage = require('../js/core/storage.js');
  assert.equal(storage.MAX_PEERS, 12);
  const many = ['Club_Demo_Uno', 'club_demo_uno', 'CLUB_DEMO_UNO'].concat(Array.from({ length: 15 }, (_, i) => 'club_demo_n' + i), ['bad name', 'greystar']);
  const clean2 = storage.sanitize({ settings: {}, ideas: [], plan: [], lists: { peers: many } }).data.lists.peers;
  assert.equal(clean2.length, 12);
  assert.equal(clean2[0], 'club_demo_uno');
  assert.equal(new Set(clean2).size, 12);
  assert.ok(clean2.every((p) => p === p.toLowerCase()));
  const app = live({ peers: many, override: () => null });
  await settle(600);
  assert.equal(Object.values(app.asked).reduce((a, b) => a + b, 0), 12);
  assert.equal(byTestid(app.main(), 'peer-card').length, 12);
});

test('cards: the sort select reorders the clubs, you stay first, and the order is announced', async () => {
  const app = live({ peers: ['club_demo_uno', 'padel_demo_dos', 'academia_demo_tres'] });
  await settle(400);
  const order = () => byTestid(app.main(), 'peer-grid')[0].childNodes.map((c) => c.attrs['data-testid'] === 'peer-you' ? 'you' : all(c, (n) => n.tagName === 'H3')[0].textContent);
  assert.deepEqual(order(), ['you', '@padel_demo_dos', '@club_demo_uno', '@academia_demo_tres']);
  const sel = byTestid(app.main(), 'peer-sort-select')[0];
  sel.value = 'per100';
  (sel.listeners.change || []).forEach((fn) => fn({}));
  assert.equal(order()[0], 'you');
  assert.equal(byTestid(app.main(), 'peers-live')[0].textContent, EN.t('peers.sorted_by', { COLUMN: EN.t('peers.col_per_100_followers') }));
});

test('1100 px and up: a table, one aria-sort, sortable by keyboard, rows that open, the mix detail by arrow keys', async () => {
  const app = live({ hash: '#/more', peers: ['club_demo_uno', 'padel_demo_dos', 'academia_demo_tres', 'club_demo_oculto'] });
  await settle(100);
  app.window.matchMedia = (q) => ({ matches: q === '(min-width: 1100px)', addEventListener() {}, addListener() {} });
  app.window.location.hash = '#/peers';
  app.fire('hashchange');
  await settle(400);
  const tableEl = byTestid(app.main(), 'peer-table')[0];
  assert.ok(tableEl, 'a table');
  assert.equal(byTestid(app.main(), 'peer-grid').length, 0, 'no cards');
  const sorted = () => all(tableEl, (n) => n.tagName === 'TH' && 'aria-sort' in n.attrs);
  assert.equal(sorted().length, 1);
  const groups = () => byTestid(app.main(), 'peer-table')[0].childNodes.filter((n) => n.tagName === 'TBODY');
  const names = () => groups().map((g) => g.attrs['data-testid'] === 'peer-you' ? 'you' : all(g, (n) => n.tagName === 'TH')[0].textContent);
  assert.deepEqual(names(), ['you', '@padel_demo_dos', '@club_demo_uno', '@club_demo_oculto', '@academia_demo_tres'], 'followers, highest first');

  // A header button (a real <button>: Enter and Space work) sorts; you stay first.
  click(byTestid(app.main(), 'peer-sort').find((b) => b.attrs['data-key'] === 'sort:per100'));
  const t2 = byTestid(app.main(), 'peer-table')[0];
  const on = all(t2, (n) => n.tagName === 'TH' && 'aria-sort' in n.attrs);
  assert.equal(on.length, 1);
  assert.ok(on[0].textContent.includes(EN.t('peers.col_per_100_followers')));
  assert.equal(names()[0], 'you');
  assert.equal(names()[names().length - 1], '@club_demo_oculto', 'hidden likes: no number, last');

  // The expand button opens the row in place.
  const g1 = groups()[1];
  const btn = byTestid(g1, 'peer-expand')[0];
  const detail = g1.childNodes.find((n) => String(n.className).includes('peer-detail-row'));
  assert.equal(btn.getAttribute('aria-expanded'), 'false');
  assert.ok(detail.hasAttribute('hidden'));
  assert.equal(btn.getAttribute('aria-controls'), detail.getAttribute('id'));
  click(btn);
  assert.equal(btn.getAttribute('aria-expanded'), 'true');
  assert.ok(!detail.hidden);
  assert.equal(byTestid(detail, 'peer-post').length, 3, 'top three posts');
  assert.ok(byTestid(detail, 'peer-make-like')[0].getAttribute('href').startsWith('#/create/ideas?format='));

  // The mix bar: the shared chart marks (ui.chartMarks), one tab stop on its first segment; arrow
  // keys move along the segments and the shared tooltip follows.
  const bar = byTestid(g1, 'peer-mix')[0];
  assert.equal(bar.getAttribute('role'), 'group');
  assert.ok(bar.getAttribute('aria-label').includes(EN.tn('peers.mix_reels', 5, { N: 5 })));
  const segs = all(bar, (n) => String(n.className).includes('mix-seg'));
  assert.deepEqual(segs.map((n) => n.getAttribute('tabindex')), ['0', '-1', '-1']);
  assert.ok(segs.every((n) => n.getAttribute('role') === 'img'));
  (bar.listeners.focusin || []).forEach((fn) => fn({ target: segs[0] }));
  const tip = all(app.document.body, (n) => n.attrs.id === 'chart-tip')[0];
  assert.equal(tip.getAttribute('aria-hidden'), 'true');
  assert.ok(tip.textContent.includes(EN.t('peers.mix_tip', { TYPE: EN.t('common.type_reels_plural'), N: 5, TOTAL: 15, PCT: 33 })), tip.textContent);
  assert.equal(segs[0].getAttribute('aria-label'), all(g1, (n) => n.tagName === 'TH')[0].textContent + ': ' + EN.t('peers.mix_tip', { TYPE: EN.t('common.type_reels_plural'), N: 5, TOTAL: 15, PCT: 33 }), 'each segment is named with the tooltip text');
  (bar.listeners.keydown || []).forEach((fn) => fn({ key: 'ArrowRight', target: segs[0], preventDefault() {} }));
  // The type opens the line: capitalised even where the shared word is lower case.
  assert.ok(tip.textContent.includes(EN.t('peers.mix_tip', { TYPE: 'Carousels', N: 5, TOTAL: 15, PCT: 33 })), tip.textContent);
  (bar.listeners.focusout || []).forEach((fn) => fn({ target: segs[1], relatedTarget: null }));
  assert.equal(tip.hidden, true);
  assert.equal(all(app.document.body, (n) => String(n.className).includes('peer-tip')).length, 0, 'no screen-only tooltip');
  clean(app, 'table');
});

test('mix legend and tooltip count 1 in the singular, in both languages', () => {
  assert.equal(EN.tn('peers.mix_reels', 1, { N: 1 }), '1 Reel');
  assert.equal(ES.tn('peers.mix_photos', 1, { N: 1 }), '1 foto');
  assert.equal(ES.tn('peers.mix_carousels', 2, { N: 2 }), '2 carruseles');
  assert.equal(EN.tn('peers.mix_tip', 1, { TYPE: 'Reels', N: 1, TOTAL: 1, PCT: 100 }), 'Reels: 1 of 1 post (100%)');
  assert.equal(ES.tn('peers.mix_tip', 4, { TYPE: 'fotos', N: 1, TOTAL: 4, PCT: 25 }), 'fotos: 1 de 4 publicaciones (25%)');
});

// ---------- stored by older versions ----------

test('clubs stored by v1.0 (a list of names) and by the first version (competitors) still load, and nothing new is stored', async () => {
  const app = live({ peers: ['club_demo_uno', 'academia_demo_tres'] });
  await settle(400);
  assert.ok(cardOf(app, 'club_demo_uno').textContent.includes(EN.t('peers.col_followers')));
  const saved = JSON.parse(app.local.getItem('ops_data_v1'));
  assert.deepEqual(saved.lists.peers, ['club_demo_uno', 'academia_demo_tres'], 'still names only');
  const dump = [...app.local.map.values(), ...app.session.map.values()].join('\n');
  assert.doesNotMatch(dump, /business_discovery|instagram\.com\/p\/club_demo_uno|followers_count":4200/, 'no club numbers in storage');

  const local = fakeStorage();
  // The second handle is one of storage.js's LEGACY_PEERS: the first version's leftovers are dropped on load.
  local.setItem('igc_state_v1', JSON.stringify({ token: FAKE_TOKEN, igid: shell.IGID, lang: 'en', competitors: ['club_demo_uno', 'greystar'] }));
  const old = shell.boot({ hash: '#/peers', only: 'peers', local, fetch: (w) => w.OPS.demo.createDemoFetch({ kit: w.OPS_KIT, now: Date.now() }) });
  await settle(400);
  assert.deepEqual(byTestid(old.main(), 'peer-card').map((c) => all(c, (n) => n.tagName === 'H3')[0].textContent), ['@club_demo_uno']);
  assert.ok(cardOf(old, 'club_demo_uno').textContent.includes(EN.t('peers.col_followers')));
});

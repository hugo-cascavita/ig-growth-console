const test = require('node:test');
const assert = require('node:assert/strict');
const demo = require('../js/demo.js');
const { createApi } = require('../js/api.js');
const analysis = require('../js/core/analysis.js');
const replies = require('../js/core/replies.js');
const { kit, NOW, DAY } = require('./helpers.js');

function demoApi(now) {
  return createApi({ fetch: demo.createDemoFetch({ kit, now }), token: demo.TOKEN, igid: demo.IGID, now: () => now });
}

async function home(now) {
  const api = demoApi(now);
  const profile = await api.loadProfile();
  const { media } = await api.loadMedia(60);
  const list = analysis.normalize(media, profile.followers_count, kit);
  return { api, profile, media, list, result: analysis.whatToDo(list, { followers: profile.followers_count, now, kit }) };
}

test('demo through normalize() + whatToDo(): 1 keep, 1 stop, 3 pulling, torneos not enough', async () => {
  const { profile, media, result } = await home(NOW);
  assert.equal(profile.username, 'club.padel.demo');
  assert.equal(profile.followers_count, 2340);
  assert.equal(media.length, 60);
  assert.equal(result.status, 'ok');
  assert.equal(result.n, 58, 'the two posts under 48 hours are left out');
  assert.deepEqual(result.keep.map((f) => [f.dimension, f.value]), [['pillar', 'aprende']]);
  assert.deepEqual(result.stop.map((f) => [f.dimension, f.value]), [['pillar', 'reserva']]);
  assert.equal(result.pulling.length, 3);
  assert.ok(result.pulling.every((p) => p.media.pillar === 'comunidad' && p.media.format === 'reel' && p.per100 >= 150));
  assert.ok(result.unclear.some((f) => f.value === 'torneos' && f.stringKey === 'home.unclear_item'));
});

test('the planted patterns hold whatever weekday the demo is opened on', async () => {
  for (let d = 0; d < 7; d++) {
    const { result } = await home(NOW + d * DAY + d * 3600000);
    assert.equal(result.keep.length, 1, 'day ' + d);
    assert.equal(result.stop.length, 1, 'day ' + d);
    assert.equal(result.pulling.length, 3, 'day ' + d);
  }
});

test('deterministic: a fresh responder gives the same numbers; dates move with now', async () => {
  const a = await home(NOW);
  const b = await home(NOW);
  assert.deepEqual(a.media, b.media);
  const later = await home(NOW + 28 * DAY);
  assert.equal(new Date(later.media[5].timestamp) - new Date(a.media[5].timestamp), 28 * DAY);
});

test('every comment gets the expected reply intent; spam gets no reply', async () => {
  const { api, media } = await home(NOW);
  const { pending, answered } = await api.loadComments(media.slice(0, 5), demo.USERNAME);
  assert.equal(answered, 1);
  const compiled = replies.compile(kit.replies);
  const intentOf = (text) => replies.suggestReply(text, { compiled, rotation: {} });
  const expected = {
    '¿Cuánto cuesta la cancha?': 'price_court', 'How much for one hour of court time?': 'price_court', 'gracias, cuánto cuesta?': 'price_court',
    '¿Cómo reservo para el sábado?': 'booking', 'Can I book a court through the app?': 'booking', '¿Tienen clases para niños de 8 años?': 'kids_academy',
    'Do you have lessons for adults?': 'classes_adults', '¿Cuándo es el próximo torneo?': 'tournaments', 'What time do you open on Sunday?': 'hours',
    '¿Dónde quedan? ¿Hay parqueo?': 'location_parking', 'Free followers here, check my profile': 'spam_offensive', '¡Gracias, la pasamos increíble!': 'thanks',
    'Is it hard to learn?': 'beginner',
  };
  assert.deepEqual(pending.map((c) => c.text).sort(), Object.keys(expected).sort());
  for (const [text, id] of Object.entries(expected)) assert.equal(intentOf(text).intentId, id, text);
  assert.equal(intentOf('Free followers here, check my profile').text, null);
  assert.equal(intentOf('How much for one hour of court time?').lang, 'en');
  // replies.json 1.5: a beginner question, not the generic question fallback.
  assert.equal(intentOf('Is it hard to learn?').text, kit.replies.intents.find((i) => i.id === 'beginner').replies[0].en);
});

test('account insights, audience and online peaks look like a padel club in Broward', async () => {
  const api = demoApi(NOW);
  const byType = await api.loadReachByFollowType(28);
  assert.equal(Math.round(analysis.nonFollowerShare(byType)), 60);
  const demo1 = await api.loadDemographics();
  assert.equal(demo1.city[0].k, 'Miramar, Florida');
  assert.deepEqual(demo1.age.slice(0, 2).map((x) => x.k), ['25-34', '35-44']);
  const online = await api.loadOnline();
  const sum = Array(24).fill(0);
  online.forEach((d) => Object.keys(d.value).forEach((h) => { sum[h] += d.value[h]; }));
  const ranked = sum.map((v, h) => [v, h]).sort((x, y) => y[0] - x[0]).slice(0, 4).map((x) => x[1]);
  assert.ok(ranked.every((h) => (h >= 7 && h <= 9) || (h >= 18 && h <= 21)), String(ranked));
  const series = await api.loadSeries(28);
  assert.ok(series.followers.values.length >= 27 && !series.followers.error);
});

test('fake handles only: no real peers, no leftovers from the old apartment demo', async () => {
  const api = demoApi(NOW);
  const { media } = await api.loadMedia(60);
  const dump = JSON.stringify([
    media, await api.loadComments(media.slice(0, 5), demo.USERNAME), await api.loadTagged(),
    await Promise.all(demo.PEERS.map((p) => api.loadPeer(p))), await api.lookupHashtag('padel'), await api.findAccounts(),
  ]);
  const usernames = [...dump.matchAll(/"username":"([^"]+)"/g)].map((m) => m[1].toLowerCase());
  for (const a of kit.peers.accounts) {
    const handle = a.handle.toLowerCase();
    assert.ok(!usernames.includes(handle) && !dump.toLowerCase().includes('@' + handle), a.handle);
  }
  assert.ok(!/treevita|apartment|greystar|multifamily/i.test(dump));
  assert.ok(!/\{\{[A-Z0-9_]+\}\}/.test(dump), 'demo captions have no blanks');
  assert.deepEqual((await api.loadTagged()).map((t) => t.username), ['jugador_demo_1', 'jugadora_demo_2']);
  assert.deepEqual(demo.PEERS, ['club_demo_uno', 'padel_demo_dos', 'academia_demo_tres']);
});

test('demo is seeded per request: the same request twice gives the same body, in any order', async () => {
  const fetch = demo.createDemoFetch({ kit, now: NOW });
  const url = 'https://graph.facebook.com/v26.0/' + demo.IGID + '/insights?metric=reach,saves&metric_type=total_value&period=day&since=1764000000&until=1766419199';
  const first = await (await fetch(url)).json();
  await fetch('https://graph.facebook.com/v26.0/' + demo.IGID + '/insights?metric=online_followers&period=lifetime');
  const again = await (await fetch(url)).json();
  assert.deepEqual(again, first);
  const other = demo.createDemoFetch({ kit, now: NOW + 3600000 });
  assert.deepEqual(await (await other(url)).json(), first, 'a reload later the same day');
});

test('switching the period 28 -> 7 -> 28 gives identical totals', async () => {
  const api = demoApi(NOW);
  const a = await api.loadTotals(28);
  const week = await api.loadTotals(7);
  const b = await api.loadTotals(28);
  assert.deepEqual(b, a);
  assert.ok(week.totals.reach < a.totals.reach);
  assert.deepEqual(await demoApi(NOW + 2 * 3600000).loadTotals(28), a, 'and after a reload');
});

test('follower_count is new followers per day and adds up to follows_and_unfollows for 7, 28 and 90 days', async () => {
  const api = demoApi(NOW);
  for (const range of [7, 28, 90]) {
    const series = await api.loadSeries(range);
    const totals = await api.loadTotals(range);
    assert.equal(series.followers.values.length, range, 'one value per day, ' + range);
    assert.ok(series.followers.values.every((x) => x.v >= 0 && x.v < 20), 'daily new followers, not a running total');
    const sum = series.followers.values.reduce((a, x) => a + x.v, 0);
    assert.equal(sum, totals.totals.follows_and_unfollows, 'range ' + range);
    const reach = series.reach.values.reduce((a, x) => a + x.v, 0);
    assert.equal(reach, totals.totals.reach, 'reach, range ' + range);
  }
});

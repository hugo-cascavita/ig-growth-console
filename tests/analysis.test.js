const test = require('node:test');
const assert = require('node:assert/strict');
const analysis = require('../js/core/analysis.js');
const { kit, media, NOW, DAY } = require('./helpers.js');

const opts = { followers: 1000, now: NOW, kit };

// Rates vary a little so medians are not all ties. Spread over many slots and formats.
function normal(n, extra = {}) {
  return Array.from({ length: n }, (_, i) => media({ rate: 2.8 + (i % 5) * 0.1, ageDays: 3 + i, pillar: 'club', format: ['carousel', 'post'][i % 2], ...extra }));
}

test('fixture: planted keep, stop, pulling and not-enough groups', () => {
  const list = [
    ...Array.from({ length: 6 }, (_, i) => media({ pillar: 'aprende', format: 'reel', rate: 6 + i * 0.1, ageDays: 4 + i * 3 })),
    ...Array.from({ length: 9 }, (_, i) => media({ pillar: 'reserva', format: 'post', rate: i === 0 ? 3.3 : 1.4, reach: 800, ageDays: 5 + i * 3 })),
    ...Array.from({ length: 3 }, (_, i) => media({ pillar: 'comunidad', format: 'reel', rate: 3.2, reach: 2500, ageDays: 6 + i * 3 })),
    ...Array.from({ length: 3 }, (_, i) => media({ pillar: 'torneos', format: 'carousel', rate: 3, ageDays: 7 + i * 3 })),
    ...normal(14),
  ];
  const r = analysis.whatToDo(list, opts);
  assert.equal(r.status, 'ok');
  assert.ok(r.keep.some((f) => f.dimension === 'pillar' && f.value === 'aprende'));
  assert.ok(r.stop.some((f) => f.dimension === 'pillar' && f.value === 'reserva'));
  const keep = r.keep.find((f) => f.value === 'aprende');
  assert.equal(keep.stringKey, 'home.keep_item_theme');
  assert.deepEqual(keep.vars.THEME, { key: 'create.themes.aprende.label' });
  assert.equal(r.stop.find((f) => f.value === 'reserva').stringKey, 'home.stop_item_theme');
  assert.ok(r.unclear.some((f) => f.value === 'torneos' && f.stringKey === 'home.unclear_item' && f.vars.N === 3 && f.vars.THING.key === 'create.themes.torneos.label'));
  assert.equal(r.pulling.length, 3);
  assert.ok(r.pulling.every((p) => p.reason && p.reason.key.startsWith('home.pull_reason_')));
  assert.ok(r.keep.length <= 3 && r.stop.length <= 2);
});

test('11 eligible posts -> too_few, with the count', () => {
  const list = normal(11).concat([media({ ageDays: 1 }), media({ ageDays: 100 }), media({ reach: 0 })]);
  const r = analysis.whatToDo(list, opts);
  assert.equal(r.status, 'too_few');
  assert.equal(r.n, 11);
  assert.deepEqual(r.notes.status, { key: 'home.not_enough_posts', vars: { N: 11, MIN: 12 } });
  assert.deepEqual(r.keep, []);
});

test('a low group of 7 is not "stop"; at 8 it is', () => {
  const low = (n) => Array.from({ length: n }, (_, i) => media({ pillar: 'reserva', rate: 1.2, ageDays: 3 + i }));
  const seven = analysis.whatToDo(normal(20).concat(low(7)), opts);
  assert.equal(seven.stop.length, 0);
  assert.ok(seven.unclear.some((f) => f.value === 'reserva'));
  const eight = analysis.whatToDo(normal(20).concat(low(8)), opts);
  assert.ok(eight.stop.some((f) => f.value === 'reserva'));
});

test('one huge outlier does not create a "keep"', () => {
  const list = normal(20).concat([
    media({ pillar: 'aprende', rate: 60, ageDays: 4 }),
    ...Array.from({ length: 4 }, (_, i) => media({ pillar: 'aprende', rate: 2.9, ageDays: 5 + i })),
  ]);
  const r = analysis.whatToDo(list, opts);
  assert.ok(!r.keep.some((f) => f.value === 'aprende'));
});

test('stop notes say how many posts are still needed', () => {
  const spread = normal(12).map((m, i) => {
    const d = new Date(NOW - (3 + i) * DAY);
    d.setHours([8, 13, 19, 23][i % 4]);
    return { ...m, ts: d.getTime(), format: ['reel', 'carousel', 'post', 'story'][i % 4] };
  });
  const r = analysis.whatToDo(spread, opts);
  assert.equal(r.stop.length, 0);
  assert.equal(r.notes.stop.key, 'home.stop_not_enough');
  assert.equal(r.notes.stop.vars.N, 5);
  assert.equal(r.notes.keep.key, 'posts.insight_no_difference');
});

test('hashtag-count stop only for posts with many tags; the format keep names the format', () => {
  const low = (n, tags) => Array.from({ length: n }, (_, i) => media({ pillar: 'club', rate: 1.2, ageDays: 3 + i, tags }));
  const many = Array.from({ length: 7 }, (_, i) => '#t' + i);
  const r1 = analysis.whatToDo(normal(20, { tags: ['#a', '#b'] }).concat(low(9, many)), opts);
  const f = r1.stop.find((x) => x.dimension === 'hashtag_count');
  assert.equal(f.value, 'many');
  assert.equal(f.stringKey, 'home.stop_item_hashtags');
  assert.deepEqual(f.vars.COUNT_RANGE, { key: 'home.tags_many' });
  const r2 = analysis.whatToDo(normal(20, { tags: ['#a', '#b'] }).concat(low(9, [])), opts);
  assert.ok(!r2.stop.some((x) => x.dimension === 'hashtag_count'));
  const reels = Array.from({ length: 6 }, (_, i) => media({ format: 'reel', pillar: 'club', rate: 7 + i * 0.1, ageDays: 3 + i }));
  const res = analysis.whatToDo(normal(14).concat(reels), opts);
  const k = res.keep.find((x) => x.dimension === 'format');
  assert.equal(k.stringKey, 'home.keep_item_format');
  // M2: "your average" is the one average of all these posts, not of the other group.
  assert.deepEqual(k.vars, { FORMAT: { key: 'create.formats.reel.label' }, RATE: k.groupRate, OTHER_RATE: res.baseline.rate });
});

test('unclear hashtag groups use the _thing names; one post short uses stop_not_enough_one', () => {
  const few = Array.from({ length: 3 }, (_, i) => media({ pillar: 'club', ageDays: 3 + i, tags: [] }));
  const r = analysis.whatToDo(normal(14).concat(few), opts);
  const f = r.unclear.find((x) => x.dimension === 'hashtag_count' && x.value === 'none');
  assert.deepEqual(f.vars, { THING: { key: 'home.tags_none_thing' }, N: 3 });
  const seven = Array.from({ length: 7 }, (_, i) => media({ pillar: 'club', format: 'reel', ageDays: 3 + i }));
  const rest = Array.from({ length: 6 }, (_, i) => media({ pillar: 'club', format: 'post', ageDays: 3 + i }));
  const spread = seven.concat(rest).map((m, i) => {
    const d = new Date(NOW - (3 + i) * DAY);
    d.setHours([8, 13, 19, 23][i % 4]);
    return { ...m, ts: d.getTime(), tags: i % 2 ? [] : ['#a'] };
  });
  assert.deepEqual(analysis.whatToDo(spread, opts).notes.stop, { key: 'home.stop_not_enough_one' });
});

test('pulling skips tiny-reach posts with a high rate', () => {
  const list = normal(14, { reach: 1000 }).concat([media({ rate: 40, reach: 100, ageDays: 3 })]);
  const r = analysis.whatToDo(list, opts);
  assert.ok(!r.pulling.some((p) => p.media.reach === 100));
});

test('normalize: format, rate, pillar from hashtag set, link and keywords', () => {
  const raw = [
    { id: '1', caption: 'Tip #MiramarFL #PadelTips', media_type: 'VIDEO', media_product_type: 'REELS', timestamp: new Date(NOW - 5 * DAY).toISOString(), ins: { reach: 200, saved: 6, shares: 4 } },
    { id: '2', caption: 'sin hashtags', media_type: 'IMAGE', media_product_type: 'FEED', timestamp: new Date(NOW).toISOString(), like_count: 3, ins: {} },
    { id: '3', caption: 'Linked #padeltips', media_type: 'CAROUSEL_ALBUM', timestamp: new Date(NOW).toISOString(), ins: { reach: 10 } },
  ];
  const n = analysis.normalize(raw, 1000, kit, { 3: { ideaId: 'i', templateId: 't', hookType: 'myth', pillar: 'torneos' } });
  assert.equal(n[0].format, 'reel');
  assert.equal(n[0].pillar, 'aprende');
  assert.equal(analysis.rate(n[0]), 5);
  assert.equal(analysis.per100Followers(n[0], 1000), 20);
  assert.equal(n[1].pillar, null);
  assert.equal(n[1].likes, 3);
  assert.equal(n[1].reach, null);
  assert.equal(n[2].pillar, 'torneos');
  assert.deepEqual(n[2].link, { ideaId: 'i', templateId: 't', hookType: 'myth' });

  const withKeywords = JSON.parse(JSON.stringify(kit));
  withKeywords.pillars.pillars.find((p) => p.id === 'clases').keywords = { es: ['clase', 'clínica'], en: ['lesson'] };
  const classify = analysis.pillarClassifier(withKeywords);
  assert.equal(classify('Nueva clínica los sábados', []), 'clases');
  assert.equal(classify('Book a LESSON today', []), 'clases');
  assert.equal(classify('clases', []), null, 'whole words only');
});

test('hook_type groups only come from linked posts', () => {
  const linked = Array.from({ length: 6 }, (_, i) => media({ rate: 7, ageDays: 3 + i, link: { ideaId: 'x', templateId: 't', hookType: 'myth' } }));
  const r = analysis.whatToDo(normal(14).concat(linked), opts);
  const f = r.keep.find((x) => x.dimension === 'hook_type');
  assert.equal(f.value, 'myth');
  assert.equal(f.stringKey, 'home.keep_item_hook');
  assert.equal(f.vars.HOOK_TYPE.es, kit.pillars.hook_types.find((h) => h.id === 'myth').name.es);
});

test('nonFollowerShare, slotStats, ownHashtagStats, summarizeAccount', () => {
  assert.equal(analysis.nonFollowerShare({ follower: 40, non_follower: 60 }), 60);
  assert.equal(analysis.nonFollowerShare({ follower: 0, non_follower: 0 }), null);
  const m = media({ ts: new Date(2026, 10, 30, 19, 10).getTime(), tags: ['#a', '#b'] });
  const g = analysis.slotStats([m, media({ ts: m.ts, tags: ['#a'] })]);
  assert.equal(g[1][19].n, 2);
  assert.deepEqual(analysis.ownHashtagStats([m, media({ tags: ['#a'] })]).map((x) => x.tag), ['#a']);
  const s = analysis.summarizeAccount({ username: 'peer', followers_count: 100 }, [
    { id: 'a', like_count: 10, comments_count: 2, media_type: 'IMAGE', timestamp: new Date(NOW - DAY).toISOString(), caption: 'x' },
    { id: 'b', like_count: 1, comments_count: 0, media_type: 'VIDEO', media_product_type: 'REELS', timestamp: new Date(NOW - 40 * DAY).toISOString() },
  ], NOW);
  assert.equal(s.posts30, 1);
  assert.equal(s.top[0].id, 'a');
  assert.equal(s.top[0].eng, 12);
  assert.equal(analysis.slotOf(new Date(2026, 11, 5, 23).getTime()), 'weekend_night');
});

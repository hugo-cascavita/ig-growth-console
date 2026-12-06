const test = require('node:test');
const assert = require('node:assert/strict');
const { assembleScript, buildHashtags, bestTimeText, toText, fullCaption } = require('../js/core/script.js');
const analysis = require('../js/core/analysis.js');
const { kit, i18n, media, NOW, DAY } = require('./helpers.js');

const reel = kit.reels.find((t) => t.id === 'aprende_tip_bandeja');
const hook = kit.hooks.find((h) => h.pillar === 'aprende' && h.formats.includes('reel'));
const setOf = (id) => kit.hashtags.sets.find((s) => s.id === id).tags;
const localTags = kit.hashtags.sets.filter((s) => s.type === 'local').flatMap((s) => s.tags);

function postsWithBest() {
  const thu19 = (k) => { const d = new Date(NOW - k * 7 * DAY); d.setHours(19, 5); return media({ ts: d.getTime(), reach: 5000 }); };
  return [thu19(1), thu19(2), thu19(3), media({ reach: 100 })];
}
const bestTime = (posts, online) => {
  const bt = analysis.bestTime(posts, online);
  return bt && { dayKey: bt.dayKey, time: bt.time, source: bt.source };
};

test('Reel script: hook, beats, 5 hashtags (2 local, 2 padel, 1 theme) and a best time', () => {
  const bt = bestTime(postsWithBest(), null);
  assert.deepEqual(bt, { dayKey: 'thursday', time: '19:00', source: 'posts' });
  const s = assembleScript({ kind: 'reel', template: reel, hook, lang: 'es', kit, ctx: { bestTime: bt } });
  assert.deepEqual(s.hook, hook.text);
  assert.equal(s.beats.length, reel.beats.length);
  assert.equal(s.hashtags.length, 5);
  assert.equal(s.hashtags.filter((t) => localTags.includes(t)).length, 2);
  assert.equal(s.hashtags.filter((t) => setOf('padel_general_es').includes(t)).length, 2);
  assert.equal(s.hashtags.filter((t) => setOf('pillar_aprende').includes(t)).length, 1);
  assert.deepEqual(s.bestTime, bt);
  assert.deepEqual(s.length, { key: 'create.length_seconds', n: reel.length_seconds });
  const cap = kit.captions.templates.find((c) => c.id === reel.caption_template_id);
  assert.equal(s.caption, cap.body.es);
  assert.ok(fullCaption(s).endsWith(s.hashtags.join(' ')));
  const text = toText(s, i18n('es'));
  assert.ok(text.includes('Gancho') && text.includes(hook.text.es));
  // M4: the copied best time uses the one time formatter (i18n.formatTime).
  const time = require('../js/core/i18n.js').formatTime('19:00', 'es');
  assert.ok(text.includes('jueves, cerca de las ' + time) || text.includes('Jueves, cerca de las ' + time), text);
  assert.ok(!text.includes('las 19:00'));
  assert.ok(text.includes(reel.beats[0].action.es));
});

test('two scripts in a row with the same pillar get different 5-tag sets', () => {
  const a = buildHashtags({ pillar: 'aprende', lang: 'es', kit, recent: [] });
  const b = buildHashtags({ pillar: 'aprende', lang: 'es', kit, recent: [a] });
  assert.notDeepEqual([...a].sort(), [...b].sort());
  const ownRanking = [{ tag: localTags[7], n: 3, reach: 900 }, { tag: '#otro', n: 2, reach: 100 }];
  const pinned = buildHashtags({ pillar: 'aprende', lang: 'es', kit, ownRanking, recent: [] });
  assert.equal(pinned[0], localTags[7]);
  const pinnedAgain = buildHashtags({ pillar: 'aprende', lang: 'es', kit, ownRanking, recent: [pinned] });
  assert.notDeepEqual([...pinned].sort(), [...pinnedAgain].sort());
  assert.ok(pinnedAgain.length <= kit.hashtags.rules.per_post_max);
});

test('lang "both": caption has the English then the Spanish text, and one padel tag of each', () => {
  const s = assembleScript({ kind: 'reel', template: reel, hook, lang: 'both', kit, ctx: {} });
  const cap = kit.captions.templates.find((c) => c.id === reel.caption_template_id);
  assert.equal(s.caption, cap.body.en + '\n\n' + cap.body.es);
  assert.equal(s.hashtags.filter((t) => setOf('padel_general_es').includes(t)).length, 1);
  assert.equal(s.hashtags.filter((t) => setOf('padel_general_en').includes(t)).length, 1);
});

test('story: no caption and no hashtags; hook becomes frame 1', () => {
  const story = kit.stories[0];
  const s = assembleScript({ kind: 'story', template: story, hook: null, lang: 'en', kit, ctx: {} });
  assert.equal(s.caption, null);
  assert.deepEqual(s.hashtags, []);
  assert.equal(fullCaption(s), '');
  assert.equal(s.frames.length, story.frames.length);
  const text = toText(s, i18n('en'));
  assert.ok(text.includes(story.frames[0].text.en));
});

test('caption_template_id null: first line, hook, then the call to action', () => {
  const car = kit.posts.carousels.find((t) => t.caption_template_id === null);
  const h = kit.hooks.find((x) => x.pillar === car.pillar && x.formats.includes('carousel'));
  const s = assembleScript({ kind: 'carousel', template: car, hook: h, lang: 'en', kit, ctx: { seed: 1 } });
  const cta = kit.captions.cta_library.find((c) => c.id === car.cta_id);
  assert.ok(s.caption.endsWith('\n\n' + h.text.en + '\n\n' + cta.text.en));
  assert.deepEqual(s.slides[0].headline, h.text);
  assert.deepEqual(s.length, { key: 'create.length_slides', n: car.slides.length });
});

test('placeholders in the script are classified against placeholders.json', () => {
  const t = kit.reels.find((x) => x.placeholders.length);
  const s = assembleScript({ kind: 'reel', template: t, hook: null, lang: 'es', kit, ctx: {} });
  assert.ok(s.placeholders.known.length >= 1);
  assert.deepEqual(s.placeholders.unknown, []);
  assert.ok(toText(s, i18n('es')).includes('{{' + s.placeholders.known[0].id + '}}'));
});

test('bestTime falls back to the followers-online peak (the hour Results names), else null; the line says which', () => {
  const day = (endIso, peakHour) => {
    const value = {};
    for (let h = 0; h < 24; h++) value[h] = h === peakHour ? 500 : 50;
    return { end_time: endIso, value };
  };
  const bt = bestTime(null, [day(new Date(2026, 11, 4, 8).toISOString(), 20), day(new Date(2026, 10, 27, 8).toISOString(), 20)]);
  // One day alone is not enough to name a best time (analysis.ONLINE_PEAK_MIN_DAYS).
  assert.equal(bestTime(null, [day(new Date(2026, 11, 4, 8).toISOString(), 20)]), null);
  assert.deepEqual(bt, { dayKey: 'thursday', time: '20:00', source: 'online' });
  assert.equal(bestTime([], []), null);
  const EN = i18n('en');
  assert.equal(bestTimeText(bt, EN), EN.t('results.sowhat_online', { DAY: { key: 'create.plan_days.thursday' }, TIME: EN.formatTime('20:00') }));
  assert.equal(bestTimeText(null, EN), EN.t('create.best_time_unknown'));
  const posts = bestTime(postsWithBest(), null);
  assert.equal(bestTimeText(posts, EN), EN.t('create.best_time_value', { DAY: { key: 'create.plan_days.thursday' }, TIME: EN.formatTime('19:00') }));
});

test('content language is independent of the interface: Spanish labels, English posted fields', () => {
  const s = assembleScript({ kind: 'reel', template: reel, hook, lang: 'en', kit, ctx: {} });
  const text = toText(s, i18n('es'));
  assert.ok(text.includes(hook.text.en), 'hook in English');
  assert.ok(!text.includes(hook.text.es), 'not the Spanish hook');
  const voiced = reel.beats.find((b) => b.voiceover);
  if (voiced) assert.ok(text.includes(voiced.voiceover.en), 'voiceover in English');
  assert.ok(text.includes(reel.beats[0].action.es), 'filming directions in the interface language');
  assert.ok(text.includes(i18n('es').t('create.sec_hook')), 'Spanish section labels');
  assert.ok(s.hashtags.some((t) => setOf('padel_general_en').includes(t)), 'English padel tags');
  assert.ok(!s.hashtags.some((t) => setOf('padel_general_es').includes(t) && !setOf('padel_general_en').includes(t)));
  const cap = kit.captions.templates.find((c) => c.id === reel.caption_template_id);
  assert.ok(cap, 'the caption resolves');
  assert.equal(cap.cta_id, reel.cta_id, 'and shares the cta_id');
  assert.equal(s.caption, cap.body.en);
});

test('lang "both" shows English posted fields in the script, whatever the interface', () => {
  const s = assembleScript({ kind: 'reel', template: reel, hook, lang: 'both', kit, ctx: {} });
  assert.ok(toText(s, i18n('es')).includes(hook.text.en));
});

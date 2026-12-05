const test = require('node:test');
const assert = require('node:assert/strict');
const plan = require('../js/core/plan.js');
const { kit, media, NOW, DAY } = require('./helpers.js');

const at = (day, time) => { const [y, m, d] = day.split('-').map(Number); const [h, mi] = time.split(':').map(Number); return new Date(y, m - 1, d, h, mi).getTime(); };
const entry = (o) => ({ ...plan.createEntry({ date: '2026-12-01', format: 'reel', now: NOW, existing: [] }), ...o });

test('week and month views place entries on the right days, Monday first', () => {
  const entries = [entry({ id: 'a', date: '2026-12-01', time: '19:00' }), entry({ id: 'b', date: '2026-12-01', time: '08:00' }), entry({ id: 'c', date: '2026-12-31' })];
  const week = plan.weekView(entries, '2026-11-30', [{ date: '2026-12-03', time: null, format: 'story' }]);
  assert.equal(week.length, 7);
  assert.equal(week[0].dayKey, 'monday');
  assert.deepEqual(week[1].entries.map((e) => e.id), ['b', 'a']);
  assert.equal(week[3].suggested.length, 1);
  const month = plan.monthView(entries, '2026-12');
  assert.equal(month[0][0].date, '2026-11-30');
  assert.equal(month[0][0].inMonth, false);
  assert.equal(month[month.length - 1].some((c) => c.date === '2026-12-31' && c.entries.length === 1), true);
  assert.ok(month.every((row) => row.length === 7));
});

test('rhythm progress counts planned and posted; skipped does not count', () => {
  const ws = '2026-11-30';
  const entries = [
    entry({ id: '1', date: '2026-11-30', format: 'reel', status: 'posted' }),
    entry({ id: '2', date: '2026-12-02', format: 'carousel' }),
    entry({ id: '3', date: '2026-12-03', format: 'post', status: 'skipped' }),
    entry({ id: '4', date: '2026-12-03', format: 'story' }),
    entry({ id: '5', date: '2026-12-03', format: 'story', status: 'posted' }),
    entry({ id: '6', date: '2026-12-09', format: 'reel' }),
  ];
  const p = plan.rhythmProgress(entries, ws);
  assert.deepEqual(p.reel, { planned: 1, posted: 1, target: 2 });
  assert.deepEqual(p.carousel, { planned: 1, posted: 0, target: 2 });
  assert.deepEqual(p.storyDays, { planned: 1, posted: 1, target: 5 });
});

test('suggested slots fill the rhythm, one feed post a day, best day first', () => {
  const ws = '2026-11-30';
  const s = plan.suggestSlots({ bestTime: { dayKey: 'thursday', time: '19:00' }, existing: [entry({ date: '2026-12-03', format: 'reel' })], weekStart: ws });
  const feed = s.filter((x) => x.format !== 'story');
  assert.deepEqual(feed.map((x) => x.format).sort(), ['carousel', 'carousel', 'reel']);
  assert.equal(new Set(feed.map((x) => x.date)).size, feed.length);
  assert.ok(!feed.some((x) => x.date === '2026-12-03'));
  assert.ok(feed.every((x) => x.time === '19:00'));
  assert.equal(s.filter((x) => x.format === 'story').length, 5);
});

test('matchPosted: same format within 48 h; two Reels the same day -> the closer caption wins', () => {
  const e = entry({ id: 'e1', date: '2026-12-01', time: '19:00', format: 'reel' });
  const list = [
    media({ id: 'r1', format: 'reel', ts: at('2026-12-01', '19:30'), caption: 'Torneo americano del sábado' }),
    media({ id: 'r2', format: 'reel', ts: at('2026-12-01', '20:00'), caption: 'La bandeja no es un remate, es control' }),
    media({ id: 'c1', format: 'carousel', ts: at('2026-12-01', '19:00'), caption: 'La bandeja no es un remate' }),
    media({ id: 'old', format: 'reel', ts: at('2026-11-28', '19:00'), caption: 'La bandeja no es un remate' }),
  ];
  const c = plan.matchPosted(e, list, 'La bandeja no es un remate. Guarda este post', []);
  assert.deepEqual(c.map((x) => x.mediaId), ['r2', 'r1']);
  const linked = plan.matchPosted(e, list, 'La bandeja no es un remate', [entry({ id: 'other', mediaId: 'r2' })]);
  assert.deepEqual(linked.map((x) => x.mediaId), ['r1']);
  assert.deepEqual(plan.matchPosted({ ...e, format: 'story' }, list, '', []), []);
});

test('attachResults: stored once the post is 48 h old, never overwritten', () => {
  const fresh = media({ id: 'f', reach: 500, ts: NOW - 20 * 3600000 });
  const old = media({ id: 'o', reach: 2000, rate: 5, ts: NOW - 3 * DAY });
  const entries = [entry({ id: '1', mediaId: 'f', status: 'posted' }), entry({ id: '2', mediaId: 'o', status: 'posted' }), entry({ id: '3', mediaId: 'o', result: { reach: 1, rate: 2 } })];
  const out = plan.attachResults(entries, [fresh, old], 1000, NOW);
  assert.equal(out[0].result, null);
  assert.equal(out[1].result.reach, 2000);
  assert.equal(out[1].result.rate, 5);
  assert.equal(out[1].result.per100Followers, 200);
  assert.deepEqual(out[2].result, { reach: 1, rate: 2 }, 'a result with a rate is final');
});

test('saved ideas snapshot the text; linksFor feeds hook type and pillar to the analysis', () => {
  const hook = kit.hooks[0];
  const saved = plan.createSavedIdea({
    idea: { id: 't:' + hook.id, format: 'reel', pillar: hook.pillar, templateKind: 'reel', templateId: 't', hookId: hook.id, why: { key: 'create.why_starter' } },
    script: { lang: 'es', caption: 'Texto', hashtags: ['#a'] }, now: NOW, kitVersion: kit.version,
  });
  assert.equal(saved.status, 'saved');
  assert.equal(saved.caption, 'Texto');
  assert.equal(saved.kitVersion, kit.version);
  const links = plan.linksFor([entry({ ideaId: saved.id, mediaId: 'm9', pillar: hook.pillar })], [saved], kit);
  assert.deepEqual(links.m9, { ideaId: saved.id, templateId: 't', hookType: hook.type, pillar: hook.pillar });
});

test('suggested slots never fall before today', () => {
  const ws = '2026-11-30';
  const now = new Date(2026, 11, 3, 15, 0).getTime(); // Thursday of that week
  const s = plan.suggestSlots({ bestTime: { dayKey: 'monday', time: '19:00' }, existing: [], weekStart: ws, now });
  assert.ok(s.length > 0);
  assert.ok(s.every((x) => x.date >= '2026-12-03'), s.map((x) => x.date).join());
  const past = plan.suggestSlots({ bestTime: { dayKey: 'monday', time: '19:00' }, existing: [], weekStart: '2026-11-23', now });
  assert.deepEqual(past, [], 'a past week gets nothing');
});

test('a plan entry made from a kit template keeps its templateId through storage, and linksFor uses it without a saved idea', () => {
  const storage = require('../js/core/storage.js');
  const d = storage.defaultData();
  d.plan = [{ id: 'pe_1', date: '2026-12-03', format: 'reel', pillar: 'aprende', templateId: 'aprende_tip_bandeja', status: 'posted', mediaId: '1790' }];
  const kept = storage.sanitize(d).data.plan[0];
  assert.equal(kept.templateId, 'aprende_tip_bandeja');
  const links = plan.linksFor([kept], [], kit);
  assert.equal(links['1790'].templateId, 'aprende_tip_bandeja');
  assert.equal(links['1790'].ideaId, null);
  // A saved idea's template still wins.
  const withIdea = plan.linksFor([Object.assign({}, kept, { ideaId: 'i1' })], [{ id: 'i1', templateId: 'other_t' }], kit);
  assert.equal(withIdea['1790'].templateId, 'other_t');
});

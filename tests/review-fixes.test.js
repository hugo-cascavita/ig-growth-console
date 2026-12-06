// Review fixes outside storage, the shell and the API: rates, hidden likes, plan results, the
// weekly report window, the Claude brief's language, the demo's English posts, Create's default.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT, kit, i18n, media, NOW, DAY } = require('./helpers.js');
const util = require('../js/core/util.js');
const analysis = require('../js/core/analysis.js');
const script = require('../js/core/script.js');
const plan = require('../js/core/plan.js');
const brief = require('../js/core/brief.js');
const demo = require('../js/demo.js');
const { createApi } = require('../js/api.js');
const { formatNumber, formatDate, formatTime } = require('../js/core/i18n.js');

function screens(files, extra) {
  const window = { OPS: Object.assign({ util, analysis, script, plan }, extra) };
  const sandbox = { window, document: {}, URL, URLSearchParams, setTimeout, clearTimeout };
  vm.createContext(sandbox);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), sandbox, { filename: f });
  return window.OPS;
}

test('rates: null unless every input is a number; null is left out of medians and findings', () => {
  assert.equal(analysis.rate({ reach: 100, saves: null, shares: 3 }), null);
  assert.equal(analysis.rate({ reach: 0, saves: 1, shares: 3 }), null);
  assert.equal(analysis.rate({ reach: 100, saves: 1, shares: 3 }), 4);
  const list = [media({ reach: 1000 }), { ...media({ reach: 1000 }), saves: null }];
  const res = analysis.whatToDo(list, { followers: 1000, now: NOW, kit });
  assert.ok(!JSON.stringify(res).includes('NaN'));
});

test('S5: the KPI "saves and shares per 100" is the per-post median, as in Keep and formats (analysis.periodRates)', () => {
  const mk = (id, days, saves) => ({ ...media({ id, reach: 1000, ts: NOW - days * DAY }), saves, shares: 0 });
  // 28-day window: rates 1, 2, 3, 4, 9 per 100 (median 3); the account total would be 19 / 5000 = 0.38.
  const before = [40, 42, 44, 46, 48].map((d, i) => mk('p' + i, d, 20));
  const list = [mk('a', 3, 10), mk('b', 10, 30), mk('c', 20, 90), mk('f', 7, 20), mk('g', 12, 40), { ...mk('e', 5, 1), shares: null }].concat(before);
  const r = analysis.periodRates(list, { now: NOW, range: 28, complete: true });
  assert.equal(r.cur, 3);
  assert.equal(r.prev, 2, 'the period before: five posts at 2 per 100');
  assert.equal(analysis.periodRates(list.slice(0, 7), { now: NOW, range: 28, complete: true }).prev, null, 'one post before: too few to compare');
  assert.equal(analysis.periodRates([], { now: NOW, range: 28, complete: true }).cur, null, 'no posts: no KPI, never 0');
});

test('S4: a format is named best only with 5+ posts and a 25% lift; a slot only with 3+ posts', () => {
  const OPS = screens(['screens/results.js']);
  const R = OPS.screens.results;
  const post = (format, saves) => ({ ...media({ reach: 1000 }), format, saves, shares: 0 });
  const reels = (n, s) => Array.from({ length: n }, () => post('reel', s));
  const posts4 = reels(4, 60).concat([post('carousel', 20), post('carousel', 20)]);
  const stats = (ps) => ['reel', 'carousel'].map((f) => {
    const l = ps.filter((m) => m.format === f);
    return { format: f, n: l.length, rate: util.median(l.map(analysis.rate)) };
  });
  assert.equal(R.formatVerdict(stats(posts4), posts4).clear, false, '4 posts: no claim');
  const posts5 = reels(5, 60).concat([post('carousel', 20)]);
  assert.equal(R.formatVerdict(stats(posts5), posts5).clear, true);
  const close = reels(5, 22).concat([post('carousel', 20)]);
  assert.equal(R.formatVerdict(stats(close), close).clear, false, 'lift 1.1: no claim');
  // The best time (analysis.bestTime, every screen): a slot with 2 posts gives way to the followers-online peak.
  const mon19 = (k) => { const d = new Date(2026, 10, 2 + 7 * k, 19, 5); return { ...media({ reach: 1000, ts: d.getTime() }), format: 'reel' }; };
  // Two weeks of the same weekday: the peak needs analysis.ONLINE_PEAK_MIN_DAYS days.
  const online = [{ end_time: '2026-12-02T08:00:00+0000', value: { 20: 300, 9: 10 } }, { end_time: '2026-11-25T08:00:00+0000', value: { 20: 280, 9: 12 } }];
  assert.equal(analysis.bestTime([mon19(0), mon19(1)], online).source, 'online');
  assert.equal(analysis.bestTime([mon19(0), mon19(1), mon19(2)], online).source, 'posts');
  assert.equal(analysis.onlinePeak(online).hr, 20);
});

test('S19: one 12-hour time format in both languages', () => {
  assert.match(formatTime(19, 'en'), /^7:00\sPM$/);
  assert.match(formatTime('19:30', 'es'), /^7:30\sp\.\s?m\.$/);
  assert.match(formatTime('09:00', 'en'), /^9:00\sAM$/);
});

test('P15: a counted line takes its _one form for 1', () => {
  const I = i18n('en');
  assert.equal(I.tn('report.line_tagged', 1, { N: 1 }), I.t('report.line_tagged_one'));
  assert.equal(I.tn('report.line_tagged', 2, { N: 2 }), I.t('report.line_tagged', { N: 2 }));
  assert.equal(I.tn('report.line_posts_count', 1, { N: 1 }), I.t('report.line_posts_count', { N: 1 }), 'no sibling: the key itself');
});

test('build-kit: the Spanish words-to-avoid carry the Spanish reasons and closing paragraph', () => {
  const es = kit.brand.avoid.es.join('\n');
  assert.ok(!es.includes('(It is the name of the sport)'));
  assert.ok(es.includes('Es el nombre del deporte'));
  assert.ok(es.includes('También, nunca:'));
  assert.ok(kit.brand.avoid.en.join('\n').includes('(It is the name of the sport)'));
});

test('hidden likes: null, excluded from averages, flagged', () => {
  const posts = [0, 1, 2].map((i) => ({ id: 'p' + i, timestamp: new Date(NOW - (i + 1) * DAY).toISOString(), comments_count: 4 }));
  const s = analysis.summarizeAccount({ username: 'x', followers_count: 1000 }, posts, NOW);
  assert.equal(s.likesHidden, true);
  assert.equal(s.avgLikes, null);
  assert.equal(s.er, null, 'no interaction rate without likes');
});

test('m3 and plan results: captured only from a successful load 48 h after the post, with a reach number', () => {
  const old = media({ id: 'o', reach: 2000, ts: NOW - 3 * DAY });
  const noReach = { ...media({ id: 'n', ts: NOW - 3 * DAY }), reach: null };
  const young = media({ id: 'y', reach: 900, ts: NOW - 20 * 3600000 });
  const entries = ['o', 'n', 'y'].map((id) => ({ id: 'e' + id, date: '2026-12-01', format: 'reel', mediaId: id, status: 'posted', result: null }));
  assert.deepEqual(plan.attachResults(entries, [old, noReach, young], 1000, null), entries, 'no successful load: all pending');
  const out = plan.attachResults(entries, [old, noReach, young], 1000, NOW);
  assert.equal(out[0].result.reach, 2000);
  assert.equal(out[1].result, null, 'reach missing: stays pending, retried later');
  assert.equal(out[2].result, null, 'fetched less than 48 h after the post');
  assert.ok(out[0].updatedAt, 'stamped for the two-tab merge');
});

function reportCtx(o) {
  const sections = {
    profile: { status: 'ok', data: { username: 'club', followers_count: 1000 } },
    media: { status: 'ok', data: { media: [] } },
    comments: { status: 'ok', data: o.comments },
    tagged: { status: o.taggedStatus || 'ok', data: o.tagged || [] },
  };
  return {
    analysis: { list: o.list || [], result: { status: 'too_few', keep: [], stop: [], pulling: [], notes: { status: { key: 'home.not_enough_data', vars: { N: 0 } } } } },
    section: (n) => sections[n] || { status: 'idle', data: null },
    data: (n) => (sections[n] ? sections[n].data : null),
    plan: { list: () => [] },
    lastUpdated: NOW - 3600000,
  };
}

test('report: posts, comments and tagged posts are counted inside the same 7 days as the header', () => {
  const OPS = screens(['screens/results.js', 'screens/report.js']);
  // The seven calendar days that end yesterday.
  const today = util.localDay(NOW);
  const start = util.parseLocalDay(util.addDays(today, -7)).getTime();
  const end = util.parseLocalDay(today).getTime() - 1;
  const inside = start + 3600000;
  const before = start - 3600000;
  const after = end + 3600000;
  const iso = (ms) => new Date(ms).toISOString().replace('.000Z', '+0000');
  const ctx = reportCtx({
    list: [media({ id: 'a', ts: inside }), media({ id: 'b', ts: before }), media({ id: 'c', ts: after })],
    comments: { pending: [], answered: 0, failedPosts: 0, truncated: 0, received: [{ t: iso(inside), answered: true }, { t: iso(before), answered: false }, { t: iso(after), answered: false }] },
    tagged: [{ timestamp: iso(inside) }, { timestamp: iso(before) }],
  });
  const m = OPS.screens.report.model(ctx, { totals: { reach: 10 }, prevTotals: { reach: 5 } }, NOW);
  assert.equal(m.postsCount, 1);
  assert.deepEqual({ ...m.comments }, { received: 1, answered: 1, atLeast: false });
  assert.equal(m.tagged, 1);
  assert.equal(m.updatedAt, NOW - 3600000);
  // M11: the header names exactly those days, and "Post N Reels" is the weekly rhythm.
  assert.equal(util.localDay(m.start), util.addDays(today, -7));
  assert.equal(util.localDay(m.end), util.addDays(today, -1));
  assert.equal(m.next.reels, 2);
});

test('report: comments say "at least" when a post\'s comments failed or were capped; the text carries the update time', () => {
  const OPS = screens(['screens/results.js', 'screens/report.js']);
  const w = util.windows(NOW, 7);
  const ctx = reportCtx({ comments: { pending: [], answered: 0, failedPosts: 1, truncated: 0, received: [{ t: w.since * 1000 + DAY, answered: false }] } });
  const m = OPS.screens.report.model(ctx, { totals: { reach: 10 } }, NOW);
  assert.equal(m.comments.atLeast, true);
  for (const lang of ['es', 'en']) {
    const I = i18n(lang);
    const tr = { t: I.t, tn: I.tn, number: (n, d) => formatNumber(n, lang, d), date: (d, o) => formatDate(d, lang, o), time: (v) => formatTime(v, lang) };
    const text = OPS.screens.report.text(m, tr);
    assert.ok(text.includes(I.t('report.line_comments_at_least_one', { N: 1 })), 'singular for 1');
    assert.ok(!text.includes(I.t('report.line_comments', { N: 1, ANSWERED: 0 })));
    assert.ok(text.includes(I.t('app.last_updated', { TIME: tr.date(NOW - 3600000, { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) })));
  }
});

test('plan result: one captured without a rate is filled in at the next good load, then kept', () => {
  const m = media({ id: 'o', reach: 2000, ts: NOW - 3 * DAY });
  const e = [{ id: 'e', date: '2026-12-01', format: 'reel', mediaId: 'o', status: 'posted', result: { reach: 1500, rate: null } }];
  const out = plan.attachResults(e, [m], 1000, NOW);
  assert.equal(out[0].result.reach, 2000);
  assert.ok(out[0].result.rate != null);
  const again = plan.attachResults(out, [{ ...m, reach: 9999 }], 1000, NOW + DAY);
  assert.equal(again[0].result.reach, 2000, 'a complete result is never overwritten');
});

test('report: a section that failed is left out of the text', () => {
  const OPS = screens(['screens/results.js', 'screens/report.js']);
  const ctx = reportCtx({ comments: null, taggedStatus: 'error', tagged: [{ timestamp: new Date(NOW - 2 * DAY).toISOString() }] });
  const m = OPS.screens.report.model(ctx, { totals: { reach: 10 } }, NOW);
  assert.equal(m.tagged, null, 'old tagged posts from before the failure are not counted');
});

test('the Claude brief asks for the piece in the content language, with that language\'s brand voice', () => {
  const template = kit.reels[0];
  const s = script.assembleScript({ kind: 'reel', template, hook: null, lang: 'en', kit, ctx: {} });
  const out = brief.buildClaudeBrief({ lang: 'en', idea: { pillar: template.pillar }, script: s, kit, topPosts: [], i18n: i18n('es') });
  assert.ok(out.includes(kit.brand.voice.en));
  assert.ok(!out.includes(kit.brand.voice.es));
  assert.ok(out.includes(i18n('es').t('create.brief_h_voice')), 'headings in the interface language');
});

test('demo: the club posts in English; the pillar classifier still sorts them', async () => {
  const a = createApi({ fetch: demo.createDemoFetch({ kit, now: NOW }), token: demo.TOKEN, igid: demo.IGID, now: () => NOW });
  const { media: posts } = await a.loadMedia(30);
  const enHooks = new Set(kit.hooks.map((h) => h.text.en));
  const esHooks = new Set(kit.hooks.map((h) => h.text.es));
  const first = (c) => c.split('\n')[0];
  assert.ok(posts.every((p) => enHooks.has(first(p.caption))), 'every caption is an English kit hook');
  assert.ok(posts.filter((p) => esHooks.has(first(p.caption)) && !enHooks.has(first(p.caption))).length === 0, 'no Spanish captions');
  const classify = analysis.pillarClassifier(kit);
  const known = posts.filter((p) => classify(p.caption, util.hashtagsOf(p.caption)));
  assert.ok(known.length >= posts.length * 0.8);
});

test('Create: content language defaults to English whatever the interface; links default to en', () => {
  const window = { URL, URLSearchParams, console, setTimeout, clearTimeout };
  window.self = window;
  window.window = window;
  vm.createContext(window);
  const files = ['kit.generated.js', 'core/util.js', 'core/placeholders.js', 'core/i18n.js', 'core/analysis.js', 'core/ideas.js', 'core/script.js', 'core/brief.js', 'core/plan.js', 'screens/results.js', 'screens/create.js'];
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), window, { filename: f });
  const H = window.OPS.screens.create.helpers;
  const ctx = { lang: 'es', settings: {}, kit, pick: (T) => T.es };
  const c = H.choiceFrom(ctx, {});
  assert.equal(c.lang, 'en');
  assert.deepEqual([...H.LANGS], ['en', 'es', 'both'], 'English first');
  assert.equal(H.choiceFrom({ ...ctx, settings: { createChoice: { lang: 'es' } } }, {}).lang, 'es', 'her saved pick is remembered');
  for (const f of ['screens/home.js', 'screens/posts.js', 'screens/peers.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), /&lang=/, f + ': her saved content language wins');
  }
});

test('S10 and S17: in Spanish a relative time and a language name are lower case mid-sentence', () => {
  const es = i18n('es');
  const line = es.t('app.updated_ago', { TIME: { key: 'common.minutes_ago', vars: { N: 3 } } });
  assert.ok(line.includes(es.t('common.minutes_ago', { N: 3 }).replace(/^H/, 'h')), line);
  assert.ok(es.t('create.claude_brief_request', { LANGUAGE: { key: 'create.language_es' } }).includes('en español'));
  assert.equal(es.t('common.just_now').charAt(0), 'H', 'on its own it keeps its capital');
  const en = i18n('en');
  assert.ok(en.t('create.claude_brief_request', { LANGUAGE: { key: 'create.language_es' } }).includes('in Spanish'));
});

test('m1 through Create: two scripts in a row of one theme, neither saved, do not get the same hashtag set', () => {
  const window = { URL, URLSearchParams, console, setTimeout, clearTimeout };
  window.self = window;
  window.window = window;
  vm.createContext(window);
  const files = ['kit.generated.js', 'core/util.js', 'core/placeholders.js', 'core/i18n.js', 'core/analysis.js', 'core/ideas.js', 'core/script.js', 'core/brief.js', 'core/plan.js', 'screens/results.js', 'screens/create.js'];
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), window, { filename: f });
  const H = window.OPS.screens.create.helpers;
  const ctx = { lang: 'en', settings: {}, kit, analysis: null, data: () => null, section: () => ({ status: 'idle', data: null }), saved: { list: () => [] } };
  const reels = kit.reels.filter((t) => t.pillar === kit.reels[0].pillar).slice(0, 2);
  assert.equal(reels.length, 2);
  const sets = reels.map((t) => {
    const rec = { templateId: t.id, hookId: null, lang: 'en', fills: {}, hashtags: null, caption: null };
    return [...H.assemble(ctx, rec).hashtags].sort().join(' ');
  });
  assert.ok(sets[0].length > 0);
  assert.notEqual(sets[0], sets[1]);
});

test('N1: medians and averages skip missing values; with none they are null, never 0', () => {
  assert.equal(util.median([null, 4, 6]), 5);
  assert.equal(util.median([null, null]), null);
  assert.equal(util.avg([null, 2, NaN, 4]), 3);
  assert.equal(util.avg([]), null);
});

test('S13: "pulling people in" is limited to the period, ranked by reach vs followers; too few falls back to the latest, flagged', () => {
  const mk = (id, days, reach) => media({ id, reach, ts: NOW - days * DAY });
  const list = [mk('in1', 3, 800), mk('in2', 5, 1500), mk('in3', 6, 1200), mk('old', 20, 9000)];
  const r = analysis.pullingFor(list, { followers: 1000, now: NOW, since: NOW - 7 * DAY });
  assert.equal(r.latest, false);
  assert.deepEqual(r.items.map((p) => p.id), ['in2', 'in3', 'in1']);
  assert.ok(r.items.every((p) => p.reason && p.reason.key.startsWith('home.pull_reason_')));
  const few = analysis.pullingFor(list, { followers: 1000, now: NOW, since: NOW - 4 * DAY });
  assert.equal(few.latest, true);
  assert.ok(few.items.some((p) => p.id === 'old'));
});

test('S15: the example plan has a posted (linked), a filmed and a planned entry this week', () => {
  const now = new Date(2026, 11, 2, 12).getTime(); // a Wednesday
  const posts = [{ id: 'p1', ts: now - DAY, format: 'reel', pillar: 'aprende' }, { id: 'p0', ts: now - 9 * DAY, format: 'reel', pillar: 'clases' }];
  const seed = plan.demoSeed(posts, now);
  assert.deepEqual(seed.map((e) => e.status), ['posted', 'filmed', 'planned']);
  assert.equal(seed[0].mediaId, 'p1');
  const week = util.mondayOf(now);
  assert.ok(seed.every((e) => e.date >= week && e.date <= util.addDays(week, 6)), JSON.stringify(seed.map((e) => e.date)));
  assert.equal(new Set(seed.map((e) => e.id)).size, 3);
  assert.ok(seed.every((e) => e.templateId == null), 'no kit, no template link');
});

test('S9: with the kit, each example plan entry links a distinct template of its format and theme', () => {
  const now = new Date(2026, 11, 2, 12).getTime();
  const posts = [{ id: 'p1', ts: now - DAY, format: 'reel', pillar: 'aprende' }];
  const seed = plan.demoSeed(posts, now, kit);
  const lists = { reel: kit.reels, carousel: kit.posts.carousels };
  seed.forEach((e) => {
    const t = lists[e.format].filter((x) => x.id === e.templateId)[0];
    assert.ok(t, e.format + ' ' + e.templateId);
    assert.equal(t.pillar, e.pillar);
  });
  assert.equal(new Set(seed.map((e) => e.templateId)).size, seed.length);
});

test('D14: the weekly report\'s header days and the totals Meta is asked for are the same seven whole days', async () => {
  const OPS = screens(['screens/results.js', 'screens/report.js']);
  const m = OPS.screens.report.model(reportCtx({}), { totals: { reach: 10 } }, NOW);
  const urls = [];
  const a = createApi({ token: 'EAA' + 'x'.repeat(40), igid: '17841400000000099', now: () => NOW,
    fetch: (url) => { urls.push(String(url)); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ data: [] }) }); } });
  await a.loadTotals(7).catch(() => {});
  const q = new URL(urls.find((u) => /since=/.test(u))).searchParams;
  const since = +q.get('since') * 1000;
  const until = +q.get('until') * 1000;
  assert.equal(until - since + 1000, 7 * DAY, 'seven days long');
  assert.equal(util.localDay(since), util.localDay(m.start), 'starts on the header\'s first day');
  assert.equal(util.localDay(until), util.localDay(m.end), 'ends on the header\'s last day');
  assert.equal(util.localDay(until + 1000), util.localDay(NOW), 'ends at the end of yesterday');
});

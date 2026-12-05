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
const { formatNumber, formatDate } = require('../js/core/i18n.js');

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
  const OPS = screens(['screens/results.js']);
  assert.equal(OPS.screens.results.rateOf({ reach: 100, saves: 2 }), null, 'Results KPI: a missing shares figure is not 0');
  assert.equal(OPS.screens.results.rateOf({ reach: 100, saves: 2, shares: 2 }), 4);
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
  const w = util.windows(NOW, 7);
  const inside = w.since * 1000 + DAY;
  const before = w.since * 1000 - DAY;
  const after = w.until * 1000 + 3600000;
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
});

test('report: comments say "at least" when a post\'s comments failed or were capped; the text carries the update time', () => {
  const OPS = screens(['screens/results.js', 'screens/report.js']);
  const w = util.windows(NOW, 7);
  const ctx = reportCtx({ comments: { pending: [], answered: 0, failedPosts: 1, truncated: 0, received: [{ t: w.since * 1000 + DAY, answered: false }] } });
  const m = OPS.screens.report.model(ctx, { totals: { reach: 10 } }, NOW);
  assert.equal(m.comments.atLeast, true);
  for (const lang of ['es', 'en']) {
    const I = i18n(lang);
    const tr = { t: I.t, number: (n, d) => formatNumber(n, lang, d), date: (d, o) => formatDate(d, lang, o) };
    const text = OPS.screens.report.text(m, tr);
    assert.ok(text.includes('report.line_comments_at_least') || text.includes(I.t('report.line_comments_at_least', { N: 1 })));
    assert.ok(!text.includes(I.t('report.line_comments', { N: 1, ANSWERED: 0 })));
    assert.ok(text.includes(I.t('app.last_updated', { TIME: tr.date(NOW - 3600000, { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) })));
  }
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
  const files = ['kit.generated.js', 'core/util.js', 'core/placeholders.js', 'core/i18n.js', 'core/analysis.js', 'core/ideas.js', 'core/script.js', 'core/brief.js', 'core/plan.js', 'screens/create.js'];
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), window, { filename: f });
  const H = window.OPS.screens.create.helpers;
  const ctx = { lang: 'es', settings: {}, kit, pick: (T) => T.es };
  const c = H.choiceFrom(ctx, {});
  assert.equal(c.lang, 'en');
  assert.deepEqual([...H.LANGS], ['en', 'es', 'both'], 'English first');
  assert.equal(H.choiceFrom({ ...ctx, settings: { createChoice: { lang: 'es' } } }, {}).lang, 'es', 'her saved pick is remembered');
  for (const f of ['screens/home.js', 'screens/posts.js', 'screens/peers.js']) {
    assert.match(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), /&lang=en'/, f + ' links to ideas in English');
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

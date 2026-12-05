const test = require('node:test');
const assert = require('node:assert/strict');
const { rankIdeas, surprisePillar } = require('../js/core/ideas.js');
const { kit, i18n, media, NOW, DAY } = require('./helpers.js');

const top = media({ id: 'best', pillar: 'aprende', format: 'reel', caption: 'La bandeja no es un remate. Es para quedarte en la red y ganar el punto después #padeltips', ts: NOW - 6 * DAY });
const analysisOk = {
  status: 'ok',
  keep: [{ dimension: 'format', value: 'reel', lift: 1.3, top: { id: 'best', ts: top.ts } }, { dimension: 'pillar', value: 'clases', lift: 1.4, top: { id: 'x', ts: NOW } }],
  stop: [],
  pulling: [{ id: 'best', media: top, rate: 6.2, per100: 80 }],
};
const base = { format: 'reel', pillar: 'aprende', lang: 'es', kit, analysis: analysisOk, seed: 1, now: NOW };

test('same inputs and seed give the same 3-5 ideas, with the top-post why line', () => {
  const a = rankIdeas(base);
  const b = rankIdeas(base);
  assert.deepEqual(a, b);
  assert.ok(a.length >= 3 && a.length <= 5);
  assert.ok(a.every((x) => x.format === 'reel' && x.pillar === 'aprende' && x.id === x.templateId + ':' + (x.hookId || 'default')));
  assert.equal(a[0].why.key, 'create.why_best_post');
  assert.equal(a[0].why.vars.POST_TITLE.length, 60);
  assert.equal(a[0].basedOn.key, 'create.based_on_your_post');
  const t = i18n('es').t(a[0].why.key, a[0].why.vars);
  assert.ok(!t.includes('{{'));
  const hooks = a.map((x) => kit.hooks.find((h) => h.id === x.hookId));
  assert.ok(hooks.every((h) => h && h.pillar === 'aprende' && h.formats.includes('reel')));
});

test('format keep finding is the why when no top post matches', () => {
  const ideas = rankIdeas({ ...base, pillar: 'club' });
  assert.equal(ideas[0].why.key, 'create.why_best_format');
  assert.deepEqual(ideas[0].why.vars.FORMAT, { key: 'create.formats.reel.label' });
});

test('no data: every idea says why_starter', () => {
  const ideas = rankIdeas({ ...base, analysis: null });
  assert.ok(ideas.length >= 3);
  assert.ok(ideas.every((x) => x.why.key === 'create.why_starter' && x.basedOn.key === 'create.based_on_starter'));
  const tooFew = rankIdeas({ ...base, analysis: { status: 'too_few', keep: [], pulling: [] } });
  assert.ok(tooFew.every((x) => x.why.key === 'create.why_starter'));
});

test('peer and hashtag signals; a season input is ignored (m7: not in v1)', () => {
  const ideas = rankIdeas({ ...base, analysis: null, pillar: 'torneos', peersTop: [{ username: 'club_demo_uno', caption: 'Final #padeltournament', eng: 120 }] });
  assert.equal(ideas[0].why.key, 'create.why_peer_post');
  assert.equal(ideas[0].basedOn.vars.USERNAME, 'club_demo_uno');
  const tag = rankIdeas({ ...base, analysis: null, pillar: 'clases', researchedTags: ['#PadelCoach'] });
  assert.equal(tag[0].why.key, 'create.why_hashtag');
  const season = rankIdeas({ ...base, analysis: null, pillar: 'reserva', season: [{ reason: 'rainy_season', pillars: ['reserva', 'club'] }] });
  assert.ok(season.every((x) => x.why.key !== 'create.why_seasonal'));
});

test('a format and theme with no hook for that format falls back to the template hook', () => {
  const noHooks = { ...kit, hooks: [] };
  const ideas = rankIdeas({ ...base, kit: noHooks, format: 'post', pillar: 'aprende' });
  assert.ok(ideas.length >= 1);
  assert.ok(ideas.every((x) => x.hookId === null && x.id.endsWith(':default')));
});

test('"More ideas" with seed + 1 and the shown ideas excluded gives new ones', () => {
  const first = rankIdeas(base);
  const more = rankIdeas({ ...base, seed: 2, exclude: first.map((x) => x.id) });
  assert.ok(more.length >= 1);
  assert.ok(more.every((x) => !first.some((f) => f.id === x.id)));
});

test('recently used templates sink, recently used hooks are skipped', () => {
  const first = rankIdeas(base);
  const used = first[0];
  const again = rankIdeas({ ...base, recentUse: [{ templateId: used.templateId, hookId: used.hookId, ts: NOW - 3 * DAY }] });
  assert.notEqual(again[0].templateId, used.templateId);
  assert.ok(again.every((x) => x.hookId !== used.hookId));
});

test('basis ("Make another like this") forces the top-post signal', () => {
  const ideas = rankIdeas({ ...base, analysis: null, pillar: 'club', basis: { caption: 'Nuestra cancha nueva', rate: 5, ts: NOW - 3 * DAY } });
  assert.equal(ideas[0].why.key, 'create.why_best_post');
  assert.equal(ideas[0].why.vars.POST_TITLE, 'Nuestra cancha nueva');
});

test('surprise: keep pillar first, else the pillar most behind its share this month', () => {
  assert.equal(surprisePillar(kit, analysisOk, []), 'clases');
  assert.equal(surprisePillar(kit, null, []), 'aprende');
  const plan = Array.from({ length: 4 }, () => ({ pillar: 'aprende' }));
  assert.equal(surprisePillar(kit, null, plan), 'comunidad');
  const ideas = rankIdeas({ ...base, pillar: 'surprise' });
  assert.ok(ideas.every((x) => x.pillar === 'clases'));
});

test('no two ideas share a hook, for every format, theme and seed', () => {
  for (const format of ['reel', 'carousel', 'post', 'story']) {
    for (const p of kit.pillars.pillars) {
      for (let seed = 0; seed < 6; seed++) {
        const ideas = rankIdeas({ format, pillar: p.id, lang: 'es', kit, analysis: null, recentUse: [], seed, now: NOW });
        const hooks = ideas.map((x) => x.hookId).filter(Boolean);
        assert.equal(new Set(hooks).size, hooks.length, `${format}/${p.id}/${seed}: ${hooks}`);
      }
    }
  }
});

test('peersTop also accepts likes + comments and a known pillar', () => {
  const ideas = rankIdeas({ format: 'reel', pillar: 'torneos', lang: 'es', kit, analysis: null, recentUse: [], seed: 0, now: NOW,
    peersTop: [{ username: 'club_demo_uno', pillar: 'torneos', caption: 'x', likes: 100, comments: 20 }] });
  assert.equal(ideas[0].why.key, 'create.why_peer_post');
  assert.equal(ideas[0].why.vars.N, 120);
});

const { hookFits, hooksOf, templatesFor } = require('../js/core/ideas.js');
// Templates on the real kit with no alternate hook under the strict rule (hooks.json 1.7 and later): none.
const NO_ALT_HOOKS = 0;

function synthetic(hooks) {
  const tpl = { id: 'tpl_a', pillar: 'aprende', hook_types: ['myth'] };
  const other = { id: 'tpl_b', pillar: 'aprende', hook_types: ['myth'] };
  return { tpl, other, kit: { ...kit, hooks } };
}

test('hooks: in_rotation false is never offered, initially or by "try another hook"', () => {
  const { tpl } = synthetic();
  const off = { id: 'h_off', pillar: 'aprende', formats: ['reel'], type: 'myth', in_rotation: false };
  assert.equal(hookFits(off, tpl, 'reel'), false);
  for (const h of kit.hooks.filter((x) => x.in_rotation === false)) {
    for (const f of ['reel', 'carousel', 'post', 'story']) {
      for (const t of templatesFor(kit, f)) assert.ok(!hooksOf(kit, t, f).includes(h), h.id + ' offered on ' + t.id);
    }
  }
});

test('hooks: a hook with templates is offered only on those templates', () => {
  const { tpl, other } = synthetic();
  const pinned = { id: 'h_pin', pillar: 'aprende', formats: ['reel'], type: 'question', templates: ['tpl_a'] };
  assert.equal(hookFits(pinned, tpl, 'reel'), true, 'listed: offered even when its type is not in hook_types');
  assert.equal(hookFits(pinned, other, 'reel'), false);
  for (const h of kit.hooks.filter((x) => Array.isArray(x.templates))) {
    for (const f of ['reel', 'carousel', 'post', 'story']) {
      for (const t of templatesFor(kit, f)) if (hooksOf(kit, t, f).includes(h)) assert.ok(h.templates.includes(t.id), h.id + ' on ' + t.id);
    }
  }
});

test('M15: hooks fit only the templates they list (strict rule); every template keeps its own hook', () => {
  const { tpl } = synthetic();
  const listed = (type, extra) => ({ id: 'h_' + type, pillar: 'aprende', formats: ['reel'], type, templates: [tpl.id], ...extra });
  assert.equal(hookFits(listed('myth'), tpl, 'reel'), true);
  assert.equal(hookFits(listed('myth', { templates: undefined }), tpl, 'reel'), false, 'a hook without a templates list is never offered');
  assert.equal(hookFits(listed('myth', { templates: ['other_template'] }), tpl, 'reel'), false, 'nor one listing other templates');
  assert.equal(hookFits(listed('myth', { in_rotation: false }), tpl, 'reel'), false);
  assert.equal(hookFits(listed('myth', { formats: ['story'] }), tpl, 'reel'), false);
  assert.equal(hookFits(listed('myth', { pillar: 'clases' }), tpl, 'reel'), false);
  for (const f of ['reel', 'carousel', 'post', 'story']) {
    for (const t of templatesFor(kit, f)) {
      const ideas = rankIdeas({ ...base, format: f, pillar: t.pillar, analysis: null });
      assert.ok(ideas.length >= 1, f + '/' + t.pillar);
      for (const idea of ideas) {
        if (!idea.hookId) continue;
        const tt = templatesFor(kit, f).find((x) => x.id === idea.templateId);
        assert.ok(hookFits(kit.hooks.find((h) => h.id === idea.hookId), tt, f), idea.id);
      }
    }
  }
});

test('N1: templates with no alternate kit hook stay few (this number may only go down)', () => {
  let none = 0;
  let total = 0;
  for (const f of ['reel', 'carousel', 'post', 'story']) {
    for (const t of templatesFor(kit, f)) { total++; if (!hooksOf(kit, t, f).length) none++; }
  }
  assert.ok(total > 0);
  assert.ok(none <= NO_ALT_HOOKS, none + ' templates have no alternate hook (was ' + NO_ALT_HOOKS + ')');
});

test('m2: "More ideas" never repeats a hook already on screen', () => {
  let repeats = 0;
  for (const f of ['reel', 'carousel', 'post', 'story']) {
    for (const p of kit.pillars.pillars.map((x) => x.id)) {
      const first = rankIdeas({ ...base, format: f, pillar: p, analysis: null, seed: 1 });
      const more = rankIdeas({ ...base, format: f, pillar: p, analysis: null, seed: 2, exclude: first.map((x) => x.id) });
      const shown = new Set(first.map((x) => x.hookId).filter(Boolean));
      repeats += more.filter((x) => x.hookId && shown.has(x.hookId)).length;
    }
  }
  assert.equal(repeats, 0);
});

test('S6: the "why" names her best-rated post of the theme (not the pulling list), hashtags stripped', () => {
  const low = media({ id: 'low', pillar: 'aprende', format: 'reel', rate: 2, caption: 'Low one' });
  const high = media({ id: 'high', pillar: 'aprende', format: 'reel', rate: 9, caption: '#padel #tips Best one: the bandeja explained' });
  const ideas = rankIdeas({ ...base, list: [low, high], analysis: { ...analysisOk, pulling: [{ id: 'low', media: low, rate: 2, per100: 300 }] } });
  const best = ideas.find((x) => x.why.key === 'create.why_best_post');
  assert.equal(best.why.vars.POST_TITLE, 'Best one: the bandeja explained');
  assert.equal(best.why.vars.RATE, 9);
  const { postTitle } = require('../js/core/ideas.js');
  assert.equal(postTitle('#a ' + 'x'.repeat(70) + ' #b').length, 60);
  assert.ok(!postTitle('Hello #padel world').includes('#'));
});

test('S6: the theme\'s Keep finding is a signal with its numbers, and the ideas do not all share one why line', () => {
  const finding = { dimension: 'pillar', value: 'aprende', lift: 1.6, top: { id: 'best', ts: top.ts }, stringKey: 'home.keep_item_theme', vars: { THEME: 'x', RATE: 6, OTHER_RATE: 3 } };
  const ideas = rankIdeas({ ...base, analysis: { ...analysisOk, keep: analysisOk.keep.concat([finding]) } });
  assert.ok(ideas.some((x) => x.why.key === 'home.keep_item_theme' && x.why.vars.RATE === 6));
  assert.ok(new Set(ideas.map((x) => x.why.key)).size > 1);
});

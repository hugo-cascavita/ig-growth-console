const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT, kit, i18n } = require('./helpers.js');

const CORE = ['util', 'placeholders', 'i18n', 'analysis', 'ideas', 'script', 'brief', 'plan'];

// Loads the core modules and the two screens as classic scripts, the way index.html does.
function load() {
  const window = { URL, URLSearchParams, console, setTimeout, clearTimeout };
  window.self = window;
  window.window = window;
  vm.createContext(window);
  const files = ['kit.generated.js', ...CORE.map((c) => `core/${c}.js`), 'screens/create.js', 'screens/plan.js'];
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), window, { filename: f });
  return window.OPS;
}

const OPS = load();
const H = OPS.screens.create.helpers;

function scriptFor(templateId, hookId, lang = 'es') {
  const found = H.templateById(kit, templateId);
  const hook = hookId ? kit.hooks.find((x) => x.id === hookId) : null;
  return OPS.script.assembleScript({ kind: found.kind, template: found.template, hook, lang, kit, ctx: {} });
}

function withPlaceholders(kind) {
  return OPS.ideas.templatesFor(kit, kind).find((t) => t.placeholders && t.placeholders.length);
}

test('both screens register with the contract shape', () => {
  assert.equal(typeof OPS.screens.create.render, 'function');
  assert.equal(typeof OPS.screens.create.onData, 'function');
  assert.equal(typeof OPS.screens.plan.render, 'function');
});

test('idea ids parse with and without a saved-at suffix', () => {
  assert.deepEqual({ ...H.parseIdeaId('aprende_tip_bandeja:hk_aprende_01') }, { templateId: 'aprende_tip_bandeja', hookId: 'hk_aprende_01' });
  assert.deepEqual({ ...H.parseIdeaId('aprende_tip_bandeja:default@2026-12-04T10:00:00.000Z') }, { templateId: 'aprende_tip_bandeja', hookId: null });
});

test('filling a placeholder replaces it in every text and leaves the others blank', () => {
  for (const kind of ['reel', 'carousel', 'post', 'story']) {
    const t = withPlaceholders(kind);
    if (!t) continue;
    const s = scriptFor(t.id, null);
    const ids = s.placeholders.known.map((p) => p.id);
    assert.ok(ids.length, `${t.id} lists placeholders`);
    const fills = { [ids[0]]: 'VALOR' };
    const f = H.fillScript(s, fills);
    const text = OPS.script.toText(f, i18n('es'));
    assert.ok(!text.includes('{{' + ids[0] + '}}'), `${kind}: {{${ids[0]}}} is gone`);
    assert.deepEqual([...H.remainingIds(s, fills)], [...ids.slice(1)]);
    assert.equal(f.placeholders.known.length, ids.length - 1);
    const all = Object.fromEntries(ids.map((id) => [id, 'x']));
    assert.equal(OPS.placeholders.unfilled(OPS.script.toText(H.fillScript(s, all), i18n('es'))), 0, `${kind}: nothing left when all are filled`);
  }
});

test('blank or spaces-only fills do not count as filled', () => {
  const t = withPlaceholders('reel');
  const s = scriptFor(t.id, null);
  const id = s.placeholders.known[0].id;
  assert.ok(H.remainingIds(s, { [id]: '   ' }).includes(id));
});

test('the hook cycle starts with the template hook, stays in theme and format, and wraps', () => {
  const found = H.templateById(kit, 'aprende_tip_bandeja');
  const cycle = H.hookCycle(kit, found.kind, found.template);
  assert.equal(cycle[0], null);
  for (const id of cycle.slice(1)) {
    const hk = kit.hooks.find((x) => x.id === id);
    assert.equal(hk.pillar, 'aprende');
    assert.ok(hk.formats.includes('reel'));
  }
  assert.equal(H.nextHook(cycle, cycle[cycle.length - 1]), null);
  assert.equal(H.nextHook(cycle, null), cycle[1]);
});

test('the plan sheet offers 14 days from today and preselects her best weekday', () => {
  const days = H.nextDays('2026-12-04', 14);
  assert.equal(days.length, 14);
  assert.equal(days[0], '2026-12-04');
  assert.equal(days[13], '2026-12-17');
  assert.equal(H.suggestedDay(days, { dayKey: 'monday', time: '19:00', source: 'posts' }), '2026-12-07');
  assert.equal(H.suggestedDay(days, null), null);
});

test('the ideas query keeps format, theme, language and the basis post', () => {
  assert.equal(H.query({ format: 'reel', pillar: 'surprise', lang: 'both' }, 'dm 1'), 'format=reel&pillar=surprise&lang=both&basis=dm%201');
});

test('"Try another hook" is offered only when the template has an alternate hook', () => {
  const found = H.templateById(kit, 'aprende_tip_bandeja');
  assert.equal(H.canSwapHook(kit, found.kind, found.template), true, 'today every template has alternates');
  // The same template in a kit with no other hook that fits: no button.
  const bare = Object.assign({}, kit, { hooks: kit.hooks.filter((x) => x.pillar !== found.template.pillar) });
  assert.deepEqual([...H.hookCycle(bare, found.kind, found.template)], [null]);
  assert.equal(H.canSwapHook(bare, found.kind, found.template), false);
});

test('a saved idea whose why or based-on key the kit no longer has leaves that line out', () => {
  const t = i18n('en');
  const h = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat().filter((k) => k != null) });
  const ctx = { ui: { h }, i18n: t, t: (k, v) => t.t(k, v) };
  const texts = (n) => (n == null ? [] : typeof n === 'string' ? [n] : n.kids.flatMap(texts));
  const both = H.whyBlock(ctx, { why: { key: 'create.why_starter' }, basedOn: { key: 'create.why_starter' } });
  assert.equal(both.kids.length, 3);
  const oneGone = H.whyBlock(ctx, { why: { key: 'create.why_renamed_later' }, basedOn: { key: 'create.why_starter' } });
  assert.equal(oneGone.kids.length, 2, 'the why line is left out');
  assert.ok(texts(oneGone).every((x) => x !== ''), 'no empty line');
  assert.equal(H.whyBlock(ctx, { why: { key: 'gone.a' }, basedOn: null }), null, 'nothing left: no block');
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildClaudeBrief, MAX_CHARS } = require('../js/core/brief.js');
const { assembleScript, toText } = require('../js/core/script.js');
const { createI18n } = require('../js/core/i18n.js');
const { kit, i18n, media, NOW } = require('./helpers.js');

// Test-only stand-in for the pending key (docs/MISSING-STRINGS-engineering.md), so the line's values show.
const stub = { es: '{{FORMAT}} {{DATE}} "{{CAPTION}}" {{RATE}} {{REACH}}', en: '{{FORMAT}} {{DATE}} "{{CAPTION}}" {{RATE}} {{REACH}}' };
const withStub = (lang) => createI18n({ ...kit.strings, create: { ...kit.strings.create, brief_top_post: stub } }, lang);

const TOKEN = 'EAAGtestTOKEN1234567890abcdef';
const IGID = '17841400000000099';
const template = kit.reels.find((t) => t.placeholders.length) || kit.reels[0];
const script = assembleScript({ kind: 'reel', template, hook: null, lang: 'es', kit, ctx: {} });
const idea = { id: template.id + ':default', pillar: template.pillar, templateId: template.id, format: 'reel' };
const topPosts = [
  { media: media({ id: IGID + '_1', format: 'reel', caption: 'Gran partido con @comentarista_secreto en la cancha 2 #padel', permalink: 'https://www.instagram.com/p/x?access_token=' + TOKEN, ts: NOW - 86400000 * 5 }), rate: 6.1, per100: 182 },
  { media: media({ format: 'carousel', caption: 'Reglas básicas' }), rate: 4.2, per100: 90 },
];

test('contains intro, voice, avoid list, template, draft, top posts, blanks and the request', () => {
  const T = withStub('es');
  const text = buildClaudeBrief({ lang: 'es', idea, script, kit, topPosts, i18n: T });
  assert.ok(text.startsWith(T.t('create.claude_brief_intro')));
  assert.ok(text.includes(kit.brand.voice.es.slice(0, 40)));
  assert.ok(text.includes(kit.brand.avoid.es[0]));
  assert.ok(text.includes(T.pick(template.name)));
  assert.ok(text.includes(toText(script, T)));
  assert.ok(text.includes('Reglas básicas'));
  assert.ok(text.includes('6.1'));
  for (const p of script.placeholders.known) assert.ok(text.includes('{{' + p.id + '}}: ' + T.pick(p.label)));
  assert.ok(text.includes(T.t('create.brief_no_promises')));
  assert.ok(text.trim().endsWith(T.t('create.claude_brief_request', { LANGUAGE: { key: 'create.language_es' } })));
  assert.ok(!/viral/i.test(text));
});

test('never contains the token, the igid or another person\'s username', () => {
  const text = buildClaudeBrief({ lang: 'both', idea, script, kit, topPosts, i18n: withStub('en') });
  assert.ok(text.includes('Gran partido con @ en la cancha'));
  assert.ok(!text.includes(TOKEN));
  assert.ok(!text.includes(IGID));
  assert.ok(!text.includes('comentarista_secreto'));
  assert.ok(text.includes(kit.brand.voice.en.slice(0, 40)));
});

test('at most 8,000 characters: top posts go first, then the draft is cut', () => {
  const long = { ...script, hook: { es: 'x'.repeat(9000), en: 'y'.repeat(9000) } };
  const many = Array.from({ length: 3 }, () => ({ media: media({ caption: 'z'.repeat(500) }), rate: 1, per100: 1 }));
  const text = buildClaudeBrief({ lang: 'es', idea, script: long, kit, topPosts: many, i18n: withStub('es') });
  assert.ok(text.length <= MAX_CHARS);
  assert.ok(!text.includes('zzzz'));
  assert.ok(text.trim().endsWith(i18n('es').t('create.claude_brief_request', { LANGUAGE: { key: 'create.language_es' } })));
});

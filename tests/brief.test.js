const test = require('node:test');
const assert = require('node:assert/strict');
const { buildClaudeBrief, MAX_CHARS } = require('../js/core/brief.js');
const { assembleScript, toText } = require('../js/core/script.js');
const { kit, i18n, media, NOW, FAKE_TOKEN } = require('./helpers.js');


const TOKEN = FAKE_TOKEN;
const IGID = '17841400000000099';
const template = kit.reels.find((t) => t.placeholders.length) || kit.reels[0];
const script = assembleScript({ kind: 'reel', template, hook: null, lang: 'es', kit, ctx: {} });
const idea = { id: template.id + ':default', pillar: template.pillar, templateId: template.id, format: 'reel' };
const topPosts = [
  { media: media({ id: IGID + '_1', format: 'reel', caption: 'Gran partido con @comentarista_secreto en la cancha 2 #padel', permalink: 'https://www.instagram.com/p/x?access_token=' + TOKEN, ts: NOW - 86400000 * 5 }), rate: 6.1, per100: 182 },
  { media: media({ format: 'carousel', caption: 'Reglas básicas' }), rate: 4.2, per100: 90 },
];

test('contains intro, voice, avoid list, template, draft, top posts, blanks and the request', () => {
  const T = i18n('es');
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
  const text = buildClaudeBrief({ lang: 'both', idea, script, kit, topPosts, i18n: i18n('en') });
  assert.ok(text.includes('Gran partido con @ en la cancha'));
  assert.ok(!text.includes(TOKEN));
  assert.ok(!text.includes(IGID));
  assert.ok(!text.includes('comentarista_secreto'));
  assert.ok(text.includes(kit.brand.voice.en.slice(0, 40)));
});

test('at most 8,000 characters: top posts go first, then the draft is cut', () => {
  const long = { ...script, hook: { es: 'x'.repeat(9000), en: 'y'.repeat(9000) } };
  const many = Array.from({ length: 3 }, () => ({ media: media({ caption: 'z'.repeat(500) }), rate: 1, per100: 1 }));
  const text = buildClaudeBrief({ lang: 'es', idea, script: long, kit, topPosts: many, i18n: i18n('es') });
  assert.ok(text.length <= MAX_CHARS);
  assert.ok(!text.includes('zzzz'));
  assert.ok(text.trim().endsWith(i18n('es').t('create.claude_brief_request', { LANGUAGE: { key: 'create.language_es' } })));
});

test('M3: the three posts quoted as "worked best" are the ones with the most saves and shares, not the most reach', () => {
  // Ranked by reach (as whatToDo().pulling is): the lowest-rate post comes first.
  const pulling = [
    { media: media({ caption: 'far reach low rate' }), rate: 0.4, per100: 300 },
    { media: media({ caption: 'mid reach top rate' }), rate: 7.5, per100: 120 },
    { media: media({ caption: 'mid reach second rate' }), rate: 5.0, per100: 110 },
    { media: media({ caption: 'low reach no rate' }), rate: null, per100: 100 },
    { media: media({ caption: 'low reach third rate' }), rate: 2.0, per100: 90 },
  ];
  const text = buildClaudeBrief({ lang: 'en', idea, script, kit, topPosts: pulling, i18n: i18n('en') });
  const at = (s) => text.indexOf(s);
  for (const s of ['mid reach top rate', 'mid reach second rate', 'low reach third rate']) assert.ok(at(s) > 0, s);
  assert.ok(at('mid reach top rate') < at('mid reach second rate') && at('mid reach second rate') < at('low reach third rate'));
  assert.equal(at('far reach low rate'), -1);
  assert.equal(at('low reach no rate'), -1);
});

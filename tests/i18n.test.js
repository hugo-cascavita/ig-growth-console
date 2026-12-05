const test = require('node:test');
const assert = require('node:assert/strict');
const { createI18n, formatNumber, formatDate } = require('../js/core/i18n.js');
const { kit } = require('./helpers.js');

test('t with vars in es and en', () => {
  const es = createI18n(kit.strings, 'es');
  const en = createI18n(kit.strings, 'en');
  assert.equal(es.t('create.placeholder_count', { N: 3 }), 'Faltan 3 datos por completar');
  assert.equal(en.t('create.ideas_count', { N: 4 }), '4 ideas');
  assert.equal(es.lang, 'es');
});

test('vars: numbers by locale, string keys, kit texts', () => {
  const es = createI18n(kit.strings, 'es');
  const out = es.t('posts.insight_best_format', { FORMAT: { key: 'create.formats.reel.label' }, RATE: 4.83, OTHER_RATE: 1234 });
  assert.match(out, /Reel: 4\.8 guardados/);
  assert.match(out, /1,234/);
  assert.equal(es.t('create.why_seasonal', { REASON: { key: 'create.season_reasons.weekend' } }), 'Es buen momento: llega el fin de semana.');
  assert.equal(es.t('create.why_hashtag', { HASHTAG: { es: 'padel', en: 'x' } }), 'Sale de lo que encontraste en #padel.');
  assert.match(es.t('create.ideas_count', { N: null }), /Sin dato/);
});

test('missing en falls back to es; pick never returns empty when one language exists', () => {
  const strings = { s: { a: { es: 'Hola', en: '' }, b: { es: 'Uno', en: 'One' } } };
  const en = createI18n(strings, 'en');
  assert.equal(en.t('s.a'), 'Hola');
  assert.equal(en.pick({ es: 'Solo', en: '  ' }), 'Solo');
  assert.equal(en.pick({ en: 'Only' }), 'Only');
  assert.equal(en.t('s.b'), 'One');
});

test('an unknown key is never shown as its name; it is recorded in missing', () => {
  const es = createI18n(kit.strings, 'es');
  assert.equal(es.t('home.no_such_key'), '');
  assert.equal(es.t('create.formats'), '');
  assert.ok(es.missing.has('home.no_such_key'));
  assert.equal(es.has('home.greeting_morning'), true);
  assert.equal(es.has('home.no_such_key'), false);
});

test('tn, formatNumber and formatDate', () => {
  const es = createI18n(kit.strings, 'es');
  assert.equal(es.tn('home.sample_size', 1, { N: 1 }), 'Basado en 1 publicación');
  assert.equal(es.tn('home.sample_size', 3, { N: 3 }), 'Basado en 3 publicaciones');
  assert.equal(formatNumber(1234.5, 'en', 1), '1,234.5');
  assert.equal(formatDate(new Date(2026, 10, 26), 'en'), 'November 26');
  assert.match(formatDate(new Date(2026, 10, 26), 'es'), /26 de noviembre/);
});

test('day names: lower case mid-sentence in Spanish, capitalised at a sentence start and in English', () => {
  const es = createI18n(kit.strings, 'es');
  const en = createI18n(kit.strings, 'en');
  const DAY = { key: 'create.plan_days.monday' };
  assert.match(es.t('posts.insight_best_slot', { DAY, TIME: '19:00', N: 5 }), /^Lo que publicas lunes cerca/);
  assert.match(es.t('report.next_week_2', { DAY, TIME: '19:00' }), /: lunes, cerca/);
  assert.match(es.t('create.best_time_value', { DAY, TIME: '19:00' }), /^Lunes, cerca/);
  assert.match(en.t('posts.insight_best_slot', { DAY, TIME: '7 pm', N: 5 }), /Monday/);
  assert.equal(es.t('create.plan_days.saturday'), 'Sábado', 'on its own it keeps its capital');
});

test('tn uses the singular key for 1 only when the kit has it', () => {
  const es = createI18n(kit.strings, 'es');
  assert.equal(es.tn('home.sample_size', 1, { N: 1 }), es.t('home.sample_size_one', { N: 1 }));
  assert.equal(es.tn('home.sample_size', 2, { N: 2 }), es.t('home.sample_size', { N: 2 }));
  assert.equal(es.tn('app.last_updated', 1, { TIME: 'x' }), es.t('app.last_updated', { TIME: 'x' }), 'no _one key: the key itself');
});

test('M7: relative times count 1 in the singular and case "just now" for its place', () => {
  const en = createI18n(kit.strings, 'en');
  const es = createI18n(kit.strings, 'es');
  const ref = (key, n) => ({ key, vars: { N: n }, n });
  assert.equal(en.t('app.last_updated', { TIME: ref('common.minutes_ago', 1) }), en.t('app.last_updated', { TIME: '1 minute ago' }));
  assert.equal(en.t('app.last_updated', { TIME: ref('common.days_ago', 1) }), en.t('app.last_updated', { TIME: '1 day ago' }));
  assert.equal(en.t('app.last_updated', { TIME: ref('common.hours_ago', 3) }), en.t('app.last_updated', { TIME: '3 hours ago' }));
  assert.equal(es.t('app.last_updated', { TIME: ref('common.minutes_ago', 1) }), es.t('app.last_updated', { TIME: 'hace 1 minuto' }));
  // "just now" mid-sentence is lower case in both languages; at a sentence start it has a capital.
  assert.ok(en.t('app.last_updated', { TIME: { key: 'common.just_now' } }).endsWith('just now'));
  assert.ok(es.t('app.last_updated', { TIME: { key: 'common.just_now' } }).endsWith('hace un momento'));
  const { caseForPosition } = require('../js/core/i18n.js');
  assert.equal(caseForPosition('just now', 'en', 'common.just_now', '{{TIME}}.', 'TIME'), 'Just now');
  assert.equal(caseForPosition('just now', 'en', 'common.just_now', 'Updated {{TIME}}.', 'TIME'), 'just now');
});

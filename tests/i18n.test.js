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

test('unknown key returns the key and is recorded in missing', () => {
  const es = createI18n(kit.strings, 'es');
  assert.equal(es.t('home.no_such_key'), 'home.no_such_key');
  assert.equal(es.t('create.formats'), 'create.formats');
  assert.ok(es.missing.has('home.no_such_key'));
  assert.equal(es.has('home.greeting_morning'), true);
  assert.equal(es.has('home.no_such_key'), false);
});

test('plural, formatNumber and formatDate', () => {
  const es = createI18n(kit.strings, 'es');
  assert.equal(es.plural(1, 'connect.accounts_found_one', 'connect.accounts_found_many'), 'Encontramos 1 cuenta');
  assert.equal(es.plural(3, 'connect.accounts_found_one', 'connect.accounts_found_many'), 'Encontramos 3 cuentas');
  assert.equal(formatNumber(1234.5, 'en', 1), '1,234.5');
  assert.equal(formatDate(new Date(2026, 10, 26), 'en'), 'November 26');
  assert.match(formatDate(new Date(2026, 10, 26), 'es'), /26 de noviembre/);
});

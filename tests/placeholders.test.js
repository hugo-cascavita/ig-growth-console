const test = require('node:test');
const assert = require('node:assert/strict');
const ph = require('../js/core/placeholders.js');
const { kit } = require('./helpers.js');

test('fillRuntime replaces {{N}}', () => {
  assert.equal(ph.fillRuntime('Faltan {{N}} datos', { N: '3' }), 'Faltan 3 datos');
});

test('create.placeholder_warning keeps its literal {{ }}', () => {
  const text = kit.strings.create.placeholder_warning.es;
  assert.equal(ph.fillRuntime(text, { N: '1' }), text);
  assert.ok(ph.fillRuntime(text, {}).includes('{{ }}'));
});

test('a substituted value containing {{PRICE}} is not filled again', () => {
  const out = ph.fillRuntime('"{{POST_TITLE}}" con {{RATE}}', { POST_TITLE: 'Clase a {{PRICE}}', RATE: '4.8', PRICE: '$10' });
  assert.equal(out, '"Clase a {{PRICE}}" con 4.8');
});

test('lower-case {{price}} is ignored', () => {
  assert.equal(ph.fillRuntime('a {{price}} b', { price: 'x', PRICE: 'y' }), 'a {{price}} b');
  assert.deepEqual(ph.list('a {{price}} {{PRICE}}'), ['PRICE']);
});

test('list, classify, segments, applyFills, unfilled', () => {
  const text = 'Clase {{DATE}} a {{PRICE}}; {{PRICE}} y {{NOT_IN_KIT}}';
  assert.deepEqual(ph.list(text), ['DATE', 'PRICE', 'NOT_IN_KIT']);
  const c = ph.classify(text, kit.placeholders);
  assert.deepEqual(c.known.map((k) => k.id), ['DATE', 'PRICE']);
  assert.equal(c.known[1].label.es, 'Precio');
  assert.deepEqual(c.unknown, ['NOT_IN_KIT']);
  assert.deepEqual(ph.segments('a {{X}}b'), [{ t: 'text', v: 'a ' }, { t: 'ph', id: 'X' }, { t: 'text', v: 'b' }]);
  const filled = ph.applyFills(text, { PRICE: '$40', DATE: '  ' });
  assert.equal(filled, 'Clase {{DATE}} a $40; $40 y {{NOT_IN_KIT}}');
  assert.equal(ph.unfilled(filled), 2);
  assert.equal(ph.unfilled('done'), 0);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { compile, suggestReply } = require('../js/core/replies.js');
const { kit } = require('./helpers.js');

const compiled = compile(kit.replies);
const ask = (text, uiLang = 'es', rotation = {}) => suggestReply(text, { compiled, uiLang, rotation });

test('"¿Cuánto cuesta la cancha?" -> price_court in Spanish', () => {
  const r = ask('¿Cuánto cuesta la cancha?', 'en');
  assert.equal(r.intentId, 'price_court');
  assert.equal(r.lang, 'es');
  const intent = kit.replies.intents.find((i) => i.id === 'price_court');
  assert.equal(r.text, intent.replies[0].es);
  assert.deepEqual(r.followUp, intent.follow_up);
  assert.deepEqual(r.placeholders, r.text.includes('{{PRICE}}') ? ['PRICE'] : []);
});

test('"gracias, cuánto cuesta?" -> price, not thanks', () => {
  assert.equal(ask('gracias, cuánto cuesta?').intentId, 'price_court');
});

test('spam -> no text, follow-up only, hide_or_report', () => {
  const r = ask('Free followers here, check my profile');
  assert.equal(r.intentId, 'spam_offensive');
  assert.equal(r.text, null);
  assert.equal(r.action, 'hide_or_report');
  assert.ok(r.followUp.es && r.followUp.en);
  assert.deepEqual(r.placeholders, []);
});

test('"How much?" -> English reply even with a Spanish interface', () => {
  const r = ask('How much?', 'es');
  assert.equal(r.intentId, 'price_court');
  assert.equal(r.lang, 'en');
});

test('a match in both languages uses language_hints, then the interface language', () => {
  const both = ask('$$$', 'en');
  assert.equal(both.intentId, 'price_court');
  assert.equal(both.lang, 'en');
  assert.equal(ask('$$$', 'es').lang, 'es');
  assert.equal(ask('hola $ para la cancha', 'en').lang, 'es');
});

test('rotation does not repeat the same reply twice in a row and is deterministic', () => {
  const first = ask('¿Cuánto cuesta?');
  const second = ask('¿Cuánto cuesta?', 'es', first.rotation);
  assert.notEqual(first.text, second.text);
  assert.deepEqual(second.rotation, { price_court: 2 });
  assert.deepEqual(ask('¿Cuánto cuesta?'), first);
});

test('no intent: question fallback when a question marker matches, otherwise no_match', () => {
  const q = ask('Is it hard to learn?', 'es');
  assert.equal(q.intentId, null);
  assert.equal(q.lang, 'en');
  assert.equal(q.text, kit.replies.fallback.question[0].en);
  const n = ask('ok', 'es');
  assert.equal(n.intentId, null);
  assert.equal(n.text, kit.replies.fallback.no_match[0].es);
  assert.deepEqual(n.rotation, { _no_match: 1 });
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { compile, suggestReply } = require('../js/core/replies.js');
const { kit } = require('./helpers.js');

const compiled = compile(kit.replies);
const ask = (text, uiLang = 'es', rotation = {}) => suggestReply(text, { compiled, uiLang, rotation });

test('"¿Cuánto cuesta la cancha?" -> price_court with an English reply', () => {
  const r = ask('¿Cuánto cuesta la cancha?', 'es');
  assert.equal(r.intentId, 'price_court');
  assert.equal(r.lang, 'en');
  const intent = kit.replies.intents.find((i) => i.id === 'price_court');
  assert.equal(r.text, intent.replies[0].en);
  assert.deepEqual(r.followUp, intent.follow_up, 'the follow-up keeps both languages for the interface');
  assert.deepEqual(r.placeholders, r.text.includes('{{PRICE}}') ? ['PRICE'] : []);
});

test('"gracias, cuánto cuesta?" -> price, not thanks, with an English reply', () => {
  const r = ask('gracias, cuánto cuesta?');
  assert.equal(r.intentId, 'price_court');
  assert.equal(r.lang, 'en');
  assert.equal(r.text, kit.replies.intents.find((i) => i.id === 'price_court').replies[0].en);
});

test('spam -> no text, follow-up only, hide_or_report', () => {
  const r = ask('Free followers here, check my profile');
  assert.equal(r.intentId, 'spam_offensive');
  assert.equal(r.text, null);
  assert.equal(r.action, 'hide_or_report');
  assert.ok(r.followUp.es && r.followUp.en);
  assert.deepEqual(r.placeholders, []);
});

test('replies are English whatever the interface language', () => {
  for (const ui of ['es', 'en']) {
    assert.equal(ask('How much?', ui).lang, 'en');
    assert.equal(ask('hola $ para la cancha', ui).lang, 'en');
    assert.equal(ask('ok', ui).text, kit.replies.fallback.no_match[0].en);
  }
});

test('rotation does not repeat the same reply twice in a row and is deterministic', () => {
  const first = ask('¿Cuánto cuesta?');
  const second = ask('¿Cuánto cuesta?', 'es', first.rotation);
  assert.notEqual(first.text, second.text);
  assert.deepEqual(second.rotation, { price_court: 2 });
  assert.deepEqual(ask('¿Cuánto cuesta?'), first);
});

test('no intent: English question fallback when a question marker matches, otherwise English no_match', () => {
  const q = ask('¿Es difícil aprender?', 'es');
  assert.equal(q.intentId, null);
  assert.equal(q.text, kit.replies.fallback.question[0].en);
  const n = ask('ok', 'es');
  assert.equal(n.intentId, null);
  assert.equal(n.text, kit.replies.fallback.no_match[0].en);
  assert.deepEqual(n.rotation, { _no_match: 1 });
});

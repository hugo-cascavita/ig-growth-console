const test = require('node:test');
const assert = require('node:assert/strict');
const { compile, suggestReply } = require('../js/core/replies.js');
const { kit } = require('./helpers.js');

const compiled = compile(kit.replies);
// No interface language goes in: replies are always English.
const ask = (text, rotation = {}) => suggestReply(text, { compiled, rotation });

test('"¿Cuánto cuesta la cancha?" -> price_court with an English reply', () => {
  const r = ask('¿Cuánto cuesta la cancha?');
  assert.equal(r.intentId, 'price_court');
  assert.equal(r.lang, 'en');
  const intent = kit.replies.intents.find((i) => i.id === 'price_court');
  assert.equal(r.text, intent.replies[0].en);
  assert.deepEqual(r.followUp, intent.follow_up, 'the follow-up keeps both languages for the interface');
  // No reply carries a price or a price fill-in (Chairman, 2026-12-05).
  assert.ok(!r.text.includes('{{PRICE}}'));
  assert.ok(!r.placeholders.includes('PRICE'));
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

test('replies are always English', () => {
  assert.equal(ask('How much?').lang, 'en');
  assert.equal(ask('hola $ para la cancha').lang, 'en');
  assert.equal(ask('ok').text, kit.replies.fallback.no_match[0].en);
});

test('rotation does not repeat the same reply twice in a row and is deterministic', () => {
  const first = ask('¿Cuánto cuesta?');
  const second = ask('¿Cuánto cuesta?', first.rotation);
  assert.notEqual(first.text, second.text);
  assert.deepEqual(second.rotation, { price_court: 2 });
  assert.deepEqual(ask('¿Cuánto cuesta?'), first);
});

test('"¿Es difícil aprender?" -> beginner (replies.json 1.5)', () => {
  assert.equal(ask('¿Es difícil aprender?').intentId, 'beginner');
});

test('no intent: English question fallback when a question marker matches, otherwise English no_match', () => {
  // "¿Es difícil aprender?" is the beginner intent since replies.json 1.5; a question no intent covers:
  const q = ask('¿Qué clase de golpe es ese?');
  assert.equal(q.intentId, null);
  assert.equal(q.text, kit.replies.fallback.question[0].en);
  const n = ask('ok');
  assert.equal(n.intentId, null);
  assert.equal(n.text, kit.replies.fallback.no_match[0].en);
  assert.deepEqual(n.rotation, { _no_match: 1 });
});

// The copywriter's cases for the narrowed match patterns (tests/fixtures/reply-cases.json, from
// replies.json 2026-12-04): every comment gets its intent, or the question / no-match fallback,
// and the reply is the English text of that intent (or fallback).
test('every fixture comment gets its expected intent and the English reply', () => {
  const cases = require('./fixtures/reply-cases.json');
  assert.ok(cases.length >= 20, 'the fixture has cases');
  const wrong = [];
  for (const c of cases) {
    const r = ask(c.comment);
    const got = r.intentId || (compiled.question && compiled.question.test(c.comment.toLowerCase()) ? '_question' : '_no_match');
    if (got !== c.expected_intent) { wrong.push(c.comment + ' -> ' + got + ' (expected ' + c.expected_intent + ')'); continue; }
    assert.equal(r.lang, 'en', c.comment);
    const list = got === '_question' ? kit.replies.fallback.question
      : got === '_no_match' ? kit.replies.fallback.no_match
        : kit.replies.intents.find((i) => i.id === got).replies;
    assert.equal(r.text, list.length ? list[0].en : null, c.comment + ': the first English reply');
  }
  assert.deepEqual(wrong, []);
});

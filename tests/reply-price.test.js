// Rule (Chairman, 2026-12-05): a suggested comment reply never carries a price or a price fill-in.
// PRICE stays a manager placeholder in scripts and captions; only replies are covered here.
const test = require('node:test');
const assert = require('node:assert/strict');
const shell = require('./shell.js');
const { compile, suggestReply } = require('../js/core/replies.js');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { ROOT, kit, i18n } = require('./helpers.js');

const { all, byTestid, click, settle } = shell;
const compiled = compile(kit.replies);
// The one price pattern, the build's own (scripts/build-kit.mjs).
let PRICE_IN_TEXT;
test.before(async () => {
  ({ PRICE_IN_TEXT } = await import(pathToFileURL(path.join(ROOT, 'scripts', 'build-kit.mjs')).href));
});
const PRICE_QUESTION = /cu[aá]nto|how much|price|precio|cost|tarifa|\$|€/i;

const cases = require('./fixtures/reply-cases.json');
const priceQuestions = cases.map((c) => c.comment).filter((s) => PRICE_QUESTION.test(s))
  .concat(['How much is the Bullpadel racket in the pro shop?', '¿Cuánto cuesta la paleta Bullpadel en la tienda?', 'Price of the grips at the shop?']);

// Every reply the app can propose for a comment: the first suggestion and each one rotation brings.
function everyReply(comment) {
  const out = [];
  let rotation = {};
  for (let i = 0; i < 6; i++) {
    const r = suggestReply(comment, { compiled, rotation });
    out.push(r);
    rotation = r.rotation;
  }
  return out;
}

test('price questions (fixture + pro shop): no suggested reply carries {{PRICE}} or an amount, in either interface language', () => {
  assert.ok(priceQuestions.length >= 5, 'the fixture has price questions: ' + priceQuestions.length);
  const bad = [];
  for (const q of priceQuestions) {
    for (const r of everyReply(q)) {
      if (r.text && PRICE_IN_TEXT.test(r.text)) bad.push(q + ' -> ' + r.text);
      if (r.placeholders.includes('PRICE')) bad.push(q + ' -> PRICE fill-in');
      for (const lang of ['es', 'en']) {
        const note = r.followUp ? i18n(lang).pick(r.followUp) : '';
        if (note.includes('{{PRICE}}')) bad.push(q + ' -> follow-up (' + lang + ') ' + note);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('no intent or fallback in the kit can propose a price', () => {
  const texts = kit.replies.intents.flatMap((i) => i.replies).concat(...Object.values(kit.replies.fallback));
  const bad = texts.flatMap((r) => ['es', 'en'].map((L) => r[L])).filter((s) => PRICE_IN_TEXT.test(String(s || '')));
  assert.deepEqual(bad, []);
  assert.deepEqual(kit.replies.intents.filter((i) => i.placeholders.includes('PRICE')).map((i) => i.id), []);
});

for (const lang of ['en', 'es']) {
  test('Comments, example data (' + lang + '): no suggested reply shows a Price fill-in', async () => {
    const app = shell.boot({ hash: '#/comments', only: 'comments' });
    await settle(150);
    if (lang !== 'en') click(byTestid(app.document.getElementById('header'), 'lang-' + lang)[0]);
    await settle(50);
    assert.equal(app.ctx.i18n.lang, lang);
    const label = kit.placeholders.find((p) => p.id === 'PRICE').label[lang];
    const cards = byTestid(app.main(), 'comment-card');
    assert.ok(cards.length > 0, 'the example has comments');
    assert.ok(cards.some((c) => PRICE_QUESTION.test(byTestid(c, 'comment-text')[0].textContent)), 'one asks a price');
    let chipsSeen = 0;
    for (const card of cards) {
      const sugg = byTestid(card, 'suggestion')[0];
      if (!sugg) continue;
      assert.ok(!sugg.textContent.includes(label), 'suggestion shows no "' + label + '": ' + sugg.textContent);
      assert.ok(!PRICE_IN_TEXT.test(sugg.textContent), sugg.textContent);
      const use = byTestid(card, 'use-suggestion')[0];
      if (!use) continue;
      click(use);
      await settle(5);
      const chips = all(card, (n) => n.attrs && n.attrs['data-testid'] === 'placeholder-chip');
      chipsSeen += chips.length;
      assert.ok(!chips.some((c) => String(c.attrs['aria-label'] || c.textContent).startsWith(label)), 'no ' + label + ' chip');
      assert.ok(!byTestid(card, 'reply-text')[0].value.includes('{{PRICE}}'));
    }
    assert.ok(chipsSeen > 0, 'fill-in chips do render for other placeholders, so the check can see one');
  });
}

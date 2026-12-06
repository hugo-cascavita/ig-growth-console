const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { ROOT, kit } = require('./helpers.js');

const load = () => import(pathToFileURL(path.join(ROOT, 'scripts', 'build-kit.mjs')).href);
const clone = (o) => JSON.parse(JSON.stringify(o));

test('the kit validates: ids resolve, both languages, beats contiguous', async () => {
  const b = await load();
  assert.deepEqual(b.validateKit(b.readSources()), []);
});

test('js/kit.generated.js is up to date and is the same with CRLF sources', async () => {
  const b = await load();
  const src = b.readSources();
  const { source } = b.buildKitSource(src);
  assert.equal(fs.readFileSync(b.OUT_FILE, 'utf8').replace(/\r\n?/g, '\n'), source);
  assert.equal(b.renderKit(b.assembleKit({ ...src, brandMd: src.brandMd.replace(/\n/g, '\r\n') })), source);
});

test('no "viral" anywhere in the generated kit', () => {
  assert.ok(!/viral/i.test(JSON.stringify(kit)));
});

test('the generated kit has every section and the brand voice in both languages', () => {
  for (const k of ['strings', 'pillars', 'hooks', 'reels', 'posts', 'stories', 'captions', 'hashtags', 'replies', 'placeholders', 'peers', 'brand', 'playbook', 'version']) assert.ok(kit[k], k);
  assert.match(kit.brand.voice.es, /De tú/);
  assert.match(kit.brand.voice.en, /Plain, friendly US English/);
  assert.ok(kit.brand.avoid.es.length >= 5 && kit.brand.avoid.en.length >= 5);
  assert.ok(kit.brand.avoid.es.some((x) => /garantizado/.test(x)));
  assert.equal(kit.strings._meta, undefined);
  assert.match(kit.playbook.es, /^# /);
  assert.match(kit.playbook.en, /^# /);
});

test('catches a caption that does not end with its call to action', async () => {
  const b = await load();
  const src = b.readSources();
  const bad = clone(src);
  bad.captions.templates[0].body.es += ' ¡Y algo más al final!';
  assert.ok(b.validateKit(bad).some((e) => e.includes(bad.captions.templates[0].id + '.body.es does not end')));
  assert.equal(b.captionEndsWithCta('Texto. Reserva tu cancha en Playtomic. 🎾', 'Reserva tu cancha en Playtomic.'), true);
});

test('catches "viral", a missing language, an unknown id and a gap between beats', async () => {
  const b = await load();
  const bad = clone(b.readSources());
  bad.hooks.hooks[0].text.en = 'This will go viral';
  bad.hooks.hooks[1].text.es = '';
  bad.reels.templates[0].cta_id = 'no_such_cta';
  bad.reels.templates[1].beats[1].start += 1;
  bad.strings.common.yes = { es: 'Sí' };
  bad.strings.common.no = { es: 'No {{N}}', en: 'No' };
  bad.pillars.pillars[0].keywords = { es: ['clase'] };
  bad.playbook.en = '';
  bad.hooks.hooks[2].templates = ['no_such_template'];
  bad.hooks.hooks[3].in_rotation = 'no';
  const errors = b.validateKit(bad).join('\n');
  assert.match(errors, /contains "viral"/);
  assert.match(errors, /hooks\[1\]\.text is missing "es"/);
  assert.match(errors, /unknown cta_id "no_such_cta"/);
  assert.match(errors, /should start at/);
  assert.match(errors, /common\.yes is missing "en"/);
  assert.match(errors, /common\.no has different placeholders/);
  assert.match(errors, /keywords must be/);
  assert.match(errors, /playbook is missing "en"/);
  assert.match(errors, /unknown template "no_such_template"/);
  assert.match(errors, /in_rotation must be true or false/);
});

test('M14: the strict hook rule is checked when the kit is built', async () => {
  const b = await load();
  const src = b.readSources();
  const reel = src.reels.templates.find((t) => Array.isArray(t.hook_types) && t.hook_types.length);
  const hookFor = (extra) => ({ ...src.hooks.hooks.find((h) => h.in_rotation !== false), id: 'h_test', pillar: reel.pillar, formats: ['reel'], type: reel.hook_types[0], templates: [reel.id], ...extra });
  const errorsWith = (h) => {
    const bad = clone(src);
    bad.hooks.hooks.push(h);
    return b.validateKit(bad).filter((e) => e.includes('h_test')).join('\n');
  };
  assert.equal(errorsWith(hookFor({})), '', 'a hook that follows the rule passes');
  assert.match(errorsWith(hookFor({ templates: [] })), /templates must be a non-empty list/);
  assert.match(errorsWith(hookFor({ templates: undefined })), /templates must be a non-empty list/, 'a hook in rotation must list templates');
  assert.equal(errorsWith(hookFor({ templates: undefined, in_rotation: false })), '', 'one out of rotation need not');
  assert.match(errorsWith(hookFor({ templates: ['no_such_template'] })), /unknown template "no_such_template"/);
  const otherPillar = src.pillars.pillars.map((p) => p.id).find((p) => p !== reel.pillar);
  assert.match(errorsWith(hookFor({ pillar: otherPillar })), /has pillar/);
  assert.match(errorsWith(hookFor({ formats: ['story'] })), /is a reel, not one of the hook's formats/);
  const otherType = [...new Set(src.hooks.hooks.map((h) => h.type))].find((x) => !reel.hook_types.includes(x));
  assert.match(errorsWith(hookFor({ type: otherType })), /is not in template .* hook_types/);
  assert.equal(errorsWith(hookFor({ type: otherType, in_rotation: false })), '', 'out of rotation: the type is not checked');
});

test('no suggested reply carries a price: {{PRICE}}, a currency amount or PRICE in placeholders fails the build', async () => {
  const b = await load();
  const bad = clone(b.readSources());
  const price = bad.replies.intents.find((i) => i.id === 'price_court');
  price.replies[0].en = 'A court is {{PRICE}} an hour.';
  price.replies[1].es = 'La cancha cuesta $40 la hora.';
  price.placeholders = ['PRICE'];
  bad.replies.fallback.question[0].en = 'From € 15. DM us.';
  price.follow_up.es = 'Mándale {{PRICE}} por DM.';
  const errors = b.validateKit(bad).join('\n');
  assert.match(errors, /price_court\.replies\[0\]: en text states a price/);
  assert.match(errors, /price_court\.replies\[1\]: es text states a price/);
  assert.match(errors, /price_court: lists PRICE in placeholders/);
  assert.match(errors, /fallback\.question\[0\]: en text states a price/);
  assert.match(errors, /price_court\.follow_up\.es: contains \{\{PRICE\}\}/);
  // A follow-up note may talk about the price in words: it is for her, not posted.
  const ok = clone(b.readSources());
  ok.replies.intents.find((i) => i.id === 'price_court').follow_up.en = 'Send the confirmed current price by DM.';
  assert.deepEqual(b.validateKit(ok), []);
});

test('the price pattern catches amounts in words and signs, and leaves plain numbers alone', async () => {
  const b = await load();
  const prices = ['La cancha cuesta 40 dólares la hora.', 'A court is 40 dollars an hour.', 'USD 40', '40 USD', '40$', '$  40',
    '40 bucks', 'US$10', '40 pesos', '$20', '€ 15', 'A court is {{PRICE}}.', 'A court is {{ PRICE }}.'];
  const plain = ['las 7:00', '2 courts', 'under 12s', '5 indoor courts', '7377 Riviera Blvd', '33023'];
  assert.deepEqual(prices.filter((s) => !b.PRICE_IN_TEXT.test(s)), [], 'every amount is caught');
  assert.deepEqual(plain.filter((s) => b.PRICE_IN_TEXT.test(s)), [], 'plain numbers pass');
  // Each amount fails the build as a reply text; each plain number passes.
  for (const s of prices) {
    const bad = clone(b.readSources());
    bad.replies.intents.find((i) => i.id === 'price_court').replies[0].en = s;
    assert.match(b.validateKit(bad).join('\n'), /price_court\.replies\[0\]: en text states a price/, s);
  }
  for (const s of plain) {
    const ok = clone(b.readSources());
    ok.replies.intents.find((i) => i.id === 'price_court').replies[0].en = s;
    assert.deepEqual(b.validateKit(ok), [], s);
  }
  // The follow-up check uses the same {{PRICE}} pattern, spaces tolerated.
  const note = clone(b.readSources());
  note.replies.intents.find((i) => i.id === 'price_court').follow_up.en = 'Send {{ PRICE }} by DM.';
  assert.match(b.validateKit(note).join('\n'), /price_court\.follow_up\.en: contains \{\{PRICE\}\}/);
});

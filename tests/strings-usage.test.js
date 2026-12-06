const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, kit } = require('./helpers.js');
const { DAY_KEYS } = require('../js/core/util.js');

const SECTIONS = Object.keys(kit.strings);
const FILES = [
  ...fs.readdirSync(path.join(ROOT, 'js', 'core')).map((f) => path.join('js', 'core', f)),
  path.join('js', 'api.js'),
  path.join('js', 'demo.js'),
  path.join('js', 'ui.js'),
  path.join('js', 'drill.js'),
  path.join('js', 'app.js'),
  ...fs.readdirSync(path.join(ROOT, 'js', 'screens')).filter((f) => f.endsWith('.js')).map((f) => path.join('js', 'screens', f)),
];

function lookup(key) {
  return key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), kit.strings);
}

function literalKeys() {
  const used = new Map();
  for (const file of FILES) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const m of src.matchAll(/'([a-z_]+(?:\.[a-z0-9_]+)+)'(?!\s*\+)/g)) {
      if (SECTIONS.includes(m[1].split('.')[0])) used.set(m[1], file);
    }
  }
  return used;
}

// Keys the code builds from a prefix and a value, expanded over every value it can produce.
function dynamicKeys() {
  const formats = kit.pillars.formats.map((f) => f.id);
  const stickers = new Set();
  kit.stories.forEach((s) => s.frames.forEach((f) => f.sticker && f.sticker.type !== 'none' && stickers.add(f.sticker.type)));
  const parts = ['morning', 'midday', 'evening', 'night'];
  return [
    ...formats.map((f) => 'create.formats.' + f + '.label'),
    ...kit.pillars.pillars.map((p) => 'create.themes.' + p.id + '.label'),
    ...['weekday', 'weekend'].flatMap((d) => parts.map((p) => 'home.slot_' + d + '_' + p)),
    ...['none', 'few', 'many'].flatMap((b) => ['home.tags_' + b, 'home.tags_' + b + '_thing']),
    ...['es', 'en', 'both'].map((l) => 'create.language_' + l),
    ...[...stickers].map((s) => 'create.sticker_types.' + s),
    ...DAY_KEYS.map((d) => 'create.plan_days.' + d),
    ...[7, 28, 90].map((n) => 'app.range_' + n),
    ...['es', 'en'].map((l) => 'app.language_' + l),
    ...['ok', 'fail', 'waiting'].map((s) => 'connect.check_' + s),
    ...DAY_KEYS.map((d) => 'create.plan_days_short.' + d),
    ...[7, 28, 90].map((n) => 'results.range_' + n),
    // Optional: a local or padel hashtag set shows a title only when the kit has its key.
    ...kit.hashtags.sets.filter((s) => s.type === 'local' || s.type === 'padel').map((s) => 'hashtags.set_' + s.id).filter((k) => lookup(k)),
  ];
}

// Every key the code builds as 'prefix.' + value must have that prefix expanded above.
function dynamicPrefixes() {
  const found = new Map();
  for (const file of FILES) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const m of src.matchAll(/'([a-z_]+\.[a-z0-9_.]*)'\s*\+/g)) {
      if (SECTIONS.includes(m[1].split('.')[0])) found.set(m[1], file);
    }
  }
  return found;
}

function pendingKeys() {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'MISSING-STRINGS-engineering.md'), 'utf8');
  return new Set([...doc.matchAll(/^\| `([a-z0-9_.]+)`/gm)].map((m) => m[1]));
}

// No key is ever shown raw (i18n renders a missing one as nothing), so a key the kit lacks fails
// here, pending or not: the pending table in docs/MISSING-STRINGS-engineering.md only says who
// writes it.
test('every string key the code uses is in the kit with es and en', () => {
  const pending = pendingKeys();
  const used = [...literalKeys().keys(), ...dynamicKeys()];
  assert.ok(used.length > 50, 'the scan found the keys');
  const missing = [];
  for (const key of new Set(used)) {
    const v = lookup(key);
    if (v && typeof v.es === 'string' && typeof v.en === 'string') continue;
    missing.push(pending.has(key) ? key + ' (pending)' : key);
  }
  assert.deepEqual(missing, []);
});

test('every key built from a prefix is covered by the expanded list', () => {
  const expanded = dynamicKeys();
  const uncovered = [...dynamicPrefixes().entries()]
    .filter(([prefix]) => !expanded.some((k) => k.startsWith(prefix)))
    .map(([prefix, file]) => prefix + ' in ' + file);
  assert.deepEqual(uncovered, []);
});

test('pending keys the kit now has are reported, so the list can be trimmed', (t) => {
  const stale = [...pendingKeys()].filter((key) => lookup(key));
  if (stale.length) t.diagnostic('now in the kit, remove from the pending list: ' + stale.join(', '));
});

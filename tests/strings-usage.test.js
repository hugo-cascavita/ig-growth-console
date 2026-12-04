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
  ];
}

function pendingKeys() {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'MISSING-STRINGS-engineering.md'), 'utf8');
  return new Set([...doc.matchAll(/^\| `([a-z0-9_.]+)`/gm)].map((m) => m[1]));
}

test('every string key the code uses is in the kit with es and en (pending keys only warn)', (t) => {
  const pending = pendingKeys();
  const used = [...literalKeys().keys(), ...dynamicKeys()];
  assert.ok(used.length > 50, 'the scan found the keys');
  const unknown = [];
  const waiting = [];
  for (const key of new Set(used)) {
    const v = lookup(key);
    if (v && typeof v.es === 'string' && typeof v.en === 'string') continue;
    (pending.has(key) ? waiting : unknown).push(key);
  }
  if (waiting.length) t.diagnostic('pending in docs/MISSING-STRINGS-engineering.md: ' + waiting.join(', '));
  assert.deepEqual(unknown, []);
});

test('pending keys the kit now has are reported, so the list can be trimmed', (t) => {
  const stale = [...pendingKeys()].filter((key) => lookup(key));
  if (stale.length) t.diagnostic('now in the kit, remove from the pending list: ' + stale.join(', '));
});

test('season reasons exist for ideas.rankIdeas()', () => {
  const reasons = kit.strings.create.season_reasons;
  assert.ok(Object.keys(reasons).length > 0);
  for (const v of Object.values(reasons)) assert.ok(v.es && v.en);
});

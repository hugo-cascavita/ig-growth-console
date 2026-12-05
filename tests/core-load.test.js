const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT } = require('./helpers.js');

// The order index.html must use: each module reads its dependencies from window.OPS at load.
const ORDER = [
  'kit.generated.js',
  'core/util.js', 'core/placeholders.js', 'core/i18n.js', 'core/analysis.js', 'core/ideas.js',
  'core/script.js', 'core/replies.js', 'core/brief.js', 'core/plan.js', 'core/storage.js',
  'api.js', 'demo.js',
];

function browser() {
  const window = { URL, URLSearchParams, console, setTimeout, clearTimeout };
  window.self = window;
  window.window = window;
  vm.createContext(window);
  for (const file of ORDER) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', file), 'utf8'), window, { filename: file });
  }
  return window;
}

test('every core file in js/core is in the load order', () => {
  const core = fs.readdirSync(path.join(ROOT, 'js', 'core')).map((f) => 'core/' + f).sort();
  assert.deepEqual(ORDER.filter((f) => f.startsWith('core/')).sort(), core);
});

test('as classic scripts the modules land on window.OPS and the kit on window.OPS_KIT', () => {
  const w = browser();
  assert.deepEqual(Object.keys(w.OPS).sort(), [
    'analysis', 'api', 'brief', 'demo', 'i18n', 'ideas', 'placeholders', 'plan', 'replies', 'script', 'storage', 'util',
  ]);
  assert.ok(w.OPS_KIT.strings.app.name.es);
  assert.equal(w.module, undefined);
});

test('the browser copies work end to end on the demo data', async () => {
  const w = browser();
  const { OPS, OPS_KIT: kit } = w;
  const now = new Date(2026, 11, 3, 15).getTime();
  const api = OPS.api.createApi({ fetch: OPS.demo.createDemoFetch({ kit, now }), token: OPS.demo.TOKEN, igid: OPS.demo.IGID, now: () => now });
  const profile = await api.loadProfile();
  const { media } = await api.loadMedia(60);
  const list = OPS.analysis.normalize(media, profile.followers_count, kit);
  const result = OPS.analysis.whatToDo(list, { followers: profile.followers_count, now, kit });
  assert.equal(result.keep.length, 1);
  const T = OPS.i18n.createI18n(kit.strings, 'es');
  const line = T.t(result.keep[0].stringKey, result.keep[0].vars);
  assert.ok(line.startsWith('El tema Aprende pádel supera tu promedio'), line);
  assert.ok(!line.includes('{{'), line);
});

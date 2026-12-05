const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT, i18n, NOW, DAY } = require('./helpers.js');
const util = require('../js/core/util.js');
const analysis = require('../js/core/analysis.js');
const { formatNumber, formatDate, formatTime } = require('../js/core/i18n.js');

// The screens are classic browser scripts; load them into a sandbox with the core modules.
function loadScreens() {
  const window = { OPS: { util, analysis, script: require('../js/core/script.js') } };
  const sandbox = { window, document: {} };
  vm.createContext(sandbox);
  for (const f of ['results.js', 'report.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'screens', f), 'utf8'), sandbox, { filename: f });
  }
  return window.OPS.screens;
}

function tr(lang) {
  const I = i18n(lang);
  return { t: I.t, tn: I.tn, number: (n, d) => formatNumber(n, lang, d), date: (d, o) => formatDate(d, lang, o), time: (v) => formatTime(v, lang) };
}

const FULL = {
  username: 'club.padel.demo', start: NOW - 7 * DAY, end: NOW - DAY,
  followers: 2340, net: 45, reach: 13000, prevReach: 12000, profileVisits: null,
  postsCount: 4, best: { title: 'Un globo bien hecho', rate: 6.44 },
  findings: [{ key: 'posts.insight_no_difference' }],
  comments: { received: 14, answered: 1 }, tagged: 2,
  next: { reels: 2, theme: { key: 'create.themes.aprende.label' }, bestTime: { dayKey: 'monday', time: '19:00' }, storyDays: 5 },
};

test('report text: every section in Spanish and English, no raw keys or blanks', () => {
  const { report } = loadScreens();
  for (const lang of ['es', 'en']) {
    const text = report.text(FULL, tr(lang));
    assert.doesNotMatch(text, /\{\{|undefined|NaN|null|\b(report|results|create)\.[a-z_]+/, lang);
    assert.match(text, /@club\.padel\.demo/);
    assert.match(text, /2[.,]340/);
    assert.match(text, /13[.,]000/);
    assert.match(text, /6[.,]4/);
    assert.match(text, /7:00\s?(PM|p\.\s?m\.)/, 'one 12-hour time format');
    assert.ok(text.endsWith(tr(lang).t('report.footer')), lang);
  }
});

test('report text: a line whose number is missing is left out, never shown as 0', () => {
  const { report } = loadScreens();
  const T = tr('es');
  const text = report.text({
    ...FULL, net: null, reach: null, prevReach: null, comments: null, tagged: null, findings: [],
    next: { reels: 0, theme: null, bestTime: null, storyDays: 0 },
  }, T);
  assert.doesNotMatch(text, /Seguidores ganados|Personas alcanzadas|Comentarios:|PRÓXIMA SEMANA|COMUNIDAD|LO QUE DICEN/);
  assert.match(text, /Seguidores: 2,340 \(No hay periodo anterior para comparar\)/);
  assert.doesNotMatch(text, /Visitas al perfil/, 'profile visits are hidden when Meta returns nothing');
});

test('report text: a week with no posts says so instead of a best post', () => {
  const { report } = loadScreens();
  const T = tr('en');
  const text = report.text({ ...FULL, postsCount: 0, best: null }, T);
  assert.match(text, new RegExp(T.t('report.line_no_posts')));
  assert.doesNotMatch(text, /Best performer/);
});

test('followers line: daily new followers walk back from today\'s total', () => {
  const { results } = loadScreens();
  const values = [{ t: 'a', v: 3 }, { t: 'b', v: 5 }, { t: 'c', v: 2 }];
  assert.deepEqual([...results.followerLine(values, 100).map((p) => p.v)], [93, 98, 100]);
  assert.equal(results.followerLine(values, null), null, 'no profile: no line (bars of new followers instead)');
});

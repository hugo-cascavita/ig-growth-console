// D6: the Claude brief copied from the script view quotes her posts with the most saves and shares
// (as the Posts list ranks them), through the real Create screen on the example data.
const test = require('node:test');
const assert = require('node:assert/strict');
const shell = require('./shell.js');
const { i18n } = require('./helpers.js');

const { byTestid, click, settle } = shell;
const EN = i18n('en');

test('D6: the brief\'s first "worked best" post is the top save-and-share post of her list (28 days, example)', async () => {
  const app = shell.boot({ hash: '#/create', only: 'create' });
  await settle(150);
  app.ctx.setRange(28);
  await settle(150);
  let copied = null;
  app.window.isSecureContext = true;
  app.window.navigator.clipboard = { writeText: (t) => { copied = t; return Promise.resolve(); } };
  const tpl = app.window.OPS_KIT.reels[0];
  app.window.location.hash = '#/create/script/' + encodeURIComponent(tpl.id + ':default') + '?lang=en';
  app.fire('hashchange');
  await settle(30);
  click(byTestid(app.main(), 'claude')[0]);
  await settle(10);
  assert.ok(copied, 'the brief was copied');
  const head = EN.t('create.brief_h_top_posts');
  const section = copied.split('\n\n').find((p) => p.startsWith(head));
  assert.ok(section, 'the brief has the "worked best" section');
  const lines = section.split('\n').slice(1);
  assert.equal(lines.length, 3);

  // The Posts list's order: saves and shares per 100 people reached, highest first (settled posts).
  const A = app.window.OPS.analysis;
  const now = Date.now();
  const ranked = app.ctx.analysis.list.filter((m) => m.reach > 0 && A.rate(m) != null && now - m.ts >= A.THRESHOLDS.minAgeHours * 3600000)
    .sort((a, b) => A.rate(b) - A.rate(a));
  const best = ranked[0];
  const rateText = (m) => app.ctx.number(A.rate(m), 1);
  assert.ok(lines[0].includes(rateText(best)), lines[0] + ' should quote ' + rateText(best));
  const caption = String(best.caption || '').replace(/\s+/g, ' ').trim().slice(0, 30);
  assert.ok(lines[0].includes(caption.replace(/@[\p{L}\p{N}_.]+/gu, '@')), 'the same post');
  // And it beats every post "pulling people in" quotes when they differ.
  const pullMax = Math.max(...app.ctx.analysis.result.pulling.map((p) => p.rate || 0));
  assert.ok(A.rate(best) >= pullMax);
});

// QA: a time that ends in a period ("7:00 p.m.") before a sentence-ending period gives one period,
// never "p.m..". Fixed once, in i18n.t(); checked on every rendered best-time sentence.
const test = require('node:test');
const assert = require('node:assert/strict');
const shell = require('./shell.js');
const { i18n } = require('./helpers.js');

const { all, byTestid, click, settle } = shell;

test('i18n.t: a value ending in a period before the text\'s own period ends the sentence once', () => {
  const ES = i18n('es');
  const time = ES.formatTime(19);
  assert.ok(time.endsWith('.'), 'the Spanish time ends in a period: ' + time);
  const s = ES.t('results.sowhat_online', { DAY: { key: 'create.plan_days.wednesday' }, TIME: time });
  assert.ok(s.endsWith(time), s);
  assert.ok(s.includes('miércoles'), s);
  assert.ok(!s.includes('..'), s);
  // Mid-sentence the value is untouched.
  assert.ok(ES.t('create.best_time_value', { DAY: { key: 'create.plan_days.wednesday' }, TIME: time }).endsWith(time));
});

const sowhats = (root) => all(root, (n) => /(^| )(sowhat-text|chart-note)( |$)/.test(String(n.className || ''))).map((n) => n.textContent);

for (const lang of ['es', 'en']) {
  for (const range of [7, 28, 90]) {
    test('no rendered best-time sentence contains ".." (' + lang + ', ' + range + ' days)', async () => {
      const app = shell.boot({ hash: '#/results' });
      await settle(150);
      if (lang !== 'en') click(byTestid(app.document.getElementById('header'), 'lang-' + lang)[0]);
      app.ctx.setRange(range);
      await settle(150);
      assert.equal(app.ctx.i18n.lang, lang);
      const OPS = app.window.OPS;
      const now = Date.now();
      const bt = OPS.screens.results.shared.bestTime(app.ctx, now);
      const seen = [];

      // Results "When should I post?" and the best slots card.
      app.window.location.hash = '#/results';
      app.fire('hashchange');
      await settle(20);
      seen.push(...sowhats(app.main()));

      // The script screen and the copied script.
      app.window.isSecureContext = true;
      let copied = null;
      app.window.navigator.clipboard = { writeText: (t) => { copied = t; return Promise.resolve(); } };
      const tpl = app.window.OPS_KIT.reels[0];
      app.window.location.hash = '#/create/script/' + encodeURIComponent(tpl.id + ':default') + '?lang=en';
      app.fire('hashchange');
      await settle(30);
      const line = byTestid(app.main(), 'best-time')[0].textContent;
      seen.push(line);
      click(byTestid(app.main(), 'copy-script')[0]);
      await settle(10);
      const anyway = byTestid(app.window.document.body, 'copy-anyway')[0];
      if (anyway) { click(anyway); await settle(10); }
      assert.ok(copied && copied.includes(line), 'the copied script has the best-time line');

      // The weekly report.
      const report = OPS.screens.report.text(OPS.screens.report.model(app.ctx, null, now), app.ctx);
      if (bt) {
        const next = OPS.script.bestTimeText(bt, { t: app.ctx.t, formatTime: app.ctx.time }, 'report.next_week_2');
        assert.ok(report.includes(next), report);
        seen.push(next);
      }

      assert.ok(seen.length >= 3);
      const bad = seen.concat(copied.split('\n'), report.split('\n')).filter((s) => /[^.]\.\.(?!\.)/.test(s));
      assert.deepEqual(bad, []);
    });
  }
}

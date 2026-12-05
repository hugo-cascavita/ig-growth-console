// N2: one "best time" rule everywhere. On the example data, the script's "Best time to post", the
// weekly report's line, the plan add sheet's "Good time" and the Results cards all name the same
// day and hour, with the wording of its source (her posts, or followers online).
const test = require('node:test');
const assert = require('node:assert/strict');
const shell = require('./shell.js');
const { i18n } = require('./helpers.js');

const { all, byTestid, settle } = shell;
const EN = i18n('en');
const sowhatOf = (root, testid) => {
  const card = byTestid(root, testid)[0];
  const p = card && all(card, (n) => String(n.className || '').split(' ').includes('sowhat-text'))[0];
  return p ? p.textContent : null;
};

for (const range of [7, 28, 90]) {
  test('N2: script, weekly report, plan sheet and Results agree on the best time (example, ' + range + ' days)', async () => {
    const app = shell.boot({ hash: '#/results', only: 'results' });
    await settle(150);
    app.ctx.setRange(range);
    await settle(150);
    const OPS = app.window.OPS;
    const now = Date.now();
    const bt = OPS.screens.results.shared.bestTime(app.ctx, now);
    const time = bt && EN.formatTime(bt.time);
    const day = bt && { key: 'create.plan_days.' + bt.dayKey };

    // Results: a posts slot is claimed only when the rule says posts; the online card names the same peak otherwise.
    app.window.location.hash = '#/results';
    app.fire('hashchange');
    await settle(20);
    const slots = sowhatOf(app.main(), 'chart-slots');
    if (bt && bt.source === 'posts') {
      assert.ok(slots && slots.startsWith(EN.t('posts.insight_best_slot', { DAY: day, TIME: time, N: app.ctx.number(Math.round(bt.avg)) })), slots);
    } else {
      assert.equal(slots, null, 'no best slot claimed from posts');
      if (bt) assert.equal(sowhatOf(app.main(), 'chart-online'), EN.t('results.sowhat_online', { DAY: day, TIME: time }));
    }

    // Script view.
    const line = OPS.script.bestTimeText(bt, app.ctx.i18n);
    assert.equal(OPS.screens.create.shared.bestTime(app.ctx).time, bt && bt.time);
    // Weekly report.
    const report = OPS.screens.report.text(OPS.screens.report.model(app.ctx, null, now), app.ctx);
    if (bt) assert.ok(report.includes(OPS.script.bestTimeText(bt, { t: app.ctx.t, formatTime: app.ctx.time }, 'report.next_week_2')), report);
    // Plan add sheet / week suggestions.
    const slotLine = OPS.screens.create.shared.slotText(app.ctx, OPS.screens.create.shared.bestTime(app.ctx));
    if (bt) {
      assert.equal(slotLine, EN.t(bt.source === 'posts' ? 'plan.suggested_slot_posts' : 'plan.suggested_slot', { TIME: time }));
      assert.equal(line, bt.source === 'posts' ? EN.t('create.best_time_value', { DAY: day, TIME: time }) : EN.t('results.sowhat_online', { DAY: day, TIME: time }));
    } else {
      assert.equal(slotLine, null);
      assert.equal(line, EN.t('create.best_time_unknown'));
    }
  });
}

test('N2: the script view shows that same line', async () => {
  const app = shell.boot({ hash: '#/create', only: 'create' });
  await settle(150);
  const tpl = app.window.OPS_KIT.reels[0];
  app.window.location.hash = '#/create/script/' + encodeURIComponent(tpl.id + ':default') + '?lang=en';
  app.fire('hashchange');
  await settle(30);
  const bt = app.window.OPS.screens.results.shared.bestTime(app.ctx, Date.now());
  assert.equal(byTestid(app.main(), 'best-time')[0].textContent, app.window.OPS.script.bestTimeText(bt, app.ctx.i18n));
});

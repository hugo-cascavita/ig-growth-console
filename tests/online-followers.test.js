// Results > "When should I post?" with followers-online replies shaped like Meta's
// (GET /{ig-user-id}/insights?metric=online_followers&period=lifetime). Meta is known to answer
// with no values, or with days whose value is {}, for some accounts and days: that must read as
// "Instagram sent nothing" in words, never as an empty 7 x 24 grid, and never as zeros in the
// best-time rule. A failed load shows its error.
const test = require('node:test');
const assert = require('node:assert/strict');
const analysis = require('../js/core/analysis.js');
const { createApi } = require('../js/api.js');
const { i18n, media, NOW, DAY } = require('./helpers.js');
const shell = require('./shell.js');

const { all, byTestid, settle, liveStorage, graph, json } = shell;
const EN = i18n('en');
const ES = i18n('es');

// One Meta day: end_time is the start of the next day (the value covers the day before it).
const endTime = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString().replace('Z', '+0000');
const fullHours = (dayIndex) => Object.fromEntries(Array.from({ length: 24 }, (_, h) => [String(h), 40 + h * 3 + dayIndex]));
const metaDays = (valueFor) => Array.from({ length: 30 }, (_, d) => ({ value: valueFor(d), end_time: endTime(d) }));

const REPLIES = {
  full: { data: [{ name: 'online_followers', period: 'lifetime', values: metaDays(fullHours), title: 'Online followers', id: 'x/insights/online_followers/lifetime' }] },
  noValues: { data: [{ name: 'online_followers', period: 'lifetime', values: [], id: 'x' }] },
  emptyObjects: { data: [{ name: 'online_followers', period: 'lifetime', values: metaDays(() => ({})), id: 'x' }] },
  noData: {},
  emptyData: { data: [] },
  // A third of the days carry numbers (one weekday none at all), and on those the night hours are
  // missing and 3 a.m. is 0.
  partial: {
    data: [{
      name: 'online_followers', period: 'lifetime', id: 'x',
      values: metaDays((d) => {
        if (d % 3 || d % 7 === 1) return {};
        const v = fullHours(d);
        for (let h = 0; h < 7; h++) if (h !== 3) delete v[String(h)];
        v['3'] = 0;
        return v;
      }),
    }],
  },
};
const ERROR = { error: { message: 'An unexpected error has occurred. Please retry your request later.', type: 'OAuthException', is_transient: true, code: 2 } };

// ---------- the reply turned into cells ----------

test('onlineAverages: full data gives a number for every day and hour', () => {
  const avgs = analysis.onlineAverages(REPLIES.full.data[0].values);
  assert.equal(avgs.length, 7);
  assert.ok(avgs.every((row) => row.length === 24 && row.every((v) => typeof v === 'number' && v > 0)));
  assert.equal(analysis.onlineFilled(analysis.onlineGrid(REPLIES.full.data[0].values)), 7 * 24);
  assert.equal(analysis.onlinePeak(REPLIES.full.data[0].values).hr, 23);
});

test('onlineAverages: values: [] and days of {} give no numbers at all (null, not 0)', () => {
  for (const values of [[], REPLIES.emptyObjects.data[0].values, null, undefined, [{ end_time: endTime(1) }], [{ value: null, end_time: endTime(1) }]]) {
    const avgs = analysis.onlineAverages(values);
    assert.ok(avgs.every((row) => row.every((v) => v === null)), JSON.stringify(values));
    assert.equal(analysis.onlineFilled(analysis.onlineGrid(values)), 0);
    assert.equal(analysis.onlinePeak(values), null);
  }
});

test('onlineAverages: a partly filled reply keeps 0 apart from "no number", and averages only days that have the hour', () => {
  const values = REPLIES.partial.data[0].values;
  const avgs = analysis.onlineAverages(values);
  const filled = analysis.onlineFilled(analysis.onlineGrid(values));
  assert.ok(filled > 0 && filled < 7 * 24, String(filled));
  const zeros = avgs.flat().filter((v) => v === 0).length;
  const gaps = avgs.flat().filter((v) => v === null).length;
  assert.ok(zeros > 0, 'a 0 Meta sent stays a 0');
  assert.ok(gaps > 0, 'a missing hour stays null');
  // Two days: 10 at 9 a.m. on one, nothing at 9 a.m. on the other (same weekday): the average is 10, not 5.
  const sameDow = [{ value: { 9: 10 }, end_time: endTime(1) }, { value: { 8: 4 }, end_time: endTime(8) }];
  const a = analysis.onlineAverages(sameDow);
  const dow = new Date(NOW - 2 * DAY).getDay();
  assert.equal(a[dow][9], 10);
  assert.equal(a[dow][8], 4);
  assert.equal(a[dow][10], null);
});

test('best time (Create, Plan, weekly report, Results): missing online data is not read as zeros', () => {
  const posts2 = [0, 1].map((i) => media({ ts: NOW - (7 * i + 7) * DAY }));
  // No usable online data and no slot with 3 posts: nothing is claimed (the screens say "no data yet").
  for (const r of ['noValues', 'emptyObjects']) {
    assert.equal(analysis.bestTime(posts2, r === 'noValues' ? [] : REPLIES[r].data[0].values), null, r);
  }
  assert.equal(analysis.bestTime(posts2, null), null);
  // Her own posts still decide when a slot has 3 or more.
  const posts3 = [0, 1, 2].map((i) => media({ ts: NOW - (7 * i + 7) * DAY }));
  assert.equal(analysis.bestTime(posts3, REPLIES.emptyObjects.data[0].values).source, 'posts');
  // A partial reply peaks only among the hours that came with numbers.
  const bt = analysis.bestTime(posts2, REPLIES.partial.data[0].values);
  assert.equal(bt.source, 'online');
  assert.ok(bt.hr >= 7, 'never a missing hour');
});

// ---------- loadOnline with Meta-shaped answers ----------

function apiAnswering(body, status = 200) {
  const fetch = async () => ({ status, ok: status < 400, json: async () => body });
  return createApi({ fetch, token: 'T', igid: '1', now: () => NOW });
}

test('loadOnline: full data comes back; values: [], missing data and data: [] are null; an error is thrown', async () => {
  const full = await apiAnswering(REPLIES.full).loadOnline(500);
  assert.equal(full.length, 30);
  assert.equal(await apiAnswering(REPLIES.noValues).loadOnline(500), null);
  assert.equal(await apiAnswering(REPLIES.noData).loadOnline(500), null);
  assert.equal(await apiAnswering(REPLIES.emptyData).loadOnline(500), null);
  // Days of {} come back as they are: the screen decides they carry nothing.
  assert.equal((await apiAnswering(REPLIES.emptyObjects).loadOnline(500)).length, 30);
  await assert.rejects(apiAnswering(ERROR, 500).loadOnline(500), (e) => !!e.key);
});

// ---------- what the card shows ----------

async function resultsWith(answer, lang = 'en') {
  const g = graph();
  const make = (window) => {
    const f = g.make(window);
    return (url, init) => (/metric=online_followers/.test(String(url)) ? Promise.resolve(answer) : f(url, init));
  };
  const app = shell.boot({ hash: '#/results', only: 'results', local: liveStorage({ lang }), fetch: make });
  await settle(200);
  assert.equal(app.ctx.mode, 'live');
  const card = byTestid(app.main(), 'chart-online')[0];
  assert.ok(card, 'the card is there');
  const cls = (c) => all(card, (n) => n.classList && n.classList.contains(c));
  return { app, card, cls };
}

test('card, full data: the grid draws every hour, no empty line, no gaps note', async () => {
  const { card, cls } = await resultsWith(json(200, REPLIES.full));
  assert.equal(cls('heat-cell').length, 7 * 24);
  assert.equal(cls('heat-none').length, 0);
  assert.equal(byTestid(card, 'online-empty').length, 0);
  assert.equal(byTestid(card, 'online-gaps').length, 0);
  assert.equal(cls('error-block').length, 0);
});

for (const [name, reply] of [['values: []', REPLIES.noValues], ['values of {}', REPLIES.emptyObjects], ['no data', REPLIES.noData]]) {
  for (const [lang, T] of [['en', EN], ['es', ES]]) {
    test(`card, ${name} (${lang}): a sentence instead of the grid`, async () => {
      const { card, cls } = await resultsWith(json(200, reply), lang);
      assert.equal(cls('heat-cell').length, 0, 'no grid');
      assert.equal(cls('bar').length, 0, 'no bars');
      const empty = byTestid(card, 'online-empty')[0];
      assert.ok(empty, 'the empty line shows');
      assert.equal(empty.textContent, T.t('results.online_none'));
      assert.ok(T.t('results.online_none').length > 40, 'the kit has the sentence');
      assert.equal(cls('sowhat-text').length, 0, 'no best-time claim');
    });
  }
}

test('card, an error: the error is shown, never an empty grid', async () => {
  const { card, cls } = await resultsWith(json(500, ERROR));
  assert.equal(cls('error-block').length, 1);
  assert.equal(cls('heat-cell').length, 0);
  assert.equal(byTestid(card, 'online-empty').length, 0);
});

test('card, partly filled: still draws; hours without a number are dashed and told apart from 0', async () => {
  const { card, cls } = await resultsWith(json(200, REPLIES.partial));
  assert.equal(cls('heat-cell').length, 7 * 24);
  assert.ok(cls('heat-none').length > 0, 'gaps are dashed');
  assert.ok(cls('lv0').length > 0, 'zeros stay zero');
  assert.ok(cls('heat-none').every((n) => !n.classList.contains('lv0')));
  const note = byTestid(card, 'online-gaps')[0];
  assert.equal(note && note.textContent, EN.t('results.online_gaps_note'));
  // A weekday with no numbers is said in words (the per-day lines read by screen readers and the
  // phone bars' note), never given peak hours.
  const missingDow = analysis.onlineAverages(REPLIES.partial.data[0].values).findIndex((row) => row.every((v) => v === null));
  assert.ok(missingDow >= 0, 'the fake leaves one weekday empty');
  const day = { key: 'create.plan_days.' + require('../js/core/util.js').DAY_KEYS[missingDow] };
  assert.ok(card.textContent.includes(EN.t('results.online_day_none', { DAY: day })));
});

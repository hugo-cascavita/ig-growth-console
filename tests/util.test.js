const test = require('node:test');
const assert = require('node:assert/strict');
const util = require('../js/core/util.js');

test('median and avg', () => {
  assert.equal(util.median([5, 1, 3]), 3);
  assert.equal(util.median([4, 1, 3, 2]), 2.5);
  assert.equal(util.median([]), null);
  assert.equal(util.avg([2, 4]), 3);
  assert.equal(util.avg([]), null);
});

test('formatOf maps Graph media to kit formats', () => {
  assert.equal(util.formatOf({ media_type: 'VIDEO', media_product_type: 'REELS' }), 'reel');
  assert.equal(util.formatOf({ media_type: 'CAROUSEL_ALBUM', media_product_type: 'FEED' }), 'carousel');
  assert.equal(util.formatOf({ media_type: 'IMAGE', media_product_type: 'FEED' }), 'post');
  assert.equal(util.formatOf({ media_type: 'IMAGE', media_product_type: 'STORY' }), 'story');
  assert.equal(util.formatOf({ media_type: 'VIDEO', media_product_type: 'FEED' }), 'reel');
});

test('hashtagsOf lower-cases, keeps accents and removes duplicates', () => {
  assert.deepEqual(util.hashtagsOf('Hola #Padel #pádel #PADEL fin'), ['#padel', '#pádel']);
  assert.deepEqual(util.hashtagsOf(null), []);
});

test('local day helpers and windows', () => {
  const thu = new Date(2026, 11, 3, 15);
  assert.equal(util.localDay(thu), '2026-12-03');
  assert.equal(util.mondayOf(thu), '2026-11-30');
  assert.equal(util.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(util.dayKeyOf(thu), 'thursday');
  const w = util.windows(thu.getTime(), 7);
  assert.equal(w.until - w.since + 1, 7 * 86400);
  assert.equal(w.pUntil, w.since - 1);
});

test('rng is deterministic per seed', () => {
  const a = util.rng(7); const b = util.rng(7);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});

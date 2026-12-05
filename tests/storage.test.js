const test = require('node:test');
const assert = require('node:assert/strict');
const storage = require('../js/core/storage.js');
const { memoryStorage, NOW, DAY, FAKE_TOKEN } = require('./helpers.js');

const TOKEN = FAKE_TOKEN;

function store(opts) {
  const local = memoryStorage(opts);
  const session = memoryStorage();
  return { local, session, s: storage.createStore(local, session) };
}

test('v1 migration moves the token, keeps the useful settings and deletes the old key', () => {
  const { local, s } = store();
  local.setItem('igc_state_v1', JSON.stringify({
    token: TOKEN, igid: '178', apiver: 'v23.0', range: 90,
    competitors: ['greystar', 'club_real_padel', 'camdenliving'], hashtagLog: [{ tag: 'padel', t: NOW }], snapshots: [{ date: '2026-12-01', followers: 10 }],
  }));
  assert.equal(s.migrateFromV1(), true);
  assert.equal(local.getItem('igc_state_v1'), null);
  assert.equal(s.getToken(), TOKEN);
  const d = s.load();
  assert.equal(d.settings.igid, '178');
  assert.equal(d.settings.apiver, 'v26.0');
  assert.equal(d.settings.range, 90);
  assert.deepEqual(d.lists.peers, ['club_real_padel']);
  assert.deepEqual(d.lists.hashtagLog, [{ igid: '178', tag: 'padel', t: NOW }]);
  assert.ok(!local.getItem('ops_data_v1').includes(TOKEN));
  assert.equal(s.migrateFromV1(), false, 'runs once');
});

test('a custom apiver survives migration', () => {
  const { local, s } = store();
  local.setItem('igc_state_v1', JSON.stringify({ apiver: 'v25.0' }));
  s.migrateFromV1();
  assert.equal(s.load().settings.apiver, 'v25.0');
});

test('token: remembered in localStorage, or only for the session', () => {
  const { local, session, s } = store();
  s.setToken(TOKEN, false);
  assert.equal(local.getItem('ops_token'), null);
  assert.equal(session.getItem('ops_token'), TOKEN);
  s.setToken(TOKEN, true);
  assert.equal(session.getItem('ops_token'), null);
  assert.equal(s.getToken(), TOKEN);
  s.clearToken();
  assert.equal(s.getToken(), '');
});

test('backup never contains the token; restore round-trips; a wrong file is rejected', () => {
  const { s } = store();
  s.setToken(TOKEN, true);
  const d = storage.defaultData();
  d.ideas.push({ id: 'i1', templateId: 't1', format: 'reel', caption: 'Hola', fills: { PRICE: 'pasted by mistake ' + TOKEN } });
  d.lists.peers.push('club_demo_uno');
  s.save(d);
  const backup = s.exportBackup();
  assert.ok(!backup.includes(TOKEN));
  assert.ok(!backup.includes('access_token'));
  const { s: other } = store();
  const restored = other.importBackup(backup);
  assert.equal(restored.ideas[0].caption, 'Hola');
  assert.deepEqual(other.load().lists.peers, ['club_demo_uno']);
  assert.throws(() => other.importBackup('{"schema":1}'), (e) => e.key === 'errors.backup_invalid');
  assert.throws(() => other.importBackup('not json'), (e) => e.key === 'errors.backup_invalid');
});

test('the cache never contains the token, even from a media item whose paging.next carries it', () => {
  const { local, s } = store();
  s.setToken(TOKEN, true);
  const next = 'https://graph.facebook.com/v26.0/178/media?after=50&access_token=' + TOKEN;
  s.saveCache({
    igid: '178', savedAt: NOW,
    sections: {
      media: [{ id: 'm1', caption: 'ok', comments: { data: [], paging: { next } } }, { id: 'm2', permalink: next }],
      peers: [{ username: 'x', note: 'token ' + TOKEN }],
    },
  });
  const raw = local.getItem('ops_cache_v1');
  assert.ok(!raw.includes(TOKEN));
  assert.ok(!raw.includes('access_token'));
  const c = s.loadCache('178');
  assert.equal(c.sections.media[0].caption, 'ok');
  assert.equal(c.sections.media[0].comments.paging, undefined);
  assert.equal(s.loadCache('other-account'), null);
  s.clearCache();
  assert.equal(s.loadCache('178'), null);
});

test('QuotaExceededError -> errors.storage_full', () => {
  const { s } = store({ quota: 200 });
  const d = storage.defaultData();
  d.ideas.push({ id: 'i1', templateId: 't', format: 'reel', caption: 'x'.repeat(500) });
  assert.throws(() => s.save(d), (e) => e.key === 'errors.storage_full');
  assert.throws(() => s.saveCache({ igid: '1', sections: { media: ['y'.repeat(500)] } }), (e) => e.key === 'errors.storage_full');
});

test('load gives defaults for missing or broken data; eraseAll removes every key', () => {
  const { local, session, s } = store();
  assert.deepEqual(s.load(), storage.defaultData());
  local.setItem('ops_data_v1', '{broken');
  assert.deepEqual(s.load(), storage.defaultData());
  local.removeItem('ops_data_v1');
  s.setToken(TOKEN, false);
  s.save(storage.defaultData());
  s.saveCache({ igid: '1', sections: {} });
  local.setItem('igc_state_v1', '{}');
  s.eraseAll();
  assert.equal(local.map.size + session.map.size, 0);
});

test('hashtag lookups: 30 per account in a rolling 7 days from each first lookup; cached results are free', () => {
  let d = storage.defaultData();
  const result = { top: [{ id: '1', caption: 'c', like_count: 3, extra: 'dropped', paging: {} }], recent: [] };
  assert.equal(storage.hashtagDecision(d, 'A', '#Padel', NOW).action, 'fetch');
  assert.equal(storage.hashtagDecision(d, 'A', '#Padel', NOW).counts, true);
  d = storage.recordHashtagLookup(d, 'A', '#Padel', NOW, result);
  assert.deepEqual(d.lists.hashtagCache.padel.top, [{ id: '1', caption: 'c', like_count: 3 }]);

  const again = storage.hashtagDecision(d, 'A', 'padel', NOW + DAY);
  assert.equal(again.action, 'cached');
  assert.equal(again.counts, false);
  d = storage.recordHashtagLookup(d, 'A', 'padel', NOW + 3 * DAY, result);
  assert.equal(d.lists.hashtagLog.filter((h) => h.tag === 'padel')[0].t, NOW, 'a repeat lookup does not reset the 7 days');

  for (let i = 0; i < 29; i++) d = storage.recordHashtagLookup(d, 'A', 'tag' + i, NOW + i * 1000, result);
  const q = storage.hashtagQuota(d, 'A', NOW + DAY);
  assert.equal(q.used, 30);
  assert.equal(q.left, 0);
  assert.equal(q.nextFreeAt, NOW + 7 * DAY);
  assert.equal(storage.hashtagDecision(d, 'A', 'nuevo', NOW + DAY).action, 'blocked');
  assert.equal(storage.hashtagDecision(d, 'B', 'nuevo', NOW + DAY).action, 'fetch', 'counted per account');
  assert.equal(storage.hashtagDecision(d, 'A', 'nuevo', NOW + 7 * DAY).action, 'fetch', 'frees up 7 days after the first lookup');
});

test('demo hashtag quota (the in-memory lists the shell uses in demo): 30 lookups block, repeats stay cached', () => {
  const demo = require('../js/demo.js');
  // Same shape as app.js demoLists, wrapped as {lists}; nothing here touches localStorage.
  let mem = { lists: { hashtagLog: [], hashtagCache: {} } };
  const result = { top: [{ id: '1', caption: 'c' }], recent: [] };
  for (let i = 0; i < 30; i++) {
    assert.equal(storage.hashtagDecision(mem, demo.IGID, 'tag' + i, NOW + i).action, 'fetch');
    mem = storage.recordHashtagLookup(mem, demo.IGID, 'tag' + i, NOW + i, result);
  }
  const blocked = storage.hashtagDecision(mem, demo.IGID, 'one_more', NOW + DAY);
  assert.equal(blocked.action, 'blocked');
  assert.equal(blocked.quota.nextFreeAt, NOW + 7 * DAY, 'first lookup + 7 days');
  assert.equal(storage.hashtagDecision(mem, demo.IGID, 'tag5', NOW + 6 * DAY).action, 'cached', 'a repeat inside the window is free');
  assert.equal(storage.hashtagDecision(mem, demo.IGID, 'one_more', NOW + 7 * DAY).action, 'fetch');
});

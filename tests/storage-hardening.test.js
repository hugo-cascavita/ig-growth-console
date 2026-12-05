const test = require('node:test');
const assert = require('node:assert/strict');
const storage = require('../js/core/storage.js');
const { memoryStorage, NOW, DAY, FAKE_TOKEN } = require('./helpers.js');

function store(opts) {
  const local = memoryStorage(opts);
  const session = memoryStorage();
  let clock = NOW;
  const s = storage.createStore(local, session, { now: () => clock });
  return { local, session, s, tick: (ms) => { clock += ms; } };
}

function idea(id, extra) { return Object.assign({ id, templateId: 't1', format: 'reel', caption: 'c ' + id, updatedAt: new Date(NOW).toISOString() }, extra); }
function entry(id, extra) { return Object.assign({ id, date: '2026-12-10', format: 'reel', updatedAt: new Date(NOW).toISOString() }, extra); }

function backup(data) { return JSON.stringify({ app: 'open-padel-content-studio', schema: 1, data }); }

test('M4: a malformed backup keeps only valid items and coerces every list', () => {
  const { s } = store();
  const d = storage.defaultData();
  d.ideas = [null, 5, { id: 'x' }, idea('ok')];
  d.plan = [{ date: 5 }, { id: 'p', date: 'tomorrow', format: 'reel' }, entry('good')];
  d.lists = { hashtagLog: 'nope', peers: 'x', hashtagCache: [], rotation: 7 };
  d.settings = { lang: 'fr', range: 3, apiver: '../evil', igid: 'https://attacker.example/x?', username: 'bad name!' };
  const out = s.parseBackup(backup(d));
  assert.deepEqual(out.ideas.map((i) => i.id), ['ok']);
  assert.deepEqual(out.plan.map((e) => e.id), ['good']);
  assert.deepEqual(out.lists.hashtagLog, []);
  assert.deepEqual(out.lists.peers, []);
  assert.equal(out.settings.lang, 'en');
  assert.equal(out.settings.range, 28);
  assert.equal(out.settings.apiver, 'v26.0');
  assert.equal(out.settings.igid, '');
  assert.equal(out.settings.username, undefined);
  // The functions that crashed on such data run.
  assert.equal(storage.hashtagQuota(out, '1', NOW).used, 0);
  assert.equal(storage.hashtagDecision(out, '1', 'padel', NOW).action, 'fetch');
});

test('M4: backups over 2 MB are refused before parsing; a token field never comes in', () => {
  const { s } = store();
  assert.throws(() => s.parseBackup('{' + ' '.repeat(storage.BACKUP_MAX_CHARS) + '}'), (e) => e.key === 'errors.backup_invalid');
  const d = storage.defaultData();
  d.settings.token = FAKE_TOKEN;
  d.token = FAKE_TOKEN;
  const out = s.parseBackup(backup(d));
  assert.ok(!JSON.stringify(out).includes(FAKE_TOKEN));
  assert.equal(out.settings.token, undefined);
});

test('S-Info: __proto__, constructor and prototype keys never come through', () => {
  const { s } = store();
  const text = '{"app":"open-padel-content-studio","schema":1,"data":{"schema":1,"ideas":[],"plan":[],'
    + '"settings":{"__proto__":{"polluted":1},"lang":"es"},"lists":{"rotation":{"replies":{"__proto__":{"x":1},"constructor":3,"a":1}},'
    + '"hashtagCache":{"__proto__":{"t":1,"top":[],"recent":[]},"constructor":{"t":1,"top":[],"recent":[]}}}}}';
  const out = s.parseBackup(text);
  assert.equal(out.settings.lang, 'es');
  assert.equal(out.settings.polluted, undefined);
  assert.deepEqual(Object.keys(out.lists.rotation.replies), ['a']);
  assert.deepEqual(Object.keys(out.lists.hashtagCache), []);
  assert.equal({}.polluted, undefined);
  // A user-typed tag called "constructor" is a normal tag.
  const d = storage.recordHashtagLookup(storage.defaultData(), '1', 'constructor', NOW, { top: [], recent: [] });
  assert.equal(storage.hashtagDecision(d, '1', 'constructor', NOW).action, 'cached');
  assert.equal(storage.hashtagDecision(storage.defaultData(), '1', 'toString', NOW).cached, null);
});

test('S-L2: a token pasted into a fill-in or the peers box is never stored or exported', () => {
  const { local, s } = store();
  const d = storage.defaultData();
  d.ideas.push(idea('i1', { fills: { PRICE: FAKE_TOKEN, CITY: 'Miramar' } }));
  d.lists.peers.push(FAKE_TOKEN);
  s.save(d);
  assert.ok(!local.getItem('ops_data_v1').includes(FAKE_TOKEN));
  assert.equal(s.load().ideas[0].fills.CITY, 'Miramar');
  assert.ok(!s.exportBackup().includes('EAAxxxx'));
});

test('corrupt stored data is copied aside, defaults come back, and the copy is reported', () => {
  const { local, s } = store();
  local.setItem('ops_data_v1', '{broken');
  const r = s.loadChecked();
  assert.ok(r.corruptKey.startsWith(storage.CORRUPT_PREFIX));
  assert.equal(local.getItem(r.corruptKey), '{broken');
  assert.deepEqual(r.data, storage.defaultData());
});

test('N4: one invalid item is dropped and counted; the valid ones load; a copy is kept', () => {
  const { local, s } = store();
  const d = storage.defaultData();
  d.ideas = [idea('a'), { id: 'no-template' }, idea('b')];
  local.setItem('ops_data_v1', JSON.stringify(d));
  const r = s.loadChecked();
  assert.equal(r.corruptKey, null, 'saving is not blocked');
  assert.equal(r.dropped, 1);
  assert.deepEqual(r.data.ideas.map((x) => x.id), ['a', 'b']);
  assert.ok(local.getItem(r.copyKey).includes('no-template'));
});

test('R1: the kept copy has no token, and only one copy is kept', () => {
  const { local, s } = store();
  s.setToken(FAKE_TOKEN, true);
  const other = 'EAA' + 'y'.repeat(50);
  local.setItem('ops_data_v1', '{"ideas":[{"id":"x","note":"' + FAKE_TOKEN + '"}], "u":"https://graph.facebook.com/me?access_token=' + other + '&x=1", "z":"' + other);
  const r = s.loadChecked();
  const copy = local.getItem(r.corruptKey);
  assert.ok(!copy.includes(FAKE_TOKEN) && !copy.includes(other) && !copy.includes('EAAy'), copy);
  assert.ok(copy.includes('access_token=[removed]'));
  local.setItem('ops_data_v1', '{broken again');
  s.loadChecked();
  const copies = [];
  for (let i = 0; i < local.length; i++) if (local.key(i).startsWith(storage.CORRUPT_PREFIX)) copies.push(local.key(i));
  assert.equal(copies.length, 1);
  assert.equal(local.getItem(copies[0]), '{broken again');
});

test('R1: checking another tab\'s change (peek) never writes a copy', () => {
  const { local, s } = store();
  local.setItem('ops_data_v1', '{broken');
  const r = s.loadChecked({ peek: true });
  assert.ok(r.corruptKey);
  for (let i = 0; i < local.length; i++) assert.ok(!local.key(i).startsWith(storage.CORRUPT_PREFIX));
});

test('QuotaExceeded while saving the token surfaces errors.storage_full', () => {
  const { s } = store({ quota: 10 });
  assert.throws(() => s.setToken(FAKE_TOKEN, true), (e) => e.key === 'errors.storage_full');
});

test('M3: two tabs each saving an idea keep both; a deletion in one tab stays deleted', () => {
  const local = memoryStorage();
  const tabA = storage.createStore(local, memoryStorage(), { now: () => NOW });
  const tabB = storage.createStore(local, memoryStorage(), { now: () => NOW });
  let a = tabA.load();
  let b = tabB.load();
  a.ideas.push(idea('from-a'));
  a = tabA.save(a);
  b.ideas.push(idea('from-b'));
  b = tabB.save(b);
  assert.deepEqual(tabA.load().ideas.map((x) => x.id).sort(), ['from-a', 'from-b']);
  // Tab A, which never re-read, changes a setting: tab B's idea survives.
  a.settings.lang = 'es';
  a = tabA.save(a);
  assert.deepEqual(a.ideas.map((x) => x.id).sort(), ['from-a', 'from-b']);
  // Tab B deletes from-a (tombstone); tab A still holds an older copy and saves again.
  b = tabB.load();
  b.ideas = b.ideas.filter((x) => x.id !== 'from-a');
  b.deleted.ideas['from-a'] = NOW + 1000;
  tabB.save(b);
  a.settings.range = 7;
  a = tabA.save(a);
  assert.deepEqual(a.ideas.map((x) => x.id), ['from-b']);
  // Newest updatedAt wins for the same id.
  const newer = idea('from-b', { caption: 'edited', updatedAt: new Date(NOW + 5000).toISOString() });
  b = tabB.load();
  b.ideas = [newer];
  tabB.save(b);
  a = tabA.save(a);
  assert.equal(a.ideas[0].caption, 'edited');
});

test('plan entries merge by id too', () => {
  const local = memoryStorage();
  const tabA = storage.createStore(local, memoryStorage(), { now: () => NOW });
  const tabB = storage.createStore(local, memoryStorage(), { now: () => NOW });
  const a = tabA.load();
  const b = tabB.load();
  a.plan.push(entry('pa'));
  tabA.save(a);
  b.plan.push(entry('pb'));
  assert.deepEqual(tabB.save(b).plan.map((e) => e.id).sort(), ['pa', 'pb']);
});

test('m4: clearToken and every migration run remove igc_state_v1', () => {
  const { local, s } = store();
  s.save(storage.defaultData());
  local.setItem('igc_state_v1', JSON.stringify({ token: FAKE_TOKEN }));
  assert.equal(s.migrateFromV1(), false, 'ops_data_v1 exists: no migration');
  assert.equal(local.getItem('igc_state_v1'), null, 'but the old key is gone');
  local.setItem('igc_state_v1', JSON.stringify({ token: FAKE_TOKEN }));
  s.clearToken();
  assert.equal(local.getItem('igc_state_v1'), null);
});

test('S-M2: on file:// the migrated token goes to the session; an old remembered token moves there', () => {
  const { local, session, s } = store();
  local.setItem('igc_state_v1', JSON.stringify({ token: FAKE_TOKEN, igid: '178' }));
  s.migrateFromV1({ noRemember: true });
  assert.equal(local.getItem('ops_token'), null);
  assert.equal(session.getItem('ops_token'), FAKE_TOKEN);
  const other = store();
  other.local.setItem('ops_token', FAKE_TOKEN);
  assert.equal(other.s.moveTokenToSession(), true);
  assert.equal(other.local.getItem('ops_token'), null);
  assert.equal(other.session.getItem('ops_token'), FAKE_TOKEN);
});

test('S-M1: an imported or migrated igid / apiver that is not an id or a version is dropped', () => {
  const { local, s } = store();
  local.setItem('igc_state_v1', JSON.stringify({ igid: 'https://attacker.example/x?', apiver: '../evil' }));
  s.migrateFromV1();
  const d = s.load();
  assert.equal(d.settings.igid, '');
  assert.equal(d.settings.apiver, 'v26.0');
});

test('the default interface language is English; a saved or migrated lang is kept', () => {
  assert.equal(storage.defaultData().settings.lang, 'en');
  const { local, s } = store();
  local.setItem('igc_state_v1', JSON.stringify({ lang: 'es' }));
  s.migrateFromV1();
  assert.equal(s.load().settings.lang, 'es');
});

test('tombstones older than 60 days are pruned', () => {
  const mine = storage.defaultData();
  const theirs = storage.defaultData();
  mine.deleted.ideas.old = NOW - 61 * DAY;
  mine.deleted.ideas.recent = NOW - DAY;
  const out = storage.mergeWork(mine, theirs, NOW);
  assert.deepEqual(Object.keys(out.deleted.ideas), ['recent']);
});

test('m5 and failed lists: a failed top or recent list is stored as failed and fetched again free', () => {
  let d = storage.defaultData();
  d = storage.logHashtagLookup(d, '1', 'padel', NOW);
  assert.equal(storage.hashtagQuota(d, '1', NOW).used, 1, 'counted as soon as the search returns');
  d = storage.recordHashtagLookup(d, '1', 'padel', NOW, { top: [{ id: '1' }], recent: null, recentError: { key: 'errors.unknown' } });
  assert.deepEqual(d.lists.hashtagCache.padel.recentError, { key: 'errors.unknown' });
  const again = storage.hashtagDecision(d, '1', 'padel', NOW + DAY);
  assert.equal(again.action, 'fetch');
  assert.equal(again.counts, false);
});

test('m-4: the copy of unreadable data is never pushed out by copies of dropped items; reading the same data again keeps it', () => {
  const { local, s, tick } = store();
  local.setItem('ops_data_v1', '{unreadable ideas and plan');
  const first = s.loadChecked().corruptKey;
  const keys = () => { const out = []; for (let i = 0; i < local.length; i++) if (local.key(i).startsWith(storage.CORRUPT_PREFIX)) out.push(local.key(i)); return out; };
  tick(10);
  assert.equal(s.loadChecked().corruptKey, first, 'the same data read again: the same copy, nothing deleted');
  assert.equal(keys().length, 1);
  // She starts fresh; later saves leave items out four times.
  local.removeItem('ops_data_v1');
  for (let i = 0; i < 4; i++) {
    tick(10);
    const d = s.load();
    d.ideas = [{ id: 'bad@' + i, format: 'reel' }];
    s.save(d);
  }
  assert.equal(local.getItem(first), '{unreadable ideas and plan', 'the full copy is still there');
  assert.equal(keys().filter((k) => k !== first).length, 3, 'item copies capped at 3');
});

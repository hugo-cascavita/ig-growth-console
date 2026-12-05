// M1 (backup in the example), M5 (Other clubs: an account that cannot be found is not added) and
// M6 (Advanced: a key that does not work says so plainly, as Start here does), on the real shell.
const test = require('node:test');
const assert = require('node:assert/strict');
const shell = require('./shell.js');
const { i18n } = require('./helpers.js');

const { byTestid, click, settle, json } = shell;
const EN = i18n('en');

const toastText = (app) => app.document.getElementById('toast-region').textContent;
const cards = (app) => byTestid(app.main(), 'peer-card').length;

function submit(form) { (form.listeners.submit || []).forEach((fn) => fn({ preventDefault() {} })); }

test('M1: in the example, Download, Copy and Restore are disabled and say why', async () => {
  const app = shell.boot({ hash: '#/advanced', only: 'advanced' });
  await settle(120);
  assert.equal(app.ctx.mode, 'demo');
  const note = EN.t('advanced.backup_demo_note');
  assert.ok(byTestid(app.main(), 'backup-demo-note')[0].textContent.includes(note));
  for (const id of ['backup-download', 'backup-copy', 'backup-restore']) {
    const b = byTestid(app.main(), id)[0];
    assert.equal(b.getAttribute('aria-disabled'), 'true', id);
    click(b);
    assert.ok(toastText(app).includes(note), id + ' explains in a toast');
  }
});

test('M1: the backup file is named for the local day', async () => {
  const fs = require('node:fs');
  const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'js', 'screens', 'advanced.js'), 'utf8');
  assert.ok(!/toISOString\(\)\.slice\(0, 10\)/.test(src), 'no UTC date in the file name');
  assert.match(src, /util\.localDay\(new Date\(\)\)/);
});

test('M5: an account Instagram cannot find is not added and no "added" toast shows; a real one is', async () => {
  const app = shell.boot({ hash: '#/peers', only: 'peers' });
  await settle(120);
  const n = cards(app);
  assert.ok(n >= 1);
  const form = byTestid(app.main(), 'peer-form')[0];
  const input = byTestid(app.main(), 'peer-input')[0];
  input.value = 'no_such_club_here';
  submit(form);
  await settle(30);
  assert.equal(cards(app), n, 'not added');
  assert.ok(!toastText(app).includes(EN.t('peers.added_toast', { USERNAME: 'no_such_club_here' })), 'no "added" toast');
  assert.ok(form.textContent.includes(EN.t('errors.account_not_found', { USERNAME: 'no_such_club_here' })), form.textContent);

  // One of the example's clubs, removed and added again: it is found and added.
  const one = app.window.OPS.demo.PEERS[0];
  click(byTestid(app.main(), 'peer-remove')[0]);
  click(byTestid(app.document.body, 'confirm-ok')[0]);
  await settle(5);
  assert.equal(cards(app), n - 1);
  byTestid(app.main(), 'peer-input')[0].value = one;
  submit(byTestid(app.main(), 'peer-form')[0]);
  await settle(30);
  assert.equal(cards(app), n, 'found: added');
  assert.ok(toastText(app).includes(EN.t('peers.added_toast', { USERNAME: one })), toastText(app));
});

test('M6: Advanced with a key that does not work shows the plain "the key does not work" block, with or without an account number', async () => {
  const bad = () => () => Promise.resolve(json(400, { error: { code: 190, message: 'Invalid OAuth access token.' } }));
  for (const igid of ['', shell.IGID]) {
    const app = shell.boot({ hash: '#/advanced', only: 'advanced', fetch: bad });
    await settle(120);
    byTestid(app.main(), 'adv-key')[0].value = 'not-a-real-key';
    byTestid(app.main(), 'adv-igid')[0].value = igid;
    click(byTestid(app.main(), 'adv-save-test')[0]);
    await settle(30);
    const fail = byTestid(app.main(), 'connect-fail');
    assert.equal(fail.length, 1, 'igid "' + igid + '": the Start here block');
    assert.ok(fail[0].textContent.includes(EN.t('connect.fail_title')));
    assert.ok(fail[0].textContent.includes(EN.t('errors.invalid_key')), fail[0].textContent);
    assert.ok(!fail[0].textContent.includes(EN.t('errors.wrong_account')));
  }
});

test('Hashtags: local and padel sets carry their kit title; a set with no title key gets no heading', async () => {
  const app = shell.boot({ hash: '#/hashtags', only: 'hashtags' });
  await settle(120);
  const sets = app.window.OPS_KIT.hashtags.sets;
  const blocks = byTestid(app.main(), 'hashtag-set');
  assert.equal(blocks.length, sets.length);
  const heads = blocks.map((b) => b.childNodes.find((c) => c.tagName === 'H3'));
  for (const h of heads) if (h) assert.ok(h.textContent.trim(), 'never an empty heading');
  for (const s of sets.filter((x) => x.type === 'local' || x.type === 'padel')) {
    const key = 'hashtags.set_' + s.id;
    const block = blocks.find((b) => b.textContent.includes(s.tags[0]));
    const h3 = block.childNodes.find((c) => c.tagName === 'H3');
    if (EN.has(key)) assert.equal(h3 && h3.textContent, EN.t(key), s.id);
    else assert.equal(h3, undefined, s.id + ': no key, no heading');
  }
  // The four 1.9 titles are in the kit.
  for (const id of ['padel_general_en', 'padel_general_es', 'padel_south_florida_usa', 'local_miramar_broward']) assert.ok(EN.has('hashtags.set_' + id), id);
});

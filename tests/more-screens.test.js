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

  // One of the example's clubs (the first card: the list is sorted), removed and added again: it is found and added.
  const one = app.window.OPS.demo.PEERS.find((p) => byTestid(app.main(), 'peer-card')[0].textContent.includes('@' + p));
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

test('T4: Save and test with a key that sees several accounts shows the picker and connects nothing until she chooses', async () => {
  const calls = [];
  const accounts = { data: [
    { id: '1', name: 'Club A', instagram_business_account: { id: '17841400000000201', username: 'club_a_demo', followers_count: 10 } },
    { id: '2', name: 'Club B', instagram_business_account: { id: '17841400000000202', username: 'club_b_demo', followers_count: 20 } },
  ] };
  // A person's key: `me` is a User, so the Instagram field is refused and the Pages are listed.
  const isMe = (u) => /\/v[\d.]+\/me\?/.test(u);
  const fetch = () => (url) => {
    calls.push(String(url));
    if (/me\/accounts/.test(String(url))) return Promise.resolve(json(200, accounts));
    if (isMe(String(url))) return Promise.resolve(json(400, { error: { type: 'OAuthException', code: 100, message: '(#100) Tried accessing nonexisting field (instagram_business_account) on node type (User)' } }));
    return Promise.resolve(json(400, { error: { code: 190, message: 'not in this test' } }));
  };
  const app = shell.boot({ hash: '#/advanced', only: 'advanced', fetch });
  await settle(120);
  const modeBefore = app.ctx.mode;
  byTestid(app.main(), 'adv-key')[0].value = 'a-test-key';
  byTestid(app.main(), 'adv-igid')[0].value = '';
  click(byTestid(app.main(), 'adv-save-test')[0]);
  await settle(30);
  const selects = shell.all(app.main(), (n) => n.tagName === 'SELECT');
  assert.equal(selects.length, 1, 'the account picker shows');
  assert.equal(selects[0].childNodes.length, 2);
  assert.ok(app.main().textContent.includes(EN.t('connect.accounts_found_many', { N: 2 })));
  assert.equal(calls.filter((u) => !/me\/accounts/.test(u) && !isMe(u)).length, 0, 'nothing else was called: no test, no connect');
  assert.equal(app.ctx.mode, modeBefore, 'not connected');
  assert.ok(!toastText(app).includes(EN.t('app.toast_saved')));
});

test('D13: the KPI "i" button is itself a 48 px target, with the 32 px circle inside it', () => {
  const fs = require('node:fs');
  const css = fs.readFileSync(require('node:path').join(__dirname, '..', 'css', 'app.css'), 'utf8');
  const rule = /\.kpi-info \{([^}]*)\}/.exec(css)[1];
  assert.match(rule, /width: var\(--tap\); height: var\(--tap\)/);
  assert.ok(!/\.kpi-info::after/.test(css), 'no invisible ::after hit area');
  assert.match(/\.kpi-info-dot \{([^}]*)\}/.exec(css)[1], /width: 32px; height: 32px/);
  const app = shell.boot({ hash: '#/home' });
  const card = app.window.OPS.ui.kpiCard({ label: 'x', value: '1', help: 'why' });
  const btn = shell.all(card, (n) => n.tagName === 'BUTTON')[0];
  assert.ok(btn.classList.contains('kpi-info'));
  assert.ok(shell.all(btn, (n) => n.classList.contains('kpi-info-dot')).length === 1);
});

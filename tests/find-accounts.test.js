// Finding the account from a key, with fakes that answer as Meta does for each kind of key: a Page
// key (SETUP.md) and a person's key. Also the key check when Meta refuses debug_token.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApi } = require('../js/api.js');
const demo = require('../js/demo.js');
const shell = require('./shell.js');
const { kit, NOW, i18n } = require('./helpers.js');

const { byTestid, click, settle, json } = shell;
const EN = i18n('en');

// Built at runtime so no token-like literal sits in the repo.
const PAGE_KEY = 'EAA' + 'p'.repeat(60);
const USER_KEY = 'EAA' + 'u'.repeat(60);

const IG = (n) => ({ id: '1784140000000020' + n, username: 'club_' + n + '_demo', followers_count: 10 * n });
const graphError = (code, message, sub) => ({ status: 400, body: { error: { type: 'OAuthException', code, message, error_subcode: sub } } });
const PAGE_HAS_NO_ACCOUNTS = graphError(100, '(#100) Tried accessing nonexisting field (accounts) on node type (Page)');
const HANG = { hang: true };
const USER_HAS_NO_IG = graphError(100, '(#100) Tried accessing nonexisting field (instagram_business_account) on node type (User)');

// o: {page: the Page object for the Page key, pages: me/accounts data for the person's key,
//     first: an answer (or Error to throw) for the first request, accounts: an answer for me/accounts}
function meta(o = {}) {
  const calls = [];
  const answer = (url) => {
    const u = new URL(url);
    const path = u.pathname.replace(/^\/v[\d.]+\//, '');
    const key = u.searchParams.get('access_token');
    if (calls.length === 1 && o.first) return o.first;
    if (path === 'me/accounts' && o.accounts) return o.accounts;
    if (key === PAGE_KEY) {
      if (path === 'me') return { body: o.page };
      if (path === 'me/accounts') return PAGE_HAS_NO_ACCOUNTS;
    }
    if (key === USER_KEY) {
      if (path === 'me') return /instagram_business_account/.test(u.searchParams.get('fields')) ? USER_HAS_NO_IG : { body: { id: '9', name: 'Admin' } };
      if (path === 'me/accounts') return { body: { data: o.pages || [] } };
    }
    return graphError(190, 'Invalid OAuth access token.');
  };
  const fetch = async (url) => {
    calls.push(String(url));
    const out = answer(String(url));
    if (out instanceof Error) throw out;
    if (out === HANG) return new Promise(() => {});
    if (out.notJson) return { status: out.status, json: async () => { throw new SyntaxError('not json'); } };
    return { status: out.status || 200, json: async () => out.body };
  };
  const paths = () => calls.map((c) => new URL(c).pathname.replace(/^\/v[\d.]+\//, ''));
  return { fetch, calls, paths };
}

const apiFor = (m, token) => createApi({ fetch: m.fetch, token, igid: '', now: () => NOW, timeoutMs: 30 });

// The key never shows up in what is thrown.
function clean(token) {
  return (e) => {
    assert.ok(!String(e.message).includes(token), 'message: ' + e.message);
    assert.ok(!JSON.stringify(e).includes(token));
    return true;
  };
}

test('Page key, Page linked to Instagram: one request to me, the account comes back', async () => {
  const m = meta({ page: { id: '500', name: 'Club Page', instagram_business_account: IG(1) } });
  const list = await apiFor(m, PAGE_KEY).findAccounts();
  assert.deepEqual(list, [{ pageName: 'Club Page', id: IG(1).id, username: 'club_1_demo', followers: 10 }]);
  assert.deepEqual(m.paths(), ['me']);
  assert.match(m.calls[0], /fields=id%2Cname%2Cinstagram_business_account/);
});

test('Page key, Page not linked: errors.not_linked, no second request', async () => {
  const m = meta({ page: { id: '500', name: 'Club Page' } });
  await assert.rejects(apiFor(m, PAGE_KEY).findAccounts(), (e) => e.key === 'errors.not_linked' && clean(PAGE_KEY)(e));
  assert.deepEqual(m.paths(), ['me']);
});

test('person\'s key: me refuses the Instagram field (100), so the Pages are listed', async () => {
  const one = meta({ pages: [{ id: '1', name: 'Club A', instagram_business_account: IG(1) }] });
  assert.deepEqual((await apiFor(one, USER_KEY).findAccounts()).map((a) => a.username), ['club_1_demo']);
  assert.deepEqual(one.paths(), ['me', 'me/accounts']);
  const two = meta({ pages: [
    { id: '1', name: 'Club A', instagram_business_account: IG(1) },
    { id: '3', name: 'Shop' },
    { id: '2', name: 'Club B', instagram_business_account: IG(2) },
  ] });
  const list = await apiFor(two, USER_KEY).findAccounts();
  assert.deepEqual(list.map((a) => [a.pageName, a.id]), [['Club A', IG(1).id], ['Club B', IG(2).id]]);
  assert.equal(two.calls.length, 2);
});

test('person\'s key with Pages but none linked to Instagram: an empty list, never an error of its own', async () => {
  const m = meta({ pages: [{ id: '3', name: 'Shop' }] });
  assert.deepEqual(await apiFor(m, USER_KEY).findAccounts(), []);
  assert.equal(m.calls.length, 2);
});

test('a dead key, a rate limit, an outage or no network on the first call: thrown as is, no fallback', async () => {
  const cases = [
    [graphError(190, 'Error validating access token: Session has expired', 463), 'errors.expired_key'],
    [graphError(190, 'Invalid OAuth access token.'), 'errors.invalid_key'],
    [graphError(4, 'Application request limit reached'), 'errors.too_many_requests'],
    [graphError(17, 'User request limit reached'), 'errors.too_many_requests'],
    [{ status: 503, body: {} }, 'errors.instagram_down'],
    [new TypeError('Failed to fetch'), 'errors.offline'],
    [HANG, 'errors.instagram_down'],
    [{ status: 200, notJson: true }, 'errors.instagram_down'],
    [graphError(32, 'Page request limit reached'), 'errors.too_many_requests'],
    [graphError(613, 'Calls within one hour have exceeded the rate'), 'errors.too_many_requests'],
    [{ status: 500, body: { error: { code: 100, message: '(#100) Tried accessing nonexisting field' } } }, 'errors.unknown'],
  ];
  for (const token of [PAGE_KEY, USER_KEY]) {
    for (const [first, key] of cases) {
      const m = meta({ first, page: { id: '500', instagram_business_account: IG(1) }, pages: [{ id: '1', instagram_business_account: IG(1) }] });
      await assert.rejects(apiFor(m, token).findAccounts(), (e) => e.key === key && clean(token)(e), key);
      assert.equal(m.calls.length, 1, key + ': no second request');
    }
  }
});

test('the fallback me/accounts failing: 190 is thrown as is; its own 100 means the key cannot look accounts up', async () => {
  const dead = meta({ accounts: graphError(190, 'Error validating access token: Session has expired', 463) });
  await assert.rejects(apiFor(dead, USER_KEY).findAccounts(), (e) => e.key === 'errors.expired_key' && clean(USER_KEY)(e));
  assert.deepEqual(dead.paths(), ['me', 'me/accounts']);
  const refused = meta({ accounts: graphError(100, 'Unsupported get request.') });
  await assert.rejects(apiFor(refused, USER_KEY).findAccounts(), (e) => e.key === 'errors.key_cannot_find_account' && clean(USER_KEY)(e));
  assert.equal(refused.calls.length, 2);
  // Neither lookup allowed for a Page key either (me refused, then accounts on a Page).
  const neither = meta({ first: graphError(100, '(#100) Missing permission') });
  await assert.rejects(apiFor(neither, PAGE_KEY).findAccounts(), (e) => e.key === 'errors.key_cannot_find_account');
  assert.deepEqual(neither.paths(), ['me', 'me/accounts']);
  assert.ok(EN.has('errors.key_cannot_find_account') && i18n('es').has('errors.key_cannot_find_account'));
});

test('a reply with no shape, or an account without a valid id, is never passed off as an account', async () => {
  for (const page of [null, {}, { name: 'No id' }, { id: '500', instagram_business_account: {} }, { id: '500', instagram_business_account: { id: 'x/../y', username: 'bad' } }, { id: '500', instagram_business_account: 'yes' }]) {
    const m = meta({ page });
    await assert.rejects(apiFor(m, PAGE_KEY).findAccounts(), (e) => e.key === 'errors.unknown' && e.code === 'bad_reply', JSON.stringify(page));
    assert.equal(m.calls.length, 1);
  }
  const m = meta({ pages: [
    { id: '1', name: 'No id', instagram_business_account: { username: 'noid' } },
    { id: '2', name: 'Bad id', instagram_business_account: { id: '../me', username: 'badid' } },
    null,
    { id: '3', name: 'Good', instagram_business_account: IG(3) },
  ] });
  assert.deepEqual((await apiFor(m, USER_KEY).findAccounts()).map((a) => a.username), ['club_3_demo']);
});

test('the demo answers as a Page key: me names the account, me/accounts is refused', async () => {
  const fetch = demo.createDemoFetch({ kit, now: NOW });
  const api = createApi({ fetch, token: demo.TOKEN, igid: '', now: () => NOW });
  assert.deepEqual((await api.findAccounts()).map((a) => a.id), [demo.IGID]);
  const refused = await (await fetch('https://graph.facebook.com/v26.0/me/accounts?access_token=x')).json();
  assert.equal(refused.error.code, 100);
});

// ---------- through the app's actions ----------

test('app: a person\'s key with no Pages, or Pages none linked, says errors.no_accounts_found', async () => {
  for (const pages of [[], [{ id: '3', name: 'Shop' }]]) {
    const m = meta({ pages });
    const app = shell.boot({ hash: '#/advanced', only: 'advanced', fetch: () => m.fetch });
    await settle(60);
    await assert.rejects(app.ctx.actions.findAccounts(USER_KEY), (e) => e.key === 'errors.no_accounts_found');
  }
});

test('app: a Page key whose Page is not linked says errors.not_linked, a string in both languages', async () => {
  const m = meta({ page: { id: '500', name: 'Club Page' } });
  const app = shell.boot({ hash: '#/advanced', only: 'advanced', fetch: () => m.fetch });
  await settle(60);
  await assert.rejects(app.ctx.actions.findAccounts(PAGE_KEY), (e) => e.key === 'errors.not_linked');
  assert.ok(EN.has('errors.not_linked') && i18n('es').has('errors.not_linked'));
});

// The demo Graph, with debug_token answered by `debug`.
function withDebug(debug, seen) {
  return (window) => {
    const d = window.OPS.demo.createDemoFetch({ kit: window.OPS_KIT, now: Date.now() });
    return (url, init) => {
      if (seen) seen.push(String(url));
      if (/\/debug_token\?/.test(String(url))) {
        if (debug.reject) return Promise.reject(debug.reject(window));
        if (debug.notJson) return Promise.resolve(shell.notJson(debug.status));
        return Promise.resolve(json(debug.status, debug.body));
      }
      return d(url, init);
    };
  };
}

test('app: debug_token refused (100) is not fatal; expiry and comments show as unchecked', async () => {
  const seen = [];
  const app = shell.boot({ hash: '#/advanced', only: 'advanced', fetch: withDebug(graphError(100, '(#100) You must provide an app access token'), seen) });
  await settle(60);
  const r = await app.ctx.actions.testConnection(PAGE_KEY, demo.IGID);
  assert.equal(r.error, null);
  assert.deepEqual([r.key, r.account, r.data, r.comments], ['ok', 'ok', 'ok', 'unchecked']);
  assert.equal(r.expiryChecked, false);
  assert.ok(seen.some((u) => /\/insights\?/.test(u)), 'went on to the totals');
  assert.ok(EN.t('connect.check_unchecked') && EN.t('advanced.status_key_expiry_unchecked'));
});

test('app: debug_token refused, then the account fails for another reason: the key shows unchecked, not failed', async () => {
  const app = shell.boot({ hash: '#/advanced', only: 'advanced', fetch: withDebug(graphError(100, 'refused')) });
  await settle(60);
  const r = await app.ctx.actions.testConnection(PAGE_KEY, '17841400000000999');
  assert.deepEqual([r.key, r.account, r.comments], ['unchecked', 'fail', 'unchecked']);
  assert.ok(r.error && r.error.key);
});

test('app: debug_token 190 still fails the key, and nothing else is asked', async () => {
  const seen = [];
  const app = shell.boot({ hash: '#/advanced', only: 'advanced', fetch: withDebug(graphError(190, 'Invalid OAuth access token.'), seen) });
  await settle(60);
  seen.length = 0;
  const r = await app.ctx.actions.testConnection(PAGE_KEY, demo.IGID);
  assert.deepEqual([r.key, r.account, r.data, r.comments], ['fail', 'fail', 'fail', 'fail']);
  assert.equal(r.error.key, 'errors.invalid_key');
  assert.deepEqual(seen.filter((u) => !/debug_token/.test(u)), []);
});

test('app: an outage, no network or a timeout on debug_token stays fatal with its own message', async () => {
  const timeout = (window) => window.OPS.api.ApiError('timeout', 'timeout', null, 'errors.instagram_down');
  const cases = [
    [{ status: 503, body: {} }, 'errors.instagram_down'],
    [{ status: 200, notJson: true }, 'errors.instagram_down'],
    [{ reject: () => new TypeError('Failed to fetch') }, 'errors.offline'],
    // What the api's own 20 s timer rejects with (the timer itself is tested in api-hardening).
    [{ reject: timeout }, 'errors.instagram_down'],
    [graphError(1, 'An unknown error occurred'), 'errors.unknown'],
    [graphError(2, 'Service temporarily unavailable'), 'errors.unknown'],
  ];
  for (const [debug, key] of cases) {
    const seen = [];
    const app = shell.boot({ hash: '#/advanced', only: 'advanced', fetch: withDebug(debug, seen) });
    await settle(60);
    seen.length = 0;
    const r = await app.ctx.actions.testConnection(PAGE_KEY, demo.IGID);
    assert.equal(r.key, 'fail', key);
    assert.equal(r.error.key, key);
    assert.deepEqual(seen.filter((u) => !/debug_token/.test(u)), [], key + ': nothing else asked');
  }
});

test('app: a debug_token reply that says nothing leaves expiry and comments unchecked', async () => {
  for (const body of [{}, { data: {} }, { data: { expires_at: 0 } }, { data: { scopes: ['instagram_basic'] } }]) {
    const app = shell.boot({ hash: '#/advanced', only: 'advanced', fetch: withDebug({ status: 200, body }) });
    await settle(60);
    const r = await app.ctx.actions.testConnection(PAGE_KEY, demo.IGID);
    assert.equal(r.error, null, JSON.stringify(body));
    assert.equal(r.key, 'ok');
    assert.equal(r.expiryChecked, !!(body.data && 'expires_at' in body.data), JSON.stringify(body));
    assert.equal(r.comments, body.data && body.data.scopes ? 'fail' : 'unchecked', JSON.stringify(body));
  }
});

test('app: a rate limit on debug_token is still fatal', async () => {
  const app = shell.boot({ hash: '#/advanced', only: 'advanced', fetch: withDebug(graphError(4, 'Application request limit reached')) });
  await settle(60);
  const r = await app.ctx.actions.testConnection(PAGE_KEY, demo.IGID);
  assert.equal(r.key, 'fail');
  assert.equal(r.error.key, 'errors.too_many_requests');
});

test('Advanced: after a test where debug_token was refused, the status says the expiry could not be checked', async () => {
  const app = shell.boot({ hash: '#/advanced', only: 'advanced', fetch: withDebug(graphError(100, 'refused')) });
  await settle(120);
  byTestid(app.main(), 'adv-key')[0].value = PAGE_KEY;
  byTestid(app.main(), 'adv-igid')[0].value = demo.IGID;
  click(byTestid(app.main(), 'adv-save-test')[0]);
  await settle(200);
  const status = byTestid(app.main(), 'adv-status')[0].textContent;
  assert.ok(status.includes(EN.t('advanced.status_key_expiry_unchecked')), status);
  assert.ok(!status.includes(EN.t('advanced.status_key_no_expiry')));
});

// Start here, all four steps, with debug_token answering `debug`; -> the success card.
async function startHere(debug) {
  const app = shell.boot({ hash: '#/start', only: 'start', fetch: withDebug(debug) });
  await settle(120);
  const btn = (label) => shell.all(app.main(), (n) => n.tagName === 'BUTTON' && n.textContent.includes(label))[0];
  const press = async (label) => { const b = btn(label); assert.ok(b, 'button ' + label); click(b); await settle(150); };
  return { app, press };
}

test('Start here: the success card says when the comment check did not pass, and nothing when it did', async () => {
  const scopes = (list) => ({ status: 200, body: { data: { type: 'PAGE', expires_at: 0, scopes: list } } });
  const all = ['instagram_basic', 'instagram_manage_insights', 'instagram_manage_comments'];
  const cases = [
    [scopes(all), null],
    [graphError(100, 'refused'), EN.t('connect.success_comments_unchecked')],
    [scopes(all.slice(0, 2)), EN.t('errors.reply_not_enabled')],
  ];
  for (const [debug, line] of cases) {
    const { app, press } = await startHere(debug);
    // Step 1 -> 2: paste the key; 2 -> 3 finds the (demo Page) account; 3 -> 4; then test.
    await press(EN.t('common.next'));
    shell.type(byTestid(app.main(), 'key-input')[0], PAGE_KEY);
    await press(EN.t('connect.btn_connect'));
    await press(EN.t('connect.btn_use_account'));
    await press(EN.t('connect.btn_test'));
    await settle(200);
    const ok = byTestid(app.main(), 'connect-success');
    assert.equal(ok.length, 1, 'connected');
    const extra = byTestid(ok[0], 'success-comments');
    if (line) assert.equal(extra.length === 1 && extra[0].textContent, line);
    else assert.equal(extra.length, 0);
  }
});

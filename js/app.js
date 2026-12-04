// App shell: state, routing, language, data loading and the one context object screens get.
// Contract for screens: docs/SCREENS.md.
(function (window, document) {
  'use strict';

  var OPS = window.OPS;
  var kit = window.OPS_KIT;
  var ui = OPS.ui;
  var h = ui.h;

  // "Posts to analyse" (settings.mediaLimit); 60 unless she picks another.
  var MEDIA_LIMITS = [30, 60, 100];
  var MEDIA_LIMIT = 60;
  var COMMENT_POSTS = 20;
  var STALE_MS = 24 * 3600000;
  var RANGES = [7, 28, 90];
  var SECTIONS = ['profile', 'totals', 'series', 'reachByType', 'online', 'demographics', 'media', 'comments', 'tagged'];

  // route path (first segment) -> screen name, nav item
  var ROUTES = {
    home: { screen: 'home', nav: 'home' },
    create: { screen: 'create', nav: 'create' },
    plan: { screen: 'plan', nav: 'plan' },
    results: { screen: 'results', nav: 'results' },
    more: { screen: 'more', nav: 'more' },
    comments: { screen: 'comments', nav: 'more' },
    peers: { screen: 'peers', nav: 'more' },
    hashtags: { screen: 'hashtags', nav: 'more' },
    report: { screen: 'report', nav: 'more' },
    playbook: { screen: 'playbook', nav: 'more' },
    start: { screen: 'start', nav: 'more' },
    advanced: { screen: 'advanced', nav: 'more' },
  };
  var NAV_MAIN = [
    { id: 'home', href: '#/home', key: 'nav.home', icon: 'home' },
    { id: 'create', href: '#/create', key: 'nav.create', icon: 'create' },
    { id: 'plan', href: '#/plan', key: 'nav.plan', icon: 'plan' },
    { id: 'results', href: '#/results', key: 'nav.results', icon: 'results' },
    { id: 'more', href: '#/more', key: 'nav.menu', icon: 'menu' },
  ];
  // Menú contents; the desktop rail lists them directly (SPEC 2.2).
  var MENU = [
    { id: 'comments', href: '#/comments', key: 'nav.comments', icon: 'comment' },
    { id: 'peers', href: '#/peers', key: 'nav.peers', icon: 'users' },
    { id: 'hashtags', href: '#/hashtags', key: 'nav.hashtags', icon: 'hash' },
    { id: 'report', href: '#/report', key: 'nav.report', icon: 'report' },
    { id: 'playbook', href: '#/playbook', key: 'nav.playbook', icon: 'book' },
    { id: 'start', href: '#/start', key: 'nav.start_here', icon: 'help' },
    { id: 'advanced', href: '#/advanced', key: 'nav.advanced', icon: 'gear' },
  ];

  var store = OPS.storage.createStore(window.localStorage, window.sessionStorage);
  store.migrateFromV1();
  var data = store.load();
  var i18n;
  var api = null;
  var route = null;
  var currentScreen = null;
  var installPrompt = null;
  // Hashtag lookups made in demo mode live only in memory.
  var demoLists = { hashtagLog: [], hashtagCache: {} };
  // Saved ideas and plan entries made in demo mode live only in memory too (they point at demo posts).
  var demoWork = { ideas: [], plan: [] };
  // Other clubs' top posts from the last loadPeer() per account, for Create. Memory only.
  var peersTop = {};

  var S = {
    mode: 'demo',
    range: RANGES.indexOf(data.settings.range) >= 0 ? data.settings.range : 28,
    sections: {},
    analysis: null,
    offline: false,
    refreshing: false,
    cachedAt: null,
    partial: false,
  };

  // ---------- persistence ----------

  function save() {
    try { store.save(data); } catch (e) { ui.toast(i18n.t(e.key || 'errors.unknown')); }
  }

  function mediaLimit() {
    return MEDIA_LIMITS.indexOf(data.settings.mediaLimit) >= 0 ? data.settings.mediaLimit : MEDIA_LIMIT;
  }

  function setSetting(k, v) {
    if (k === 'mediaLimit' && MEDIA_LIMITS.indexOf(v) < 0) return;
    data.settings[k] = v;
    save();
  }

  // ---------- language ----------

  function setLang(lang, persist) {
    i18n = OPS.i18n.createI18n(kit.strings, lang);
    ui.setI18n(i18n);
    document.documentElement.lang = i18n.lang;
    if (persist && data.settings.lang !== i18n.lang) setSetting('lang', i18n.lang);
  }

  // ?lang=en (or es) wins once and is remembered; the parameter is then removed from the address.
  function langFromUrl() {
    var m = /[?&]lang=(es|en)\b/.exec(window.location.search);
    if (!m) return null;
    var clean = window.location.pathname + window.location.search.replace(/([?&])lang=(es|en)&?/, '$1').replace(/[?&]$/, '') + window.location.hash;
    try { window.history.replaceState(null, '', clean); } catch (e) { /* file:// in some browsers */ }
    return m[1];
  }

  // ---------- mode and API ----------

  function modeOf() {
    if (store.getToken() && data.settings.igid && data.settings.demo !== true) return 'live';
    return data.settings.demo === false ? 'none' : 'demo';
  }

  function makeApi(o) {
    return OPS.api.createApi({
      fetch: o.fetch || window.fetch.bind(window), token: o.token, igid: o.igid,
      apiver: data.settings.apiver || OPS.api.DEFAULT_APIVER, now: Date.now,
    });
  }

  function demoApi() {
    return makeApi({ fetch: OPS.demo.createDemoFetch({ kit: kit, now: Date.now() }), token: OPS.demo.TOKEN, igid: OPS.demo.IGID });
  }

  function errorOf(e) {
    if (e && e.key) return { key: e.key, vars: e.vars };
    return { key: 'errors.unknown' };
  }

  function emptySections() {
    var out = {};
    SECTIONS.forEach(function (n) { out[n] = { status: 'idle', data: null, error: null, at: null }; });
    return out;
  }

  function work() { return S.mode === 'demo' ? demoWork : data; }

  function saveWork() { if (S.mode !== 'demo') save(); }

  function copy(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }

  function setMode() {
    S.mode = modeOf();
    demoWork = { ideas: [], plan: [] };
    peersTop = {};
    S.sections = emptySections();
    S.analysis = null;
    S.cachedAt = null;
    S.partial = false;
    api = null;
    if (S.mode === 'live') {
      var cache = store.loadCache(data.settings.igid);
      if (cache && cache.sections) {
        Object.keys(cache.sections).forEach(function (n) {
          if (S.sections[n]) S.sections[n] = { status: 'ok', data: cache.sections[n].data, error: null, at: cache.sections[n].at };
        });
        S.cachedAt = cache.at;
        computeAnalysis();
      }
    }
  }

  // ---------- data loading ----------

  function sectionData(name) { return S.sections[name] ? S.sections[name].data : null; }

  function computeAnalysis() {
    var media = sectionData('media');
    if (!media) { S.analysis = null; return; }
    var profile = sectionData('profile');
    var followers = profile ? profile.followers_count : null;
    var now = Date.now();
    var list = OPS.analysis.normalize(media.media, followers, kit, OPS.plan.linksFor(work().plan, work().ideas, kit));
    S.analysis = { list: list, result: OPS.analysis.whatToDo(list, { followers: followers, now: now, kit: kit }), at: now };
  }

  function changed(name) {
    if (name === 'media' || name === 'profile') computeAnalysis();
    renderChrome();
    if (!currentScreen) return;
    var screen = OPS.screens[currentScreen];
    if (screen && screen.onData) screen.onData(name, ctx);
    else renderScreen(false);
  }

  function run(name, fn) {
    var sec = S.sections[name];
    sec.status = 'loading';
    return fn().then(function (value) {
      S.sections[name] = { status: 'ok', data: value, error: null, at: Date.now() };
      changed(name);
      return true;
    }, function (e) {
      var err = errorOf(e);
      if (err.key === 'errors.offline') S.offline = true;
      S.sections[name] = { status: 'error', data: sec.data, error: err, at: sec.at };
      changed(name);
      return false;
    });
  }

  function loadComments(posts) {
    var media = sectionData('media');
    var profile = sectionData('profile');
    if (!api || !media) return Promise.resolve(false);
    return run('comments', function () {
      return api.loadComments(media.media.slice(0, posts || COMMENT_POSTS), profile ? profile.username : data.settings.username);
    });
  }

  // Loads every section; each one is replaced only when its own call succeeds.
  function refresh() {
    if (S.mode === 'none' || S.refreshing) return Promise.resolve();
    if (S.mode === 'demo') api = demoApi();
    else if (!api) api = makeApi({ token: store.getToken(), igid: data.settings.igid });
    S.refreshing = true;
    S.offline = false;
    renderChrome();
    var range = S.range;
    return run('profile', function () { return api.loadProfile(); }).then(function () {
      return Promise.all([
        run('totals', function () { return api.loadTotals(range); }),
        run('series', function () { return api.loadSeries(range); }),
        run('reachByType', function () { return api.loadReachByFollowType(range); }),
        run('online', function () { return api.loadOnline(); }),
        run('demographics', function () { return api.loadDemographics(); }),
        run('tagged', function () { return api.loadTagged(); }),
        run('media', function () { return api.loadMedia(mediaLimit()); }).then(function (ok) { return ok && loadComments(); }),
      ]);
    }).then(function () {
      S.refreshing = false;
      var media = sectionData('media');
      var totals = sectionData('totals');
      S.partial = SECTIONS.some(function (n) { return S.sections[n].status === 'error' && S.sections[n].error.key !== 'errors.offline'; }) ||
        !!(media && media.insightsFailed) || !!(totals && totals.dropped && totals.dropped.length);
      if (S.sections.media.status === 'ok' && S.sections.profile.status === 'ok') S.cachedAt = null;
      if (S.mode === 'live') saveCache();
      renderChrome();
    });
  }

  function saveCache() {
    var out = {};
    SECTIONS.forEach(function (n) {
      var s = S.sections[n];
      if (s.data != null) out[n] = { data: s.data, at: s.at };
    });
    try { store.saveCache({ igid: data.settings.igid, at: Date.now(), sections: out }); } catch (e) { /* a full cache only costs the next start-up draw */ }
  }

  function lastUpdated() {
    var p = S.sections.profile;
    var m = S.sections.media;
    var ats = [p.at, m.at].filter(Boolean);
    return ats.length ? Math.min.apply(null, ats) : null;
  }

  // ---------- actions ----------

  function hashtagLists() { return S.mode === 'demo' ? demoLists : data.lists; }

  function hashtagIgid() { return S.mode === 'demo' ? OPS.demo.IGID : data.settings.igid; }

  function currentApi() {
    if (api) return api;
    if (S.mode === 'demo') return (api = demoApi());
    if (S.mode === 'live') return (api = makeApi({ token: store.getToken(), igid: data.settings.igid }));
    return null;
  }

  var actions = {
    refresh: refresh,
    // Totals for any period, without touching the shared sections or the saved period.
    // Rejects with {key, vars} when the totals cannot be loaded; reachByType is null if only it fails.
    loadTotals: function (range) {
      var a = currentApi();
      if (!a) return Promise.reject({ key: 'errors.not_connected' });
      if (RANGES.indexOf(range) < 0) return Promise.reject({ key: 'errors.unknown' });
      return Promise.all([
        a.loadTotals(range),
        a.loadReachByFollowType(range).catch(function () { return null; }),
      ]).then(function (r) {
        return { totals: r[0].totals, prevTotals: r[0].prevTotals, dropped: r[0].dropped, reachByType: r[1] };
      }, function (e) { throw errorOf(e); });
    },
    loadComments: loadComments,
    postReply: function (commentId, text) {
      if (!api) return Promise.reject({ key: 'errors.not_connected' });
      // On success the comment leaves the unanswered list, so the badges update.
      return api.postReply(commentId, text).then(function (res) {
        var c = S.sections.comments;
        if (c.data) {
          c.data = Object.assign({}, c.data, {
            pending: c.data.pending.filter(function (x) { return x.id !== commentId; }),
            answered: c.data.answered + 1,
          });
          changed('comments');
        }
        return res;
      });
    },
    // Also keeps that club's top posts of the last 30 days for Create (ctx.peersTop).
    loadPeer: function (username) {
      if (!api) return Promise.reject({ key: 'errors.not_connected' });
      return api.loadPeer(username).then(function (r) {
        var now = Date.now();
        var classify = OPS.analysis.pillarClassifier(kit);
        peersTop[username] = OPS.analysis.summarizeAccount(r.account, r.media || [], now, { sinceMs: now - 30 * OPS.util.DAY_MS }).top.map(function (m) {
          return {
            username: r.account.username || username, format: m.format, pillar: classify(m.caption, OPS.util.hashtagsOf(m.caption)),
            caption: m.caption, likes: +m.like_count || 0, comments: +m.comments_count || 0, permalink: m.permalink,
          };
        });
        return r;
      });
    },
    hashtagDecision: function (tag) {
      return OPS.storage.hashtagDecision({ lists: hashtagLists() }, hashtagIgid(), tag, Date.now());
    },
    hashtagQuota: function () {
      return OPS.storage.hashtagQuota({ lists: hashtagLists() }, hashtagIgid(), Date.now());
    },
    // Fetches and logs a lookup (call hashtagDecision first; ask before one that counts).
    lookupHashtag: function (tag) {
      if (!api) return Promise.reject({ key: 'errors.not_connected' });
      return api.lookupHashtag(tag).then(function (result) {
        var next = OPS.storage.recordHashtagLookup({ lists: hashtagLists() }, hashtagIgid(), tag, Date.now(), result);
        if (S.mode === 'demo') demoLists = { hashtagLog: next.lists.hashtagLog, hashtagCache: next.lists.hashtagCache };
        else { data.lists.hashtagLog = next.lists.hashtagLog; data.lists.hashtagCache = next.lists.hashtagCache; save(); }
        return result;
      });
    },
    // Connection flow. A token is kept only in memory until connect() stores it.
    findAccounts: function (token) {
      var t = token || store.getToken();
      var tmp = t ? makeApi({ token: t, igid: '' }) : demoApi();
      return tmp.findAccounts().then(function (list) {
        if (!list.length) throw { key: 'errors.no_accounts_found' };
        return list;
      });
    },
    testConnection: function (token, igid) {
      var tmp = makeApi({ token: token || store.getToken(), igid: igid || data.settings.igid });
      var out = { key: 'waiting', account: 'waiting', data: 'waiting', comments: 'waiting', error: null, expiresAt: null, username: null };
      return tmp.debugToken().then(function (d) {
        out.key = 'ok';
        out.expiresAt = d.expiresAt;
        out.comments = d.missing.indexOf('instagram_manage_comments') >= 0 ? 'fail' : 'ok';
        return tmp.loadProfile();
      }).then(function (p) {
        out.account = 'ok';
        out.username = p.username;
        return tmp.loadTotals(7);
      }).then(function () {
        out.data = 'ok';
        return out;
      }, function (e) {
        ['key', 'account', 'data', 'comments'].forEach(function (k) { if (out[k] === 'waiting') out[k] = 'fail'; });
        out.error = errorOf(e);
        return out;
      });
    },
    connect: function (o) {
      store.setToken(o.token, o.remember !== false);
      data.settings.igid = o.igid;
      if (o.username) data.settings.username = o.username;
      data.settings.demo = null;
      data.settings.onboarded = true;
      save();
      store.clearCache();
      setMode();
      renderAll(false);
      return refresh();
    },
    disconnect: function () {
      store.clearToken();
      store.clearCache();
      data.settings.demo = false;
      save();
      setMode();
      renderAll(false);
      ui.toast(i18n.t('connect.disconnected_toast'));
    },
    enterDemo: function () {
      setSetting('demo', true);
      setMode();
      renderAll(false);
      return refresh();
    },
    exitDemo: function () {
      setSetting('demo', false);
      setMode();
      renderAll(false);
    },
    exportBackup: function () { return store.exportBackup(); },
    importBackup: function (text) {
      data = store.importBackup(text);
      setLang(data.settings.lang, false);
      setMode();
      renderAll(false);
      return refresh();
    },
    eraseAll: function () {
      store.eraseAll();
      demoLists = { hashtagLog: [], hashtagCache: {} };
      data = OPS.storage.defaultData();
      setLang(i18n.lang, false);
      setMode();
      ui.toast(i18n.t('advanced.erased_toast'));
      go('#/home');
      refresh();
    },
    install: function () {
      if (!installPrompt) return;
      installPrompt.prompt();
      installPrompt = null;
    },
  };

  // ---------- context for screens ----------

  function ago(ts) {
    var mins = Math.floor((Date.now() - ts) / 60000);
    if (mins < 1) return i18n.t('common.just_now');
    if (mins < 60) return i18n.t('common.minutes_ago', { N: mins });
    var hours = Math.floor(mins / 60);
    if (hours < 24) return i18n.t('common.hours_ago', { N: hours });
    return i18n.t('common.days_ago', { N: Math.floor(hours / 24) });
  }

  function rangeControl(cls) {
    return h('label', { class: ['range-control', cls] },
      h('span', { class: 'range-label' }, i18n.t('app.range_label')),
      ui.select({
        options: RANGES.map(function (n) { return { value: n, label: i18n.t('app.range_' + n) }; }),
        value: S.range, onChange: function (v) { ctx.setRange(+v); },
      }));
  }

  function updatedLine() {
    var at = lastUpdated();
    if (!at) return null;
    var stale = Date.now() - at > STALE_MS;
    return h('p', { class: ['updated', stale && 'updated-stale'] }, stale ? ui.icon('clock') : null, i18n.t('app.last_updated', { TIME: ago(at) }));
  }

  function byId(list, id) { return list.filter(function (x) { return x.id === id; })[0] || null; }

  function upsert(list, item) {
    var i = list.findIndex(function (x) { return x.id === item.id; });
    if (i >= 0) list[i] = item; else list.push(item);
  }

  var ctx = {
    kit: kit,
    core: OPS,
    ui: ui,
    get lang() { return i18n.lang; },
    get i18n() { return i18n; },
    t: function (key, vars) { return i18n.t(key, vars); },
    pick: function (T) { return i18n.pick(T); },
    plural: function (n, oneKey, manyKey) { return i18n.plural(n, oneKey, manyKey); },
    number: function (n, decimals) { return OPS.i18n.formatNumber(n, i18n.lang, decimals); },
    date: function (d, opts) { return OPS.i18n.formatDate(d, i18n.lang, opts); },
    ago: ago,
    get mode() { return S.mode; },
    get isDemo() { return S.mode === 'demo'; },
    get range() { return S.range; },
    setRange: function (n) {
      if (RANGES.indexOf(n) < 0 || n === S.range) return;
      S.range = n;
      setSetting('range', n);
      renderChrome();
      if (!api) return;
      run('totals', function () { return api.loadTotals(n); });
      run('series', function () { return api.loadSeries(n); });
      run('reachByType', function () { return api.loadReachByFollowType(n); });
    },
    section: function (name) { return S.sections[name]; },
    data: sectionData,
    get analysis() { return S.analysis; },
    get peersTop() {
      return copy(Object.keys(peersTop).reduce(function (a, k) { return a.concat(peersTop[k]); }, []));
    },
    get unanswered() {
      var c = sectionData('comments');
      return c ? c.pending.length : null;
    },
    get lastUpdated() { return lastUpdated(); },
    get offline() { return S.offline; },
    get refreshing() { return S.refreshing; },
    get settings() { return Object.assign({}, data.settings, { mediaLimit: mediaLimit() }); },
    mediaLimits: MEDIA_LIMITS.slice(),
    setSetting: setSetting,
    get lists() { return data.lists; },
    update: function (fn) { fn(data); save(); },
    saved: {
      list: function () { return copy(work().ideas); },
      get: function (id) { return copy(byId(work().ideas, id)); },
      put: function (idea) { upsert(work().ideas, copy(idea)); saveWork(); computeAnalysis(); },
      remove: function (id) { var w = work(); w.ideas = w.ideas.filter(function (x) { return x.id !== id; }); saveWork(); computeAnalysis(); },
    },
    plan: {
      list: function () { return copy(work().plan); },
      put: function (entry) { upsert(work().plan, copy(entry)); saveWork(); computeAnalysis(); },
      remove: function (id) { var w = work(); w.plan = w.plan.filter(function (x) { return x.id !== id; }); saveWork(); computeAnalysis(); },
      replace: function (entries) { work().plan = copy(entries); saveWork(); computeAnalysis(); },
    },
    actions: actions,
    errorOf: errorOf,
    storageBytes: function () {
      var n = 0;
      Object.keys(OPS.storage.KEYS).forEach(function (k) {
        var v = window.localStorage.getItem(OPS.storage.KEYS[k]);
        if (v) n += v.length * 2;
      });
      return n;
    },
    get hasToken() { return !!store.getToken(); },
    get tokenRemembered() { return !!window.localStorage.getItem(OPS.storage.KEYS.token); },
    install: {
      get available() {
        var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
        return !standalone && !data.settings.installDismissed && !!data.settings.welcomeDismissed && (!!installPrompt || isIos());
      },
      get canPrompt() { return !!installPrompt; },
      get ios() { return isIos(); },
      prompt: function () { actions.install(); },
      dismiss: function () { setSetting('installDismissed', true); },
    },
    get route() { return route; },
    go: go,
    rerender: function () { renderScreen(false); },
    rangeControl: rangeControl,
    updatedLine: updatedLine,
    toast: function (text, o) { ui.toast(text, o); },
  };

  function isIos() { return /iphone|ipad|ipod/i.test(window.navigator.userAgent); }

  // ---------- routing ----------

  function parse(hash) {
    var path = String(hash || '').replace(/^#\/?/, '');
    var query = {};
    var q = path.indexOf('?');
    if (q >= 0) {
      new URLSearchParams(path.slice(q + 1)).forEach(function (v, k) { query[k] = v; });
      path = path.slice(0, q);
    }
    var parts = path.split('/').filter(Boolean).map(decodeURIComponent);
    var def = ROUTES[parts[0]];
    if (!def) return null;
    var r = { screen: def.screen, nav: def.nav, path: '/' + parts.join('/'), params: { view: null, id: null }, query: query };
    if (parts[0] === 'create') {
      r.params.view = parts[1] === 'ideas' ? 'ideas' : parts[1] === 'saved' ? 'saved' : parts[1] === 'script' && parts[2] ? 'script' : 'pick';
      if (r.params.view === 'script') r.params.id = parts[2];
    } else if (parts[0] === 'plan') {
      r.params.view = parts[1] === 'month' ? 'month' : 'week';
    } else if (parts[0] === 'results' && parts[1] === 'posts') {
      r.screen = 'posts';
      r.params.view = 'posts';
    }
    return r;
  }

  function go(hash) {
    if (window.location.hash === hash) onRoute();
    else window.location.hash = hash;
  }

  function onRoute() {
    var r = parse(window.location.hash);
    if (!r) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search + '#/home');
      r = parse('#/home');
    }
    route = r;
    renderChrome();
    renderScreen(true);
  }

  // ---------- rendering ----------

  function renderScreen(moveFocus) {
    var main = document.getElementById('main');
    var name = route.screen;
    var screen = OPS.screens && OPS.screens[name];
    var scroll = window.scrollY;
    var page = h('div', { class: ['page', 'page-' + name], testid: 'screen-' + name });
    ui.clear(main).appendChild(page);
    currentScreen = name;
    if (screen) screen.render(page, ctx, { view: route.params.view, id: route.params.id, query: route.query });
    var h1 = page.querySelector('h1');
    if (h1) {
      h1.setAttribute('tabindex', '-1');
      document.title = h1.textContent + ' · ' + i18n.t('app.name');
    }
    if (moveFocus) {
      window.scrollTo(0, 0);
      if (h1) h1.focus({ preventScroll: true });
    } else {
      window.scrollTo(0, scroll);
    }
  }

  function accountLine() {
    if (S.mode === 'demo') return i18n.t('connect.status_demo');
    if (S.mode === 'none') return i18n.t('connect.status_not_connected');
    var p = sectionData('profile');
    return i18n.t('connect.status_connected', { USERNAME: (p && p.username) || data.settings.username || '' });
  }

  function renderHeader() {
    var header = ui.clear(document.getElementById('header'));
    var refreshBtn = ui.button({
      variant: 'on-navy', icon: 'refresh', label: i18n.t(S.refreshing ? 'app.refreshing' : 'app.btn_refresh'),
      cls: 'header-refresh', testid: 'refresh',
      onClick: function () { refresh(); },
    });
    if (S.refreshing) refreshBtn.setAttribute('aria-busy', 'true');
    if (S.mode === 'none') ui.setDisabled(refreshBtn, i18n.t('errors.not_connected'));
    else if (S.offline && !S.refreshing) ui.setDisabled(refreshBtn, i18n.t('errors.offline'));
    var langBtn = function (lang) {
      return h('button', {
        type: 'button', class: 'lang-btn', lang: lang, 'aria-pressed': String(i18n.lang === lang),
        'aria-label': i18n.t('app.language_' + lang), testid: 'lang-' + lang,
        onClick: function () { switchLang(lang); },
      }, lang.toUpperCase());
    };
    ui.append(header, [
      h('a', { href: '#/home', class: 'brand' },
        h('img', { class: 'brand-mark', src: 'content-kit/brand/open-padel-mark-white.png', alt: i18n.t('app.name'), width: '32', height: '32' }),
        h('span', { class: 'brand-name', 'aria-hidden': 'true' }, i18n.t('app.name'))),
      h('p', { class: 'account', testid: 'account-line' }, accountLine()),
      S.mode === 'none' ? null : rangeControl('header-range'),
      refreshBtn,
      h('div', { class: 'lang', role: 'group', 'aria-label': i18n.t('app.language_label') }, langBtn('es'), langBtn('en')),
    ]);
  }

  function renderBanners() {
    var box = ui.clear(document.getElementById('banners'));
    var onHome = route && route.screen === 'home';
    if (S.offline) {
      var at = lastUpdated();
      box.appendChild(ui.banner({ variant: 'offline', title: i18n.t('app.offline_banner'), text: at ? i18n.t('app.last_updated', { TIME: ago(at) }) : null, testid: 'banner-offline' }));
    } else if (S.cachedAt) {
      box.appendChild(ui.banner({ variant: 'info', text: i18n.t('app.updated_ago', { TIME: ago(S.cachedAt) }), compact: true, testid: 'banner-cached' }));
    }
    if (S.partial && !S.offline) box.appendChild(ui.banner({ variant: 'partial', text: i18n.t('errors.partial_data'), compact: true }));
    if (S.mode !== 'demo') return;
    var connect = ui.linkButton({ href: '#/start', label: i18n.t('app.demo_banner_btn_connect'), variant: onHome ? 'primary' : 'quiet' });
    if (!onHome) {
      box.appendChild(ui.banner({ variant: 'demo', title: i18n.t('app.demo_banner_title'), actions: [connect], compact: true, testid: 'banner-demo' }));
      return;
    }
    box.appendChild(ui.banner({
      variant: 'demo', title: i18n.t('app.demo_banner_title'), testid: 'banner-demo',
      text: [i18n.t('app.demo_banner_text'), i18n.t('app.demo_banner_how_to_leave')],
      actions: [connect, ui.button({ label: i18n.t('app.demo_banner_btn_exit'), variant: 'secondary', onClick: actions.exitDemo })],
    }));
  }

  function navLink(item, extra) {
    var active = route && (route.nav === item.id || route.screen === item.id);
    var badge = item.id === 'more' || item.id === 'comments' ? ctx.unanswered : null;
    var label = i18n.t(item.key);
    return h('li', { class: extra ? 'nav-extra' : null },
      h('a', {
        href: item.href, class: 'nav-item', 'aria-current': active ? 'page' : null, testid: 'nav-' + item.id,
        'aria-label': badge ? label + ', ' + i18n.t('comments.unanswered_count', { N: badge }) : null,
      },
      h('span', { class: 'nav-ind' }, ui.icon(item.icon)),
      h('span', { class: 'nav-label' }, label),
      badge ? h('span', { class: 'nav-badge', 'aria-hidden': 'true' }, String(badge)) : null));
  }

  function renderNav() {
    var nav = ui.clear(document.getElementById('nav'));
    nav.setAttribute('aria-label', i18n.t('nav.main_label'));
    ui.append(nav, [
      h('ul', { class: 'nav-main' }, NAV_MAIN.map(function (item) { return navLink(item); })),
      h('ul', { class: 'nav-rail-extra' }, MENU.map(function (item) { return navLink(item, true); })),
    ]);
  }

  function renderChrome() {
    if (!route) return;
    renderHeader();
    renderBanners();
    renderNav();
    document.getElementById('skip').textContent = i18n.t('app.skip_to_content');
  }

  function renderAll(moveFocus) {
    renderChrome();
    renderScreen(moveFocus);
  }

  function switchLang(lang) {
    if (lang === i18n.lang) return;
    var active = document.activeElement && document.activeElement.getAttribute('data-testid');
    setLang(lang, true);
    renderAll(false);
    var back = active && document.querySelector('[data-testid="' + active + '"]');
    if (back) back.focus();
  }

  // ---------- start ----------

  function start() {
    setLang(langFromUrl() || data.settings.lang, true);
    ui.setI18n(i18n);
    setMode();
    window.addEventListener('hashchange', onRoute);
    window.addEventListener('offline', function () { S.offline = true; renderChrome(); });
    window.addEventListener('online', function () { S.offline = false; renderChrome(); });
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      installPrompt = e;
      if (currentScreen === 'home') renderScreen(false);
    });
    if (window.location.protocol !== 'file:') {
      document.head.appendChild(h('link', { rel: 'manifest', href: 'manifest.webmanifest' }));
    }
    onRoute();
    refresh();
  }

  start();
})(window, document);

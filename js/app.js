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
  // One slow or failed call is not "offline": that takes the browser's offline event or this
  // many network failures in a row.
  var OFFLINE_AFTER = 3;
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

  // Storage the browser blocks (Safari "block all cookies" throws on access) is replaced by memory:
  // the app runs, says so, and keeps nothing.
  var storageBlocked = false;
  var localLike;
  var sessionLike;
  try {
    localLike = window.localStorage;
    sessionLike = window.sessionStorage;
    localLike.getItem(OPS.storage.KEYS.data);
    sessionLike.getItem(OPS.storage.KEYS.token);
  } catch (e) {
    storageBlocked = true;
    localLike = OPS.storage.memoryStorage();
    sessionLike = OPS.storage.memoryStorage();
  }
  // file:// pages share one localStorage with every other local page: the key is never kept there.
  var isFile = window.location.protocol === 'file:';
  // Saved items that did not pass and were left out, on load or on a save: said in a banner, this session.
  var droppedItems = 0;
  var store = OPS.storage.createStore(localLike, sessionLike, {
    onDropped: function (n) { droppedItems += n; renderChrome(); },
  });
  store.migrateFromV1({ noRemember: isFile });
  if (isFile) store.moveTokenToSession();
  var loaded = store.loadChecked();
  var data = loaded.data;
  adoptSessionGuards();
  // Set while stored data that did not read back is waiting for her "start fresh": nothing is saved.
  var corruptKey = loaded.corruptKey;
  droppedItems += loaded.dropped || 0;
  var i18n;
  var api = null;
  // Bumped on every mode or account change; async results of an older generation are dropped.
  var gen = 0;
  var route = null;
  var currentScreen = null;
  var installPrompt = null;
  // Demo hashtag lookups, reply rotation, saved ideas and plan entries live only in memory.
  var demoLists = emptyDemoLists();
  var demoWork = { ideas: [], plan: [] };
  // Other clubs' top posts from the last loadPeer() per account, for Create. Memory only.
  var peersTop = Object.create(null);
  // Sections whose numbers belong to one period; their data carries the range it was loaded for.
  var RANGED = { totals: true, series: true, reachByType: true };

  var S = {
    mode: 'demo',
    range: RANGES.indexOf(data.settings.range) >= 0 ? data.settings.range : 28,
    sections: {},
    analysis: null,
    offline: false,
    netFails: 0,
    refreshing: false,
    refreshGen: -1,
    cachedAt: null,
    partial: false,
  };

  function emptyDemoLists() {
    // The example starts with its sample clubs (S11).
    return { peers: OPS.demo && OPS.demo.PEERS ? OPS.demo.PEERS.slice() : [], hashtagLog: [], hashtagCache: Object.create(null), rotation: { replies: {} }, replyUnknown: [], replyAnswered: [] };
  }

  // ---------- reply guard: a public reply is never sent twice ----------
  // replySending[id]: a reply POST for that comment is in flight (memory, this tab). Stored in
  // lists.replyUnknown ({id, t} only): a reply that may have reached Instagram. It is written
  // before the POST, so a reload or another tab mid-send also sees it, and removed only when the
  // outcome is known (posted, refused, or a check of the replies says whether it is there).
  var replySending = Object.create(null);
  // The club's username as read from Meta in this page ({igid, name}), for matching its replies.
  var SESSION_START = Date.now();
  var freshName = null;

  // lists.replyAnswered ({id, t} only): comments answered from here in the last ANSWERED_MS, so a
  // reload while Meta's list still shows them unanswered does not offer Post again.
  var ANSWERED_MS = 24 * 3600000;

  function guardList(name) {
    var l = S.mode === 'demo' ? demoLists : data.lists;
    if (!Array.isArray(l[name])) l[name] = [];
    return l[name];
  }

  function inList(name, id) {
    var since = name === 'replyAnswered' ? Date.now() - ANSWERED_MS : -Infinity;
    return guardList(name).some(function (x) { return x.id === id && !x.off && x.t >= since; });
  }

  // A lifted guard stays as {id, t, off: true} for ANSWERED_MS, so merging another tab's older
  // copy (storage.mergeWork) does not bring it back.
  function setInList(name, id, on) {
    var now = Date.now();
    var list = guardList(name).filter(function (x) { return x.id !== id && (name === 'replyUnknown' && !x.off ? true : x.t >= now - ANSWERED_MS); });
    list.push(on ? { id: id, t: now } : { id: id, t: now, off: true });
    if (S.mode === 'demo') { demoLists[name] = list; return; }
    data.lists[name] = list;
    saveGuards();
  }

  // Live guards: to the session mirror (kept when the main store is blocked or did not read back)
  // and the main store.
  function saveGuards() {
    store.saveGuards(data.settings.igid, data.lists);
    save();
  }

  function setGuard(id, on) { setInList('replyUnknown', id, on); }

  // A check that does not find the club's reply lifts the guard only once the guard is this old:
  // a reply Instagram accepted can take a moment to appear in its replies list.
  var SETTLE_MS = 2 * 60000;

  // When the reply guard for id was set (ms), or null.
  function guardSince(id) {
    var g = guardList('replyUnknown').filter(function (x) { return x.id === id && !x.off; })[0];
    return g ? g.t : null;
  }

  // 'sending' | 'unknown' | 'sent' | null
  function replyGuard(id) {
    if (replySending[id]) return 'sending';
    if (inList('replyUnknown', id)) return 'unknown';
    return inList('replyAnswered', id) ? 'sent' : null;
  }

  // Account change: guards belong to the old account's comments. The caller saves once the new
  // account is set (a save under the old one would merge the stored guards back in).
  function clearReplyGuards() {
    replySending = Object.create(null);
    demoLists.replyUnknown = [];
    demoLists.replyAnswered = [];
    data.lists.replyUnknown = [];
    data.lists.replyAnswered = [];
  }

  // Guards this session kept for the current account (the main store may be blocked, unreadable
  // or older, or the account was just connected again): merged in.
  function adoptSessionGuards() {
    var g = store.loadGuards(data.settings.igid);
    if (g) Object.assign(data.lists, OPS.storage.mergeGuards(data.lists, g, true));
  }

  // The outcome is known and the club's reply is there: one write for both lists.
  function markAnswered(id) {
    var now = Date.now();
    var since = now - ANSWERED_MS;
    var l = S.mode === 'demo' ? demoLists : data.lists;
    l.replyUnknown = guardList('replyUnknown').filter(function (x) { return x.id !== id && (!x.off || x.t >= since); }).concat([{ id: id, t: now, off: true }]);
    l.replyAnswered = guardList('replyAnswered').filter(function (x) { return x.id !== id && x.t >= since; }).concat([{ id: id, t: now }]);
    if (S.mode !== 'demo') saveGuards();
  }

  // ---------- persistence ----------

  function save(o) {
    if (corruptKey) return;
    try { data = store.save(data, o); } catch (e) { ui.toast(i18n.errorText(e.key)); }
  }

  function mediaLimit() {
    return MEDIA_LIMITS.indexOf(data.settings.mediaLimit) >= 0 ? data.settings.mediaLimit : MEDIA_LIMIT;
  }

  var VALID_SETTING = {
    mediaLimit: function (v) { return MEDIA_LIMITS.indexOf(v) >= 0; },
    range: function (v) { return RANGES.indexOf(v) >= 0; },
    lang: function (v) { return v === 'es' || v === 'en'; },
    igid: function (v) { return v === '' || OPS.util.validId(v); },
    apiver: OPS.util.validApiver,
  };

  // Returns false (and changes nothing) for a value that does not pass.
  function setSetting(k, v) {
    if (VALID_SETTING[k] && !VALID_SETTING[k](v)) return false;
    if ((k === 'igid' || k === 'apiver') && data.settings[k] !== v) api = null;
    data.settings[k] = v;
    save();
    return true;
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

  // Screens may define reset(): their in-memory state is dropped on every mode or account change.
  function resetScreens() {
    Object.keys(OPS.screens || {}).forEach(function (n) {
      var s = OPS.screens[n];
      if (s && typeof s.reset === 'function') s.reset();
    });
  }

  function setMode() {
    gen += 1;
    S.mode = modeOf();
    S.refreshing = false;
    demoWork = { ideas: [], plan: [] };
    demoSeeded = false;
    demoLists = emptyDemoLists();
    peersTop = Object.create(null);
    S.sections = emptySections();
    S.analysis = null;
    S.cachedAt = null;
    S.partial = false;
    S.offline = false;
    api = null;
    resetScreens();
    if (S.mode === 'live') {
      var cache = store.loadCache(data.settings.igid);
      if (cache && cache.sections) {
        Object.keys(cache.sections).forEach(function (n) {
          if (S.sections[n]) S.sections[n] = { status: 'ok', data: cache.sections[n].data, error: null, at: cache.sections[n].at, cached: true };
        });
        S.cachedAt = cache.at;
        computeAnalysis();
      }
    }
  }

  // ---------- data loading ----------

  // What screens see of a section. Numbers loaded for another period are never shown under the
  // selected one: until the right period arrives the section reads as loading (or its error).
  function view(name) {
    var s = S.sections[name];
    if (!s || !RANGED[name] || s.data == null || s.data.range === S.range) return s;
    return { status: s.status === 'error' ? 'error' : 'loading', data: null, error: s.error, at: null };
  }

  function sectionData(name) { var s = view(name); return s ? s.data : null; }

  // S15: the example opens with three plan entries this week, in memory like all demo work.
  var demoSeeded = false;
  function seedDemoPlan(list) {
    if (S.mode !== 'demo' || demoSeeded || !list.length) return;
    demoSeeded = true;
    if (!demoWork.plan.length) demoWork.plan = OPS.plan.demoSeed(list, Date.now(), kit);
  }

  function computeAnalysis() {
    var media = sectionData('media');
    if (!media) { S.analysis = null; return; }
    var profile = sectionData('profile');
    var followers = profile ? profile.followers_count : null;
    var now = Date.now();
    if (S.mode === 'demo' && !demoSeeded) seedDemoPlan(OPS.analysis.normalize(media.media, followers, kit, {}));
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

  // Runs one loader and writes its section, unless the mode or account changed meanwhile, or (for
  // a period section) the selected period is no longer the one it was loaded for.
  function run(name, fn, range) {
    var g = gen;
    var current = function () { return g === gen && (range == null || range === S.range); };
    S.sections[name] = Object.assign({}, S.sections[name], { status: 'loading' });
    return Promise.resolve().then(fn).then(function (value) {
      if (!current()) return false;
      S.netFails = 0;
      S.sections[name] = { status: 'ok', data: value, error: null, at: Date.now() };
      changed(name);
      return true;
    }, function (e) {
      if (!current()) return false;
      var err = errorOf(e);
      if (err.key === 'errors.offline') { S.netFails++; if (S.netFails >= OFFLINE_AFTER) S.offline = true; }
      var sec = S.sections[name];
      S.sections[name] = { status: 'error', data: sec.data, error: err, at: sec.at, cached: sec.cached };
      changed(name);
      return false;
    });
  }

  function loadComments(posts) {
    var media = sectionData('media');
    var profile = sectionData('profile');
    var a = currentApi();
    if (!a || !media) return Promise.resolve(false);
    return run('comments', function () {
      return a.loadComments(media.media.slice(0, posts || COMMENT_POSTS), profile ? profile.username : data.settings.username);
    });
  }

  function updatePartial() {
    var media = sectionData('media');
    var totals = sectionData('totals');
    S.partial = SECTIONS.some(function (n) { return S.sections[n].status === 'error' && S.sections[n].error.key !== 'errors.offline'; }) ||
      !!(media && media.insightsFailed) || !!(totals && totals.dropped && totals.dropped.length) ||
      !!(totals && totals.prevError);
  }

  // Loads every section; each one is replaced only when its own call succeeds. A refresh still
  // running from before a mode change is left to be ignored, and a new one starts.
  function refresh() {
    if (S.mode === 'none') return Promise.resolve();
    if (S.refreshing && S.refreshGen === gen) return S.refreshPromise;
    var g = gen;
    var a = currentApi();
    var range = S.range;
    S.refreshing = true;
    S.refreshGen = g;
    S.offline = false;
    renderChrome();
    S.refreshPromise = run('profile', function () { return a.loadProfile(); }).then(function () {
      if (g !== gen) return null;
      var profile = sectionData('profile');
      var followers = profile ? profile.followers_count : null;
      return Promise.all([
        run('totals', function () { return a.loadTotals(range); }, range),
        run('series', function () { return a.loadSeries(range); }, range),
        run('reachByType', function () { return a.loadReachByFollowType(range); }, range),
        run('online', function () { return a.loadOnline(followers); }),
        run('demographics', function () { return a.loadDemographics(followers); }),
        run('tagged', function () { return a.loadTagged(); }),
        run('media', function () { return a.loadMedia(mediaLimit()); }).then(function (ok) {
          if (g !== gen) return false;
          if (ok) return loadComments();
          var c = S.sections.comments;
          if (c.data && c.status !== 'error') {
            S.sections.comments = { status: 'error', data: c.data, error: S.sections.media.error, at: c.at, cached: c.cached, stale: true };
            changed('comments');
          }
          return false;
        }),
      ]);
    }).then(function () {
      if (g !== gen) return;
      updatePartial();
      if (S.sections.media.status === 'ok' && S.sections.profile.status === 'ok') S.cachedAt = null;
      if (S.mode === 'live') saveCache();
    }).catch(function (e) {
      if (window.console) window.console.error('refresh failed', e && e.key ? e.key : 'unexpected');
    }).then(function () {
      if (S.refreshGen !== g) return;
      S.refreshing = false;
      renderChrome();
    });
    return S.refreshPromise;
  }

  function saveCache() {
    var out = {};
    SECTIONS.forEach(function (n) {
      var s = S.sections[n];
      if (s.data != null) out[n] = { data: s.data, at: s.at };
    });
    try { store.saveCache({ igid: data.settings.igid, at: Date.now(), sections: out }); } catch (e) { /* a full cache only costs the next start-up draw */ }
  }

  // The oldest load among the sections the main screens show, so "updated" never flatters.
  function lastUpdated() {
    var ats = ['profile', 'media', 'totals', 'series'].map(function (n) {
      var s = view(n);
      return s && s.data != null ? s.at : null;
    }).filter(Boolean);
    return ats.length ? Math.min.apply(null, ats) : null;
  }

  // ---------- actions ----------

  function hashtagLists() { return S.mode === 'demo' ? demoLists : data.lists; }

  function hashtagIgid() { return S.mode === 'demo' ? OPS.demo.IGID : data.settings.igid; }

  function setHashtagLists(next) {
    if (S.mode === 'demo') {
      demoLists.hashtagLog = next.lists.hashtagLog;
      demoLists.hashtagCache = next.lists.hashtagCache;
    } else {
      data.lists.hashtagLog = next.lists.hashtagLog;
      data.lists.hashtagCache = next.lists.hashtagCache;
      save();
    }
  }

  function currentApi() {
    if (api) return api;
    if (S.mode === 'demo') return (api = demoApi());
    if (S.mode === 'live') return (api = makeApi({ token: store.getToken(), igid: data.settings.igid }));
    return null;
  }

  function stale() { return { key: 'errors.unknown', stale: true }; }

  // The club's username for matching its replies: the profile loaded in this page, else one fresh
  // account read (a cached profile may predate a rename, and a missed match would lift the guard).
  // Rejects when it cannot be read, so the guard stays.
  function clubUsername(a) {
    var igid = data.settings.igid;
    var sec = S.sections.profile;
    if (sec && sec.data && sec.data.username && !sec.cached && sec.at >= SESSION_START) return Promise.resolve(String(sec.data.username));
    if (freshName && freshName.igid === igid) return Promise.resolve(freshName.name);
    return a.loadProfile().then(function (p) {
      if (!p || !p.username) throw { key: 'errors.unknown' };
      freshName = { igid: igid, name: String(p.username) };
      return freshName.name;
    }, function (e) { throw errorOf(e); });
  }

  // The club has replied to this comment: it leaves the unanswered list, so the badges update.
  function answeredNow(commentId) {
    var c = S.sections.comments;
    if (!c.data) return;
    c.data = Object.assign({}, c.data, {
      pending: c.data.pending.filter(function (x) { return x.id !== commentId; }),
      answered: c.data.answered + 1,
    });
    changed('comments');
  }

  function reload() {
    try { window.history.replaceState(null, '', window.location.pathname + window.location.search + '#/home'); } catch (e) { /* file:// */ }
    window.location.reload();
  }

  var actions = {
    refresh: refresh,
    // Totals for any period, without touching the shared sections or the saved period.
    // Rejects with {key, vars} when the totals cannot be loaded; reachByType is null if only it fails.
    loadTotals: function (range) {
      var a = currentApi();
      var g = gen;
      if (!a) return Promise.reject({ key: 'errors.not_connected' });
      if (RANGES.indexOf(range) < 0) return Promise.reject({ key: 'errors.unknown' });
      return Promise.all([
        a.loadTotals(range),
        a.loadReachByFollowType(range).catch(function () { return null; }),
      ]).then(function (r) {
        if (g !== gen) throw stale();
        return { totals: r[0].totals, prevTotals: r[0].prevTotals, prevError: r[0].prevError, dropped: r[0].dropped, reachByType: r[1], range: range, at: Date.now() };
      }, function (e) { throw errorOf(e); });
    },
    loadComments: loadComments,
    // At most one reply per comment until its outcome is known: while one is in flight or may have
    // been posted (replyGuard), this rejects with errors.reply_unknown and sends nothing.
    postReply: function (commentId, text) {
      var a = currentApi();
      var g = gen;
      if (!a) return Promise.reject({ key: 'errors.not_connected' });
      if (replyGuard(commentId)) return Promise.reject({ key: 'errors.reply_unknown', guarded: true });
      replySending[commentId] = true;
      setGuard(commentId, true);
      // On success the comment leaves the unanswered list, so the badges update, and is kept as
      // answered for 24 h (replyAnswered).
      return a.postReply(commentId, text).then(function (res) {
        delete replySending[commentId];
        if (g === gen) { markAnswered(commentId); answeredNow(commentId); }
        return res;
      }, function (e) {
        delete replySending[commentId];
        if (g === gen && !(e && e.key === 'errors.reply_unknown')) setGuard(commentId, false);
        throw e;
      });
    },
    // After a reply whose outcome is unknown: 'found' when the club's reply is there (the comment
    // then counts as answered; the guard goes), 'absent' when it is not and she may send again (the
    // guard goes), 'too_soon' when it is not there yet but the guard is younger than SETTLE_MS (a
    // reply Instagram accepted can take a moment to show; the guard stays). A check that fails (or
    // cannot read every reply) leaves the guard in place.
    checkReply: function (commentId) {
      var a = currentApi();
      var g = gen;
      if (!a) return Promise.reject({ key: 'errors.not_connected' });
      if (replySending[commentId]) return Promise.reject({ key: 'errors.reply_unknown' });
      return clubUsername(a).then(function (name) {
        var mine = name.toLowerCase();
        return a.loadReplies(commentId).then(function (names) {
          return names.some(function (n) { return String(n).toLowerCase() === mine; });
        });
      }).then(function (found) {
        if (g !== gen) throw stale();
        if (found) { markAnswered(commentId); answeredNow(commentId); return 'found'; }
        var since = guardSince(commentId);
        if (since != null && Date.now() - since < SETTLE_MS) return 'too_soon';
        setGuard(commentId, false);
        return 'absent';
      });
    },
    // Also keeps that club's top posts of the last 30 days for Create (ctx.peersTop).
    loadPeer: function (username) {
      var a = currentApi();
      var g = gen;
      if (!a) return Promise.reject({ key: 'errors.not_connected' });
      return a.loadPeer(username).then(function (r) {
        if (g !== gen) throw stale();
        var now = Date.now();
        var classify = OPS.analysis.pillarClassifier(kit);
        var n = function (v) { return v == null || isNaN(+v) ? null : +v; };
        peersTop[username] = OPS.analysis.summarizeAccount(r.account, r.media || [], now, { sinceMs: now - 30 * OPS.util.DAY_MS }).top.map(function (m) {
          return {
            username: r.account.username || username, format: m.format, pillar: classify(m.caption, OPS.util.hashtagsOf(m.caption)),
            caption: m.caption, likes: n(m.like_count), comments: n(m.comments_count), permalink: m.permalink,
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
    // Fetches and logs a lookup (call hashtagDecision first; ask before one that counts). The
    // lookup is logged as soon as Meta found the tag, even if its lists then fail.
    lookupHashtag: function (tag) {
      var a = currentApi();
      var g = gen;
      if (!a) return Promise.reject({ key: 'errors.not_connected' });
      return a.lookupHashtag(tag, function () {
        if (g === gen) setHashtagLists(OPS.storage.logHashtagLookup({ lists: hashtagLists() }, hashtagIgid(), tag, Date.now()));
      }).then(function (result) {
        if (g !== gen) throw stale();
        setHashtagLists(OPS.storage.recordHashtagLookup({ lists: hashtagLists() }, hashtagIgid(), tag, Date.now(), result));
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
      var out = { key: 'waiting', account: 'waiting', data: 'waiting', comments: 'waiting', error: null, expiresAt: null, expiryChecked: false, username: null };
      var id = igid || data.settings.igid;
      if (!OPS.util.validId(id)) {
        ['key', 'account', 'data', 'comments'].forEach(function (k) { out[k] = 'fail'; });
        out.error = { key: 'errors.wrong_account' };
        return Promise.resolve(out);
      }
      var tmp = makeApi({ token: token || store.getToken(), igid: id });
      // Meta documents debug_token for app keys, so a Page key may be refused it. A refusal that is
      // not a dead key, a rate limit or an outage (codes 1, 2) is not fatal: the account load checks
      // the key, and the expiry and comment permission show as unchecked.
      var refused = function (e) {
        return e && typeof e.code === 'number' && !e.unreadable && !(e.status >= 500) && [1, 2, 190].indexOf(e.code) < 0 && e.key !== 'errors.too_many_requests';
      };
      var keyError = function (e) { return e && (e.key === 'errors.expired_key' || e.key === 'errors.invalid_key'); };
      return tmp.debugToken().then(function (d) {
        // Only what the reply really carried counts as checked.
        if (d.expiresKnown || d.scopesKnown) out.key = 'ok';
        out.expiresAt = d.expiresAt;
        out.expiryChecked = d.expiresKnown;
        out.comments = !d.scopesKnown ? 'unchecked' : d.missing.indexOf('instagram_manage_comments') >= 0 ? 'fail' : 'ok';
      }, function (e) {
        if (!refused(e)) throw e;
        out.comments = 'unchecked';
      }).then(function () {
        return tmp.loadProfile();
      }).then(function (p) {
        out.key = 'ok';
        out.account = 'ok';
        out.username = p.username;
        return tmp.loadTotals(7);
      }).then(function () {
        out.data = 'ok';
        return out;
      }, function (e) {
        if (out.comments === 'unchecked' && out.key === 'waiting' && !keyError(e)) out.key = 'unchecked';
        ['key', 'account', 'data', 'comments'].forEach(function (k) { if (out[k] === 'waiting') out[k] = 'fail'; });
        out.error = errorOf(e);
        return out;
      });
    },
    // remember is forced off on file:// (the key then lives in sessionStorage only).
    connect: function (o) {
      if (!OPS.util.validId(o.igid)) return Promise.reject({ key: 'errors.wrong_account' });
      if (o.apiver != null && !OPS.util.validApiver(o.apiver)) return Promise.reject({ key: 'errors.invalid_version' });
      store.setToken(o.token, o.remember !== false && !isFile && !storageBlocked);
      if (o.igid !== data.settings.igid) clearReplyGuards();
      data.settings.igid = o.igid;
      adoptSessionGuards();
      if (o.apiver) data.settings.apiver = o.apiver;
      if (OPS.util.validUsername(o.username)) data.settings.username = o.username;
      data.settings.demo = null;
      data.settings.onboarded = true;
      save();
      store.clearCache();
      setMode();
      renderAll(false);
      return refresh();
    },
    // Advanced: another account number or API version without a new key. The old account's cache
    // goes, the API is rebuilt and everything reloads. -> {key} on a value that does not pass.
    changeAccount: function (o) {
      if (!OPS.util.validId(o.igid)) return Promise.reject({ key: 'errors.wrong_account' });
      if (!OPS.util.validApiver(o.apiver)) return Promise.reject({ key: 'errors.invalid_version' });
      store.clearCache();
      if (o.igid !== data.settings.igid) clearReplyGuards();
      data.settings.igid = o.igid;
      adoptSessionGuards();
      data.settings.apiver = o.apiver;
      save();
      setMode();
      renderAll(false);
      return refresh();
    },
    disconnect: function () {
      store.clearToken();
      store.clearCache();
      data.settings.demo = false;
      save();
      reload();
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
    // Checks a backup without changing anything. -> {data, ideas, plan, peersCut}: the backup, how
    // many ideas and plan entries she has now (what a restore would replace) and how many of the
    // file's clubs the 12-club cap leaves out. Throws {key}.
    previewBackup: function (text) {
      var info = {};
      var next = store.parseBackup(text, info);
      return { data: next, ideas: data.ideas.length, plan: data.plan.length, peersCut: info.peersCut || 0 };
    },
    importBackup: function (backup) {
      var next = typeof backup === 'string' ? store.parseBackup(backup) : backup;
      // A restore never lifts a reply guard for the same account.
      if (next.settings.igid === data.settings.igid) {
        next.lists.replyUnknown = (data.lists.replyUnknown || []).slice();
        next.lists.replyAnswered = (data.lists.replyAnswered || []).slice();
      }
      data = store.save(next, { replace: true });
      corruptKey = null;
      setLang(data.settings.lang, false);
      S.range = data.settings.range;
      setMode();
      renderAll(false);
      return refresh();
    },
    // After stored data did not read back: she chose to start with a clean slate. The copy under
    // ops_data_v1_corrupt_<time> is left alone.
    startFresh: function () {
      var lang = i18n.lang;
      var guards = data.lists.replyUnknown || [];
      var answered = data.lists.replyAnswered || [];
      data = OPS.storage.defaultData();
      data.settings.lang = lang;
      data.lists.replyUnknown = guards;
      data.lists.replyAnswered = answered;
      corruptKey = null;
      save({ replace: true });
      setMode();
      renderAll(false);
      return refresh();
    },
    eraseAll: function () {
      store.eraseAll();
      reload();
    },
    install: function () {
      if (!installPrompt) return;
      installPrompt.prompt();
      installPrompt = null;
    },
  };

  // Another tab (or the installed app) saved, signed out or erased everything.
  function onStorage(e) {
    if (storageBlocked || (e.storageArea && e.storageArea !== localLike)) return;
    var K = OPS.storage.KEYS;
    if (e.key === null || (e.key === K.data && e.newValue == null) || (e.key === K.token && !e.newValue && S.mode === 'live')) {
      api = null;
      window.location.reload();
      return;
    }
    if (e.key === K.token) { accountChanged(); return; }
    if (e.key !== K.data || corruptKey) return;
    var next = store.loadChecked({ peek: true });
    if (next.corruptKey) return;
    var before = accountOf(data.settings);
    next.data.settings.lang = i18n.lang;
    data = next.data;
    if (accountOf(data.settings) !== before) { accountChanged(); return; }
    // A guard this tab could not save (its store write failed) lives in the session mirror: kept.
    adoptSessionGuards();
    computeAnalysis();
    renderAll(false);
  }

  function accountOf(s) { return [s.igid, s.apiver, !!s.demo].join('|'); }

  // As changeAccount: a new API, nothing loaded or cached for the old account is kept or shown.
  function accountChanged() {
    store.clearCache();
    setMode();
    renderAll(false);
    refresh();
  }

  // ---------- context for screens ----------

  // A reference {key, vars, n}: passed as a var, i18n counts it ("1 minute ago" from the _one key)
  // and cases it for its place in the sentence.
  function agoRef(ts) {
    var mins = Math.floor((Date.now() - ts) / 60000);
    if (mins < 1) return { key: 'common.just_now' };
    if (mins < 60) return { key: 'common.minutes_ago', vars: { N: mins }, n: mins };
    var hours = Math.floor(mins / 60);
    if (hours < 24) return { key: 'common.hours_ago', vars: { N: hours }, n: hours };
    var days = Math.floor(hours / 24);
    return { key: 'common.days_ago', vars: { N: days }, n: days };
  }
  // "Updated 5 minutes ago"; under a minute "Updated just now" ("Actualizado ahora", never "hace
  // un momento" after "Actualizado").
  function updatedText(ts) {
    var r = agoRef(ts);
    return r.key === 'common.just_now' ? i18n.t('app.last_updated_now') : i18n.t('app.last_updated', { TIME: r });
  }
  // On its own (a time stamp): the text as the kit writes it, counted.
  function ago(ts) { var r = agoRef(ts); return r.n == null ? i18n.t(r.key, r.vars) : i18n.tn(r.key, r.n, r.vars); }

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
    return h('p', { class: ['updated', stale && 'updated-stale'] }, stale ? ui.icon('clock') : null, updatedText(at));
  }

  function byId(list, id) { return list.filter(function (x) { return x.id === id; })[0] || null; }

  function upsert(list, item) {
    var i = list.findIndex(function (x) { return x.id === item.id; });
    if (i >= 0) list[i] = item; else list.push(item);
  }

  // updatedAt on every change and a tombstone on every removal, so two tabs merge (storage.save).
  function stampItem(x) { return Object.assign(x, { updatedAt: new Date().toISOString() }); }

  function tombstone(kind, id) {
    if (S.mode === 'demo') return;
    data.deleted = data.deleted || { ideas: {}, plan: {} };
    data.deleted[kind][id] = Date.now();
  }

  function putItem(kind, item) {
    if (S.mode !== 'demo' && data.deleted && data.deleted[kind]) delete data.deleted[kind][item.id];
    upsert(work()[kind], stampItem(copy(item)));
    saveWork();
    computeAnalysis();
  }

  function removeItem(kind, id) {
    var w = work();
    w[kind] = w[kind].filter(function (x) { return x.id !== id; });
    tombstone(kind, id);
    saveWork();
    computeAnalysis();
  }

  var ctx = {
    kit: kit,
    core: OPS,
    ui: ui,
    get lang() { return i18n.lang; },
    get i18n() { return i18n; },
    t: function (key, vars) { return i18n.t(key, vars); },
    pick: function (T) { return i18n.pick(T); },
    tn: function (key, n, vars) { return i18n.tn(key, n, vars); },
    number: function (n, decimals) { return OPS.i18n.formatNumber(n, i18n.lang, decimals); },
    date: function (d, opts) { return OPS.i18n.formatDate(d, i18n.lang, opts); },
    time: function (v) { return OPS.i18n.formatTime(v, i18n.lang); },
    ago: ago,
    agoRef: agoRef,
    updatedText: updatedText,
    retitle: function () { retitle(); },
    get mode() { return S.mode; },
    get isDemo() { return S.mode === 'demo'; },
    get range() { return S.range; },
    setRange: function (n) {
      if (RANGES.indexOf(n) < 0 || n === S.range) return;
      S.range = n;
      setSetting('range', n);
      var a = S.mode === 'none' ? null : currentApi();
      if (!a) { renderChrome(); return; }
      var g = gen;
      var runs = [
        run('totals', function () { return a.loadTotals(n); }, n),
        run('series', function () { return a.loadSeries(n); }, n),
        run('reachByType', function () { return a.loadReachByFollowType(n); }, n),
      ];
      ['totals', 'series', 'reachByType'].forEach(changed);
      Promise.all(runs).then(function () {
        if (g !== gen || n !== S.range) return;
        updatePartial();
        if (S.mode === 'live') saveCache();
        renderChrome();
      });
    },
    // A section as it applies to the selected period (see view()); data is null while loading.
    section: function (name) { return view(name); },
    data: sectionData,
    get analysis() { return S.analysis; },
    get peersTop() {
      return copy(Object.keys(peersTop).reduce(function (a, k) { return a.concat(peersTop[k]); }, []));
    },
    // Only from a current load: comments kept from before a failed load give no badge. A comment
    // answered from here in the last 24 h (Meta's list can lag) is not counted (S3).
    get unanswered() {
      var c = sectionData('comments');
      if (!c || S.sections.comments.status !== 'ok') return null;
      return c.pending.filter(function (x) { return !inList('replyAnswered', x.id); }).length;
    },
    get lastUpdated() { return lastUpdated(); },
    get offline() { return S.offline; },
    get refreshing() { return S.refreshing; },
    get settings() { return Object.assign({}, data.settings, { mediaLimit: mediaLimit() }); },
    mediaLimits: MEDIA_LIMITS.slice(),
    setSetting: setSetting,
    // In demo the lists (reply rotation, hashtag lookups) are the in-memory demo ones.
    get lists() { return S.mode === 'demo' ? demoLists : data.lists; },
    // Changes settings or lists; stored only outside demo.
    update: function (fn) {
      if (S.mode === 'demo') { fn({ lists: demoLists, settings: copy(data.settings) }); return; }
      fn(data);
      save();
    },
    saved: {
      list: function () { return copy(work().ideas); },
      get: function (id) { return copy(byId(work().ideas, id)); },
      put: function (idea) { putItem('ideas', idea); },
      remove: function (id) { removeItem('ideas', id); },
    },
    plan: {
      list: function () { return copy(work().plan); },
      put: function (entry) { putItem('plan', entry); },
      remove: function (id) { removeItem('plan', id); },
      replace: function (entries) {
        var keep = {};
        entries.forEach(function (e) { keep[e.id] = true; });
        work().plan.forEach(function (e) { if (!keep[e.id]) tombstone('plan', e.id); });
        work().plan = copy(entries).map(stampItem);
        saveWork();
        computeAnalysis();
      },
    },
    actions: actions,
    errorOf: errorOf,
    // An error's text; a key the kit lacks (one read back from stored data) shows errors.unknown.
    errorText: function (key, vars) { return i18n.errorText(key, vars); },
    // 'sending' | 'unknown' | 'sent' | null for a comment: while set, no reply to it may be posted.
    replyGuard: replyGuard,
    storageBytes: function () {
      var n = 0;
      Object.keys(OPS.storage.KEYS).forEach(function (k) {
        var v = localLike.getItem(OPS.storage.KEYS[k]);
        if (v) n += v.length * 2;
      });
      return n;
    },
    get hasToken() { return !!store.getToken(); },
    get tokenRemembered() { return !!localLike.getItem(OPS.storage.KEYS.token); },
    // False on file:// and when storage is blocked: the key can only live for this session.
    get canRemember() { return !isFile && !storageBlocked; },
    install: {
      get available() {
        var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
        return !standalone && !data.settings.installDismissed && !!data.settings.welcomeDismissed && (!!installPrompt || isIos() || isAndroid());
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
  function isAndroid() { return /android/i.test(window.navigator.userAgent); }

  // ---------- routing ----------

  function parse(hash) {
    var path = String(hash || '').replace(/^#\/?/, '');
    var query = {};
    var q = path.indexOf('?');
    if (q >= 0) {
      new URLSearchParams(path.slice(q + 1)).forEach(function (v, k) { if (k !== '__proto__') query[k] = v; });
      path = path.slice(0, q);
    }
    var parts;
    try { parts = path.split('/').filter(Boolean).map(decodeURIComponent); } catch (e) { return null; }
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
    // A sheet or dialog never outlives the screen it was opened on (Back, a link, a typed address).
    ui.closeAll();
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
    // A tooltip points at a mark of the screen being replaced: it goes with it.
    if (ui.hideTip) ui.hideTip();
    ui.clear(main).appendChild(page);
    currentScreen = name;
    if (screen) screen.render(page, ctx, { view: route.params.view, id: route.params.id, query: route.query });
    var h1 = page.querySelector('h1');
    if (h1) h1.setAttribute('tabindex', '-1');
    retitle();
    // An open drill-down panel reads the new data or language and finds its opener again.
    if (ui.drillRefresh) ui.drillRefresh();
    if (moveFocus) {
      window.scrollTo(0, 0);
      if (h1) h1.focus({ preventScroll: true });
    } else {
      window.scrollTo(0, scroll);
    }
  }

  // The tab title follows the screen's h1 (called again when a screen changes its h1 in place).
  function retitle() {
    var main = document.getElementById('main');
    var h1 = main && main.querySelector('h1');
    if (h1) document.title = h1.textContent + ' · ' + i18n.t('app.name');
  }

  function accountLine() {
    if (S.mode === 'demo') return i18n.t('connect.status_demo');
    if (S.mode === 'none') return i18n.t('connect.status_not_connected');
    var p = sectionData('profile');
    return i18n.t('connect.status_connected', { USERNAME: (p && p.username) || data.settings.username || '' });
  }

  // The account line with the handle in a span of its own: the words wrap between them, the handle
  // never breaks mid-word (a long one ends in an ellipsis; the whole line is the p's title).
  function accountParts() {
    var text = accountLine();
    var p = S.mode === 'demo' || S.mode === 'none' ? null : sectionData('profile');
    var name = (p && p.username) || data.settings.username || '';
    var at = name ? text.lastIndexOf('@' + name) : -1;
    if (at < 0) return text;
    return [text.slice(0, at), h('span', { class: 'account-handle' }, '@' + name), text.slice(at + name.length + 1)];
  }

  function renderHeader() {
    var header = ui.clear(document.getElementById('header'));
    var refreshBtn = ui.button({
      variant: 'on-navy', icon: 'refresh', label: i18n.t(S.refreshing ? 'app.refreshing' : 'app.btn_refresh'),
      cls: 'header-refresh', testid: 'refresh',
      onClick: function () { refresh(); },
    });
    if (S.refreshing) refreshBtn.setAttribute('aria-busy', 'true');
    if (S.mode === 'none') ui.setDisabled(refreshBtn, true, i18n.t('errors.not_connected'));
    else if (S.offline && !S.refreshing && window.navigator.onLine === false) ui.setDisabled(refreshBtn, true, i18n.t('errors.offline'));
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
      h('p', { class: 'account', testid: 'account-line', title: accountLine() }, accountParts()),
      S.mode === 'none' ? null : rangeControl('header-range'),
      refreshBtn,
      h('div', { class: 'lang', role: 'group', 'aria-label': i18n.t('app.language_label') }, langBtn('en'), langBtn('es')),
    ]);
  }

  function renderBanners() {
    var box = ui.clear(document.getElementById('banners'));
    var onHome = route && route.screen === 'home';
    if (storageBlocked) box.appendChild(ui.banner({ variant: 'warn', text: i18n.t('app.storage_blocked'), testid: 'banner-storage-blocked' }));
    if (droppedItems && !corruptKey) {
      box.appendChild(ui.banner({ variant: 'warn', text: i18n.tn('app.storage_some_dropped', droppedItems, { N: droppedItems }), compact: true, testid: 'banner-storage-dropped' }));
    }
    if (corruptKey) {
      box.appendChild(ui.banner({
        variant: 'error', text: i18n.t('app.storage_corrupt'), testid: 'banner-storage-corrupt',
        actions: [ui.button({ label: i18n.t('app.btn_start_fresh'), variant: 'secondary', testid: 'start-fresh', onClick: function () { actions.startFresh(); } })],
      }));
    }
    if (S.offline) {
      var at = lastUpdated();
      box.appendChild(ui.banner({ variant: 'offline', title: i18n.t('app.offline_banner'), text: at ? updatedText(at) : null, testid: 'banner-offline' }));
    } else if (S.cachedAt) {
      box.appendChild(ui.banner({ variant: 'info', text: i18n.t('app.updated_ago', { TIME: agoRef(S.cachedAt) }), compact: true, testid: 'banner-cached' }));
    }
    if (S.partial && !S.offline) box.appendChild(ui.banner({ variant: 'partial', text: i18n.t('errors.partial_data'), compact: true }));
    if (S.mode !== 'demo') return;
    var connect = ui.linkButton({ href: '#/start', label: i18n.t('app.demo_banner_btn_connect'), variant: onHome ? 'primary' : 'quiet' });
    if (!onHome) {
      box.appendChild(ui.banner({ variant: 'demo', title: i18n.t('app.demo_banner_title'), actions: [connect], compact: true, testid: 'banner-demo' }));
      return;
    }
    box.appendChild(ui.banner({
      variant: 'demo', title: i18n.t('app.demo_banner_title'), testid: 'banner-demo', cls: 'banner-demo-home',
      text: [i18n.t('app.demo_banner_text'), i18n.t('app.demo_banner_how_to_leave'), i18n.t('app.demo_memory_note')],
      actions: [connect, ui.button({ label: i18n.t('app.demo_banner_btn_exit'), variant: 'quiet', onClick: actions.exitDemo })],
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
    // Back to a history entry with the same hash fires no hashchange: still close what is open.
    // That is also how the phone's Back closes a drill-down panel: its entry (state.opsDrill, same
    // address) is never a route, so nothing here re-renders the screen for it. A pop that is a
    // panel's own step back (or skips a closed panel's entry) closes nothing (ui.drillPop).
    window.addEventListener('popstate', function () {
      if (ui.drillPop && ui.drillPop()) return;
      ui.closeAll();
    });
    window.addEventListener('storage', onStorage);
    window.addEventListener('offline', function () { S.offline = true; renderChrome(); });
    window.addEventListener('online', function () { S.offline = false; S.netFails = 0; renderChrome(); });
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

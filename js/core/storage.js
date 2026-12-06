(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else (root.OPS = root.OPS || {}).storage = factory(root.OPS.util);
})(typeof self !== 'undefined' ? self : globalThis, function (util) {
  'use strict';

  // guards: the reply guards of this tab's session (sessionStorage), so they outlive a main store
  // that is blocked or does not read back.
  var KEYS = { token: 'ops_token', data: 'ops_data_v1', cache: 'ops_cache_v1', v1: 'igc_state_v1', guards: 'ops_reply_guards_v1' };
  // Copies of unreadable data kept at most (the newest).
  var MAX_COPIES = 3;
  // A stored value that does not read back is copied here (plus a timestamp) before anything else.
  var CORRUPT_PREFIX = 'ops_data_v1_corrupt_';
  var APP_ID = 'open-padel-content-studio';
  var OLD_DEFAULT_APIVER = 'v23.0';
  var APIVER = 'v26.0';
  var DEFAULT_LANG = 'en';
  // Peers the old console preloaded in its demo (not padel clubs); dropped on load.
  var LEGACY_PEERS = ['greystar', 'camdenliving', 'avaloncommunities'];
  var HASHTAG_LIMIT = 30;
  // Other clubs: at most this many handles are kept and looked up; the screen uses the same number.
  var MAX_PEERS = 12;
  var HASHTAG_WINDOW_MS = 7 * util.DAY_MS;
  var HASHTAG_FIELDS = ['id', 'caption', 'like_count', 'comments_count', 'media_type', 'permalink', 'timestamp'];
  var BACKUP_MAX_CHARS = 2 * 1024 * 1024;
  var TOMBSTONE_DAYS = 60;
  var FORMATS = ['reel', 'carousel', 'post', 'story'];
  var IDEA_STATUS = ['saved', 'filmed', 'posted'];
  var PLAN_STATUS = ['planned', 'filmed', 'posted', 'skipped'];
  var CONTENT_LANGS = ['es', 'en', 'both'];
  // A Meta access token pasted anywhere (a fill-in, the peers box) is never written down.
  var TOKEN_LIKE = /EAA[A-Za-z0-9]{40,}/;
  // Keys that would reach an object's prototype; never copied from stored or imported JSON.
  var BAD_KEYS = ['__proto__', 'constructor', 'prototype'];
  function badKey(k) { return BAD_KEYS.indexOf(k) >= 0; }

  function defaultData() {
    return {
      schema: 1,
      settings: { lang: DEFAULT_LANG, range: 28, apiver: APIVER, igid: '', onboarded: false },
      ideas: [],
      plan: [],
      lists: { peers: [], hashtagLog: [], hashtagCache: Object.create(null), rotation: { replies: {} }, replyUnknown: [], replyAnswered: [], peersCut: 0, peersCutNames: [] },
      deleted: { ideas: {}, plan: {} },
    };
  }

  function keyError(key, cause) {
    var e = new Error(key);
    e.key = key;
    if (cause) e.cause = cause;
    return e;
  }

  function isQuota(e) {
    return e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);
  }

  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  // Deep copy without Graph paging objects, prototype keys, and any string that carries a token.
  function withoutSecrets(v, token) {
    var bad = function (s) { return /access_token=/i.test(s) || TOKEN_LIKE.test(s) || (token && s.indexOf(token) >= 0); };
    if (typeof v === 'string') return bad(v) ? undefined : v;
    if (Array.isArray(v)) return v.map(function (x) { return withoutSecrets(x, token); }).filter(function (x) { return x !== undefined; });
    if (!v || typeof v !== 'object') return v;
    var out = {};
    Object.keys(v).forEach(function (k) {
      if (k === 'paging' || badKey(k) || bad(k)) return;
      var x = withoutSecrets(v[k], token);
      if (x !== undefined) out[k] = x;
    });
    return out;
  }

  // ---------- sanitising: every stored or restored value goes through here ----------

  function str(v, max) { return typeof v === 'string' && v.length <= (max || 4000) ? v : null; }
  function bool(v) { return v === true; }
  function day(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null; }
  function oneOf(v, list) { return list.indexOf(v) >= 0 ? v : null; }
  function strList(v, max) { return Array.isArray(v) ? v.filter(function (x) { return typeof x === 'string' && x.length <= (max || 200); }) : []; }

  // Plain JSON data (texts, numbers, nested {key, vars}) with no prototype keys.
  function plain(v, depth) {
    if (depth > 6) return null;
    if (typeof v === 'string' || typeof v === 'boolean' || v === null) return v;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (Array.isArray(v)) return v.map(function (x) { return plain(x, depth + 1); });
    if (!isObj(v)) return null;
    var out = {};
    Object.keys(v).forEach(function (k) { if (!badKey(k)) out[k] = plain(v[k], depth + 1); });
    return out;
  }

  function stringMap(v) {
    var out = {};
    if (isObj(v)) Object.keys(v).forEach(function (k) { if (!badKey(k) && typeof v[k] === 'string') out[k] = v[k]; });
    return out;
  }

  function numberMap(v) {
    var out = {};
    if (isObj(v)) Object.keys(v).forEach(function (k) { if (!badKey(k) && typeof v[k] === 'number' && isFinite(v[k])) out[k] = v[k]; });
    return out;
  }

  function cleanSettings(s) {
    var base = defaultData().settings;
    s = isObj(s) ? s : {};
    var out = {
      lang: oneOf(s.lang, ['es', 'en']) || base.lang,
      range: oneOf(s.range, [7, 28, 90]) || base.range,
      apiver: util.validApiver(s.apiver) ? s.apiver : base.apiver,
      igid: util.validId(s.igid) ? s.igid : '',
      onboarded: bool(s.onboarded),
    };
    if (s.demo === true || s.demo === false) out.demo = s.demo;
    if (util.validUsername(s.username)) out.username = s.username;
    if ([30, 60, 100].indexOf(s.mediaLimit) >= 0) out.mediaLimit = s.mediaLimit;
    if (s.welcomeDismissed === true) out.welcomeDismissed = true;
    if (s.installDismissed === true) out.installDismissed = true;
    if (isObj(s.createChoice)) {
      var c = s.createChoice;
      out.createChoice = { format: oneOf(c.format, FORMATS) || 'reel', pillar: str(c.pillar, 40) || 'surprise', lang: oneOf(c.lang, CONTENT_LANGS) || 'en' };
    }
    return out;
  }

  // A saved idea needs a string id, a template id and a known format; anything else is dropped.
  function cleanIdea(x) {
    if (!isObj(x) || !str(x.id, 300) || !str(x.templateId, 100) || !oneOf(x.format, FORMATS)) return null;
    return {
      id: x.id, createdAt: str(x.createdAt, 40), updatedAt: str(x.updatedAt, 40), kitVersion: str(x.kitVersion, 40),
      format: x.format, pillar: str(x.pillar, 40), templateKind: oneOf(x.templateKind, FORMATS) || x.format, templateId: x.templateId,
      hookId: str(x.hookId, 100), lang: oneOf(x.lang, CONTENT_LANGS) || 'en', caption: str(x.caption, 10000),
      hashtags: strList(x.hashtags, 100), fills: stringMap(x.fills), status: oneOf(x.status, IDEA_STATUS) || 'saved',
      why: isObj(x.why) ? plain(x.why, 0) : null,
    };
  }

  // A plan entry needs a string id, a YYYY-MM-DD date and a known format. templateId, hookId, title
  // and lang are a snapshot of the saved idea it was made from, kept if that idea is removed.
  function cleanEntry(x) {
    if (!isObj(x) || !str(x.id, 300) || !day(x.date) || !oneOf(x.format, FORMATS)) return null;
    var r = isObj(x.result) ? x.result : null;
    var n = function (v) { return typeof v === 'number' && isFinite(v) ? v : null; };
    return {
      id: x.id, date: x.date, time: typeof x.time === 'string' && /^\d{2}:\d{2}$/.test(x.time) ? x.time : null,
      ideaId: str(x.ideaId, 300), templateId: str(x.templateId, 100), hookId: str(x.hookId, 100), title: str(x.title, 500),
      lang: oneOf(x.lang, CONTENT_LANGS), format: x.format, pillar: str(x.pillar, 40), status: oneOf(x.status, PLAN_STATUS) || 'planned',
      mediaId: util.validId(x.mediaId) ? x.mediaId : null, postedAt: str(x.postedAt, 40), updatedAt: str(x.updatedAt, 40),
      result: r ? { reach: n(r.reach), rate: n(r.rate), per100Followers: n(r.per100Followers), capturedAt: str(r.capturedAt, 40) } : null,
    };
  }

  function cleanPosts(list) {
    if (!Array.isArray(list)) return null;
    return list.filter(isObj).map(function (p) {
      var o = {};
      HASHTAG_FIELDS.forEach(function (f) { if (typeof p[f] === 'string' || typeof p[f] === 'number') o[f] = p[f]; });
      return o;
    });
  }

  function cleanError(e) { return isObj(e) && typeof e.key === 'string' ? { key: e.key, vars: isObj(e.vars) ? plain(e.vars, 0) : undefined } : null; }

  // Lower case, valid, no old-console leftovers, no repeats, at most MAX_PEERS (max: another cap,
  // to count what the cap leaves out): also for restored backups and migrated old data. Repeats are
  // found through a map, so a long list costs one pass, not one search per name.
  function cleanPeers(v, max) {
    var cap = max == null ? MAX_PEERS : max;
    var out = [];
    var seen = Object.create(null);
    strList(v, 30).forEach(function (p) {
      var x = p.toLowerCase();
      if (out.length < cap && !seen[x] && util.validUsername(x) && LEGACY_PEERS.indexOf(x) < 0) {
        seen[x] = true;
        out.push(x);
      }
    });
    return out;
  }

  var CUT_NAMES_MAX = 50;

  // How many good club names of a list the MAX_PEERS cap leaves out (0 when it fits).
  function peersCut(v) { return Math.max(0, cleanPeers(v, Infinity).length - MAX_PEERS); }

  function cleanLists(l) {
    l = isObj(l) ? l : {};
    var cache = Object.create(null);
    if (isObj(l.hashtagCache)) {
      Object.keys(l.hashtagCache).forEach(function (k) {
        var c = l.hashtagCache[k];
        if (badKey(k) || !isObj(c) || typeof c.t !== 'number') return;
        cache[k] = { t: c.t, top: cleanPosts(c.top), recent: cleanPosts(c.recent), topError: cleanError(c.topError), recentError: cleanError(c.recentError) };
        if (!cache[k].top && !cache[k].topError) cache[k].topError = { key: 'errors.unknown' };
        if (!cache[k].recent && !cache[k].recentError) cache[k].recentError = { key: 'errors.unknown' };
      });
    }
    return {
      peers: cleanPeers(l.peers),
      hashtagLog: Array.isArray(l.hashtagLog) ? l.hashtagLog.filter(function (x) {
        return isObj(x) && typeof x.igid === 'string' && typeof x.tag === 'string' && typeof x.t === 'number';
      }).map(function (x) { return { igid: x.igid, tag: x.tag, t: x.t }; }) : [],
      hashtagCache: cache,
      rotation: { replies: numberMap(isObj(l.rotation) ? l.rotation.replies : null) },
      replyUnknown: cleanReplyUnknown(l.replyUnknown),
      replyAnswered: cleanReplyUnknown(l.replyAnswered),
      // Clubs an update from the old console could not keep (past MAX_PEERS): how many, and the
      // first CUT_NAMES_MAX of their names, so she can add back the ones she wants. Told once on
      // Other clubs, then cleared when she closes the note.
      peersCut: typeof l.peersCut === 'number' && isFinite(l.peersCut) && l.peersCut > 0 ? Math.floor(l.peersCut) : 0,
      peersCutNames: cleanPeers(l.peersCutNames, CUT_NAMES_MAX),
    };
  }

  // replyUnknown: replies that may have reached Instagram (sent, outcome not known); replyAnswered:
  // comments answered from this app in the last 24 h (Meta's list can lag). Only the comment id and
  // when; never the reply text or the commenter. {id, t, off: true} is a guard lifted at t, kept so
  // a merge with another tab's older copy does not bring it back (the app drops these after 24 h).
  // Lifted entries never push out a live guard: live entries are capped at REPLY_LIVE_MAX and
  // lifted ones at REPLY_OFF_MAX, separately, the oldest going first. Order is kept.
  var REPLY_LIVE_MAX = 500;
  var REPLY_OFF_MAX = 100;
  function cleanReplyUnknown(v) {
    if (!Array.isArray(v)) return [];
    var seen = {};
    var list = v.filter(function (x) {
      if (!isObj(x) || !util.validId(x.id) || typeof x.t !== 'number' || !isFinite(x.t) || own(seen, x.id)) return false;
      seen[x.id] = true;
      return true;
    }).map(function (x) { return x.off === true ? { id: x.id, t: x.t, off: true } : { id: x.id, t: x.t }; });
    var newest = function (off, max) {
      return list.filter(function (x) { return !!x.off === off; }).sort(function (a, b) { return b.t - a.t; }).slice(0, max);
    };
    var keep = newest(false, REPLY_LIVE_MAX).concat(newest(true, REPLY_OFF_MAX));
    return list.filter(function (x) { return keep.indexOf(x) >= 0; });
  }

  // Two copies of a reply list: one entry per id, the newest t winning (a guard lifted later than
  // it was set stays lifted), oldest first.
  function mergeGuardList(a, b) {
    var byId = {};
    (a || []).concat(b || []).forEach(function (x) { if (!own(byId, x.id) || x.t > byId[x.id].t) byId[x.id] = x; });
    return cleanReplyUnknown(Object.keys(byId).map(function (id) { return byId[id]; }).sort(function (x, y) { return x.t - y.t; }));
  }

  // The reply lists of two copies of the same account's data, merged; of another account, mine.
  function mergeGuards(mineLists, theirLists, sameAccount) {
    if (!sameAccount) return { replyUnknown: mineLists.replyUnknown, replyAnswered: mineLists.replyAnswered };
    return {
      replyUnknown: mergeGuardList(mineLists.replyUnknown, theirLists.replyUnknown),
      replyAnswered: mergeGuardList(mineLists.replyAnswered, theirLists.replyAnswered),
    };
  }

  function cleanDeleted(d) {
    d = isObj(d) ? d : {};
    return { ideas: numberMap(d.ideas), plan: numberMap(d.plan) };
  }

  function isData(d) {
    return isObj(d) && d.schema === 1 && isObj(d.settings) && Array.isArray(d.ideas) && Array.isArray(d.plan) && isObj(d.lists);
  }

  // -> {data, dropped}: dropped counts the ideas and plan entries that did not pass.
  function sanitize(d) {
    var ideas = d.ideas.map(cleanIdea).filter(Boolean);
    var plan = d.plan.map(cleanEntry).filter(Boolean);
    return {
      data: { schema: 1, settings: cleanSettings(d.settings), ideas: ideas, plan: plan, lists: cleanLists(d.lists), deleted: cleanDeleted(d.deleted) },
      dropped: (d.ideas.length - ideas.length) + (d.plan.length - plan.length),
    };
  }

  // ---------- two tabs: merge ideas and plan by id ----------

  function stamp(x) { return util.parseTime(x.updatedAt || x.createdAt) || 0; }

  function mergeList(mine, theirs, dead) {
    var byId = {};
    var order = [];
    theirs.concat(mine).forEach(function (x) {
      if (!own(byId, x.id)) { order.push(x.id); byId[x.id] = x; return; }
      if (stamp(x) >= stamp(byId[x.id])) byId[x.id] = x;
    });
    return order.map(function (id) { return byId[id]; }).filter(function (x) { return !(own(dead, x.id) && dead[x.id] >= stamp(x)); });
  }

  function mergeDead(a, b, now) {
    var out = {};
    [a, b].forEach(function (m) {
      Object.keys(m).forEach(function (k) { if (now - m[k] < TOMBSTONE_DAYS * util.DAY_MS) out[k] = Math.max(out[k] || 0, m[k]); });
    });
    return out;
  }

  // Ideas and plan entries from both copies, the newest updatedAt winning; an id deleted on either
  // side after its last change stays deleted. Settings and lists are this tab's; the hashtag log is
  // the union (both tabs' lookups count against the same 30); the reply lists are the union by id,
  // newest time winning, when both copies are of the same account.
  function mergeWork(mine, theirs, now) {
    var deleted = { ideas: mergeDead(mine.deleted.ideas, theirs.deleted.ideas, now), plan: mergeDead(mine.deleted.plan, theirs.deleted.plan, now) };
    var log = mine.lists.hashtagLog.slice();
    theirs.lists.hashtagLog.forEach(function (x) {
      if (!log.some(function (y) { return y.igid === x.igid && y.tag === x.tag && y.t === x.t; })) log.push(x);
    });
    return Object.assign({}, mine, {
      ideas: mergeList(mine.ideas, theirs.ideas, deleted.ideas),
      plan: mergeList(mine.plan, theirs.plan, deleted.plan),
      deleted: deleted,
      lists: Object.assign({}, mine.lists, { hashtagLog: log }, mergeGuards(mine.lists, theirs.lists, mine.settings.igid === theirs.settings.igid)),
    });
  }

  // storageLike: localStorage; sessionLike: sessionStorage (token when "Remember on this phone" is off)
  function createStore(storageLike, sessionLike, opts) {
    var local = storageLike;
    var session = sessionLike;
    var now = (opts && opts.now) || function () { return Date.now(); };
    // Called with the count when save() had to leave items out.
    var onDropped = opts && typeof opts.onDropped === 'function' ? opts.onDropped : null;

    function write(k, value) {
      try { local.setItem(k, value); } catch (e) {
        if (isQuota(e)) throw keyError('errors.storage_full', e);
        throw e;
      }
    }

    function readJson(k) {
      try { return JSON.parse(local.getItem(k) || 'null'); } catch (e) { return null; }
    }

    function getToken() { return local.getItem(KEYS.token) || session.getItem(KEYS.token) || ''; }

    // Token-shaped text, the stored token and anything after access_token= never reach a copy.
    function redact(raw) {
      var token = getToken();
      var s = String(raw).replace(/(access_token=)[^&"'\s]*/gi, '$1[removed]').replace(new RegExp(TOKEN_LIKE.source, 'g'), '[removed]');
      return token ? s.split(token).join('[removed]') : s;
    }

    // Two kinds of copy: a whole store that did not read back (key ends in FULL_SUFFIX; the newest
    // one is kept, and reading the same data again reuses it), and items left out on save (the
    // newest MAX_COPIES are kept). Pruning one kind never touches the other.
    var FULL_SUFFIX = '_full';
    function copiesOf(full) {
      var out = [];
      for (var i = 0; typeof local.key === 'function' && i < local.length; i++) {
        var k = local.key(i);
        if (k && k.indexOf(CORRUPT_PREFIX) === 0 && (k.slice(-FULL_SUFFIX.length) === FULL_SUFFIX) === full) out.push(k);
      }
      // Oldest first: by the time in the key, then by the "_" added for the same millisecond.
      var at = function (k) { return parseInt(k.slice(CORRUPT_PREFIX.length), 10) || 0; };
      return out.sort(function (a, b) { return at(a) - at(b) || a.length - b.length; });
    }

    function putCopy(text, full, max) {
      var key = CORRUPT_PREFIX + now();
      while (local.getItem(key) != null || local.getItem(key + FULL_SUFFIX) != null) key += '_';
      if (full) key += FULL_SUFFIX;
      try { local.setItem(key, text); } catch (e) { return null; }
      var copies = copiesOf(full);
      copies.slice(0, Math.max(0, copies.length - max)).forEach(function (k) { local.removeItem(k); });
      return key;
    }

    // The whole unreadable store. Returns its key, or null when it could not be kept.
    function keepCopy(raw) {
      var text = redact(raw);
      var same = copiesOf(true).filter(function (k) { return local.getItem(k) === text; }).pop();
      return same || putCopy(text, true, 1);
    }

    // One more redacted copy (items left out on save). Returns its key, or null when it could not be kept.
    function addCopy(raw) { return putCopy(redact(raw), false, MAX_COPIES); }

    // -> {data, corruptKey, dropped, copyKey}.
    // - Stored data that does not parse or has the wrong shape: a redacted copy is kept under
    //   ops_data_v1_corrupt_<time>, defaults come back, and corruptKey is set: the caller must not
    //   save over it until she chooses to start fresh.
    // - Readable data with some items that do not pass: the valid items are kept, the copy is kept,
    //   and dropped says how many were left out.
    // o.peek (another tab's change): validate only, never write a copy.
    function loadChecked(o) {
      var peek = !!(o && o.peek);
      var raw = local.getItem(KEYS.data);
      if (raw == null) return { data: defaultData(), corruptKey: null, dropped: 0 };
      var d;
      try { d = JSON.parse(raw); } catch (e) { d = null; }
      var clean = isData(d) ? sanitize(d) : null;
      if (clean && !clean.dropped) return { data: clean.data, corruptKey: null, dropped: 0 };
      if (peek) return clean ? { data: clean.data, corruptKey: null, dropped: clean.dropped } : { data: null, corruptKey: CORRUPT_PREFIX, dropped: 0 };
      var key = keepCopy(raw);
      if (clean) return { data: clean.data, corruptKey: null, dropped: clean.dropped, copyKey: key };
      return { data: defaultData(), corruptKey: key || CORRUPT_PREFIX, dropped: 0 };
    }

    function load() { return loadChecked().data; }

    // Re-reads what is stored and merges ideas and plan with it (another tab may have saved since),
    // then writes. Returns the merged data. opts.replace skips the merge (restore, start fresh).
    // An idea or plan entry that does not pass is never dropped quietly: a redacted copy of what
    // she had is kept (next to any earlier copy) and opts.onDropped(n) of createStore is told, so
    // the app shows its "some items could not be read" banner.
    function save(data, o) {
      var token = getToken();
      var mine = sanitize(withoutSecrets(data, token));
      var dropped = mine.dropped;
      var out = mine.data;
      if (!(o && o.replace)) {
        var stored = readJson(KEYS.data);
        // Stored items that do not pass were already reported when they were read (loadChecked).
        var theirs = isData(stored) ? sanitize(stored).data : null;
        if (theirs) out = mergeWork(out, theirs, now());
      }
      var checked = sanitize(withoutSecrets(out, token));
      dropped += checked.dropped;
      out = checked.data;
      write(KEYS.data, JSON.stringify(out));
      if (dropped > 0) {
        var raw;
        try { raw = JSON.stringify(data); } catch (e) { raw = null; }
        if (raw) addCopy(raw);
        if (onDropped) onDropped(dropped);
      }
      return out;
    }

    function setToken(t, remember) {
      if (remember) { write(KEYS.token, t); session.removeItem(KEYS.token); }
      else { session.setItem(KEYS.token, t); local.removeItem(KEYS.token); }
    }

    // file:// pages share one localStorage: there the key lives only for the session.
    function moveTokenToSession() {
      var t = local.getItem(KEYS.token);
      if (!t) return false;
      session.setItem(KEYS.token, t);
      local.removeItem(KEYS.token);
      return true;
    }

    function clearToken() { local.removeItem(KEYS.token); session.removeItem(KEYS.token); local.removeItem(KEYS.v1); }

    // igc_state_v1 -> ops_token + ops_data_v1 when there is no ops_data_v1 yet; the old key is
    // removed every time either way, so an old token cannot linger there.
    function migrateFromV1(o) {
      var raw = local.getItem(KEYS.v1);
      if (!raw) return false;
      local.removeItem(KEYS.v1);
      if (local.getItem(KEYS.data)) return false;
      var old;
      try { old = JSON.parse(raw) || {}; } catch (e) { old = {}; }
      if (!isObj(old)) old = {};
      if (typeof old.token === 'string' && old.token) setToken(old.token, !(o && o.noRemember));
      var d = defaultData();
      if (util.validId(old.igid)) d.settings.igid = old.igid;
      if ([7, 28, 90].indexOf(old.range) >= 0) d.settings.range = old.range;
      if (util.validApiver(old.apiver) && old.apiver !== OLD_DEFAULT_APIVER) d.settings.apiver = old.apiver;
      if (old.lang === 'es' || old.lang === 'en') d.settings.lang = old.lang;
      d.lists = cleanLists({
        hashtagLog: (Array.isArray(old.hashtagLog) ? old.hashtagLog : []).map(function (h) { return isObj(h) ? { igid: d.settings.igid, tag: h.tag, t: h.t } : null; }),
        peers: old.competitors,
        peersCut: peersCut(old.competitors),
        peersCutNames: cleanPeers(old.competitors, Infinity).slice(MAX_PEERS, MAX_PEERS + CUT_NAMES_MAX),
      });
      save(d, { replace: true });
      return true;
    }

    // The reply lists stay out: they belong to this device's recent sends, not to a restore.
    function exportBackup() {
      var d = withoutSecrets(load(), getToken());
      var lists = Object.assign({}, d.lists);
      delete lists.replyUnknown;
      delete lists.replyAnswered;
      delete lists.peersCut;
      delete lists.peersCutNames;
      return JSON.stringify({ app: APP_ID, schema: 1, data: Object.assign({}, d, { lists: lists }) }, null, 1);
    }

    // The reply guards of an account, mirrored in sessionStorage. Never throws.
    function saveGuards(igid, lists) {
      try {
        if (!igid) { session.removeItem(KEYS.guards); return; }
        session.setItem(KEYS.guards, JSON.stringify({ igid: igid, replyUnknown: cleanReplyUnknown(lists.replyUnknown), replyAnswered: cleanReplyUnknown(lists.replyAnswered) }));
      } catch (e) { /* the main store still has them, or nothing can be kept */ }
    }

    // -> {replyUnknown, replyAnswered} kept in this session for igid, or null.
    function loadGuards(igid) {
      var g;
      try { g = JSON.parse(session.getItem(KEYS.guards) || 'null'); } catch (e) { g = null; }
      if (!isObj(g) || !igid || g.igid !== igid) return null;
      return { replyUnknown: cleanReplyUnknown(g.replyUnknown), replyAnswered: cleanReplyUnknown(g.replyAnswered) };
    }

    // Checks a backup without saving anything: size first, then shape, then every item.
    // Items that do not pass are dropped; settings are rebuilt field by field (never a token).
    // info (optional) gets peersCut: the clubs past the MAX_PEERS cap that the restore leaves out.
    function parseBackup(text, info) {
      var s = String(text == null ? '' : text);
      if (s.length > BACKUP_MAX_CHARS) throw keyError('errors.backup_invalid');
      var obj;
      try { obj = JSON.parse(s); } catch (e) { throw keyError('errors.backup_invalid', e); }
      if (!isObj(obj) || obj.app !== APP_ID || obj.schema !== 1 || !isData(obj.data)) throw keyError('errors.backup_invalid');
      if (info) info.peersCut = peersCut(obj.data.lists.peers);
      return sanitize(withoutSecrets(obj.data, getToken())).data;
    }

    function importBackup(text) { return save(parseBackup(text), { replace: true }); }

    function loadCache(igid) {
      var c = readJson(KEYS.cache);
      return c && c.schema === 1 && c.igid === igid ? c : null;
    }

    function saveCache(c) {
      write(KEYS.cache, JSON.stringify(withoutSecrets(Object.assign({}, c, { schema: 1 }), getToken())));
    }

    function clearCache() { local.removeItem(KEYS.cache); }

    // Everything the studio stored, copies of unreadable data included.
    function eraseAll() {
      clearToken();
      session.removeItem(KEYS.guards);
      [KEYS.data, KEYS.cache, KEYS.v1].forEach(function (k) { local.removeItem(k); });
      var corrupt = [];
      for (var i = 0; typeof local.key === 'function' && i < local.length; i++) {
        var k = local.key(i);
        if (k && k.indexOf(CORRUPT_PREFIX) === 0) corrupt.push(k);
      }
      corrupt.forEach(function (k) { local.removeItem(k); });
    }

    return {
      load: load, loadChecked: loadChecked, save: save, getToken: getToken, setToken: setToken, clearToken: clearToken,
      moveTokenToSession: moveTokenToSession, migrateFromV1: migrateFromV1, exportBackup: exportBackup, parseBackup: parseBackup,
      importBackup: importBackup, loadCache: loadCache, saveCache: saveCache, clearCache: clearCache, eraseAll: eraseAll,
      saveGuards: saveGuards, loadGuards: loadGuards,
    };
  }

  // In-memory stand-in for localStorage when the browser blocks storage.
  function memoryStorage() {
    var m = Object.create(null);
    return {
      getItem: function (k) { return own(m, k) ? m[k] : null; },
      setItem: function (k, v) { m[k] = String(v); },
      removeItem: function (k) { delete m[k]; },
      key: function (i) { return Object.keys(m)[i] || null; },
      get length() { return Object.keys(m).length; },
    };
  }

  // ---------- hashtag lookups: 30 different tags per Instagram account in any 7 days ----------
  // Each tag counts from its FIRST lookup for 7 days; looking it up again in that time is free.

  function normTag(tag) { return String(tag || '').trim().replace(/^#/, '').toLowerCase(); }

  function activeLookups(data, igid, now) {
    return data.lists.hashtagLog.filter(function (h) { return h.igid === igid && now - h.t < HASHTAG_WINDOW_MS; });
  }

  function hashtagQuota(data, igid, now) {
    var active = activeLookups(data, igid, now);
    var oldest = active.reduce(function (m, h) { return Math.min(m, h.t); }, Infinity);
    var tags = [];
    active.forEach(function (h) { if (tags.indexOf(h.tag) < 0) tags.push(h.tag); });
    return {
      used: tags.length,
      left: Math.max(0, HASHTAG_LIMIT - tags.length),
      nextFreeAt: active.length ? oldest + HASHTAG_WINDOW_MS : null,
      tags: tags,
    };
  }

  function cachedOf(data, t) {
    var c = data.lists.hashtagCache;
    return c && own(c, t) ? c[t] : null;
  }

  // -> {action: 'cached' | 'fetch' | 'blocked', counts, cached, quota}. A stored lookup whose top or
  // recent list failed is fetched again, free, inside its 7 days.
  function hashtagDecision(data, igid, tag, now) {
    var t = normTag(tag);
    var quota = hashtagQuota(data, igid, now);
    var inWindow = quota.tags.indexOf(t) >= 0;
    var cached = cachedOf(data, t);
    if (inWindow && cached && !cached.topError && !cached.recentError) return { action: 'cached', counts: false, cached: cached, quota: quota };
    if (inWindow) return { action: 'fetch', counts: false, cached: cached, quota: quota };
    if (quota.used >= HASHTAG_LIMIT) return { action: 'blocked', counts: false, cached: cached, quota: quota };
    return { action: 'fetch', counts: true, cached: null, quota: quota };
  }

  function trimPosts(list) {
    if (!list) return null;
    return list.map(function (p) {
      var o = {};
      HASHTAG_FIELDS.forEach(function (f) { if (p[f] !== undefined) o[f] = p[f]; });
      return o;
    });
  }

  // New data with the lookup logged (first lookup only). Called as soon as Meta found the tag.
  function logHashtagLookup(data, igid, tag, now) {
    var t = normTag(tag);
    var log = data.lists.hashtagLog.filter(function (h) { return now - h.t < HASHTAG_WINDOW_MS; });
    if (!log.some(function (h) { return h.igid === igid && h.tag === t; })) log.push({ igid: igid, tag: t, t: now });
    return Object.assign({}, data, { lists: Object.assign({}, data.lists, { hashtagLog: log }) });
  }

  // New data with the lookup logged and its results cached (a failed list is kept as failed).
  function recordHashtagLookup(data, igid, tag, now, result) {
    var t = normTag(tag);
    var next = logHashtagLookup(data, igid, tag, now);
    var live = {};
    next.lists.hashtagLog.forEach(function (h) { live[h.tag] = true; });
    var cache = Object.create(null);
    Object.keys(data.lists.hashtagCache).forEach(function (k) { if (own(live, k)) cache[k] = data.lists.hashtagCache[k]; });
    cache[t] = {
      t: now, top: trimPosts(result.top), recent: trimPosts(result.recent),
      topError: result.topError || null, recentError: result.recentError || null,
    };
    return Object.assign({}, next, { lists: Object.assign({}, next.lists, { hashtagCache: cache }) });
  }

  return {
    KEYS: KEYS, CORRUPT_PREFIX: CORRUPT_PREFIX, HASHTAG_LIMIT: HASHTAG_LIMIT, MAX_PEERS: MAX_PEERS, BACKUP_MAX_CHARS: BACKUP_MAX_CHARS,
    defaultData: defaultData, createStore: createStore, withoutSecrets: withoutSecrets, sanitize: sanitize, mergeWork: mergeWork, mergeGuards: mergeGuards,
    memoryStorage: memoryStorage, hashtagQuota: hashtagQuota, hashtagDecision: hashtagDecision,
    logHashtagLookup: logHashtagLookup, recordHashtagLookup: recordHashtagLookup,
  };
});

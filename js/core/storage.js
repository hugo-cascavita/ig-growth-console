(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else (root.OPS = root.OPS || {}).storage = factory(root.OPS.util);
})(typeof self !== 'undefined' ? self : globalThis, function (util) {
  'use strict';

  var KEYS = { token: 'ops_token', data: 'ops_data_v1', cache: 'ops_cache_v1', v1: 'igc_state_v1' };
  var APP_ID = 'open-padel-content-studio';
  var OLD_DEFAULT_APIVER = 'v23.0';
  var APIVER = 'v26.0';
  // Peers the old console preloaded in its demo (apartment companies, not padel clubs).
  var LEGACY_PEERS = ['greystar', 'camdenliving', 'avaloncommunities'];
  var HASHTAG_LIMIT = 30;
  var HASHTAG_WINDOW_MS = 7 * util.DAY_MS;
  var HASHTAG_FIELDS = ['id', 'caption', 'like_count', 'comments_count', 'media_type', 'permalink', 'timestamp'];

  function defaultData() {
    return {
      schema: 1,
      settings: { lang: 'es', range: 28, apiver: APIVER, igid: '', onboarded: false },
      ideas: [],
      plan: [],
      lists: { peers: [], hashtagLog: [], hashtagCache: {}, snapshots: [], rotation: { replies: {}, hashtags: {} } },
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

  // Deep copy without Graph paging objects and without any string that carries the token.
  function withoutSecrets(v, token) {
    var bad = function (s) { return /access_token=/i.test(s) || (token && s.indexOf(token) >= 0); };
    if (typeof v === 'string') return bad(v) ? undefined : v;
    if (Array.isArray(v)) return v.map(function (x) { return withoutSecrets(x, token); }).filter(function (x) { return x !== undefined; });
    if (!v || typeof v !== 'object') return v;
    var out = {};
    Object.keys(v).forEach(function (k) {
      if (k === 'paging') return;
      var x = withoutSecrets(v[k], token);
      if (x !== undefined) out[k] = x;
    });
    return out;
  }

  function isData(d) {
    return !!d && d.schema === 1 && d.settings && typeof d.settings === 'object' && Array.isArray(d.ideas) && Array.isArray(d.plan) && d.lists && typeof d.lists === 'object';
  }

  function withDefaults(d) {
    var base = defaultData();
    return {
      schema: 1,
      settings: Object.assign(base.settings, d.settings),
      ideas: d.ideas,
      plan: d.plan,
      lists: Object.assign(base.lists, d.lists, { rotation: Object.assign(base.lists.rotation, d.lists.rotation) }),
    };
  }

  // storageLike: localStorage; sessionLike: sessionStorage (token when "Remember on this phone" is off)
  function createStore(storageLike, sessionLike) {
    var local = storageLike;
    var session = sessionLike;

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

    function load() {
      var d = readJson(KEYS.data);
      return isData(d) ? withDefaults(d) : defaultData();
    }

    function save(data) { write(KEYS.data, JSON.stringify(withoutSecrets(data, getToken()))); }

    function setToken(t, remember) {
      if (remember) { local.setItem(KEYS.token, t); session.removeItem(KEYS.token); }
      else { session.setItem(KEYS.token, t); local.removeItem(KEYS.token); }
    }

    function clearToken() { local.removeItem(KEYS.token); session.removeItem(KEYS.token); }

    // Once: igc_state_v1 -> ops_token + ops_data_v1, then the old key is deleted.
    function migrateFromV1() {
      var raw = local.getItem(KEYS.v1);
      if (!raw || local.getItem(KEYS.data)) return false;
      var old;
      try { old = JSON.parse(raw) || {}; } catch (e) { old = {}; }
      if (old.token) local.setItem(KEYS.token, old.token);
      var d = defaultData();
      if (old.igid) d.settings.igid = old.igid;
      if (old.range) d.settings.range = old.range;
      if (old.apiver && old.apiver !== OLD_DEFAULT_APIVER) d.settings.apiver = old.apiver;
      d.lists.hashtagLog = (old.hashtagLog || []).map(function (h) { return { igid: old.igid || '', tag: h.tag, t: h.t }; });
      d.lists.snapshots = old.snapshots || [];
      d.lists.peers = (old.competitors || []).filter(function (p) { return LEGACY_PEERS.indexOf(p) < 0; });
      save(d);
      local.removeItem(KEYS.v1);
      return true;
    }

    function exportBackup() {
      return JSON.stringify({ app: APP_ID, schema: 1, data: withoutSecrets(load(), getToken()) }, null, 1);
    }

    function importBackup(str) {
      var obj;
      try { obj = JSON.parse(str); } catch (e) { throw keyError('errors.backup_invalid', e); }
      if (!obj || obj.app !== APP_ID || obj.schema !== 1 || !isData(obj.data)) throw keyError('errors.backup_invalid');
      var data = withDefaults(obj.data);
      save(data);
      return data;
    }

    function loadCache(igid) {
      var c = readJson(KEYS.cache);
      return c && c.schema === 1 && c.igid === igid ? c : null;
    }

    function saveCache(c) {
      write(KEYS.cache, JSON.stringify(withoutSecrets(Object.assign({}, c, { schema: 1 }), getToken())));
    }

    function clearCache() { local.removeItem(KEYS.cache); }

    function eraseAll() {
      clearToken();
      [KEYS.data, KEYS.cache, KEYS.v1].forEach(function (k) { local.removeItem(k); });
    }

    return {
      load: load, save: save, getToken: getToken, setToken: setToken, clearToken: clearToken, migrateFromV1: migrateFromV1,
      exportBackup: exportBackup, importBackup: importBackup, loadCache: loadCache, saveCache: saveCache, clearCache: clearCache,
      eraseAll: eraseAll,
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
    return {
      used: active.length,
      left: Math.max(0, HASHTAG_LIMIT - active.length),
      nextFreeAt: active.length ? oldest + HASHTAG_WINDOW_MS : null,
      tags: active.map(function (h) { return h.tag; }),
    };
  }

  // -> {action: 'cached' | 'fetch' | 'blocked', counts, cached, quota}
  function hashtagDecision(data, igid, tag, now) {
    var t = normTag(tag);
    var quota = hashtagQuota(data, igid, now);
    var inWindow = quota.tags.indexOf(t) >= 0;
    var cached = data.lists.hashtagCache[t] || null;
    if (inWindow && cached) return { action: 'cached', counts: false, cached: cached, quota: quota };
    if (inWindow) return { action: 'fetch', counts: false, cached: null, quota: quota };
    if (quota.used >= HASHTAG_LIMIT) return { action: 'blocked', counts: false, cached: cached, quota: quota };
    return { action: 'fetch', counts: true, cached: null, quota: quota };
  }

  function trimPosts(list) {
    return (list || []).map(function (p) {
      var o = {};
      HASHTAG_FIELDS.forEach(function (f) { if (p[f] !== undefined) o[f] = p[f]; });
      return o;
    });
  }

  // Returns new data with the lookup logged (first lookup only) and its results cached.
  function recordHashtagLookup(data, igid, tag, now, result) {
    var t = normTag(tag);
    var log = data.lists.hashtagLog.filter(function (h) { return now - h.t < HASHTAG_WINDOW_MS; });
    if (!log.some(function (h) { return h.igid === igid && h.tag === t; })) log.push({ igid: igid, tag: t, t: now });
    var live = {};
    log.forEach(function (h) { live[h.tag] = true; });
    var cache = {};
    Object.keys(data.lists.hashtagCache).forEach(function (k) { if (live[k]) cache[k] = data.lists.hashtagCache[k]; });
    cache[t] = { t: now, top: trimPosts(result.top), recent: trimPosts(result.recent) };
    return Object.assign({}, data, { lists: Object.assign({}, data.lists, { hashtagLog: log, hashtagCache: cache }) });
  }

  return {
    KEYS: KEYS, HASHTAG_LIMIT: HASHTAG_LIMIT, defaultData: defaultData, createStore: createStore, withoutSecrets: withoutSecrets,
    hashtagQuota: hashtagQuota, hashtagDecision: hashtagDecision, recordHashtagLookup: recordHashtagLookup,
  };
});

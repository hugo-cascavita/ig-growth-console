(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core/util.js'));
  else (root.OPS = root.OPS || {}).api = factory(root.OPS.util);
})(typeof self !== 'undefined' ? self : globalThis, function (util) {
  'use strict';

  var DEFAULT_APIVER = 'v26.0';
  var TOTAL_METRICS = ['reach', 'views', 'accounts_engaged', 'total_interactions', 'likes', 'comments', 'shares', 'saves', 'replies', 'follows_and_unfollows', 'profile_links_taps', 'reposts'];
  var SAFE_TOTALS = ['reach', 'accounts_engaged', 'total_interactions', 'follows_and_unfollows'];
  var FEED_METRICS = ['reach', 'views', 'saved', 'shares', 'likes', 'comments', 'total_interactions', 'follows', 'profile_visits'];
  var REEL_METRICS = ['reach', 'views', 'saved', 'shares', 'likes', 'comments', 'total_interactions', 'ig_reels_avg_watch_time', 'ig_reels_video_view_total_time'];
  var SAFE_METRICS = ['reach', 'saved', 'shares', 'likes', 'comments', 'total_interactions'];
  var REQUIRED_SCOPES = ['instagram_basic', 'instagram_manage_insights', 'instagram_manage_comments'];

  // key: an errors.* string key; vars: its runtime values. message is for the console only.
  function ApiError(message, code, sub, key, vars) {
    var e = new Error(message);
    e.name = 'ApiError';
    e.code = code;
    e.sub = sub;
    e.key = key;
    e.vars = vars || {};
    return e;
  }

  // Graph ids (media, comments, hashtags) are digits, sometimes joined by underscores.
  var ID_RE = /^[0-9]+(?:_[0-9]+)*$/;
  // Instagram usernames: letters, digits, dots and underscores, at most 30.
  var USERNAME_RE = /^[A-Za-z0-9._]{1,30}$/;
  // Hashtags: letters (any script), digits and underscores.
  var HASHTAG_RE = /^[\p{L}\p{N}_]{1,100}$/u;

  function validId(id) { return typeof id === 'string' && id.length <= 64 && ID_RE.test(id); }
  function validUsername(u) { return typeof u === 'string' && USERNAME_RE.test(u); }
  function validHashtag(t) { return typeof t === 'string' && HASHTAG_RE.test(t); }

  // The one place a Graph error becomes an errors.* key. context: {kind: 'reply'} for posting a
  // reply, {kind: 'peer', username} for a business_discovery lookup; omit it for everything else.
  function errorKey(err, metrics, context) {
    var code = err.code;
    var msg = String(err.message || '');
    var kind = context && context.kind;
    if (err.type === 'OPS_DEMO') return { key: 'errors.demo_action_blocked' };
    if (code === 190) return { key: err.error_subcode === 463 || /expired/i.test(msg) ? 'errors.expired_key' : 'errors.invalid_key' };
    if (code === 4 || code === 17 || code === 32 || code === 613) return { key: 'errors.too_many_requests' };
    if (kind === 'reply') {
      if (code === 10 || (code >= 200 && code < 300)) return { key: 'errors.reply_not_enabled' };
      if (code === 100) return { key: 'errors.reply_not_allowed' };
      return { key: 'errors.reply_failed' };
    }
    if (kind === 'peer' && (code === 110 || code === 100)) return { key: 'errors.account_not_found', vars: { USERNAME: context.username } };
    if (code === 100) {
      var metric = (metrics || []).filter(function (m) { return msg.indexOf(m) >= 0; })[0];
      if (metric) return { key: 'errors.metric_gone', vars: { METRIC: metric } };
    }
    return { key: 'errors.unknown' };
  }

  // Graph responses carry paging.next URLs that contain the token: never hand them on.
  function scrub(v) {
    if (Array.isArray(v)) return v.map(scrub);
    if (!v || typeof v !== 'object') return v;
    var out = {};
    Object.keys(v).forEach(function (k) { if (k !== 'paging') out[k] = scrub(v[k]); });
    return out;
  }

  // cfg: {fetch, token, igid, apiver, now}
  function createApi(cfg) {
    var apiver = cfg.apiver || DEFAULT_APIVER;
    var now = cfg.now || function () { return Date.now(); };

    async function rawFetch(url, opts) {
      try {
        return await cfg.fetch(url, Object.assign({ cache: 'no-store' }, opts));
      } catch (e) {
        throw ApiError('network: ' + e.message, 'network', null, 'errors.offline');
      }
    }

    // context: see errorKey().
    async function api(path, params, method, context) {
      var m = method || 'GET';
      var p = new URLSearchParams();
      Object.keys(params || {}).forEach(function (k) {
        if (params[k] !== undefined && params[k] !== null) p.set(k, String(params[k]));
      });
      p.set('access_token', cfg.token);
      var url = /^https?:/.test(path) ? path : 'https://graph.facebook.com/' + apiver + '/' + path.replace(/^\//, '');
      var opts = { method: m };
      if (m === 'GET') url += (url.indexOf('?') >= 0 ? '&' : '?') + p.toString();
      else opts.body = p; // urlencoded: a simple CORS request, no preflight
      var res = await rawFetch(url, opts);
      var json;
      try { json = await res.json(); } catch (e) {
        throw ApiError('non-JSON response (' + res.status + ')', res.status, null, 'errors.instagram_down');
      }
      if (json && json.error) {
        var mapped = errorKey(json.error, params && params.metric ? String(params.metric).split(',') : null, context);
        throw ApiError(json.error.message || 'API error', json.error.code, json.error.error_subcode, mapped.key, mapped.vars);
      }
      if (res.status >= 500) throw ApiError('HTTP ' + res.status, res.status, null, 'errors.instagram_down');
      return json;
    }

    // [{method, relative_url}] -> parsed bodies, or {error} per item
    async function apiBatch(requests) {
      var out = [];
      for (var i = 0; i < requests.length; i += 50) {
        var res = await api('', { batch: JSON.stringify(requests.slice(i, i + 50)), include_headers: 'false' }, 'POST');
        res.forEach(function (r) {
          try {
            var b = JSON.parse(r.body);
            out.push(r.code >= 200 && r.code < 300 ? b : { error: b.error || { message: 'HTTP ' + r.code } });
          } catch (e) { out.push({ error: { message: 'bad batch body' } }); }
        });
      }
      return out;
    }

    // Batch GETs whose relative_url starts with an object id; an item with an unchecked id never
    // becomes a URL and comes back as {error}.
    async function batchByIds(items, reqFor) {
      var ok = [];
      items.forEach(function (m, i) { if (validId(m.id)) ok.push(i); });
      var res = ok.length ? await apiBatch(ok.map(function (i) { return reqFor(items[i]); })) : [];
      var out = items.map(function () { return { error: { message: 'invalid id' } }; });
      ok.forEach(function (i, j) { out[i] = res[j]; });
      return out;
    }

    async function paginate(path, params, max) {
      var data = [];
      var res = await api(path, params);
      for (;;) {
        data = data.concat(res.data || []);
        if (data.length >= max || !(res.paging && res.paging.next)) break;
        res = await api(res.paging.next, {});
      }
      return scrub(data.slice(0, max));
    }

    // Drops any metric Meta rejects and retries; the dropped names come back in _dropped.
    async function insightsTotals(since, until) {
      var metrics = TOTAL_METRICS.slice();
      var out = {};
      var guard = 0;
      while (metrics.length && guard++ < 8) {
        try {
          var res = await api(cfg.igid + '/insights', { metric: metrics.join(','), metric_type: 'total_value', period: 'day', since: since, until: until });
          (res.data || []).forEach(function (m) {
            out[m.name] = m.total_value ? m.total_value.value : (m.values && m.values.length ? m.values.reduce(function (a, v) { return a + (+v.value || 0); }, 0) : null);
          });
          break;
        } catch (e) {
          var bad = metrics.filter(function (m) { return String(e.message).indexOf(m) >= 0; })[0];
          if (bad) {
            metrics = metrics.filter(function (m) { return m !== bad; });
            out._dropped = (out._dropped || []).concat(bad);
            continue;
          }
          if (metrics.length > SAFE_TOTALS.length) { metrics = SAFE_TOTALS.slice(); continue; }
          throw e;
        }
      }
      return out;
    }

    // Chunks of at most 30 days.
    async function insightsSeries(metric, since, until) {
      var vals = [];
      var error = null;
      for (var s = since; s < until;) {
        var e = Math.min(until, s + 30 * 86400 - 1);
        try {
          var res = await api(cfg.igid + '/insights', { metric: metric, period: 'day', since: s, until: e });
          (res.data || []).forEach(function (m) {
            (m.values || []).forEach(function (v) { vals.push({ t: v.end_time, v: +v.value || 0 }); });
          });
        } catch (err) { error = { key: err.key, vars: err.vars }; }
        s = e + 1;
      }
      return { values: vals, error: error };
    }

    // ---------- loaders: data only, no DOM ----------

    function loadProfile() {
      return api(cfg.igid, { fields: 'id,username,name,followers_count,follows_count,media_count,biography,website,profile_picture_url' });
    }

    async function loadTotals(range) {
      var w = util.windows(now(), range);
      var both = await Promise.all([
        insightsTotals(w.since, w.until),
        insightsTotals(w.pSince, w.pUntil).catch(function () { return null; }),
      ]);
      var dropped = both[0]._dropped || [];
      delete both[0]._dropped;
      if (both[1]) delete both[1]._dropped;
      return { totals: both[0], prevTotals: both[1], dropped: dropped };
    }

    async function loadReachByFollowType(range) {
      var w = util.windows(now(), range);
      var res = await api(cfg.igid + '/insights', { metric: 'reach', period: 'day', metric_type: 'total_value', breakdown: 'follow_type', since: w.since, until: w.until });
      var tv = res.data && res.data[0] && res.data[0].total_value;
      var results = tv && tv.breakdowns && tv.breakdowns[0] ? tv.breakdowns[0].results || [] : [];
      var out = { follower: 0, non_follower: 0 };
      results.forEach(function (r) {
        var k = String(r.dimension_values[0]).toLowerCase();
        if (k in out) out[k] = +r.value || 0;
      });
      return out;
    }

    async function loadSeries(range) {
      var w = util.windows(now(), range);
      return {
        followers: await insightsSeries('follower_count', w.since, w.until),
        reach: await insightsSeries('reach', w.since, w.until),
      };
    }

    // null when Meta does not return it (fewer than 100 followers, or the metric is gone).
    async function loadOnline() {
      try {
        var r = await api(cfg.igid + '/insights', { metric: 'online_followers', period: 'lifetime' });
        return r.data && r.data[0] ? scrub(r.data[0].values) : null;
      } catch (e) { return null; }
    }

    async function loadDemographics() {
      var out = {};
      for (var bd of ['city', 'age', 'gender']) {
        try {
          var r = await api(cfg.igid + '/insights', { metric: 'follower_demographics', period: 'lifetime', metric_type: 'total_value', breakdown: bd });
          var tv = r.data && r.data[0] && r.data[0].total_value;
          var res = tv && tv.breakdowns && tv.breakdowns[0] ? tv.breakdowns[0].results || [] : [];
          out[bd] = res.map(function (x) { return { k: x.dimension_values.join(' / '), v: +x.value || 0 }; })
            .sort(function (a, b) { return b.v - a.v; });
        } catch (e) { out[bd] = null; }
      }
      return out;
    }

    // Raw media with m.ins (insight values by Graph name); field names as in the original console.
    async function loadMedia(limit) {
      var media = await paginate(cfg.igid + '/media', {
        fields: 'id,caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count,thumbnail_url,media_url',
        limit: Math.min(limit, 50),
      }, limit);
      var reqFor = function (m, metrics) { return { method: 'GET', relative_url: m.id + '/insights?metric=' + metrics.join(',') }; };
      var results = await batchByIds(media, function (m) { return reqFor(m, util.productType(m) === 'REELS' ? REEL_METRICS : FEED_METRICS); });
      var retry = results.map(function (r, i) { return r.error && validId(media[i].id) ? i : -1; }).filter(function (i) { return i >= 0; });
      if (retry.length) {
        var again = await apiBatch(retry.map(function (i) { return reqFor(media[i], SAFE_METRICS); }));
        retry.forEach(function (i, j) { results[i] = again[j]; });
      }
      var failed = 0;
      media.forEach(function (m, i) {
        var r = results[i];
        m.ins = {};
        if (r.error) { failed++; return; }
        (r.data || []).forEach(function (d) {
          m.ins[d.name] = d.total_value ? +d.total_value.value : (d.values && d.values[0] ? +d.values[0].value : null);
        });
      });
      return { media: media, insightsFailed: failed };
    }

    // Comments without a reply from the club, newest first.
    async function loadComments(media, ownUsername) {
      var res = await batchByIds(media, function (m) {
        return { method: 'GET', relative_url: m.id + '/comments?fields=id,text,username,timestamp,like_count,replies{id,text,username,timestamp}&limit=50' };
      });
      var me = String(ownUsername || '').toLowerCase();
      var pending = [];
      var answered = 0;
      media.forEach(function (m, i) {
        var r = res[i];
        if (r.error) return;
        (r.data || []).forEach(function (c) {
          if (String(c.username || '').toLowerCase() === me) return;
          var replies = (c.replies && c.replies.data) || [];
          if (replies.some(function (x) { return String(x.username || '').toLowerCase() === me; })) { answered++; return; }
          pending.push({ id: c.id, text: c.text, username: c.username, timestamp: c.timestamp, like_count: c.like_count, post: { id: m.id, permalink: m.permalink, caption: m.caption } });
        });
      });
      pending.sort(function (a, b) { return new Date(b.timestamp) - new Date(a.timestamp); });
      return { pending: pending, answered: answered, scanned: media.length };
    }

    async function loadTagged() {
      var t = await api(cfg.igid + '/tags', { fields: 'id,caption,username,permalink,timestamp,like_count,comments_count', limit: 25 });
      return scrub(t.data || []);
    }

    // -> {account, media} raw business_discovery data; summarise with analysis.summarizeAccount
    async function loadPeer(username) {
      var notFound = function (why) { return ApiError(why, 'not_found', null, 'errors.account_not_found', { USERNAME: String(username || '') }); };
      if (!validUsername(username)) throw notFound('invalid username');
      var fields = 'business_discovery.username(' + username + '){username,name,followers_count,follows_count,media_count,biography,website,media.limit(30){id,like_count,comments_count,media_type,media_product_type,timestamp,permalink,caption}}';
      var r = scrub(await api(cfg.igid, { fields: fields }, 'GET', { kind: 'peer', username: username }));
      var bd = r && r.business_discovery;
      if (!bd || typeof bd !== 'object') throw notFound('no business_discovery in the answer');
      var media = (bd.media && bd.media.data) || [];
      delete bd.media;
      return { account: bd, media: media };
    }

    // Network only. Whether a lookup is allowed or served from cache is storage.hashtagDecision().
    async function lookupHashtag(tag) {
      if (!validHashtag(tag)) throw ApiError('invalid hashtag', 'not_found', null, 'errors.hashtag_not_found');
      var s = await api('ig_hashtag_search', { user_id: cfg.igid, q: tag });
      var id = s.data && s.data[0] && s.data[0].id;
      if (!validId(id)) throw ApiError('hashtag not found', 'not_found', null, 'errors.hashtag_not_found');
      var f = 'id,caption,like_count,comments_count,media_type,permalink,timestamp';
      var both = await Promise.all([
        api(id + '/top_media', { user_id: cfg.igid, fields: f, limit: 25 }),
        api(id + '/recent_media', { user_id: cfg.igid, fields: f, limit: 25 }).catch(function () { return { data: [] }; }),
      ]);
      return { tag: tag, top: scrub(both[0].data || []), recent: scrub(both[1].data || []) };
    }

    async function postReply(commentId, text) {
      if (!validId(commentId)) throw ApiError('invalid comment id', 'invalid_id', null, 'errors.reply_failed');
      return api(commentId + '/replies', { message: String(text).trim() }, 'POST', { kind: 'reply' });
    }

    async function debugToken() {
      var d = await api('debug_token', { input_token: cfg.token });
      var x = d.data || {};
      var scopes = x.scopes || [];
      return {
        type: x.type || null,
        expiresAt: x.expires_at ? x.expires_at * 1000 : null,
        scopes: scopes,
        missing: REQUIRED_SCOPES.filter(function (s) { return scopes.indexOf(s) < 0; }),
      };
    }

    async function findAccounts() {
      var r = await api('me/accounts', { fields: 'name,instagram_business_account{id,username,followers_count}', limit: 50 });
      return (r.data || []).filter(function (p) { return p.instagram_business_account; }).map(function (p) {
        var a = p.instagram_business_account;
        return { pageName: p.name, id: a.id, username: a.username, followers: a.followers_count };
      });
    }

    return {
      api: api, apiBatch: apiBatch, paginate: paginate, insightsTotals: insightsTotals, insightsSeries: insightsSeries,
      loadProfile: loadProfile, loadTotals: loadTotals, loadReachByFollowType: loadReachByFollowType, loadSeries: loadSeries,
      loadOnline: loadOnline, loadDemographics: loadDemographics, loadMedia: loadMedia, loadComments: loadComments,
      loadTagged: loadTagged, loadPeer: loadPeer, lookupHashtag: lookupHashtag, postReply: postReply,
      debugToken: debugToken, findAccounts: findAccounts,
    };
  }

  return {
    DEFAULT_APIVER: DEFAULT_APIVER, TOTAL_METRICS: TOTAL_METRICS, FEED_METRICS: FEED_METRICS, REEL_METRICS: REEL_METRICS,
    ApiError: ApiError, errorKey: errorKey, scrub: scrub, createApi: createApi,
    validId: validId, validUsername: validUsername, validHashtag: validHashtag,
  };
});

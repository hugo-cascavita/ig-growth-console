(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core/util.js'));
  else (root.OPS = root.OPS || {}).api = factory(root.OPS.util);
})(typeof self !== 'undefined' ? self : globalThis, function (util) {
  'use strict';

  var DEFAULT_APIVER = 'v26.0';
  var GRAPH_HOST = 'graph.facebook.com';
  var TIMEOUT_MS = 20000;
  // A comment page holds at most this many; a full page means there may be more.
  var COMMENT_PAGE = 50;
  var TOTAL_METRICS = ['reach', 'views', 'accounts_engaged', 'total_interactions', 'likes', 'comments', 'shares', 'saves', 'replies', 'follows_and_unfollows', 'profile_links_taps', 'reposts'];
  var FEED_METRICS = ['reach', 'views', 'saved', 'shares', 'likes', 'comments', 'total_interactions', 'follows', 'profile_visits'];
  var REEL_METRICS = ['reach', 'views', 'saved', 'shares', 'likes', 'comments', 'total_interactions', 'ig_reels_avg_watch_time', 'ig_reels_video_view_total_time'];
  var SAFE_METRICS = ['reach', 'saved', 'shares', 'likes', 'comments', 'total_interactions'];
  var REQUIRED_SCOPES = ['instagram_basic', 'instagram_manage_insights', 'instagram_manage_comments'];
  // Business discovery (Other clubs): the account fields and post fields Meta returns for another
  // professional account, and how many recent posts one lookup asks for.
  var PEER_FIELDS = 'username,followers_count,media_count';
  var PEER_MEDIA_FIELDS = 'id,like_count,comments_count,media_type,media_product_type,timestamp,permalink,caption';
  var PEER_MEDIA = 30;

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

  // Hashtags: letters (any script), digits and underscores.
  var HASHTAG_RE = /^[\p{L}\p{N}_]{1,100}$/u;

  var validId = util.validId;
  var validUsername = util.validUsername;
  var validApiver = util.validApiver;
  function validHashtag(t) { return typeof t === 'string' && HASHTAG_RE.test(t); }

  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  // The metric Meta rejected, read safely: "metric[3] must be one of ..." names it by position;
  // otherwise only a whole word before "must be one of" counts (the list after it names them all,
  // and "limit reached" is not "reach"). null when the message does not say.
  function rejectedMetric(message, metrics) {
    var msg = String(message || '');
    var head = msg.split(/must be one of/i)[0];
    var at = /metric\[(\d+)\]/i.exec(head);
    if (at && metrics && metrics[+at[1]]) return metrics[+at[1]];
    return (metrics || []).filter(function (m) {
      return new RegExp('(^|[^a-z_])' + escapeRe(m) + '($|[^a-z_])', 'i').test(head);
    })[0] || null;
  }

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
    // "Not found" only when Meta says the user is not found: code 110 (the answer for an unknown
    // username, subcode 2207013), or a code 100 whose subcode or message says so. Any other code
    // 100 is a refusal she can retry, not a club to remove.
    if (kind === 'peer' && (code === 110 || (code === 100 && (err.error_subcode === 2207013 ||
      /cannot be found|cannot find user|invalid user id/i.test(msg + ' ' + String(err.error_user_title || '') + ' ' + String(err.error_user_msg || '')))))) {
      return { key: 'errors.account_not_found', vars: { USERNAME: context.username } };
    }
    // The key or the app is not allowed to look other accounts up (permission codes): the same for
    // every club, and only the administrator can fix it.
    if (kind === 'peer' && (code === 10 || (code >= 200 && code < 300))) return { key: 'errors.peer_not_enabled' };
    if (kind === 'peer') return { key: 'errors.unknown' };
    if (code === 100) {
      var metric = rejectedMetric(msg, metrics);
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

  // The token only ever goes to https://graph.facebook.com. A relative path is put under the
  // version; an absolute one (paging.next) is followed only on that host; anything else throws.
  function graphUrl(path, apiver) {
    if (!/^[a-z][a-z0-9+.-]*:/i.test(path)) return 'https://' + GRAPH_HOST + '/' + apiver + '/' + String(path).replace(/^\//, '');
    var u;
    try { u = new URL(path); } catch (e) { u = null; }
    if (!u || u.protocol !== 'https:' || u.hostname !== GRAPH_HOST || u.port || u.username || u.password) {
      throw ApiError('refused a URL outside ' + GRAPH_HOST, 'bad_url', null, 'errors.unknown');
    }
    return u.toString();
  }

  // cfg: {fetch, token, igid, apiver, now, timeoutMs}. An apiver that is not vNN.N falls back to
  // the default; an igid that is not a Graph id makes every account call fail with wrong_account.
  function createApi(cfg) {
    var apiver = validApiver(cfg.apiver) ? cfg.apiver : DEFAULT_APIVER;
    var igid = validId(cfg.igid) ? cfg.igid : null;
    var now = cfg.now || function () { return Date.now(); };
    var timeoutMs = cfg.timeoutMs || TIMEOUT_MS;

    function me() {
      if (!igid) throw ApiError('invalid account id', 'invalid_id', null, 'errors.wrong_account');
      return igid;
    }

    // A request whose answer, body included, does not arrive in 20 s is aborted. A timeout is
    // Instagram not answering (errors.instagram_down, code 'timeout'); a fetch that fails outright
    // is a network error (errors.offline, code 'network'). Returns {res, json, bad}.
    async function rawFetch(url, opts) {
      var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      var timer = null;
      var timeout = new Promise(function (resolve, reject) {
        timer = setTimeout(function () {
          if (ctrl) ctrl.abort();
          reject(ApiError('timeout', 'timeout', null, 'errors.instagram_down'));
        }, timeoutMs);
      });
      try {
        return await Promise.race([
          Promise.resolve(cfg.fetch(url, Object.assign({ cache: 'no-store' }, opts, ctrl ? { signal: ctrl.signal } : {}))).then(function (res) {
            return Promise.resolve().then(function () { return res.json(); })
              .then(function (json) { return { res: res, json: json }; }, function () { return { res: res, bad: true }; });
          }),
          timeout,
        ]);
      } catch (e) {
        if (e && e.key) throw e;
        throw ApiError('network: ' + (e && e.message), 'network', null, 'errors.offline');
      } finally {
        clearTimeout(timer);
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
      var url = graphUrl(path, apiver);
      var opts = { method: m };
      if (m === 'GET') url += (url.indexOf('?') >= 0 ? '&' : '?') + p.toString();
      else opts.body = p; // urlencoded: a simple CORS request, no preflight
      var got = await rawFetch(url, opts);
      var res = got.res;
      // status: the HTTP status, kept on every error so a caller can tell a server failure apart.
      var withStatus = function (e) { e.status = res.status; return e; };
      if (got.bad) {
        var unreadable = withStatus(ApiError('non-JSON response (' + res.status + ')', res.status, null, 'errors.instagram_down'));
        unreadable.unreadable = true;
        throw unreadable;
      }
      var json = got.json;
      if (json && json.error) {
        var mapped = errorKey(json.error, params && params.metric ? String(params.metric).split(',') : null, context);
        throw withStatus(ApiError(json.error.message || 'API error', json.error.code, json.error.error_subcode, mapped.key, mapped.vars));
      }
      if (res.status >= 500) throw withStatus(ApiError('HTTP ' + res.status, res.status, null, 'errors.instagram_down'));
      return json;
    }

    // [{method, relative_url}] -> parsed bodies, or {error} per item
    async function apiBatch(requests) {
      var out = [];
      for (var i = 0; i < requests.length; i += 50) {
        var res = await api('', { batch: JSON.stringify(requests.slice(i, i + 50)), include_headers: 'false' }, 'POST');
        if (!Array.isArray(res)) throw ApiError('bad batch reply', 'batch', null, 'errors.instagram_down');
        res.forEach(function (r) {
          if (!r) { out.push({ error: { message: 'empty batch item' } }); return; }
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

    // -> {data, complete}: complete is false when it stopped at max with more posts left.
    async function paginate(path, params, max) {
      var data = [];
      var res = await api(path, params);
      var more;
      for (;;) {
        data = data.concat(res.data || []);
        more = !!(res.paging && res.paging.next);
        if (data.length >= max || !more) break;
        res = await api(res.paging.next, {});
      }
      return { data: scrub(data.slice(0, max)), complete: !more && data.length <= max };
    }

    function numberOrNull(v) { return v == null || v === '' || isNaN(+v) ? null : +v; }

    function totalOf(m) {
      if (m.total_value) return numberOrNull(m.total_value.value);
      if (!m.values || !m.values.length) return null;
      var vals = m.values.map(function (v) { return numberOrNull(v.value); });
      return vals.some(function (v) { return v == null; }) ? null : vals.reduce(function (a, v) { return a + v; }, 0);
    }

    // Account totals. Token, rate-limit, network and outage errors are thrown as they are. A metric
    // Meta rejects (code 100) is dropped and named in _dropped; when the message does not say which
    // one, each metric is asked for on its own. Never returns {} as a success.
    async function insightsTotals(since, until) {
      var params = function (list) { return { metric: list.join(','), metric_type: 'total_value', period: 'day', since: since, until: until }; };
      var parse = function (res) {
        var out = {};
        (res.data || []).forEach(function (m) { if (m && m.name) out[m.name] = totalOf(m); });
        return out;
      };
      var metrics = TOTAL_METRICS.slice();
      var dropped = [];
      for (var guard = 0; guard <= TOTAL_METRICS.length; guard++) {
        try {
          var out = parse(await api(me() + '/insights', params(metrics)));
          if (!Object.keys(out).length) throw ApiError('no totals in the answer', 'empty', null, 'errors.unknown');
          out._dropped = dropped;
          return out;
        } catch (e) {
          if (e.code !== 100 || e.key === 'errors.wrong_account') throw e;
          var bad = rejectedMetric(e.message, metrics);
          if (bad) {
            metrics = metrics.filter(function (m) { return m !== bad; });
            dropped.push(bad);
            if (!metrics.length) throw e;
            continue;
          }
          return probeTotals(metrics, dropped, params, parse, e);
        }
      }
      throw ApiError('too many rejected metrics', 'guard', null, 'errors.unknown');
    }

    // One metric per call; the ones Meta rejects go to _dropped. Any other error is thrown.
    async function probeTotals(metrics, dropped, params, parse, first) {
      var out = {};
      for (var i = 0; i < metrics.length; i++) {
        try {
          Object.assign(out, parse(await api(me() + '/insights', params([metrics[i]]))));
        } catch (e) {
          if (e.code !== 100) throw e;
          dropped.push(metrics[i]);
        }
      }
      if (!Object.keys(out).length) throw first;
      out._dropped = dropped;
      return out;
    }

    // Chunks of at most 30 days. A missing daily value is null (never 0); a failed chunk sets
    // error and the values still come back, so the screen can say the period is incomplete.
    // Meta's end_time is the start of the NEXT day, so each point is dated end_time minus one day:
    // `t` is the day the value covers (the same convention as analysis.onlineAverages).
    function seriesDay(endTime) {
      var end = util.parseTime(endTime);
      return isFinite(end) ? new Date(end - util.DAY_MS).toISOString() : null;
    }

    async function insightsSeries(metric, since, until) {
      var vals = [];
      var error = null;
      for (var s = since; s < until;) {
        var e = Math.min(until, s + 30 * 86400 - 1);
        try {
          var res = await api(me() + '/insights', { metric: metric, period: 'day', since: s, until: e });
          (res.data || []).forEach(function (m) {
            (m.values || []).forEach(function (v) { var t = seriesDay(v.end_time); if (t) vals.push({ t: t, v: numberOrNull(v.value) }); });
          });
        } catch (err) {
          if (err.key === 'errors.expired_key' || err.key === 'errors.invalid_key' || err.key === 'errors.too_many_requests' || err.key === 'errors.wrong_account') throw err;
          error = { key: err.key, vars: err.vars };
        }
        s = e + 1;
      }
      // from / to: the period asked for (ms), so the screen draws every day of it, also the days
      // Meta sent nothing for.
      return { values: vals, error: error, from: since * 1000, to: until * 1000 };
    }

    // ---------- loaders: data only, no DOM ----------

    function loadProfile() {
      return api(me(), { fields: 'id,username,name,followers_count,follows_count,media_count,biography,website,profile_picture_url' });
    }

    async function loadTotals(range) {
      var w = util.windows(now(), range);
      // A failed previous window does not fail the section, but it is kept (prevError) so the
      // screens say the comparison could not be loaded instead of "no previous period".
      var prevError = null;
      var both = await Promise.all([
        insightsTotals(w.since, w.until),
        insightsTotals(w.pSince, w.pUntil).catch(function (e) {
          prevError = { key: (e && e.key) || 'errors.unknown', vars: e && e.vars };
          return null;
        }),
      ]);
      var dropped = both[0]._dropped || [];
      delete both[0]._dropped;
      if (both[1]) delete both[1]._dropped;
      return { totals: both[0], prevTotals: both[1], prevError: prevError, dropped: dropped, range: range };
    }

    // {follower, non_follower, range}; a dimension Meta did not return is null, never 0.
    async function loadReachByFollowType(range) {
      var w = util.windows(now(), range);
      var res = await api(me() + '/insights', { metric: 'reach', period: 'day', metric_type: 'total_value', breakdown: 'follow_type', since: w.since, until: w.until });
      var tv = res.data && res.data[0] && res.data[0].total_value;
      var results = tv && tv.breakdowns && tv.breakdowns[0] ? tv.breakdowns[0].results || [] : [];
      var out = { follower: null, non_follower: null, range: range };
      results.forEach(function (r) {
        var k = String(r.dimension_values && r.dimension_values[0]).toLowerCase();
        if (k === 'follower' || k === 'non_follower') out[k] = numberOrNull(r.value);
      });
      return out;
    }

    async function loadSeries(range) {
      var w = util.windows(now(), range);
      return {
        followers: await insightsSeries('follower_count', w.since, w.until),
        reach: await insightsSeries('reach', w.since, w.until),
        range: range,
      };
    }

    // followers: the profile's followers_count. Meta gives these only from 100 followers on
    // (docs/META-FACTS.md row 3): below that the answer is null without asking. An empty answer is
    // null too; every other failure is thrown so the screen shows its error.
    function under100(followers) { return typeof followers === 'number' && followers < 100; }

    async function loadOnline(followers) {
      if (under100(followers)) return null;
      var r = await api(me() + '/insights', { metric: 'online_followers', period: 'lifetime' });
      return r.data && r.data[0] && r.data[0].values && r.data[0].values.length ? scrub(r.data[0].values) : null;
    }

    async function loadDemographics(followers) {
      if (under100(followers)) return null;
      var out = {};
      for (var bd of ['city', 'age', 'gender']) {
        var r = await api(me() + '/insights', { metric: 'follower_demographics', period: 'lifetime', metric_type: 'total_value', breakdown: bd });
        var tv = r.data && r.data[0] && r.data[0].total_value;
        var res = tv && tv.breakdowns && tv.breakdowns[0] ? tv.breakdowns[0].results || [] : [];
        out[bd] = res.filter(function (x) { return numberOrNull(x.value) != null; })
          .map(function (x) { return { k: (x.dimension_values || []).join(' / '), v: +x.value }; })
          .sort(function (a, b) { return b.v - a.v; });
      }
      return out;
    }

    // Raw media with m.ins (insight values by Graph name); field names as in the original console.
    async function loadMedia(limit) {
      var page = await paginate(me() + '/media', {
        fields: 'id,caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count,thumbnail_url,media_url',
        limit: Math.min(limit, 50),
      }, limit);
      var media = page.data;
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
      // complete: false when the post limit cut the list short (older posts were not loaded).
      return { media: media, insightsFailed: failed, complete: page.complete };
    }

    // Comments without a reply from the club, newest first. failedPosts: posts whose comments did
    // not load; truncated: posts with a full page of comments or more replies than one page, so
    // there may be more. received: [{t, answered}] for every comment seen, for counts by date.
    async function loadComments(media, ownUsername) {
      var res = await batchByIds(media, function (m) {
        return { method: 'GET', relative_url: m.id + '/comments?fields=id,text,username,timestamp,like_count,replies{id,text,username,timestamp}&limit=' + COMMENT_PAGE };
      });
      var mine = String(ownUsername || '').toLowerCase();
      var pending = [];
      var received = [];
      var answered = 0;
      var failedPosts = 0;
      var truncated = 0;
      media.forEach(function (m, i) {
        var r = res[i];
        if (!r || r.error) { failedPosts++; return; }
        var list = r.data || [];
        var more = list.length >= COMMENT_PAGE || !!(r.paging && r.paging.next);
        list.forEach(function (c) {
          if (String(c.username || '').toLowerCase() === mine) return;
          var replies = (c.replies && c.replies.data) || [];
          if (c.replies && c.replies.paging && c.replies.paging.next) more = true;
          var done = replies.some(function (x) { return String(x.username || '').toLowerCase() === mine; });
          received.push({ t: c.timestamp, answered: done });
          if (done) { answered++; return; }
          pending.push({ id: c.id, text: c.text, username: c.username, timestamp: c.timestamp, like_count: c.like_count, post: { id: m.id, permalink: m.permalink, caption: m.caption } });
        });
        if (more) truncated++;
      });
      pending.sort(function (a, b) { return util.parseTime(b.timestamp) - util.parseTime(a.timestamp); });
      return { pending: pending, answered: answered, scanned: media.length, failedPosts: failedPosts, truncated: truncated, received: received };
    }

    async function loadTagged() {
      var t = await api(me() + '/tags', { fields: 'id,caption,username,permalink,timestamp,like_count,comments_count', limit: 25 });
      return scrub(t.data || []);
    }

    // -> {account: {username, followers_count, media_count}, media, complete} from business
    // discovery: only what Meta gives for another account. One request, the latest PEER_MEDIA
    // posts (no paging); complete is false when the list came back full, so older posts may exist
    // (analysis.peerSummary then treats a 30-day count made only of recent posts as a lower bound).
    // like_count is missing on posts whose likes are hidden: left out, never set to 0.
    // media is null when the posts did not come (no media edge, or not a list) and the account
    // does have posts: unknown, never "no posts". media_count 0 with no edge is a real empty account.
    // dropped: entries of the list that were not posts at all.
    async function loadPeer(username) {
      if (!validUsername(username)) throw ApiError('invalid username', 'not_found', null, 'errors.account_not_found', { USERNAME: String(username || '') });
      var fields = 'business_discovery.username(' + username + '){' + PEER_FIELDS + ',media.limit(' + PEER_MEDIA + '){' + PEER_MEDIA_FIELDS + '}}';
      var r = scrub(await api(me(), { fields: fields }, 'GET', { kind: 'peer', username: username }));
      var bd = r && r.business_discovery;
      // An answer with neither an error nor the account: Instagram did not answer properly, retry.
      if (!bd || typeof bd !== 'object') throw ApiError('no business_discovery in the answer', 'no_answer', null, 'errors.unknown');
      var account = {};
      PEER_FIELDS.split(',').forEach(function (k) { if (bd[k] !== undefined) account[k] = bd[k]; });
      var list = bd.media && typeof bd.media === 'object' && Array.isArray(bd.media.data) ? bd.media.data : null;
      // An empty list from an account that says it has posts contradicts itself: the posts did not
      // come (unknown), never "no posts".
      if (list && !list.length && typeof bd.media_count === 'number' && bd.media_count > 0) list = null;
      if (!list) {
        var empty = bd.media === undefined && bd.media_count === 0;
        return { account: account, media: empty ? [] : null, complete: empty, dropped: 0 };
      }
      var media = list.filter(function (m) { return m && typeof m === 'object' && !Array.isArray(m); });
      return { account: account, media: media, complete: list.length < PEER_MEDIA, dropped: list.length - media.length };
    }

    // Network only. Whether a lookup is allowed or served from cache is storage.hashtagDecision().
    // onSearched(tag) runs as soon as Meta has found the tag, because that is when it counts
    // against the 30. A failed top or recent list comes back as null with topError/recentError,
    // never as an empty list.
    async function lookupHashtag(tag, onSearched) {
      if (!validHashtag(tag)) throw ApiError('invalid hashtag', 'not_found', null, 'errors.hashtag_not_found');
      var user = me();
      var s = await api('ig_hashtag_search', { user_id: user, q: tag });
      var id = s.data && s.data[0] && s.data[0].id;
      if (!validId(id)) throw ApiError('hashtag not found', 'not_found', null, 'errors.hashtag_not_found');
      if (onSearched) onSearched(tag);
      var f = 'id,caption,like_count,comments_count,media_type,permalink,timestamp';
      var get = function (edge) {
        return api(id + '/' + edge, { user_id: user, fields: f, limit: 25 }).then(function (r) {
          return { list: scrub(r.data || []), error: null };
        }, function (e) {
          return { list: null, error: { key: e.key || 'errors.unknown', vars: e.vars } };
        });
      };
      var both = await Promise.all([get('top_media'), get('recent_media')]);
      return { tag: tag, top: both[0].list, recent: both[1].list, topError: both[0].error, recentError: both[1].error };
    }

    // A reply POST may have been posted when it timed out, lost the connection, got a 5xx from the
    // server, got a 2xx whose body could not be read, or got Meta's "unknown" (1) or "service
    // temporarily unavailable" (2) error: each is reported as errors.reply_unknown, never as
    // something to simply retry.
    function replyMayHavePosted(e) {
      if (!e) return false;
      if (e.code === 'timeout' || e.code === 'network') return true;
      if (typeof e.status === 'number' && e.status >= 500) return true;
      if (e.unreadable && e.status >= 200 && e.status < 300) return true;
      return e.code === 1 || e.code === 2;
    }

    async function postReply(commentId, text) {
      if (!validId(commentId)) throw ApiError('invalid comment id', 'invalid_id', null, 'errors.reply_failed');
      try {
        return await api(commentId + '/replies', { message: String(text).trim() }, 'POST', { kind: 'reply' });
      } catch (e) {
        if (replyMayHavePosted(e)) throw ApiError('reply outcome unknown', 'reply_unknown', null, 'errors.reply_unknown');
        throw e;
      }
    }

    // The usernames that replied to a comment, every page of them (paging.next is followed only on
    // graph.facebook.com, see graphUrl), to check whether an unknown reply went through. A comment
    // with more replies than REPLY_PAGES pages cannot be checked: that rejects with reply_unknown,
    // so the guard stays.
    var REPLY_PAGES = 40;
    async function loadReplies(commentId) {
      if (!validId(commentId)) throw ApiError('invalid comment id', 'invalid_id', null, 'errors.reply_failed');
      var names = [];
      var r = await api(commentId + '/replies', { fields: 'id,username', limit: COMMENT_PAGE });
      for (var page = 1; ; page++) {
        (r.data || []).forEach(function (x) { names.push(String(x.username || '')); });
        if (!(r.paging && r.paging.next)) return names;
        if (page >= REPLY_PAGES) throw ApiError('too many replies to check', 'reply_unknown', null, 'errors.reply_unknown');
        r = await api(r.paging.next, {});
      }
    }

    // expiresKnown / scopesKnown: whether the reply really said when the key expires and what it
    // may do; when not, the caller shows those as unchecked.
    async function debugToken() {
      var d = await api('debug_token', { input_token: cfg.token });
      var x = (d && d.data && typeof d.data === 'object') ? d.data : {};
      var scopes = Array.isArray(x.scopes) ? x.scopes : [];
      return {
        type: x.type || null,
        expiresAt: x.expires_at ? x.expires_at * 1000 : null,
        expiresKnown: typeof x.expires_at === 'number',
        scopes: scopes,
        scopesKnown: Array.isArray(x.scopes),
        missing: REQUIRED_SCOPES.filter(function (s) { return scopes.indexOf(s) < 0; }),
      };
    }

    function badReply() { return ApiError('unexpected reply', 'bad_reply', null, 'errors.unknown'); }

    // A Page key (SETUP.md): `me` is the Page and names its Instagram account. A person's key: `me`
    // is the person, who has no such field (code 100), so their Pages are listed instead. When that
    // is refused too (100), the key cannot look accounts up at all. Any other error is thrown as it is.
    async function findAccounts() {
      var page;
      try {
        page = await api('me', { fields: 'id,name,instagram_business_account{id,username,followers_count}' });
      } catch (e) {
        if (e.code !== 100 || e.status >= 500) throw e;
        return findPageAccounts();
      }
      if (!page || typeof page !== 'object' || !validId(page.id)) throw badReply();
      var a = page.instagram_business_account;
      if (a == null) throw ApiError('the Page has no Instagram account', 'not_linked', null, 'errors.not_linked');
      if (typeof a !== 'object' || !validId(a.id)) throw badReply();
      return [{ pageName: page.name, id: a.id, username: a.username, followers: a.followers_count }];
    }

    async function findPageAccounts() {
      var r;
      try {
        r = await api('me/accounts', { fields: 'name,instagram_business_account{id,username,followers_count}', limit: 50 });
      } catch (e) {
        if (e.code === 100 && !(e.status >= 500)) throw ApiError('the key cannot look up accounts', 100, e.sub, 'errors.key_cannot_find_account');
        throw e;
      }
      return ((r && r.data) || []).filter(function (p) {
        return p && p.instagram_business_account && validId(p.instagram_business_account.id);
      }).map(function (p) {
        var a = p.instagram_business_account;
        return { pageName: p.name, id: a.id, username: a.username, followers: a.followers_count };
      });
    }

    var methods = {
      api: api, apiBatch: apiBatch, paginate: paginate, insightsTotals: insightsTotals, insightsSeries: insightsSeries, seriesDay: seriesDay,
      loadProfile: loadProfile, loadTotals: loadTotals, loadReachByFollowType: loadReachByFollowType, loadSeries: loadSeries,
      loadOnline: loadOnline, loadDemographics: loadDemographics, loadMedia: loadMedia, loadComments: loadComments,
      loadTagged: loadTagged, loadPeer: loadPeer, lookupHashtag: lookupHashtag, postReply: postReply,
      loadReplies: loadReplies, debugToken: debugToken, findAccounts: findAccounts,
    };
    // Every method answers with a promise: a check that fails before any call (a bad account id)
    // rejects instead of throwing in the caller's hands.
    var out = {};
    Object.keys(methods).forEach(function (k) {
      out[k] = function () {
        try { return Promise.resolve(methods[k].apply(null, arguments)); } catch (e) { return Promise.reject(e); }
      };
    });
    return out;
  }

  return {
    DEFAULT_APIVER: DEFAULT_APIVER, GRAPH_HOST: GRAPH_HOST, TIMEOUT_MS: TIMEOUT_MS, TOTAL_METRICS: TOTAL_METRICS, FEED_METRICS: FEED_METRICS, REEL_METRICS: REEL_METRICS,
    PEER_FIELDS: PEER_FIELDS, PEER_MEDIA_FIELDS: PEER_MEDIA_FIELDS, PEER_MEDIA: PEER_MEDIA,
    ApiError: ApiError, errorKey: errorKey, scrub: scrub, createApi: createApi,
    validId: validId, validUsername: validUsername, validHashtag: validHashtag, validApiver: validApiver,
    rejectedMetric: rejectedMetric, graphUrl: graphUrl,
  };
});

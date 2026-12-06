// Padel demo responder: a made-up club with made-up numbers and fake handles. It answers the
// same URLs as graph.facebook.com so the whole app runs on it. Every number comes from a generator
// seeded by the request itself (path, parameters, calendar day), never by call order, so the same
// question gets the same answer on every reload and after switching periods back and forth.
// Daily account values are a function of the calendar day, so a period total is the sum of its days.
// Dates are relative to `now`, so it never goes stale. Ids are digits, like Graph ids.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core/util.js'));
  else (root.OPS = root.OPS || {}).demo = factory(root.OPS.util);
})(typeof self !== 'undefined' ? self : globalThis, function (util) {
  'use strict';

  var IGID = '17841400000000099';
  var TOKEN = 'demo-token';
  var USERNAME = 'club.padel.demo';
  var FOLLOWERS = 2340;
  var HOUR = 3600000;
  var MEDIA_BASE = 17900000000000;
  // Daily account values (per day; a period total is the sum of its days).
  var PER_DAY = { reach: 1700, views: 4300, accounts_engaged: 120, total_interactions: 160, likes: 125, comments: 9, shares: 8, saves: 14, replies: 2, follows_and_unfollows: 6, profile_links_taps: 4, reposts: 1 };
  // follower_count is Meta's new followers per day; the demo keeps it equal to follows_and_unfollows.
  var DAILY_ALIAS = { follower_count: 'follows_and_unfollows' };

  // FNV-1a hash of a string, folded into the generator's seed range.
  function hash(str) {
    var x = 2166136261;
    for (var i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; }
    return x % 233280;
  }

  function seeded(key) {
    var r = util.rng(hash(key));
    r(); // the first value of this generator is close to linear in the seed
    return r;
  }

  // The value of an account metric on one calendar day (a day number, see dayNumber).
  function dailyValue(metric, day) {
    var base = DAILY_ALIAS[metric] || metric;
    var per = PER_DAY[base] || 10;
    return Math.round(per * (0.7 + 0.6 * seeded(base + ':' + day)()));
  }

  // Local calendar day <-> day number (days since 1970-01-01 for that calendar date).
  function dayNumber(ms) {
    var x = new Date(ms);
    return Math.round(Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) / util.DAY_MS);
  }
  function dayStart(n) {
    var x = new Date(n * util.DAY_MS);
    return new Date(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()).getTime();
  }

  // The local days a Graph window [since, until] (unix seconds) covers: the days whose midday falls
  // inside it. Consecutive windows (the 30-day chunks of a series) never share or skip a day, also
  // across a daylight-saving change.
  function daysOf(since, until) {
    var out = [];
    for (var d = dayNumber(since * 1000) - 1; d <= dayNumber(until * 1000) + 1; d++) {
      var mid = dayStart(d) + util.DAY_MS / 2;
      if (mid >= since * 1000 && mid <= until * 1000 + 999) out.push(d);
    }
    return out.length ? out : [dayNumber(until * 1000)];
  }

  // Planted patterns (see docs/BLUEPRINT.md "Demo data"). rate = saves+shares per 100 reached.
  var GROUPS = [
    { pillar: 'aprende', type: 'reel', n: 7, rate: [6.0, 6.8], reach: [900, 1150] },
    { pillar: 'comunidad', type: 'reel', n: 6, rate: [3.3, 3.7], reach: [3500, 7000], shareHeavy: true },
    { pillar: 'clases', type: 'reel', n: 6, rate: [2.6, 3.4], reach: [1100, 1600] },
    { pillar: 'club', type: 'reel', n: 3, rate: [2.6, 3.4], reach: [1100, 1600] },
    { pillar: 'reserva', type: 'post', n: 8, rate: [1.3, 1.7], reach: [600, 900] },
    { pillar: 'reserva', type: 'post', n: 1, rate: [3.2, 3.3], reach: [700, 800] },
    { pillar: 'club', type: 'post', n: 4, rate: [2.7, 3.5], reach: [700, 1000] },
    { pillar: 'comunidad', type: 'post', n: 3, rate: [2.7, 3.5], reach: [700, 1000] },
    { pillar: 'clases', type: 'post', n: 2, rate: [2.7, 3.5], reach: [700, 1000] },
    { pillar: 'aprende', type: 'carousel', n: 3, rate: [2.7, 3.5], reach: [800, 1200] },
    { pillar: 'clases', type: 'carousel', n: 3, rate: [2.7, 3.5], reach: [800, 1200] },
    { pillar: 'comunidad', type: 'carousel', n: 5, rate: [2.7, 3.5], reach: [800, 1200] },
    { pillar: 'club', type: 'carousel', n: 4, rate: [2.7, 3.5], reach: [800, 1200] },
    { pillar: 'torneos', type: 'reel', n: 1, rate: [2.8, 3.2], reach: [900, 1100] },
    { pillar: 'torneos', type: 'carousel', n: 1, rate: [2.8, 3.2], reach: [900, 1100] },
    { pillar: 'torneos', type: 'post', n: 1, rate: [2.8, 3.2], reach: [900, 1100] },
  ];
  // Posted in the last 48 hours: Meta has not settled their numbers, so analysis skips them.
  var RECENT = [
    { pillar: 'aprende', type: 'reel', hoursAgo: 10, rate: [4, 4], reach: [400, 400] },
    { pillar: 'comunidad', type: 'carousel', hoursAgo: 30, rate: [3, 3], reach: [500, 500] },
  ];
  // The three newest settled posts went out on a Tuesday at 19:30, one in each of the last three
  // weeks: three posts in one slot, so best times has rows in the 28-day period too.
  var WEEKLY = { n: 3, dow: 2, hour: 19 };
  var PART_HOURS = [8, 13, 19, 22];
  var GRAPH = { reel: ['VIDEO', 'REELS'], carousel: ['CAROUSEL_ALBUM', 'FEED'], post: ['IMAGE', 'FEED'] };

  // Comments: one per reply intent family, in Spanish and English. Handles are fake.
  var COMMENTS = [
    { text: '¿Cuánto cuesta la cancha?', username: 'padelera_demo_a', hoursAgo: 5 },
    { text: 'How much for one hour of court time?', username: 'padel_fan_demo_b', hoursAgo: 8 },
    { text: 'gracias, cuánto cuesta?', username: 'jugador_demo_c', hoursAgo: 11 },
    { text: '¿Cómo reservo para el sábado?', username: 'jugadora_demo_d', hoursAgo: 14 },
    { text: 'Can I book a court through the app?', username: 'padel_fan_demo_e', hoursAgo: 20 },
    { text: '¿Tienen clases para niños de 8 años?', username: 'mama_demo_f', hoursAgo: 26 },
    { text: 'Do you have lessons for adults?', username: 'player_demo_g', hoursAgo: 30 },
    { text: '¿Cuándo es el próximo torneo?', username: 'jugador_demo_h', hoursAgo: 34 },
    { text: 'What time do you open on Sunday?', username: 'player_demo_i', hoursAgo: 40 },
    { text: '¿Dónde quedan? ¿Hay parqueo?', username: 'jugadora_demo_j', hoursAgo: 46 },
    { text: 'Free followers here, check my profile', username: 'promo_demo_k', hoursAgo: 50 },
    { text: '¡Gracias, la pasamos increíble!', username: 'jugador_demo_l', hoursAgo: 55 },
    { text: 'Is it hard to learn?', username: 'player_demo_m', hoursAgo: 60 },
    { text: 'Me encanta este club 🔥', username: 'jugadora_demo_n', hoursAgo: 70, answered: true },
  ];
  // Other clubs: the example's list. Each posts every second day, Reels, carousels and photos in turn.
  var PEERS = { club_demo_uno: 4200, padel_demo_dos: 12800, academia_demo_tres: 2900 };
  // Handles that can be added in the example to see each answer Meta gives for business discovery.
  // Any handle in neither list gets Meta's answer for an account that does not exist or is not a
  // professional account (one error for both).
  var PEER_CASES = {
    club_demo_oculto: { followers: 3600, hideLikes: true },
    club_demo_quieto: { followers: 1500, firstDay: 40 },
    club_demo_poco: { followers: 900, count: 2 },
    // The account comes back without its posts (no media edge) although it has some.
    club_demo_sin_posts: { followers: 2100, noMedia: true },
    // Two posts with no readable date and one of a type Meta does not document.
    club_demo_raro: { followers: 1800, odd: true },
    // A code 100 that does not say the user is not found: a refusal to retry, not "not found".
    club_demo_rechazo: { error: { message: '(#100) Unsupported get request.', type: 'GraphMethodException', code: 100, error_subcode: 33 } },
    club_demo_limite: { error: { message: '(#4) Application request limit reached', type: 'OAuthException', is_transient: true, code: 4 } },
    club_demo_pausa: { error: { message: '(#17) User request limit reached', type: 'OAuthException', is_transient: true, code: 17, error_subcode: 2446079 } },
    club_demo_vencido: { error: { message: 'Error validating access token: Session has expired.', type: 'OAuthException', code: 190, error_subcode: 463 } },
  };
  function peerNotFound(user) {
    return { message: 'Invalid user id', type: 'OAuthException', code: 110, error_subcode: 2207013, is_transient: false, error_user_title: 'Cannot find User', error_user_msg: 'The user with username: ' + user + ' cannot be found.' };
  }
  var TAGGED = ['jugador_demo_1', 'jugadora_demo_2'];

  function interleave(groups) {
    var queues = groups.map(function (g) { var q = []; for (var i = 0; i < g.n; i++) q.push(g); return q; });
    var out = [];
    while (queues.some(function (q) { return q.length; })) queues.forEach(function (q) { if (q.length) out.push(q.shift()); });
    return out;
  }

  function between(rnd, range) { return range[0] + rnd() * (range[1] - range[0]); }

  function createDemoFetch(opts) {
    var kit = opts.kit;
    var now = opts.now;
    var rnd = util.rng(7); // posts only: they are built once, in a fixed order
    var today = Math.floor(now / util.DAY_MS);
    var localTags = kit.hashtags.sets.filter(function (s) { return s.type === 'local'; })[0].tags;
    var padelSet = function (lang) { return kit.hashtags.sets.filter(function (s) { return s.id === 'padel_general_' + lang; })[0].tags; };
    var pillarTags = function (p) { return kit.hashtags.sets.filter(function (s) { return s.id === 'pillar_' + p; })[0].tags; };
    var cleanHooks = kit.hooks.filter(function (h) { return !h.placeholders.length && !/\{\{/.test(h.text.es + h.text.en); });

    // The club posts in English (built from the en side of the kit); commenters write in both.
    function caption(pillar, format, k) {
      var lang = 'en';
      var hooks = cleanHooks.filter(function (h) { return h.pillar === pillar && h.formats.indexOf(format) >= 0; });
      if (!hooks.length) hooks = cleanHooks.filter(function (h) { return h.pillar === pillar; });
      var text = hooks[k % hooks.length].text[lang];
      var tags = [localTags[k % localTags.length], localTags[(k + 3) % localTags.length],
        padelSet(lang)[k % 5], padelSet(lang)[(k + 2) % 5 + 5], pillarTags(pillar)[k % pillarTags(pillar).length]];
      return text + '\n\n' + tags.join(' ');
    }

    // The weekday and part of day of each post are fixed, whatever day `now` is.
    function postTime(k) {
      var d = new Date(now - (3.2 + k * 1.4) * util.DAY_MS);
      var targetDay = k % 7;
      d.setDate(d.getDate() - ((d.getDay() - targetDay + 7) % 7));
      d.setHours(PART_HOURS[(k * 3 + Math.floor(k / 7)) % 4], 30, 0, 0);
      return d.getTime();
    }

    function makePost(spec, k, ts) {
      var reach = Math.round(between(rnd, spec.reach));
      var total = Math.round(reach * between(rnd, spec.rate) / 100);
      var shares = Math.round(total * (spec.shareHeavy ? 0.6 : 0.4));
      var g = GRAPH[spec.type];
      return {
        id: String(MEDIA_BASE + k), pillar: spec.pillar, type: spec.type,
        caption: caption(spec.pillar, spec.type, k), media_type: g[0], media_product_type: g[1],
        timestamp: new Date(ts).toISOString(), permalink: 'https://www.instagram.com/p/demo' + k,
        thumbnail_url: '', media_url: '',
        ins: { reach: reach, saved: total - shares, shares: shares, likes: Math.round(reach * 0.07), comments: Math.round(reach * 0.004), follows: Math.round(reach * 0.002), profile_visits: Math.round(reach * 0.012) },
      };
    }

    var posts = RECENT.map(function (spec, i) { return makePost(spec, i, now - spec.hoursAgo * HOUR); });
    interleave(GROUPS).forEach(function (spec, i) { posts.push(makePost(spec, i + RECENT.length, postTime(i))); });
    for (var w = 0; w < WEEKLY.n; w++) {
      var wd = new Date(now - (3 + 7 * w) * util.DAY_MS);
      wd.setDate(wd.getDate() - ((wd.getDay() - WEEKLY.dow + 7) % 7));
      wd.setHours(WEEKLY.hour, 30, 0, 0);
      posts[RECENT.length + w].timestamp = wd.toISOString();
    }
    var byId = {};
    posts.forEach(function (p) { byId[p.id] = p; });

    function ok(body) { return { status: 200, ok: true, json: function () { return Promise.resolve(body); } }; }
    function fail(status, error) { return { status: status, ok: false, json: function () { return Promise.resolve({ error: error }); } }; }

    function mediaInsights(id, names) {
      var p = byId[id];
      if (!p) return [400, { message: 'demo: unknown media ' + id, code: 100 }];
      var isReel = p.type === 'reel';
      if (isReel && names.indexOf('follows') >= 0) return [400, { message: '(#100) follows metric is not supported for this media product type', code: 100 }];
      if (!isReel && names.indexOf('ig_reels_avg_watch_time') >= 0) return [400, { message: '(#100) ig_reels_avg_watch_time metric is not supported for this media product type', code: 100 }];
      var v = Object.assign({}, p.ins, { views: Math.round(p.ins.reach * (isReel ? 1.7 : 1.2)), ig_reels_avg_watch_time: 6000, ig_reels_video_view_total_time: p.ins.reach * 7000 });
      v.total_interactions = v.saved + v.shares + v.likes + v.comments;
      return [200, { data: names.filter(function (n) { return v[n] !== undefined; }).map(function (n) { return { name: n, period: 'lifetime', values: [{ value: v[n] }] }; }) }];
    }

    function accountInsights(q) {
      var metric = q.get('metric') || '';
      var since = +q.get('since');
      var until = +q.get('until');
      var days = daysOf(since, until);
      var sum = function (m) { return days.reduce(function (a, d) { return a + dailyValue(m, d); }, 0); };
      if (metric === 'follower_demographics') {
        var bd = q.get('breakdown');
        var dims = {
          city: ['Miramar, Florida', 'Pembroke Pines, Florida', 'Weston, Florida', 'Hollywood, Florida', 'Fort Lauderdale, Florida', 'Miami, Florida'],
          age: ['25-34', '35-44', '45-54', '18-24', '55-64', '65+'],
          gender: ['F', 'M', 'U'],
        }[bd] || [];
        return { data: [{ name: metric, period: 'lifetime', total_value: { breakdowns: [{ dimension_keys: [bd], results: dims.map(function (d, i) { return { dimension_values: [d], value: Math.round(900 / (i + 1)) }; }) }] } }] };
      }
      if (metric === 'online_followers') {
        var rnd = seeded('online_followers:' + today);
        var values = [];
        for (var d = 0; d < 30; d++) {
          var hours = {};
          for (var h = 0; h < 24; h++) hours[h] = Math.round(40 + 260 * Math.exp(-Math.pow((h - 8) / 1.2, 2)) + 320 * Math.exp(-Math.pow((h - 19.5) / 1.6, 2)) + rnd() * 20);
          values.push({ value: hours, end_time: new Date(now - d * util.DAY_MS).toISOString() });
        }
        return { data: [{ name: metric, period: 'lifetime', values: values }] };
      }
      if (q.get('breakdown') === 'follow_type') {
        var reach = sum('reach');
        return { data: [{ name: 'reach', period: 'day', total_value: { value: reach, breakdowns: [{ dimension_keys: ['follow_type'], results: [{ dimension_values: ['FOLLOWER'], value: Math.round(reach * 0.4) }, { dimension_values: ['NON_FOLLOWER'], value: Math.round(reach * 0.6) }] }] } }] };
      }
      if (q.get('metric_type') === 'total_value') {
        var names = metric.split(',');
        var gone = names.filter(function (n) { return n === 'profile_views' || n === 'website_clicks'; })[0];
        if (gone) return { error: { message: '(#100) ' + gone + ' is not a valid insights metric', code: 100 } };
        return { data: names.map(function (n) { return { name: n, period: 'day', total_value: { value: sum(n) } }; }) };
      }
      // Daily series: follower_count is new followers that day (as Meta returns it), not a total.
      // Like Meta, end_time is the end of the day the value covers (the start of the next day).
      var series = days.map(function (d) {
        return { value: dailyValue(metric, d), end_time: new Date(dayStart(d) + util.DAY_MS).toISOString() };
      });
      return { data: [{ name: metric, period: 'day', values: series }] };
    }

    function mediaPage(url, q) {
      var limit = +(q.get('limit') || 25);
      var after = +(q.get('after') || 0);
      var data = posts.slice(after, after + limit).map(function (p) {
        var out = Object.assign({}, p);
        delete out.ins; delete out.pillar; delete out.type;
        out.like_count = p.ins.likes;
        out.comments_count = p.ins.comments;
        return out;
      });
      var body = { data: data };
      if (after + limit < posts.length) {
        var next = new URL(url);
        next.searchParams.set('after', String(after + limit));
        body.paging = { cursors: { after: String(after + limit) }, next: next.toString() };
      }
      return body;
    }

    function commentsFor(id) {
      var i = +id - MEDIA_BASE;
      var data = COMMENTS.filter(function (c, j) { return j % 5 === i; }).map(function (c, j) {
        var replies = c.answered ? [{ id: id + '_9' + j, text: 'Thanks! 💙', username: USERNAME, timestamp: new Date(now - (c.hoursAgo - 1) * HOUR).toISOString() }] : [];
        return { id: id + '_' + j, text: c.text, username: c.username, timestamp: new Date(now - c.hoursAgo * HOUR).toISOString(), like_count: j, replies: { data: replies } };
      });
      return { data: data };
    }

    // What business discovery answers for one handle, honouring the media.limit(N) asked for.
    function peerAnswer(user, fields) {
      var spec = PEERS[user] ? { followers: PEERS[user] } : PEER_CASES[user];
      if (!spec) return { error: peerNotFound(user) };
      if (spec.error) return { error: spec.error };
      var limit = +((/media\.limit\((\d+)\)/.exec(fields) || [])[1] || 25);
      var rnd = seeded('peer:' + user + ':' + today);
      var f = spec.followers;
      var pillars = kit.pillars.pillars.map(function (p) { return p.id; });
      var media = [];
      for (var i = 0; i < Math.min(limit, spec.count || 25); i++) {
        var type = ['reel', 'carousel', 'post'][i % 3];
        var g = GRAPH[type];
        var m = {
          id: String(hash(user) * 100 + i), like_count: Math.round(f * (0.01 + rnd() * 0.03)), comments_count: Math.round(f * rnd() * 0.003),
          media_type: g[0], media_product_type: g[1], timestamp: new Date(now - ((spec.firstDay || 1) + i * 2) * util.DAY_MS).toISOString(),
          permalink: 'https://www.instagram.com/p/' + user + i, caption: caption(pillars[i % pillars.length], type, i),
        };
        // Meta leaves like_count out when the account hides its likes.
        if (spec.hideLikes) delete m.like_count;
        if (spec.odd && i < 2) m.timestamp = 'not a date';
        if (spec.odd && i === 2) { m.media_type = 'UNKNOWN'; delete m.media_product_type; }
        media.push(m);
      }
      var bd = { username: user, followers_count: f, media_count: 400, media: { data: media } };
      if (spec.noMedia) delete bd.media;
      return { business_discovery: bd, id: IGID };
    }

    function hashtagMedia(tag, edge) {
      var rnd = seeded('hashtag:' + tag + ':' + edge + ':' + today);
      var pillars = kit.pillars.pillars.map(function (p) { return p.id; });
      var data = [];
      for (var i = 0; i < 12; i++) {
        data.push({
          id: String(hash(tag) * 100 + i), caption: caption(pillars[i % pillars.length], 'reel', i) + ' #' + tag,
          like_count: Math.round(40 + rnd() * 900), comments_count: Math.round(rnd() * 40), media_type: ['IMAGE', 'VIDEO', 'CAROUSEL_ALBUM'][i % 3],
          permalink: 'https://www.instagram.com/p/demo_ht' + i, timestamp: new Date(now - (i + 1) * 0.8 * util.DAY_MS).toISOString(),
        });
      }
      return { data: data };
    }

    var hashtagIds = {};

    function body(url, method, params) {
      var u = new URL(url);
      var path = u.pathname.replace(/^\/v[\d.]+\//, '').replace(/^\//, '');
      var q = u.searchParams;
      if (method === 'POST' && params && params.get('batch')) {
        return JSON.parse(params.get('batch')).map(function (r) {
          var res = body('https://graph.facebook.com/v26.0/' + r.relative_url, r.method, null);
          return { code: res.error ? 400 : 200, body: JSON.stringify(res) };
        });
      }
      if (method === 'POST') return { error: { message: 'demo: nothing is posted', code: -1, type: 'OPS_DEMO' } };
      if (path === 'debug_token') return { data: { app_id: 'demo', type: 'PAGE', expires_at: 0, is_valid: true, scopes: ['instagram_basic', 'instagram_manage_insights', 'instagram_manage_comments', 'pages_show_list', 'pages_read_engagement'] } };
      // The demo key is a Page key, as in SETUP.md: `me` is the Page; me/accounts is refused as Meta does.
      if (path === 'me') return { id: '1001', name: 'Club de Pádel (ejemplo)', instagram_business_account: { id: IGID, username: USERNAME, followers_count: FOLLOWERS } };
      if (path === 'me/accounts') return { error: { message: '(#100) Tried accessing nonexisting field (accounts) on node type (Page)', type: 'OAuthException', code: 100 } };
      if (path === 'ig_hashtag_search') {
        var id = '178' + hash(q.get('q') || '');
        hashtagIds[id] = q.get('q');
        return { data: [{ id: id }] };
      }
      var ht = path.match(/^(\d+)\/(top_media|recent_media)$/);
      if (ht && hashtagIds[ht[1]]) return hashtagMedia(hashtagIds[ht[1]], ht[2]);
      var m = path.match(/^([^/]+)(?:\/(insights|media|comments|tags))?$/);
      if (!m) return { error: { message: 'demo: unknown path ' + path, code: 100 } };
      if (m[1] === IGID) {
        if (!m[2]) {
          var fields = q.get('fields') || '';
          var peer = fields.match(/business_discovery\.username\(([^)]+)\)/);
          if (peer) return peerAnswer(peer[1], fields);
          return { id: IGID, username: USERNAME, name: 'Club de Pádel (ejemplo)', followers_count: FOLLOWERS, follows_count: 410, media_count: 180, biography: '', website: '', profile_picture_url: '' };
        }
        if (m[2] === 'insights') return accountInsights(q);
        if (m[2] === 'media') return mediaPage(url, q);
        if (m[2] === 'tags') {
          return { data: TAGGED.map(function (user, i) {
            return { id: 'tag' + i, username: user, caption: cleanHooks[i].text.en + ' @' + USERNAME, permalink: 'https://www.instagram.com/p/demo_tag' + i, timestamp: new Date(now - (i * 4 + 2) * util.DAY_MS).toISOString(), like_count: 30 + i * 12, comments_count: 3 + i };
          }) };
        }
      }
      if (m[2] === 'insights') {
        var res = mediaInsights(m[1], (q.get('metric') || '').split(','));
        return res[0] === 200 ? res[1] : { error: res[1] };
      }
      if (m[2] === 'comments') return commentsFor(m[1]);
      return { error: { message: 'demo: unknown path ' + path, code: 100 } };
    }

    return function demoFetch(url, init) {
      var method = (init && init.method) || 'GET';
      var b = body(url, method, init && init.body);
      return Promise.resolve(b && b.error ? fail(400, b.error) : ok(b));
    };
  }

  return { IGID: IGID, TOKEN: TOKEN, USERNAME: USERNAME, FOLLOWERS: FOLLOWERS, PEERS: Object.keys(PEERS), PEER_CASES: Object.keys(PEER_CASES), createDemoFetch: createDemoFetch };
});

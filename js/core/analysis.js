(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else (root.OPS = root.OPS || {}).analysis = factory(root.OPS.util);
})(typeof self !== 'undefined' ? self : globalThis, function (util) {
  'use strict';

  // v1 defaults (CTO ruling 5). The 1.25 / 0.75 cut-offs are assumptions; review after a month of real data.
  var THRESHOLDS = {
    minPosts: 12,
    minAgeHours: 48,
    maxAgeDays: 90,
    keepMinN: 5,
    keepLift: 1.25,
    stopMinN: 8,
    stopLift: 0.75,
    stopBelowShare: 0.7,
    maxKeep: 3,
    maxStop: 2,
    pullCount: 3,
    pullMinReachShare: 0.5,
    pullStrongRate: 1.5,
    pullNewPeople: 100,
  };

  var DIMENSIONS = ['format', 'pillar', 'slot', 'hashtag_count', 'hook_type'];
  // The kit's home.keep_item_slot / stop_item_slot name a day and an hour; Home groups by part of
  // the week, so it uses its own keys for that dimension.
  var KEEP_KEYS = {
    format: 'home.keep_item_format', pillar: 'home.keep_item_theme', slot: 'home.keep_item_part_of_week',
    hashtag_count: 'home.keep_item_hashtags', hook_type: 'home.keep_item_hook',
  };
  var STOP_KEYS = {
    format: 'home.stop_item_format', pillar: 'home.stop_item_theme', slot: 'home.stop_item_part_of_week',
    hashtag_count: 'home.stop_item_hashtags', hook_type: 'home.stop_item_hook',
  };
  var NAME_VARS = { format: 'FORMAT', pillar: 'THEME', slot: 'PART', hashtag_count: 'COUNT_RANGE', hook_type: 'HOOK_TYPE' };

  function wordRe(word) {
    var w = word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(^|[^\\p{L}\\p{N}_])' + w + '(?=$|[^\\p{L}\\p{N}_])', 'u');
  }

  // Hashtag sets first (first tag of the post that belongs to a pillar_* set), then optional
  // pillars[].keywords {es, en} matched as whole words in the caption.
  function pillarClassifier(kit) {
    var byTag = {};
    kit.hashtags.sets.forEach(function (s) {
      if (s.type !== 'pillar') return;
      s.tags.forEach(function (tag) { byTag[tag.toLowerCase()] = s.pillars[0]; });
    });
    var keywordRes = kit.pillars.pillars.filter(function (p) { return p.keywords; }).map(function (p) {
      return { id: p.id, res: p.keywords.es.concat(p.keywords.en).map(wordRe) };
    });
    return function (caption, tags) {
      for (var i = 0; i < tags.length; i++) if (byTag[tags[i]]) return byTag[tags[i]];
      var text = String(caption || '').toLowerCase();
      var best = null;
      var bestN = 0;
      keywordRes.forEach(function (p) {
        var n = p.res.filter(function (re) { return re.test(text); }).length;
        if (n > bestN) { best = p.id; bestN = n; }
      });
      return best;
    };
  }

  function num(v) { return v == null || isNaN(+v) ? null : +v; }

  // links: {mediaId: {ideaId, templateId, hookType, pillar}} from plan.linksFor()
  function normalize(rawMedia, followers, kit, links) {
    var classify = pillarClassifier(kit);
    return (rawMedia || []).map(function (m) {
      var ins = m.ins || {};
      var tags = util.hashtagsOf(m.caption);
      var link = links && links[m.id] ? links[m.id] : null;
      return {
        id: m.id,
        format: util.formatOf(m),
        ts: util.parseTime(m.timestamp),
        reach: num(ins.reach),
        saves: num(ins.saved),
        shares: num(ins.shares),
        likes: num(ins.likes != null ? ins.likes : m.like_count),
        comments: num(ins.comments != null ? ins.comments : m.comments_count),
        follows: num(ins.follows),
        caption: m.caption || '',
        permalink: m.permalink || null,
        tags: tags,
        pillar: link && link.pillar ? link.pillar : classify(m.caption, tags),
        link: link ? { ideaId: link.ideaId, templateId: link.templateId, hookType: link.hookType } : null,
      };
    });
  }

  // Saves + shares per 100 reached; null unless reach, saves and shares are all real numbers
  // (a metric Meta did not return is never counted as 0).
  function rate(m) {
    return m.reach > 0 && typeof m.saves === 'number' && typeof m.shares === 'number' ? (m.saves + m.shares) / m.reach * 100 : null;
  }

  function per100Followers(m, followers) { return m.reach != null && followers ? m.reach / followers * 100 : null; }

  // The one "saves and shares per 100 people reached" for a period, used wherever that label is
  // shown (Home, Results): the median per-post rate of settled posts (48 h or older) of the period,
  // never the account total. opts: {now, range (days), complete (the post list was not cut short)}.
  // -> {cur, prev, curN, prevN, minN, enough, comparable}. cur is null unless enough: the period has
  // at least keepMinN (minN) rated posts (fewer: show the "not enough posts yet" text with curN).
  // prev is null unless comparable: enough, and the previous period is fully loaded (the list is
  // complete, or it holds a post older than that period) with at least keepMinN rated posts too.
  // Without that, no "up/down X%" is shown.
  function periodRates(list, opts) {
    var T = opts.T || THRESHOLDS;
    var now = opts.now;
    var len = opts.range * util.DAY_MS;
    var settled = function (m) { return typeof m.ts === 'number' && now - m.ts >= T.minAgeHours * 3600000; };
    var rates = function (from, to) {
      return (list || []).filter(function (m) { return m.ts >= from && m.ts < to && settled(m); })
        .map(rate).filter(function (x) { return x != null; });
    };
    var cur = rates(now - len, now + 1);
    var prev = rates(now - 2 * len, now - len);
    var oldest = (list || []).reduce(function (a, m) { return typeof m.ts === 'number' ? Math.min(a, m.ts) : a; }, Infinity);
    var loaded = opts.complete === true || oldest < now - 2 * len;
    var enough = cur.length >= T.keepMinN;
    var comparable = enough && loaded && prev.length >= T.keepMinN;
    return {
      cur: enough ? util.median(cur) : null,
      prev: comparable ? util.median(prev) : null,
      curN: cur.length, prevN: prev.length, minN: T.keepMinN, enough: enough, comparable: comparable,
    };
  }

  function slotOf(ts) {
    var d = new Date(ts);
    var day = d.getDay() === 0 || d.getDay() === 6 ? 'weekend' : 'weekday';
    var h = d.getHours();
    var part = h >= 6 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'midday' : h >= 17 && h < 22 ? 'evening' : 'night';
    return day + '_' + part;
  }

  function tagBucket(n) { return n === 0 ? 'none' : n <= 5 ? 'few' : 'many'; }

  function valueOf(m, dim) {
    if (dim === 'format') return m.format;
    if (dim === 'pillar') return m.pillar;
    if (dim === 'slot') return slotOf(m.ts);
    if (dim === 'hashtag_count') return tagBucket(m.tags.length);
    return m.link ? m.link.hookType : null;
  }

  function groupLabel(dim, value, kit) {
    if (dim === 'format') return { key: 'create.formats.' + value + '.label' };
    if (dim === 'pillar') return { key: 'create.themes.' + value + '.label' };
    if (dim === 'slot') return { key: 'home.slot_' + value };
    if (dim === 'hashtag_count') return { key: 'home.tags_' + value };
    var ht = kit && kit.pillars.hook_types.filter(function (h) { return h.id === value; })[0];
    return ht ? ht.name : value;
  }

  function eligible(media, now, T) {
    return media.filter(function (m) {
      var age = now - m.ts;
      return m.reach > 0 && rate(m) != null && age >= T.minAgeHours * 3600000 && age <= T.maxAgeDays * util.DAY_MS;
    });
  }

  function pulling(posts, base, followers, T) {
    var pool = posts.filter(function (m) { return m.reach >= T.pullMinReachShare * base.reach; });
    if (!pool.length) return [];
    var rates = pool.map(rate);
    var reaches = pool.map(function (m) { return per100Followers(m, followers); });
    // Ranked by reach per 100 followers (design ruling); without followers, by rate.
    return pool.map(function (m, i) {
      return { id: m.id, media: m, rate: rates[i], per100: reaches[i] };
    }).sort(function (a, b) {
      return (b.per100 == null ? -1 : b.per100) - (a.per100 == null ? -1 : a.per100) || b.rate - a.rate || b.media.ts - a.media.ts;
    }).slice(0, T.pullCount).map(function (p) {
      var rateLift = base.rate ? p.rate / base.rate : 0;
      var reachLift = p.per100 == null ? 0 : p.per100 / T.pullNewPeople;
      var byRate;
      if (rateLift >= T.pullStrongRate) byRate = true;
      else if (reachLift >= 1) byRate = false;
      else byRate = rateLift / T.pullStrongRate >= reachLift;
      var m = p.media;
      if (byRate) {
        p.reason = m.saves >= m.shares
          ? { key: 'home.pull_reason_saves' }
          : { key: 'home.pull_reason_shares' };
      } else {
        p.reason = { key: 'home.pull_reason_new_people' };
      }
      return p;
    });
  }

  // A followers-online hour counts toward the best time only when it comes from this many days.
  var ONLINE_PEAK_MIN_DAYS = 2;

  // Graph online_followers days -> {avg: [dow][hour], days: [dow][hour]}: the average followers
  // online over the days that carry a number for that hour, and how many days that is. avg is null
  // where Meta sent none (a day whose value is {} or a missing hour, which Meta does for some
  // accounts and days): never 0, so a gap is not read as "nobody online". Negative or non-numeric
  // values are ignored.
  function onlineGrid(online) {
    var sum = [];
    var cnt = [];
    for (var d = 0; d < 7; d++) { sum.push(new Array(24).fill(0)); cnt.push(new Array(24).fill(0)); }
    (online || []).forEach(function (day) {
      var end = util.parseTime(day && day.end_time);
      var v = day && day.value;
      if (!isFinite(end) || !v || typeof v !== 'object') return;
      var dow = new Date(end - util.DAY_MS).getDay();
      Object.keys(v).forEach(function (hr) {
        var h = +hr;
        var n = v[hr];
        if (!(h >= 0 && h < 24 && h % 1 === 0) || n == null || n === '' || typeof n === 'boolean' || !isFinite(+n) || +n < 0) return;
        sum[dow][h] += +n;
        cnt[dow][h]++;
      });
    });
    return {
      avg: sum.map(function (row, d) { return row.map(function (s, h) { return cnt[d][h] ? s / cnt[d][h] : null; }); }),
      days: cnt,
    };
  }

  function onlineAverages(online) { return onlineGrid(online).avg; }

  // How many of the 7 x 24 day-hours carry a number; 0 when Meta sent none. grid: onlineGrid().
  function onlineFilled(grid) {
    return grid.avg.reduce(function (a, row) { return a + row.filter(function (v) { return v != null; }).length; }, 0);
  }

  // True when at least one day-hour comes from ONLINE_PEAK_MIN_DAYS or more days, so the grid can
  // give a best time at all. grid: onlineGrid().
  function onlineEnoughDays(grid) {
    return grid.days.some(function (row) { return row.some(function (n) { return n >= ONLINE_PEAK_MIN_DAYS; }); });
  }

  // The followers-online peak {dow, hr, v} among hours with ONLINE_PEAK_MIN_DAYS or more days, or
  // null. grid (optional): onlineGrid(online), when the caller already has it.
  function onlinePeak(online, grid) {
    var g = grid || onlineGrid(online);
    var best = null;
    g.avg.forEach(function (row, dow) {
      row.forEach(function (v, hr) {
        if (v != null && v > 0 && g.days[dow][hr] >= ONLINE_PEAK_MIN_DAYS && (!best || v > best.v)) best = { dow: dow, hr: hr, v: v };
      });
    });
    return best;
  }

  var BEST_SLOT_MIN_N = 3;

  // The one "best time" rule (Results, script, plan, weekly report): the day + hour where her posts
  // reached the most people on average, only with BEST_SLOT_MIN_N or more posts in it; otherwise
  // the followers-online peak; otherwise null.
  // posts: settled posts of the period. -> {dayKey, dow, hr, time: 'HH:00', source: 'posts'|'online', avg, n}
  function bestTime(posts, online) {
    var best = null;
    slotStats(posts || []).forEach(function (row, d) {
      row.forEach(function (c, h) {
        if (c.n >= BEST_SLOT_MIN_N && (!best || c.sum / c.n > best.avg)) best = { dow: d, hr: h, avg: c.sum / c.n, n: c.n, source: 'posts' };
      });
    });
    if (!best) {
      var peak = onlinePeak(online);
      if (peak) best = { dow: peak.dow, hr: peak.hr, avg: null, n: null, source: 'online' };
    }
    if (!best) return null;
    best.dayKey = util.DAY_KEYS[best.dow];
    best.time = (best.hr < 10 ? '0' : '') + best.hr + ':00';
    return best;
  }

  // Her posts with the most saves and shares per 100 people reached (settled, with numbers, the
  // last 90 days), best first, as the Posts list ranks them: [{id, media, rate, per100}].
  // opts: {now, followers, n, T}. Used for the Claude brief's "posts that worked best".
  function topByRate(media, opts) {
    var T = opts.T || THRESHOLDS;
    return eligible(media || [], opts.now, T).map(function (m) {
      return { id: m.id, media: m, rate: rate(m), per100: per100Followers(m, opts.followers) };
    }).sort(function (a, b) { return b.rate - a.rate || b.media.ts - a.media.ts; }).slice(0, opts.n || 3);
  }

  // S13: "Pulling people in" for the selected period: settled posts since opts.since. With fewer
  // than T.pullCount of them, the latest settled posts instead, flagged latest: true.
  function pullingFor(media, opts) {
    var T = opts.T || THRESHOLDS;
    var posts = eligible(media || [], opts.now, T);
    var inPeriod = posts.filter(function (m) { return m.ts >= opts.since; });
    var latest = inPeriod.length < T.pullCount;
    var pool = latest ? posts.slice().sort(function (a, b) { return b.ts - a.ts; }).slice(0, T.pullCount * 3) : inPeriod;
    var base = { rate: util.median(pool.map(rate)), reach: util.median(pool.map(function (m) { return m.reach; })) };
    // from: how many posts the list was drawn from (the note under it names this number).
    return { items: pool.length ? pulling(pool, base, opts.followers, T) : [], latest: latest && pool.length > 0, from: pool.length };
  }

  // opts: {followers, now, T, kit}. kit only names hook types.
  function whatToDo(media, opts) {
    var T = opts.T || THRESHOLDS;
    var now = opts.now;
    var posts = eligible(media, now, T);
    var rates = posts.map(rate);
    var base = { rate: util.median(rates), reach: util.median(posts.map(function (m) { return m.reach; })) };
    var result = { status: 'ok', n: posts.length, baseline: base, keep: [], stop: [], unclear: [], notes: {}, pulling: pulling(posts, base, opts.followers, T) };
    if (posts.length < T.minPosts) {
      result.status = 'too_few';
      result.notes.status = { key: 'home.not_enough_posts', vars: { N: posts.length, MIN: T.minPosts } };
      return result;
    }

    var keep = [];
    var stop = [];
    var maxStopCandidateN = 0;
    DIMENSIONS.forEach(function (dim) {
      var groups = {};
      posts.forEach(function (m, i) {
        var v = valueOf(m, dim);
        if (v == null) return;
        (groups[v] = groups[v] || []).push(i);
      });
      var values = Object.keys(groups);
      values.forEach(function (v) {
        var idx = groups[v];
        var inGroup = {};
        idx.forEach(function (i) { inGroup[i] = true; });
        var groupRates = idx.map(function (i) { return rates[i]; });
        var otherRates = rates.filter(function (r, i) { return !inGroup[i]; });
        var groupRate = util.median(groupRates);
        var lift = base.rate ? groupRate / base.rate : null;
        var belowShare = groupRates.filter(function (r) { return r < base.rate; }).length / idx.length;
        var topI = idx.slice().sort(function (a, b) { return rates[b] - rates[a]; })[0];
        var f = {
          dimension: dim, value: v, n: idx.length, groupRate: groupRate, lift: lift, belowShare: belowShare,
          otherRate: util.median(otherRates), top: { id: posts[topI].id, ts: posts[topI].ts },
        };
        var label = groupLabel(dim, v, opts.kit);
        // M2: "your average" is the one average of these posts (the last 90 days, maxAgeDays): the
        // same number as the saves-and-shares rate for 90 days on Home and Results.
        var vars = { RATE: groupRate, OTHER_RATE: base.rate };
        vars[NAME_VARS[dim]] = label;
        // The kit's hashtag sentence compares with posts that carry fewer tags.
        var canStop = values.length > 1 && (dim !== 'hashtag_count' || v === 'many');
        if (values.length > 1) maxStopCandidateN = Math.max(maxStopCandidateN, f.n);

        if (f.n >= T.keepMinN && lift >= T.keepLift) {
          f.stringKey = KEEP_KEYS[dim]; f.vars = vars; keep.push(f);
        } else if (f.n >= T.stopMinN && lift <= T.stopLift && belowShare >= T.stopBelowShare && canStop) {
          f.stringKey = STOP_KEYS[dim]; f.vars = vars; stop.push(f);
        } else if (f.n < T.keepMinN) {
          var thing = dim === 'hashtag_count' ? { key: 'home.tags_' + v + '_thing' } : label;
          f.stringKey = 'home.unclear_item'; f.vars = { THING: thing, N: f.n }; result.unclear.push(f);
        } else {
          f.stringKey = 'posts.insight_no_difference'; f.vars = {}; result.unclear.push(f);
        }
      });
    });

    result.keep = keep.sort(function (a, b) { return b.lift - a.lift || b.n - a.n; }).slice(0, T.maxKeep);
    result.stop = stop.sort(function (a, b) { return a.lift - b.lift || b.n - a.n; }).slice(0, T.maxStop);
    if (!result.keep.length) result.notes.keep = { key: 'posts.insight_no_difference' };
    var needed = T.stopMinN - maxStopCandidateN;
    if (!result.stop.length) {
      if (needed <= 0) result.notes.stop = { key: 'posts.insight_no_difference' };
      else if (needed === 1) result.notes.stop = { key: 'home.stop_not_enough_one' };
      else result.notes.stop = { key: 'home.stop_not_enough', vars: { N: needed } };
    }
    return result;
  }

  // reachByFollowType: {follower, non_follower} from api.loadReachByFollowType()
  function nonFollowerShare(reachByFollowType) {
    if (!reachByFollowType) return null;
    var f = reachByFollowType.follower;
    var nf = reachByFollowType.non_follower;
    if (typeof f !== 'number' || typeof nf !== 'number') return null;
    return f + nf ? nf / (f + nf) * 100 : null;
  }

  // [weekday 0-6][hour 0-23] -> {n, sum} of reach, local time.
  function slotStats(media) {
    var g = [];
    for (var d = 0; d < 7; d++) { g.push([]); for (var h = 0; h < 24; h++) g[d].push({ n: 0, sum: 0 }); }
    media.forEach(function (m) {
      if (!m.reach) return;
      var dt = new Date(m.ts);
      var c = g[dt.getDay()][dt.getHours()];
      c.n++;
      c.sum += m.reach;
    });
    return g;
  }

  function ownHashtagStats(media) {
    var t = {};
    media.forEach(function (m) {
      if (!m.reach) return;
      m.tags.forEach(function (h) { (t[h] = t[h] || []).push(m.reach); });
    });
    return Object.keys(t).map(function (tag) { return { tag: tag, n: t[tag].length, reach: util.avg(t[tag]) }; })
      .filter(function (x) { return x.n >= 2; })
      .sort(function (a, b) { return b.reach - a.reach; });
  }

  function count(v) { return v == null || v === '' || isNaN(+v) ? null : +v; }

  // Benchmark of another account from business_discovery data. top: the 3 posts with the most likes
  // + comments, each the raw Graph media plus {format, eng, username}; opts.sinceMs keeps only posts
  // from that time on (peers use now - 30 days). Without it every post given counts.
  // Hidden likes (no like_count) are null: left out of averages, never counted as 0.
  function summarizeAccount(acct, media, now, opts) {
    var sinceMs = opts && opts.sinceMs != null ? opts.sinceMs : null;
    var cutoff = now - 30 * util.DAY_MS;
    var recent = media.filter(function (m) { return util.parseTime(m.timestamp) >= cutoff; });
    var likes = recent.map(function (m) { return count(m.like_count); }).filter(function (x) { return x != null; });
    var comments = recent.map(function (m) { return count(m.comments_count); }).filter(function (x) { return x != null; });
    var f = count(acct.followers_count);
    var avgLikes = util.avg(likes);
    var avgComments = util.avg(comments);
    var perPost = avgLikes != null && avgComments != null ? avgLikes + avgComments : null;
    var mix = {};
    recent.forEach(function (m) { var t = util.formatOf(m); mix[t] = (mix[t] || 0) + 1; });
    var top = media.filter(function (m) { return sinceMs == null || util.parseTime(m.timestamp) >= sinceMs; }).map(function (m) {
      var l = count(m.like_count);
      var c = count(m.comments_count);
      return Object.assign({}, m, { caption: m.caption || '', format: util.formatOf(m), eng: l != null && c != null ? l + c : null, username: acct.username });
    }).sort(function (a, b) {
      if (a.eng == null || b.eng == null) return (a.eng == null) - (b.eng == null) || (count(b.comments_count) || 0) - (count(a.comments_count) || 0);
      return b.eng - a.eng;
    }).slice(0, 3);
    return {
      username: acct.username, name: acct.name, followers: f, following: acct.follows_count, mediaCount: acct.media_count,
      posts30: recent.length, perWeek: recent.length / (30 / 7), avgLikes: avgLikes, avgComments: avgComments,
      er: f && perPost != null ? perPost / f : null, mix: mix, top: top, likesHidden: recent.length > 0 && likes.length === 0,
    };
  }

  return {
    THRESHOLDS: THRESHOLDS, pillarClassifier: pillarClassifier, normalize: normalize, rate: rate,
    per100Followers: per100Followers, periodRates: periodRates, slotOf: slotOf, whatToDo: whatToDo, pullingFor: pullingFor, nonFollowerShare: nonFollowerShare,
    slotStats: slotStats, ownHashtagStats: ownHashtagStats, summarizeAccount: summarizeAccount, topByRate: topByRate,
    onlineGrid: onlineGrid, onlineAverages: onlineAverages, onlineFilled: onlineFilled, onlineEnoughDays: onlineEnoughDays, onlinePeak: onlinePeak, ONLINE_PEAK_MIN_DAYS: ONLINE_PEAK_MIN_DAYS, bestTime: bestTime, BEST_SLOT_MIN_N: BEST_SLOT_MIN_N,
  };
});

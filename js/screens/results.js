// Results (#/results), segment "¿Cómo vamos?": KPIs and charts whose titles are questions.
// docs/design/SPEC.md section 9.1. Chart builders are shared with posts.js and report.js
// through OPS.screens.results.charts / .shared.
(function (OPS) {
  'use strict';

  var HOUR_MS = 3600000;
  var TYPE_KEYS = { reel: 'common.type_reel', carousel: 'common.type_carousel', post: 'common.type_image', story: 'common.type_story' };
  // Monday first, as the rest of the app shows weeks.
  var WEEK = [1, 2, 3, 4, 5, 6, 0];
  var SMALL_SAMPLE = 5;

  // UI state that has to survive the shell's full re-render on every data section.
  var state;
  function fresh() { return { open: {}, moreKpis: false, moreTags: false, onlineDay: null }; }
  state = fresh();

  // Mode change, account change or erase.
  function reset() { state = fresh(); }

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  // A daily series (api.insightsSeries) as calendar days, oldest first: one point per local day of
  // the period asked for (from / to, ms; default the series' own s.from / s.to), {t: the day's start
  // (ms), v}. A day Meta sent no number for, or never sent, stays in the series as null: drawn
  // dashed, never as 0, so the chart never claims a shorter span is the period. A value dated
  // outside the period is ignored (Instagram dates its days at Pacific-time day ends, so the first
  // value can be the day before the period: it changes nothing).
  // The edges are not gaps: Instagram publishes a day late and its day ends are not hers, so up to
  // EDGE_START days with no number at the very start and up to EDGE_END at the very end are simply
  // not drawn (the series ends at the last day Instagram has published). More than that is kept,
  // dashed. A series saved before the span was kept (no from / to) runs from its first to its last
  // day (spanKnown(s) is false: no summary sentence, no trend line until a fresh load).
  var MAX_DAYS = 400;
  var HALF_DAY = 12 * 3600e3;
  var EDGE_START = 1;
  var EDGE_END = 2;
  function calendarDays(s, from, to) {
    var byDay = {};
    var first = Infinity;
    var last = -Infinity;
    var start = isNum(from) ? from : s && isNum(s.from) ? s.from : null;
    var end = isNum(to) ? to : s && isNum(s.to) ? s.to : null;
    // The start rounds to the nearest day: util.windows counts the period in 24-hour steps, so
    // across a clock change it starts an hour before or after midnight (never a day of its own).
    var lo = start != null ? dayStart(start + HALF_DAY) : -Infinity;
    var hi = end != null ? dayStart(end) : Infinity;
    ((s && s.values) || []).forEach(function (p) {
      var t = OPS.util.parseTime(p.t);
      if (!isFinite(t)) return;
      var d = dayStart(t);
      if (d < lo || d > hi) return;
      byDay[d] = isNum(p.v) ? p.v : isNum(byDay[d]) ? byDay[d] : null;
      first = Math.min(first, d);
      last = Math.max(last, d);
    });
    var known = start != null && end != null;
    if (known) { first = lo; last = hi; }
    var out = [];
    for (var d = first; d <= last && out.length < MAX_DAYS; d = dayStart(d, 1)) out.push({ t: d, v: isNum(byDay[d]) ? byDay[d] : null });
    return known ? trimEdges(out) : out;
  }

  // The days without a number at each end, when they are few enough to be Instagram's edges.
  function trimEdges(days) {
    var lead = 0;
    while (lead < days.length && days[lead].v == null) lead += 1;
    var trail = 0;
    while (trail < days.length - lead && days[days.length - 1 - trail].v == null) trail += 1;
    if (lead === days.length) return days;
    return days.slice(lead <= EDGE_START ? lead : 0, trail <= EDGE_END ? days.length - trail : days.length);
  }

  // Whether a series knows the period it was asked for (a series saved before from / to were kept
  // does not): only then may a sentence or a trend line speak for the period.
  function spanKnown(s) { return !!s && isNum(s.from) && isNum(s.to); }

  // The drawn days do not cover the whole period asked for (Instagram's edges were left out):
  // {from, to} (the first and last day drawn) and `unpublished` (the days after the last one drawn,
  // up to the period's end: Instagram has not published them yet). null when they cover it all, or
  // when the period is not known.
  function drawnSpan(s, days) {
    if (!spanKnown(s) || !days || !days.length) return null;
    var lo = dayStart(s.from + HALF_DAY);
    var hi = dayStart(s.to);
    var first = days[0].t;
    var last = days[days.length - 1].t;
    if (first <= lo && last >= hi) return null;
    var unpublished = [];
    for (var d = dayStart(last, 1); d <= hi; d = dayStart(d, 1)) unpublished.push(d);
    return { from: first, to: last, unpublished: unpublished };
  }

  var SPAN_DATE = { day: 'numeric', month: 'long' };
  function spanVars(ctx, span, vars) {
    return Object.assign({ FROM: ctx.date(span.from, SPAN_DATE), TO: ctx.date(span.to, SPAN_DATE) }, vars);
  }

  // Under a day chart: the days at the end Instagram has not published yet (one, or two).
  function unpublishedNote(ctx, span) {
    var u = span ? span.unpublished : [];
    if (!u.length) return null;
    var text = u.length === 1
      ? ctx.t('results.unpublished_day', { DATE: ctx.date(u[0], SPAN_DATE) })
      : ctx.t('results.unpublished_days', { FROM: ctx.date(u[0], SPAN_DATE), TO: ctx.date(u[u.length - 1], SPAN_DATE) });
    return ctx.ui.h('p', { class: 'chart-note', testid: 'series-unpublished' }, text);
  }

  // The days of a series that have a number.
  function withNumbers(days) { return days.filter(function (p) { return isNum(p.v); }); }

  // ---------- shared helpers ----------

  function typeLabel(ctx, format) { return ctx.t(TYPE_KEYS[format] || 'common.type_image'); }

  function dayKey(dow) { return OPS.util.DAY_KEYS[dow]; }

  function hourDate(h) { return new Date(2020, 0, 6, h, 0, 0); }

  function timeLabel(ctx, h) { return ctx.time(h); }

  function pct(cur, prev) { return cur == null || prev == null || !(prev > 0) ? null : (cur - prev) / prev * 100; }

  // KPI change line: an arrow and a word, never colour alone (SPEC 4.9). One rule for Home, Results
  // and the weekly report. prevError: the previous period failed to load (api.loadTotals), which
  // is said as such, never as "no previous period". A previous value of 0 or below has no
  // percentage, and says that (there was a previous period).
  function change(ctx, cur, prev, prevError) {
    if (prevError) return { dir: 'none', text: ctx.t('results.change_prev_failed') };
    if (cur != null && prev != null && !(prev > 0)) return { dir: 'none', text: ctx.t('results.change_no_pct') };
    var p = pct(cur, prev);
    if (p == null) return { dir: 'none', text: ctx.t('results.change_none') };
    if (Math.abs(p) < 0.5) return { dir: 'equal', text: ctx.t('results.change_equal') };
    var vars = { PCT: ctx.number(Math.round(Math.abs(p))) + '%' };
    return p > 0 ? { dir: 'up', text: ctx.t('results.change_up', vars) } : { dir: 'down', text: ctx.t('results.change_down', vars) };
  }

  // S4: a format is named best only with 5+ posts and a 25% lift over the others.
  function formatVerdict(stats, posts) {
    var T = OPS.analysis.THRESHOLDS;
    var rated = stats.filter(function (s) { return s.rate != null; }).sort(function (a, b) { return b.rate - a.rate; });
    if (rated.length < 2) return null;
    var best = rated[0];
    var otherRate = OPS.util.median(posts.filter(function (m) { return m.format !== best.format; }).map(OPS.analysis.rate).filter(function (x) { return x != null; }));
    var clear = best.n >= T.keepMinN && otherRate > 0 && best.rate / otherRate >= T.keepLift;
    return { clear: clear, format: best.format, rate: best.rate, otherRate: otherRate };
  }

  function onlineSowhat(ctx, best) {
    return best ? ctx.t('results.sowhat_online', { DAY: { key: 'create.plan_days.' + dayKey(best.dow) }, TIME: timeLabel(ctx, best.hr) }) : null;
  }

  function isSettled(m, now) { return now - m.ts >= OPS.analysis.THRESHOLDS.minAgeHours * HOUR_MS; }

  // The best time to post (analysis.bestTime) from the settled posts of the selected period and
  // the followers-online data: what this screen claims, and what Create, Plan and the weekly
  // report use (N2). -> {dayKey, time, source, ...} or null. Followers-online data kept from before
  // a failed reload is not used (the screens say the load failed instead: onlineFailed).
  function bestTime(ctx, now) {
    var sec = ctx.section('online');
    return OPS.analysis.bestTime(periodPosts(ctx, now) || [], sec && sec.status !== 'error' ? sec.data : null);
  }

  // The followers-online load failed: with no best time from her posts, the screens say this
  // instead of "no data yet" (script.bestTimeText).
  function onlineFailed(ctx) {
    var sec = ctx.section('online');
    return !!(sec && sec.status === 'error');
  }

  // Why bestTime(ctx, now) is null, when the reason is not simply "no data yet": 'online_failed'
  // (the followers-online load failed) or 'online_thin' (followers-online numbers came, but no hour
  // has them from analysis.ONLINE_PEAK_MIN_DAYS days yet). null when there is a best time.
  function noBestTimeReason(ctx, now) {
    if (bestTime(ctx, now)) return null;
    if (onlineFailed(ctx)) return 'online_failed';
    var sec = ctx.section('online');
    var grid = OPS.analysis.onlineGrid(sec ? sec.data : null);
    return OPS.analysis.onlineFilled(grid) && !OPS.analysis.onlineEnoughDays(grid) ? 'online_thin' : null;
  }

  // Why a KPI tile has no number (ui.kpiCard reason): the section that carries it failed to load;
  // net followers below 100 followers (docs/META-FACTS.md row 3: Meta rejects the metric then too,
  // so this comes before "rejected"); Meta rejected the metric; else Instagram simply sent none.
  // o: {section, metric}
  function missingReason(ctx, o) {
    var sec = o.section ? ctx.section(o.section) : null;
    if (sec && sec.status === 'error' && sec.data == null) return ctx.t('common.not_loaded_reason');
    var fol = (ctx.data('profile') || {}).followers_count;
    if (o.metric === 'follows_and_unfollows' && typeof fol === 'number' && fol < 100) return ctx.t('common.under_100_reason');
    var totals = ctx.data('totals');
    if (o.metric && totals && (totals.dropped || []).indexOf(o.metric) >= 0) return ctx.t('common.metric_gone_reason');
    return ctx.t('common.not_available_reason');
  }

  // Settled posts with numbers, inside the selected period.
  function periodPosts(ctx, now) {
    var a = ctx.analysis;
    if (!a) return null;
    return periodOf(ctx, a.list, now);
  }

  function periodStart(ctx, now) { return now - ctx.range * OPS.util.DAY_MS; }

  // The posts every period figure on this screen and Home is computed from (formats, hashtags,
  // best times, the per-post rate): settled, with people reached, inside the selected period.
  function periodOf(ctx, list, now) {
    var since = periodStart(ctx, now);
    return list.filter(function (m) { return m.reach > 0 && m.ts >= since && isSettled(m, now); });
  }

  // ---------- drill-down: the posts behind a number (SPEC-v1.1 4; ui.drill in js/drill.js) ----------

  // The numbers an entry can show, in their default order (ui.drill puts the sorted one first and
  // shows four); the sort options; the words for the summary sentence.
  var NUMBERS = [
    { key: 'reach', label: 'posts.col_reach' },
    { key: 'rate', label: 'tile.label_rate_short', decimals: 1 },
    { key: 'likes', label: 'posts.col_likes' },
    { key: 'comments', label: 'posts.col_comments' },
    { key: 'saves', label: 'posts.col_saves' },
    { key: 'shares', label: 'posts.col_shares' },
    { key: 'per100', label: 'drill.num_per100' },
  ];
  var SORTS = ['rate', 'reach', 'saves', 'shares', 'comments', 'likes', 'date'];
  // The sort control's options: short enough that the selected one is never cut in a 375 px sheet
  // or a 400 px panel, in either language.
  var SORT_LABELS = {
    rate: 'drill.sort_rate', reach: 'posts.col_reach', saves: 'posts.col_saves', shares: 'posts.col_shares',
    comments: 'posts.col_comments', likes: 'posts.col_likes', date: 'posts.col_date', per100: 'drill.sort_per100',
  };
  var UNITS = {
    reach: 'drill.unit_reach', rate: 'drill.unit_rate', saves: 'drill.unit_saves', shares: 'drill.unit_shares',
    comments: 'drill.unit_comments', likes: 'drill.unit_likes',
  };
  var DECIMALS = { rate: 1 };

  // One post's number for a sort key; null when Instagram sent none (shown as "Not available").
  function metricOf(m, key, followers) {
    if (key === 'rate') return OPS.analysis.rate(m);
    if (key === 'per100') return OPS.analysis.per100Followers(m, followers);
    if (key === 'date') return m.ts;
    return isNum(m[key]) ? m[key] : null;
  }

  // Settled posts published in [from, to), whatever numbers they carry; and how many posts in that
  // window are still under 48 h (never listed: drill.not_settled says they exist).
  function settledIn(list, from, to, now) { return list.filter(function (m) { return m.ts >= from && m.ts < to && isSettled(m, now); }); }
  function freshIn(list, from, to, now) { return list.filter(function (m) { return m.ts >= from && m.ts < to && !isSettled(m, now); }).length; }

  // The start of the local day of t (ms), and of the day after tEnd.
  function dayStart(t, plus) {
    var d = new Date(OPS.util.parseTime(t));
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (plus || 0)).getTime();
  }

  function stat(kind, values) {
    var v = values.filter(isNum);
    return kind === 'avg' ? OPS.util.avg(v) : OPS.util.median(v);
  }

  // A drill-down entry for one of her posts (ui.drill item).
  function postItem(ctx, m, raw, followers, note) {
    var caption = (m.caption || '').split('\n')[0];
    var type = typeLabel(ctx, m.format);
    var values = { date: m.ts };
    NUMBERS.forEach(function (n) { values[n.key] = metricOf(m, n.key, followers); });
    var q = 'format=' + encodeURIComponent(m.format) + (m.pillar ? '&pillar=' + encodeURIComponent(m.pillar) : '') + '&basis=' + encodeURIComponent(m.id);
    return {
      id: m.id, thumbUrl: raw.thumbnail_url || raw.media_url, alt: caption.slice(0, 80) || type, type: type,
      date: ctx.date(m.ts, { day: 'numeric', month: 'short' }), caption: caption, note: note || null, values: values,
      numbers: NUMBERS.map(function (n) { return { key: n.key, label: ctx.t(n.label), decimals: n.decimals }; }),
      // The same address "Use as inspiration" used: Create's ideas with her post as the basis.
      make: '#/create/ideas?' + q, permalink: m.permalink,
    };
  }

  // Opens the drill-down over her own posts. spec: {key, title() (read again on every refresh, so
  // a language switch re-words it), range(list, now) (the meta line's first part; default the
  // selected period), pick(list, now) -> the posts (the same filter as the number that opened it),
  // fresh(list, now) -> how many posts under 48 h that filter holds, sort, sorts (keys; default
  // SORTS), metric + stat ('median' | 'avg': the summary uses the figure's own statistic), note
  // (key), notes(list, now) -> [text] (more lines that depend on the list), noSummary (a tile's
  // panel: its set compared with itself says nothing), noSmall (no "fewer than 5" line), empty() ->
  // {text, action: {label, href}}, lead (post id kept first), noteOf(m) (a line under one entry)}
  function openPostsDrill(ctx, spec, opener) {
    return ctx.ui.drill({ key: spec.key, opener: opener, content: function () { return postsContent(ctx, spec); } });
  }

  // The posts behind a summary's "your account's typical post": settled, with people reached, from
  // the last 90 days, as Home's Keep and Stop.
  function typicalBase(list, now) {
    var T = OPS.analysis.THRESHOLDS;
    return list.filter(function (m) { return m.reach > 0 && isSettled(m, now) && now - m.ts <= T.maxAgeDays * OPS.util.DAY_MS; });
  }

  // "A typical post here got X. Your account's typical post got Y." Both sides take only posts with
  // people reached, so the two numbers are drawn from the same kind of post. null with fewer than 2.
  function summaryOf(ctx, spec, posts, base, followers) {
    var metric = spec.metric || spec.sort;
    if (spec.noSummary || !UNITS[metric]) return null;
    var values = function (list) { return list.filter(function (m) { return m.reach > 0; }).map(function (m) { return metricOf(m, metric, followers); }).filter(isNum); };
    var valued = values(posts);
    if (valued.length < 2) return null;
    var v = stat(spec.stat, valued);
    var b = stat(spec.stat, values(base));
    var d = DECIMALS[metric] || 0;
    return v != null && b != null ? ctx.t('drill.summary', { VALUE: ctx.number(v, d), METRIC: { key: UNITS[metric] }, BASE: ctx.number(b, d) }) : null;
  }

  // The saved numbers on screen are from an earlier load, or a reload is running: when they are from.
  function loadNote(ctx, media) {
    if (!media || media.data == null || !media.at) return null;
    if (media.status === 'loading') return ctx.updatedText(media.at) + ' · ' + ctx.t('app.refreshing');
    return media.cached ? ctx.t('app.updated_ago', { TIME: ctx.agoRef(media.at) }) : null;
  }

  function capital(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  function postsContent(ctx, spec) {
    var title = spec.title();
    var a = ctx.analysis;
    var media = ctx.section('media');
    if (!a) {
      if (media.status === 'error') return { title: title, error: { error: media.error, onRetry: function () { ctx.actions.refresh(); } } };
      return { title: title, loading: true };
    }
    var now = Date.now();
    var posts = spec.pick(a.list, now);
    var fresh = spec.fresh ? spec.fresh(a.list, now) : 0;
    var rawById = {};
    ((ctx.data('media') || {}).media || []).forEach(function (r) { rawById[r.id] = r; });
    var followers = (ctx.data('profile') || {}).followers_count;
    var items = posts.map(function (m) { return postItem(ctx, m, rawById[m.id] || {}, followers, spec.noteOf ? spec.noteOf(m) : null); });
    var base = typicalBase(a.list, now);
    var summary = summaryOf(ctx, spec, posts, base, followers);
    // The post limit cut the list short: the typical post is from fewer posts than 90 days hold.
    var cut = summary && media.data && media.data.complete === false && base.length
      ? ctx.tn('results.based_on_posts', base.length, { N: base.length, DATE: ctx.date(base.reduce(function (x, m) { return Math.min(x, m.ts); }, Infinity), { day: 'numeric', month: 'long' }) })
      : null;
    var notes = [
      ctx.offline ? ctx.t('app.offline_banner') : loadNote(ctx, media),
      media.status === 'error' ? ctx.errorText(media.error.key, media.error.vars) : null,
      spec.note ? ctx.t(spec.note) : null,
    ].concat(spec.notes ? spec.notes(a.list, now) : [], [
      cut,
      fresh ? ctx.t('drill.not_settled') : null,
      !spec.noSmall && posts.length && posts.length < SMALL_SAMPLE ? ctx.t('posts.small_sample') : null,
    ]);
    var empty = null;
    if (!posts.length && !fresh) empty = spec.empty ? spec.empty() : { text: ctx.t('drill.empty_generic') };
    // "Last 28 days · 14 posts", and how many more are still being counted (the tooltip says so too).
    var meta = ctx.tn('drill.meta', posts.length, { RANGE: spec.range ? spec.range(a.list, now) : { key: 'app.range_' + ctx.range }, N: posts.length });
    if (fresh) meta += ' · ' + ctx.tn('tip.posts_counting', fresh, { N: fresh });
    return {
      title: title, meta: capital(meta),
      summary: summary, notes: notes, items: items, empty: empty, lead: spec.lead || null, sort: spec.sort,
      sortOptions: (spec.sorts || SORTS).map(function (k) { return { value: k, label: ctx.t(SORT_LABELS[k]) }; }),
    };
  }

  // Number tiles (Home and Results). id: followers | net | reach | rate | views | saves | shares |
  // comments | taps | engaged; labelKey: the tile's label. -> ui.kpiCard drill {key, onOpen}.
  // Followers and reach are whole-account numbers, never a sum of posts: the panel lists the
  // settled posts of the period and says so (drill.note_followers; drill.note_account). The per-post
  // rate lists exactly the posts its median is taken from (analysis.periodRates). Each tile's list
  // is ordered by its own number where a post has one (views, link taps and accounts engaged have
  // no per-post number: people reached). No summary: the tile's posts are the period's posts, so
  // "a typical post here" against "your typical post" would compare the set with itself.
  var KPI_SORT = { reach: 'reach', rate: 'rate', saves: 'saves', shares: 'shares', comments: 'comments', followers: 'reach', net: 'reach' };
  function kpiDrill(ctx, id, labelKey) {
    var key = 'kpi-' + id;
    var follow = id === 'followers' || id === 'net';
    var sort = KPI_SORT[id] || 'reach';
    return {
      key: key,
      onOpen: function (opener) {
        openPostsDrill(ctx, {
          key: key, sort: sort, noSummary: true,
          note: follow ? 'drill.note_followers' : id === 'rate' ? null : 'drill.note_account',
          title: function () { return ctx.t('drill.title_kpi', { METRIC: { key: labelKey } }); },
          pick: function (list, now) {
            var posts = periodOf(ctx, list, now);
            return id === 'rate' ? posts.filter(function (m) { return OPS.analysis.rate(m) != null; }) : posts;
          },
          fresh: function (list, now) { return freshIn(list, periodStart(ctx, now), Infinity, now); },
        }, opener);
      },
    };
  }

  function formatDrill(ctx, format, opener) {
    openPostsDrill(ctx, {
      key: 'format:' + format, sort: 'rate', stat: 'median',
      title: function () { return ctx.t('drill.title_format', { FORMAT: { key: 'create.formats.' + format + '.label' } }); },
      pick: function (list, now) { return periodOf(ctx, list, now).filter(function (m) { return m.format === format; }); },
      fresh: function (list, now) { return freshWhere(ctx, list, now, function (m) { return m.format === format; }); },
    }, opener);
  }

  function hashtagDrill(ctx, tag, opener) {
    var has = function (m) { return m.tags.indexOf(tag) >= 0; };
    openPostsDrill(ctx, {
      key: 'hashtag:' + tag, sort: 'reach', stat: 'avg',
      title: function () { return ctx.t('drill.title_hashtag', { HASHTAG: tag }); },
      pick: function (list, now) { return periodOf(ctx, list, now).filter(has); },
      fresh: function (list, now) { return freshWhere(ctx, list, now, has); },
    }, opener);
  }

  // How many posts under 48 h in the selected period pass test.
  function freshWhere(ctx, list, now, test) {
    var since = periodStart(ctx, now);
    return list.filter(function (m) { return m.ts >= since && !isSettled(m, now) && test(m); }).length;
  }

  function slotTitle(ctx, dow, hr) {
    return ctx.t('drill.title_slot', { DAY: { key: 'create.plan_days.' + dayKey(dow) }, TIME: timeLabel(ctx, hr) });
  }

  // Posts published at a weekday and hour (local time), or within `around` hours of it. The week
  // is a circle: one hour either side of 23:00 is 22:00 and the next day's 00:00, and of 00:00 the
  // day before's 23:00.
  var WEEK_HOURS = 7 * 24;
  function atSlot(dow, hr, around) {
    var at = dow * 24 + hr;
    return function (m) {
      var d = new Date(m.ts);
      var diff = Math.abs(d.getDay() * 24 + d.getHours() - at);
      return Math.min(diff, WEEK_HOURS - diff) <= (around || 0);
    };
  }

  // Best days and hours: the posts published that weekday and hour (local time), as slotStats.
  // key: the opener's own key (the top-3 row and the heat cell each have their prefix).
  function slotDrill(ctx, key, dow, hr, opener) {
    var test = atSlot(dow, hr, 0);
    openPostsDrill(ctx, {
      key: key, sort: 'reach', stat: 'avg',
      title: function () { return slotTitle(ctx, dow, hr); },
      pick: function (list, now) { return periodOf(ctx, list, now).filter(test); },
      fresh: function (list, now) { return freshWhere(ctx, list, now, test); },
      empty: function () { return { text: ctx.t('drill.empty_slot') }; },
    }, opener);
  }

  // Followers online at a weekday and hour: her settled posts of the period published that weekday
  // within one hour either side; none yet: the way to plan one.
  function onlinePosts(ctx, list, now, dow, hr) {
    return settledIn(list, periodStart(ctx, now), Infinity, now).filter(atSlot(dow, hr, 1));
  }

  function onlineDrill(ctx, key, dow, hr, opener) {
    var test = atSlot(dow, hr, 1);
    openPostsDrill(ctx, {
      key: key, sort: 'reach', stat: 'avg',
      // The number of followers online is the whole account's, not these posts'.
      note: 'drill.note_online',
      title: function () { return slotTitle(ctx, dow, hr); },
      pick: function (list, now) { return onlinePosts(ctx, list, now, dow, hr); },
      fresh: function (list, now) { return freshWhere(ctx, list, now, test); },
      empty: function () { return { text: ctx.t('drill.empty_slot'), action: planSlot(ctx, dow, hr) }; },
    }, opener);
  }

  // "Plan a post for <day> at <time>": the action of an hour with no posts. In the tooltip, under
  // that day and hour as its title, it is "Plan a post at this time" (tipLabel).
  function planSlot(ctx, dow, hr) {
    return {
      label: ctx.t('drill.btn_plan_slot', { DAY: { key: 'create.plan_days.' + dayKey(dow) }, TIME: timeLabel(ctx, hr) }),
      tipLabel: ctx.t('drill.btn_plan_here'), href: '#/plan',
    };
  }

  // A day (or, for 90 days, a week) of the reach bars or the new-followers bars: the posts published
  // in it. from / to: local day starts. key: the bar's own key (each chart has its own prefix).
  // emptyDay: the empty text of a day with no posts (the reach bars and the followers bars differ).
  function dayDrill(ctx, key, from, to, weekly, label, opener, emptyDay) {
    openPostsDrill(ctx, {
      key: key, sort: 'reach', stat: 'median', noSmall: true, noSummary: true,
      title: function () { return ctx.t('drill.title_day', { DATE: label() }); },
      range: label,
      // The bar is a whole-account number for that day or week, not the sum of these posts.
      note: weekly ? 'drill.note_week' : 'drill.note_day',
      pick: function (list, now) { return settledIn(list, from, to, now); },
      fresh: function (list, now) { return freshIn(list, from, to, now); },
      empty: function () { return { text: ctx.t(emptyDay || 'drill.empty_day') }; },
    }, opener);
  }

  // "N posts that day" (or "N posts" for a week), counting the settled posts the panel lists, then
  // how many more are still being counted (under 48 h), so the tooltip and the panel agree.
  function postsLine(ctx, settled, fresh, weekly) {
    var parts = [];
    if (settled || !fresh) parts.push(weekly ? ctx.number(settled) + ' ' + ctx.t(settled === 1 ? 'common.unit_post' : 'common.unit_posts') : ctx.tn('tip.posts_that_day', settled, { N: settled }));
    if (fresh) parts.push(ctx.tn('tip.posts_counting', fresh, { N: fresh }));
    return parts.join(' · ');
  }

  // The tooltip of a day (or week) bar and what it opens. bar: bucket() bar; prefix: the chart's
  // key prefix ('reach-day', 'followers-day'); valueText(n): the bar's number in words. A bar with
  // no number says "Not available" and why; a last week shorter than 7 days says how many days it
  // holds. o: {weekly (the bars are weeks), emptyDay (dayDrill)}.
  function dayInfo(ctx, bar, prefix, valueText, o) {
    o = o || {};
    var from = dayStart(bar.t);
    var to = dayStart(bar.tEnd, 1);
    var weekly = o.weekly != null ? !!o.weekly : dayStart(bar.tEnd) !== from;
    var short = { day: 'numeric', month: 'short' };
    var title = weekly ? ctx.date(from, short) + ' – ' + ctx.date(bar.tEnd, short) : ctx.date(bar.t, { weekday: 'short', day: 'numeric', month: 'short' });
    var long = function () { return weekly ? ctx.date(from, short) + ' – ' + ctx.date(bar.tEnd, short) : ctx.date(bar.t, { weekday: 'long', day: 'numeric', month: 'long' }); };
    var a = ctx.analysis;
    var now = Date.now();
    var count = a ? settledIn(a.list, from, to, now).length : null;
    var why = bar.value == null ? ctx.t(weekly ? 'results.week_days_missing' : 'common.not_available_reason') : null;
    var posts = a ? postsLine(ctx, count, freshIn(a.list, from, to, now), weekly) : null;
    var partial = weekly && bar.short ? ctx.tn('results.partial_week', bar.days, { N: bar.days }) : null;
    var key = prefix + ':' + from;
    return {
      title: title, key: key, count: count,
      value: bar.value == null ? ctx.t('common.not_available') : valueText(bar.value),
      sample: [partial, why, posts].filter(Boolean).join(' ') || null,
      open: function (opener) { dayDrill(ctx, key, from, to, weekly, long, opener, o.emptyDay); },
    };
  }

  // Segmented control shared by Results and Posts (SPEC 4.3: tabs that switch panels).
  function segment(ctx, active) {
    return ctx.ui.segmented({
      label: ctx.t('nav.results'), value: active, testid: 'results-segment',
      options: [
        { value: 'results', label: ctx.t('results.title'), controls: active === 'results' ? 'results-panel' : null },
        { value: 'posts', label: ctx.t('nav.posts'), controls: active === 'posts' ? 'results-panel' : null },
      ],
      onChange: function (v) { ctx.go(v === 'posts' ? '#/results/posts' : '#/results'); },
    });
  }

  function notConnected(ctx) {
    var ui = ctx.ui;
    return ui.card({
      title: ctx.t('home.not_connected_title'), headId: 'results-nc', testid: 'not-connected',
      body: [ui.h('p', null, ctx.t('home.not_connected_text'))],
      footer: [
        ui.linkButton({ href: '#/start', label: ctx.t('connect.btn_connect'), variant: 'primary' }),
        ui.button({ label: ctx.t('connect.btn_demo'), variant: 'secondary', onClick: function () { ctx.actions.enterDemo(); } }),
      ],
    });
  }

  // Loading / error / content for one data section. Old data stays under the error block.
  // The section's status says whether it is still loading, never its data: a section that finished
  // with no data (demographics below 100 followers: not asked at all) draws its empty state (draw
  // gets null), never a skeleton that would never go.
  function bySection(ctx, name, draw, loadingKey) {
    var ui = ctx.ui;
    var sec = ctx.section(name);
    var retry = function () { ctx.actions.refresh(); };
    if (sec.data == null) {
      if (sec.status === 'error') return [ui.errorBlock({ error: sec.error, onRetry: retry })];
      if (sec.status === 'ok') return draw(null);
      return [ui.loadingBlock({ text: ctx.t(loadingKey || 'app.loading_instagram'), lines: 4 })];
    }
    return [sec.status === 'error' ? ui.errorBlock({ error: sec.error, onRetry: retry }) : null].concat(draw(sec.data));
  }

  // ---------- chart builders (DOM; colours only from tokens in results.css) ----------

  function axisLabels(labels) {
    var h = OPS.ui.h;
    return h('div', { class: 'chart-x', 'aria-hidden': 'true' }, labels.map(function (l) { return h('span', null, l); }));
  }

  // Chart marks (SPEC-v1.1 3.3, 3.4; ui.chartMarks): o.label is the chart's question and o.info(i)
  // the tooltip of mark i. Without o.info the chart stays a picture (aria-hidden) beside its
  // visually hidden list.
  function live(o) { return !!(o && o.info); }

  // Vertical bars. bars: [{label, value, top (bool)}]; the highest bar carries its value. A value of
  // null (Meta sent no number) is drawn as a dashed outline, never as a zero bar.
  // o: {highlight (navy only for top bars), valueOnBest, labelEvery, cls, label, info(i): each
  // column is a mark}
  function barChart(ctx, bars, o) {
    var h = ctx.ui.h;
    o = o || {};
    var max = Math.max.apply(null, bars.map(function (b) { return b.value == null ? 0 : b.value; }).concat([1]));
    var best = bars.reduce(function (bi, b, i) { return b.value != null && (bars[bi].value == null || b.value > bars[bi].value) ? i : bi; }, 0);
    var cols = bars.map(function (b, i) {
      if (b.value == null) return h('span', { class: 'bar-col' }, h('span', { class: 'bar bar-none' }));
      var bar = h('span', { class: ['bar', o.highlight ? (b.top ? 'bar-top' : 'bar-rest') : 'bar-top', b.faint && 'bar-faint'] });
      bar.style.height = Math.max(1, b.value / max * 100) + '%';
      return h('span', { class: 'bar-col' }, i === best && o.valueOnBest !== false ? h('span', { class: 'bar-value' }, ctx.number(b.value)) : null, bar);
    });
    // labelEvery: one label under every n-th bar, aligned with it (hours); else first / middle / last.
    var axis = o.labelEvery
      ? h('div', { class: 'chart-x chart-x-cols', 'aria-hidden': 'true' }, bars.map(function (b, i) { return h('span', null, i % o.labelEvery ? '' : b.label); }))
      : axisLabels(bars.length > 2
        ? [bars[0].label, bars[Math.floor((bars.length - 1) / 2)].label, bars[bars.length - 1].label]
        : bars.map(function (b) { return b.label; }));
    var area = h('div', { class: 'chart-plot bars' }, cols);
    if (live(o)) {
      ctx.ui.chartMarks(area, {
        label: o.label, marks: cols, info: o.info, start: o.start,
        anchor: function (i) { return cols[i].querySelector('.bar') || cols[i]; },
      });
    }
    return h('div', { class: ['chart', 'chart-bars', o.cls], 'aria-hidden': live(o) ? null : 'true' }, area, axis);
  }

  // 7 x 24 heat grid. cell(dow, hour) -> {level 0-5, faint, none (no number: dashed outline)}
  // o: {label, info(dow, hour), start: {dow, hr}}: each cell is a mark (arrows: up and down change
  // the day).
  function heatGrid(ctx, cell, o) {
    var h = ctx.ui.h;
    var head = [h('span', { class: 'heat-corner', 'aria-hidden': 'true' })];
    for (var hr = 0; hr < 24; hr++) head.push(h('span', { class: 'heat-hour', 'aria-hidden': 'true' }, hr % 3 === 0 ? ctx.number(hr) : ''));
    var marks = [];
    var rows = WEEK.map(function (dow) {
      var cells = [h('span', { class: 'heat-day', 'aria-hidden': 'true' }, ctx.t('create.plan_days_short.' + dayKey(dow)))];
      for (var hr2 = 0; hr2 < 24; hr2++) {
        var c = cell(dow, hr2);
        var el = h('span', { class: ['heat-cell', c.none ? 'heat-none' : 'lv' + c.level, c.faint && 'heat-faint'] });
        marks.push(el);
        cells.push(el);
      }
      return cells;
    });
    var grid = h('div', { class: 'heat', 'aria-hidden': live(o) ? null : 'true' }, head, rows);
    if (live(o)) {
      var at = function (i) { return { dow: WEEK[Math.floor(i / 24)], hr: i % 24 }; };
      ctx.ui.chartMarks(grid, {
        label: o.label, marks: marks, cols: 24,
        start: o.start ? WEEK.indexOf(o.start.dow) * 24 + o.start.hr : 0,
        info: function (i) { var p = at(i); return o.info(p.dow, p.hr); },
      });
    }
    return grid;
  }

  function hbar(ctx, label, share, valueText) {
    var h = ctx.ui.h;
    var fill = h('span', { class: 'hbar-fill' });
    fill.style.width = Math.max(1, share * 100) + '%';
    return h('li', { class: 'hbar' },
      h('span', { class: 'hbar-label' }, label),
      h('span', { class: 'hbar-value num' }, valueText),
      h('span', { class: 'hbar-track', 'aria-hidden': 'true' }, fill));
  }

  // An interactive row (SPEC-v1.1 2.3): the whole row is one button that opens the posts behind it;
  // its parts are spans (a button holds phrasing content only), a chevron at the end.
  function rowButton(ctx, key, onOpen, parts) {
    var ui = ctx.ui;
    var b = ui.h('button', { type: 'button', class: 'row-btn' },
      ui.h('span', { class: 'row-btn-body' }, parts), ui.icon('chev', 'row-chev'), ui.srOnly(', ' + ctx.t('drill.open_hint')));
    ui.drillOpener(b, key);
    b.addEventListener('click', function () { onOpen(b); });
    return b;
  }

  function srList(items) {
    var h = OPS.ui.h;
    return h('ul', { class: 'sr-only' }, items.map(function (t) { return h('li', null, t); }));
  }

  // Chart card: title is the question; a full-width button opens the so-what (only that button:
  // a tap on the chart shows its values, SPEC-v1.1 G5).
  // o: {id, q, sub, body: [nodes], sowhat (string|null), wide, cls, testid}
  function chartCard(ctx, o) {
    var ui = ctx.ui;
    var h = ui.h;
    var headId = 'q-' + o.id;
    var swId = 'sw-' + o.id;
    var open = !!state.open[o.id];
    var line = o.sowhat ? h('p', { class: 'sowhat-text', id: swId, hidden: !open }, o.sowhat) : null;
    var toggle = null;
    function set(v) {
      state.open[o.id] = v;
      toggle.setAttribute('aria-expanded', String(v));
      line.hidden = !v;
    }
    if (line) {
      toggle = h('button', { type: 'button', class: 'sowhat-toggle', 'aria-expanded': String(open), 'aria-controls': swId },
        ui.icon('chev', 'sowhat-chev'), h('span', null, ctx.t('results.tap_hint')));
      toggle.addEventListener('click', function () { set(!state.open[o.id]); });
    }
    var body = h('div', { class: 'chart-body' }, o.body);
    return h('figure', { class: ['card', 'chart-card', o.wide && 'chart-wide', o.cls], 'aria-labelledby': headId, testid: o.testid || 'chart-card' },
      h('h2', { id: headId, class: 'chart-q' }, o.q),
      o.sub ? h('p', { class: 'chart-sub' }, o.sub) : null,
      body,
      line ? h('div', { class: 'sowhat' }, toggle, line) : null);
  }

  // ---------- data shaping ----------

  // days: calendarDays(). One bar a day; for 90 days, one bar per 7 calendar days so the bars stay
  // readable at 375 px (oldest first; the last week may be short: short). A week with a day that
  // has no number has no sum (value null, missing: true): it is never shown short of that day.
  function bucket(ctx, days) {
    var weekly = days.length > 45;
    var label = function (t) { return ctx.date(t, { day: 'numeric', month: 'short' }); };
    if (!weekly) return { weekly: false, bars: days.map(function (p) { return { label: label(p.t), t: p.t, tEnd: p.t, value: p.v, missing: p.v == null }; }) };
    var out = [];
    for (var i = 0; i < days.length; i += 7) {
      var chunk = days.slice(i, i + 7);
      var missing = chunk.some(function (p) { return p.v == null; });
      out.push({
        label: label(chunk[0].t), t: chunk[0].t, tEnd: chunk[chunk.length - 1].t, missing: missing, short: chunk.length < 7, days: chunk.length,
        faint: chunk.length < 7,
        value: missing ? null : chunk.reduce(function (a, p) { return a + p.v; }, 0),
      });
    }
    return { weekly: true, bars: out };
  }

  function biggestJump(values) {
    var best = null;
    values.forEach(function (p) { if (!best || p.v > best.d) best = { d: p.v, t: p.t }; });
    return best;
  }

  // The top hours of one day of analysis.onlineGrid(): only hours whose number comes from
  // analysis.ONLINE_PEAK_MIN_DAYS days or more (the best-time rule), so an hour seen on a single
  // day is never named a top hour. Hours with no number (null) never are either.
  function topHours(row, days, n) {
    var MIN = OPS.analysis.ONLINE_PEAK_MIN_DAYS;
    return row.map(function (v, hr) { return { hr: hr, v: v }; }).filter(function (x) { return x.v != null && days[x.hr] >= MIN; })
      .sort(function (a, b) { return b.v - a.v || a.hr - b.hr; }).slice(0, n);
  }

  function formatStats(posts) {
    var g = {};
    posts.forEach(function (m) { (g[m.format] = g[m.format] || []).push(m); });
    return Object.keys(g).map(function (f) {
      var list = g[f];
      return {
        format: f, n: list.length,
        reach: OPS.util.avg(list.map(function (m) { return m.reach; })),
        rate: OPS.util.median(list.map(OPS.analysis.rate)),
      };
    }).sort(function (a, b) { return b.reach - a.reach; });
  }

  // Day + hour groups ranked by average reach; groups with 2+ posts first.
  function bestSlots(posts) {
    var g = OPS.analysis.slotStats(posts);
    var cells = [];
    g.forEach(function (row, d) { row.forEach(function (c, hr) { if (c.n) cells.push({ dow: d, hr: hr, n: c.n, avg: c.sum / c.n }); }); });
    // Slots with enough posts to claim (analysis.BEST_SLOT_MIN_N) first, so the first row is the one
    // analysis.bestTime names; then those with 2; then the rest.
    var MIN = OPS.analysis.BEST_SLOT_MIN_N;
    return cells.sort(function (a, b) { return (b.n >= MIN) - (a.n >= MIN) || (b.n >= 2) - (a.n >= 2) || b.avg - a.avg; });
  }

  // home.keep_item_slot / stop_item_slot for a day + hour, with the analysis thresholds.
  function slotVerdict(ctx, posts) {
    var T = OPS.analysis.THRESHOLDS;
    var rates = posts.map(OPS.analysis.rate);
    var base = OPS.util.median(rates);
    var groups = {};
    posts.forEach(function (m, i) {
      var d = new Date(m.ts);
      var k = d.getDay() + '_' + d.getHours();
      (groups[k] = groups[k] || []).push(i);
    });
    var keys = Object.keys(groups);
    if (!base || keys.length < 2) return null;
    var found = keys.map(function (k) {
      var idx = groups[k];
      var inG = {};
      idx.forEach(function (i) { inG[i] = true; });
      var gr = OPS.util.median(idx.map(function (i) { return rates[i]; }));
      var others = posts.filter(function (m, i) { return !inG[i]; });
      return {
        dow: +k.split('_')[0], hr: +k.split('_')[1], n: idx.length, rate: gr, lift: gr / base,
        otherRate: OPS.util.median(others.map(OPS.analysis.rate)),
        reach: OPS.util.avg(idx.map(function (i) { return posts[i].reach; })),
        otherReach: OPS.util.avg(others.map(function (m) { return m.reach; })),
        below: idx.filter(function (i) { return rates[i] < base; }).length / idx.length,
      };
    });
    var keep = found.filter(function (f) { return f.n >= T.keepMinN && f.lift >= T.keepLift; }).sort(function (a, b) { return b.lift - a.lift; })[0];
    if (keep) {
      return ctx.t('home.keep_item_slot', {
        DAY: { key: 'create.plan_days.' + dayKey(keep.dow) }, TIME: timeLabel(ctx, keep.hr),
        RATE: ctx.number(keep.rate, 1), OTHER_RATE: ctx.number(keep.otherRate, 1),
      });
    }
    var stop = found.filter(function (f) { return f.n >= T.stopMinN && f.lift <= T.stopLift && f.below >= T.stopBelowShare; }).sort(function (a, b) { return a.lift - b.lift; })[0];
    if (stop) {
      return ctx.t('home.stop_item_slot', {
        DAY: { key: 'create.plan_days.' + dayKey(stop.dow) }, TIME: timeLabel(ctx, stop.hr),
        N: ctx.number(Math.round(stop.reach)), OTHER_N: ctx.number(Math.round(stop.otherReach)),
      });
    }
    return null;
  }

  // ---------- KPI block ----------

  var KPIS = [
    { id: 'followers', label: 'results.kpi_followers', help: 'results.kpi_followers_help', main: true, value: function (t, p, profile) { return profile ? profile.followers_count : null; }, noChange: true },
    { id: 'net', label: 'results.kpi_net_followers', help: 'results.kpi_net_followers_help', main: true, metric: 'follows_and_unfollows' },
    { id: 'reach', label: 'results.kpi_reach', help: 'results.kpi_reach_help', main: true, metric: 'reach' },
    { id: 'rate', label: 'tile.label_rate_short', help: 'results.kpi_save_share_rate_help', main: true, perPost: true, decimals: 1, ratio: true },
    { id: 'views', label: 'results.kpi_views', help: 'results.kpi_views_help', metric: 'views' },
    { id: 'saves', label: 'results.kpi_saves', help: 'results.kpi_saves_help', metric: 'saves' },
    { id: 'shares', label: 'results.kpi_shares', help: 'results.kpi_shares_help', metric: 'shares' },
    { id: 'comments', label: 'posts.col_comments', metric: 'comments' },
    { id: 'taps', label: 'results.kpi_link_taps', help: 'results.kpi_link_taps_help', metric: 'profile_links_taps' },
    { id: 'engaged', label: 'results.kpi_accounts_engaged', help: 'results.kpi_accounts_engaged_help', metric: 'accounts_engaged' },
  ];

  function kpiValue(k, t, profile, postRate) {
    if (k.metric) return t && t[k.metric] != null ? +t[k.metric] : null;
    if (k.perPost) return postRate;
    return k.value(t, null, profile);
  }

  // analysis.periodRates() without enough settled posts: "not enough posts yet: N of MIN".
  function rateNote(ctx, rates) { return ctx.t('home.not_enough_posts', { N: rates.curN, MIN: rates.minN }); }

  // The trend line under a tile (ui.kpiCard spark), from data the app already has: people reached
  // from the daily reach series (weekly sums for 90 days, as the chart, without a last short week),
  // saves and shares per 100 reached from the settled posts of the period, oldest first. Followers
  // and net new followers have no line: Instagram sends new followers per day only, never past
  // totals nor unfollows, so a line of either would be made up. Other tiles have no series: no
  // line (null: none is meant, the row stays empty). A series that is still loading gives 'loading';
  // one that failed, loaded only in part, has a day with no number or too few points gives a gap
  // ({values: []}: the dashed baseline says a line is missing; a partial line would mislead).
  function pending(sec) { return sec.status === 'idle' || sec.status === 'loading'; }

  function tileSpark(ctx, id, now) {
    var gap = { values: [] };
    // span: the drawn days cover less than the period (drawnSpan): the label names their dates.
    var make = function (values, decimals, span) {
      if (!values || values.length < 3) return gap;
      var ends = { FIRST: ctx.number(values[0], decimals || 0), LAST: ctx.number(values[values.length - 1], decimals || 0) };
      return {
        values: values,
        label: span ? ctx.t('tile.trend_label_span', spanVars(ctx, span, ends))
          : ctx.t('tile.trend_label', Object.assign({ RANGE: { key: 'results.range_' + ctx.range } }, ends)),
      };
    };
    if (id === 'rate') {
      var posts = periodPosts(ctx, now);
      if (!posts) return pending(ctx.section('media')) ? 'loading' : gap;
      return make(posts.slice().sort(function (x, y) { return x.ts - y.ts; }).map(OPS.analysis.rate).filter(isNum), 1);
    }
    if (id !== 'reach') return null;
    var sec = ctx.section('series');
    // Loading only while a load is on its way: a section that answered with nothing is a gap.
    if (!sec.data) return pending(sec) ? 'loading' : gap;
    var s = sec.data.reach;
    if (!s || s.error || sec.status === 'error' || !spanKnown(s)) return gap;
    var days = calendarDays(s);
    if (days.some(function (p) { return p.v == null; })) return gap;
    return make(bucket(ctx, days).bars.filter(function (x) { return !x.short; }).map(function (x) { return x.value; }), 0, drawnSpan(s, days));
  }

  function kpiBlock(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var sec = ctx.section('totals');
    var profile = ctx.data('profile');
    var retry = function () { ctx.actions.refresh(); };
    var now = Date.now();
    var main = KPIS.filter(function (k) { return k.main; });
    if (sec.data == null && sec.status !== 'error') {
      return h('section', { class: 'stack', 'aria-label': ctx.t('results.title'), testid: 'kpi-block' },
        ui.tiles(main.map(function (k) { return ui.kpiCard({ label: ctx.t(k.label), loading: true }); }), { cls: 'kpi-main-tiles' }));
    }
    // Totals that failed with nothing kept: the tiles stay (each says it could not load, the
    // followers and the per-post rate keep their own sources) and the error sits under the grid.
    var failed = sec.data == null;
    var data = sec.data || {};
    var cur = data.totals || {};
    var prev = data.prevTotals;
    // S5 / R2: one definition of the rate, shared with Home (analysis.periodRates).
    var media = ctx.data('media');
    var rates = OPS.analysis.periodRates(ctx.analysis ? ctx.analysis.list : null, { now: now, range: ctx.range, complete: !!(media && media.complete) });
    // A KPI whose metric Meta did not return is never shown as 0 (CTO ruling 2): the four main tiles
    // stay (so the row has no gap) and say "Not available" with the reason, as Home's tiles do; the
    // others are left out. The per-post rate with fewer than rates.minN settled posts in the period
    // shows how many there are.
    var more = failed ? [] : KPIS.filter(function (k) { return !k.main && kpiValue(k, cur, profile, rates.cur) != null; });
    var small = false;
    var havePosts = (periodPosts(ctx, now) || []).length > 0;
    var card = function (k) {
      var v = kpiValue(k, cur, profile, rates.cur);
      // A tile opens the posts behind it; one with no number only when there are posts to show.
      // The per-post rate opens only with rated posts (curN), as on Home.
      var opens = k.perPost ? rates.cur != null || rates.curN > 0 : v != null || havePosts;
      var drill = opens ? kpiDrill(ctx, k.id, k.label) : null;
      var base = { label: ctx.t(k.label), help: k.help ? ctx.t(k.help) : null, spark: tileSpark(ctx, k.id, now), drill: drill };
      if (k.perPost && !ctx.analysis && ctx.section('media').status !== 'error') return ui.kpiCard({ label: base.label, loading: true });
      if (v == null && k.perPost && ctx.analysis) return ui.kpiCard(Object.assign(base, { value: null, note: rateNote(ctx, rates), testid: 'kpi-rate' }));
      if (v == null) {
        var why = missingReason(ctx, { section: k.perPost ? 'media' : k.id === 'followers' ? 'profile' : 'totals', metric: k.metric });
        return ui.kpiCard(Object.assign(base, { value: null, reason: why }));
      }
      var pv = k.perPost ? rates.prev : prev ? kpiValue(k, prev, profile) : null;
      if (!k.ratio && !k.noChange && v < 20 && pv != null && pv < 20) small = true;
      return ui.kpiCard(Object.assign(base, {
        value: ctx.number(v, k.decimals || 0),
        // The per-post rate has no change line unless the period before is fully loaded; its
        // previous period comes from the posts, not from the totals' previous window.
        change: k.noChange || (k.perPost && !rates.comparable) ? null : change(ctx, v, pv, k.perPost ? null : data.prevError),
      }));
    };
    var moreId = 'kpi-more';
    // Extra tiles: the tile grid's row rule (ui.tiles) never leaves one alone beside empty space:
    // 6 sit 3 + 3, 5 sit 3 + 2 (or 5 in a row on a wide screen), 1 takes the whole row.
    var moreGrid = more.length ? ui.tiles(more.map(card), { id: moreId, hidden: !state.moreKpis, cls: 'kpi-more' }) : null;
    var moreBtn = null;
    if (moreGrid) {
      moreBtn = ui.button({
        label: ctx.t(state.moreKpis ? 'common.show_less' : 'common.show_more'), variant: 'secondary', block: true, cls: 'kpi-more-btn',
        onClick: function () {
          state.moreKpis = !state.moreKpis;
          moreGrid.hidden = !state.moreKpis;
          moreBtn.setAttribute('aria-expanded', String(state.moreKpis));
          moreBtn.querySelector('.btn-label').textContent = ctx.t(state.moreKpis ? 'common.show_less' : 'common.show_more');
        },
      });
      moreBtn.setAttribute('aria-expanded', String(state.moreKpis));
      moreBtn.setAttribute('aria-controls', moreId);
    }
    var mainGrid = ui.tiles(main.map(card), { cls: 'kpi-main-tiles' });
    var share = OPS.analysis.nonFollowerShare(ctx.data('reachByType'));
    var gone = (data.dropped || []).map(function (m) {
      var k = KPIS.filter(function (x) { return x.metric === m; })[0];
      return k ? h('p', { class: 'kpi-gone' }, ui.icon('info', 'ico-small'), ctx.t('errors.metric_gone', { METRIC: ctx.t(k.label) })) : null;
    });
    return h('section', { class: 'stack', 'aria-label': ctx.t('results.title'), testid: 'kpi-block' },
      !failed && sec.status === 'error' ? ui.errorBlock({ error: sec.error, onRetry: retry }) : null,
      share != null ? h('p', { class: 'nonfollower', testid: 'non-follower-share' }, ctx.t('home.non_follower_share', { PCT: ctx.number(Math.round(share)) })) : null,
      mainGrid,
      failed ? ui.errorBlock({ error: sec.error, onRetry: retry }) : null,
      moreBtn, moreGrid, gone,
      small ? h('p', { class: 'soft small' }, ctx.t('results.small_numbers_note')) : null);
  }

  // ---------- chart cards ----------

  // A daily series as bars (days, or weeks for 90 days), with the notes it needs: a week per bar,
  // and dashed bars for days with no number. prefix: the bars' drill key prefix; valueText(n): the
  // tooltip's number in words.
  function daySeriesBody(ctx, days, err, o) {
    var b = bucket(ctx, days);
    var gaps = b.bars.some(function (p) { return p.missing; });
    return [
      err,
      b.weekly ? ctx.ui.h('p', { class: 'chart-note' }, ctx.t('results.per_week_note')) : null,
      barChart(ctx, b.bars, { label: o.label, info: function (i) { return dayInfo(ctx, b.bars[i], o.prefix, o.valueText, { weekly: b.weekly, emptyDay: o.emptyDay }); } }),
      gaps ? ctx.ui.h('p', { class: 'chart-note', testid: 'series-gaps' }, ctx.t(b.weekly ? 'results.series_gaps_week_note' : 'results.series_gaps_note')) : null,
      unpublishedNote(ctx, o.span),
      srList(b.bars.map(function (p) { return p.label + ': ' + (p.value == null ? ctx.t('common.not_available') : ctx.number(p.value)) + (b.weekly && p.short ? ' (' + ctx.tn('results.partial_week', p.days, { N: p.days }) + ')' : ''); })),
    ];
  }

  // series.followers is Meta's follower_count: NEW followers per day (unfollows are not in it), each
  // point dated by the day it covers (api.seriesDay). Shown as what it is: bars of new followers a
  // day, never a line of past totals.
  function followersCard(ctx) {
    var profile = ctx.data('profile');
    var followers = profile ? profile.followers_count : null;
    var body = bySection(ctx, 'series', function (series) {
      var s = (series && series.followers) || { values: [] };
      var days = calendarDays(s);
      // Part of the series failed: say so above whatever did load.
      var err = s.error ? ctx.ui.errorBlock({ error: s.error, onRetry: function () { ctx.actions.refresh(); } }) : null;
      if (!withNumbers(days).length) {
        if (err) return [err];
        return [ctx.ui.emptyBlock({ text: ctx.t(followers != null && followers < 100 ? 'results.online_under_100' : emptyKey(days)) })];
      }
      return daySeriesBody(ctx, days, err, {
        label: ctx.t('results.q_followers'), prefix: 'followers-day', emptyDay: 'drill.empty_day_followers', span: drawnSpan(s, days),
        valueText: function (n) { return ctx.tn('tip.new_followers', n, { N: ctx.number(n) }); },
      });
    });
    return chartCard(ctx, { id: 'followers', q: ctx.t('results.q_followers'), sub: ctx.t('results.chart_followers'), body: body, sowhat: followersSoWhat(ctx), testid: 'chart-followers' });
  }

  // New followers of the period, and the day with the most. Only from a whole series: with a day
  // missing the sum would be short of it, so nothing is claimed.
  function followersSoWhat(ctx) {
    var series = ctx.data('series');
    if (!series || !series.followers || series.followers.error || !spanKnown(series.followers)) return null;
    var days = calendarDays(series.followers);
    var values = withNumbers(days);
    if (!values.length || values.length < days.length) return null;
    var gained = values.reduce(function (a, p) { return a + p.v; }, 0);
    var jump = biggestJump(values);
    // Fewer days than the period: the sentence names the days it covers.
    var span = drawnSpan(series.followers, days);
    var key = function (k) { return span ? k + '_span' : k; };
    var vars = function (v) { return span ? spanVars(ctx, span, v) : v; };
    if (gained <= 0 || !jump || jump.d <= 0) return ctx.t(key('results.sowhat_followers_flat'), vars({}));
    return ctx.t(key('results.sowhat_followers_up'), vars({ N: ctx.number(gained), DATE: ctx.date(jump.t, SPAN_DATE) }));
  }

  // Every day of the period is there and none has a number: Instagram sent nothing, which is not
  // "not enough data".
  function emptyKey(days) { return days.length ? 'results.chart_no_numbers' : 'results.chart_empty'; }

  function reachCard(ctx) {
    var sowhat = null;
    var body = bySection(ctx, 'series', function (series) {
      var s = (series && series.reach) || { values: [] };
      var days = calendarDays(s);
      var values = withNumbers(days);
      var err = s.error ? ctx.ui.errorBlock({ error: s.error, onRetry: function () { ctx.actions.refresh(); } }) : null;
      if (!values.length) {
        if (err) return [err];
        return [ctx.ui.emptyBlock({ text: ctx.t(emptyKey(days)) })];
      }
      // The best day and the average: only from a whole series (with a day missing, "your best day"
      // and the average would be of part of the period).
      if (!err && values.length === days.length && spanKnown(s)) {
        var best = values.reduce(function (a, p) { return p.v > a.v ? p : a; }, values[0]);
        var avg = OPS.util.avg(values.map(function (p) { return p.v; }));
        var rv = { DATE: ctx.date(best.t, { weekday: 'long', day: 'numeric', month: 'long' }), N: ctx.number(best.v), AVG: ctx.number(Math.round(avg)) };
        var span = drawnSpan(s, days);
        sowhat = span ? ctx.t('results.sowhat_reach_span', spanVars(ctx, span, rv)) : ctx.t('results.sowhat_reach', rv);
      }
      return daySeriesBody(ctx, days, err, {
        label: ctx.t('results.q_reach'), prefix: 'reach-day', span: drawnSpan(s, days),
        valueText: function (n) { return ctx.t('tip.reach', { N: ctx.number(n) }); },
      });
    });
    return chartCard(ctx, { id: 'reach', q: ctx.t('results.q_reach'), sub: ctx.t('results.chart_reach'), body: body, sowhat: sowhat, testid: 'chart-reach' });
  }

  // grid: analysis.onlineGrid(); an hour from a single day is drawn faint.
  function onlineDayBars(ctx, grid, dow) {
    var h = ctx.ui.h;
    var row = grid.avg[dow];
    var top = {};
    topHours(row, grid.days[dow], 3).forEach(function (x) { top[x.hr] = true; });
    var bars = row.map(function (v, i) { return { label: ctx.number(i), value: v == null ? null : Math.round(v), top: !!top[i], faint: grid.days[dow][i] === 1 }; });
    var peak = topHours(row, grid.days[dow], 1)[0];
    return h('div', { class: 'online-day' },
      barChart(ctx, bars, {
        highlight: true, valueOnBest: false, labelEvery: 3, cls: 'chart-hours',
        label: ctx.t('results.q_online'), start: peak ? peak.hr : 12,
        info: function (hr) { return onlineInfo(ctx, grid, dow, hr, 'online-hour'); },
      }),
      h('p', { class: 'chart-note' }, peakSentence(ctx, grid, dow)));
  }

  // Followers online at a weekday and hour: the tooltip, and her posts around that hour. prefix:
  // the chart's key prefix ('online-hour' for the phone's day bars, 'online-cell' for the grid).
  function onlineInfo(ctx, grid, dow, hr, prefix) {
    var v = grid.avg[dow][hr];
    var a = ctx.analysis;
    var count = a ? onlinePosts(ctx, a.list, Date.now(), dow, hr).length : null;
    var key = prefix + ':' + dow + ':' + hr;
    return {
      title: ctx.t('create.plan_days.' + dayKey(dow)) + ' ' + timeLabel(ctx, hr),
      value: v == null ? ctx.t('common.not_available') : ctx.t('tip.online', { N: ctx.number(Math.round(v)) }),
      sample: v != null && grid.days[dow][hr] === 1 ? ctx.t('results.online_one_day') : null,
      count: count,
      key: key,
      open: function (opener) { onlineDrill(ctx, key, dow, hr, opener); },
      // No posts at that hour: the pinned tooltip on touch offers what the empty panel offers.
      emptyAction: count === 0 ? planSlot(ctx, dow, hr) : null,
    };
  }

  function peakSentence(ctx, grid, dow) {
    var day = { DAY: { key: 'create.plan_days.' + dayKey(dow) } };
    var top = topHours(grid.avg[dow], grid.days[dow], 3);
    if (!top.length) {
      // Numbers that day, but each hour from a single day: say so, never "sent no numbers".
      var any = grid.avg[dow].some(function (v) { return v != null; });
      return ctx.t(any ? 'results.online_day_thin' : 'results.online_day_none', day);
    }
    return ctx.t('results.online_peak', Object.assign(day, { TIMES: top.map(function (x) { return timeLabel(ctx, x.hr); }).join(', ') }));
  }

  // Followers online. Meta may answer with no values, or with days whose value is {} (some accounts
  // and days): that is "Instagram sent nothing", said in words, never an empty grid. A failed load
  // shows its error. A partly filled answer draws, with the hours that have no number dashed and
  // those from a single day faint; only hours from analysis.ONLINE_PEAK_MIN_DAYS days or more can
  // be the best time (analysis.onlinePeak, the same rule as Create, Plan and the report).
  function onlineCard(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var sec = ctx.section('online');
    var retry = function () { ctx.actions.refresh(); };
    var body;
    // One pass over Meta's days per render.
    var grid = OPS.analysis.onlineGrid(sec.data);
    var filled = OPS.analysis.onlineFilled(grid);
    var best = null;
    if (!filled && (sec.status === 'loading' || sec.status === 'idle')) {
      body = [ui.loadingBlock({ text: ctx.t('app.loading_instagram'), lines: 4 })];
    } else if (!filled && sec.status === 'error') {
      body = [ui.errorBlock({ error: sec.error, onRetry: retry })];
    } else if (!filled) {
      // loadOnline gives null below 100 followers (docs/META-FACTS.md row 3, not asked) or when Meta sends no days.
      var fol = (ctx.data('profile') || {}).followers_count;
      body = [ui.emptyBlock({ text: ctx.t(fol != null && fol < 100 ? 'results.online_under_100' : 'results.online_none'), testid: 'online-empty' })];
    } else {
      var avgs = grid.avg;
      var max = Math.max.apply(null, avgs.map(function (r) { return Math.max.apply(null, r.map(function (v) { return v || 0; })); }).concat([1]));
      best = OPS.analysis.onlinePeak(null, grid);
      var oneDay = grid.days.some(function (r) { return r.indexOf(1) >= 0; });
      if (state.onlineDay == null) state.onlineDay = new Date().getDay();
      var holder = h('div', null, onlineDayBars(ctx, grid, state.onlineDay));
      var chips = ui.chips({
        label: ctx.t('posts.col_day'), value: state.onlineDay, testid: 'online-days',
        options: WEEK.map(function (dow) { return { value: dow, label: ctx.t('create.plan_days_short.' + dayKey(dow)) }; }),
        onChange: function (v) { state.onlineDay = v; ui.clear(holder).appendChild(onlineDayBars(ctx, grid, v)); },
      });
      var heat = heatGrid(ctx, function (dow, hr) {
        var v = avgs[dow][hr];
        if (v == null) return { none: true };
        return { level: v ? Math.max(1, Math.ceil(v / max * 5)) : 0, faint: grid.days[dow][hr] === 1 };
      }, {
        label: ctx.t('results.q_online'), start: best ? { dow: best.dow, hr: best.hr } : null,
        info: function (dow, hr) { return onlineInfo(ctx, grid, dow, hr, 'online-cell'); },
      });
      body = [
        sec.status === 'error' ? ui.errorBlock({ error: sec.error, onRetry: retry }) : null,
        h('div', { class: 'online-phone' }, chips, holder),
        h('div', { class: 'online-wide' }, heat),
        filled < 7 * 24 ? h('p', { class: 'chart-note', testid: 'online-gaps' }, ctx.t('results.online_gaps_note')) : null,
        // "No hour has 2 days yet" only when that is true of every hour; else the paler marks are
        // simply left out of the best time.
        oneDay ? h('p', { class: 'chart-note', testid: 'online-one-day' }, ctx.t(OPS.analysis.onlineEnoughDays(grid) ? 'results.online_one_day_note' : 'results.online_one_day_only')) : null,
        srList(WEEK.map(function (dow) { return peakSentence(ctx, grid, dow); })),
      ];
    }
    return chartCard(ctx, {
      id: 'online', q: ctx.t('results.q_online'), sub: ctx.t('results.chart_online'), body: body, wide: true,
      sowhat: best && sec.status !== 'error' ? onlineSowhat(ctx, best) : null,
      testid: 'chart-online',
    });
  }

  function smallNote(ctx, n) { return n < SMALL_SAMPLE ? ctx.ui.h('p', { class: 'small-sample' }, ctx.ui.icon('info', 'ico-small'), ctx.t('posts.small_sample')) : null; }

  function postsBody(ctx, posts, draw, emptyKey) {
    var sec = ctx.section('media');
    if (!posts) {
      if (sec.status === 'error') return [ctx.ui.errorBlock({ error: sec.error, onRetry: function () { ctx.actions.refresh(); } })];
      return [ctx.ui.loadingBlock({ text: ctx.t('app.loading_instagram'), lines: 4 })];
    }
    var err = sec.status === 'error' ? ctx.ui.errorBlock({ error: sec.error, onRetry: function () { ctx.actions.refresh(); } }) : null;
    if (!posts.length) return [err, ctx.ui.emptyBlock({ text: ctx.t(emptyKey) })];
    return [err].concat(draw());
  }

  function formatsCard(ctx, posts) {
    var h = ctx.ui.h;
    var stats = posts ? formatStats(posts) : [];
    var sowhat = null;
    var v = posts ? formatVerdict(stats, posts) : null;
    if (v) {
      // M8: with no clear winner the line still gives the numbers it compared.
      var fv = { FORMAT: { key: 'create.formats.' + v.format + '.label' }, RATE: ctx.number(v.rate, 1), OTHER_RATE: ctx.number(v.otherRate, 1) };
      sowhat = ctx.t(v.clear ? 'posts.insight_best_format' : 'results.sowhat_formats_numbers', fv);
    }
    var body = postsBody(ctx, posts, function () {
      var top = stats[0].reach || 1;
      var minN = Math.min.apply(null, stats.map(function (s) { return s.n; }));
      return [h('ul', { class: 'fmt-list' }, stats.map(function (s) {
        var fill = h('span', { class: 'hbar-fill' });
        fill.style.width = Math.max(1, s.reach / top * 100) + '%';
        return h('li', { class: 'fmt-row', testid: 'format-row' }, rowButton(ctx, 'format:' + s.format, function (b) { formatDrill(ctx, s.format, b); }, [
          h('span', { class: 'fmt-head' }, h('b', null, ctx.t('create.formats.' + s.format + '.label')),
            h('span', { class: 'soft small num' }, ctx.number(s.n) + ' ' + ctx.t(s.n === 1 ? 'common.unit_post' : 'common.unit_posts'))),
          h('span', { class: 'hbar-track', 'aria-hidden': 'true' }, fill),
          h('span', { class: 'metrics' },
            h('span', { class: 'metric' }, h('b', null, ctx.number(Math.round(s.reach))), ' ', ctx.t('posts.col_avg_reach')),
            s.rate != null ? h('span', { class: 'metric' }, h('b', null, ctx.number(s.rate, 1)), ' ', ctx.t('posts.col_rate')) : null)]));
      })), smallNote(ctx, minN)];
    }, 'posts.empty');
    return chartCard(ctx, { id: 'formats', q: ctx.t('results.q_formats'), sub: ctx.t('posts.sec_formats'), body: body, sowhat: sowhat, testid: 'chart-formats' });
  }

  function slotsCard(ctx, posts) {
    var h = ctx.ui.h;
    var cells = posts ? bestSlots(posts) : [];
    var top = cells.slice(0, 3);
    var sowhat = null;
    // S4/M8/N2: a best slot is claimed only with 3+ posts in it (analysis.bestTime, the rule every
    // screen uses). With fewer, the card says more posts are needed and claims nothing (the
    // followers-online card has its own line).
    var bt = posts ? OPS.analysis.bestTime(posts, null) : null;
    var enough = !!bt;
    if (enough) {
      var verdict = slotVerdict(ctx, posts);
      var best = ctx.t('posts.insight_best_slot', { DAY: { key: 'create.plan_days.' + bt.dayKey }, TIME: timeLabel(ctx, bt.hr), N: ctx.number(Math.round(bt.avg)) });
      sowhat = verdict ? best + ' ' + verdict : best;
    }
    var body = postsBody(ctx, posts, function () {
      if (!enough) return [ctx.ui.emptyBlock({ text: ctx.t('posts.empty_times') })];
      var g = OPS.analysis.slotStats(posts);
      var max = Math.max.apply(null, cells.map(function (c) { return c.avg; }).concat([1]));
      var heat = heatGrid(ctx, function (dow, hr) {
        var c = g[dow][hr];
        if (!c.n) return { level: 0 };
        return { level: Math.max(1, Math.ceil(c.sum / c.n / max * 5)), faint: c.n === 1 };
      }, {
        label: ctx.t('results.q_slots'), start: { dow: bt.dow, hr: bt.hr },
        info: function (dow, hr) {
          var c = g[dow][hr];
          return {
            title: ctx.t('create.plan_days.' + dayKey(dow)) + ' ' + timeLabel(ctx, hr),
            value: c.n ? ctx.t('tip.avg_reach', { N: ctx.number(Math.round(c.sum / c.n)) }) : ctx.t('drill.empty_slot'),
            sample: c.n ? ctx.tn('home.sample_size', c.n, { N: c.n }) : null,
            count: c.n, key: 'slot-cell:' + dow + ':' + hr,
            open: function (opener) { slotDrill(ctx, 'slot-cell:' + dow + ':' + hr, dow, hr, opener); },
          };
        },
      });
      return [
        h('ol', { class: 'slot-list' }, top.map(function (c) {
          return h('li', { class: 'slot-row', testid: 'slot-row' }, rowButton(ctx, 'slot-row:' + c.dow + ':' + c.hr, function (b) { slotDrill(ctx, 'slot-row:' + c.dow + ':' + c.hr, c.dow, c.hr, b); }, [
            h('span', { class: 'slot-when' }, ctx.t('create.plan_days.' + dayKey(c.dow)) + ' · ' + timeLabel(ctx, c.hr)),
            h('span', { class: 'metric' }, h('b', null, ctx.number(Math.round(c.avg))), ' ', ctx.t('posts.col_avg_reach')),
            h('span', { class: 'soft small' }, ctx.tn('home.sample_size', c.n, { N: c.n }))]));
        })),
        h('div', { class: 'online-wide' }, heat),
        smallNote(ctx, Math.min.apply(null, top.map(function (c) { return c.n; }))),
      ];
    }, 'posts.empty');
    return chartCard(ctx, { id: 'slots', q: ctx.t('results.q_slots'), sub: ctx.t('posts.sec_best_times'), body: body, sowhat: sowhat, wide: true, testid: 'chart-slots' });
  }

  // The four best hashtags; "Show more" reveals up to 8 inside the card (SPEC-v1.1 6.2), so the card
  // stays about as tall as the formats card beside it.
  var TAGS_FIRST = 4;
  var TAGS_MAX = 8;

  function hashtagsCard(ctx, posts) {
    var ui = ctx.ui;
    var h = ui.h;
    var stats = posts ? OPS.analysis.ownHashtagStats(posts) : [];
    var shown = stats.slice(0, TAGS_MAX);
    var sowhat = shown.length ? ctx.t('posts.insight_best_hashtag', { HASHTAG: shown[0].tag.replace(/^#/, ''), N: ctx.number(Math.round(shown[0].reach)) }) : null;
    var body = postsBody(ctx, posts, function () {
      // ownHashtagStats keeps tags used at least twice; tags used once are "not enough data", not "none".
      if (!shown.length) {
        var anyTag = posts.some(function (m) { return m.tags.length; });
        return [ctx.ui.emptyBlock({ text: ctx.t(anyTag ? 'results.chart_empty' : 'posts.empty_hashtags') })];
      }
      var top = shown[0].reach || 1;
      var row = function (s) {
        var fill = h('span', { class: 'hbar-fill' });
        fill.style.width = Math.max(1, s.reach / top * 100) + '%';
        return h('li', { class: 'tag-row', testid: 'tag-row' }, rowButton(ctx, 'hashtag:' + s.tag, function (b) { hashtagDrill(ctx, s.tag, b); }, [
          h('span', { class: 'tag-name' }, s.tag),
          h('span', { class: 'soft small' }, ctx.t('posts.col_times_used') + ' ' + ctx.number(s.n)),
          h('span', { class: 'hbar-track', 'aria-hidden': 'true' }, fill),
          h('span', { class: 'metric' }, h('b', null, ctx.number(Math.round(s.reach))), ' ', ctx.t('posts.col_avg_reach'))]));
      };
      var rest = shown.slice(TAGS_FIRST);
      var restList = rest.length ? h('ul', { class: 'tag-list', id: 'tags-more', hidden: !state.moreTags, testid: 'tags-more' }, rest.map(row)) : null;
      var toggle = null;
      if (restList) {
        toggle = ui.button({
          label: ctx.t(state.moreTags ? 'common.show_less' : 'common.show_more'), variant: 'quiet', cls: 'tags-more-btn', testid: 'tags-more-btn',
          onClick: function () {
            state.moreTags = !state.moreTags;
            restList.hidden = !state.moreTags;
            toggle.setAttribute('aria-expanded', String(state.moreTags));
            toggle.querySelector('.btn-label').textContent = ctx.t(state.moreTags ? 'common.show_less' : 'common.show_more');
          },
        });
        toggle.setAttribute('aria-expanded', String(state.moreTags));
        toggle.setAttribute('aria-controls', 'tags-more');
      }
      return [h('ul', { class: 'tag-list' }, shown.slice(0, TAGS_FIRST).map(row)), restList, toggle,
        smallNote(ctx, Math.min.apply(null, shown.map(function (s) { return s.n; })))];
    }, 'posts.empty');
    return chartCard(ctx, { id: 'hashtags', q: ctx.t('results.q_hashtags'), sub: ctx.t('posts.sec_hashtags_used'), body: body, sowhat: sowhat, testid: 'chart-hashtags' });
  }

  function ageLabel(ctx, k) {
    if (/^65/.test(k)) return ctx.t('results.age_65_plus');
    var m = /^(\d+)-(\d+)$/.exec(k);
    return m ? ctx.t('results.age_range', { MIN: m[1], MAX: m[2] }) : k;
  }

  function genderLabel(ctx, k) {
    var key = { F: 'results.gender_female', M: 'results.gender_male', U: 'results.gender_unknown' }[String(k).toUpperCase()];
    return key ? ctx.t(key) : k;
  }

  function audienceCard(ctx) {
    var h = ctx.ui.h;
    var d = ctx.data('demographics');
    var groups = [
      { key: 'city', title: 'results.chart_cities', label: function (k) { return k; } },
      { key: 'age', title: 'results.chart_ages', label: function (k) { return ageLabel(ctx, k); } },
      { key: 'gender', title: 'results.chart_gender', label: function (k) { return genderLabel(ctx, k); } },
    ];
    var any = d && groups.some(function (g) { return d[g.key] && d[g.key].length; });
    var sowhat = null;
    if (any && d.city && d.city.length && d.age && d.age.length) {
      sowhat = ctx.t('results.sowhat_audience', { CITY: d.city[0].k, AGE: ageLabel(ctx, d.age[0].k) });
    }
    var body = bySection(ctx, 'demographics', function () {
      var fc = (ctx.data('profile') || {}).followers_count;
      if (!any) return [ctx.ui.emptyBlock({ text: ctx.t(fc != null && fc < 100 ? 'results.audience_under_100' : 'results.chart_empty') })];
      return groups.map(function (g) {
        var rows = d[g.key] || [];
        if (!rows.length) return null;
        var total = rows.reduce(function (a, x) { return a + x.v; }, 0) || 1;
        var top = rows[0].v || 1;
        return h('div', { class: 'aud-group' },
          h('h3', null, ctx.t(g.title)),
          h('ul', { class: 'hbar-list' }, rows.slice(0, 5).map(function (x) {
            return hbar(ctx, g.label(x.k), x.v / top, ctx.number(Math.round(x.v / total * 100)) + '%');
          })));
      });
    });
    // Full width: cities, ages and gender sit in three columns once the card is wide (results.css).
    return chartCard(ctx, { id: 'audience', q: ctx.t('results.q_audience'), body: body, sowhat: sowhat, wide: true, cls: 'chart-audience', testid: 'chart-audience' });
  }

  // ---------- page ----------

  function head(ctx, active) {
    var h = ctx.ui.h;
    return [h('div', { class: 'page-head' }, h('h1', null, ctx.t('nav.results'))), segment(ctx, active)];
  }

  // The post limit cut the list before the start of the period: the post numbers cover fewer
  // days than the period. -> {n, since} or null.
  function shortPostList(ctx, now) {
    var media = ctx.data('media');
    var a = ctx.analysis;
    if (!media || media.complete !== false || !a || !a.list.length) return null;
    var oldest = a.list.reduce(function (m, x) { return Math.min(m, x.ts); }, Infinity);
    var start = now - ctx.range * OPS.util.DAY_MS;
    if (oldest <= start) return null;
    return { n: a.list.filter(function (m) { return m.ts >= start; }).length, since: oldest };
  }

  function periodBlock(ctx, now) {
    var h = ctx.ui.h;
    return h('div', { class: 'results-period stack' },
      h('div', { class: 'glance-meta' }, ctx.rangeControl('phone-only'), ctx.updatedLine()),
      h('p', null, ctx.t('results.subtitle', { RANGE: { key: 'results.range_' + ctx.range } })),
      basedOnNote(ctx, now),
      h('p', { class: 'soft small' }, ctx.t('results.data_delay_note')));
  }

  // The post limit cut the list short: "Based on your last N posts since DATE" (Results, Home).
  function basedOnNote(ctx, now) {
    var short = shortPostList(ctx, now);
    return short ? ctx.ui.h('p', { class: 'soft small', testid: 'based-on-posts' },
      ctx.tn('results.based_on_posts', short.n, { N: short.n, DATE: ctx.date(short.since, { day: 'numeric', month: 'long' }) })) : null;
  }

  function isEmpty(ctx, posts) {
    var t = ctx.data('totals');
    return !!(t && t.totals && !t.totals.reach && posts && !posts.length);
  }

  function render(root, ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var parts = head(ctx, 'results');
    if (ctx.mode === 'none') {
      ui.append(root, parts.concat([notConnected(ctx)]));
      return;
    }
    var now = Date.now();
    var posts = periodPosts(ctx, now);
    var panel = h('div', { class: 'stack results-panel', id: 'results-panel', role: 'tabpanel', 'aria-labelledby': 'tab-results' },
      periodBlock(ctx, now),
      isEmpty(ctx, posts)
        ? ui.card({ title: ctx.t('results.empty_title'), headId: 'results-empty', body: [h('p', null, ctx.t('results.empty_text'))] })
        : kpiBlock(ctx),
      // SPEC-v1.1 6.2: two cards a row only where they are a pair of like height (followers and
      // reach; formats and hashtags); the rest take the whole row, so no row ends unevenly.
      h('div', { class: 'charts-grid' },
        followersCard(ctx), reachCard(ctx), onlineCard(ctx), formatsCard(ctx, posts),
        hashtagsCard(ctx, posts), slotsCard(ctx, posts), audienceCard(ctx)));
    ui.append(root, parts.concat([panel]));
  }

  (OPS.screens = OPS.screens || {}).results = {
    render: render,
    reset: reset,
    formatVerdict: formatVerdict,
    charts: { bars: barChart, heat: heatGrid },
    shared: { calendarDays: calendarDays, spanKnown: spanKnown, drawnSpan: drawnSpan, segment: segment, bestTime: bestTime, onlineFailed: onlineFailed, missingReason: missingReason, noBestTimeReason: noBestTimeReason, tileSpark: tileSpark, head: head, notConnected: notConnected, typeLabel: typeLabel, isSettled: isSettled, change: change, rateNote: rateNote, basedOnNote: basedOnNote, periodPosts: periodPosts },
    // The drill-down over her own posts (Home uses it for its tiles and its pull rows).
    drill: { kpi: kpiDrill, open: openPostsDrill, sorts: SORTS, periodOf: periodOf, atSlot: atSlot },
  };
})(window.OPS);

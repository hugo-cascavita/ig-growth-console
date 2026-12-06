// Results (#/results), segment "¿Cómo vamos?": KPIs and charts whose titles are questions.
// docs/design/SPEC.md section 9.1. Chart builders are shared with posts.js and report.js
// through OPS.screens.results.charts / .shared.
(function (OPS) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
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

  // Days Meta sent no value for are skipped, never drawn as 0.
  function numericValues(s) { return ((s && s.values) || []).filter(function (p) { return isNum(p.v); }); }

  // ---------- shared helpers ----------

  function svg(tag, attrs) {
    var el = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, String(attrs[k])); });
    return el;
  }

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
    { key: 'rate', label: 'posts.col_rate', decimals: 1 },
    { key: 'likes', label: 'posts.col_likes' },
    { key: 'comments', label: 'posts.col_comments' },
    { key: 'saves', label: 'posts.col_saves' },
    { key: 'shares', label: 'posts.col_shares' },
    { key: 'per100', label: 'posts.col_reach_vs_followers' },
  ];
  var SORTS = ['rate', 'reach', 'saves', 'shares', 'comments', 'likes', 'date'];
  var SORT_LABELS = {
    rate: 'posts.col_rate', reach: 'posts.col_reach', saves: 'posts.col_saves', shares: 'posts.col_shares',
    comments: 'posts.col_comments', likes: 'posts.col_likes', date: 'posts.col_date', per100: 'posts.col_reach_vs_followers',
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
  // a language switch re-words it), range() (the meta line's first part; default the selected
  // period), pick(list, now) -> the posts (the same filter as the number that opened it),
  // fresh(list, now) -> how many posts under 48 h that filter holds, sort, sorts (keys; default
  // SORTS), metric + stat ('median' | 'avg': the summary uses the figure's own statistic), note
  // (key), noSummary, noSmall (no "fewer than 5" line), empty() -> {text, action: {label, href}},
  // lead (post id kept first), noteOf(m) (a line under one entry)}
  function openPostsDrill(ctx, spec, opener) {
    return ctx.ui.drill({ key: spec.key, opener: opener, content: function () { return postsContent(ctx, spec); } });
  }

  function postsContent(ctx, spec) {
    var title = spec.title();
    var a = ctx.analysis;
    var sec = ctx.section('media');
    if (!a) {
      if (sec.status === 'error') return { title: title, error: { error: sec.error, onRetry: function () { ctx.actions.refresh(); } } };
      return { title: title, loading: true };
    }
    var now = Date.now();
    var T = OPS.analysis.THRESHOLDS;
    var posts = spec.pick(a.list, now);
    var fresh = spec.fresh ? spec.fresh(a.list, now) : 0;
    var rawById = {};
    ((ctx.data('media') || {}).media || []).forEach(function (r) { rawById[r.id] = r; });
    var followers = (ctx.data('profile') || {}).followers_count;
    var items = posts.map(function (m) { return postItem(ctx, m, rawById[m.id] || {}, followers, spec.noteOf ? spec.noteOf(m) : null); });
    var metric = spec.metric || spec.sort;
    var summary = null;
    var valued = posts.map(function (m) { return metricOf(m, metric, followers); }).filter(isNum);
    if (!spec.noSummary && UNITS[metric] && valued.length >= 2) {
      // Her typical post: settled posts with numbers from the last 90 days, as Home's Keep and Stop.
      var base = a.list.filter(function (m) { return m.reach > 0 && isSettled(m, now) && now - m.ts <= T.maxAgeDays * OPS.util.DAY_MS; });
      var v = stat(spec.stat, valued);
      var b = stat(spec.stat, base.map(function (m) { return metricOf(m, metric, followers); }));
      var d = DECIMALS[metric] || 0;
      if (v != null && b != null) summary = ctx.t('drill.summary', { VALUE: ctx.number(v, d), METRIC: { key: UNITS[metric] }, BASE: ctx.number(b, d) });
    }
    var media = ctx.section('media');
    var notes = [
      ctx.offline ? ctx.t('app.offline_banner') : null,
      media.status === 'error' ? ctx.errorText(media.error.key, media.error.vars) : null,
      spec.note ? ctx.t(spec.note) : null,
      fresh ? ctx.t('drill.not_settled') : null,
      !spec.noSmall && posts.length && posts.length < SMALL_SAMPLE ? ctx.t('posts.small_sample') : null,
    ];
    var empty = null;
    if (!posts.length && !fresh) empty = spec.empty ? spec.empty() : { text: ctx.t('drill.empty_generic') };
    return {
      title: title,
      meta: ctx.tn('drill.meta', posts.length, { RANGE: spec.range ? spec.range() : { key: 'results.range_' + ctx.range }, N: posts.length }),
      summary: summary, notes: notes, items: items, empty: empty, lead: spec.lead || null, sort: spec.sort,
      sortOptions: (spec.sorts || SORTS).map(function (k) { return { value: k, label: ctx.t(SORT_LABELS[k]) }; }),
    };
  }

  // Number tiles (Home and Results). id: followers | net | reach | rate | views | saves | shares |
  // comments | taps | engaged; labelKey: the tile's label. -> ui.kpiCard drill {key, onOpen}.
  // Followers and reach are whole-account numbers, never a sum of posts: the panel lists the
  // settled posts of the period and says so (drill.note_followers; drill.note_account). The per-post
  // rate lists exactly the posts its median is taken from (analysis.periodRates).
  var KPI_SORT = { reach: 'reach', rate: 'rate', saves: 'saves', shares: 'shares', comments: 'comments', followers: 'per100', net: 'per100' };
  function kpiDrill(ctx, id, labelKey) {
    var key = 'kpi-' + id;
    var follow = id === 'followers' || id === 'net';
    var sort = KPI_SORT[id] || 'reach';
    return {
      key: key,
      onOpen: function (opener) {
        openPostsDrill(ctx, {
          key: key, sort: sort, metric: follow ? 'reach' : sort, stat: 'median',
          sorts: follow ? ['per100'].concat(SORTS) : SORTS,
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

  function atSlot(dow, hr, around) {
    return function (m) {
      var d = new Date(m.ts);
      return d.getDay() === dow && (around ? Math.abs(d.getHours() - hr) <= around : d.getHours() === hr);
    };
  }

  // Best days and hours: the posts published that weekday and hour (local time), as slotStats.
  function slotDrill(ctx, dow, hr, opener) {
    var test = atSlot(dow, hr, 0);
    openPostsDrill(ctx, {
      key: 'slot:' + dow + ':' + hr, sort: 'reach', stat: 'avg',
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

  function onlineDrill(ctx, dow, hr, opener) {
    var test = atSlot(dow, hr, 1);
    openPostsDrill(ctx, {
      key: 'online:' + dow + ':' + hr, sort: 'reach', stat: 'avg',
      title: function () { return slotTitle(ctx, dow, hr); },
      pick: function (list, now) { return onlinePosts(ctx, list, now, dow, hr); },
      fresh: function (list, now) { return freshWhere(ctx, list, now, test); },
      empty: function () { return { text: ctx.t('drill.empty_slot'), action: planSlot(ctx, dow, hr) }; },
    }, opener);
  }

  // "Plan a post for <day> at <time>": the action of an hour with no posts.
  function planSlot(ctx, dow, hr) {
    return { label: ctx.t('drill.btn_plan_slot', { DAY: { key: 'create.plan_days.' + dayKey(dow) }, TIME: timeLabel(ctx, hr) }), href: '#/plan' };
  }

  // A day (or, for 90 days, a week) of the reach bars and the followers line: the posts published
  // in it. from / to: local day starts.
  function dayDrill(ctx, from, to, label, opener) {
    openPostsDrill(ctx, {
      key: 'day:' + from, sort: 'reach', stat: 'median', noSmall: true,
      title: function () { return ctx.t('drill.title_day', { DATE: label() }); },
      range: label,
      pick: function (list, now) { return settledIn(list, from, to, now); },
      fresh: function (list, now) { return freshIn(list, from, to, now); },
      empty: function () { return { text: ctx.t('drill.empty_day') }; },
    }, opener);
  }

  // The tooltip lines of a day (or week) mark and what it opens. t / tEnd: the series' day stamps.
  function dayInfo(ctx, t, tEnd) {
    var from = dayStart(t);
    var to = dayStart(tEnd, 1);
    var weekly = dayStart(tEnd) !== from;
    var short = { day: 'numeric', month: 'short' };
    var title = weekly ? ctx.date(from, short) + ' – ' + ctx.date(tEnd, short) : ctx.date(t, { weekday: 'short', day: 'numeric', month: 'short' });
    var long = function () { return weekly ? ctx.date(from, short) + ' – ' + ctx.date(tEnd, short) : ctx.date(t, { weekday: 'long', day: 'numeric', month: 'long' }); };
    var a = ctx.analysis;
    var now = Date.now();
    var all = a ? a.list.filter(function (m) { return m.ts >= from && m.ts < to; }).length : null;
    var sample = null;
    if (all != null) sample = weekly ? ctx.number(all) + ' ' + ctx.t(all === 1 ? 'common.unit_post' : 'common.unit_posts') : ctx.tn('tip.posts_that_day', all, { N: all });
    return {
      title: title, sample: sample, key: 'day:' + from,
      count: a ? settledIn(a.list, from, to, now).length : null,
      open: function (opener) { dayDrill(ctx, from, to, long, opener); },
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
  function bySection(ctx, name, draw, loadingKey) {
    var ui = ctx.ui;
    var sec = ctx.section(name);
    var retry = function () { ctx.actions.refresh(); };
    if (sec.data == null) {
      if (sec.status === 'error') return [ui.errorBlock({ error: sec.error, onRetry: retry })];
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

  // Line chart: SVG for the line (stretches, stroke stays 3 px), HTML for crisp text at any DPR.
  // points: [{label, value}] in order. o: {label, info(i)}: one mark per point.
  function lineChart(ctx, points, o) {
    var h = ctx.ui.h;
    var vals = points.map(function (p) { return p.value; });
    var min = Math.min.apply(null, vals);
    var max = Math.max.apply(null, vals);
    if (min === max) { min -= 1; max += 1; }
    var pad = (max - min) * 0.1;
    var lo = min - pad;
    var hi = max + pad;
    var x = function (i) { return points.length > 1 ? i / (points.length - 1) * 1000 : 500; };
    var y = function (v) { return (1 - (v - lo) / (hi - lo)) * 1000; };
    var plot = svg('svg', { viewBox: '0 0 1000 1000', preserveAspectRatio: 'none', class: 'line-svg', 'aria-hidden': 'true', focusable: 'false' });
    var ticks = [max, (min + max) / 2, min];
    ticks.forEach(function (v) { plot.appendChild(svg('line', { x1: 0, x2: 1000, y1: y(v), y2: y(v), class: 'grid-line', 'vector-effect': 'non-scaling-stroke' })); });
    plot.appendChild(svg('polyline', {
      class: 'line-path', 'vector-effect': 'non-scaling-stroke', fill: 'none',
      points: points.map(function (p, i) { return x(i).toFixed(1) + ',' + y(p.value).toFixed(1); }).join(' '),
    }));
    var last = points[points.length - 1];
    var dot = h('span', { class: 'line-dot' });
    dot.style.left = (x(points.length - 1) / 10) + '%';
    dot.style.top = (y(last.value) / 10) + '%';
    var lastLabel = h('span', { class: 'line-last' }, ctx.number(last.value));
    lastLabel.style.top = (y(last.value) / 10) + '%';
    var yAxis = h('div', { class: 'chart-y' }, ticks.map(function (v) {
      var s = h('span', null, ctx.number(Math.round(v)));
      s.style.top = (y(v) / 10) + '%';
      return s;
    }));
    var mid = points[Math.floor((points.length - 1) / 2)];
    yAxis.setAttribute('aria-hidden', 'true');
    var marks = live(o) ? points.map(function (p, i) {
      var m = h('span', { class: 'line-mark' });
      m.style.left = (x(i) / 10) + '%';
      m.style.top = (y(p.value) / 10) + '%';
      return m;
    }) : [];
    var area = h('div', { class: 'chart-plot' }, plot, h('span', { 'aria-hidden': 'true' }, dot, lastLabel), marks);
    if (live(o)) ctx.ui.chartMarks(area, { label: o.label, marks: marks, info: o.info, guide: true });
    return h('div', { class: 'chart chart-line', 'aria-hidden': live(o) ? null : 'true' },
      yAxis, area,
      axisLabels(points.length > 2 ? [points[0].label, mid.label, last.label] : points.map(function (p) { return p.label; })));
  }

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

  // Weekly sums for 90 days so the bars stay readable at 375 px.
  function bucket(ctx, values) {
    var weekly = values.length > 45;
    if (!weekly) return { weekly: false, bars: values.map(function (p) { return { label: ctx.date(p.t, { day: 'numeric', month: 'short' }), t: p.t, tEnd: p.t, value: p.v }; }) };
    var out = [];
    for (var i = 0; i < values.length; i += 7) {
      var chunk = values.slice(i, i + 7);
      out.push({ label: ctx.date(chunk[0].t, { day: 'numeric', month: 'short' }), t: chunk[0].t, tEnd: chunk[chunk.length - 1].t, value: chunk.reduce(function (a, p) { return a + p.v; }, 0) });
    }
    return { weekly: true, bars: out };
  }

  // series.followers is Meta's follower_count: NEW followers per day, each point dated by the day it
  // covers (api.seriesDay). The line's last point (yesterday) shows the current
  // profile.followers_count and walks back by subtracting each later day's new followers.
  function followerLine(values, followers) {
    if (followers == null) return null;
    var after = 0;
    var out = [];
    for (var i = values.length - 1; i >= 0; i--) {
      out.unshift({ t: values[i].t, v: followers - after });
      after += values[i].v;
    }
    return out;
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

  // The trend line under a tile (ui.kpiCard spark), from data the app already has: followers from
  // the daily new-followers series walked back from today's count (followerLine), net new followers
  // from that daily series, people reached from the daily reach series (weekly sums for 90 days, as
  // the chart), saves and shares per 100 reached from the settled posts of the period, oldest
  // first. Other tiles have no series: no line. A series that is still loading gives 'loading'; one
  // that failed, or loaded only in part, gives none (a partial line would mislead).
  function tileSpark(ctx, id, now) {
    var make = function (values, decimals) {
      if (!values || values.length < 3) return null;
      return {
        values: values,
        label: ctx.t('tile.trend_label', {
          RANGE: { key: 'results.range_' + ctx.range },
          FIRST: ctx.number(values[0], decimals || 0), LAST: ctx.number(values[values.length - 1], decimals || 0),
        }),
      };
    };
    if (id === 'rate') {
      var posts = periodPosts(ctx, now);
      if (!posts) return ctx.section('media').status === 'error' ? null : 'loading';
      return make(posts.slice().sort(function (x, y) { return x.ts - y.ts; }).map(OPS.analysis.rate).filter(isNum), 1);
    }
    if (id !== 'followers' && id !== 'net' && id !== 'reach') return null;
    var sec = ctx.section('series');
    if (!sec.data) return sec.status === 'error' ? null : 'loading';
    var s = id === 'reach' ? sec.data.reach : sec.data.followers;
    if (!s || s.error || sec.status === 'error') return null;
    var values = numericValues(s);
    if (id === 'reach') return make(bucket(ctx, values).bars.map(function (x) { return x.value; }));
    if (id === 'net') return make(values.map(function (x) { return x.v; }));
    var fol = (ctx.data('profile') || {}).followers_count;
    var line = followerLine(values, isNum(fol) ? fol : null);
    return make(line ? line.map(function (x) { return x.v; }) : null);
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
      var drill = v != null || havePosts ? kpiDrill(ctx, k.id, k.label) : null;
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

  function followersCard(ctx) {
    var profile = ctx.data('profile');
    var followers = profile ? profile.followers_count : null;
    var body = bySection(ctx, 'series', function (series) {
      var s = series.followers || { values: [] };
      var values = numericValues(s);
      // Part of the series failed: say so above whatever did load.
      var err = s.error ? ctx.ui.errorBlock({ error: s.error, onRetry: function () { ctx.actions.refresh(); } }) : null;
      if (!values.length) {
        if (err) return [err];
        return [ctx.ui.emptyBlock({ text: ctx.t(followers != null && followers < 100 ? 'results.online_under_100' : 'results.chart_empty') })];
      }
      var line = followerLine(values, followers);
      var fmt = function (t) { return ctx.date(t, { day: 'numeric', month: 'short' }); };
      var chart;
      var list;
      var q = ctx.t('results.q_followers');
      if (line) {
        chart = lineChart(ctx, line.map(function (p) { return { label: fmt(p.t), value: p.v }; }), {
          label: q,
          info: function (i) { return Object.assign(dayInfo(ctx, line[i].t, line[i].t), { value: ctx.t('tip.followers', { N: ctx.number(line[i].v) }) }); },
        });
        list = line.map(function (p) { return fmt(p.t) + ': ' + ctx.number(p.v); });
      } else {
        // No follower count to walk back from: the daily new followers as bars.
        var b = bucket(ctx, values);
        chart = barChart(ctx, b.bars, {
          label: q,
          info: function (i) { return Object.assign(dayInfo(ctx, b.bars[i].t, b.bars[i].tEnd), { value: ctx.t('results.kpi_net_followers') + ': ' + ctx.number(b.bars[i].value) }); },
        });
        list = b.bars.map(function (p) { return p.label + ': ' + ctx.number(p.value); });
      }
      return [err, chart, srList(list)];
    });
    return chartCard(ctx, { id: 'followers', q: ctx.t('results.q_followers'), sub: ctx.t('results.chart_followers'), body: body, sowhat: followersSoWhat(ctx, followers), testid: 'chart-followers' });
  }

  function followersSoWhat(ctx, followers) {
    var series = ctx.data('series');
    if (!series || !series.followers || series.followers.error) return null;
    var values = numericValues(series.followers);
    if (!values.length) return null;
    var gained = values.reduce(function (a, p) { return a + p.v; }, 0);
    if (gained < 0) return ctx.t('results.sowhat_followers_down', { N: ctx.number(-gained) });
    var jump = biggestJump(values);
    if (gained === 0 || !jump || jump.d <= 0) return ctx.t('results.sowhat_followers_flat');
    return ctx.t('results.sowhat_followers_up', { N: ctx.number(gained), DATE: ctx.date(jump.t, { day: 'numeric', month: 'long' }) });
  }

  function reachCard(ctx) {
    var sowhat = null;
    var body = bySection(ctx, 'series', function (series) {
      var s = series.reach || { values: [] };
      var values = numericValues(s);
      var err = s.error ? ctx.ui.errorBlock({ error: s.error, onRetry: function () { ctx.actions.refresh(); } }) : null;
      if (!values.length) {
        if (err) return [err];
        return [ctx.ui.emptyBlock({ text: ctx.t('results.chart_empty') })];
      }
      if (!err) {
        var best = values.reduce(function (a, p) { return p.v > a.v ? p : a; }, values[0]);
        var avg = OPS.util.avg(values.map(function (p) { return p.v; }));
        sowhat = ctx.t('results.sowhat_reach', { DATE: ctx.date(best.t, { weekday: 'long', day: 'numeric', month: 'long' }), N: ctx.number(best.v), AVG: ctx.number(Math.round(avg)) });
      }
      var b = bucket(ctx, values);
      return [
        err,
        b.weekly ? ctx.ui.h('p', { class: 'chart-note' }, ctx.t('results.per_week_note')) : null,
        barChart(ctx, b.bars, {
          label: ctx.t('results.q_reach'),
          info: function (i) {
            var p = b.bars[i];
            return Object.assign(dayInfo(ctx, p.t, p.tEnd), { value: p.value == null ? ctx.t('common.not_available') : ctx.t('tip.reach', { N: ctx.number(p.value) }) });
          },
        }),
        srList(b.bars.map(function (p) { return p.label + ': ' + ctx.number(p.value); })),
      ];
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
        info: function (hr) { return onlineInfo(ctx, grid, dow, hr); },
      }),
      h('p', { class: 'chart-note' }, peakSentence(ctx, grid, dow)));
  }

  // Followers online at a weekday and hour: the tooltip, and her posts around that hour.
  function onlineInfo(ctx, grid, dow, hr) {
    var v = grid.avg[dow][hr];
    var a = ctx.analysis;
    var count = a ? onlinePosts(ctx, a.list, Date.now(), dow, hr).length : null;
    return {
      title: ctx.t('create.plan_days.' + dayKey(dow)) + ' ' + timeLabel(ctx, hr),
      value: v == null ? ctx.t('common.not_available') : ctx.t('tip.online', { N: ctx.number(Math.round(v)) }),
      sample: v != null && grid.days[dow][hr] === 1 ? ctx.t('results.online_one_day') : null,
      count: count,
      key: 'online:' + dow + ':' + hr,
      open: function (opener) { onlineDrill(ctx, dow, hr, opener); },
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
        info: function (dow, hr) { return onlineInfo(ctx, grid, dow, hr); },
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
            count: c.n, key: 'slot:' + dow + ':' + hr,
            open: function (opener) { slotDrill(ctx, dow, hr, opener); },
          };
        },
      });
      return [
        h('ol', { class: 'slot-list' }, top.map(function (c) {
          return h('li', { class: 'slot-row', testid: 'slot-row' }, rowButton(ctx, 'slot:' + c.dow + ':' + c.hr, function (b) { slotDrill(ctx, c.dow, c.hr, b); }, [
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

  // The five best hashtags; "Show more" reveals up to 8 inside the card (SPEC-v1.1 6.2), so the card
  // stays as tall as the formats card beside it.
  var TAGS_FIRST = 5;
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
    charts: { line: lineChart, bars: barChart, heat: heatGrid },
    followerLine: followerLine,
    shared: { segment: segment, bestTime: bestTime, onlineFailed: onlineFailed, missingReason: missingReason, noBestTimeReason: noBestTimeReason, tileSpark: tileSpark, head: head, notConnected: notConnected, typeLabel: typeLabel, isSettled: isSettled, change: change, rateNote: rateNote, basedOnNote: basedOnNote, periodPosts: periodPosts },
    // The drill-down over her own posts (Home uses it for its tiles and its pull rows).
    drill: { kpi: kpiDrill, open: openPostsDrill, sorts: SORTS, periodOf: periodOf },
  };
})(window.OPS);

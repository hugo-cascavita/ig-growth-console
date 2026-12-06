// Weekly report (#/report): plain text for the owners, always the last 7 days.
// docs/design/SPEC.md section 10.5. Built only from report.* lines and the account's own numbers;
// a line whose number is missing is left out.
(function (OPS) {
  'use strict';

  var TITLE_MAX = 60;

  // week: {totals, prevTotals, prevError} for the last 7 days, loaded when she taps Create; error: {key, vars}.
  // req: the load in flight; an answer for an older request (or from before a reset) is dropped.
  var state;
  var req = 0;
  function fresh() { return { week: null, waiting: false, error: null }; }
  state = fresh();

  // Mode change, account change or erase: the old account's report is gone.
  function reset() { req += 1; state = fresh(); }

  // Sections the report reads; one whose load failed is left out of the text and named on screen.
  var SOURCES = [
    { name: 'profile', head: 'report.h_account' },
    { name: 'media', head: 'report.h_posts' },
    { name: 'comments', head: 'report.h_community' },
    { name: 'tagged', head: 'report.h_community' },
  ];

  function failedHeads(ctx) {
    var out = [];
    SOURCES.forEach(function (s) {
      var sec = ctx.section(s.name);
      if (sec && sec.status === 'error' && out.indexOf(s.head) < 0) out.push(s.head);
    });
    return out;
  }

  // Data of a section that loaded; null when it failed (never stale numbers under a fresh date).
  function okData(ctx, name) {
    var sec = ctx.section(name);
    return sec && sec.status !== 'error' ? sec.data : null;
  }

  function captionTitle(caption) {
    var line = String(caption || '').split('\n')[0].replace(/\s+/g, ' ').trim();
    return line.length > TITLE_MAX ? line.slice(0, TITLE_MAX - 1).trim() + '…' : line;
  }

  // Plain data for the text; everything is either a number, a date, a {key, vars} reference or null.
  function model(ctx, week, now) {
    var util = OPS.util;
    var a = ctx.analysis;
    var profile = okData(ctx, 'profile');
    var t = week && week.totals ? week.totals : null;
    var p = week && week.prevTotals ? week.prevTotals : null;
    // One window for the header, the totals (api.loadTotals asks Meta for util.windows), posts,
    // comments and tagged posts: the seven whole days that end yesterday (D14).
    var w = util.windows(now, 7);
    var from = w.since * 1000;
    var to = w.until * 1000 + 999;
    var inWindow = function (ms) { return ms >= from && ms <= to; };
    var mediaOk = okData(ctx, 'media');
    if (!mediaOk) a = null;
    var posts = a ? a.list.filter(function (m) { return inWindow(m.ts); }) : null;
    var best = null;
    (posts || []).forEach(function (m) {
      var r = OPS.analysis.rate(m);
      if (r != null && m.reach > 0 && (!best || r > best.rate)) best = { title: captionTitle(m.caption), rate: r };
    });
    var findings = null;
    if (a) {
      var res = a.result;
      if (res.status === 'too_few') findings = [res.notes.status];
      else {
        findings = res.keep.concat(res.stop).map(function (f) { return { key: f.stringKey, vars: f.vars }; });
        if (!findings.length && res.notes.keep) findings.push(res.notes.keep);
      }
    }
    // Comments that came in inside the window, by their own time. When some post's comments did
    // not load or were cut at the cap, the count is a floor ("at least").
    var cd = okData(ctx, 'comments');
    var comments = null;
    if (cd && Array.isArray(cd.received)) {
      var rec = cd.received.filter(function (c) { return inWindow(util.parseTime(c.t)); });
      comments = {
        received: rec.length,
        answered: rec.filter(function (c) { return c.answered; }).length,
        atLeast: !!(cd.failedPosts || cd.truncated),
      };
    }
    var tagged = okData(ctx, 'tagged');

    var nextMonday = util.mondayOf(util.addDays(util.localDay(now), 6));
    var nextSunday = util.addDays(nextMonday, 6);
    var planned = ctx.plan.list().filter(function (e) { return e.date >= nextMonday && e.date <= nextSunday && e.status !== 'skipped'; });
    var storyDays = {};
    planned.forEach(function (e) { if (e.format === 'story') storyDays[e.date] = true; });
    var keepTheme = a && a.result.keep.filter(function (f) { return f.dimension === 'pillar'; })[0];
    // N2: the one best-time rule, as Results shows it.
    var bestTime = OPS.screens.results.shared.bestTime(ctx, now);

    return {
      username: profile ? profile.username : null,
      // The days the window covers, named by the local day at their middle (a clock change can
      // move the window's edge by an hour).
      start: util.parseLocalDay(util.localDay(from + util.DAY_MS / 2)), end: util.parseLocalDay(util.localDay(to - util.DAY_MS / 2)),
      updatedAt: ctx.lastUpdated || null,
      followers: profile ? profile.followers_count : null,
      net: t && t.follows_and_unfollows != null ? t.follows_and_unfollows : null,
      reach: t && t.reach != null ? t.reach : null,
      prevReach: p && p.reach != null ? p.reach : null,
      // The previous 7 days failed to load: the reach line says so instead of "no previous period".
      prevError: week && week.prevError ? week.prevError : null,
      postsCount: posts ? posts.length : null,
      best: best,
      findings: findings,
      comments: comments,
      tagged: tagged ? tagged.filter(function (x) { return inWindow(util.parseTime(x.timestamp)); }).length : null,
      next: {
        // The weekly rhythm's Reels (plan.DEFAULT_RHYTHM), not what happens to be planned already.
        reels: OPS.plan.DEFAULT_RHYTHM.reel,
        theme: keepTheme ? { key: 'create.themes.' + keepTheme.value + '.label' } : null,
        bestTime: bestTime,
        // No best time because the followers-online load failed (not because there is no data).
        onlineFailed: !bestTime && OPS.screens.results.shared.onlineFailed(ctx),
        // Followers-online data with no hour from enough days yet (not "no data").
        onlineThin: !bestTime && OPS.screens.results.shared.noBestTimeReason(ctx, now) === 'online_thin',
        storyDays: Object.keys(storyDays).length,
      },
    };
  }

  // tr: {t, number, date} in the reader's language.
  function text(m, tr) {
    var change = OPS.screens.results.shared.change;
    var out = [];
    // sub: a line under the heading (the period the lines are about), or null.
    var section = function (headKey, lines, sub) {
      lines = lines.filter(Boolean);
      if (!lines.length) return;
      out.push('', tr.t(headKey));
      if (sub) out.push(sub);
      lines.forEach(function (l) { out.push('- ' + l); });
    };
    if (m.username) out.push(tr.t('report.report_title', { USERNAME: m.username }));
    out.push(tr.t('report.report_period', { START: tr.date(m.start, { day: 'numeric', month: 'long' }), END: tr.date(m.end, { day: 'numeric', month: 'long' }) }));
    if (m.updatedAt) out.push(tr.t('app.last_updated', { TIME: tr.date(m.updatedAt, { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) }));

    var prevFollowers = m.followers != null && m.net != null ? m.followers - m.net : null;
    section('report.h_account', [
      m.followers != null ? tr.t('report.line_followers', { N: tr.number(m.followers), CHANGE: change(tr, m.followers, prevFollowers).text }) : null,
      m.net != null ? tr.t('report.line_net_followers', { N: tr.number(m.net) }) : null,
      m.reach != null ? tr.t('report.line_reach', { N: tr.number(m.reach), CHANGE: change(tr, m.reach, m.prevReach, m.prevError).text }) : null,
    ]);

    var postLines = [];
    if (m.postsCount === 0) postLines.push(tr.t('report.line_no_posts'));
    else if (m.postsCount != null) {
      postLines.push(tr.t('report.line_posts_count', { N: tr.number(m.postsCount) }));
      if (m.best && m.best.title) postLines.push(tr.t('report.line_best_post', { POST_TITLE: m.best.title, RATE: tr.number(m.best.rate, 1) }));
    }
    section('report.h_posts', postLines);

    // M2: Keep and Stop look at the last 90 days (as on Home), not at this week.
    section('report.h_numbers', (m.findings || []).map(function (f) { return tr.t(f.key, f.vars); }), tr.t('app.range_90'));

    section('report.h_community', [
      !m.comments ? null
        : m.comments.atLeast ? tr.tn('report.line_comments_at_least', m.comments.received, { N: tr.number(m.comments.received) })
          : tr.t('report.line_comments', { N: tr.number(m.comments.received), ANSWERED: tr.number(m.comments.answered) }),
      m.tagged != null ? tr.tn('report.line_tagged', m.tagged, { N: tr.number(m.tagged) }) : null,
    ]);

    var n = m.next;
    section('report.h_next_week', [
      n.reels && n.theme ? tr.tn('report.next_week_1', n.reels, { N: tr.number(n.reels), THEME: n.theme }) : null,
      n.bestTime ? OPS.script.bestTimeText(n.bestTime, { t: tr.t, formatTime: tr.time }, 'report.next_week_2')
        : n.onlineFailed ? tr.t('create.best_time_online_failed') : n.onlineThin ? tr.t('create.best_time_online_thin') : null,
      n.storyDays ? tr.tn('report.next_week_4', n.storyDays, { N: tr.number(n.storyDays) }) : null,
    ]);

    out.push('', tr.t('report.footer'));
    return out.join('\n');
  }

  function done(ctx) {
    state.waiting = false;
    if (!ctx.route || ctx.route.screen !== 'report') return;
    ctx.rerender();
    var target = document.querySelector('[data-testid="report-text"], [data-testid="screen-report"] .error-block');
    if (target) { target.setAttribute('tabindex', '-1'); target.classList.add('app-focus'); target.focus(); }
  }

  // Always the last 7 days, loaded on its own: the selected period is left alone. If the load
  // fails the report says so; it never falls back to another period's numbers.
  function create(ctx) {
    var mine = ++req;
    state.waiting = true;
    state.error = null;
    ctx.rerender();
    ctx.actions.loadTotals(7).then(function (r) {
      if (mine !== req) return;
      state.week = { totals: r.totals, prevTotals: r.prevTotals, prevError: r.prevError || null, at: Date.now() };
      done(ctx);
    }, function (e) {
      if (mine !== req) return;
      state.week = null;
      state.error = ctx.errorOf(e);
      done(ctx);
    });
  }

  function render(root, ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var parts = [h('div', { class: 'page-head' }, h('h1', null, ctx.t('report.title')), h('p', { class: 'page-sub' }, ctx.t('report.help')))];
    if (ctx.mode === 'none') {
      ui.append(root, parts.concat([OPS.screens.results.shared.notConnected(ctx)]));
      return;
    }
    var media = ctx.section('media');
    var createBtn = function (variant) {
      return ui.button({ label: ctx.t('report.btn_create'), variant: variant, testid: 'report-create', onClick: function () { create(ctx); } });
    };
    if (state.waiting || (!ctx.analysis && media.status !== 'error')) {
      parts.push(ui.card({ body: [ui.loadingBlock({ text: ctx.t('app.loading_report'), lines: 8 })] }));
    } else if (!state.week) {
      if (state.error) parts.push(ui.errorBlock({ error: state.error, onRetry: function () { create(ctx); } }));
      else if (media.status === 'error') parts.push(ui.errorBlock({ error: media.error, onRetry: function () { ctx.actions.refresh(); } }));
      parts.push(ui.card({ body: [ui.emptyBlock({ icon: 'report', text: ctx.t('report.empty'), action: createBtn('primary') })] }));
    } else {
      var body = text(model(ctx, state.week, state.week.at || Date.now()), ctx);
      var copy = ui.button({
        label: ctx.t('report.btn_copy'), icon: 'copy', variant: 'primary', testid: 'report-copy',
        onClick: function () { ui.copyText(body).then(function (ok) { ctx.toast(ctx.t(ok ? 'app.toast_copied' : 'errors.unknown')); }); },
      });
      var share = ui.button({
        label: ctx.t('common.share'), icon: 'share', variant: 'secondary', testid: 'report-share',
        onClick: function () {
          ui.share({ title: ctx.t('report.title'), text: body }).then(function (r) {
            if (r === 'copied') ctx.toast(ctx.t('app.toast_copied'));
            else if (r === 'failed') ctx.toast(ctx.t('errors.unknown'));
          });
        },
      });
      if (media.status === 'error') parts.push(ui.errorBlock({ error: media.error, onRetry: function () { ctx.actions.refresh(); } }));
      var left = failedHeads(ctx);
      parts.push(ui.card({
        testid: 'report-card',
        body: [
          left.length ? ui.banner({
            variant: 'warn', compact: true, testid: 'report-left-out',
            text: ctx.t('report.sections_left_out', { LIST: left.map(function (k) { return ctx.t(k); }).join(', ') }),
          }) : null,
          h('div', { class: 'report-text', testid: 'report-text' }, body)],
        footer: [copy, share, createBtn('quiet')],
      }));
    }
    ui.append(root, parts);
  }

  (OPS.screens = OPS.screens || {}).report = { render: render, reset: reset, text: text, model: model };
})(window.OPS);

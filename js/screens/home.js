// Home (#/home): three actions, Keep doing / Stop doing / Pulling people in, week at a glance.
// docs/design/SPEC.md section 6.
(function (OPS) {
  'use strict';

  var TYPE_KEYS = { reel: 'common.type_reel', carousel: 'common.type_carousel', post: 'common.type_image', story: 'common.type_story' };

  function greetingKey(hour) {
    if (hour >= 5 && hour < 12) return 'home.greeting_morning';
    if (hour >= 12 && hour < 19) return 'home.greeting_afternoon';
    return 'home.greeting_evening';
  }

  function head(ctx) {
    var h = ctx.ui.h;
    return h('div', { class: 'page-head' },
      h('h1', null, ctx.t(greetingKey(new Date().getHours()))),
      h('p', { class: 'page-sub' }, ctx.t('home.greeting_subline')),
      ctx.mode === 'none' ? h('a', { href: '#/start', class: 'quiet-link' }, ctx.t('home.link_start_here')) : null);
  }

  function welcome(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    if (ctx.settings.welcomeDismissed || ctx.mode === 'live') return null;
    return ui.card({
      title: ctx.t('home.welcome_title'), headId: 'home-welcome', testid: 'welcome-card', cls: 'home-welcome',
      body: [h('div', { class: 'stack' }, h('p', null, ctx.t('home.welcome_text')), h('p', { class: 'soft' }, ctx.t('home.welcome_hint')))],
      footer: [
        ui.linkButton({ href: '#/start', label: ctx.t('home.welcome_btn_start_here'), variant: 'secondary' }),
        ui.button({ label: ctx.t('home.welcome_btn_dismiss'), variant: 'quiet', onClick: function () { ctx.setSetting('welcomeDismissed', true); ctx.rerender(); } }),
      ],
    });
  }

  function actionsBlock(ctx) {
    var ui = ctx.ui;
    var n = ctx.unanswered;
    return ui.h('div', { class: 'grid grid-3 home-actions' },
      ui.linkCard({ href: '#/create', icon: 'create', navy: true, title: ctx.t('home.card_create_title'), desc: ctx.t('home.card_create_desc'), trailing: ctx.t('home.card_create_btn'), testid: 'action-create' }),
      ui.linkCard({ href: '#/results', icon: 'results', title: ctx.t('home.card_results_title'), desc: ctx.t('home.card_results_desc'), trailing: ctx.t('home.card_results_btn'), testid: 'action-results' }),
      ui.linkCard({
        href: '#/comments', icon: 'comment', title: ctx.t('home.card_comments_title'), desc: ctx.t('home.card_comments_desc'),
        trailing: ctx.t('home.card_comments_btn'), badge: n ? ctx.t('home.card_comments_badge', { N: n }) : null, testid: 'action-comments',
      }));
  }

  function notConnected(ctx) {
    var ui = ctx.ui;
    return ui.card({
      title: ctx.t('home.not_connected_title'), headId: 'home-nc', testid: 'not-connected',
      body: [ui.h('p', null, ctx.t('home.not_connected_text'))],
      footer: [
        ui.linkButton({ href: '#/start', label: ctx.t('connect.btn_connect'), variant: 'primary' }),
        ui.button({ label: ctx.t('connect.btn_demo'), variant: 'secondary', onClick: function () { ctx.actions.enterDemo(); } }),
      ],
    });
  }

  function keepAction(ctx, f) {
    var ui = ctx.ui;
    if (f.dimension === 'format') return ui.linkButton({ href: '#/create?format=' + encodeURIComponent(f.value), label: ctx.t('create.btn_get_ideas'), variant: 'quiet' });
    if (f.dimension === 'pillar') return ui.linkButton({ href: '#/create?pillar=' + encodeURIComponent(f.value), label: ctx.t('create.btn_get_ideas'), variant: 'quiet' });
    if (f.dimension === 'slot') return ui.linkButton({ href: '#/plan', label: ctx.t('create.btn_add_to_plan'), variant: 'quiet' });
    return null;
  }

  function finding(ctx, f, kind) {
    return ctx.ui.insightCard({
      kind: kind, testid: kind + '-item', text: ctx.t(f.stringKey, f.vars),
      sample: ctx.tn('home.sample_size', f.n, { N: f.n }), action: kind === 'keep' ? keepAction(ctx, f) : null,
    });
  }

  function note(ctx, n) { return n ? ctx.ui.insightCard({ kind: 'info', text: ctx.t(n.key, n.vars) }) : null; }

  // M2: Keep and Stop always look at the last 90 days (analysis.whatToDo); each card says so,
  // whatever period the glance shows.
  function period(ctx) { return ctx.ui.h('p', { class: 'soft small', testid: 'insight-period' }, ctx.t('app.range_90')); }

  function keepStop(ctx, result) {
    var ui = ctx.ui;
    var tooFew = result.status === 'too_few';
    return [
      ui.card({
        title: ctx.t('home.keep_title'), headId: 'home-keep', testid: 'keep-block',
        body: [period(ctx), ui.h('div', null, tooFew ? note(ctx, result.notes.status) : result.keep.map(function (f) { return finding(ctx, f, 'keep'); }), tooFew ? null : note(ctx, result.notes.keep))],
      }),
      ui.card({
        title: ctx.t('home.stop_title'), headId: 'home-stop', testid: 'stop-block',
        body: [period(ctx), ui.h('div', null, tooFew ? note(ctx, result.notes.status) : result.stop.map(function (f) { return finding(ctx, f, 'stop'); }), tooFew ? null : note(ctx, result.notes.stop))],
      }),
    ];
  }

  // The pull list of the selected period (analysis.pullingFor); the drill-down reads it again.
  function pullRes(ctx, list, now) {
    var profile = ctx.data('profile');
    return OPS.analysis.pullingFor(list, { followers: profile ? profile.followers_count : null, now: now, since: now - ctx.range * OPS.util.DAY_MS });
  }

  // SPEC-v1.1 6.1: a compact row (thumbnail, type, date, one line of caption, the numbers, a
  // chevron) that opens the drill-down with this post first, then the other two; "Make another like
  // this" (what "Use as inspiration" was) sits in the panel.
  function pullItem(ctx, p, rawById) {
    var ui = ctx.ui;
    var h = ui.h;
    var m = p.media;
    var raw = rawById[m.id] || {};
    var caption = (m.caption || '').split('\n')[0];
    var type = ctx.t(TYPE_KEYS[m.format] || 'common.type_image');
    var key = 'post:' + m.id;
    // text: the formatted number, or null when Instagram sent none.
    var metric = function (text, label) {
      return h('span', { class: 'metric' }, text != null ? h('b', null, text) : h('span', { class: 'soft' }, ctx.t('common.not_available')), ' ', label);
    };
    var btn = h('button', { type: 'button', class: 'row-btn pull-row' },
      // The row's own text names it; the picture inside the button stays out of that name.
      ui.thumb(raw.thumbnail_url || raw.media_url, ''),
      h('span', { class: 'pull-main' },
        h('span', { class: 'post-meta' }, h('span', { class: 'meta-chip' }, type), h('span', { class: 'post-date' }, ctx.date(m.ts, { day: 'numeric', month: 'short' }))),
        caption ? h('span', { class: 'post-caption' }, caption) : null,
        h('span', { class: 'metrics' },
          metric(typeof m.saves === 'number' ? ctx.number(m.saves) : null, ctx.t('posts.col_saves')),
          metric(typeof m.shares === 'number' ? ctx.number(m.shares) : null, ctx.t('posts.col_shares')),
          metric(p.per100 == null ? null : ctx.number(Math.round(p.per100)), ctx.t('posts.col_reach_vs_followers')))),
      ui.icon('chev', 'row-chev'), ui.srOnly(', ' + ctx.t('drill.open_hint')));
    ui.drillOpener(btn, key);
    btn.addEventListener('click', function () { pullDrill(ctx, m.id, btn); });
    return h('li', { testid: 'pull-item' }, btn);
  }

  // The drill-down of a pull row: the three posts of the list, the tapped one first, each with
  // the reason it is pulling people in. When the period had too few posts and the list fell back
  // to her latest posts, the meta line says "your latest posts" (not the period) with the same note
  // as the card.
  function pullDrill(ctx, id, opener) {
    var reasons = {};
    OPS.screens.results.drill.open(ctx, {
      key: 'post:' + id, sort: 'per100', lead: id, noSummary: true, noSmall: true,
      sorts: ['per100'].concat(OPS.screens.results.drill.sorts),
      title: function () { return ctx.t('home.pull_title'); },
      range: function (list, now) { return pullRes(ctx, list, now).latest ? { key: 'home.pull_latest_range' } : { key: 'app.range_' + ctx.range }; },
      notes: function (list, now) {
        var res = pullRes(ctx, list, now);
        return [res.latest ? ctx.t('home.pull_latest_note', { N: res.from }) : null];
      },
      pick: function (list, now) {
        var res = pullRes(ctx, list, now);
        res.items.forEach(function (p) { reasons[p.media.id] = p.reason; });
        return res.items.map(function (p) { return p.media; });
      },
      noteOf: function (m) { var r = reasons[m.id]; return r ? ctx.t(r.key, r.vars) : null; },
    }, opener);
  }

  // Limited to the selected period; with too few posts there, the latest ones, saying so.
  function pulling(ctx, list) {
    var ui = ctx.ui;
    var rawById = {};
    (ctx.data('media').media || []).forEach(function (r) { rawById[r.id] = r; });
    var now = Date.now();
    var res = pullRes(ctx, list, now);
    return ui.card({
      title: ctx.t('home.pull_title'), headId: 'home-pull', testid: 'pull-block', cls: 'pull-card',
      body: [
        // R3: N is how many posts the list was drawn from, not how many it shows.
        res.latest ? ui.h('p', { class: 'soft small', testid: 'pull-latest' }, ctx.t('home.pull_latest_note', { N: res.from })) : null,
        res.items.length
          ? ui.h('ul', { class: 'pull-list' }, res.items.map(function (p) { return pullItem(ctx, p, rawById); }))
          // Posts exist but none is 48 h old with its numbers yet: "no data yet", not "no posts".
          : ui.emptyBlock({ text: ctx.t(list && list.length ? 'results.empty_title' : 'posts.empty'), testid: 'pull-empty' })],
    });
  }

  // The change line under a Home tile: the same rule as Results and the weekly report
  // (results.shared.change: no percentage against a previous value of 0 or below; a previous period
  // that failed to load is said as such). No number this period: no line, the tile says why.
  function change(ctx, cur, prev, prevError) {
    if (cur == null) return null;
    return OPS.screens.results.shared.change(ctx, cur, prev, prevError);
  }

  // R2: the same "saves and shares per 100 people reached" as Results (analysis.periodRates):
  // the per-post median for the period. No change line unless the period before is fully loaded.
  function rateCard(ctx, now) {
    var label = ctx.t('tile.label_rate_short');
    var media = ctx.data('media');
    if (!ctx.analysis) {
      var failed = ctx.section('media').status === 'error';
      return ctx.ui.kpiCard({ label: label, loading: !failed, reason: failed ? OPS.screens.results.shared.missingReason(ctx, { section: 'media' }) : null, testid: 'glance-rate' });
    }
    var r = OPS.analysis.periodRates(ctx.analysis.list, { now: now, range: ctx.range, complete: !!(media && media.complete) });
    // B2: fewer than r.minN settled posts in the period: no number and no change line, the count.
    return ctx.ui.kpiCard({
      drill: r.cur != null || r.curN > 0 ? OPS.screens.results.drill.kpi(ctx, 'rate', 'tile.label_rate_short') : null,
      label: label, testid: 'glance-rate', help: ctx.t('results.kpi_save_share_rate_help'), value: r.cur == null ? null : ctx.number(r.cur, 1),
      note: r.enough ? null : OPS.screens.results.shared.rateNote(ctx, r),
      change: r.comparable ? change(ctx, r.cur, r.prev) : null,
      spark: OPS.screens.results.shared.tileSpark(ctx, 'rate', now),
    });
  }

  // The numbers strip (SPEC-v1.1 6.1): straight under the three actions on every width, four tiles
  // with their trend lines (results.shared.tileSpark: the series every screen already loads, no
  // request of its own). Totals still loading: four skeleton tiles of the same size. Totals failed
  // with nothing kept: the tiles say they could not load and the error sits under them.
  function glance(ctx) {
    var ui = ctx.ui;
    var sec = ctx.section('totals');
    var profile = ctx.data('profile');
    var shared = OPS.screens.results.shared;
    var now = Date.now();
    var retry = function () { ctx.actions.refresh(); };
    var kpis;
    var noData = false;
    if (!sec.data && sec.status !== 'error') {
      kpis = ['home.glance_followers', 'home.glance_net_followers', 'home.glance_reach', 'tile.label_rate_short'].map(function (k) {
        return ui.kpiCard({ label: ctx.t(k), loading: true });
      });
    } else {
      var cur = (sec.data && sec.data.totals) || {};
      var prev = (sec.data && sec.data.prevTotals) || {};
      var prevError = (sec.data && sec.data.prevError) || null;
      var why = shared.missingReason;
      // Each tile opens the posts behind it (SPEC-v1.1 4.1); a tile with no number only when the
      // period has posts to show.
      var havePosts = (shared.periodPosts(ctx, now) || []).length > 0;
      var drill = function (id, value, labelKey) { return value != null || havePosts ? OPS.screens.results.drill.kpi(ctx, id, labelKey) : null; };
      var fol = profile ? profile.followers_count : null;
      kpis = [
        ui.kpiCard({
          label: ctx.t('home.glance_followers'), value: fol == null ? null : ctx.number(fol), reason: why(ctx, { section: 'profile' }),
          spark: shared.tileSpark(ctx, 'followers', now), drill: drill('followers', fol, 'home.glance_followers'),
        }),
        ui.kpiCard({
          label: ctx.t('home.glance_net_followers'), value: cur.follows_and_unfollows == null ? null : ctx.number(cur.follows_and_unfollows),
          reason: why(ctx, { section: 'totals', metric: 'follows_and_unfollows' }), change: change(ctx, cur.follows_and_unfollows, prev.follows_and_unfollows, prevError),
          spark: shared.tileSpark(ctx, 'net', now), drill: drill('net', cur.follows_and_unfollows, 'home.glance_net_followers'),
        }),
        ui.kpiCard({
          label: ctx.t('home.glance_reach'), value: cur.reach == null ? null : ctx.number(cur.reach), reason: why(ctx, { section: 'totals', metric: 'reach' }),
          change: change(ctx, cur.reach, prev.reach, prevError), spark: shared.tileSpark(ctx, 'reach', now), drill: drill('reach', cur.reach, 'home.glance_reach'),
        }),
        rateCard(ctx, now),
      ];
      // Nothing came at all: no figure for the period and no posts in it (a 0 is a number, and one
      // missing figure is said on its own tile). A load that failed says so instead.
      noData = !!sec.data && sec.status !== 'error' && fol == null && cur.reach == null && cur.follows_and_unfollows == null && !havePosts;
    }
    // Numbers kept from before a failed reload are shown under the error, not passed off as fresh;
    // with nothing kept, the error follows the tiles.
    var failed = sec.status === 'error' ? ui.errorBlock({ error: sec.error, onRetry: retry }) : null;
    // S5: the saves-and-shares number comes from the posts; posts kept from before a failed reload
    // get the same marker (once, when the totals did not already show this error).
    var media = ctx.section('media');
    var mediaStale = media.data && media.status === 'error' && !(failed && sec.error && media.error && sec.error.key === media.error.key)
      ? ui.h('div', { testid: 'glance-rate-stale' }, ui.errorBlock({ error: media.error, onRetry: retry })) : null;
    return ui.h('section', { class: 'stack home-glance', 'aria-labelledby': 'home-glance', testid: 'glance-block' },
      ui.h('div', { class: 'glance-head' },
        // M11: the heading names the period shown ("This week at a glance" only for 7 days).
        ui.h('h2', { id: 'home-glance', testid: 'glance-title' }, ctx.t(ctx.range === 7 ? 'home.glance_title' : 'app.range_' + ctx.range)),
        ui.h('div', { class: 'glance-meta' }, ctx.rangeControl('phone-only'), ctx.updatedLine())),
      sec.data ? failed : null,
      mediaStale,
      noData ? ui.h('p', { class: 'soft', testid: 'glance-no-data' }, ctx.t('home.glance_no_data')) : null,
      ui.tiles(kpis, { cls: 'glance-grid' }),
      sec.data ? null : failed,
      ctx.analysis ? shared.basedOnNote(ctx, now) : null);
  }

  function install(ctx) {
    var ui = ctx.ui;
    if (!ctx.install.available) return null;
    return ui.card({
      title: ctx.t('app.install_title'), headId: 'home-install', testid: 'install-card',
      body: [ui.h('p', null, ctx.t(ctx.install.canPrompt ? 'app.install_text_android' : ctx.install.ios ? 'app.install_text_ios' : 'app.install_hint_fallback'))],
      footer: [
        ctx.install.canPrompt ? ui.button({ label: ctx.t('app.install_btn'), variant: 'primary', onClick: function () { ctx.install.prompt(); ctx.rerender(); } }) : null,
        ui.button({ label: ctx.t('home.welcome_btn_dismiss'), variant: 'quiet', onClick: function () { ctx.install.dismiss(); ctx.rerender(); } }),
      ],
    });
  }

  // Keep / Stop on the left, the pull list on the right (SPEC-v1.1 6.1; css: .home-columns). While
  // the posts load, one loading card holds the whole block; a failed load with nothing kept shows
  // its error there. The number tiles sit above this block, so nothing above it moves.
  function insights(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var sec = ctx.section('media');
    var a = ctx.analysis;
    var retry = function () { ctx.actions.refresh(); };
    if (!a) {
      if (sec.status === 'error') return h('div', { class: 'home-columns' }, ui.errorBlock({ error: sec.error, onRetry: retry }));
      return h('div', { class: 'home-columns' }, ui.card({ cls: 'home-loading', body: [ui.loadingBlock({ text: ctx.t('app.loading_instagram'), lines: 6 })] }));
    }
    return h('div', { class: 'home-columns' },
      sec.status === 'error' ? ui.errorBlock({ error: sec.error, onRetry: retry }) : null,
      h('div', { class: 'home-left' }, keepStop(ctx, a.result)),
      h('div', { class: 'home-right' }, pulling(ctx, a.list)));
  }

  function render(root, ctx) {
    var ui = ctx.ui;
    // The welcome card follows the actions in the DOM; from 600 px CSS lifts it above them.
    var parts = [head(ctx), actionsBlock(ctx), welcome(ctx)];
    if (ctx.mode === 'none') parts.push(notConnected(ctx));
    else parts.push(glance(ctx), insights(ctx));
    parts.push(install(ctx));
    ui.append(root, parts);
  }

  (OPS.screens = OPS.screens || {}).home = { render: render };
})(window.OPS);

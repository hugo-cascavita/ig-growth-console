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

  function pullItem(ctx, p, rawById) {
    var ui = ctx.ui;
    var m = p.media;
    var raw = rawById[m.id] || {};
    var caption = (m.caption || '').split('\n')[0];
    var type = ctx.t(TYPE_KEYS[m.format] || 'common.type_image');
    var q = 'format=' + encodeURIComponent(m.format) + (m.pillar ? '&pillar=' + encodeURIComponent(m.pillar) : '') + '&basis=' + encodeURIComponent(m.id);
    var num = function (v) { return typeof v === 'number' ? ctx.number(v) : ctx.t('common.not_available'); };
    return ui.postCard({
      testid: 'pull-item', thumbUrl: raw.thumbnail_url || raw.media_url, alt: caption.slice(0, 80) || type,
      type: type, date: ctx.date(m.ts, { day: 'numeric', month: 'short' }), caption: caption,
      metrics: [
        { value: num(m.saves), label: ctx.t('posts.col_saves') },
        { value: num(m.shares), label: ctx.t('posts.col_shares') },
        { value: p.per100 == null ? ctx.t('common.not_available') : ctx.number(Math.round(p.per100)), label: ctx.t('posts.col_reach_vs_followers') },
      ],
      reason: ctx.t(p.reason.key, p.reason.vars),
      // Quiet links: the list stays three compact rows (css: .pull-list) beside Keep and Stop.
      actions: [
        ui.linkButton({ href: '#/create/ideas?' + q, label: ctx.t('peers.btn_use_as_inspiration'), variant: 'quiet' }),
        ui.instagramLink(m.permalink, ctx.t('posts.btn_open_post')),
      ],
    });
  }

  // Limited to the selected period; with too few posts there, the latest ones, saying so.
  function pulling(ctx, list) {
    var ui = ctx.ui;
    var rawById = {};
    (ctx.data('media').media || []).forEach(function (r) { rawById[r.id] = r; });
    var profile = ctx.data('profile');
    var now = Date.now();
    var res = OPS.analysis.pullingFor(list, { followers: profile ? profile.followers_count : null, now: now, since: now - ctx.range * OPS.util.DAY_MS });
    return ui.card({
      title: ctx.t('home.pull_title'), headId: 'home-pull', testid: 'pull-block', cls: 'pull-card',
      body: [
        // R3: N is how many posts the list was drawn from, not how many it shows.
        res.latest ? ui.h('p', { class: 'soft small', testid: 'pull-latest' }, ctx.t('home.pull_latest_note', { N: res.from })) : null,
        res.items.length
          ? ui.h('div', { class: 'pull-list' }, res.items.map(function (p) { return pullItem(ctx, p, rawById); }))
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
    if (!sec.data && sec.status !== 'error') {
      kpis = ['home.glance_followers', 'home.glance_net_followers', 'home.glance_reach', 'tile.label_rate_short'].map(function (k) {
        return ui.kpiCard({ label: ctx.t(k), loading: true });
      });
    } else {
      var cur = (sec.data && sec.data.totals) || {};
      var prev = (sec.data && sec.data.prevTotals) || {};
      var prevError = (sec.data && sec.data.prevError) || null;
      var why = shared.missingReason;
      kpis = [
        ui.kpiCard({
          label: ctx.t('home.glance_followers'), value: profile ? ctx.number(profile.followers_count) : null, reason: why(ctx, { section: 'profile' }),
          spark: shared.tileSpark(ctx, 'followers', now),
        }),
        ui.kpiCard({
          label: ctx.t('home.glance_net_followers'), value: cur.follows_and_unfollows == null ? null : ctx.number(cur.follows_and_unfollows),
          reason: why(ctx, { section: 'totals', metric: 'follows_and_unfollows' }), change: change(ctx, cur.follows_and_unfollows, prev.follows_and_unfollows, prevError),
          spark: shared.tileSpark(ctx, 'net', now),
        }),
        ui.kpiCard({
          label: ctx.t('home.glance_reach'), value: cur.reach == null ? null : ctx.number(cur.reach), reason: why(ctx, { section: 'totals', metric: 'reach' }),
          change: change(ctx, cur.reach, prev.reach, prevError), spark: shared.tileSpark(ctx, 'reach', now),
        }),
        rateCard(ctx, now),
      ];
    }
    // Reach missing or zero: Meta has nothing for the period yet.
    var reach = sec.data && sec.data.totals ? sec.data.totals.reach : null;
    var noData = !!sec.data && (reach == null || reach === 0);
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
      noData ? ui.h('p', { class: 'soft' }, ctx.t('home.glance_no_data')) : null,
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

// Other clubs (#/peers): the club's list of peer accounts, a benchmark against her own account and
// their best posts of the last 30 days. SPEC 10.3. Meta gives likes and comments for other
// accounts, never their reach, so nothing here is a reach figure.
(function (root, factory) {
  var screen = factory();
  if (typeof module === 'object' && module.exports) module.exports = screen;
  else (root.OPS.screens = root.OPS.screens || {}).peers = screen;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var MAX_PEERS = 12;
  var DAY_MS = 86400000;
  var TYPE_KEYS = { reel: 'common.type_reel', carousel: 'common.type_carousel', post: 'common.type_image', story: 'common.type_story' };

  // Per handle: {status: 'loading'|'ok'|'error', account, media, error, at}. Instagram answers stay
  // in memory only (docs/SCREENS.md). The demo list lives here too, never in her saved list.
  // results is keyed by a username she typed ("constructor" is a valid one): no prototype.
  var st;
  function fresh() { return { mode: null, results: Object.create(null), demoList: null, updating: false, classify: null, regions: null }; }
  st = fresh();

  // Mode change, account change or erase: one account's peer numbers never show under another.
  function reset() { st = fresh(); }

  // '@Club.Name', 'https://www.instagram.com/club.name/?hl=es' -> 'club.name'; anything that is not
  // an Instagram username (letters, digits, dots, underscores, up to 30) -> null.
  function normalizeHandle(raw) {
    var s = String(raw || '').trim().replace(/^https?:\/\//i, '');
    var link = /^(www\.)?instagram\.com\/([^/?#]*)/i.exec(s);
    s = (link ? link[2] : s).replace(/^@/, '').toLowerCase();
    return /^[a-z0-9._]{1,30}$/.test(s) && !/^\.|\.$|\.\./.test(s) ? s : null;
  }

  function list(ctx) {
    if (ctx.isDemo) return st.demoList || (st.demoList = ctx.core.demo.PEERS.slice());
    return ctx.lists.peers.slice();
  }

  function setList(ctx, handles) {
    if (ctx.isDemo) st.demoList = handles;
    else ctx.update(function (d) { d.lists.peers = handles; });
  }

  function head(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    return h('div', { class: 'page-head' },
      h('a', { href: '#/more', class: 'quiet-link back-link' }, ui.icon('back'), ctx.t('nav.menu')),
      h('h1', null, ctx.t('peers.title')),
      h('p', { class: 'page-sub' }, ctx.t('peers.help')));
  }

  function loadOne(ctx, handle) {
    var mine = st;
    var old = st.results[handle] || {};
    st.results[handle] = Object.assign({}, old, { status: 'loading', error: null });
    paintClubs(ctx);
    // An answer that arrives after a reset belongs to the old account or mode: dropped.
    return ctx.actions.loadPeer(handle).then(function (r) {
      if (mine === st) st.results[handle] = { status: 'ok', account: r.account, media: r.media, error: null, at: Date.now() };
    }, function (e) {
      if (mine === st) st.results[handle] = Object.assign({}, old, { status: 'error', error: ctx.errorOf(e) });
    }).then(function () { if (mine === st) paintClubs(ctx); });
  }

  // One account at a time; a failure is kept on its own card and the next one still loads.
  function updateAll(ctx) {
    if (st.updating) return;
    var mine = st;
    st.updating = true;
    list(ctx).reduce(function (p, handle) {
      return p.then(function () { if (mine === st) return loadOne(ctx, handle); });
    }, Promise.resolve()).then(function () {
      if (mine !== st) return;
      st.updating = false;
      paintClubs(ctx);
    });
  }

  function addForm(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var input = h('input', {
      class: 'input', type: 'text', inputmode: 'text', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false',
      placeholder: ctx.t('peers.field_placeholder'), testid: 'peer-input',
    });
    var field = ui.field({ label: ctx.t('peers.field_label'), control: input });
    var add = ui.button({ label: ctx.t('peers.btn_add'), variant: 'secondary', type: 'submit', icon: 'plus', testid: 'peer-add' });
    var form = h('form', { class: 'inline-form', novalidate: true, testid: 'peer-form' }, field, add);
    var added = function (handle) {
      input.value = '';
      ctx.toast(ctx.t('peers.added_toast', { USERNAME: handle }));
    };
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (add.getAttribute('aria-busy') === 'true') return;
      var handle = normalizeHandle(input.value);
      var handles = list(ctx);
      var error = !handle ? ctx.t('peers.invalid_username')
        : handles.indexOf(handle) >= 0 ? ctx.t('peers.already_added')
          : handles.length >= MAX_PEERS ? ctx.t('peers.max_reached', { N: MAX_PEERS }) : null;
      field.setError(error);
      if (error) { input.focus(); return; }
      if (ctx.mode === 'none') {
        setList(ctx, handles.concat(handle));
        added(handle);
        paintClubs(ctx);
        return;
      }
      // M5: looked up first; an account Instagram cannot find (or a lookup that fails) is not added.
      var mine = st;
      ui.setBusy(add, true);
      ctx.actions.loadPeer(handle).then(function (r) {
        ui.setBusy(add, false);
        if (mine !== st) return;
        var now = list(ctx);
        if (now.indexOf(handle) < 0) setList(ctx, now.concat(handle));
        st.results[handle] = { status: 'ok', account: r.account, media: r.media, error: null, at: Date.now() };
        added(handle);
        paintClubs(ctx);
      }, function (err) {
        ui.setBusy(add, false);
        if (mine !== st || (err && err.stale)) return;
        var x = ctx.errorOf(err);
        field.setError(ctx.errorText(x.key, x.vars));
        input.focus();
      });
    });
    return ui.card({ body: [form] });
  }

  function stat(ctx, label, value, extra) {
    var h = ctx.ui.h;
    return h('div', { class: 'peer-stat' },
      h('dt', null, label),
      h('dd', null, h('span', { class: 'num peer-value' }, value == null ? ctx.t('common.not_available') : value), extra || null));
  }

  function stats(ctx, s) {
    var h = ctx.ui.h;
    var has = s.posts30 > 0 && !s.likesHidden;
    var perPost = has ? (s.avgLikes || 0) + (s.avgComments || 0) : null;
    var split = has ? h('span', { class: 'small soft peer-split' },
      ctx.number(Math.round(s.avgLikes || 0)) + ' ' + ctx.t('posts.col_likes') + ' · ' + ctx.number(Math.round(s.avgComments || 0)) + ' ' + ctx.t('posts.col_comments')) : null;
    return h('dl', { class: 'peer-stats' },
      stat(ctx, ctx.t('peers.col_followers'), ctx.number(s.followers)),
      stat(ctx, ctx.t('peers.col_posts_week'), ctx.number(s.perWeek, 1)),
      stat(ctx, ctx.t('peers.col_interaction'), perPost == null ? null : ctx.number(Math.round(perPost)), split),
      stat(ctx, ctx.t('peers.col_per_100_followers'), has && s.er != null ? ctx.number(s.er * 100, 1) : null));
  }

  function ownCard(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var profile = ctx.section('profile');
    var media = ctx.section('media');
    var body;
    if (profile.data && media.data) {
      var s = ctx.core.analysis.summarizeAccount(profile.data, media.data.media || [], Date.now());
      body = [h('p', { class: 'small soft' }, '@' + (s.username || '')), stats(ctx, s)];
    } else if (profile.status === 'error' || media.status === 'error') {
      body = [ui.errorBlock({ error: (profile.status === 'error' ? profile : media).error, onRetry: function () { ctx.actions.refresh(); } })];
    } else {
      body = [ui.loadingBlock({ text: ctx.t('app.loading_instagram') })];
    }
    return ui.card({ title: ctx.t('peers.row_you'), level: 3, headId: 'peer-you', cls: 'peer-card peer-you', testid: 'peer-you', body: body });
  }

  function clubCard(ctx, handle) {
    var ui = ctx.ui;
    var h = ui.h;
    var r = st.results[handle] || {};
    var body = [];
    if (r.status === 'error') body.push(ui.errorBlock({ error: r.error, onRetry: function () { loadOne(ctx, handle); } }));
    if (r.status === 'loading') body.push(ui.loadingBlock({ lines: 2 }));
    if (r.account && r.status !== 'loading') {
      var s = ctx.core.analysis.summarizeAccount(r.account, r.media || [], Date.now());
      body.push(stats(ctx, s));
      if (s.likesHidden) body.push(h('p', { class: 'small soft' }, ctx.t('peers.likes_hidden')));
      body.push(h('p', { class: 'small soft' }, ctx.t('peers.last_checked', { TIME: ctx.agoRef(r.at) })));
    }
    var update = ui.button({
      label: ctx.t('peers.btn_update'), variant: 'quiet', icon: 'refresh', ariaLabel: ctx.t('peers.btn_update') + ' @' + handle,
      onClick: function () { loadOne(ctx, handle); },
    });
    if (ctx.mode === 'none') ui.setDisabled(update, true, ctx.t('errors.not_connected'));
    if (r.status === 'loading' || st.updating) ui.setBusy(update, true);
    var remove = ui.button({
      label: ctx.t('peers.btn_remove'), variant: 'quiet', icon: 'trash', ariaLabel: ctx.t('peers.btn_remove') + ' @' + handle, testid: 'peer-remove',
      onClick: function () {
        ui.confirm({ title: ctx.t('peers.remove_confirm', { USERNAME: handle }), confirmLabel: ctx.t('peers.btn_remove'), danger: true }).then(function (ok) {
          if (!ok) return;
          setList(ctx, list(ctx).filter(function (x) { return x !== handle; }));
          delete st.results[handle];
          paintClubs(ctx);
          ctx.toast(ctx.t('app.toast_removed'));
        });
      },
    });
    return ui.card({ title: '@' + handle, level: 3, headId: 'peer-' + handle.replace(/\./g, '-'), cls: 'peer-card', testid: 'peer-card', body: body, footer: [update, remove] });
  }

  function postCard(ctx, m) {
    var ui = ctx.ui;
    var util = ctx.core.util;
    if (!st.classify) st.classify = ctx.core.analysis.pillarClassifier(ctx.kit);
    var caption = String(m.caption || '').split('\n')[0];
    var format = util.formatOf(m);
    var pillar = st.classify(m.caption, util.hashtagsOf(m.caption));
    var type = ctx.t(TYPE_KEYS[format] || 'common.type_image');
    return ui.postCard({
      testid: 'peer-post', alt: caption.slice(0, 80) || type, type: type,
      date: ctx.date(m.timestamp, { day: 'numeric', month: 'short' }), caption: caption,
      metrics: [
        // Hidden likes come back as no number: "not available", never 0.
        { value: typeof m.like_count === 'number' ? ctx.number(m.like_count) : ctx.t('common.not_available'), label: ctx.t('posts.col_likes') },
        { value: ctx.number(+m.comments_count || 0), label: ctx.t('posts.col_comments') },
      ],
      actions: [
        ui.linkButton({
          href: '#/create/ideas?format=' + encodeURIComponent(format) + (pillar ? '&pillar=' + encodeURIComponent(pillar) : ''),
          label: ctx.t('peers.btn_use_as_inspiration'), variant: 'secondary', testid: 'peer-inspiration',
        }),
        ui.instagramLink(m.permalink, ctx.t('posts.btn_open_post')),
      ],
    });
  }

  function bestCard(ctx, handles) {
    var ui = ctx.ui;
    var h = ui.h;
    var loaded = handles.filter(function (x) { return st.results[x] && st.results[x].account; });
    if (!loaded.length) return null;
    var now = Date.now();
    return ui.card({
      title: ctx.t('peers.best_posts_title'), headId: 'peer-best', testid: 'peer-best',
      body: [h('div', { class: 'stack' }, h('p', { class: 'soft' }, ctx.t('peers.best_posts_help')), loaded.map(function (handle) {
        var r = st.results[handle];
        // Top 3 by likes + comments from the last 30 days (analysis.summarizeAccount).
        var top = ctx.core.analysis.summarizeAccount(r.account, r.media || [], now, { sinceMs: now - 30 * DAY_MS }).top;
        return h('section', { class: 'peer-best-group', 'aria-label': '@' + handle },
          h('h3', null, '@' + handle),
          top.length ? h('div', { class: 'grid grid-2' }, top.map(function (m) { return postCard(ctx, m); }))
            : h('p', { class: 'soft' }, ctx.t('peers.empty_posts')));
      }))],
    });
  }

  function paintClubs(ctx) {
    if (!st.regions || !st.regions.clubs.isConnected) return;
    var ui = ctx.ui;
    var h = ui.h;
    var handles = list(ctx);
    var parts = [];
    var updateAllBtn = ui.button({ label: ctx.t('peers.btn_update'), variant: 'primary', icon: 'refresh', busyLabel: ctx.t('app.refreshing'), testid: 'peers-update', onClick: function () { updateAll(ctx); } });
    if (ctx.mode === 'none') ui.setDisabled(updateAllBtn, true, ctx.t('errors.not_connected'));
    if (st.updating) ui.setBusy(updateAllBtn, true);
    if (handles.length) {
      parts.push(h('div', { class: 'row peers-toolbar' }, updateAllBtn));
    } else {
      var suggested = ctx.isDemo ? null : ui.button({
        label: ctx.t('peers.btn_load_suggested'), variant: 'secondary', testid: 'peers-suggested',
        onClick: function () {
          setList(ctx, ctx.kit.peers.accounts.filter(function (a) { return a.verified_handle; }).map(function (a) { return a.handle; }).slice(0, MAX_PEERS));
          paintClubs(ctx);
        },
      });
      parts.push(ui.card({ body: [ui.emptyBlock({ icon: 'users', text: ctx.t('peers.empty'), action: suggested }), suggested ? h('p', { class: 'small soft peers-suggested-help' }, ctx.t('peers.suggested_help')) : null] }));
    }
    parts.push(h('div', { class: 'stack small soft' }, h('p', null, ctx.t('peers.col_interaction_help')), h('p', null, ctx.t('peers.no_reach_note'))));
    parts.push(h('div', { class: 'grid grid-2 peer-grid', testid: 'peer-grid' }, ownCard(ctx), handles.map(function (x) { return clubCard(ctx, x); })));
    parts.push(bestCard(ctx, handles));
    ui.append(ui.clear(st.regions.clubs), parts);
  }

  function render(root, ctx) {
    if (st.mode !== ctx.mode) { st.mode = ctx.mode; st.results = Object.create(null); st.updating = false; }
    var h = ctx.ui.h;
    st.regions = { clubs: h('div', { class: 'stack peers-body' }) };
    ctx.ui.append(root, [head(ctx), addForm(ctx), st.regions.clubs]);
    paintClubs(ctx);
    if (ctx.isDemo && list(ctx).some(function (x) { return !st.results[x]; })) updateAll(ctx);
  }

  function onData(section, ctx) {
    if (section === 'profile' || section === 'media') paintClubs(ctx);
  }

  return { render: render, onData: onData, reset: reset, normalizeHandle: normalizeHandle };
});

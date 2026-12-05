// Results > Publicaciones (#/results/posts): her posts as sortable cards; a sortable table at 1100 px+.
// docs/design/SPEC.md sections 4.11, 9.2 and 9.3.
(function (OPS) {
  'use strict';

  var PAGE = 20;
  var DESKTOP = '(min-width: 1100px)';
  // Sort options in the spec's order; the first is the default.
  var SORTS = [
    { id: 'rate', key: 'posts.col_rate', get: function (p) { return p.rate; }, decimals: 1 },
    { id: 'reach', key: 'posts.col_reach', get: function (p) { return p.m.reach; } },
    { id: 'per100', key: 'posts.col_reach_vs_followers', get: function (p) { return p.per100; } },
    { id: 'saves', key: 'posts.col_saves', get: function (p) { return p.m.saves; } },
    { id: 'shares', key: 'posts.col_shares', get: function (p) { return p.m.shares; } },
    { id: 'comments', key: 'posts.col_comments', get: function (p) { return p.m.comments; } },
    { id: 'likes', key: 'posts.col_likes', get: function (p) { return p.m.likes; } },
    { id: 'date', key: 'posts.col_date', get: function (p) { return p.m.ts; } },
  ];
  var FORMATS = ['reel', 'carousel', 'post', 'story'];

  var state;
  function fresh() { return { sort: 'rate', dir: -1, format: 'all', shown: PAGE }; }
  state = fresh();
  var mql = null;

  function sortDef(id) { return SORTS.filter(function (s) { return s.id === id; })[0] || SORTS[0]; }

  function rows(ctx) {
    var a = ctx.analysis;
    if (!a) return null;
    var profile = ctx.data('profile');
    var followers = profile ? profile.followers_count : null;
    return a.list.map(function (m) {
      return { m: m, rate: OPS.analysis.rate(m), per100: OPS.analysis.per100Followers(m, followers) };
    });
  }

  // Nulls always last, whichever direction.
  function sorted(list) {
    var def = sortDef(state.sort);
    return list.slice().sort(function (a, b) {
      var x = def.get(a);
      var y = def.get(b);
      if (x == null && y == null) return b.m.ts - a.m.ts;
      if (x == null) return 1;
      if (y == null) return -1;
      return (x - y) * state.dir || b.m.ts - a.m.ts;
    });
  }

  function fmtValue(ctx, v, decimals) { return v == null ? ctx.t('common.not_available') : ctx.number(decimals ? v : Math.round(v), decimals || 0); }

  function captionLine(m) { return (m.caption || '').split('\n')[0]; }

  function ideasHref(m) {
    return '#/create/ideas?format=' + encodeURIComponent(m.format) + (m.pillar ? '&pillar=' + encodeURIComponent(m.pillar) : '') + '&basis=' + encodeURIComponent(m.id);
  }

  function card(ctx, p, rawById, now) {
    var ui = ctx.ui;
    var m = p.m;
    var raw = rawById[m.id] || {};
    var shared = OPS.screens.results.shared;
    var type = shared.typeLabel(ctx, m.format);
    var caption = captionLine(m);
    return ui.postCard({
      testid: 'post-card', thumbUrl: raw.thumbnail_url || raw.media_url, alt: caption.slice(0, 80) || type,
      type: type, date: ctx.date(m.ts, { day: 'numeric', month: 'short' }), caption: caption,
      metrics: [
        { value: fmtValue(ctx, m.reach), label: ctx.t('posts.col_reach') },
        { value: fmtValue(ctx, p.rate, 1), label: ctx.t('posts.col_rate') },
        { value: fmtValue(ctx, p.per100), label: ctx.t('posts.col_reach_vs_followers') },
        { value: fmtValue(ctx, m.saves), label: ctx.t('posts.col_saves') },
        { value: fmtValue(ctx, m.shares), label: ctx.t('posts.col_shares') },
        { value: fmtValue(ctx, m.comments), label: ctx.t('posts.col_comments') },
        { value: fmtValue(ctx, m.likes), label: ctx.t('posts.col_likes') },
      ],
      reason: shared.isSettled(m, now) ? null : ctx.t('plan.result_pending'),
      actions: [
        ui.linkButton({ href: ideasHref(m), label: ctx.t('peers.btn_use_as_inspiration'), variant: 'secondary', testid: 'make-like-this' }),
        ui.instagramLink(m.permalink, ctx.t('posts.btn_open_post')),
      ],
    });
  }

  function table(ctx, list, rawById, now, rerenderList) {
    var ui = ctx.ui;
    var h = ui.h;
    var shared = OPS.screens.results.shared;
    var numCols = SORTS.filter(function (s) { return s.id !== 'date'; });
    function th(def, cls) {
      var on = state.sort === def.id;
      var btn = h('button', { type: 'button', class: 'th-sort' }, ctx.t(def.key), on ? ui.icon(state.dir < 0 ? 'down' : 'up', 'ico-small') : null);
      btn.addEventListener('click', function () {
        if (state.sort === def.id) state.dir = -state.dir;
        else { state.sort = def.id; state.dir = -1; }
        rerenderList('th-' + def.id);
      });
      return h('th', { scope: 'col', class: cls, id: 'th-' + def.id, 'aria-sort': on ? (state.dir < 0 ? 'descending' : 'ascending') : 'none' }, btn);
    }
    return h('table', { class: 'posts-table', testid: 'posts-table' },
      h('thead', null, h('tr', null,
        th(sortDef('date')),
        h('th', { scope: 'col' }, ctx.t('posts.col_text')),
        numCols.map(function (d) { return th(d, 'num'); }))),
      h('tbody', null, list.map(function (p) {
        var m = p.m;
        var raw = rawById[m.id] || {};
        var caption = captionLine(m);
        var type = shared.typeLabel(ctx, m.format);
        return h('tr', { testid: 'post-row' },
          h('td', null, h('span', { class: 'meta-chip' }, type), h('span', { class: 'post-date' }, ctx.date(m.ts, { day: 'numeric', month: 'short' }))),
          h('td', { class: 'td-text' },
            h('div', { class: 'td-post' }, ui.thumb(raw.thumbnail_url || raw.media_url, caption.slice(0, 80) || type),
              h('div', { class: 'stack' },
                h('p', { class: 'post-caption' }, caption),
                shared.isSettled(m, now) ? null : h('p', { class: 'soft small' }, ctx.t('plan.result_pending')),
                h('div', { class: 'row' },
                  ui.linkButton({ href: ideasHref(m), label: ctx.t('peers.btn_use_as_inspiration'), variant: 'quiet', testid: 'make-like-this' }),
                  ui.instagramLink(m.permalink, ctx.t('posts.btn_open_post')))))),
          numCols.map(function (d) { return h('td', { class: 'num' }, fmtValue(ctx, d.get(p), d.decimals)); }));
      })));
  }

  // Tab-separated, so it pastes into a spreadsheet as a table in either language.
  function tableText(ctx, list) {
    var clean = OPS.util.sheetCell;
    var head = [ctx.t('posts.col_date'), ctx.t('posts.col_type'), ctx.t('posts.col_text')].concat(SORTS.filter(function (s) { return s.id !== 'date'; }).map(function (s) { return ctx.t(s.key); }));
    var lines = list.map(function (p) {
      return [OPS.util.localDay(p.m.ts), OPS.screens.results.shared.typeLabel(ctx, p.m.format), captionLine(p.m)]
        .concat(SORTS.filter(function (s) { return s.id !== 'date'; }).map(function (s) {
          var v = s.get(p);
          return v == null ? '' : s.decimals ? ctx.number(v, s.decimals) : String(Math.round(v));
        })).map(clean).join('\t');
    });
    return [head.map(clean).join('\t')].concat(lines).join('\n');
  }

  function watchDesktop(ctx) {
    if (mql || !window.matchMedia) return;
    mql = window.matchMedia(DESKTOP);
    mql.addEventListener('change', function () { if (ctx.route && ctx.route.screen === 'posts') ctx.rerender(); });
  }

  function controls(ctx, onChange) {
    var ui = ctx.ui;
    var h = ui.h;
    var sortSelect = ui.select({
      value: state.sort, options: SORTS.map(function (s) { return { value: s.id, label: ctx.t(s.key) }; }),
      onChange: function (v) { state.sort = v; state.dir = -1; onChange(); },
    });
    sortSelect.setAttribute('data-testid', 'posts-sort');
    var filter = ui.chips({
      label: ctx.t('posts.col_format'), value: state.format, testid: 'posts-filter',
      options: [{ value: 'all', label: ctx.t('create.saved_filter_all') }].concat(FORMATS.map(function (f) { return { value: f, label: ctx.t('create.formats.' + f + '.label') }; })),
      onChange: function (v) { state.format = v; state.shown = PAGE; onChange(); },
    });
    // SPEC 9.2: how many recent posts the studio loads (settings.mediaLimit), then a reload.
    var limit = ui.select({
      value: ctx.settings.mediaLimit,
      options: ctx.mediaLimits.map(function (n) { return { value: n, label: ctx.t('posts.posts_to_analyze_option', { N: n }) }; }),
      onChange: function (v) { ctx.setSetting('mediaLimit', +v); },
    });
    limit.setAttribute('data-testid', 'posts-limit');
    var reload = ui.button({ label: ctx.t('posts.btn_reload'), variant: 'secondary', icon: 'refresh', testid: 'posts-reload', onClick: function () { ctx.actions.refresh(); } });
    if (ctx.refreshing) ui.setDisabled(reload, true, ctx.t('app.refreshing'));
    return h('div', { class: 'posts-controls stack' },
      ui.field({ label: ctx.t('posts.sort_label'), control: sortSelect }),
      h('div', { class: 'row posts-limit' }, ui.field({ label: ctx.t('posts.posts_to_analyze_label'), control: limit }), reload),
      h('div', { class: 'field' }, h('span', { class: 'field-label', 'aria-hidden': 'true' }, ctx.t('posts.col_format')), filter));
  }

  // The ResizeObserver of the list on screen (null when none).
  var resizeWatcher = null;
  function stopWatching() {
    if (resizeWatcher) resizeWatcher.disconnect();
    resizeWatcher = null;
  }

  function render(root, ctx) {
    stopWatching();
    var ui = ctx.ui;
    var h = ui.h;
    var shared = OPS.screens.results.shared;
    var parts = shared.head(ctx, 'posts');
    if (ctx.mode === 'none') {
      ui.append(root, parts.concat([shared.notConnected(ctx)]));
      return;
    }
    watchDesktop(ctx);
    var panel = h('div', { class: 'stack results-panel', id: 'results-panel', role: 'tabpanel', 'aria-labelledby': 'tab-posts' },
      h('h2', null, ctx.t('posts.sec_ranked')));
    ui.append(root, parts.concat([panel]));

    var sec = ctx.section('media');
    var all = rows(ctx);
    var retry = function () { ctx.actions.refresh(); };
    if (sec.status === 'error') panel.appendChild(ui.errorBlock({ error: sec.error, onRetry: retry }));
    if (!all) {
      if (sec.status !== 'error') panel.appendChild(ui.card({ body: [ui.loadingBlock({ text: ctx.t('app.loading_instagram'), lines: 6 })] }));
      return;
    }
    if (!all.length) {
      panel.appendChild(ui.card({ body: [ui.emptyBlock({ text: ctx.t('posts.empty'), action: ui.linkButton({ href: '#/create', label: ctx.t('home.card_create_btn'), variant: 'primary' }) })] }));
      return;
    }

    var rawById = {};
    ((ctx.data('media') || {}).media || []).forEach(function (r) { rawById[r.id] = r; });
    var listBox = h('div', { class: 'stack', 'aria-live': 'off' });
    var copyBtn = ui.button({
      label: ctx.t('posts.btn_copy_table'), icon: 'copy', variant: 'secondary', testid: 'copy-table',
      onClick: function () {
        ui.copyText(tableText(ctx, current())).then(function (ok) { ctx.toast(ctx.t(ok ? 'app.toast_copied' : 'errors.unknown')); });
      },
    });

    function current() {
      return sorted(all.filter(function (p) { return state.format === 'all' || p.m.format === state.format; }));
    }

    function drawList(focusId) {
      var now = Date.now();
      var list = current();
      ui.clear(listBox);
      if (list.length < 5 && list.length) listBox.appendChild(h('p', { class: 'small-sample' }, ui.icon('info', 'ico-small'), ctx.t('posts.small_sample')));
      if (!list.length) {
        listBox.appendChild(ui.card({ body: [ui.emptyBlock({ text: ctx.t('posts.empty') })] }));
        return;
      }
      if (mql && mql.matches && tableMayFit()) {
        var tableCard = h('div', { class: 'card table-card' }, table(ctx, list, rawById, now, drawList));
        var tableParts = [
          h('p', { class: 'soft small below-desktop' }, ctx.t('posts.sort_hint')),
          h('p', { class: 'soft small desktop-only' }, ctx.t('posts.table_hint_click')),
          tableCard,
        ];
        ui.append(listBox, tableParts);
        // The table is shown only when it fits its card (long Spanish headings need more room):
        // otherwise the cards, never a sideways scroll.
        if (overflows(tableCard)) {
          tableParts.forEach(function (n) { n.remove(); });
          drawCards(list, now);
          return;
        }
        var th = focusId && document.getElementById(focusId);
        if (th) th.querySelector('button').focus();
        return;
      }
      drawCards(list, now);
    }

    // Width the table needed the last time it did not fit (0: not known yet).
    var tableNeeds = 0;
    function contentWidth(el) {
      var cs = window.getComputedStyle(el);
      return el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    }
    function overflows(tableCard) {
      if (!tableCard.isConnected) return false;
      var t = tableCard.querySelector('table');
      var room = contentWidth(tableCard);
      if (t && t.offsetWidth > room + 1) { tableNeeds = t.offsetWidth + (tableCard.offsetWidth - room); return true; }
      return false;
    }
    function tableMayFit() { return !tableNeeds || !listBox.isConnected || listBox.clientWidth >= tableNeeds; }
    // Redraw when the room changes enough to switch between the table and the cards. One observer
    // for the list on screen: the previous one goes on a re-render, and this one once the list has
    // left the page.
    stopWatching();
    if (typeof window.ResizeObserver === 'function') {
      var lastWidth = 0;
      var watcher = new window.ResizeObserver(function () {
        if (!listBox.isConnected) { if (resizeWatcher === watcher) stopWatching(); else watcher.disconnect(); return; }
        var w = listBox.clientWidth;
        if (!w || w === lastWidth) return;
        var hadTable = !!listBox.querySelector('.table-card');
        lastWidth = w;
        var tableNow = !!(mql && mql.matches) && (hadTable ? !overflows(listBox.querySelector('.table-card')) : tableMayFit());
        if (tableNow !== hadTable) drawList();
      });
      watcher.observe(listBox);
      resizeWatcher = watcher;
    }

    function drawCards(list, now) {
      var visible = list.slice(0, state.shown);
      listBox.appendChild(h('div', { class: 'card' }, h('div', { class: 'grid grid-2 post-grid' }, visible.map(function (p) { return card(ctx, p, rawById, now); }))));
      if (list.length > state.shown) {
        listBox.appendChild(ui.button({
          label: ctx.t('common.show_more'), variant: 'secondary', block: true,
          onClick: function () { state.shown += PAGE; drawList(); },
        }));
      }
    }

    panel.appendChild(controls(ctx, function () { drawList(); }));
    panel.appendChild(listBox);
    panel.appendChild(h('div', { class: 'row' }, copyBtn));
    drawList();
  }

  // Mode change, account change or erase: sort and paging start over.
  (OPS.screens = OPS.screens || {}).posts = { render: render, reset: function () { state = fresh(); stopWatching(); } };
})(window.OPS);

// Other clubs (#/peers): her account and the clubs she follows, side by side (SPEC-v1.1 5). Every
// row is computed the same way (analysis.peerSummary) from what Meta gives for another account:
// followers, and likes, comments, type and date of the posts of the last 30 days. Reach, saves and
// shares do not exist for another account, so none appears here. From 1100 px a sortable table with
// rows that open; below, one card per account. Instagram answers stay in memory only.
(function (root, factory) {
  var screen = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = screen;
  else (root.OPS.screens = root.OPS.screens || {}).peers = screen;
})(typeof self !== 'undefined' ? self : globalThis, function (g) {
  'use strict';

  var WIDE = '(min-width: 1100px)';
  var YOU = '@you';
  var TYPE_KEYS = { reel: 'common.type_reel', carousel: 'common.type_carousel', post: 'common.type_image', story: 'common.type_story' };
  // The post-mix bar: segment order, colour class, legend line (counted) and the type's plural name.
  var MIX = [
    { type: 'reel', cls: 'mix-reel', legend: 'peers.mix_reels', name: 'common.type_reels_plural' },
    { type: 'carousel', cls: 'mix-carousel', legend: 'peers.mix_carousels', name: 'common.type_carousels_plural' },
    { type: 'post', cls: 'mix-photo', legend: 'peers.mix_photos', name: 'common.type_photos_plural' },
  ];
  // Sortable numbers (analysis.PEER_SORTS), with their column names; th: the table's short header
  // (two lines at most at 1280 px in either language; the full name is what a screen reader hears).
  var SORTS = [
    { by: 'followers', key: 'peers.col_followers', th: 'peers.col_followers' },
    { by: 'perWeek', key: 'peers.col_posts_week', th: 'peers.th_posts_week' },
    { by: 'perPost', key: 'peers.col_interaction', th: 'peers.th_interaction' },
    { by: 'per100', key: 'peers.col_per_100_followers', th: 'peers.th_per_100' },
  ];
  // After one of these, the next lookups of an "Update" would fail the same way: the queue stops.
  var STOP_KEYS = ['errors.too_many_requests', 'errors.expired_key', 'errors.invalid_key', 'errors.offline', 'errors.not_connected', 'errors.wrong_account', 'errors.peer_not_enabled'];
  // Errors with nothing more specific to say than "Instagram did not answer".
  var GENERIC_KEYS = ['errors.unknown', 'errors.instagram_down'];

  // results[handle]: {status: 'loading'|'ok'|'error', account, media, complete, dropped, error, at}.
  // A handle with no entry has never been looked up in this session (the "Not loaded yet" state).
  // After a failed lookup the last good numbers stay (account, media, at). pending: handles waiting
  // for (or in) a lookup. gen[handle] goes up on Remove, so a lookup that was running writes nothing
  // back. stopped: the error that stopped a run (rate limit, key, offline); while it is set nothing
  // starts on its own, and only her Update, Update all or Try again clears it. Every map is keyed by
  // a username she typed ("constructor" is a valid one): no prototype.
  var st;
  function fresh() {
    return {
      results: Object.create(null), pending: Object.create(null), gen: Object.create(null), chain: Promise.resolve(), stopped: null, epoch: 0,
      demoList: null, classify: null, regions: null, sort: 'followers', open: Object.create(null), input: null,
    };
  }
  st = fresh();
  var lastCtx = null;
  var wired = false;
  function noop() {}

  // Mode change, account change or erase (app.js resetScreens): one account's peer numbers never
  // show under another, and an answer that arrives later for the old session is dropped.
  function reset() { st = fresh(); }

  function maxPeers(ctx) { return ctx.core.storage.MAX_PEERS; }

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

  function wide() { return typeof g.matchMedia === 'function' && g.matchMedia(WIDE).matches; }

  // A string ref {key, vars, n} as analysis returns it; n picks the "_one" text.
  function say(ctx, ref) {
    if (!ref) return '';
    return typeof ref.n === 'number' ? ctx.tn(ref.key, ref.n, ref.vars) : ctx.t(ref.key, ref.vars);
  }

  function errorLine(ctx, err) {
    var e = err || { key: 'errors.unknown' };
    return GENERIC_KEYS.indexOf(e.key) >= 0 ? ctx.t('peers.state_refused') : ctx.errorText(e.key, e.vars);
  }

  // ---------- loading ----------

  // A paint that throws must not stop the lookups or leave a button busy, nor leave the clubs frozen
  // on their last paint: it is logged, and the clubs region says so with a Try again (a new paint).
  function safePaint(ctx) {
    try { paintClubs(ctx); } catch (e) {
      if (g.console) g.console.error(e);
      try {
        var ui = ctx.ui;
        if (st.regions && st.regions.clubs.isConnected) {
          ui.append(ui.clear(st.regions.clubs), ui.errorBlock({ error: { key: 'errors.unknown' }, onRetry: function () { safePaint(ctx); } }));
        }
      } catch (e2) { if (g.console) g.console.error(e2); }
    }
  }

  // A lookup error that would repeat for every club (rate limit, key, offline): nothing more is
  // looked up on its own until she asks again.
  function stopOn(err) {
    if (!err || STOP_KEYS.indexOf(err.key) < 0) return;
    st.stopped = err;
    st.epoch += 1;
  }

  // Every lookup, whoever asked (a run, the add form), goes through one chain: one at a time.
  function serial(fn) {
    var next = st.chain.then(fn, fn);
    st.chain = next.then(noop, noop);
    return next;
  }

  // What a good answer is kept as. media null: Instagram did not send the posts (unknown, not none).
  function okResult(r) {
    return { status: 'ok', account: r.account, media: Array.isArray(r.media) ? r.media : null, complete: r.complete !== false, dropped: r.dropped || 0, error: null, at: Date.now() };
  }

  // -> the error ({key, vars}) or null. The answer is written only into the session that asked,
  // and only while the club is still listed and was not removed meanwhile.
  function loadOne(ctx, handle) {
    var mine = st;
    var gen = st.gen[handle] || 0;
    var live = function () { return mine === st && (st.gen[handle] || 0) === gen && list(ctx).indexOf(handle) >= 0; };
    var old = st.results[handle];
    var failed = function (err) {
      if (live()) st.results[handle] = Object.assign({}, old || {}, { status: 'error', error: err });
      return err;
    };
    st.results[handle] = Object.assign({}, old || {}, { status: 'loading', error: null });
    safePaint(ctx);
    return Promise.resolve().then(function () { return ctx.actions.loadPeer(handle); }).then(function (r) {
      if (live()) st.results[handle] = okResult(r);
      return null;
    }, function (e) {
      return failed(ctx.errorOf(e));
    }).catch(function (e) {
      // A throw above (an answer that cannot be read): the club shows a retry, never "loading".
      if (g.console) g.console.error(e);
      return failed({ key: 'errors.unknown' });
    });
  }

  // Looks the handles up one at a time. A failure stays on its own row and the next one still
  // loads, unless it would repeat for every account (rate limit, key, offline): then the run stops
  // and the stop holds; nothing starts on its own again until she asks (byHer). A handle already
  // waiting or loading is not asked for twice. -> a promise that settles when these are done.
  function run(ctx, handles, byHer) {
    if (ctx.mode === 'none') return Promise.resolve();
    if (byHer) st.stopped = null;
    else if (st.stopped) return Promise.resolve();
    var mine = st;
    var epoch = st.epoch;
    var todo = handles.slice(0, maxPeers(ctx)).filter(function (x) { return !st.pending[x]; });
    if (!todo.length) return Promise.resolve();
    todo.forEach(function (x) { st.pending[x] = true; });
    safePaint(ctx);
    return Promise.all(todo.map(function (handle) {
      return serial(function () {
        if (mine !== st) return null;
        var skip = st.epoch !== epoch || list(ctx).indexOf(handle) < 0;
        return (skip ? Promise.resolve(null) : loadOne(ctx, handle)).then(function (err) {
          if (mine === st) stopOn(err);
        }).catch(function (e) { if (g.console) g.console.error(e); }).then(function () {
          if (mine !== st) return;
          delete st.pending[handle];
          safePaint(ctx);
        });
      });
    }));
  }

  function busy() { return Object.keys(st.pending).length > 0; }

  // ---------- models: one per row, the same shape for her and for a club ----------

  function ownModel(ctx) {
    var profile = ctx.section('profile');
    var media = ctx.section('media');
    if (profile.data && media.data) {
      // Numbers kept from an earlier visit, or kept after a failed refresh: counted as of the day
      // they loaded, shown with that date, and not compared with clubs counted today.
      var stale = [profile, media].some(function (x) { return x.cached || x.status === 'error'; });
      var asOf = stale ? (media.at || profile.at || null) : null;
      var s = ctx.core.analysis.peerSummary(profile.data, media.data.media || [], asOf || Date.now(), { complete: media.data.complete !== false });
      return { key: YOU, you: true, handle: s.username || '', state: 'ok', s: s, stale: stale, asOf: asOf };
    }
    if (ctx.mode === 'none') return { key: YOU, you: true, handle: '', state: 'none', s: null };
    if (profile.status === 'error' || media.status === 'error') {
      return { key: YOU, you: true, handle: '', state: 'error', s: null, error: (profile.status === 'error' ? profile : media).error };
    }
    return { key: YOU, you: true, handle: '', state: 'loading', s: null };
  }

  function clubModel(ctx, handle) {
    var r = st.results[handle];
    var s = r && r.account ? ctx.core.analysis.peerSummary(r.account, r.media, Date.now(), { complete: r.complete !== false, dropped: r.dropped }) : null;
    if (s && !s.username) s.username = handle;
    var state = !r ? 'idle' : r.status === 'loading' ? 'loading' : r.status === 'ok' ? 'ok'
      : r.error && r.error.key === 'errors.account_not_found' ? 'not_found' : 'refused';
    return { key: handle, you: false, handle: handle, state: state, s: s, r: r || {} };
  }

  // The highest of each number among the clubs (not her), for the bold weight in the table.
  function tops(clubs) {
    var out = {};
    if (clubs.length < 2) return out;
    SORTS.forEach(function (c) {
      clubs.forEach(function (m) {
        var v = m.state === 'ok' && m.s ? m.s[c.by] : null;
        if (typeof v === 'number' && isFinite(v) && (out[c.by] == null || v > out[c.by])) out[c.by] = v;
      });
    });
    return out;
  }

  // {text, soft, sub, reason}: the shown value of one number. soft: words, not a number.
  function value(ctx, s, by) {
    var na = function (reason) { return { text: ctx.t('common.not_available'), soft: true, reason: reason }; };
    var hidden = { text: ctx.t('peers.hidden_cell'), soft: true };
    if (by === 'followers') return s.followers == null ? na(ctx.t('common.not_available_reason')) : { text: ctx.number(s.followers) };
    if (s.noMedia) return na(say(ctx, s.reasons.perPost));
    if (by === 'perWeek') {
      // No recent posts: "0", not "0.0".
      var n = s.perWeek === 0 ? ctx.number(0) : ctx.number(s.perWeek, 1);
      return { text: s.capped ? ctx.t('peers.value_at_least', { N: n }) : n };
    }
    if (s.likesHidden) return hidden;
    if (by === 'perPost') {
      if (s.perPost == null) return na(say(ctx, s.reasons.perPost));
      var likes = Math.round(s.avgLikes);
      var comments = Math.round(s.avgComments);
      return { text: ctx.number(likes + comments), sub: ctx.number(likes) + ' · ' + ctx.number(comments), likes: likes, comments: comments, raw: s.perPost };
    }
    return s.per100 == null ? na(say(ctx, s.reasons.per100)) : { text: ctx.number(s.per100, 1) };
  }

  // The lines under a club's numbers that say why one is missing or may be low.
  function notes(ctx, s) {
    var out = [];
    var why = s.reasons.perPost || s.reasons.per100;
    if (why) out.push(say(ctx, why));
    if (s.partial) out.push(ctx.t('peers.sample_part', { N: s.sample, TOTAL: s.posts30 }));
    if (s.capped) out.push(ctx.t('peers.capped', { N: s.posts30 }));
    if (s.unreadable) out.push(ctx.tn('peers.note_unreadable', s.unreadable, { N: s.unreadable }));
    if (s.untyped) out.push(ctx.tn('peers.note_untyped', s.untyped, { N: s.untyped }));
    return out;
  }

  // Wired once: the table and the cards switch at 1100 px.
  function wire() {
    if (wired) return;
    wired = true;
    if (typeof g.matchMedia === 'function') {
      var mq = g.matchMedia(WIDE);
      var onChange = function () { if (lastCtx) safePaint(lastCtx); };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else if (mq.addListener) mq.addListener(onChange);
    }
  }

  // ---------- pieces ----------

  function mixParts(ctx, s) {
    return MIX.map(function (x) {
      var n = s.mix[x.type];
      return { x: x, n: n, legend: ctx.tn(x.legend, n, { N: n }), pct: s.mixTotal ? Math.round(n / s.mixTotal * 100) : 0 };
    });
  }

  // Stacked bar with a counted legend under it. Its segments are chart marks with the shared
  // tooltip (ui.chartMarks): hover, a tap (pinned), or Tab to the bar and the arrow keys name the
  // type, its count and its share. Nothing opens from a segment.
  function mixBlock(ctx, m) {
    var ui = ctx.ui;
    var h = ui.h;
    var s = m.s;
    // No typed posts: nothing to draw; the note under the numbers says why (no posts, posts not
    // sent, types unknown), once.
    if (!s.mixTotal) return null;
    var name = '@' + (m.handle || s.username || '');
    var parts = mixParts(ctx, s);
    var shown = parts.filter(function (p) { return p.n > 0; });
    var segs = shown.map(function (p) {
      var seg = h('span', { class: ['mix-seg', p.x.cls], 'data-type': p.x.type, 'data-key': 'mix:' + m.key + ':' + p.x.type });
      seg.style.flexGrow = String(p.n);
      return seg;
    });
    var label = ctx.t('peers.mix_label', { USERNAME: m.handle || s.username || '', LEGEND: parts.map(function (p) { return p.legend; }).join(' · ') });
    var bar = h('div', { class: 'mix-bar', testid: 'peer-mix' }, segs);
    ui.chartMarks(bar, {
      label: label, marks: segs, start: 0,
      info: function (i) {
        var p = shown[i];
        // The type opens the line, so it starts with a capital in both languages.
        var type = ctx.t(p.x.name);
        type = type.charAt(0).toUpperCase() + type.slice(1);
        return { title: name, value: ctx.tn('peers.mix_tip', s.mixTotal, { TYPE: type, N: p.n, TOTAL: s.mixTotal, PCT: p.pct }), count: null, open: null };
      },
    });
    return h('div', { class: 'mix' }, bar,
      h('p', { class: 'mix-legend', 'aria-hidden': 'true' }, parts.map(function (p) {
        return h('span', { class: 'mix-key' }, h('span', { class: ['mix-swatch', p.x.cls] }), p.legend);
      })));
  }

  // A number's placeholder: still (no shimmer) when not loaded, shimmering while loading.
  function skel(ctx, still) { return ctx.ui.h('span', { class: ['skeleton', 'peer-skel', still && 'peer-skel-still'], 'aria-hidden': 'true' }); }

  // What one top post shows, in the table's post cards and in the drill-down panel alike: its type
  // (none when unknown: never called a photo), first caption line, date and the "Make another like
  // this" link (format and pillar; her own post also as the basis).
  function postView(ctx, m, p) {
    var util = ctx.core.util;
    if (!st.classify) st.classify = ctx.core.analysis.pillarClassifier(ctx.kit);
    var caption = String(p.caption || '').split('\n')[0];
    var pillar = st.classify(p.caption, util.hashtagsOf(p.caption));
    var type = TYPE_KEYS[p.format] ? ctx.t(TYPE_KEYS[p.format]) : null;
    var query = [p.format ? 'format=' + encodeURIComponent(p.format) : null, pillar ? 'pillar=' + encodeURIComponent(pillar) : null,
      m.you && p.id ? 'basis=' + encodeURIComponent(p.id) : null].filter(Boolean).join('&');
    return {
      type: type, caption: caption, alt: caption.slice(0, 80) || type || '@' + m.handle,
      date: ctx.date(p.timestamp, { day: 'numeric', month: 'short' }), href: '#/create/ideas' + (query ? '?' + query : ''),
    };
  }

  function postCard(ctx, m, p) {
    var ui = ctx.ui;
    var v = postView(ctx, m, p);
    return ui.postCard({
      testid: 'peer-post', alt: v.alt, type: v.type, date: v.date, caption: v.caption,
      metrics: [
        // A club's hidden likes come back as no number: shown as hidden, never 0 (hers: not available).
        { value: p.likes == null ? ctx.t(m.you ? 'common.not_available' : 'peers.hidden_cell') : ctx.number(p.likes), label: ctx.t('posts.col_likes') },
        { value: p.comments == null ? ctx.t('common.not_available') : ctx.number(p.comments), label: ctx.t('posts.col_comments') },
      ],
      actions: [
        ui.linkButton({ href: v.href, label: ctx.t('drill.btn_make_like'), variant: 'secondary', testid: 'peer-make-like' }),
        ui.instagramLink(p.permalink, ctx.t('posts.btn_open_post')),
      ],
    });
  }

  // Below 1100 px the top posts open in the shared drill-down panel (a bottom sheet on a phone, a
  // side panel from 768 px), like every "posts behind this number" (SPEC-v1.1 4.1, 5.3). key: the
  // row's key (YOU or a handle); content is read again on every refresh. Old numbers say how old
  // they are, a refused lookup says so, a lookup running again says so, and with no numbers at all
  // the panel is an error with Try again (never "No posts here").
  function openPosts(ctx, key, opener) {
    ctx.ui.drill({
      key: 'peer:' + key, opener: opener, testid: 'drill',
      content: function () { return postsContent(ctx, key); },
    });
  }

  function postsContent(ctx, key) {
    var m = key === YOU ? ownModel(ctx) : clubModel(ctx, key);
    var s = m.s;
    var title = ctx.t('drill.title_peer', { USERNAME: m.handle || (s && s.username) || '' });
    var loading = m.state === 'loading' || (!m.you && !!st.pending[m.handle]);
    if (!s) {
      if (loading) return { title: title, loading: true };
      var retry = m.you ? function () { ctx.actions.refresh(); } : function () { run(ctx, [m.handle], true); };
      var err = m.you ? m.error : m.r.error || (m.state === 'idle' ? st.stopped : null);
      return { title: title, error: { error: err || { key: m.state === 'idle' ? 'peers.state_not_loaded' : 'errors.unknown' }, onRetry: retry } };
    }
    var notes = [
      loading ? ctx.t('peers.loading_club', { USERNAME: m.handle }) : null,
      m.you && m.stale ? ctx.t('peers.own_as_of', { DATE: m.asOf ? asOfText(ctx, m.asOf) : ctx.t('common.not_available') }) : null,
      !m.you && m.state === 'refused' ? errorLine(ctx, m.r.error) : null,
      !m.you && m.state === 'not_found' ? ctx.t('peers.state_not_found') : null,
      !m.you && dimmed(m) && m.r.at ? ctx.t('peers.last_checked', { TIME: ctx.agoRef(m.r.at) }) : null,
      ctx.t('peers.not_for_others'),
      m.you ? null : ctx.t('peers.best_posts_help'),
    ];
    var top = s.top || [];
    var empty = s.noMedia ? ctx.t('peers.reason_no_media') : m.you ? ctx.t('peers.posts_empty_you') : ctx.t('peers.posts_empty_club', { USERNAME: m.handle });
    var meta = ctx.tn('drill.meta', top.length, { RANGE: { key: 'peers.range_30' }, N: top.length });
    return {
      title: title, meta: meta, notes: notes,
      sort: 'eng',
      sortOptions: [
        { value: 'eng', label: ctx.t('peers.col_likes_comments') },
        { value: 'likes', label: ctx.t('posts.col_likes') },
        { value: 'comments', label: ctx.t('posts.col_comments') },
        { value: 'date', label: ctx.t('posts.col_date') },
      ],
      items: top.map(function (p) {
        var v = postView(ctx, m, p);
        return {
          id: p.id, alt: v.alt, type: v.type, date: v.date, caption: v.caption, make: v.href, permalink: p.permalink,
          values: { eng: p.eng, likes: p.likes, comments: p.comments, date: p.ts },
          // A club's hidden likes: "Hidden", never 0. Her own missing likes are just not available.
          numbers: [{ key: 'likes', label: ctx.t('posts.col_likes'), missing: m.you ? null : ctx.t('peers.hidden_cell') }, { key: 'comments', label: ctx.t('posts.col_comments') }],
        };
      }),
      empty: { text: empty },
    };
  }

  // null when there are no recent posts to show (the note under the numbers already says why).
  function topPosts(ctx, m) {
    var h = ctx.ui.h;
    var s = m.s;
    if (!s.top.length) return null;
    return h('div', { class: 'peer-top-posts' },
      h('h4', { class: 'peer-sub' }, ctx.t('peers.top_posts')),
      m.you ? null : h('p', { class: 'small soft' }, ctx.t('peers.best_posts_help')),
      h('div', { class: 'peer-posts' }, s.top.map(function (p) { return postCard(ctx, m, p); })));
  }

  function updateButton(ctx, m, variant) {
    var ui = ctx.ui;
    var b = ui.button({
      label: ctx.t('peers.btn_update'), variant: variant || 'quiet', icon: 'refresh', ariaLabel: ctx.t('peers.btn_update') + ' @' + m.handle, testid: 'peer-update',
      onClick: function () { run(ctx, [m.handle], true); },
    });
    b.setAttribute('data-key', 'update:' + m.key + ':' + (variant || 'quiet'));
    if (ctx.mode === 'none') ui.setDisabled(b, true, ctx.t('errors.not_connected'));
    if (m.state === 'loading' || st.pending[m.handle]) ui.setBusy(b, true);
    return b;
  }

  function removeButton(ctx, m, testid) {
    var ui = ctx.ui;
    var b = ui.button({
      label: ctx.t('peers.btn_remove'), variant: 'quiet', icon: 'trash', ariaLabel: ctx.t('peers.btn_remove') + ' @' + m.handle, testid: testid || 'peer-remove',
      onClick: function () {
        ui.confirm({ title: ctx.t('peers.remove_confirm', { USERNAME: m.handle }), confirmLabel: ctx.t('peers.btn_remove'), danger: true }).then(function (ok) {
          if (!ok) return;
          setList(ctx, list(ctx).filter(function (x) { return x !== m.handle; }));
          // A lookup still running for it writes nothing back.
          st.gen[m.handle] = (st.gen[m.handle] || 0) + 1;
          delete st.results[m.handle];
          delete st.open[m.handle];
          safePaint(ctx);
          ctx.toast(ctx.t('app.toast_removed'));
        });
      },
    });
    b.setAttribute('data-key', 'remove:' + m.key + ':' + (testid || 'peer-remove'));
    return b;
  }

  // "Check the name": the add field, filled in with the handle, focused.
  function checkName(ctx, m) {
    var b = ctx.ui.button({
      label: ctx.t('peers.btn_check_name'), variant: 'secondary', testid: 'peer-check-name',
      onClick: function () {
        if (!st.input) return;
        st.input.value = m.handle;
        st.input.focus();
        if (st.input.select) st.input.select();
      },
    });
    b.setAttribute('data-key', 'check:' + m.key);
    return b;
  }

  function retryButton(ctx, m) {
    var b = ctx.ui.button({ label: ctx.t('common.try_again'), variant: 'secondary', icon: 'refresh', testid: 'peer-retry', onClick: function () { run(ctx, [m.handle], true); } });
    b.setAttribute('data-key', 'retry:' + m.key);
    if (ctx.mode === 'none') ctx.ui.setDisabled(b, true, ctx.t('errors.not_connected'));
    if (st.pending[m.handle]) ctx.ui.setBusy(b, true);
    return b;
  }

  function checkedLine(ctx, m) {
    return m.r && m.r.at ? ctx.ui.h('p', { class: 'small soft peer-checked' }, ctx.t('peers.last_checked', { TIME: ctx.agoRef(m.r.at) })) : null;
  }

  // The state message of a club that has no fresh numbers, with its actions. null when loaded.
  // remove: a Remove button the table puts on the same line as the state's own action.
  function stateBlock(ctx, m, remove) {
    var h = ctx.ui.h;
    if (m.state === 'idle') {
      // Skipped because a run stopped: the reason, so "Not loaded yet" is never left unexplained.
      var why = st.stopped && !st.pending[m.handle] ? ctx.t('peers.state_not_loaded_because', { REASON: errorLine(ctx, st.stopped) }) : ctx.t('peers.state_not_loaded');
      return h('div', { class: 'peer-state' }, h('p', null, why), h('div', { class: 'row peer-actions' }, updateButton(ctx, m, 'secondary'), remove || null));
    }
    if (m.state === 'loading') {
      var text = ctx.t('peers.loading_club', { USERNAME: m.handle });
      if (!remove) return h('p', { class: 'peer-state small soft', role: 'status' }, text);
      return h('div', { class: 'peer-state' }, h('p', { class: 'small soft', role: 'status' }, text), h('div', { class: 'row peer-actions' }, remove));
    }
    if (m.state === 'not_found') {
      return h('div', { class: 'peer-state', role: 'status' }, h('p', null, ctx.t('peers.state_not_found')),
        h('div', { class: 'row peer-actions' }, checkName(ctx, m), removeButton(ctx, m, 'peer-remove-state')), m.s ? checkedLine(ctx, m) : null);
    }
    if (m.state === 'refused') {
      return h('div', { class: 'peer-state', role: 'status' }, h('p', null, errorLine(ctx, m.r.error)),
        h('div', { class: 'row peer-actions' }, retryButton(ctx, m), remove || null), m.s ? checkedLine(ctx, m) : null);
    }
    return null;
  }

  function asOfText(ctx, at) { return ctx.date(at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }

  // Her row says what it is; a club's row compares, unless her numbers are from another day.
  function readLine(ctx, m, you) {
    if (m.you) return m.stale ? ctx.t('peers.own_as_of', { DATE: m.asOf ? asOfText(ctx, m.asOf) : ctx.t('common.not_available') }) : ctx.t('peers.read_you');
    if (m.state !== 'ok' || !you.s || you.stale) return null;
    return say(ctx, ctx.core.analysis.peerRead(you.s, m.s)) || null;
  }

  function ownState(ctx, m) {
    var ui = ctx.ui;
    if (m.state === 'error') return ui.errorBlock({ error: m.error, onRetry: function () { ctx.actions.refresh(); } });
    if (m.state === 'none') return ui.h('p', { class: 'peer-state' }, ctx.t('errors.not_connected'));
    return ui.h('p', { class: 'peer-state small soft', role: 'status' }, ctx.t('app.loading_instagram'));
  }

  function nameBlock(ctx, m, tag) {
    var h = ctx.ui.h;
    if (m.you) {
      return h(tag, { class: 'peer-name', id: 'peer-h-you' }, h('span', null, ctx.t('peers.you_label')),
        m.handle ? h('span', { class: 'peer-handle-chip', title: '@' + m.handle }, '@' + m.handle) : null);
    }
    return h(tag, { class: 'peer-name', id: 'peer-h-' + m.handle.replace(/\./g, '-') }, h('span', { class: 'peer-handle', title: '@' + m.handle }, '@' + m.handle));
  }

  // Numbers that are not today's: a club refused or no longer found after a good load, or her own
  // numbers kept from an earlier load. Shown dimmed, with their date.
  function dimmed(m) { return !!m.s && (m.state === 'refused' || m.state === 'not_found' || (m.you && m.stale)); }

  // ---------- cards (below 1100 px) ----------

  function statsGrid(ctx, m) {
    var h = ctx.ui.h;
    if (!m.s) {
      return h('dl', { class: 'peer-stats', 'aria-hidden': 'true' }, SORTS.map(function () {
        return h('div', { class: 'peer-stat' }, h('dt', null, skel(ctx, m.state !== 'loading')), h('dd', null, skel(ctx, m.state !== 'loading')));
      }));
    }
    // The value on top, the label under it, and the split under the label: "76 likes · 4 comments",
    // each number with its word kept together (a narrow card breaks between the two only).
    return h('dl', { class: 'peer-stats' }, SORTS.map(function (c) {
      var v = value(ctx, m.s, c.by);
      return h('div', { class: 'peer-stat' },
        h('dt', null, h('span', null, ctx.t(c.key)),
          v.sub ? h('span', { class: 'peer-stat-sub num' },
            h('span', null, ctx.tn('peers.sub_likes', v.likes, { N: ctx.number(v.likes) }) + ' · '),
            h('span', null, ctx.tn('peers.sub_comments', v.comments, { N: ctx.number(v.comments) }))) : null),
        h('dd', null, h('span', { class: ['peer-value', v.soft ? 'peer-value-words' : 'num'] }, v.text)));
    }));
  }

  function menu(ctx, m) {
    var ui = ctx.ui;
    var h = ui.h;
    var id = 'peer-menu-' + m.handle.replace(/\./g, '-');
    var toggle = ui.button({ label: ctx.t('peers.btn_menu', { USERNAME: m.handle }), variant: 'icon', icon: 'more', testid: 'peer-menu' });
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', id);
    toggle.setAttribute('data-key', 'menu:' + m.key);
    var box = h('div', { class: 'peer-menu', id: id, hidden: true }, updateButton(ctx, m), removeButton(ctx, m));
    var set = function (open) { box.hidden = !open; toggle.setAttribute('aria-expanded', String(open)); };
    toggle.addEventListener('click', function () { set(box.hidden); });
    box.addEventListener('keydown', function (e) { if (e.key === 'Escape') { set(false); toggle.focus(); } });
    return { toggle: toggle, box: box };
  }

  // The "Top 3 recent posts" row of a card: opens them in the drill-down panel. null without posts.
  function postsButton(ctx, m) {
    var ui = ctx.ui;
    var h = ui.h;
    if (!m.s.top.length) return null;
    var btn = h('button', { type: 'button', class: 'row-btn peer-posts-btn', 'data-key': 'posts:' + m.key, testid: 'peer-details' },
      h('span', null, ctx.t('peers.top_posts')), ui.icon('chev', 'chev'));
    ui.drillOpener(btn, 'peer:' + m.key);
    btn.addEventListener('click', function () { openPosts(ctx, m.key, btn); });
    return btn;
  }

  function card(ctx, m, you) {
    var ui = ctx.ui;
    var h = ui.h;
    var head = h('div', { class: 'peer-card-head' }, nameBlock(ctx, m, 'h3'));
    var body = [];
    var mn = null;
    if (!m.you) {
      mn = menu(ctx, m);
      head.appendChild(mn.toggle);
      body.push(mn.box);
    }
    var read = readLine(ctx, m, you);
    if (read) body.push(h('p', { class: 'peer-read', testid: 'peer-read' }, read));
    if (m.you && m.state !== 'ok') body.push(ownState(ctx, m));
    var state = m.you ? null : stateBlock(ctx, m);
    if (state) body.push(state);
    if (m.s || m.state === 'idle' || m.state === 'loading') {
      var numbers = [statsGrid(ctx, m)];
      if (m.s) {
        var mix = mixBlock(ctx, m);
        if (mix) numbers.push(h('p', { class: 'peer-sub' }, ctx.t('peers.col_mix')), mix);
        notes(ctx, m.s).forEach(function (n) { numbers.push(h('p', { class: 'small soft peer-note' }, n)); });
      }
      body.push(h('div', { class: ['peer-numbers', dimmed(m) && 'peer-dim'] }, numbers));
    }
    // Old numbers (a refused or lost club) still open their posts: the panel says how old they are.
    if (m.s) body.push(postsButton(ctx, m));
    if (m.s && (m.state === 'ok' || m.you)) body.push(checkedLine(ctx, m));
    return h('section', {
      class: ['card', 'peer-card', 'is-' + m.state, m.you && 'peer-you'], testid: m.you ? 'peer-you' : 'peer-card',
      'aria-labelledby': m.you ? 'peer-h-you' : 'peer-h-' + m.handle.replace(/\./g, '-'), 'aria-busy': m.state === 'loading' ? 'true' : null,
    }, head, body);
  }

  // ---------- table (1100 px and up) ----------

  function sortHeader(ctx, c) {
    var ui = ctx.ui;
    var h = ui.h;
    var on = st.sort === c.by;
    var btn = h('button', { type: 'button', class: 'th-sort', 'data-key': 'sort:' + c.by, testid: 'peer-sort' },
      h('span', { 'aria-hidden': c.th !== c.key ? 'true' : null }, ctx.t(c.th), c.by === 'perPost' ? h('span', { class: 'th-sub' }, ctx.t('peers.col_likes_comments')) : null),
      c.th !== c.key ? ui.srOnly(ctx.t(c.key) + (c.by === 'perPost' ? ', ' + ctx.t('peers.col_likes_comments') : '')) : null,
      on ? ui.icon('down', 'ico-small') : null);
    btn.addEventListener('click', function () { sortBy(ctx, c.by); });
    return h('th', { scope: 'col', class: ['num', 'col-' + c.by], 'aria-sort': on ? 'descending' : null }, btn);
  }

  function cell(ctx, m, c, top) {
    var h = ctx.ui.h;
    if (!m.s) {
      var still = m.state !== 'loading';
      return h('td', { class: 'num' }, m.state === 'idle' || m.state === 'loading' ? skel(ctx, still) : null);
    }
    var v = value(ctx, m.s, c.by);
    var best = !m.you && m.state === 'ok' && !v.soft && top[c.by] != null && m.s[c.by] === top[c.by];
    return h('td', { class: 'num' },
      h('span', { class: ['peer-value', v.soft ? 'peer-value-words' : 'num', best && 'peer-best'] }, v.text),
      v.sub ? h('span', { class: 'cell-sub' }, v.sub) : null);
  }

  function rowGroup(ctx, m, you, top) {
    var ui = ctx.ui;
    var h = ui.h;
    var posts = m.s ? topPosts(ctx, m) : null;
    // Her row opens only to posts; a club's row also holds Update and Remove.
    var canOpen = !!m.s && (m.you ? !!posts : (m.state === 'ok' || m.state === 'refused' || m.state === 'not_found'));
    var open = canOpen && !!st.open[m.key];
    var detailId = 'peer-detail-' + m.key.replace(/[@.]/g, '-');
    var expand = null;
    if (canOpen) {
      expand = h('button', {
        type: 'button', class: 'btn btn-icon peer-expand', 'aria-expanded': String(open), 'aria-controls': detailId,
        'aria-label': ctx.t('peers.btn_details', { USERNAME: m.handle }), 'data-key': 'expand:' + m.key, testid: 'peer-expand',
      }, ui.icon('chev', 'peer-expand-chev'));
    }
    var main = h('tr', { class: 'peer-row' },
      h('th', { scope: 'row', class: 'peer-club' }, nameBlock(ctx, m, 'span')),
      SORTS.map(function (c) { return cell(ctx, m, c, top); }),
      h('td', { class: 'peer-mix-cell' }, m.s ? mixBlock(ctx, m) : null),
      h('td', { class: 'peer-expand-cell' }, expand));
    var under = [];
    var read = readLine(ctx, m, you);
    if (read) under.push(h('p', { class: 'peer-read', testid: 'peer-read' }, read));
    if (m.you && m.state !== 'ok') under.push(ownState(ctx, m));
    // Not loaded, loading or refused with no numbers: Remove sits on the same line as the state's
    // own action (Update, Try again); not found already offers it.
    var inlineRemove = !m.you && !canOpen && m.state !== 'not_found';
    var state = m.you ? null : stateBlock(ctx, m, inlineRemove ? removeButton(ctx, m) : null);
    if (state) under.push(state);
    if (m.s) notes(ctx, m.s).forEach(function (n) { under.push(h('p', { class: 'small soft peer-note' }, n)); });
    var readRow = h('tr', { class: 'peer-read-row' }, h('td', { colspan: '7' }, under));
    var detail = null;
    if (canOpen) {
      detail = h('tr', { class: 'peer-detail-row', id: detailId, hidden: !open }, h('td', { colspan: '7' },
        posts,
        m.you ? null : h('div', { class: 'row peer-actions' }, updateButton(ctx, m), removeButton(ctx, m), checkedLine(ctx, m))));
    }
    var group = h('tbody', {
      class: ['peer-group', 'is-' + m.state, m.you && 'peer-you', open && 'is-open', dimmed(m) && 'peer-dim-numbers'],
      testid: m.you ? 'peer-you' : 'peer-row', 'aria-busy': m.state === 'loading' ? 'true' : null,
    }, main, readRow, detail);
    if (canOpen) {
      var set = function (on) {
        st.open[m.key] = on;
        expand.setAttribute('aria-expanded', String(on));
        detail.hidden = !on;
        group.classList.toggle('is-open', on);
      };
      expand.addEventListener('click', function () { set(!st.open[m.key]); });
      // The whole row opens on a mouse click; the expand button is the control for keyboard and
      // screen readers. Clicks on a link, a button or the mix bar keep their own meaning.
      main.addEventListener('click', function (e) {
        var t = e.target;
        if (t && t.closest && t.closest('button, a, input, select, .mix-bar')) return;
        set(!st.open[m.key]);
      });
    }
    return group;
  }

  function table(ctx, rows, you, top) {
    var ui = ctx.ui;
    var h = ui.h;
    return h('div', { class: 'card peer-table-card' },
      h('table', { class: 'peer-table', testid: 'peer-table' },
        h('caption', { class: 'sr-only' }, ctx.t('peers.title')),
        h('colgroup', null, ['club'].concat(SORTS.map(function (c) { return c.by; }), ['mix', 'expand']).map(function (c) { return h('col', { class: 'col-' + c }); })),
        h('thead', null, h('tr', null,
          h('th', { scope: 'col', class: 'col-club' }, ctx.t('peers.col_account')),
          SORTS.map(function (c) { return sortHeader(ctx, c); }),
          h('th', { scope: 'col' }, h('span', { 'aria-hidden': 'true' }, ctx.t('peers.th_mix')), ui.srOnly(ctx.t('peers.col_mix'))),
          h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, ctx.t('peers.col_details'))))),
        rows.map(function (m) { return rowGroup(ctx, m, you, top); })));
  }

  // ---------- the page ----------

  function sortBy(ctx, by) {
    st.sort = by;
    safePaint(ctx);
    var col = SORTS.filter(function (c) { return c.by === by; })[0];
    if (st.regions) {
      // Cleared first, so the same words said twice are announced twice.
      st.regions.live.textContent = '';
      st.regions.live.textContent = ctx.t('peers.sorted_by', { COLUMN: ctx.t(col.key) });
    }
  }

  function sortSelect(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var sel = ui.select({
      options: SORTS.map(function (c) { return { value: c.by, label: ctx.t(c.key) }; }), value: st.sort, cls: 'peer-sort-select',
      onChange: function (v) { sortBy(ctx, v); },
    });
    sel.setAttribute('data-key', 'sort-select');
    sel.setAttribute('data-testid', 'peer-sort-select');
    sel.id = 'peer-sort-select';
    return h('div', { class: 'peer-sort' }, h('label', { for: sel.id, class: 'peer-sort-label' }, ctx.t('peers.sort_label')), sel);
  }

  function head(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    return h('div', { class: 'page-head' },
      h('a', { href: '#/more', class: 'quiet-link back-link' }, ui.icon('back'), ctx.t('nav.menu')),
      h('h1', null, ctx.t('peers.title')),
      h('p', { class: 'page-sub' }, ctx.t('peers.help')));
  }

  function addForm(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var input = h('input', {
      class: 'input', type: 'text', inputmode: 'text', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false',
      placeholder: ctx.t('peers.field_placeholder'), testid: 'peer-input',
    });
    st.input = input;
    var field = ui.field({ label: ctx.t('peers.field_label'), control: input });
    var add = ui.button({ label: ctx.t('peers.btn_add'), variant: 'secondary', type: 'submit', icon: 'plus', testid: 'peer-add' });
    var form = h('form', { class: 'inline-form', novalidate: true, testid: 'peer-form' }, field, add);
    // While the lookup waits (behind an Update that is running) or runs: what the busy button is doing.
    var status = h('p', { class: 'small soft peer-add-status', role: 'status', testid: 'peer-add-status' });
    var idle = function () { ui.setBusy(add, false); status.textContent = ''; };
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
          : handles.length >= maxPeers(ctx) ? ctx.t('peers.max_reached', { N: maxPeers(ctx) }) : null;
      field.setError(error);
      if (error) { input.focus(); return; }
      if (ctx.mode === 'none') {
        setList(ctx, handles.concat(handle));
        added(handle);
        safePaint(ctx);
        return;
      }
      // M5: looked up first; an account Instagram cannot find (or a lookup that fails) is not added.
      var mine = st;
      ui.setBusy(add, true, ctx.t('app.loading'));
      status.textContent = ctx.t('peers.loading_club', { USERNAME: handle });
      serial(function () {
        // Rate limit, key or offline: the same stop as a run, set before the next queued lookup starts.
        return Promise.resolve().then(function () { return ctx.actions.loadPeer(handle); }).catch(function (err) {
          if (mine === st && !(err && err.stale)) stopOn(ctx.errorOf(err));
          throw err;
        });
      }).then(function (r) {
        idle();
        if (mine !== st) return;
        var now = list(ctx);
        if (now.indexOf(handle) < 0) setList(ctx, now.concat(handle));
        st.results[handle] = okResult(r);
        added(handle);
        safePaint(ctx);
      }).catch(function (err) {
        idle();
        if (mine !== st || (err && err.stale)) return;
        var x = ctx.errorOf(err);
        field.setError(ctx.errorText(x.key, x.vars));
        safePaint(ctx);
        input.focus();
      });
    });
    return ui.card({ body: [form, status] });
  }

  function keyOf(el, region) {
    var n = el;
    while (n && n !== region) {
      if (n.getAttribute && n.getAttribute('data-key')) return n.getAttribute('data-key');
      n = n.parentNode;
    }
    return null;
  }

  // The update from the old console kept only the first MAX_PEERS clubs: said once, with the names
  // it left out (up to 50), until she closes it (count and names are then cleared from her lists).
  function cutNote(ctx, cut) {
    var max = maxPeers(ctx);
    var close = ctx.ui.button({
      label: ctx.t('common.close'), variant: 'secondary', testid: 'peers-cut-close',
      onClick: function () {
        ctx.update(function (d) { d.lists.peersCut = 0; d.lists.peersCutNames = []; });
        safePaint(ctx);
        // The button is gone: focus moves to the add field rather than to the page.
        if (st.input) st.input.focus();
      },
    });
    close.setAttribute('data-key', 'cut-close');
    var names = (ctx.lists.peersCutNames || []).map(function (x) { return '@' + x; });
    var text = [ctx.t('peers.migrated_cut', { N: max + cut, MAX: max })];
    // Names past the 50 kept are counted, not listed.
    var listed = names.length < cut ? ctx.t('peers.migrated_cut_more', { NAMES: names.join(', '), N: cut - names.length }) : names.join(', ');
    if (names.length) text.push(ctx.tn('peers.migrated_cut_names', cut, { NAMES: listed }));
    return ctx.ui.banner({ variant: 'info', compact: true, testid: 'peers-cut', text: text, actions: [close] });
  }

  function paintClubs(ctx) {
    if (!st.regions || !st.regions.clubs.isConnected) return;
    lastCtx = ctx;
    var ui = ctx.ui;
    // The marks the shared tooltip points at are about to be replaced.
    ui.hideTip();
    var h = ui.h;
    var region = st.regions.clubs;
    var active = g.document && g.document.activeElement;
    var focusKey = active && region.contains(active) ? keyOf(active, region) : null;

    var handles = list(ctx);
    var you = ownModel(ctx);
    var clubs = ctx.core.analysis.sortPeers(handles.map(function (x) { return clubModel(ctx, x); }), st.sort);
    var rows = [you].concat(clubs);
    var parts = [];

    var updateAll = ui.button({
      label: ctx.t('peers.btn_update'), variant: 'primary', icon: 'refresh', busyLabel: ctx.t('app.refreshing'), testid: 'peers-update',
      onClick: function () { run(ctx, list(ctx), true); },
    });
    updateAll.setAttribute('data-key', 'update-all');
    if (ctx.mode === 'none') ui.setDisabled(updateAll, true, ctx.t('errors.not_connected'));
    if (busy()) ui.setBusy(updateAll, true);
    var isWide = wide();
    var cut = ctx.isDemo ? 0 : ctx.lists.peersCut || 0;
    if (cut) parts.push(cutNote(ctx, cut));
    if (handles.length) {
      parts.push(h('div', { class: 'peers-toolbar' }, updateAll, isWide ? null : sortSelect(ctx)));
    } else {
      var suggested = ctx.isDemo ? null : ui.button({
        label: ctx.t('peers.btn_load_suggested'), variant: 'secondary', testid: 'peers-suggested',
        onClick: function () {
          setList(ctx, ctx.kit.peers.accounts.filter(function (a) { return a.verified_handle; }).map(function (a) { return a.handle; }).slice(0, maxPeers(ctx)));
          safePaint(ctx);
          run(ctx, list(ctx), true);
        },
      });
      parts.push(ui.card({ body: [ui.emptyBlock({ icon: 'users', text: ctx.t('peers.empty'), action: suggested }), suggested ? h('p', { class: 'small soft peers-suggested-help' }, ctx.t('peers.suggested_help')) : null] }));
    }
    parts.push(h('div', { class: 'peers-notes' },
      h('p', { class: 'peer-note-line' }, ui.icon('info', 'ico-small'), h('span', null, ctx.t('peers.not_for_others'))),
      h('p', { class: 'small soft', testid: 'peers-period' }, you.stale && you.asOf ? ctx.t('peers.period_note_stale', { DATE: asOfText(ctx, you.asOf) }) : ctx.t('peers.period_note'))));
    var top = tops(clubs);
    parts.push(isWide ? table(ctx, rows, you, top)
      : h('div', { class: 'grid peer-grid', testid: 'peer-grid' }, rows.map(function (m) { return card(ctx, m, you); })));
    ui.append(ui.clear(region), parts);

    if (focusKey) {
      var again = region.querySelector('[data-key="' + focusKey + '"]');
      if (again) again.focus();
    }
    // An open "Top 3 recent posts" panel reads the club's numbers again and finds its new opener.
    ui.drillRefresh();
  }

  function render(root, ctx) {
    var h = ctx.ui.h;
    wire();
    st.regions = {
      clubs: h('div', { class: 'stack peers-body' }),
      live: h('p', { class: 'sr-only', 'aria-live': 'polite', testid: 'peers-live' }),
    };
    ctx.ui.append(root, [head(ctx), addForm(ctx), st.regions.live, st.regions.clubs]);
    safePaint(ctx);
    // Clubs never looked up in this session are looked up once, one at a time, unless a run has
    // stopped (rate limit, key, offline): then they say why they are not loaded, and wait for her.
    var missing = list(ctx).filter(function (x) { return !st.results[x]; });
    if (missing.length) run(ctx, missing, false);
  }

  function onData(section, ctx) {
    if (section === 'profile' || section === 'media') safePaint(ctx);
  }

  return { render: render, onData: onData, reset: reset, normalizeHandle: normalizeHandle, openPosts: openPosts, YOU: YOU };
});

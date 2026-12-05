// Hashtags (#/hashtags): look up a hashtag within Instagram's limit of 30 different tags per
// rolling 7 days (docs/META-FACTS.md row 2), the ready-made sets from the kit, and a way to her own
// best tags. SPEC 10.4. A tag looked up inside its 7 days is shown from what the app holds, because
// fetching its posts again would count as a new lookup.
(function (root, factory) {
  var screen = factory();
  if (typeof module === 'object' && module.exports) module.exports = screen;
  else (root.OPS.screens = root.OPS.screens || {}).hashtags = screen;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var TYPE_KEYS = { reel: 'common.type_reel', carousel: 'common.type_carousel', post: 'common.type_image', story: 'common.type_story' };

  // current: {tag, top, recent (null when that list failed), topError, recentError, held (served from memory), at}
  var st;
  function fresh() { return { current: null, view: 'top', busy: false, error: null, regions: null }; }
  st = fresh();

  // Mode change, account change or erase: another account's results never show.
  function reset() { st = fresh(); }

  // '#Padel ' -> 'padel'; spaces, symbols or an empty value -> null.
  function cleanTag(raw) {
    var s = String(raw || '').trim().replace(/^#+/, '').toLowerCase();
    return /^[\p{L}\p{N}_]{1,100}$/u.test(s) ? s : null;
  }

  function head(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    return h('div', { class: 'page-head' },
      h('a', { href: '#/more', class: 'quiet-link back-link' }, ui.icon('back'), ctx.t('nav.menu')),
      h('h1', null, ctx.t('hashtags.title')),
      h('p', { class: 'page-sub' }, ctx.t('hashtags.help')));
  }

  function nextFree(ctx, quota) {
    return ctx.date(quota.nextFreeAt, { weekday: 'long', day: 'numeric', month: 'long' });
  }

  function show(tag, res, held, at) {
    st.current = {
      tag: tag, top: res.top || null, recent: res.recent || null,
      topError: res.top ? null : (res.topError || { key: 'errors.unknown' }),
      recentError: res.recent ? null : (res.recentError || { key: 'errors.unknown' }),
      held: held, at: at,
    };
    st.error = null;
  }

  function search(ctx, tag) {
    var d = ctx.actions.hashtagDecision(tag);
    st.regions.field.setError(null);
    if (d.action === 'cached') {
      show(tag, d.cached, true, d.cached.t);
      paint(ctx);
      return;
    }
    // The limit banner with the date is already above the field; the field says why nothing ran.
    if (d.action === 'blocked') {
      paintStatus(ctx);
      st.regions.field.setError(ctx.t('hashtags.limit_reached_title'));
      st.regions.input.focus();
      return;
    }
    var ask = d.counts
      ? ctx.ui.confirm({ title: '#' + tag, text: ctx.t('hashtags.confirm_search'), confirmLabel: ctx.t('common.yes'), testid: 'hashtag-confirm' })
      : Promise.resolve(true);
    ask.then(function (ok) {
      if (!ok) return;
      st.busy = true;
      st.error = null;
      paint(ctx);
      ctx.actions.lookupHashtag(tag).then(function (r) {
        show(tag, r, !d.counts, Date.now());
      }, function (e) {
        st.current = null;
        st.error = ctx.errorOf(e);
      }).then(function () {
        st.busy = false;
        paint(ctx);
      });
    });
  }

  function searchCard(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var input = h('input', {
      class: 'input', type: 'text', inputmode: 'text', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false',
      placeholder: ctx.t('hashtags.field_placeholder'), testid: 'hashtag-input',
    });
    var field = ui.field({ label: ctx.t('hashtags.field_label'), control: input });
    var btn = ui.button({ label: ctx.t('hashtags.btn_search'), variant: 'primary', type: 'submit', testid: 'hashtag-search', busyLabel: ctx.t('app.loading') });
    if (ctx.mode === 'none') ui.setDisabled(btn, true, ctx.t('errors.not_connected'));
    var form = h('form', { class: 'inline-form', novalidate: true }, field, btn);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (st.busy) return;
      var tag = cleanTag(input.value);
      field.setError(tag ? null : ctx.t('errors.hashtag_not_found'));
      if (!tag) { input.focus(); return; }
      input.value = tag;
      search(ctx, tag);
    });
    st.regions.input = input;
    st.regions.field = field;
    st.regions.searchBtn = btn;
    return ui.card({ body: [h('div', { class: 'stack' }, st.regions.status, form)] });
  }

  function paintStatus(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var q = ctx.actions.hashtagQuota();
    var limit = ctx.core.storage.HASHTAG_LIMIT;
    var parts = [ui.meter({ value: q.used, max: limit, text: ctx.t('hashtags.counter', { USED: q.used }) })];
    if (q.left === 0) {
      parts.push(ui.banner({
        variant: 'warn', testid: 'hashtag-limit', title: ctx.t('hashtags.limit_reached_title'),
        text: ctx.t('errors.hashtag_limit', { DATE: nextFree(ctx, q) }),
      }));
    }
    if (q.tags.length) {
      parts.push(h('div', { class: 'stack ht-history' },
        h('h2', { class: 'ht-small-title' }, ctx.t('hashtags.history_title')),
        h('div', { class: 'chips', testid: 'hashtag-history' }, q.tags.map(function (tag) {
          return h('button', {
            type: 'button', class: 'chip ht-chip', 'aria-pressed': String(!!(st.current && st.current.tag === tag)),
            onClick: function () { st.regions.input.value = tag; search(ctx, tag); },
          }, '#' + tag);
        }))));
    }
    ui.append(ui.clear(st.regions.status), parts);
    if (st.regions.searchBtn) ui.setBusy(st.regions.searchBtn, st.busy);
  }

  function resultCard(ctx, m) {
    var ui = ctx.ui;
    var format = ctx.core.util.formatOf(m);
    var type = ctx.t(TYPE_KEYS[format] || 'common.type_image');
    var caption = String(m.caption || '').split('\n')[0];
    return ui.postCard({
      testid: 'hashtag-post', alt: caption.slice(0, 80) || type, type: type,
      date: m.timestamp ? ctx.date(m.timestamp, { day: 'numeric', month: 'short' }) : null, caption: caption,
      metrics: [
        { value: m.like_count == null ? ctx.t('common.not_available') : ctx.number(+m.like_count), label: ctx.t('posts.col_likes') },
        { value: ctx.number(+m.comments_count || 0), label: ctx.t('posts.col_comments') },
      ],
      actions: [ui.instagramLink(m.permalink, ctx.t('posts.btn_open_post'))],
    });
  }

  function paintResults(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var box = ui.clear(st.regions.results);
    if (st.busy) { box.appendChild(ui.card({ body: [ui.loadingBlock()] })); return; }
    if (st.error) { box.appendChild(ui.errorBlock({ error: st.error })); return; }
    var cur = st.current;
    if (!cur) { box.appendChild(ui.card({ body: [ui.emptyBlock({ icon: 'hash', text: ctx.t('hashtags.empty') })] })); return; }
    var panel = h('div', { class: 'ht-panel', role: 'tabpanel', id: 'ht-panel', 'aria-labelledby': 'tab-' + st.view });
    var fill = function () {
      var list = cur[st.view];
      // A list that failed says so and can be fetched again; inside its 7 days that is free.
      if (!list) {
        ui.clear(panel).appendChild(ui.errorBlock({ error: cur[st.view + 'Error'], onRetry: function () { search(ctx, cur.tag); } }));
        return;
      }
      ui.clear(panel).appendChild(list.length
        ? h('div', { class: 'grid grid-2' }, list.map(function (m) { return resultCard(ctx, m); }))
        : ui.emptyBlock({ text: ctx.t('hashtags.no_results') }));
    };
    fill();
    box.appendChild(ui.card({
      title: '#' + cur.tag, headId: 'ht-results', testid: 'hashtag-results',
      body: [h('div', { class: 'stack' },
        cur.held ? ui.banner({ variant: 'info', compact: true, text: ctx.t('hashtags.searched_before'), testid: 'hashtag-held' }) : null,
        h('p', { class: 'small soft' }, ctx.t('app.last_updated', { TIME: ctx.agoRef(cur.at) })),
        h('p', null, ctx.t('hashtags.advice')),
        ui.segmented({
          label: '#' + cur.tag, value: st.view,
          options: [
            { value: 'top', label: ctx.t('hashtags.results_top'), controls: 'ht-panel' },
            { value: 'recent', label: ctx.t('hashtags.results_recent'), controls: 'ht-panel' },
          ],
          onChange: function (v) { st.view = v; panel.setAttribute('aria-labelledby', 'tab-' + v); fill(); },
        }),
        panel)],
    }));
  }

  function paintOwn(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var a = ctx.analysis;
    var media = ctx.section('media');
    var body;
    if (a) {
      var top = ctx.core.analysis.ownHashtagStats(a.list).slice(0, 5);
      body = top.length
        ? h('div', { class: 'chips' }, top.map(function (x) { return h('span', { class: 'meta-chip ht-chip' }, x.tag); }))
        : h('p', { class: 'soft' }, ctx.t('posts.empty_hashtags'));
    } else if (media.status === 'error') {
      body = ui.errorBlock({ error: media.error, onRetry: function () { ctx.actions.refresh(); } });
    } else if (ctx.mode !== 'none') {
      body = ui.loadingBlock({ lines: 1 });
    }
    ui.clear(st.regions.own).appendChild(ui.card({
      title: ctx.t('results.q_hashtags'), headId: 'ht-own', testid: 'hashtag-own',
      body: body ? [body] : null,
      footer: [ui.linkButton({ href: '#/results/posts', label: ctx.t('posts.sec_hashtags_used'), variant: 'quiet' })],
    }));
  }

  function setBlock(ctx, set, title) {
    var ui = ctx.ui;
    var h = ui.h;
    var noteId = 'ht-set-' + set.id;
    var copy = ui.button({
      label: ctx.t('hashtags.btn_copy_set'), variant: 'secondary', icon: 'copy', testid: 'hashtag-copy',
      ariaLabel: title ? ctx.t('hashtags.btn_copy_set') + ': ' + title : null,
      onClick: function () {
        ui.copyText(set.tags.join(' ')).then(function (ok) { ctx.toast(ctx.t(ok ? 'app.toast_copied' : 'errors.copy_failed')); });
      },
    });
    if (set.note) copy.setAttribute('aria-describedby', noteId);
    return h('div', { class: 'ht-set', testid: 'hashtag-set' },
      title ? h('h3', null, title) : null,
      set.note ? h('p', { class: 'small soft', id: noteId }, ctx.pick(set.note)) : null,
      h('div', { class: 'chips' }, set.tags.map(function (t) { return h('span', { class: 'meta-chip ht-chip' }, t); })),
      h('div', { class: 'row' }, copy));
  }

  function setsBlock(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var sets = ctx.kit.hashtags.sets;
    var ofType = function (type) { return sets.filter(function (s) { return s.type === type; }); };
    var group = function (title, id, blocks) {
      return blocks.length ? ui.card({ title: title, level: 3, headId: id, body: [h('div', { class: 'stack ht-sets' }, blocks)] }) : null;
    };
    // A local or padel set has its own title when the kit names it (hashtags.set_<id>); no key, no heading.
    var named = function (s) {
      var key = 'hashtags.set_' + s.id;
      return setBlock(ctx, s, ctx.i18n.has(key) ? ctx.t(key) : null);
    };
    return h('section', { class: 'stack', 'aria-labelledby': 'ht-sets' },
      h('h2', { id: 'ht-sets' }, ctx.t('hashtags.sets_title')),
      h('p', null, ctx.t('hashtags.sets_help')),
      h('p', { class: 'soft' }, ctx.pick(ctx.kit.hashtags.rules.advice)),
      h('div', { class: 'grid grid-2 ht-set-grid' },
        group(ctx.t('hashtags.set_local'), 'ht-set-local', ofType('local').map(named)),
        group(ctx.t('hashtags.set_padel'), 'ht-set-padel', ofType('padel').map(named)),
        group(ctx.t('create.label_theme'), 'ht-set-theme', ofType('pillar').map(function (s) {
          return setBlock(ctx, s, ctx.t('create.themes.' + s.pillars[0] + '.label'));
        })),
        group(ctx.t('hashtags.set_brand'), 'ht-set-brand', ofType('brand').map(function (s) { return setBlock(ctx, s); }))));
  }

  function paint(ctx) {
    paintStatus(ctx);
    paintResults(ctx);
  }

  function render(root, ctx) {
    var h = ctx.ui.h;
    st.regions = { status: h('div', { class: 'stack' }), results: h('div'), own: h('div') };
    ctx.ui.append(root, [head(ctx), searchCard(ctx), st.regions.results, st.regions.own, setsBlock(ctx)]);
    paint(ctx);
    paintOwn(ctx);
  }

  function onData(section, ctx) {
    if (!st.regions || !st.regions.own.isConnected) return;
    if (section === 'media' || section === 'profile') paintOwn(ctx);
  }

  return { render: render, onData: onData, reset: reset, cleanTag: cleanTag };
});

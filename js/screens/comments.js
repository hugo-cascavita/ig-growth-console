// Comments (#/comments): comments waiting for an answer, a suggested reply she edits, a confirm
// before anything reaches Instagram, and the posts the club was tagged in. SPEC 4.18 and 10.2.
// Comment text, usernames and captions are strangers' text: they only ever go in as text nodes.
(function (root, factory) {
  var screen = factory();
  if (typeof module === 'object' && module.exports) module.exports = screen;
  else (root.OPS.screens = root.OPS.screens || {}).comments = screen;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var SCAN_OPTIONS = [10, 20, 30, 60];

  // Kept across re-renders: what she typed, the suggestion per comment, the last post error.
  // Whether a reply is in flight or may already be on Instagram is the app's (ctx.replyGuard): it
  // survives repaints, language switches, this reset, reloads and other tabs.
  // sent[id]: posted from this screen (the app also keeps it for 24 h: replyGuard 'sent');
  // checking[id]: a check of the replies is running.
  // areas[id]: {sync, showError, connected} of the reply area last built for that comment, so an
  // answer that arrives after a repaint updates the card on screen, not a detached one.
  var st;
  function fresh() { return { scan: 20, compiled: null, suggestions: {}, drafts: {}, errors: {}, sent: {}, checking: {}, areas: {}, regions: null }; }
  st = fresh();

  // 'sending' | 'unknown' | 'sent' | 'failed' | null
  function replyStatus(ctx, id) {
    var guard = ctx.replyGuard(id);
    if (guard) return guard;
    if (st.sent[id]) return 'sent';
    return st.errors[id] ? 'failed' : null;
  }

  function updateArea(id) {
    var a = st.areas[id];
    if (!a || !a.connected()) return;
    a.sync();
    a.showError();
  }

  // Mode change, account change or erase: nothing typed for one account shows under another.
  function reset() { st = fresh(); }

  // 'empty' | 'placeholder' | 'ok'. A reply that still contains "{{" is never posted (SPEC 10.2).
  function replyState(text) {
    var t = String(text || '');
    if (!t.trim()) return 'empty';
    return t.indexOf('{{') >= 0 ? 'placeholder' : 'ok';
  }

  function head(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    return h('div', { class: 'page-head' },
      h('a', { href: '#/more', class: 'quiet-link back-link' }, ui.icon('back'), ctx.t('nav.menu')),
      h('h1', null, ctx.t('comments.title')),
      h('p', { class: 'page-sub' }, ctx.t('comments.help')));
  }

  function accountName(ctx) {
    var p = ctx.data('profile');
    return (p && p.username) || ctx.settings.username || '';
  }

  // The suggestion (always English) is made once per comment and the rotation saved then, so
  // re-renders and language switches never move it on.
  function suggestionFor(ctx, c) {
    if (!st.compiled) st.compiled = ctx.core.replies.compile(ctx.kit.replies);
    if (!Object.prototype.hasOwnProperty.call(st.suggestions, c.id)) {
      var s = ctx.core.replies.suggestReply(c.text, { compiled: st.compiled, rotation: ctx.lists.rotation.replies || {} });
      st.suggestions[c.id] = s;
      ctx.update(function (d) { d.lists.rotation.replies = s.rotation; });
    }
    return st.suggestions[c.id];
  }

  function registry(ctx) {
    var byId = {};
    ctx.kit.placeholders.forEach(function (p) { byId[p.id] = p; });
    return byId;
  }

  // Kit text with {{NAME}} shown as the placeholder's label in her language, never raw braces.
  function withLabels(ctx, text) {
    var ui = ctx.ui;
    var reg = registry(ctx);
    return ctx.core.placeholders.segments(text).map(function (s) {
      if (s.t === 'text') return s.v;
      var p = reg[s.id];
      return ui.h('span', { class: 'ph-label' }, p ? ctx.pick(p.label) : s.id);
    });
  }

  function followUp(ctx, s) {
    if (!s.followUp) return null;
    var h = ctx.ui.h;
    return h('div', { class: 'cmt-note' },
      h('p', { class: 'cmt-note-label' }, ctx.t('comments.follow_up_label')),
      h('p', null, withLabels(ctx, ctx.pick(s.followUp))));
  }

  function demoBlocked(ctx) {
    var ui = ctx.ui;
    var d;
    var connect = ui.linkButton({ href: '#/start', label: ctx.t('app.demo_banner_btn_connect'), variant: 'primary' });
    connect.addEventListener('click', function () { d.close(); });
    d = ui.dialog({
      title: ctx.t('app.demo_banner_title'), testid: 'demo-blocked',
      body: [ui.h('p', null, ctx.t('errors.demo_action_blocked'))],
      actions: [ui.button({ label: ctx.t('common.close'), variant: 'secondary', onClick: function () { d.close(); } }), connect],
    });
  }

  function fillDialog(ctx, p, onSave, onClose) {
    var ui = ctx.ui;
    var input = ui.h('input', { class: 'input', type: 'text', autocomplete: 'off' });
    var d;
    var save = function () {
      var v = input.value.trim();
      if (v) onSave(v);
      d.close();
    };
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); save(); } });
    d = ui.dialog({
      title: p.label, initialFocus: input, onClose: onClose,
      body: [ui.field({ label: p.label, control: input, help: p.hint || null })],
      actions: [
        ui.button({ label: ctx.t('common.cancel'), variant: 'secondary', onClick: function () { d.close(); } }),
        ui.button({ label: ctx.t('common.save'), variant: 'primary', onClick: save }),
      ],
    });
  }

  function replyArea(ctx, c, s) {
    var ui = ctx.ui;
    var h = ui.h;
    var account = accountName(ctx);
    var taId = 'reply-' + c.id;
    var ta = h('textarea', { id: taId, class: 'input', rows: '3', placeholder: ctx.t('comments.reply_placeholder'), dataset: { commentId: c.id }, testid: 'reply-text' });
    ta.value = st.drafts[c.id] || '';
    var taField = h('div', { class: 'field' }, h('label', { class: 'sr-only', for: taId }, ctx.t('comments.btn_reply')), ta);
    var fills = h('div', { class: 'cmt-fills' });
    var warn = h('p', { class: 'field-error', hidden: true, testid: 'placeholder-warning' }, ui.icon('alert'), ctx.t('create.placeholder_warning'));
    var errBox = h('div', { 'aria-live': 'polite' });
    var post;

    function showError() {
      ui.clear(errBox);
      var status = replyStatus(ctx, c.id);
      if (status === 'unknown') {
        var checkBtn = ui.button({ label: ctx.t('comments.btn_check'), variant: 'secondary', testid: 'reply-check', onClick: check });
        if (st.checking[c.id]) ui.setBusy(checkBtn, true);
        errBox.appendChild(ui.banner({ variant: 'warn', text: ctx.t('errors.reply_unknown'), testid: 'reply-unknown', actions: [checkBtn] }));
      } else if (status === 'failed') {
        errBox.appendChild(ui.errorBlock({ error: st.errors[c.id], onRetry: submit }));
      }
    }

    // Looks for the club's reply before allowing another send. The guard goes only when the check
    // has read the replies and the send is at least two minutes old; a check that fails, or one
    // that comes too soon, leaves Post blocked and says why.
    function check() {
      if (st.checking[c.id]) return;
      st.checking[c.id] = true;
      updateArea(c.id);
      ctx.actions.checkReply(c.id).then(function (outcome) {
        var found = outcome === 'found';
        delete st.checking[c.id];
        delete st.errors[c.id];
        if (found) { st.sent[c.id] = true; ctx.toast(ctx.t('comments.success')); }
        if (outcome === 'too_soon') ctx.toast(ctx.t('comments.check_not_yet'));
        updateArea(c.id);
        if (found) delete st.drafts[c.id];
      }, function (err) {
        delete st.checking[c.id];
        if (!(err && err.stale)) {
          var e = ctx.errorOf(err);
          ctx.toast(ctx.errorText(e.key, e.vars));
        }
        updateArea(c.id);
      });
    }

    function paintFills() {
      ui.clear(fills);
      var found = ctx.core.placeholders.classify(ta.value, ctx.kit.placeholders);
      var items = found.known.map(function (p) { return { id: p.id, label: ctx.pick(p.label), hint: ctx.pick(p.hint) }; })
        .concat(found.unknown.map(function (id) { return { id: id, label: id, hint: '' }; }));
      items.forEach(function (p) {
        fills.appendChild(h('div', { class: 'cmt-fill' },
          h('button', {
            type: 'button', class: 'ph-chip', testid: 'placeholder-chip', 'aria-label': p.hint ? p.label + ', ' + p.hint : p.label,
            onClick: function () {
              fillDialog(ctx, p, function (v) {
                ta.value = ta.value.split('{{' + p.id + '}}').join(v);
                sync();
              }, function () { if (!fills.contains(document.activeElement)) ta.focus(); });
            },
          }, p.label),
          p.hint ? h('span', { class: 'small soft', 'aria-hidden': 'true' }, p.hint) : null));
      });
    }

    // Busy only when the state changes: setBusy adds a spinner each time it is turned on.
    function busy(on) {
      if ((post.getAttribute('aria-busy') === 'true') !== on) ui.setBusy(post, on, ctx.t('comments.posting'));
    }

    // Post is disabled while a reply is in flight, may already be on Instagram, or was just posted,
    // and for an empty reply, one with {{ left, or no account name yet.
    function sync() {
      st.drafts[c.id] = ta.value;
      var state = replyState(ta.value);
      var status = replyStatus(ctx, c.id);
      paintFills();
      warn.hidden = state !== 'placeholder';
      busy(status === 'sending');
      var reason = status === 'sending' ? ctx.t('comments.posting')
        : status === 'unknown' ? ctx.t('errors.reply_unknown')
          : status === 'sent' ? ctx.t('comments.success')
            : state === 'empty' ? ctx.t('comments.reply_placeholder')
              : state === 'placeholder' ? ta
                : !account ? ctx.t('app.loading_instagram') : null;
      ui.setDisabled(post, reason !== null, reason);
    }

    function blocked() {
      var status = replyStatus(ctx, c.id);
      return status === 'sending' || status === 'unknown' || status === 'sent';
    }

    function submit() {
      var text = ta.value.trim();
      if (replyState(text) !== 'ok' || !account || blocked()) return;
      // Demo: the info dialog replaces the confirm (SPEC 10.2).
      if (ctx.isDemo) { demoBlocked(ctx); return; }
      ui.confirm({
        title: ctx.t('comments.confirm_title'), testid: 'reply-confirm',
        text: ctx.t('comments.confirm_text', { USERNAME: account }),
        body: [h('blockquote', { testid: 'reply-confirm-text' }, text)],
        confirmLabel: ctx.t('comments.confirm_btn'),
      }).then(function (ok) {
        // Something may have started a send while the dialog was open (another card, another tab).
        if (!ok || blocked()) { updateArea(c.id); return; }
        delete st.errors[c.id];
        var sending = ctx.actions.postReply(c.id, text);
        updateArea(c.id);
        sending.then(function () {
          st.sent[c.id] = true;
          ctx.toast(ctx.t('comments.success'));
          updateArea(c.id);
          delete st.drafts[c.id];
          delete st.suggestions[c.id];
          var title = document.getElementById('cmt-count');
          if (title) title.focus();
        }, function (e) {
          // api.errorKey() already maps reply errors (not enabled, not allowed, failed). A reply that
          // may have gone through (errors.reply_unknown) stays guarded by the app until checked.
          var err = ctx.errorOf(e);
          if (!(e && e.guarded) && err.key !== 'errors.reply_unknown') st.errors[c.id] = err;
          updateArea(c.id);
        });
      });
    }

    post = ui.button({ label: ctx.t('comments.btn_post_reply'), variant: 'primary', busyLabel: ctx.t('comments.posting'), testid: 'post-reply', onClick: submit });
    ta.addEventListener('input', sync);
    st.areas[c.id] = { sync: sync, showError: showError, connected: function () { return !!post.isConnected; } };
    sync();
    showError();

    var useSuggestion = s.text ? ui.button({
      label: ctx.t('comments.btn_use_suggestion'), variant: 'secondary', testid: 'use-suggestion',
      onClick: function () { ta.value = s.text; sync(); ta.focus(); },
    }) : null;
    var clearBtn = ui.button({ label: ctx.t('comments.btn_clear'), variant: 'quiet', onClick: function () { ta.value = ''; sync(); ta.focus(); } });

    return [
      useSuggestion ? h('div', { class: 'row' }, useSuggestion) : null,
      taField, fills, warn, errBox,
      h('div', { class: 'row cmt-actions' }, post, clearBtn, ui.instagramLink(c.post && c.post.permalink, ctx.t('comments.btn_open_instagram'))),
    ];
  }

  function commentCard(ctx, c, rawById) {
    var ui = ctx.ui;
    var h = ui.h;
    var s = suggestionFor(ctx, c);
    var spam = s.action === 'hide_or_report';
    var raw = (c.post && rawById[c.post.id]) || {};
    var caption = String((c.post && c.post.caption) || '').split('\n')[0];
    var whoId = 'cmt-who-' + c.id;
    return h('article', { class: 'card cmt', testid: 'comment-card', 'aria-labelledby': whoId, dataset: { intent: s.intentId || (spam ? 'spam' : 'none'), lang: s.lang } },
      h('div', { class: 'cmt-head' },
        h('p', { class: 'cmt-who', id: whoId }, ctx.t('comments.comment_by', { USERNAME: c.username || '' })),
        // S3: answered from here (Meta may still list it for a while): it says so.
        ctx.replyGuard(c.id) === 'sent'
          ? h('span', { class: 'meta-chip', testid: 'comment-status' }, ctx.ui.icon('check', 'ico-small'), ctx.t('comments.status_answered'))
          : h('span', { class: 'meta-chip', testid: 'comment-status' }, ctx.t('comments.status_unanswered'))),
      c.timestamp ? h('p', { class: 'small soft' }, ctx.ago(ctx.core.util.parseTime(c.timestamp))) : null,
      h('p', { class: 'cmt-text', testid: 'comment-text' }, String(c.text || '')),
      caption ? h('div', { class: 'cmt-post' }, ui.thumb(raw.thumbnail_url || raw.media_url, ''), h('span', null, caption)) : null,
      spam ? [followUp(ctx, s), h('div', { class: 'row cmt-actions' }, ui.instagramLink(c.post && c.post.permalink, ctx.t('comments.btn_open_instagram')))] : [
        s.text ? h('div', { class: 'cmt-suggestion', testid: 'suggestion' },
          h('p', { class: 'cmt-note-label' }, ctx.t('comments.suggestion_label')),
          h('p', { lang: s.lang }, withLabels(ctx, s.text)),
          h('p', { class: 'small soft' }, ctx.t('comments.suggestion_note')),
          followUp(ctx, s)) : followUp(ctx, s),
        replyArea(ctx, c, s),
      ]);
  }

  function loadNow(ctx) {
    ctx.actions.loadComments(st.scan);
    paint(ctx);
  }

  function paintScan(ctx) {
    var ui = ctx.ui;
    var box = ui.clear(st.regions.scan);
    var sel = ui.select({
      value: st.scan, options: SCAN_OPTIONS.map(function (n) { return { value: n, label: ctx.t('comments.posts_to_check_option', { N: n }) }; }),
      onChange: function (v) { st.scan = +v; },
    });
    var btn = ui.button({ label: ctx.t('comments.btn_check'), variant: 'secondary', testid: 'comments-check', onClick: function () { loadNow(ctx); } });
    if (ctx.mode === 'none') ui.setDisabled(btn, true, ctx.t('errors.not_connected'));
    else if (!ctx.data('media')) ui.setDisabled(btn, true, ctx.t('app.loading_instagram'));
    if (ctx.section('comments').status === 'loading') ui.setBusy(btn, true, ctx.t('app.loading_comments'));
    ui.append(box, [ui.field({ label: ctx.t('comments.posts_to_check_label'), control: sel }), btn]);
  }

  function paintList(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var box = st.regions.list;
    var active = document.activeElement;
    var keep = active && active.tagName === 'TEXTAREA' && box.contains(active)
      ? { id: active.dataset.commentId, start: active.selectionStart, end: active.selectionEnd } : null;
    ui.clear(box);
    if (ctx.mode === 'none') {
      box.appendChild(ui.emptyBlock({ text: ctx.t('errors.not_connected'), action: ui.linkButton({ href: '#/start', label: ctx.t('connect.btn_connect'), variant: 'primary' }) }));
      return;
    }
    var sec = ctx.section('comments');
    var media = ctx.section('media');
    var failed = sec.status === 'error' ? sec.error : (!sec.data && media.status === 'error' ? media.error : null);
    if (failed) {
      box.appendChild(ui.errorBlock({ error: failed, onRetry: function () { if (ctx.data('media')) loadNow(ctx); else ctx.actions.refresh(); } }));
    }
    if (sec.status === 'loading' || (!sec.data && !failed)) {
      box.appendChild(ui.loadingBlock({ text: ctx.t('app.loading_comments'), lines: 5 }));
      return;
    }
    if (!sec.data) return;
    var pending = sec.data.pending || [];
    var rawById = {};
    ((ctx.data('media') || {}).media || []).forEach(function (m) { rawById[m.id] = m; });
    // Some posts' comments did not load, or a post had more than could be read: say so, and
    // never claim everything is answered.
    var partial = !!(sec.data.failedPosts || sec.data.truncated);
    var open = pending.filter(function (c) { return ctx.replyGuard(c.id) !== 'sent'; });
    box.appendChild(h('h2', { id: 'cmt-count', tabindex: '-1' }, ctx.t('comments.unanswered_count', { N: open.length })));
    if (partial) box.appendChild(ui.banner({ variant: 'warn', text: ctx.t('errors.partial_data'), testid: 'comments-partial' }));
    if (!pending.length) {
      if (!partial && sec.status === 'ok') box.appendChild(ui.card({ body: [ui.emptyBlock({ icon: sec.data.answered ? 'check' : 'comment', text: ctx.t(sec.data.answered ? 'comments.empty_all_answered' : 'comments.empty_none') })] }));
      return;
    }
    box.appendChild(h('div', { class: 'grid grid-2 cmt-list' }, pending.map(function (c) { return commentCard(ctx, c, rawById); })));
    if (keep) {
      var back = Array.prototype.filter.call(box.querySelectorAll('textarea'), function (t) { return t.dataset.commentId === keep.id; })[0];
      if (back) { back.focus(); back.setSelectionRange(keep.start, keep.end); }
    }
  }

  function paintTagged(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var sec = ctx.section('tagged');
    var body = [h('p', { class: 'soft' }, ctx.t('comments.tagged_help'))];
    if (ctx.mode === 'none') body = [];
    else if (sec.status === 'error') body.push(ui.errorBlock({ error: sec.error, onRetry: function () { ctx.actions.refresh(); } }));
    if (ctx.mode !== 'none' && !sec.data && sec.status !== 'error') body.push(ui.loadingBlock());
    if (sec.data && !sec.data.length) body.push(ui.emptyBlock({ text: ctx.t('comments.tagged_empty') }));
    if (sec.data && sec.data.length) {
      body.push(h('div', { class: 'grid grid-2 cmt-tagged' }, sec.data.map(function (p) {
        var caption = String(p.caption || '').split('\n')[0];
        return ui.postCard({
          testid: 'tagged-post', alt: caption.slice(0, 80), type: p.username ? '@' + p.username : null,
          date: p.timestamp ? ctx.date(p.timestamp, { day: 'numeric', month: 'short' }) : null, caption: caption,
          metrics: [
            { value: p.like_count == null ? ctx.t('common.not_available') : ctx.number(+p.like_count), label: ctx.t('posts.col_likes') },
            { value: ctx.number(+p.comments_count || 0), label: ctx.t('posts.col_comments') },
          ],
          actions: [ui.instagramLink(p.permalink, ctx.t('posts.btn_open_post'))],
        });
      })));
    }
    ui.clear(st.regions.tagged).appendChild(ui.card({ title: ctx.t('comments.tagged_title'), headId: 'cmt-tagged', testid: 'tagged-block', body: [h('div', { class: 'stack' }, body)] }));
  }

  function paint(ctx) {
    paintScan(ctx);
    paintList(ctx);
  }

  function render(root, ctx) {
    var h = ctx.ui.h;
    st.regions = {
      scan: h('div', { class: 'cmt-scan' }),
      list: h('section', { class: 'stack', 'aria-labelledby': 'cmt-count', testid: 'comment-list' }),
      tagged: h('div'),
    };
    ctx.ui.append(root, [head(ctx), st.regions.scan, st.regions.list, st.regions.tagged]);
    paint(ctx);
    paintTagged(ctx);
  }

  function onData(section, ctx) {
    if (!st.regions || !st.regions.list.isConnected) return;
    if (section === 'tagged') paintTagged(ctx);
    if (section === 'comments' || section === 'media' || section === 'profile') paint(ctx);
  }

  return { render: render, onData: onData, reset: reset, replyState: replyState };
});

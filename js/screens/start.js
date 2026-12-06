// Start here (#/start): guided connection in four steps. docs/design/SPEC.md section 10.6.
// The key stays in this closure (memory only) until the test passes and connect() stores it.
(function (OPS) {
  'use strict';

  var TOTAL = 4;
  var st = fresh();

  function fresh() {
    return { step: 1, token: '', remember: true, showKey: false, accounts: null, chosen: null, checks: null, error: null, done: null, doneComments: null };
  }

  function stepHead(ctx, n, titleKey, textKey) {
    var h = ctx.ui.h;
    var dots = [];
    for (var i = 1; i <= TOTAL; i++) dots.push(h('span', { class: ['step-dot', i <= n && 'step-dot-on'] }));
    return [
      h('div', { class: 'row' }, h('span', { class: 'step-dots', 'aria-hidden': 'true' }, dots),
        h('p', { class: 'soft small' }, ctx.t('connect.step_counter', { N: n, TOTAL: TOTAL }))),
      h('h2', null, ctx.t(titleKey)),
      textKey ? h('p', null, ctx.t(textKey)) : null,
    ];
  }

  // The plain "it did not connect" block (Start here and Advanced). error: {key, vars}.
  function failBlock(ctx, error, retry) {
    var ui = ctx.ui;
    var h = ui.h;
    return h('div', { class: 'error-block', role: 'alert', testid: 'connect-fail' }, ui.icon('alert'),
      h('div', null,
        h('p', { class: 'error-title' }, ctx.t('connect.fail_title')),
        h('p', null, ctx.errorText(error.key, error.vars)),
        retry ? ui.button({ label: ctx.t('common.try_again'), variant: 'secondary', onClick: retry }) : null,
        h('p', { class: 'small soft' }, ctx.t('connect.fail_contact_admin'))));
  }

  function back(ctx, paint) {
    return ctx.ui.button({ label: ctx.t('common.back'), variant: 'secondary', icon: 'back', onClick: function () { st.step -= 1; st.error = null; paint(true); } });
  }

  function step1(ctx, paint) {
    var ui = ctx.ui;
    return [
      stepHead(ctx, 1, 'connect.step1_title', 'connect.step1_text'),
      ui.banner({ variant: 'warn', text: ctx.t('connect.step1_note') }),
      ui.h('div', { class: 'row' }, ui.button({ label: ctx.t('common.next'), variant: 'primary', onClick: function () { st.step = 2; paint(true); } })),
      ctx.isDemo ? null : ui.h('div', { class: 'stack demo-offer' },
        ui.button({ label: ctx.t('connect.btn_demo'), variant: 'secondary', onClick: function () {
          ctx.actions.enterDemo().then(function () { ctx.go('#/home'); });
        } }),
        ui.h('p', { class: 'small soft' }, ctx.t('connect.demo_help'))),
    ];
  }

  function step2(ctx, paint) {
    var ui = ctx.ui;
    var h = ui.h;
    var input = h('input', {
      class: 'input', type: st.showKey ? 'text' : 'password', autocomplete: 'off', spellcheck: 'false',
      autocapitalize: 'off', placeholder: ctx.t('connect.field_key_placeholder'), testid: 'key-input',
    });
    input.value = st.token;
    input.addEventListener('input', function () { st.token = input.value.trim(); });
    var toggle = ui.button({
      label: ctx.t(st.showKey ? 'connect.btn_hide_key' : 'connect.btn_show_key'), variant: 'quiet', icon: 'eye', pressed: st.showKey,
      onClick: function () {
        st.showKey = !st.showKey;
        input.type = st.showKey ? 'text' : 'password';
        toggle.setAttribute('aria-pressed', String(st.showKey));
        toggle.querySelector('.btn-label').textContent = ctx.t(st.showKey ? 'connect.btn_hide_key' : 'connect.btn_show_key');
      },
    });
    var field = ui.field({ label: ctx.t('connect.field_key_label'), control: input, help: ctx.t('connect.field_key_help') });
    var connect = ui.button({
      label: ctx.t('connect.btn_connect'), variant: 'primary', busyLabel: ctx.t('connect.connecting'),
      onClick: function () {
        if (!st.token) { field.setError(ctx.t('errors.invalid_key')); input.focus(); return; }
        ui.setBusy(connect, true);
        st.error = null;
        ctx.actions.findAccounts(st.token).then(function (list) {
          st.accounts = list;
          st.chosen = list[0].id;
          st.step = 3;
          paint(true);
        }, function (e) {
          st.error = ctx.errorOf(e);
          paint(false);
        });
      },
    });
    return [
      stepHead(ctx, 2, 'connect.step2_title', 'connect.step2_text'),
      field, h('div', { class: 'row' }, toggle),
      ui.rememberSwitch(ctx, st.remember, function (on) { st.remember = on; }),
      st.error ? failBlock(ctx, st.error, null) : null,
      h('div', { class: 'row' }, back(ctx, paint), connect),
    ];
  }

  function step3(ctx, paint) {
    var ui = ctx.ui;
    var h = ui.h;
    var list = st.accounts || [];
    var cards = list.map(function (a) {
      var on = a.id === st.chosen;
      return h('button', {
        type: 'button', role: 'radio', class: 'radio-card', 'aria-checked': String(on), tabindex: on ? '0' : '-1',
        onClick: function () { st.chosen = a.id; paint(false); },
      }, h('span', { class: 'rb', 'aria-hidden': 'true' }),
      h('span', null, ctx.t('connect.account_option', { USERNAME: a.username, FOLLOWERS: a.followers })));
    });
    var find = ui.button({
      label: ctx.t('connect.btn_find_account'), variant: 'secondary', busyLabel: ctx.t('connect.searching_accounts'),
      onClick: function () {
        ui.setBusy(find, true);
        ctx.actions.findAccounts(st.token).then(function (found) { st.accounts = found; st.error = null; paint(false); }, function (e) { st.error = ctx.errorOf(e); paint(false); });
      },
    });
    return [
      stepHead(ctx, 3, 'connect.step3_title', 'connect.step3_text'),
      h('div', { class: 'row' }, find),
      list.length ? h('p', { role: 'status' }, list.length === 1 ? ctx.t('connect.accounts_found_one') : ctx.t('connect.accounts_found_many', { N: list.length })) : null,
      list.length ? h('div', { class: 'stack', role: 'radiogroup', 'aria-label': ctx.t('connect.account_select_label') }, cards) : null,
      st.error ? failBlock(ctx, st.error, null) : null,
      h('div', { class: 'row' }, back(ctx, paint),
        ui.button({ label: ctx.t('connect.btn_use_account'), variant: 'primary', disabled: !st.chosen, disabledReason: ctx.t('connect.step3_text'), onClick: function () { st.step = 4; st.checks = null; st.error = null; paint(true); } })),
    ];
  }

  function checkRow(ctx, key, status) {
    var ui = ctx.ui;
    var icons = { ok: 'check', fail: 'alert', waiting: 'clock', unchecked: 'info' };
    return ui.h('li', { class: 'check-row' }, ui.h('span', null, ctx.t(key)),
      ui.h('span', { class: ['check-status', 'check-' + status] }, ui.icon(icons[status]), ctx.t('connect.check_' + status)));
  }

  function step4(ctx, paint) {
    var ui = ctx.ui;
    var h = ui.h;
    var c = st.checks || { key: 'waiting', account: 'waiting', data: 'waiting', comments: 'waiting' };
    var test = ui.button({
      label: ctx.t('connect.btn_test'), variant: 'primary', busyLabel: ctx.t('connect.testing'),
      onClick: function () {
        ui.setBusy(test, true);
        ctx.actions.testConnection(st.token, st.chosen).then(function (r) {
          st.checks = r;
          st.error = r.error;
          if (r.error) { paint(false); return; }
          var acct = (st.accounts || []).filter(function (a) { return a.id === st.chosen; })[0];
          var username = r.username || (acct && acct.username);
          var conn = { token: st.token, igid: st.chosen, remember: st.remember && ctx.canRemember, username: username };
          st = fresh();
          st.done = username;
          st.doneComments = r.comments;
          // connect() re-renders this screen, which now shows the success card.
          ctx.actions.connect(conn);
        });
      },
    });
    return [
      stepHead(ctx, 4, 'connect.step4_title', 'connect.step4_text'),
      h('ul', { class: 'checklist' },
        checkRow(ctx, 'connect.check_key', c.key), checkRow(ctx, 'connect.check_account', c.account),
        checkRow(ctx, 'connect.check_data', c.data), checkRow(ctx, 'connect.check_comments', c.comments)),
      st.error ? failBlock(ctx, st.error, function () { test.click(); }) : null,
      h('div', { class: 'row' }, back(ctx, paint), test),
    ];
  }

  function connected(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var p = ctx.data('profile');
    var username = (p && p.username) || ctx.settings.username || '';
    var parts = [];
    if (st.done) {
      parts.push(ui.card({
        title: ctx.t('connect.success_title'), headId: 'start-ok', testid: 'connect-success',
        body: [h('p', null, ctx.t('connect.success_text', { USERNAME: st.done })),
          // The comment-reply check, when it did not pass: said once here, softly.
          st.doneComments === 'unchecked' ? h('p', { class: 'soft small', testid: 'success-comments' }, ctx.t('connect.success_comments_unchecked'))
            : st.doneComments === 'fail' ? h('p', { class: 'soft small', testid: 'success-comments' }, ctx.t('errors.reply_not_enabled')) : null],
        footer: [ui.linkButton({ href: '#/home', label: ctx.t('connect.btn_go_home'), variant: 'primary' })],
      }));
    }
    parts.push(ui.card({
      body: [h('p', { class: 'banner-title' }, ctx.t('connect.status_connected', { USERNAME: username }))],
      footer: [ui.button({
        label: ctx.t('connect.btn_disconnect'), variant: 'secondary', testid: 'disconnect',
        onClick: function () {
          ui.confirm({ title: ctx.t('connect.disconnect_confirm_title'), text: ctx.t('connect.disconnect_confirm_text'), confirmLabel: ctx.t('connect.disconnect_confirm_btn'), danger: true })
            .then(function (yes) { if (yes) { st = fresh(); ctx.actions.disconnect(); } });
        },
      })],
    }));
    return parts;
  }

  function render(root, ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var box = h('div', { class: 'stack connect-steps' });
    function paint(focus) {
      ui.clear(box);
      var steps = [null, step1, step2, step3, step4];
      ui.append(box, ctx.mode === 'live' ? connected(ctx) : h('div', { class: 'card stack' }, steps[st.step](ctx, paint)));
      if (focus) {
        var target = box.querySelector('h2');
        if (target) { target.setAttribute('tabindex', '-1'); target.focus(); }
      }
    }
    ui.append(root, [
      h('div', { class: 'page-head' }, h('h1', null, ctx.t('connect.title')), ctx.mode === 'live' ? null : h('p', { class: 'page-sub' }, ctx.t('connect.intro'))),
      box,
    ]);
    paint(false);
  }

  (OPS.screens = OPS.screens || {}).start = {
    failBlock: failBlock,
    render: render,
    // Data loads must not wipe a half-typed key; the account line in the header updates on its own.
    onData: function () {},
  };
})(window.OPS);

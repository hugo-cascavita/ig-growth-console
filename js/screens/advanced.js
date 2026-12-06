// Advanced (#/advanced): technical setup for the administrator, status, backup, erase.
// docs/design/SPEC.md section 10.7. The backup never contains the key (storage.exportBackup).
(function (OPS) {
  'use strict';

  var lastTest = null;
  // The remember switch of this screen; it starts from how the key is kept now.
  var remember = null;

  function connectionCard(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var key = h('input', { class: 'input', type: 'password', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', placeholder: ctx.t('connect.field_key_placeholder'), testid: 'adv-key' });
    var igid = h('input', { class: 'input', type: 'text', inputmode: 'numeric', autocomplete: 'off', testid: 'adv-igid' });
    igid.value = ctx.settings.igid || '';
    var apiver = h('input', { class: 'input', type: 'text', autocomplete: 'off', spellcheck: 'false', testid: 'adv-apiver' });
    apiver.value = ctx.settings.apiver || ctx.core.api.DEFAULT_APIVER;
    var keyField = ui.field({ label: ctx.t('advanced.field_key'), control: key });
    var igidField = ui.field({ label: ctx.t('advanced.field_account_number'), control: igid, help: ctx.t('advanced.field_account_number_help') });
    var apiverField = ui.field({ label: ctx.t('advanced.field_version'), control: apiver, help: ctx.t('advanced.field_version_help') });
    if (remember == null) remember = ctx.hasToken ? ctx.tokenRemembered : true;
    var rememberRow = ui.rememberSwitch(ctx, remember, function (on) { remember = on; });
    var found = h('div', { class: 'stack' });
    var result = h('div', { class: 'stack', 'aria-live': 'polite' });

    var token = function () { return key.value.trim(); };
    // The same plain block as Start here ("the key does not work", ...).
    var showError = function (e) { ui.clear(result).appendChild(OPS.screens.start.failBlock(ctx, ctx.errorOf(e), null)); };

    // The accounts the key sees: the number goes in the field; with more than one, a picker. Returns
    // the picker (or null).
    var showAccounts = function (list) {
      ui.clear(found);
      igid.value = list[0].id;
      found.appendChild(h('p', { role: 'status' }, list.length === 1 ? ctx.t('connect.accounts_found_one') : ctx.t('connect.accounts_found_many', { N: list.length })));
      if (list.length < 2) return null;
      var pick = ui.select({
        ariaLabel: ctx.t('connect.account_select_label'), value: list[0].id,
        options: list.map(function (a) { return { value: a.id, label: ctx.t('connect.account_option', { USERNAME: a.username, FOLLOWERS: a.followers }) }; }),
        onChange: function (v) { igid.value = v; },
      });
      found.appendChild(pick);
      return pick;
    };

    var find = ui.button({
      label: ctx.t('connect.btn_find_account'), variant: 'secondary', busyLabel: ctx.t('connect.searching_accounts'),
      onClick: function () {
        ui.setBusy(find, true);
        ui.clear(found);
        ctx.actions.findAccounts(token() || null).then(function (list) {
          ui.setBusy(find, false);
          showAccounts(list);
        }, function (e) { ui.setBusy(find, false); showError(e); });
      },
    });

    var saveTest = ui.button({
      label: ctx.t('advanced.btn_save_test'), variant: 'primary', busyLabel: ctx.t('connect.testing'), testid: 'adv-save-test',
      onClick: function () {
        var t = token();
        var id = igid.value.trim();
        var ver = apiver.value.trim() || ctx.core.api.DEFAULT_APIVER;
        // Free-text fields: a plain error, and nothing is saved or sent, when a value does not pass.
        // A new key with no account number: the key is checked by looking its account up first, so
        // a key that does not work says so (not "wrong account").
        var lookUp = t && !id;
        keyField.setError(!t && !ctx.hasToken ? ctx.t('errors.invalid_key') : null);
        igidField.setError(lookUp || ctx.core.util.validId(id) ? null : ctx.t('errors.wrong_account'));
        apiverField.setError(ctx.core.util.validApiver(ver) ? null : ctx.t('errors.invalid_version'));
        if (!t && !ctx.hasToken) { key.focus(); return; }
        if (!lookUp && !ctx.core.util.validId(id)) { igid.focus(); return; }
        if (!ctx.core.util.validApiver(ver)) { apiver.focus(); return; }
        ui.setBusy(saveTest, true);
        ui.clear(result);
        // T4: a key that sees several accounts never connects one on its own: the picker shows
        // and she chooses, then taps Save and test again.
        var several = null;
        var account = lookUp ? ctx.actions.findAccounts(t).then(function (list) {
          several = showAccounts(list);
          if (several) return null;
          id = list[0].id;
          return id;
        }) : Promise.resolve(id);
        account.then(function () { return several ? null : ctx.actions.testConnection(t || null, id); }).then(function (r) {
          ui.setBusy(saveTest, false);
          if (several) { several.focus(); return; }
          lastTest = r;
          if (r.error) { showError(r.error); return; }
          ui.clear(result);
          key.value = '';
          var done = t
            ? ctx.actions.connect({ token: t, igid: id, apiver: ver, remember: remember && ctx.canRemember, username: r.username })
            : ctx.actions.changeAccount({ igid: id, apiver: ver });
          ctx.toast(ctx.t('app.toast_saved'));
          return done;
        }).catch(function (e) { ui.setBusy(saveTest, false); showError(e); });
      },
    });

    return ui.card({
      title: ctx.t('connect.check_key'), headId: 'adv-conn',
      body: [h('div', { class: 'stack' },
        keyField, igidField, h('div', { class: 'row' }, find), found,
        apiverField, rememberRow,
        result)],
      footer: [saveTest, ui.button({ label: ctx.t('advanced.btn_load_example'), variant: 'secondary', onClick: function () { ctx.actions.enterDemo(); ctx.go('#/home'); } })],
    });
  }

  function statusCard(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var profile = ctx.section('profile');
    var status = ctx.isDemo ? 'advanced.status_demo' : profile.status === 'ok' ? 'advanced.status_ok' : 'advanced.status_error';
    var username = (profile.data && profile.data.username) || ctx.settings.username;
    var quota = ctx.actions.hashtagQuota();
    var lines = [
      ctx.mode === 'none' ? ctx.t('connect.status_not_connected') : ctx.t('advanced.status_connection', { STATUS: { key: status } }),
      username && ctx.mode === 'live' ? ctx.t('advanced.status_account', { USERNAME: username }) : null,
      lastTest && lastTest.key === 'ok' ? (!lastTest.expiryChecked ? ctx.t('advanced.status_key_expiry_unchecked') : lastTest.expiresAt ? ctx.t('advanced.status_key_expires', { DATE: new Date(lastTest.expiresAt) }) : ctx.t('advanced.status_key_no_expiry')) : null,
      ctx.lastUpdated ? ctx.t('advanced.status_last_sync', { TIME: ctx.agoRef(ctx.lastUpdated) }) : null,
      ctx.t('advanced.status_hashtags', { USED: quota.used }),
      ctx.t('advanced.status_storage', { SIZE: ctx.number(ctx.storageBytes() / 1024, 1) + ' KB' }),
      ctx.t('advanced.status_app_version', { VERSION: ctx.kit.version }),
    ];
    return ui.card({
      title: ctx.t('advanced.status_title'), headId: 'adv-status', testid: 'adv-status',
      body: [h('ul', { class: 'status-lines' }, lines.filter(Boolean).map(function (l) { return h('li', null, l); }))],
    });
  }

  function backupCard(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var msg = h('div', { 'aria-live': 'polite' });
    var file = h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', tabindex: '-1', 'aria-hidden': 'true' });
    file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      file.value = '';
      if (!f) return;
      ui.clear(msg);
      var fail = function (e) { ui.clear(msg).appendChild(ui.errorBlock({ error: ctx.errorOf(e) })); };
      // Checked first (size, shape, every item) and nothing changes; then she sees what it replaces.
      f.text().then(function (text) {
        var preview;
        try { preview = ctx.actions.previewBackup(text); } catch (e) { fail(e); return; }
        var max = ctx.core.storage.MAX_PEERS;
        ui.confirm({
          title: ctx.t('advanced.btn_restore_backup'), testid: 'restore-confirm',
          text: ctx.t('advanced.restore_confirm_counts', { IDEAS: preview.ideas, ENTRIES: preview.plan }),
          // The file lists more clubs than Other clubs keeps: said here, before anything changes.
          body: preview.peersCut ? [h('p', { testid: 'restore-peers-cut' }, ctx.t('advanced.restore_peers_cut', { N: max + preview.peersCut, MAX: max }))] : null,
          confirmLabel: ctx.t('common.yes'),
        }).then(function (yes) {
          if (!yes) return;
          try {
            ctx.actions.importBackup(preview.data);
            ctx.toast(ctx.t('advanced.backup_restored'));
          } catch (e) { fail(e); }
        });
      }, fail);
    });
    // The file is named for her local day, not the UTC one.
    var stamp = ctx.core.util.localDay(new Date());
    // The example keeps nothing: there is nothing to back up or restore into (M1).
    var demoNote = ctx.isDemo ? ctx.t('advanced.backup_demo_note') : null;
    var demoId = 'adv-backup-demo';
    var off = function (btn) {
      if (!demoNote) return btn;
      ui.setDisabled(btn, true, demoNote);
      btn.setAttribute('aria-describedby', demoId);
      return btn;
    };
    return ui.card({
      title: ctx.t('advanced.backup_title'), headId: 'adv-backup', testid: 'adv-backup',
      body: [h('p', null, ctx.t('advanced.backup_help')), demoNote ? h('p', { class: 'soft', id: demoId, testid: 'backup-demo-note' }, demoNote) : null, file, msg],
      footer: [
        off(ui.button({ label: ctx.t('advanced.btn_download_backup'), variant: 'primary', icon: 'download', testid: 'backup-download', onClick: function () {
          ui.download('open-padel-studio-backup-' + stamp + '.json', ctx.actions.exportBackup());
          ctx.toast(ctx.t('advanced.backup_downloaded'));
        } })),
        off(ui.button({ label: ctx.t('common.copy'), variant: 'secondary', icon: 'copy', testid: 'backup-copy', onClick: function () {
          ui.copyText(ctx.actions.exportBackup()).then(function (ok) { ctx.toast(ctx.t(ok ? 'app.toast_copied' : 'errors.copy_failed')); });
        } })),
        off(ui.button({ label: ctx.t('advanced.btn_restore_backup'), variant: 'secondary', icon: 'upload', testid: 'backup-restore', onClick: function () { file.click(); } })),
      ],
    });
  }

  function eraseDialog(ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var word = ctx.t('advanced.erase_confirm_word');
    var input = h('input', { class: 'input', type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', testid: 'erase-word' });
    var d;
    var go = ui.button({ label: ctx.t('advanced.erase_confirm_btn'), variant: 'danger', disabled: true, disabledReason: ctx.t('advanced.erase_confirm_type'), onClick: function () { d.close(); ctx.actions.eraseAll(); } });
    input.addEventListener('input', function () { ui.setDisabled(go, !word || input.value.trim() !== word, ctx.t('advanced.erase_confirm_type')); });
    var cancel = ui.button({ label: ctx.t('common.cancel'), variant: 'secondary', onClick: function () { d.close(); } });
    d = ui.dialog({
      title: ctx.t('advanced.erase_confirm_title'), confirm: true, initialFocus: cancel, testid: 'erase-dialog',
      body: [h('p', null, ctx.t('advanced.erase_confirm_text')), ui.field({ label: ctx.t('advanced.erase_confirm_type'), control: input })],
      actions: [cancel, go],
    });
  }

  function render(root, ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    ui.append(root, [
      h('div', { class: 'page-head' }, h('h1', null, ctx.t('advanced.title'))),
      ui.banner({ variant: 'warn', text: ctx.t('advanced.warning') }),
      connectionCard(ctx),
      statusCard(ctx),
      backupCard(ctx),
      ui.card({ body: [ui.button({ label: ctx.t('advanced.btn_erase'), variant: 'danger', icon: 'trash', testid: 'erase', onClick: function () { eraseDialog(ctx); } })] }),
    ]);
  }

  (OPS.screens = OPS.screens || {}).advanced = {
    render: render,
    // Keep typed fields; only the status card follows the data.
    onData: function (section, ctx) {
      var old = document.querySelector('[data-testid="adv-status"]');
      if (old) old.replaceWith(statusCard(ctx));
    },
  };
})(window.OPS);

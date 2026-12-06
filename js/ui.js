// DOM toolkit shared by every screen. Text goes in with textContent and attributes with
// setAttribute; nothing here ever writes innerHTML. Builders follow docs/design/SPEC.md section 4.
(function (root, factory) {
  (root.OPS = root.OPS || {}).ui = factory(root.document);
})(typeof self !== 'undefined' ? self : globalThis, function (document) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var PROPS = { value: 1, checked: 1, disabled: 1, selected: 1, multiple: 1 };
  var IG_LINK = /^https:\/\/(www\.)?instagram\.com\//i;
  var T = { t: function (k) { return k; } };

  // The app passes its i18n here (and again on every language switch) for the toolkit's own labels.
  function setI18n(i18n) { T = i18n; }

  // children: a node, a string, or a (nested) array of them; null and false are skipped.
  function append(el, children) {
    (Array.isArray(children) ? children : [children]).forEach(function (c) {
      if (c == null || c === false) return;
      if (Array.isArray(c)) { append(el, c); return; }
      el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
    });
    return el;
  }

  // h('button', {class: 'btn', onClick: fn, 'aria-label': 'x', testid: 'y'}, 'text', child, [more])
  function h(tag, attrs) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'innerHTML' || k === 'outerHTML') throw new Error('ui.h: ' + k + ' is not allowed');
      if (k === 'class') el.className = Array.isArray(v) ? v.filter(Boolean).join(' ') : v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'testid') el.setAttribute('data-testid', v);
      else if (k === 'dataset') Object.keys(v).forEach(function (d) { el.dataset[d] = v[d]; });
      else if (/^on[A-Z]/.test(k) && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (PROPS[k]) el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    });
    return append(el, Array.prototype.slice.call(arguments, 2));
  }

  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  function icon(name, cls) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'ico' + (cls ? ' ' + cls : ''));
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var use = document.createElementNS(SVG_NS, 'use');
    use.setAttribute('href', '#i-' + name);
    svg.appendChild(use);
    return svg;
  }

  function srOnly(text) { return h('span', { class: 'sr-only' }, text); }

  // ---------- buttons ----------

  // opts: {label, variant: primary|secondary|quiet|danger|icon|on-navy, icon, onClick, block,
  //        ariaLabel, pressed, disabled, disabledReason, busyLabel, type, testid, cls}
  function button(o) {
    var isIcon = o.variant === 'icon';
    var b = h('button', {
      type: o.type || 'button',
      class: ['btn', 'btn-' + (o.variant || 'secondary'), o.block && 'btn-block', o.cls],
      'aria-label': o.ariaLabel || (isIcon ? o.label : null),
      'aria-pressed': o.pressed == null ? null : String(!!o.pressed),
      testid: o.testid,
    }, o.icon ? icon(o.icon) : null, isIcon ? null : h('span', { class: 'btn-label' }, o.label));
    b.addEventListener('click', function (e) {
      if (b.getAttribute('aria-disabled') === 'true' || b.getAttribute('aria-busy') === 'true') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (typeof b._disabledReason === 'string') toast(b._disabledReason);
        else if (b._disabledReason && b._disabledReason.focus) b._disabledReason.focus();
        return;
      }
      if (o.onClick) o.onClick(e);
    });
    if (o.busyLabel) b._busyLabel = o.busyLabel;
    // disabled: true|false decides; without it, any disabledReason given (even '') disables.
    var off = typeof o.disabled === 'boolean' ? o.disabled : o.disabledReason != null && o.disabledReason !== false;
    if (off) setDisabled(b, true, o.disabledReason);
    return b;
  }

  // A link that looks like a button (navigation inside the app).
  function linkButton(o) {
    return h('a', { href: o.href, class: ['btn', 'btn-' + (o.variant || 'secondary'), o.block && 'btn-block', o.cls], testid: o.testid },
      o.icon ? icon(o.icon) : null, h('span', { class: 'btn-label' }, o.label));
  }

  // Disabled but still focusable; a tap explains why in a toast (SPEC 4.1).
  // setDisabled(btn, disabled, reason): disabled is the only thing that turns a button on or off;
  // reason (optional) is a text for the toast, or an element to focus when the reason is already
  // shown inline. A missing or empty reason never enables a button.
  function setDisabled(btn, disabled, reason) {
    btn._disabledReason = disabled && reason ? reason : null;
    if (disabled) btn.setAttribute('aria-disabled', 'true'); else btn.removeAttribute('aria-disabled');
  }

  function setBusy(btn, busy, busyLabel) {
    var label = btn.querySelector('.btn-label');
    if (busy) {
      if (label) { btn._idleLabel = label.textContent; btn.style.minWidth = btn.offsetWidth + 'px'; }
      btn.setAttribute('aria-busy', 'true');
      btn.insertBefore(h('span', { class: 'spinner', 'aria-hidden': 'true' }), btn.firstChild);
      if (label && (busyLabel || btn._busyLabel)) label.textContent = busyLabel || btn._busyLabel;
    } else {
      btn.removeAttribute('aria-busy');
      var sp = btn.querySelector('.spinner');
      if (sp) sp.remove();
      if (label && btn._idleLabel != null) label.textContent = btn._idleLabel;
      btn.style.minWidth = '';
    }
  }

  // ---------- cards ----------

  // opts: {title, level (2|3), headId, action (node), body: [nodes], footer: [nodes], cls, testid}
  function card(o) {
    var head = o.title ? h('div', { class: 'card-head' }, h('h' + (o.level || 2), { id: o.headId }, o.title), o.action || null) : null;
    return h('section', { class: ['card', o.cls], testid: o.testid, 'aria-labelledby': o.title && o.headId ? o.headId : null },
      head, o.body || null, o.footer ? h('div', { class: 'card-foot' }, o.footer) : null);
  }

  // Whole card is one link (SPEC 4.2). opts: {href, title, desc, icon, navy, badge, testid}
  function linkCard(o) {
    return h('a', { href: o.href, class: ['card', 'link-card', o.navy && 'card-navy'], testid: o.testid },
      o.icon ? h('span', { class: 'lead' }, icon(o.icon)) : null,
      h('span', { class: 'link-card-body' },
        h('span', { class: 'link-card-title' }, o.title),
        o.desc ? h('span', { class: 'link-card-desc' }, o.desc) : null,
        o.badge ? h('span', { class: 'badge' }, o.badge) : null,
        o.trailing ? h('span', { class: 'link-card-trailing' }, o.trailing) : null),
      icon('chev', 'chev'));
  }

  // ---------- chips and segmented control ----------

  function arrowKeys(container, selector, activate) {
    container.addEventListener('keydown', function (e) {
      var keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
      if (!keys[e.key]) return;
      var items = Array.prototype.slice.call(container.querySelectorAll(selector));
      var i = items.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      var next = items[(i + keys[e.key] + items.length) % items.length];
      next.focus();
      activate(next);
    });
  }

  // opts: {label, options: [{value, label, icon}], value (or array when multi), multi, onChange, testid}
  function chips(o) {
    var selected = o.multi ? (o.value || []).slice() : o.value;
    var group = h('div', { class: 'chips', role: o.multi ? 'group' : 'radiogroup', 'aria-label': o.label, testid: o.testid });
    var items = o.options.map(function (opt) {
      var on = o.multi ? selected.indexOf(opt.value) >= 0 : selected === opt.value;
      var el = h('button', {
        type: 'button', class: 'chip', role: o.multi ? null : 'radio',
        'aria-checked': o.multi ? null : String(on), 'aria-pressed': o.multi ? String(on) : null,
        tabindex: o.multi || on || (selected == null && opt === o.options[0]) ? '0' : '-1',
        dataset: { value: String(opt.value) },
      }, h('span', { class: 'chip-check' }, icon('check')), opt.icon ? icon(opt.icon) : null, opt.label);
      el.addEventListener('click', function () { pick(el, opt); });
      return el;
    });
    function pick(el, opt) {
      if (o.multi) {
        var i = selected.indexOf(opt.value);
        if (i >= 0) selected.splice(i, 1); else selected.push(opt.value);
        el.setAttribute('aria-pressed', String(i < 0));
        if (o.onChange) o.onChange(selected.slice());
        return;
      }
      selected = opt.value;
      items.forEach(function (x) {
        var on = x === el;
        x.setAttribute('aria-checked', String(on));
        x.setAttribute('tabindex', on ? '0' : '-1');
      });
      if (o.onChange) o.onChange(opt.value);
    }
    if (!o.multi) arrowKeys(group, '.chip', function (el) { pick(el, o.options[items.indexOf(el)]); });
    return append(group, items);
  }

  // Tabs over panels (Results, Plan). opts: {label, options: [{value, label, controls}], value, onChange, testid}
  function segmented(o) {
    var list = h('div', { class: 'seg', role: 'tablist', 'aria-label': o.label, testid: o.testid });
    var tabs = o.options.map(function (opt) {
      var on = opt.value === o.value;
      var tab = h('button', {
        type: 'button', role: 'tab', class: 'seg-tab', id: 'tab-' + opt.value,
        'aria-selected': String(on), 'aria-controls': opt.controls || null, tabindex: on ? '0' : '-1',
      }, opt.label);
      tab.addEventListener('click', function () { select(tab, opt); });
      return tab;
    });
    function select(tab, opt) {
      tabs.forEach(function (x) {
        x.setAttribute('aria-selected', String(x === tab));
        x.setAttribute('tabindex', x === tab ? '0' : '-1');
      });
      if (o.onChange) o.onChange(opt.value);
    }
    arrowKeys(list, '.seg-tab', function (tab) { select(tab, o.options[tabs.indexOf(tab)]); });
    return append(list, tabs);
  }

  // ---------- form controls ----------

  var uid = 0;
  function nextId(prefix) { uid += 1; return (prefix || 'f') + uid; }

  // opts: {label, control (input/select/textarea element), help, error}
  function field(o) {
    var id = o.control.id || (o.control.id = nextId('field'));
    var helpId = o.help ? id + '-help' : null;
    var errId = id + '-err';
    if (helpId) o.control.setAttribute('aria-describedby', helpId);
    var err = h('p', { class: 'field-error', id: errId, hidden: !o.error }, o.error ? [icon('alert'), o.error] : null);
    var wrap = h('div', { class: 'field' }, h('label', { for: id, class: 'field-label' }, o.label), o.control,
      o.help ? h('p', { class: 'field-help', id: helpId }, o.help) : null, err);
    wrap.setError = function (text) {
      clear(err);
      err.hidden = !text;
      if (text) append(err, [icon('alert'), text]);
      if (text) o.control.setAttribute('aria-invalid', 'true'); else o.control.removeAttribute('aria-invalid');
      o.control.setAttribute('aria-describedby', [helpId, text ? errId : null].filter(Boolean).join(' '));
    };
    return wrap;
  }

  // opts: {label, options: [{value, label}], value, onChange, cls}
  function select(o) {
    var s = h('select', { class: ['select', o.cls], 'aria-label': o.ariaLabel || null },
      o.options.map(function (opt) { return h('option', { value: String(opt.value), selected: String(opt.value) === String(o.value) }, opt.label); }));
    if (o.onChange) s.addEventListener('change', function () { o.onChange(s.value); });
    return s;
  }

  // A labelled on/off switch. opts: {label, help, checked, onChange}
  // o: {label, checked, help, onChange, disabled, disabledReason}. A disabled switch keeps its
  // state, cannot be flipped, and says why in one line under it.
  function switchControl(o) {
    var id = nextId('sw');
    var help = o.disabled && o.disabledReason ? o.disabledReason : o.help;
    var btn = h('button', {
      type: 'button', role: 'switch', class: 'switch', id: id, 'aria-checked': String(!!o.checked), 'aria-describedby': help ? id + '-help' : null,
      disabled: !!o.disabled, testid: o.testid,
    }, h('span', { class: 'switch-track', 'aria-hidden': 'true' }, h('span', { class: 'switch-thumb' })));
    btn.addEventListener('click', function () {
      if (btn.disabled) return;
      var on = btn.getAttribute('aria-checked') !== 'true';
      btn.setAttribute('aria-checked', String(on));
      if (o.onChange) o.onChange(on);
    });
    return h('div', { class: 'switch-row' },
      h('label', { for: id, class: 'switch-label' }, o.label), btn,
      help ? h('p', { class: 'field-help', id: id + '-help' }, help) : null);
  }

  // The "remember on this phone" switch, the same in the guided connection and in Advanced.
  // ctx.canRemember is false on file:// and when storage is blocked: forced off, with the reason.
  function rememberSwitch(ctx, checked, onChange) {
    var can = ctx.canRemember;
    return switchControl({
      label: ctx.t('connect.remember_label'), help: ctx.t('connect.remember_help'), checked: can && checked, testid: 'remember-switch',
      disabled: !can, disabledReason: ctx.t('connect.remember_file_reason'), onChange: onChange,
    });
  }

  // ---------- banners ----------

  var BANNER_ICON = { demo: 'info', offline: 'wifi-off', error: 'alert', partial: 'alert', warn: 'alert', info: 'info' };

  // opts: {variant: demo|offline|error|partial|warn|info, title, text: string|[strings], actions: [nodes], compact, testid}
  function banner(o) {
    var texts = [].concat(o.text || []);
    return h('div', {
      class: ['banner', 'banner-' + o.variant, o.compact && 'banner-compact', o.cls],
      role: o.variant === 'error' ? 'alert' : 'status', testid: o.testid,
    }, icon(BANNER_ICON[o.variant] || 'info'),
    h('div', { class: 'banner-body' },
      o.title ? h('p', { class: 'banner-title' }, o.title) : null,
      texts.map(function (t) { return h('p', { class: 'banner-text' }, t); }),
      o.actions && o.actions.length ? h('div', { class: 'banner-actions' }, o.actions) : null));
  }

  // ---------- dialogs and sheets ----------

  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  var openDialogs = [];
  var OPEN_GESTURE_MS = 400;

  // Every element under root, in document order.
  function inOrder(root) {
    var out = [];
    (function walk(n) {
      var kids = n.children || [];
      for (var i = 0; i < kids.length; i++) { out.push(kids[i]); walk(kids[i]); }
    })(root);
    return out;
  }

  // Closes every open dialog or sheet, newest first (a route change: Back, a link). Each closes as
  // if cancelled; #app is no longer inert afterwards.
  function closeAll() {
    openDialogs.slice().reverse().forEach(function (close) { close(); });
  }

  // opts: {title, body: [nodes], actions: [nodes], confirm (alertdialog: scrim tap does nothing; Esc still cancels),
  //        onClose, initialFocus (element), focusTitle (focus the title instead of the first
  //        control), returnFocus (element to focus on close; default: the element that had focus
  //        when it opened), describedBy (id of the element that describes it), variant ('panel':
  //        side panel from 768 px, bottom sheet below; the drill-down, js/drill.js), testid}
  // Returns {el, close}. Phone: sheet from the bottom; 600 px and up: centred dialog (CSS).
  function dialog(o) {
    var opener = o.returnFocus || document.activeElement;
    var titleId = nextId('dlg');
    var closeBtn = o.confirm ? null : button({ variant: 'icon', icon: 'close', label: T.t('common.close'), cls: 'dialog-close', onClick: function () { close(); } });
    var box = h('div', {
      class: ['dialog', o.variant && 'dialog-' + o.variant], role: o.confirm ? 'alertdialog' : 'dialog', 'aria-modal': 'true',
      'aria-labelledby': titleId, 'aria-describedby': o.describedBy || null, testid: o.testid,
    },
    h('div', { class: 'dialog-handle', 'aria-hidden': 'true' }),
    h('div', { class: 'dialog-head' }, h('h2', { id: titleId, tabindex: '-1' }, o.title), closeBtn),
    h('div', { class: 'dialog-body' }, o.body || null),
    o.actions && o.actions.length ? h('div', { class: 'dialog-actions' }, o.actions) : null);
    var scrim = h('div', { class: ['scrim', o.variant && 'scrim-' + o.variant] }, box);
    var app = document.getElementById('app');
    var closed = false;

    function close(result) {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey, true);
      scrim.remove();
      openDialogs.splice(openDialogs.indexOf(close), 1);
      if (!openDialogs.length && app) app.removeAttribute('inert');
      if (opener && opener.isConnected && opener.focus) opener.focus();
      if (o.onClose) o.onClose(result);
    }

    // Focus stays inside: Tab past the last control goes to the first, Shift+Tab before the first
    // goes to the last. "Past" and "before" are by position in the dialog, so this also holds when
    // what has focus is not a Tab stop itself (the title the dialog focuses on opening, an entry
    // focused after "Show more").
    function onKey(e) {
      if (openDialogs[openDialogs.length - 1] !== close) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      var items = Array.prototype.slice.call(box.querySelectorAll(FOCUSABLE)).filter(function (x) { return x.offsetParent !== null; });
      if (!items.length) { e.preventDefault(); return; }
      var order = inOrder(box);
      var at = order.indexOf(document.activeElement);
      var pos = function (x) { return order.indexOf(x); };
      var before = at >= 0 && items.some(function (x) { return pos(x) < at; });
      var after = at >= 0 && items.some(function (x) { return pos(x) > at; });
      if (e.shiftKey && !before) { e.preventDefault(); items[items.length - 1].focus(); }
      else if (!e.shiftKey && !after) { e.preventDefault(); items[0].focus(); }
    }

    // The click that opened the dialog can land on the scrim drawn under the pointer (the second
    // click of a double click): that click is part of opening it, not a request to close.
    var openedAt = Date.now();
    scrim.addEventListener('click', function (e) {
      if (e.target !== scrim || o.confirm) return;
      if (e.detail > 1 || Date.now() - openedAt < OPEN_GESTURE_MS) return;
      close();
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(scrim);
    openDialogs.push(close);
    if (app) app.setAttribute('inert', '');
    var target = o.initialFocus || (o.focusTitle ? box.querySelector('h2') : null) || box.querySelector(FOCUSABLE) || box.querySelector('h2');
    target.focus();
    return { el: box, close: close };
  }

  // Confirm dialog; the safe choice comes first and gets focus. Resolves true or false.
  // opts: {title, text, body: [nodes], confirmLabel, cancelLabel, danger, testid}
  function confirm(o) {
    return new Promise(function (resolve) {
      var d;
      var cancel = button({ label: o.cancelLabel || T.t('common.cancel'), variant: 'secondary', onClick: function () { d.close(false); } });
      var ok = button({ label: o.confirmLabel, variant: o.danger ? 'danger' : 'primary', testid: 'confirm-ok', onClick: function () { d.close(true); } });
      d = dialog({
        title: o.title, confirm: true, testid: o.testid,
        body: [o.text ? h('p', null, o.text) : null].concat(o.body || []),
        actions: [cancel, ok], initialFocus: cancel,
        onClose: function (r) { resolve(r === true); },
      });
    });
  }

  // ---------- toast ----------

  var toastTimer = null;

  // One at a time; 4 s, 6 s with an action. opts: {actionLabel, onAction}
  function toast(text, o) {
    var region = document.getElementById('toast-region');
    if (!region) return;
    o = o || {};
    clearTimeout(toastTimer);
    clear(region);
    var el = h('div', { class: 'toast' }, h('span', null, text),
      o.actionLabel ? h('button', { type: 'button', class: 'toast-action', onClick: function () { clear(region); if (o.onAction) o.onAction(); } }, o.actionLabel) : null);
    region.appendChild(el);
    toastTimer = setTimeout(function () { clear(region); }, o.actionLabel ? 6000 : 4000);
  }

  // ---------- data components ----------

  // change: {dir: up|down|equal|none, text}. tag: 'span' inside a button (default 'p').
  function changeLine(change, tag) {
    if (!change) return null;
    var ico = change.dir === 'up' ? 'up' : change.dir === 'down' ? 'down' : null;
    return h(tag || 'p', { class: ['change', 'change-' + change.dir] }, ico ? icon(ico) : null, change.text);
  }

  // Small trend line for a number tile (SPEC-v1.1 2.1): an SVG polyline stretched over the row
  // (the stroke keeps its width) and a dot on the last point, positioned in % through the CSSOM.
  // values: numbers oldest first; fewer than 3 draw no line, only a dashed baseline (a line is
  // missing: a data gap). null: no line is meant, the row is kept empty. 'loading': a skeleton bar.
  // Always the same height, so a tile never changes size for its trend. tag: 'span' inside a button
  // (default 'div').
  function sparkline(values, tag) {
    var box = tag || 'div';
    if (values === 'loading') return h(box, { class: 'spark', 'aria-hidden': 'true' }, h('span', { class: 'skeleton' }));
    if (values == null) return h(box, { class: 'spark spark-off', 'aria-hidden': 'true' });
    var pts = (values || []).filter(function (v) { return typeof v === 'number' && isFinite(v); });
    if (pts.length < 3) return h(box, { class: 'spark spark-none', 'aria-hidden': 'true' }, h('span', { class: 'spark-base' }));
    var min = Math.min.apply(null, pts);
    var max = Math.max.apply(null, pts);
    var x = function (i) { return i / (pts.length - 1) * 100; };
    // 3 units of room above and below the line inside the 32-unit box; a flat trend sits mid-row.
    var y = function (v) { return max === min ? 16 : 29 - (v - min) / (max - min) * 26; };
    var plot = document.createElementNS(SVG_NS, 'svg');
    [['viewBox', '0 0 100 32'], ['preserveAspectRatio', 'none'], ['class', 'spark-svg'], ['focusable', 'false']].forEach(function (a) { plot.setAttribute(a[0], a[1]); });
    var line = document.createElementNS(SVG_NS, 'polyline');
    line.setAttribute('class', 'spark-line');
    line.setAttribute('fill', 'none');
    line.setAttribute('vector-effect', 'non-scaling-stroke');
    line.setAttribute('points', pts.map(function (v, i) { return x(i).toFixed(2) + ',' + y(v).toFixed(2); }).join(' '));
    plot.appendChild(line);
    var dot = h('span', { class: 'spark-dot' });
    dot.style.left = x(pts.length - 1) + '%';
    dot.style.top = (y(pts[pts.length - 1]) / 32 * 100) + '%';
    return h(box, { class: 'spark', 'aria-hidden': 'true' }, plot, dot);
  }

  // Number tile (SPEC-v1.1 2.1). opts: {label, value (formatted string or null), note and reason
  //   (why value is null: shown under "Not available"; note first, e.g. "not enough posts yet: N of
  //   5"; default: Instagram did not send it), change, help, loading, testid,
  //   spark: {values: [numbers, oldest first], label (screen-reader text for the trend)} | 'loading'
  //     | null (no trend is meant: an empty row, no baseline; {values: []} is a missing one),
  //   drill: {key, onOpen(button)}: the tile opens the posts behind its number (SPEC-v1.1 4); ignored
  //   while loading}
  // A missing number is said in body text with its reason, never in the big number style, and has
  // no trend line. The tile is a positioned wrapper: .kpi-main holds what is read (a <button> with a
  // chevron when the tile drills down, its name ending with drill.open_hint) and the "i" help button
  // sits beside it, over the corner, so no control is ever nested in another.
  // The reason under "Not available" is kept to two lines, so one refused number does not stretch
  // the whole row of tiles; the "i" (there on every such tile) shows it whole, with the help.
  function kpiCard(o) {
    var helpId = nextId('kpi');
    var missing = !o.loading && o.value == null;
    var noteId = missing ? nextId('kpi-note') : null;
    var helpBtn = null;
    var helpText = o.help ? h('p', { class: 'kpi-help', id: helpId, hidden: true }, o.help) : null;
    var tile = null;
    if (o.help || missing) {
      helpBtn = h('button', {
        type: 'button', class: 'kpi-info', 'aria-label': T.t('common.learn_more'), 'aria-expanded': 'false',
        'aria-controls': [helpText ? helpId : null, noteId].filter(Boolean).join(' '),
      }, h('span', { class: 'kpi-info-dot', 'aria-hidden': 'true' }, 'i'));
      helpBtn.addEventListener('click', function () {
        var open = helpBtn.getAttribute('aria-expanded') !== 'true';
        helpBtn.setAttribute('aria-expanded', String(open));
        if (helpText) helpText.hidden = !open;
        tile.classList.toggle('kpi-open', open);
      });
    }
    // Inside a button only phrasing content: the blocks become spans (css: display block).
    var drill = o.drill && !o.loading ? o.drill : null;
    var tag = function (t) { return drill ? 'span' : t; };
    var number = o.loading ? h('span', { class: 'kpi-slot' }, h('span', { class: 'skeleton skeleton-kpi', 'aria-hidden': 'true' }))
      : missing ? h(tag('div'), { class: 'kpi-na' }, h(tag('p'), { class: 'kpi-na-title' }, T.t('common.not_available')), h(tag('p'), { class: 'kpi-note', id: noteId }, o.note || o.reason || T.t('common.not_available_reason')))
        : h(tag('p'), { class: 'kpi-value tile-value' }, o.value);
    // A missing number is a gap (the dashed baseline); a tile with no trend meant keeps an empty row.
    var spark = null;
    if (o.loading || (o.spark === 'loading' && !missing)) spark = 'loading';
    else if (missing) spark = [];
    else if (o.spark && Array.isArray(o.spark.values)) spark = o.spark.values;
    var trend = Array.isArray(spark) && spark.length >= 3 && o.spark.label ? srOnly(o.spark.label) : null;
    var parts = [h(tag('div'), { class: 'kpi-label' }, h('span', null, o.label)),
      drill ? h('span', { class: 'kpi-valrow' }, number, icon('chev', 'kpi-chev')) : number,
      o.loading ? null : changeLine(o.change, tag('p')), sparkline(spark, tag('div')), trend];
    var main;
    if (drill) {
      main = h('button', { type: 'button', class: 'kpi-main kpi-drill', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'data-drill-key': drill.key },
        parts, srOnly(', ' + T.t('drill.open_hint')));
      main.addEventListener('click', function () { drill.onOpen(main); });
    } else {
      main = h('div', { class: 'kpi-main' }, parts);
    }
    tile = h('div', { class: ['kpi', 'card', helpBtn && 'kpi-has-help', drill && 'kpi-has-drill'], testid: o.testid || 'kpi-card', 'aria-busy': o.loading ? 'true' : null },
      main, helpBtn, helpText);
    return tile;
  }

  // Tiles per row before a new row starts, by the width of the tile grid (css: .tiles).
  var TILE_MAX = { xs: 2, s: 3, m: 4, l: 5 };

  // n tiles in rows of at most max, as even as can be, longer rows first: 5 in rows of 4 -> [3, 2];
  // 6 -> [3, 3]; 7 -> [4, 3]; 3 in rows of 2 -> [2, 1]. Every row ends at the grid's edge.
  function tileRows(n, max) {
    var rows = [];
    if (n <= 0) return rows;
    var r = Math.ceil(n / max);
    for (var i = 0; i < r; i++) rows.push(Math.floor(n / r) + (i < n % r ? 1 : 0));
    return rows;
  }

  // The tile grid (SPEC-v1.1 2.1): no orphan, no half-empty row at any width. Each tile carries,
  // for each width band, how many tiles share its row (data-k-xs/s/m/l); css sizes it from that,
  // and a tile alone on its row lays out wide (number left, trend right). Where the tiles share rows
  // (css subgrid), the grid has no column gap (60 gaps would be wider than a phone): the gap is the
  // tiles' side margins, the j-th of n in a row taking j/n of a gap before it and (n-1-j)/n after
  // it, so every tile of a row is as wide and the row ends at the edge (--tile-ms-* / --tile-me-*).
  // o: {id, cls, hidden, testid}
  function tiles(cards, o) {
    o = o || {};
    cards = cards.filter(Boolean);
    Object.keys(TILE_MAX).forEach(function (band) {
      var k = [];
      var j = [];
      tileRows(cards.length, TILE_MAX[band]).forEach(function (size) { for (var i = 0; i < size; i++) { k.push(size); j.push(i); } });
      cards.forEach(function (c, i) {
        c.setAttribute('data-k-' + band, String(k[i]));
        c.style.setProperty('--tile-ms-' + band, String(j[i] / k[i]));
        c.style.setProperty('--tile-me-' + band, String((k[i] - 1 - j[i]) / k[i]));
      });
    });
    return h('div', { class: ['tiles', o.cls], id: o.id, hidden: o.hidden, testid: o.testid, 'data-n': String(cards.length) }, cards);
  }

  // opts: {kind: keep|stop|info, text, sample, action (node), testid}
  function insightCard(o) {
    var ico = o.kind === 'keep' ? 'up' : o.kind === 'stop' ? 'pause' : 'info';
    return h('div', { class: ['insight', 'insight-' + o.kind], testid: o.testid },
      h('span', { class: 'insight-dot' }, icon(ico)),
      h('div', { class: 'insight-body' },
        h('p', { class: 'insight-text' }, o.text),
        o.sample ? h('p', { class: 'insight-sample' }, o.sample) : null,
        o.action || null));
  }

  // opts: {thumbUrl, alt, type (label), date (string), caption, metrics: [{value, label}], reason,
  //        actions: [nodes], selected, testid}
  function postCard(o) {
    return h('article', { class: ['post', o.selected && 'post-selected'], testid: o.testid },
      thumb(o.thumbUrl, o.alt),
      h('div', { class: 'post-main' },
        h('div', { class: 'post-meta' }, o.type ? h('span', { class: 'meta-chip' }, o.type) : null, o.date ? h('span', { class: 'post-date' }, o.date) : null),
        o.caption ? h('p', { class: 'post-caption' }, o.caption) : null,
        o.metrics && o.metrics.length ? h('p', { class: 'metrics' }, o.metrics.map(function (m) {
          return h('span', { class: 'metric' }, h('b', null, m.value), ' ', m.label);
        })) : null),
      o.reason ? h('p', { class: 'post-reason' }, o.reason) : null,
      o.actions && o.actions.length ? h('div', { class: 'post-actions' }, o.actions) : null);
  }

  // Meter (rhythm target, hashtag counter). opts: {value, max, text}
  function meter(o) {
    var pct = o.max ? Math.max(0, Math.min(100, o.value / o.max * 100)) : 0;
    var fill = h('span', { class: 'meter-fill' });
    fill.style.width = pct + '%';
    var full = o.max && o.value >= o.max;
    return h('div', { class: ['meter', full && 'meter-full'] },
      h('div', { class: 'meter-track', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(o.max), 'aria-valuenow': String(o.value), 'aria-valuetext': o.text }, fill),
      h('span', { class: 'meter-text' }, full ? icon('check') : null, o.text));
  }

  // ---------- empty, loading, error ----------

  // opts: {icon, text, action (node)}
  function emptyBlock(o) {
    return h('div', { class: 'empty', testid: o.testid }, icon(o.icon || 'info', 'empty-icon'), h('p', null, o.text), o.action || null);
  }

  function skeleton(lines) {
    var out = [];
    for (var i = 0; i < (lines || 3); i++) out.push(h('span', { class: 'skeleton skeleton-line' }));
    return h('div', { class: 'skeleton-group', 'aria-hidden': 'true' }, out);
  }

  // opts: {text, lines}. After 8 s adds app.loading_slow.
  function loadingBlock(o) {
    o = o || {};
    var status = h('p', { class: 'loading-text', role: 'status' }, o.text || T.t('app.loading'));
    var el = h('div', { class: 'loading', 'aria-busy': 'true', testid: 'loading' }, skeleton(o.lines), status);
    setTimeout(function () {
      if (el.isConnected) status.appendChild(h('span', { class: 'loading-slow' }, ' ' + T.t('app.loading_slow')));
    }, 8000);
    return el;
  }

  // opts: {error: {key, vars}, onRetry}
  function errorBlock(o) {
    var err = o.error || { key: 'errors.unknown' };
    return h('div', { class: 'error-block', role: 'alert' }, icon('alert'),
      h('div', null,
        h('p', { class: 'error-title' }, T.t('errors.title')),
        h('p', null, T.errorText(err.key, err.vars)),
        o.onRetry ? button({ label: T.t('common.try_again'), variant: 'secondary', onClick: o.onRetry }) : null));
  }

  // ---------- safe links and images ----------

  // Only Instagram permalinks open from data. Returns the URL or null.
  function safeLink(url) { return typeof url === 'string' && IG_LINK.test(url) ? url : null; }

  function instagramLink(url, label, cls) {
    var href = safeLink(url);
    if (!href) return null;
    return h('a', { href: href, target: '_blank', rel: 'noopener noreferrer', class: ['quiet-link', cls] }, label, icon('ext', 'ico-small'));
  }

  function safeImgUrl(url) { return typeof url === 'string' && /^https:\/\//i.test(url) ? url : null; }

  // https images only; anything else becomes the navy tile with the club mark.
  function thumb(url, alt) {
    var src = safeImgUrl(url);
    if (src) return h('img', { class: 'thumb', src: src, alt: alt || '', loading: 'lazy', referrerpolicy: 'no-referrer' });
    return h('span', { class: 'thumb thumb-empty', role: alt ? 'img' : null, 'aria-label': alt || null }, h('img', { src: 'content-kit/brand/open-padel-mark-white.png', alt: '' }));
  }

  // ---------- clipboard, share, download ----------

  function copyFallback(text) {
    var ta = h('textarea', { class: 'copy-buffer', readonly: true, 'aria-hidden': 'true' });
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  // Resolves true when the text is on the clipboard. Works on file:// through the fallback.
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return copyFallback(text); });
    }
    return Promise.resolve(copyFallback(text));
  }

  // The phone's share sheet when there is one, else copy. Resolves 'shared' | 'copied' | 'cancelled' | 'failed'.
  function share(o) {
    if (navigator.share) {
      return navigator.share({ title: o.title, text: o.text }).then(function () { return 'shared'; }, function (e) {
        if (e && e.name === 'AbortError') return 'cancelled';
        return copyText(o.text).then(function (ok) { return ok ? 'copied' : 'failed'; });
      });
    }
    return copyText(o.text).then(function (ok) { return ok ? 'copied' : 'failed'; });
  }

  function download(filename, text, mime) {
    var url = URL.createObjectURL(new Blob([text], { type: mime || 'application/json' }));
    var a = h('a', { href: url, download: filename, class: 'copy-buffer' });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  return {
    setI18n: setI18n, h: h, clear: clear, append: append, icon: icon, srOnly: srOnly,
    button: button, linkButton: linkButton, setDisabled: setDisabled, setBusy: setBusy, closeAll: closeAll,
    card: card, linkCard: linkCard, chips: chips, segmented: segmented,
    field: field, select: select, switchControl: switchControl, rememberSwitch: rememberSwitch, banner: banner,
    dialog: dialog, confirm: confirm, toast: toast,
    changeLine: changeLine, kpiCard: kpiCard, sparkline: sparkline, tiles: tiles, tileRows: tileRows, insightCard: insightCard, postCard: postCard, meter: meter,
    emptyBlock: emptyBlock, skeleton: skeleton, loadingBlock: loadingBlock, errorBlock: errorBlock,
    safeLink: safeLink, instagramLink: instagramLink, safeImgUrl: safeImgUrl, thumb: thumb,
    copyText: copyText, share: share, download: download,
  };
});

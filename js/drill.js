// Chart tooltips and the drill-down panel, shared by every screen (docs/design/v1.1/SPEC-v1.1.md
// 3.3, 3.4 and 4). Adds to OPS.ui:
//   ui.chartMarks(plot, o)  makes the marks of a chart reachable by mouse, touch and keyboard, with
//                           the one shared tooltip.
//   ui.drill(o)             opens "the posts behind this number": a side panel from 768 px, a bottom
//                           sheet below (ui.dialog, variant 'panel').
//   ui.drillOpener(el, key) marks an element as the opener of the drill-down `key`.
//   ui.drillRefresh()       rebuilds an open panel's contents (the shell calls it after each render:
//                           a language switch or new data).
// Text goes in with textContent only; positions go through the CSSOM (CSP: no style attributes).
(function (root) {
  'use strict';

  var OPS = root.OPS;
  var ui = OPS.ui;
  var h = ui.h;
  var doc = root.document;
  var PAGE = 12;
  // A touch that moves this far sideways (and more sideways than down) scrubs the chart; anything
  // else is left to the page's own scrolling (css: touch-action: pan-y on the plot).
  var SCRUB_PX = 10;
  // The click a browser sends right after the tap that pinned a tooltip can land on the tooltip's
  // own button (it is drawn above a short bar, under the finger): a press that soon is not hers.
  var ARM_MS = 300;

  // The toolkit's own labels follow the app's language: ui.setI18n is wrapped so this file gets it too.
  var T = { t: function (k) { return k; }, tn: function (k) { return k; }, lang: 'en' };
  var baseSetI18n = ui.setI18n;
  ui.setI18n = function (i18n) { T = i18n; baseSetI18n(i18n); };

  function fmt(n, decimals) { return OPS.i18n.formatNumber(n, T.lang, decimals || 0); }

  // ---------- the tooltip (one per page) ----------

  var tip = null;
  // The chart controller whose mark the tooltip shows, and how: 'hover' | 'focus' | 'pin'.
  var owner = null;

  function tipEl() {
    if (tip && tip.el.isConnected) return tip;
    var t = {
      title: h('p', { class: 'tip-title' }),
      value: h('p', { class: 'tip-value' }),
      sample: h('p', { class: 'tip-sample' }),
      // Touch only (two steps: a tap shows the value, this opens the list, or for a mark with no
      // posts goes to its empty panel's action). Never in the Tab order: the keyboard opens the
      // panel with Enter on the mark itself.
      btn: h('button', { type: 'button', class: 'tip-btn', tabindex: '-1' }),
      action: null,
      armedAt: 0,
      caret: h('span', { class: 'tip-caret' }),
    };
    t.el = h('div', { class: 'tip', id: 'chart-tip', 'aria-hidden': 'true', hidden: true }, t.title, t.value, t.sample, t.btn, t.caret);
    t.btn.addEventListener('click', function () {
      var a = t.action;
      if (!a || Date.now() < t.armedAt) return;
      if (!a.href) { if (owner) owner.openActive(); return; }
      hideTip();
      root.location.hash = a.href;
    });
    doc.body.appendChild(t.el);
    tip = t;
    return t;
  }

  function tipShown() { return !!(tip && !tip.el.hidden); }

  function hideTip() {
    if (owner) owner.release();
    owner = null;
    if (tip) tip.el.hidden = true;
  }

  // The pinned tooltip's button: "See N posts" (opens the panel), or for a mark with no posts whose
  // panel would only offer an action (info.emptyAction {label, tipLabel, href}), that action itself
  // (tipLabel: its shorter words under the tooltip's own title).
  function tipAction(info) {
    if (!info.open) return null;
    if (info.count > 0) return { label: T.tn('drill.see_posts', info.count, { N: fmt(info.count) }) };
    var e = info.emptyAction;
    return info.count === 0 && e && e.label && e.href ? { label: e.tipLabel || e.label, href: e.href } : null;
  }

  // info: {title, value, sample, count, open, emptyAction}; anchor: the element the caret points
  // at; action: tipAction() for a pinned tooltip, else null; avoid: the element the tooltip must
  // never cover (a pinned mark's whole tap target), else null.
  function showTip(info, anchor, action, avoid) {
    var t = tipEl();
    t.title.textContent = info.title || '';
    t.value.textContent = info.value || '';
    t.sample.textContent = info.sample || '';
    t.sample.hidden = !info.sample;
    t.action = action || null;
    t.armedAt = Date.now() + ARM_MS;
    t.btn.hidden = !action;
    if (action) t.btn.textContent = action.label;
    t.el.hidden = false;
    t.avoid = avoid || null;
    place(anchor);
  }

  // Above the mark, centred; below it when there is no room above; 8 px from the viewport's edges,
  // so it never makes a 375 px page scroll sideways. A pinned tooltip keeps clear of its mark's whole
  // tap target (t.avoid: a bar's full-height column), so a second tap on the same spot reaches the
  // mark and lets go, never the tooltip's button: above that target, else below it, else beside it.
  function place(anchor) {
    var t = tip;
    if (!t || t.el.hidden) return;
    if (!anchor || !anchor.isConnected) { hideTip(); return; }
    var r = anchor.getBoundingClientRect();
    var vw = doc.documentElement.clientWidth || root.innerWidth;
    var vh = doc.documentElement.clientHeight || root.innerHeight;
    if (t.avoid && t.avoid.isConnected) {
      var v = t.avoid.getBoundingClientRect();
      r = { left: r.left, width: r.width, top: Math.min(r.top, v.top), bottom: Math.max(r.bottom, v.bottom), right: r.right, height: r.height };
    }
    // Measured at the left edge: a box left near the right edge by the last mark would shrink to
    // fit there, and its width (so the 8 px clamp) would depend on where it was before.
    t.el.style.left = '0px';
    var w = t.el.offsetWidth;
    var th = t.el.offsetHeight;
    var cx = r.left + r.width / 2;
    var left = Math.max(8, Math.min(vw - 8 - w, cx - w / 2));
    var top = r.top - th - 10;
    var below = top < 8;
    if (below) top = r.bottom + 10;
    var side = below && t.avoid && top + th > vh - 8;
    if (side) {
      // No room above or below the tap target: beside it, level with the anchor.
      var room = vw - 8 - (r.right + 10);
      left = room >= w ? r.right + 10 : Math.max(8, r.left - 10 - w);
      top = Math.max(8, Math.min(vh - 8 - th, r.top + r.height / 2 - th / 2));
    }
    t.el.classList.toggle('tip-below', below && !side);
    t.el.classList.toggle('tip-side', !!side);
    t.el.style.left = Math.round(left) + 'px';
    t.el.style.top = Math.round(top) + 'px';
    t.el.style.setProperty('--caret-x', Math.round(Math.max(12, Math.min(w - 12, cx - left))) + 'px');
  }

  var globalsOn = false;
  function globals() {
    if (globalsOn) return;
    globalsOn = true;
    // A tap or click anywhere else lets go of a pinned value.
    doc.addEventListener('pointerdown', function (e) {
      if (!owner || !tipShown()) return;
      if (tip.el.contains(e.target) || owner.plot.contains(e.target)) return;
      hideTip();
    }, true);
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && tipShown() && !e.defaultPrevented) { e.preventDefault(); hideTip(); }
    });
    root.addEventListener('scroll', function () {
      if (!owner || !tipShown()) return;
      if (owner.mode === 'hover') hideTip(); else place(owner.anchor());
    }, { passive: true });
    root.addEventListener('resize', function () { if (owner && tipShown()) place(owner.anchor()); });
  }

  // ---------- chart marks ----------

  // ui.chartMarks(plot, o): one chart's marks (points, bars or heat cells) become reachable.
  //   plot: the element holding the marks (the touch and mouse target; becomes role="group").
  //   o: {label: the chart's question (the group's name),
  //       marks: [elements, in reading order],
  //       info(i) -> {title, value, sample, count (posts behind the mark, or null), open: fn(opener) | null,
  //                   key (drill key of what open() shows), emptyAction: {label, href} (with count 0:
  //                   what the empty panel offers, given on touch in the pinned tooltip)},
  //       cols: marks per row (heat grids: up and down move a row; the pointer picks the nearest
  //             mark in both directions; without cols only the horizontal distance counts),
  //       anchor(i) -> element the tooltip points at (default: the mark),
  //       start: index of the mark that takes the one Tab stop (default: the last)}
  // Mouse: hover shows the exact value at the nearest mark, a click opens it. Touch: a tap pins the
  // value at the nearest mark with "See N posts" (or the empty panel's action); a sideways drag scrubs; a tap elsewhere or on the
  // same mark lets go. Keyboard: one Tab stop; arrows move (Home / End), Enter or Space opens.
  // Each mark is role="img" named with the tooltip's text, so a screen reader hears it on focus and
  // nothing is announced while the pointer moves. -> {select(i), hide()}
  function chartMarks(plot, o) {
    var marks = o.marks;
    if (!plot || !marks || !marks.length) return null;
    globals();
    var infos = marks.map(function (m, i) { return o.info(i); });
    var active = -1;
    var pinned = -1;
    var down = null;
    var lastPointer = null;

    plot.setAttribute('role', 'group');
    plot.setAttribute('aria-label', o.label);
    plot.setAttribute('aria-roledescription', T.t('tip.chart_role'));
    plot.classList.add('chart-live');
    var start = o.start == null ? marks.length - 1 : o.start;
    marks.forEach(function (m, i) {
      m.setAttribute('role', 'img');
      m.setAttribute('aria-label', ariaOf(infos[i]));
      m.setAttribute('tabindex', i === start ? '0' : '-1');
      m.classList.add('mark');
      if (infos[i].open && infos[i].key) drillOpener(m, infos[i].key, true);
    });

    var ctl = {
      plot: plot,
      mode: null,
      anchor: function () { return active < 0 ? null : anchorOf(active); },
      openActive: function () { open(active); },
      release: function () { clearMarks(); },
      select: function (i) { setActive(i, 'focus'); },
      hide: function () { if (owner === ctl) hideTip(); },
    };

    function anchorOf(i) { return (o.anchor && o.anchor(i)) || marks[i]; }

    function clearMarks() {
      if (active >= 0 && marks[active]) marks[active].classList.remove('is-active', 'is-pinned');
      active = -1;
      pinned = -1;
      ctl.mode = null;
    }

    function setActive(i, mode) {
      if (i < 0 || i >= marks.length) return;
      if (owner && owner !== ctl) hideTip();
      if (active >= 0 && active !== i) marks[active].classList.remove('is-active', 'is-pinned');
      active = i;
      pinned = mode === 'pin' ? i : -1;
      ctl.mode = mode;
      owner = ctl;
      marks.forEach(function (m, k) { m.setAttribute('tabindex', k === i ? '0' : '-1'); });
      marks[i].classList.add('is-active');
      marks[i].classList.toggle('is-pinned', mode === 'pin');
      var info = infos[i];
      showTip(info, anchorOf(i), mode === 'pin' ? tipAction(info) : null, mode === 'pin' ? marks[i] : null);
    }

    function open(i) {
      if (i < 0) return;
      var info = infos[i];
      if (!info.open) return;
      hideTip();
      info.open(marks[i]);
    }

    function nearest(e) {
      var best = -1;
      var bd = Infinity;
      marks.forEach(function (m, i) {
        var r = m.getBoundingClientRect();
        var dx = r.left + r.width / 2 - e.clientX;
        var dy = r.top + r.height / 2 - e.clientY;
        var d = o.cols ? dx * dx + dy * dy : Math.abs(dx);
        if (d < bd) { bd = d; best = i; }
      });
      return best;
    }

    function indexOf(node) {
      for (var n = node; n && n !== plot; n = n.parentNode) {
        var i = marks.indexOf(n);
        if (i >= 0) return i;
      }
      return -1;
    }

    plot.addEventListener('pointerdown', function (e) {
      lastPointer = e.pointerType;
      if (e.pointerType === 'mouse') return;
      down = { x: e.clientX, y: e.clientY, scrub: false };
    });
    plot.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'mouse') {
        var at = nearest(e);
        // Still the same mark, shown the same way: nothing to redraw.
        if (at === active && ctl.mode === 'hover' && owner === ctl) return;
        setActive(at, 'hover');
        return;
      }
      if (!down) return;
      var dx = e.clientX - down.x;
      var dy = e.clientY - down.y;
      if (!down.scrub && Math.abs(dx) > SCRUB_PX && Math.abs(dx) > Math.abs(dy)) down.scrub = true;
      if (down.scrub) setActive(nearest(e), 'pin');
    });
    plot.addEventListener('pointerup', function (e) {
      if (e.pointerType === 'mouse' || !down) return;
      var moved = Math.abs(e.clientX - down.x) > SCRUB_PX || Math.abs(e.clientY - down.y) > SCRUB_PX;
      var scrubbed = down.scrub;
      down = null;
      if (scrubbed || moved) return;
      var i = nearest(e);
      if (i === pinned) hideTip(); else setActive(i, 'pin');
    });
    // The browser took the touch over to scroll the page.
    plot.addEventListener('pointercancel', function () { down = null; });
    plot.addEventListener('pointerleave', function (e) {
      if (e.pointerType === 'mouse' && owner === ctl && ctl.mode === 'hover') hideTip();
    });
    // A mouse click opens the mark under it. A touch already chose its mark on pointerup (two
    // steps); a click with no pointer before it comes from the keyboard or assistive technology.
    plot.addEventListener('click', function (e) {
      var type = lastPointer;
      lastPointer = null;
      if (type === 'touch' || type === 'pen') return;
      var i = indexOf(e.target);
      if (i < 0) i = type === 'mouse' ? nearest(e) : active;
      open(i);
    });
    plot.addEventListener('focusin', function (e) {
      var i = indexOf(e.target);
      if (i >= 0 && i !== pinned) setActive(i, 'focus');
    });
    plot.addEventListener('focusout', function (e) {
      if (e.relatedTarget && plot.contains(e.relatedTarget)) return;
      if (owner === ctl && ctl.mode === 'focus') hideTip();
    });
    plot.addEventListener('keydown', function (e) {
      var i = indexOf(e.target);
      if (i < 0) return;
      var cols = o.cols || marks.length;
      var next = null;
      if (e.key === 'ArrowRight') next = Math.min(marks.length - 1, i + 1);
      else if (e.key === 'ArrowLeft') next = Math.max(0, i - 1);
      else if (e.key === 'ArrowDown' && o.cols) next = i + cols < marks.length ? i + cols : i;
      else if (e.key === 'ArrowUp' && o.cols) next = i - cols >= 0 ? i - cols : i;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = marks.length - 1;
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(i); return; }
      if (next == null) return;
      e.preventDefault();
      marks[next].focus();
      setActive(next, 'focus');
    });
    return ctl;
  }

  // The tooltip's text as one line: the focused mark's accessible name.
  function ariaOf(info) {
    var rest = [info.value, info.sample].filter(Boolean).join(', ');
    return info.title ? info.title + (rest ? ': ' + rest : '') : rest;
  }

  // ---------- the drill-down ----------

  var current = null;
  var seq = 0;

  // History. An open panel owns one entry (the same address, state.opsDrill) that the phone's Back
  // pops. Closed any other way, the panel steps back over its entry; history.back() answers later
  // (popstate), and until then (pendingBack) that pop is the panel's, not her Back: the shell must
  // not close a panel opened meanwhile (drillPop), and a new entry or a navigation waits for it
  // (afterPop), or it would be the entry popped.
  var pendingBack = false;
  var popTimer = null;
  var popQueue = [];
  // A browser that never answers back() (a file:// page, a blocked traversal) does not hold the queue.
  var POP_WAIT_MS = 600;
  // A step back that timed out may still answer: until LATE_MS after the wait, a pop landing on a
  // closed panel's entry is taken to be that late answer (lateUntil), not her Back.
  var LATE_MS = 10000;
  var lateUntil = 0;

  function settlePop() {
    pendingBack = false;
    if (popTimer) { root.clearTimeout(popTimer); popTimer = null; }
    var q = popQueue;
    popQueue = [];
    q.forEach(function (fn) { fn(); });
  }

  function stepBack() {
    pendingBack = true;
    if (popTimer) root.clearTimeout(popTimer);
    popTimer = root.setTimeout(function () { popTimer = null; lateUntil = Date.now() + LATE_MS; settlePop(); }, POP_WAIT_MS);
    root.history.back();
  }

  function afterPop(fn) { if (pendingBack) popQueue.push(fn); else fn(); }

  function historyState() { try { return root.history ? root.history.state : null; } catch (e) { return null; } }

  // The shell's popstate handler asks first (ui.drillPop): true when the pop is a panel's own step
  // back, or lands on the entry of a panel that is no longer open (a link or a typed address left
  // the screen while it was open) and is stepped over, so Back never seems to do nothing. Either
  // way nothing is to be closed. A step back that answers after POP_WAIT_MS (it timed out a moment
  // ago), while another panel is open (it pushed its entry meanwhile), lands on the closed panel's
  // entry: that entry becomes the open panel's own again, so the open panel keeps an entry and the
  // next Back closes it. Any other pop onto a closed panel's entry while a panel is open is her Back:
  // false (the shell closes the open panel), and the dead entry is stepped over, so one press does it.
  function drillPop() {
    if (pendingBack) { settlePop(); return true; }
    var st = historyState();
    var late = lateUntil > Date.now();
    lateUntil = 0;
    if (!(st && st.opsDrill) || (current && current.hid === st.opsDrill)) return false;
    if (current && late && reclaim(current.hid)) return true;
    stepBack();
    return !current;
  }

  function reclaim(hid) {
    try {
      root.history.replaceState({ opsDrill: hid }, '');
      return true;
    } catch (e) { return false; }
  }

  // An element that opens the drill-down `key`: says it opens a dialog, and shows its selected look
  // while that panel is open (also after the screen draws it again). Every opener has a key of its
  // own (a chart prefixes its marks' keys), so only the element she opened it from looks selected.
  // quiet: no aria-expanded (chart marks are named by their value alone).
  function drillOpener(el, key, quiet) {
    el.setAttribute('data-drill-key', key);
    el.setAttribute('aria-haspopup', 'dialog');
    var on = !!(current && current.key === key);
    if (!quiet) el.setAttribute('aria-expanded', String(on));
    el.classList.toggle('is-selected', on);
    return el;
  }

  function visible(el) { return !el.getClientRects || el.getClientRects().length > 0; }

  // The opener of `key` on the screen as drawn now, if it can be seen (the phone's day bars and the
  // wide grid are both in the page, one of them hidden): focus never goes to a hidden element.
  function openerFor(key) {
    if (!key || !doc.querySelectorAll) return null;
    var esc = root.CSS && root.CSS.escape ? root.CSS.escape(String(key)) : String(key).replace(/["\\]/g, '\\$&');
    var list = Array.prototype.slice.call(doc.querySelectorAll('[data-drill-key="' + esc + '"]'));
    return list.filter(visible)[0] || null;
  }

  function markOpener(el, on) {
    if (!el) return;
    if (el.hasAttribute('aria-expanded')) el.setAttribute('aria-expanded', String(on));
    el.classList.toggle('is-selected', on);
  }

  // ui.drill(o): "the posts behind this number" (SPEC-v1.1 4).
  //   o: {key: what was opened (e.g. 'kpi-reach', 'format:reel'; the opener carries it as
  //         data-drill-key), opener: the element focus returns to, testid,
  //       content() -> {title, meta, summary, notes: [text], loading, error: {error, onRetry},
  //         items: [item], sortOptions: [{value, label}], sort (default value), lead (item id kept
  //         first while the default order is on), empty: {text, action: {label, href} | null}}}
  //   item: {id, thumbUrl, alt, type, date, caption, note, values: {sortKey: number | null},
  //          numbers: [{key, label, decimals, missing (words for a missing number; default
  //            common.not_available)}] (shown in this order, the sorted one first),
  //          make: href of "Make another like this", permalink}
  // content() is called again on sort, "Show more" and every ui.drillRefresh(), so it should read
  // the current data and language. A missing number shows common.not_available, never 0. Sorting is
  // high to low with missing numbers last (date: newest first). -> {el, close, go(href)}
  function drill(o) {
    // One panel at a time.
    if (current) current.close();
    hideTip();
    var state = { sort: null, shown: PAGE };
    var hid = 'drill' + (++seq);
    var summaryId = hid + '-summary';
    var body = h('div', { class: 'drill-body' });
    var list = null;
    var c = o.content();
    state.sort = c.sort || null;
    render(c);
    var d = ui.dialog({
      title: c.title, variant: 'panel', body: [body], returnFocus: o.opener, focusTitle: true,
      describedBy: c.summary ? summaryId : null, testid: o.testid || 'drill', onClose: onClose,
    });
    var me = { key: o.key, hid: hid, close: d.close, refresh: refresh, el: d.el };
    current = me;
    markOpener(o.opener, true);
    // Phone Back closes the panel and stays on the screen: an entry with the same address (the
    // router never sees it: no hashchange), popped by Back (the shell's popstate closes dialogs).
    // Pushed once a step back still in flight has landed, and only if the panel is still open.
    var pushed = false;
    var leaving = false;
    afterPop(function () {
      if (current !== me) return;
      try {
        if (root.history && root.history.pushState) { root.history.pushState({ opsDrill: hid }, ''); pushed = true; }
      } catch (e) { pushed = false; }
    });

    function ownEntryOnTop() {
      var st = historyState();
      return pushed && !!st && st.opsDrill === hid;
    }

    function onClose() {
      if (current === me) current = null;
      markOpener(o.opener, false);
      var again = openerFor(o.key);
      markOpener(again, false);
      // The screen was drawn again while the panel was open: focus goes to the new opener.
      if (!(o.opener && o.opener.isConnected) && again && again.focus) again.focus();
      // Closed by the close button, Esc or the scrim: take back our own entry, only while it is
      // still the current one (never step back past a route change).
      if (!leaving && ownEntryOnTop()) stepBack();
    }

    // "Make another like this": the panel's own entry becomes the new screen's (location.replace
    // fires the route change), so Back from Create returns to this screen and no step back is left
    // in flight to undo the navigation. Without an entry of its own on top, it goes once any step
    // back already in flight has landed.
    function go(href) {
      var replace = ownEntryOnTop() && typeof root.location.replace === 'function';
      leaving = replace;
      d.close();
      if (replace) root.location.replace(href);
      else afterPop(function () { root.location.hash = href; });
    }
    me.go = go;

    function refresh() {
      var inside = !!(doc.activeElement && body.contains(doc.activeElement));
      var focusKey = inside ? doc.activeElement.getAttribute('data-focus') : null;
      var scroll = d.el.scrollTop;
      c = o.content();
      var title = d.el.querySelector('h2');
      if (title) title.textContent = c.title;
      if (c.summary) d.el.setAttribute('aria-describedby', summaryId); else d.el.removeAttribute('aria-describedby');
      render(c);
      d.el.scrollTop = scroll;
      var back = focusKey ? body.querySelector('[data-focus="' + focusKey + '"]') : null;
      if (back) back.focus({ preventScroll: true });
      else if (inside && title) title.focus({ preventScroll: true });
      var opener = openerFor(o.key);
      if (opener) markOpener(opener, true);
    }

    function render(cc) {
      ui.clear(body);
      list = h('div', { class: 'drill-list' });
      var items = cc.items || [];
      var parts = [
        cc.meta ? h('p', { class: 'drill-meta' }, cc.meta) : null,
        cc.summary ? h('p', { class: 'drill-summary', id: summaryId }, cc.summary) : null,
        (cc.notes || []).filter(Boolean).map(function (n) { return h('p', { class: 'drill-note' }, ui.icon('info', 'ico-small'), h('span', null, n)); }),
      ];
      if (cc.loading) {
        parts.push(h('div', { class: 'loading', 'aria-busy': 'true' },
          [0, 1, 2].map(function () { return h('div', { class: 'drill-entry drill-skeleton', 'aria-hidden': 'true' }, h('span', { class: 'skeleton drill-skel-thumb' }), ui.skeleton(3)); }),
          h('p', { class: 'loading-text', role: 'status' }, T.t('app.loading_instagram'))));
      } else if (cc.error) {
        parts.push(ui.errorBlock({ error: cc.error.error, onRetry: cc.error.onRetry }));
      } else if (!items.length) {
        if (cc.empty) parts.push(ui.emptyBlock({ text: cc.empty.text, action: emptyAction(cc.empty.action), testid: 'drill-empty' }));
      } else {
        if (items.length > 1 && cc.sortOptions && cc.sortOptions.length > 1) {
          var sel = ui.select({
            options: cc.sortOptions, value: state.sort,
            onChange: function (v) { state.sort = v; fillList(cc); },
          });
          sel.setAttribute('data-focus', 'sort');
          var sid = hid + '-sort';
          sel.id = sid;
          parts.push(h('div', { class: 'drill-sort' }, h('label', { for: sid }, T.t('drill.sort_label')), sel));
        }
        parts.push(list);
      }
      ui.append(body, parts);
      if (items.length && !cc.loading && !cc.error) fillList(cc);
    }

    function sorted(cc) {
      var key = state.sort;
      var items = (cc.items || []).slice();
      if (!key) return items;
      var val = function (it) { var v = it.values ? it.values[key] : null; return typeof v === 'number' && isFinite(v) ? v : null; };
      items.sort(function (a, b) {
        var x = val(a);
        var y = val(b);
        if (x == null && y == null) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        return y - x;
      });
      if (cc.lead && key === cc.sort) {
        var i = items.findIndex(function (it) { return it.id === cc.lead; });
        if (i > 0) items.unshift(items.splice(i, 1)[0]);
      }
      return items;
    }

    function fillList(cc) {
      ui.clear(list);
      var items = sorted(cc);
      var shown = items.slice(0, state.shown);
      ui.append(list, h('ul', { class: 'drill-entries' }, shown.map(function (it) { return h('li', null, entry(it)); })));
      var rest = items.length - shown.length;
      if (rest > 0) {
        var n = Math.min(PAGE, rest);
        var firstNew = shown.length;
        ui.append(list, ui.button({
          label: T.tn('drill.show_more', n, { N: fmt(n) }), variant: 'secondary', block: true, cls: 'drill-more', testid: 'drill-more',
          onClick: function () {
            state.shown += PAGE;
            fillList(cc);
            var next = list.querySelectorAll('.drill-entry')[firstNew];
            if (next) next.focus();
          },
        }));
      }
    }

    // A link that closes the panel before it goes (see go), so Back returns to this screen.
    function goLink(href, label, cls, testid) {
      var a = h('a', { href: href, class: ['btn', 'btn-secondary', 'btn-small', cls], testid: testid }, h('span', { class: 'btn-label' }, label));
      a.addEventListener('click', function (e) {
        if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        go(href);
      });
      return a;
    }

    function emptyAction(a) {
      return a && a.href && a.label ? goLink(a.href, a.label, 'drill-empty-action', 'drill-empty-action') : null;
    }

    function entry(it) {
      var key = state.sort;
      var nums = (it.numbers || []).slice();
      var at = nums.findIndex(function (x) { return x.key === key; });
      if (at > 0) nums.unshift(nums.splice(at, 1)[0]);
      nums = nums.slice(0, 4);
      var make = it.make ? goLink(it.make, T.t('drill.btn_make_like'), 'drill-make', 'drill-make') : null;
      var actions = [make, ui.instagramLink(it.permalink, T.t('posts.btn_open_post'))].filter(Boolean);
      return h('article', { class: 'drill-entry', tabindex: '-1', testid: 'drill-entry', 'data-id': it.id },
        ui.thumb(it.thumbUrl, it.alt),
        h('div', { class: 'drill-entry-main' },
          h('div', { class: 'post-meta' }, it.type ? h('span', { class: 'meta-chip' }, it.type) : null, it.date ? h('span', { class: 'post-date' }, it.date) : null),
          it.caption ? h('p', { class: 'post-caption' }, it.caption) : null,
          it.note ? h('p', { class: 'drill-entry-note' }, it.note) : null),
        nums.length ? h('dl', { class: 'drill-nums' }, nums.map(function (x, i) {
          var v = it.values ? it.values[x.key] : null;
          var has = typeof v === 'number' && isFinite(v);
          return h('div', { class: ['drill-num', i === 0 && key === x.key && 'drill-num-sorted', !has && 'drill-num-na'] },
            h('dt', null, x.label),
            h('dd', { class: has ? 'row-num' : null }, has ? fmt(v, x.decimals) : x.missing || T.t('common.not_available')));
        })) : null,
        actions.length ? h('div', { class: 'drill-actions' }, actions) : null);
    }

    return { el: d.el, close: d.close, go: go };
  }

  // After the screen is drawn again (language switch, new data): the open panel reads its contents
  // again and its opener on the new screen gets the selected look.
  function drillRefresh() { if (current) current.refresh(); }

  ui.chartMarks = chartMarks;
  ui.hideTip = hideTip;
  ui.drill = drill;
  ui.drillOpener = drillOpener;
  ui.drillRefresh = drillRefresh;
  ui.drillPop = drillPop;
})(typeof self !== 'undefined' ? self : globalThis);

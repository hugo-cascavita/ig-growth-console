// Plan (#/plan, #/plan/month): the week with rhythm and suggested slots, the month, the entry
// sheet and mark as posted. docs/design/SPEC.md section 8. Builders shared with Create come from
// OPS.screens.create.shared (create.js loads first).
(function (OPS) {
  'use strict';

  var TYPE_KEYS = { reel: 'common.type_reel', carousel: 'common.type_carousel', post: 'common.type_image', story: 'common.type_story' };
  var MAX_DOTS = 3;

  // Session memory: the week and month on screen. A new route (not a re-render) resets them.
  var S = { route: null, week: null, month: null, scrollDay: null };

  function shared() { return OPS.screens.create.shared; }

  function today() { return OPS.util.localDay(new Date()); }

  function parse(day) { return OPS.util.parseLocalDay(day); }

  function idOf(day) { return 'plan-day-' + day; }

  function rawMedia(ctx) {
    var out = {};
    var media = ctx.data('media');
    ((media && media.media) || []).forEach(function (r) { out[r.id] = r; });
    return out;
  }

  // Results once a linked post's numbers were fetched 48 h after it went up, from a media load
  // that succeeded (not the start-up cache). Live results are stored; demo ones stay in memory.
  function withResults(ctx) {
    var entries = ctx.plan.list();
    var sec = ctx.section('media');
    if (!ctx.analysis || sec.status !== 'ok' || sec.cached) return entries;
    var profile = ctx.data('profile');
    var out = OPS.plan.attachResults(entries, ctx.analysis.list, profile ? profile.followers_count : null, sec.at);
    if (ctx.mode === 'live') out.forEach(function (e, i) { if (e !== entries[i]) ctx.plan.put(e); });
    return out;
  }

  function redraw(ctx, selector) {
    ctx.rerender();
    if (selector) shared().focusSoon(selector);
  }

  // Why the week has no suggested times, when there is a reason other than "no data yet".
  function noBestTimeNote(ctx, bt) {
    var why = bt ? null : shared().noBestTimeReason(ctx);
    if (!why) return null;
    var failed = why === 'online_failed';
    return ctx.ui.h('p', { class: 'small-sample', testid: failed ? 'plan-online-failed' : 'plan-online-thin' }, ctx.ui.icon('info'),
      ctx.ui.h('span', null, ctx.t(failed ? 'create.best_time_online_failed' : 'create.best_time_online_thin')));
  }

  function ideaOf(ctx, entry) { return entry.ideaId ? ctx.saved.get(entry.ideaId) : null; }

  // The saved idea's title; once that idea is gone, the title copied onto the entry (B4).
  function titleOf(ctx, entry) {
    var idea = ideaOf(ctx, entry);
    if (idea) return shared().ideaTitle(ctx, idea);
    if (entry.title) return entry.title;
    var found = entry.templateId ? OPS.screens.create.helpers.templateById(ctx.kit, entry.templateId) : null;
    return found ? ctx.pick(found.template.name) : ctx.t('create.formats.' + entry.format + '.label');
  }

  // The full script: the saved idea; without it, the kit idea the entry was made from (its template
  // and hook, in its content language). null when the template is no longer in the kit.
  function scriptHref(ctx, entry, idea) {
    if (idea) return '#/create/script/' + encodeURIComponent(idea.id);
    if (!entry.templateId || !OPS.screens.create.helpers.templateById(ctx.kit, entry.templateId)) return null;
    var lang = entry.lang === 'es' || entry.lang === 'en' || entry.lang === 'both' ? entry.lang : ctx.lang;
    return '#/create/script/' + encodeURIComponent(entry.templateId + ':' + (entry.hookId || 'default')) + '?lang=' + encodeURIComponent(lang);
  }

  function setIdeaStatus(ctx, idea, status) {
    if (idea && idea.status !== 'posted') ctx.saved.put(Object.assign({}, idea, { status: status }));
  }

  // ---------- sheets ----------

  function addSheet(ctx, date, o) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var sh = shared();
    var ideas = ctx.saved.list().sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
    // M11: the day in the locale's own order and punctuation ("Friday, December 4" / "viernes, 4 de diciembre").
    var dayLine = h('p', { class: 'soft', testid: 'add-sheet-day' }, ctx.date(parse(date), { weekday: 'long', day: 'numeric', month: 'long' }));
    var d;
    if (!ideas.length) {
      var create = ui.linkButton({ href: '#/create', label: t('create.title'), variant: 'primary' });
      create.addEventListener('click', function () { d.close(); });
      d = ui.dialog({ title: t('plan.btn_add_from_saved'), testid: 'add-sheet', body: [dayLine, ui.emptyBlock({ icon: 'bookmark', text: t('create.saved_empty'), action: create })] });
      return;
    }
    var preferred = ideas.filter(function (x) { return o.format && x.format === o.format && x.status !== 'posted'; })[0] || ideas[0];
    var chosen = preferred.id;
    var time = h('input', { class: 'input', type: 'time', value: o.time || '', testid: 'add-time' });
    var list = sh.radioList(ctx, {
      label: t('create.saved_title'), value: chosen, cls: 'idea-picker', testid: 'add-ideas',
      items: ideas.map(function (x) {
        var again = sh.alreadyPlannedNote(ctx, x);
        return {
          value: x.id, testid: 'add-idea',
          content: h('span', { class: 'radio-text' }, h('b', null, sh.staticRich(ctx, sh.ideaTitle(ctx, x))),
            h('span', { class: 'small soft' }, t('create.formats.' + x.format + '.label') + ' · ' + t('create.themes.' + x.pillar + '.label')),
            again ? h('span', { class: 'small soft', testid: 'already-planned' }, again) : null),
        };
      }),
      onChange: function (id) { chosen = id; },
    });
    var save = ui.button({
      label: t('common.save'), variant: 'primary', testid: 'add-save',
      onClick: function () {
        var idea = ctx.saved.get(chosen);
        var entry = sh.planEntryFor(ctx, idea, { date: date, time: time.value });
        ctx.plan.put(entry);
        d.close();
        redraw(ctx, '[data-entry="' + entry.id + '"]');
        ctx.toast(t('app.toast_added_to_plan'), { actionLabel: t('app.toast_undo'), onAction: function () { ctx.plan.remove(entry.id); redraw(ctx); } });
      },
    });
    d = ui.dialog({
      title: t('plan.btn_add_from_saved'), testid: 'add-sheet',
      body: [dayLine, list, ui.field({ label: t('posts.col_hour'), control: time })],
      actions: [ui.button({ label: t('common.cancel'), onClick: function () { d.close(); } }), save],
    });
  }

  function pickPostSheet(ctx, entry, idea) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var a = ctx.analysis;
    var sec = ctx.section('media');
    var chosen = null;
    var byId = {};
    var d;
    var body;
    if (!a) {
      body = sec.status === 'error'
        ? ui.errorBlock({ error: sec.error, onRetry: function () { d.close(); ctx.actions.refresh(); } })
        : ui.loadingBlock({ text: t('app.loading_instagram'), lines: 4 });
    } else {
      a.list.forEach(function (m) { byId[m.id] = m; });
      var raw = rawMedia(ctx);
      var cands = OPS.plan.matchPosted(entry, a.list, idea ? idea.caption : '', ctx.plan.list());
      chosen = cands.length ? cands[0].mediaId : null;
      body = cands.length ? shared().radioList(ctx, {
        label: t('plan.pick_post_title'), value: chosen, cls: 'post-picker', testid: 'post-picker',
        items: cands.map(function (c) {
          var m = byId[c.mediaId];
          var r = raw[c.mediaId] || {};
          var caption = (m.caption || '').split('\n')[0];
          return {
            value: c.mediaId, testid: 'post-option',
            content: ui.postCard({
              thumbUrl: r.thumbnail_url || r.media_url, alt: caption.slice(0, 80) || t(TYPE_KEYS[m.format]), type: t(TYPE_KEYS[m.format]),
              date: ctx.date(m.ts, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }), caption: caption,
              metrics: m.reach == null ? [] : [{ value: ctx.number(m.reach), label: t('posts.col_reach') }],
            }),
          };
        }),
        onChange: function (id) { chosen = id; },
      }) : ui.emptyBlock({ text: t('posts.empty') });
    }
    var mark = function (patch) {
      ctx.plan.put(Object.assign({}, entry, { status: 'posted', mediaId: null, postedAt: new Date().toISOString(), result: null }, patch));
      setIdeaStatus(ctx, idea, 'posted');
      d.close();
      redraw(ctx, '[data-entry="' + entry.id + '"]');
      ctx.toast(t('app.toast_marked_posted'));
    };
    var done = ui.button({
      label: t('common.done'), variant: 'primary', testid: 'pick-done',
      onClick: function () { mark({ mediaId: chosen, postedAt: new Date(byId[chosen].ts).toISOString() }); },
    });
    if (!chosen) ui.setDisabled(done, true, t('plan.pick_post_help'));
    d = ui.dialog({
      title: t('plan.pick_post_title'), testid: 'pick-post',
      body: [h('p', { class: 'field-help' }, t('plan.pick_post_help')), body],
      actions: [ui.button({ label: t('plan.pick_post_not_found'), testid: 'pick-not-found', onClick: function () { mark({}); } }), done],
    });
  }

  function entrySheet(ctx, entry) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var idea = ideaOf(ctx, entry);
    var d;
    var sel = '[data-entry="' + entry.id + '"]';
    var update = function (patch, toastKey) {
      ctx.plan.put(Object.assign({}, entry, patch));
      d.close();
      redraw(ctx, sel);
      if (toastKey) ctx.toast(t(toastKey));
    };
    var date = h('input', { class: 'input', type: 'date', value: entry.date, required: true, testid: 'entry-date' });
    var time = h('input', { class: 'input', type: 'time', value: entry.time || '', testid: 'entry-time' });
    var open = scriptHref(ctx, entry, idea);
    open = open ? ui.linkButton({ href: open, label: t('create.btn_full_script'), variant: 'secondary', block: true, testid: 'entry-script' }) : null;
    if (open) open.addEventListener('click', function () { shared().setBack('#/plan'); d.close(); });
    var actions = [
      open,
      entry.status === 'planned' ? ui.button({
        label: t('create.btn_mark_filmed'), variant: 'secondary', block: true, testid: 'mark-filmed',
        onClick: function () { setIdeaStatus(ctx, idea, 'filmed'); update({ status: 'filmed' }, 'app.toast_marked_filmed'); },
      }) : null,
      entry.status !== 'posted' ? ui.button({
        label: t('create.btn_mark_posted'), variant: 'primary', block: true, testid: 'mark-posted',
        onClick: function () {
          if (entry.format === 'story') { setIdeaStatus(ctx, idea, 'posted'); update({ status: 'posted', postedAt: new Date().toISOString() }, 'app.toast_marked_posted'); return; }
          d.close();
          pickPostSheet(ctx, entry, idea);
        },
      }) : null,
      entry.status !== 'skipped' ? ui.button({
        label: t('plan.btn_mark_skipped'), variant: 'secondary', block: true, testid: 'mark-skipped',
        onClick: function () { update({ status: 'skipped', mediaId: null, postedAt: null, result: null }, 'app.toast_saved'); },
      }) : null,
      ui.button({
        label: t('create.btn_remove_from_plan'), variant: 'quiet', testid: 'entry-remove',
        onClick: function () {
          ctx.plan.remove(entry.id);
          d.close();
          redraw(ctx, '#' + idOf(entry.date) + ' h3');
          ctx.toast(t('app.toast_removed'), { actionLabel: t('app.toast_undo'), onAction: function () { ctx.plan.put(entry); redraw(ctx, sel); } });
        },
      }),
    ];
    d = ui.dialog({
      title: titleOf(ctx, entry), testid: 'entry-sheet',
      body: [
        h('div', { class: 'row' },
          h('span', { class: 'soft' }, ctx.date(parse(entry.date), { weekday: 'long', day: 'numeric', month: 'long' }) + (entry.time ? ' · ' + ctx.time(entry.time) : '')),
          shared().statusChip(ctx, entry.status)),
        h('div', { class: 'entry-when' },
          ui.field({ label: t('create.plan_choose_day'), control: date }),
          ui.field({ label: t('posts.col_hour'), control: time }),
          ui.button({
            label: t('common.save'), variant: 'secondary', testid: 'entry-save-when',
            onClick: function () { if (date.value) update({ date: date.value, time: time.value || null }, 'app.toast_saved'); },
          })),
        h('div', { class: 'stack' }, actions),
      ],
    });
  }

  // ---------- week ----------

  function rhythmCard(ctx, entries) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var r = OPS.plan.DEFAULT_RHYTHM;
    var p = OPS.plan.rhythmProgress(entries, S.week, r);
    var row = function (key, x) {
      var label = t(key);
      var m = ui.meter({ value: x.planned, max: x.target, text: t('plan.rhythm_progress', { DONE: x.planned, TARGET: x.target }) });
      m.querySelector('[role="meter"]').setAttribute('aria-label', label);
      return h('div', { class: 'rhythm-row' }, h('span', { class: 'rhythm-label' }, label), m);
    };
    return ui.card({
      cls: 'rhythm-card', testid: 'rhythm',
      body: [h('div', { class: 'stack' },
        h('p', null, t('create.plan_rhythm', { N_REELS: r.reel, N_CAROUSELS: r.carousel, N_STORY_DAYS: r.storyDays })),
        row('common.type_reel', p.reel), row('common.type_carousel', p.carousel), row('plan.stories_day', p.storyDays))],
    });
  }

  function entryRow(ctx, e, byId) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var sh = shared();
    var meta = [e.time ? ctx.time(e.time) : null, e.pillar ? t('create.themes.' + e.pillar + '.label') : null].filter(Boolean).join(' · ');
    var m = e.mediaId ? byId[e.mediaId] : null;
    var result = null;
    if (e.status === 'posted' && e.mediaId) {
      result = h('p', { class: 'entry-result', testid: 'entry-result' },
        e.result ? t('plan.result_line', { REACH: e.result.reach, RATE: e.result.rate }) : t('plan.result_pending'),
        m ? ui.instagramLink(m.permalink, t('posts.btn_open_post')) : null);
    }
    return h('li', { class: ['plan-entry', 'entry-' + e.status], testid: 'plan-entry' },
      h('button', { type: 'button', class: 'entry-main', 'aria-haspopup': 'dialog', dataset: { entry: e.id }, onClick: function () { entrySheet(ctx, e); } },
        ui.icon(sh.FORMAT_ICONS[e.format], 'entry-icon'),
        h('span', { class: 'entry-text' },
          h('span', { class: 'sr-only' }, t(TYPE_KEYS[e.format]) + ': '),
          h('span', { class: 'entry-title' }, sh.staticRich(ctx, titleOf(ctx, e))),
          h('span', { class: 'entry-meta' }, meta ? h('span', { class: 'num' }, meta) : null, sh.statusChip(ctx, e.status)))),
      result);
  }

  function daySection(ctx, cell, slot, byId) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var isToday = cell.date === today();
    var hid = idOf(cell.date) + '-h';
    var slotLine = slot && !cell.entries.length ? shared().slotText(ctx, { time: slot.time, source: slot.source }) : null;
    return h('section', { class: ['day-section', isToday && 'day-today'], id: idOf(cell.date), 'aria-labelledby': hid, testid: 'day-section' },
      h('div', { class: 'day-head' },
        h('h3', { id: hid, tabindex: '-1' }, t('create.plan_days.' + cell.dayKey) + ' ', h('span', { class: 'num' }, ctx.date(parse(cell.date), { day: 'numeric' })),
          isToday ? h('span', { class: 'today-label' }, ' · ' + t('common.today')) : null),
        slotLine ? h('button', {
          type: 'button', class: 'slot-chip', testid: 'slot-chip',
          onClick: function () { addSheet(ctx, cell.date, { time: slot.time, format: slot.format }); },
        }, ui.icon('clock', 'ico-small'), slotLine) : null),
      cell.entries.length ? h('ul', { class: 'entry-list' }, cell.entries.map(function (e) { return entryRow(ctx, e, byId); })) : null,
      ui.button({ label: t('create.btn_add_to_plan'), icon: 'plus', variant: 'secondary', cls: 'day-add', testid: 'day-add', onClick: function () { addSheet(ctx, cell.date, {}); } }));
  }

  function weekView(ctx, panel) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var entries = withResults(ctx);
    var bt = shared().bestTime(ctx);
    var slots = bt ? OPS.plan.suggestSlots({ bestTime: bt, existing: entries, weekStart: S.week, now: Date.now() }).filter(function (s) { return s.time; }) : [];
    var slotByDay = {};
    slots.forEach(function (s) { if (!slotByDay[s.date]) slotByDay[s.date] = { time: s.time, format: s.format, source: bt.source }; });
    var days = OPS.plan.weekView(entries, S.week);
    var inWeek = entries.filter(function (e) { return e.date >= S.week && e.date <= OPS.util.addDays(S.week, 6); });
    var byId = {};
    if (ctx.analysis) ctx.analysis.list.forEach(function (m) { byId[m.id] = m; });
    var thisWeek = OPS.util.mondayOf(new Date());
    var move = function (n, testid) { S.week = OPS.util.addDays(S.week, 7 * n); redraw(ctx, '[data-testid="' + testid + '"]'); };
    ui.append(panel, [
      h('div', { class: 'period-nav' },
        ui.button({ variant: 'icon', icon: 'back', label: t('common.previous'), testid: 'week-prev', onClick: function () { move(-1, 'week-prev'); } }),
        h('h2', { class: 'period-title', testid: 'week-title' }, t('plan.week_of', { DATE: ctx.date(parse(S.week), { day: 'numeric', month: 'short' }) })),
        ui.button({ variant: 'icon', icon: 'chev', label: t('common.next'), testid: 'week-next', onClick: function () { move(1, 'week-next'); } })),
      S.week !== thisWeek ? h('div', { class: 'period-today' }, ui.button({
        label: t('common.today'), variant: 'quiet', testid: 'week-today',
        onClick: function () { S.week = thisWeek; redraw(ctx, '[data-testid="week-title"]'); },
      })) : null,
      h('div', { class: 'plan-week-layout' },
        h('div', { class: 'stack plan-week-side' },
          rhythmCard(ctx, entries),
          // No suggested times this week because the followers-online load failed, or because that
          // data has no hour from enough days yet.
          noBestTimeNote(ctx, bt),
          inWeek.length ? null : ui.card({ body: [ui.emptyBlock({ icon: 'plan', text: t('create.plan_empty'), action: ui.linkButton({ href: '#/create/saved', label: t('create.saved_title'), variant: 'secondary' }) })], testid: 'week-empty' })),
        h('div', { class: 'week-days' }, days.map(function (cell) { return daySection(ctx, cell, slotByDay[cell.date], byId); }))),
      h('div', { class: 'row plan-foot' },
        h('a', { href: '#/create/saved', class: 'quiet-link' }, t('create.saved_title'), ui.icon('chev', 'ico-small')),
        inWeek.length ? ui.button({
          label: t('create.btn_clear_plan'), variant: 'quiet', testid: 'clear-week',
          onClick: function () {
            ui.confirm({ title: t('create.btn_clear_plan'), text: t('create.clear_plan_confirm'), confirmLabel: t('common.yes'), danger: true }).then(function (yes) {
              if (!yes) return;
              var before = ctx.plan.list();
              var gone = {};
              inWeek.forEach(function (e) { gone[e.id] = true; });
              ctx.plan.replace(before.filter(function (e) { return !gone[e.id]; }));
              redraw(ctx, '[data-testid="week-title"]');
              ctx.toast(t('app.toast_removed'), { actionLabel: t('app.toast_undo'), onAction: function () { ctx.plan.replace(before); redraw(ctx); } });
            });
          },
        }) : null),
    ]);
  }

  // ---------- month ----------

  function dotsOf(ctx, entries) {
    var h = ctx.ui.h;
    var dots = entries.slice(0, MAX_DOTS).map(function (e) { return h('span', { class: ['dot', 'dot-' + (e.status === 'filmed' ? 'planned' : e.status)] }); });
    if (entries.length > MAX_DOTS) dots.push(h('span', { class: 'dot-more num' }, '+' + (entries.length - MAX_DOTS)));
    return h('span', { class: 'dots', 'aria-hidden': 'true' }, dots);
  }

  function countText(ctx, n) { return ctx.number(n) + ' ' + ctx.t(n === 1 ? 'common.unit_post' : 'common.unit_posts'); }

  function monthView(ctx, panel) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var entries = ctx.plan.list();
    var rows = OPS.plan.monthView(entries, S.month);
    var now = today();
    var go = function (day) { ctx.go('#/plan?day=' + day); };
    var move = function (n, testid) {
      var d = parse(S.month + '-01');
      d.setMonth(d.getMonth() + n);
      S.month = OPS.util.localDay(d).slice(0, 7);
      redraw(ctx, '[data-testid="' + testid + '"]');
    };
    var weekdays = rows[0].map(function (c) { return h('span', null, t('create.plan_days_short.' + c.dayKey)); });
    var grid = h('div', { class: 'month-grid-wrap' },
      h('div', { class: 'month-head', 'aria-hidden': 'true' }, weekdays),
      h('ol', { class: 'month-grid', testid: 'month-grid' }, [].concat.apply([], rows).map(function (c) {
        // M11: what is on the day, by status (a planned entry is not a post yet), as the dots show it.
        var states = c.entries.map(function (e) { return t(shared().STATUS_KEYS[e.status]); })
          .filter(function (s, i, a) { return s && a.indexOf(s) === i; });
        var label = ctx.date(parse(c.date), { weekday: 'long', day: 'numeric', month: 'long' }) + ', ' + countText(ctx, c.entries.length) + (states.length ? ': ' + states.join(', ') : '');
        return h('li', null, h('button', {
          type: 'button', class: ['month-cell', !c.inMonth && 'month-out', c.date === now && 'month-today'],
          'aria-label': label, 'aria-current': c.date === now ? 'date' : null, testid: 'month-cell', dataset: { day: c.date },
          onClick: function () { go(c.date); },
        },
        h('span', { class: 'month-num num' }, ctx.date(parse(c.date), { day: 'numeric' })),
        dotsOf(ctx, c.entries),
        h('span', { class: 'month-titles', 'aria-hidden': 'true' }, c.entries.slice(0, 2).map(function (e) { return h('span', null, titleOf(ctx, e)); }))));
      })));
    var weeks = h('ol', { class: 'month-weeks', testid: 'month-weeks' }, rows.map(function (r) {
      var n = r.reduce(function (a, c) { return a + c.entries.length; }, 0);
      return h('li', null, h('button', { type: 'button', class: 'week-row', onClick: function () { go(r[0].date); } },
        h('span', null, t('plan.week_of', { DATE: ctx.date(parse(r[0].date), { day: 'numeric', month: 'short' }) })),
        h('span', { class: 'soft num' }, countText(ctx, n)),
        ui.icon('chev', 'ico-small')));
    }));
    var legend = h('ul', { class: 'month-legend' },
      h('li', null, h('span', { class: 'dot dot-planned', 'aria-hidden': 'true' }), t('plan.status_planned')),
      h('li', null, h('span', { class: 'dot dot-posted', 'aria-hidden': 'true' }), t('create.status_posted')),
      h('li', null, h('span', { class: 'dot dot-skipped', 'aria-hidden': 'true' }), t('plan.status_skipped')));
    ui.append(panel, [
      h('div', { class: 'period-nav' },
        ui.button({ variant: 'icon', icon: 'back', label: t('common.previous'), testid: 'month-prev', onClick: function () { move(-1, 'month-prev'); } }),
        h('h2', { class: 'period-title', testid: 'month-title' }, ctx.date(parse(S.month + '-01'), { month: 'long', year: 'numeric' })),
        ui.button({ variant: 'icon', icon: 'chev', label: t('common.next'), testid: 'month-next', onClick: function () { move(1, 'month-next'); } })),
      ui.card({ cls: 'month-card', body: [grid, weeks, legend] }),
    ]);
  }

  // ---------- screen ----------

  function render(root, ctx, params) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var q = params.query || {};
    var day = /^\d{4}-\d{2}-\d{2}$/.test(q.day || '') ? q.day : null;
    if (ctx.route !== S.route) {
      S.route = ctx.route;
      S.week = OPS.util.mondayOf(day ? parse(day) : new Date());
      S.month = (day || today()).slice(0, 7);
      S.scrollDay = day;
    }
    var month = params.view === 'month';
    var panel = h('div', { class: 'plan-panel', id: 'plan-panel', role: 'tabpanel', 'aria-labelledby': month ? 'tab-month' : 'tab-week' });
    ui.append(root, [
      h('div', { class: 'page-head' }, h('h1', null, t('nav.plan'))),
      ui.segmented({
        label: t('nav.plan'), value: month ? 'month' : 'week', testid: 'plan-views',
        options: [{ value: 'week', label: t('plan.view_week'), controls: 'plan-panel' }, { value: 'month', label: t('plan.view_month'), controls: 'plan-panel' }],
        onChange: function (v) { ctx.go(v === 'month' ? '#/plan/month' : '#/plan'); },
      }),
      panel,
    ]);
    if (month) monthView(ctx, panel); else weekView(ctx, panel);
    if (!month && S.scrollDay) {
      var target = S.scrollDay;
      S.scrollDay = null;
      setTimeout(function () {
        var sec = document.getElementById(idOf(target));
        if (!sec) return;
        sec.scrollIntoView({ block: 'start' });
        sec.querySelector('h3').focus({ preventScroll: true });
      }, 0);
    }
  }

  // Only what the plan reads: posts (results, picker), followers (results) and online times (slots).
  function onData(section, ctx) {
    if (section === 'media' || section === 'profile' || section === 'online') ctx.rerender();
  }

  // Mode change, account change or erase: back to this week.
  function reset() { S = { route: null, week: null, month: null, scrollDay: null }; }

  (OPS.screens = OPS.screens || {}).plan = { render: render, onData: onData, reset: reset };
})(window.OPS);

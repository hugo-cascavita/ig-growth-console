// Create (#/create, #/create/ideas, #/create/script/<id>, #/create/saved): pick, ranked ideas,
// the full script with its fill-ins, saved ideas. docs/design/SPEC.md section 7.
// The Plan screen reuses a few builders from here through OPS.screens.create.shared.
(function (OPS) {
  'use strict';

  var FORMATS = ['reel', 'carousel', 'post', 'story'];
  var FORMAT_ICONS = { reel: 'reel', carousel: 'carousel', post: 'photo', story: 'story' };
  // Content language: English first and preselected, whatever the interface language.
  var LANGS = ['en', 'es', 'both'];
  var CONTENT_DEFAULT = 'en';
  var DIFFICULTY_KEYS = { easy: 'create.difficulty_easy', medium: 'create.difficulty_medium' };
  var STATUS_KEYS = { saved: 'create.status_saved', filmed: 'create.status_filmed', posted: 'create.status_posted', planned: 'plan.status_planned', skipped: 'plan.status_skipped' };
  var PLAN_DAYS = 14;
  var MORE_IDEAS = 3;
  var PERSIST_MS = 400;
  var STAGE_SPLIT = /(\[[^\]\n]+\])/;
  var STAGE = /^\[[^\]\n]+\]$/;
  var CLAUDE_URL = 'https://claude.ai/new';

  // Session memory: idea lists per request, scripts of ideas not saved yet, the last choices.
  // tagSets: the hashtag sets of the last scripts generated, per theme, so two scripts in a row
  // never get the same five (saved or not).
  var S;
  function fresh() { return { lists: {}, scripts: {}, why: {}, choice: null, backTo: null, savedFilter: 'all', tagSets: {} }; }
  S = fresh();

  // Mode change, account change or erase: idea lists and unsaved scripts of the old one are gone.
  function reset() { S = fresh(); }
  var view = { name: null };

  // ---------- pure helpers (tests/create-plan.test.js) ----------

  function templateById(kit, id) {
    for (var i = 0; i < FORMATS.length; i++) {
      var t = OPS.ideas.templatesFor(kit, FORMATS[i]).filter(function (x) { return x.id === id; })[0];
      if (t) return { kind: FORMATS[i], template: t };
    }
    return null;
  }

  function hookById(kit, id) { return kit.hooks.filter(function (x) { return x.id === id; })[0] || null; }

  // 'templateId:hookId' or a saved id 'templateId:hookId@ISO'; 'default' means the template's own hook.
  function parseIdeaId(id) {
    var p = String(id).split('@')[0].split(':');
    return { templateId: p[0], hookId: p[1] && p[1] !== 'default' ? p[1] : null };
  }

  function lengthOf(kind, t) {
    if (kind === 'reel') return { key: 'create.length_seconds', n: t.length_seconds };
    if (kind === 'carousel') return { key: 'create.length_slides', n: t.slides.length };
    if (kind === 'post') return { key: 'create.length_one_photo', n: 1 };
    return { key: 'create.length_stories', n: t.frames.length };
  }

  // The template's own hook first, then every kit hook whose `templates` lists this template
  // (ideas.hookFits, the strict rule). Slide and frame texts are never offered as hooks, and a kit
  // hook that only repeats the own hook is left out (N1b: it would duplicate slide or frame 1).
  function hookCycle(kit, kind, template) {
    return [null].concat(OPS.ideas.hooksOf(kit, template, kind).filter(function (x) {
      return !OPS.script.repeatsOwnHook(kind, template, x);
    }).map(function (x) { return x.id; }));
  }

  // The idea's why and based-on lines. Their keys may come from a saved idea made with an older kit:
  // a line whose key the kit no longer has is left out (and the whole block when both are).
  function whyBlock(ctx, idea) {
    var h = ctx.ui.h;
    var text = function (r) { return r && typeof r.key === 'string' && ctx.i18n.has(r.key) ? ctx.t(r.key, r.vars) : ''; };
    var why = text(idea.why);
    var basedOn = text(idea.basedOn);
    if (!why && !basedOn) return null;
    return h('div', { class: 'idea-why' },
      h('p', { class: 'idea-why-label' }, ctx.t('create.label_why')),
      why ? h('p', { testid: 'idea-why' }, why) : null,
      basedOn ? h('p', { class: 'small soft' }, ctx.t('create.label_based_on') + ': ' + basedOn) : null);
  }

  // "Try another hook" is offered only when the template has at least one alternate hook.
  function canSwapHook(kit, kind, template) { return hookCycle(kit, kind, template).length > 1; }

  function nextHook(cycle, current) { return cycle[(cycle.indexOf(current) + 1) % cycle.length]; }

  function isFilled(fills, id) { return !!(fills && fills[id] != null && String(fills[id]).trim()); }

  function fillT(T, fills) {
    if (!T) return T;
    return { es: OPS.placeholders.applyFills(T.es, fills), en: OPS.placeholders.applyFills(T.en, fills) };
  }

  // A copy of the script with her fills in every text; placeholders keeps only what is still blank.
  function fillScript(s, fills) {
    var f = function (T) { return fillT(T, fills); };
    var out = Object.assign({}, s, {
      hook: f(s.hook), opening: f(s.opening), cta: f(s.cta), textOnImage: f(s.textOnImage), visual: f(s.visual), audio: f(s.audio),
      consentNote: f(s.consentNote), shotList: s.shotList.map(f),
      caption: s.caption == null ? null : OPS.placeholders.applyFills(s.caption, fills),
      placeholders: {
        known: s.placeholders.known.filter(function (p) { return !isFilled(fills, p.id); }),
        unknown: s.placeholders.unknown.filter(function (id) { return !isFilled(fills, id); }),
      },
    });
    if (s.beats) out.beats = s.beats.map(function (b) { return Object.assign({}, b, { action: f(b.action), onScreen: f(b.onScreen), voiceover: f(b.voiceover) }); });
    if (s.slides) out.slides = s.slides.map(function (x) { return Object.assign({}, x, { headline: f(x.headline), body: f(x.body), visual: f(x.visual) }); });
    if (s.frames) {
      out.frames = s.frames.map(function (x) {
        var st = x.sticker;
        return Object.assign({}, x, {
          visual: f(x.visual), text: f(x.text),
          sticker: st ? Object.assign({}, st, { text: f(st.text), options: st.options ? st.options.map(f) : st.options }) : st,
        });
      });
    }
    return out;
  }

  function placeholderIds(s) { return s.placeholders.known.map(function (p) { return p.id; }).concat(s.placeholders.unknown); }

  function remainingIds(s, fills) { return placeholderIds(s).filter(function (id) { return !isFilled(fills, id); }); }

  function nextDays(today, n) {
    var out = [];
    for (var i = 0; i < n; i++) out.push(OPS.util.addDays(today, i));
    return out;
  }

  function dayKey(day) { return OPS.util.dayKeyOf(OPS.util.parseLocalDay(day)); }

  function suggestedDay(days, bt) {
    if (!bt) return null;
    return days.filter(function (d) { return dayKey(d) === bt.dayKey; })[0] || null;
  }

  function seedOf(s) {
    var n = 0;
    for (var i = 0; i < s.length; i++) n += s.charCodeAt(i);
    return n;
  }

  function query(c, basis) {
    return 'format=' + encodeURIComponent(c.format) + '&pillar=' + encodeURIComponent(c.pillar) + '&lang=' + encodeURIComponent(c.lang) +
      (basis ? '&basis=' + encodeURIComponent(basis) : '');
  }

  // ---------- context-dependent helpers ----------

  function pillarIds(ctx) { return ctx.kit.pillars.pillars.map(function (p) { return p.id; }); }

  function defaults() { return { format: 'reel', pillar: 'surprise', lang: CONTENT_DEFAULT }; }

  // Choices: the query wins, then this session's, then the remembered ones, then the defaults.
  function choiceFrom(ctx, q) {
    var c = Object.assign(defaults(), ctx.settings.createChoice || {}, S.choice || {});
    if (FORMATS.indexOf(q.format) >= 0) c.format = q.format;
    if (q.pillar === 'surprise' || pillarIds(ctx).indexOf(q.pillar) >= 0) c.pillar = q.pillar;
    else if (q.format || q.basis) c.pillar = 'surprise';
    if (LANGS.indexOf(q.lang) >= 0) c.lang = q.lang;
    if (FORMATS.indexOf(c.format) < 0) c.format = 'reel';
    if (c.pillar !== 'surprise' && pillarIds(ctx).indexOf(c.pillar) < 0) c.pillar = 'surprise';
    if (LANGS.indexOf(c.lang) < 0) c.lang = CONTENT_DEFAULT;
    return c;
  }

  // Posted text follows the content language (English for 'both'), never the interface's;
  // filming directions, labels and notes go through ctx.pick (the interface).
  function contentT(ctx, lang, T) { return OPS.script.contentText(lang, T); }

  // N2: the one best-time rule, as Results shows it (results.shared.bestTime).
  function bestTime(ctx) { return OPS.screens.results.shared.bestTime(ctx, Date.now()); }
  function onlineFailed(ctx) { return OPS.screens.results.shared.onlineFailed(ctx); }
  // Why there is no best time ('online_failed' | 'online_thin' | null), for the best-time line.
  function noBestTimeReason(ctx) { return OPS.screens.results.shared.noBestTimeReason(ctx, Date.now()); }

  function slotText(ctx, bt) {
    if (!bt || !bt.time) return null;
    return ctx.t(bt.source === 'posts' ? 'plan.suggested_slot_posts' : 'plan.suggested_slot', { TIME: ctx.time(bt.time) });
  }

  function byNewest(a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); }

  function recentUse(ctx) {
    var ideas = ctx.saved.list();
    var byId = {};
    var out = ideas.map(function (x) { byId[x.id] = x; return { templateId: x.templateId, hookId: x.hookId, ts: Date.parse(x.createdAt) }; });
    ctx.plan.list().forEach(function (e) {
      var x = byId[e.ideaId];
      if (x) out.push({ templateId: x.templateId, hookId: x.hookId, ts: OPS.util.parseLocalDay(e.date).getTime() });
    });
    return out;
  }

  function monthPlan(ctx) {
    var month = OPS.util.localDay(new Date()).slice(0, 7);
    return ctx.plan.list().filter(function (e) { return e.date.slice(0, 7) === month; });
  }

  function researchedTags(ctx) {
    var seen = {};
    return (ctx.lists.hashtagLog || []).map(function (x) { return x.tag; }).filter(function (tag) {
      if (!tag || seen[tag]) return false;
      seen[tag] = true;
      return true;
    });
  }

  // Saved ideas' sets plus the sets generated this session for the theme, oldest first.
  function recentTagSets(ctx, pillar) {
    var saved = ctx.saved.list().filter(function (x) { return !pillar || x.pillar === pillar; }).sort(byNewest).slice(0, 5).reverse()
      .map(function (x) { return x.hashtags || []; });
    return saved.concat(S.tagSets[pillar] || []);
  }

  function rememberTagSet(pillar, tags) {
    var list = (S.tagSets[pillar] || []).concat([tags.slice()]);
    S.tagSets[pillar] = list.slice(-5);
  }

  function placeholderInfo(ctx, id) {
    var p = ctx.kit.placeholders.filter(function (x) { return x.id === id; })[0];
    return p ? { id: id, label: ctx.pick(p.label), hint: ctx.pick(p.hint) } : { id: id, label: '{{' + id + '}}', hint: '' };
  }

  // rankIdeas never gives two ideas the same hook; peersTop is the last Other clubs load (memory only).
  function generate(ctx, c, basis, seed, exclude) {
    return OPS.ideas.rankIdeas({
      format: c.format, pillar: c.pillar, lang: c.lang, kit: ctx.kit, analysis: ctx.analysis ? ctx.analysis.result : null,
      list: ctx.analysis ? ctx.analysis.list : null,
      peersTop: ctx.peersTop, researchedTags: researchedTags(ctx), recentUse: recentUse(ctx), monthPlan: monthPlan(ctx),
      basis: basis, exclude: (exclude || []).slice(), seed: seed, now: Date.now(),
    });
  }

  // No template for this format and theme: starter ideas of the same format from the other themes.
  function fallbackIdeas(ctx, c) {
    var out = [];
    pillarIds(ctx).forEach(function (p) {
      if (out.length >= 3 || p === c.pillar) return;
      out = out.concat(OPS.ideas.rankIdeas({ format: c.format, pillar: p, lang: c.lang, kit: ctx.kit, analysis: null, recentUse: [], seed: 0, now: Date.now() }).slice(0, 1));
    });
    return out;
  }

  function basisOf(ctx, id) {
    var m = id && ctx.analysis ? ctx.analysis.list.filter(function (x) { return x.id === id; })[0] : null;
    return m ? { caption: m.caption, rate: OPS.analysis.rate(m), ts: m.ts } : null;
  }

  // ---------- script records (what she is working on) ----------

  function savedMatch(ctx, ideaId, lang) {
    return ctx.saved.list().filter(function (x) { return x.id.split('@')[0] === ideaId && x.lang === lang; })[0] || null;
  }

  function recordFromSaved(saved) {
    return {
      savedId: saved.id, templateId: saved.templateId, hookId: saved.hookId, lang: saved.lang,
      fills: Object.assign({}, saved.fills), hashtags: saved.hashtags ? saved.hashtags.slice() : null, caption: saved.caption, why: saved.why,
    };
  }

  function scriptRecord(ctx, id, lang) {
    var saved = ctx.saved.get(id);
    var key = saved ? id : id + '|' + lang;
    if (S.scripts[key]) return S.scripts[key];
    var rec;
    if (saved) {
      rec = recordFromSaved(saved);
    } else {
      var match = savedMatch(ctx, id, lang);
      var p = parseIdeaId(id);
      rec = match ? recordFromSaved(match)
        : { savedId: null, templateId: p.templateId, hookId: p.hookId, lang: lang, fills: {}, hashtags: null, caption: null, why: S.why[id] || null };
    }
    if (!templateById(ctx.kit, rec.templateId)) return null;
    S.scripts[key] = rec;
    return rec;
  }

  function scriptHref(rec, ideaId) {
    return rec.savedId ? '#/create/script/' + encodeURIComponent(rec.savedId)
      : '#/create/script/' + encodeURIComponent(ideaId) + '?lang=' + encodeURIComponent(rec.lang);
  }

  // Hashtags and caption are fixed the first time so the script does not change under her.
  function assemble(ctx, rec) {
    var found = templateById(ctx.kit, rec.templateId);
    var list = ctx.analysis ? ctx.analysis.list : [];
    var s = OPS.script.assembleScript({
      kind: found.kind, template: found.template, hook: rec.hookId ? hookById(ctx.kit, rec.hookId) : null, lang: rec.lang, kit: ctx.kit,
      ctx: { bestTime: bestTime(ctx), onlineFailed: onlineFailed(ctx), onlineThin: noBestTimeReason(ctx) === 'online_thin', ownTagRanking: OPS.analysis.ownHashtagStats(list), recentTagSets: recentTagSets(ctx, found.template.pillar), seed: seedOf(rec.templateId) },
    });
    if (rec.hashtags) s.hashtags = rec.hashtags.slice();
    else {
      rec.hashtags = s.hashtags.slice();
      if (rec.hashtags.length) rememberTagSet(found.template.pillar, rec.hashtags);
    }
    if (rec.caption != null) s.caption = rec.caption; else rec.caption = s.caption;
    return s;
  }

  function isSaved(ctx, rec) { return !!(rec.savedId && ctx.saved.get(rec.savedId)); }

  function saveRecord(ctx, rec) {
    var found = templateById(ctx.kit, rec.templateId);
    var s = assemble(ctx, rec);
    var idea = {
      id: rec.templateId + ':' + (rec.hookId || 'default'), format: found.kind, pillar: found.template.pillar, templateKind: found.kind,
      templateId: rec.templateId, hookId: rec.hookId, why: rec.why,
    };
    var saved = OPS.plan.createSavedIdea({ idea: idea, script: s, kitVersion: ctx.kit.version, now: Date.now() });
    saved.fills = Object.assign({}, rec.fills);
    ctx.saved.put(saved);
    rec.savedId = saved.id;
    return saved;
  }

  function persist(ctx, rec) {
    var saved = rec.savedId ? ctx.saved.get(rec.savedId) : null;
    if (saved) ctx.saved.put(Object.assign({}, saved, { fills: Object.assign({}, rec.fills), hookId: rec.hookId, caption: rec.caption }));
  }

  // The hook line of a saved idea (or record) in its post language, with her fills.
  function ideaTitle(ctx, rec) {
    var found = rec && templateById(ctx.kit, rec.templateId);
    if (!found) return '';
    var hook = rec.hookId ? hookById(ctx.kit, rec.hookId) : null;
    var T = hook ? hook.text : OPS.script.defaultHook(found.kind, found.template);
    return OPS.placeholders.applyFills(contentT(ctx, rec.lang, T), rec.fills);
  }

  // ---------- small builders (also used by Plan) ----------

  // Text with remaining {{NAME}} shown as a non-interactive label chip (lists, plan entries).
  function staticRich(ctx, text) {
    return OPS.placeholders.segments(text).map(function (seg) {
      return seg.t === 'ph' ? ctx.ui.h('span', { class: 'ph ph-static' }, placeholderInfo(ctx, seg.id).label) : seg.v;
    });
  }

  function metaChip(ctx, text, icon) {
    return ctx.ui.h('span', { class: 'meta-chip' }, icon ? ctx.ui.icon(icon, 'ico-small') : null, text);
  }

  function statusChip(ctx, status) {
    var h = ctx.ui.h;
    return h('span', { class: ['status-chip', 'status-' + status] },
      status === 'posted' ? ctx.ui.icon('check', 'ico-small') : null, ctx.t(STATUS_KEYS[status]));
  }

  // Radio rows with roving focus and arrow keys. o: {label | labelledby, items: [{value, content, testid}], value, onChange, cls}
  function radioList(ctx, o) {
    var h = ctx.ui.h;
    var current = o.value;
    var group = h('div', { class: ['radio-list', o.cls], role: 'radiogroup', 'aria-labelledby': o.labelledby || null, 'aria-label': o.label || null, testid: o.testid });
    var rows = o.items.map(function (it) {
      var row = h('div', {
        class: 'radio-card', role: 'radio', 'aria-checked': String(it.value === current), tabindex: '-1', testid: it.testid, dataset: { value: String(it.value) },
      }, h('span', { class: 'rb', 'aria-hidden': 'true' }), h('span', { class: 'radio-card-body' }, it.content));
      row.addEventListener('click', function () { select(row, it); });
      row.addEventListener('keydown', function (e) {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.preventDefault();
        select(row, it);
      });
      return row;
    });
    function select(row, it) {
      current = it.value;
      rows.forEach(function (r) {
        r.setAttribute('aria-checked', String(r === row));
        r.setAttribute('tabindex', r === row ? '0' : '-1');
      });
      if (o.onChange) o.onChange(it.value);
    }
    group.addEventListener('keydown', function (e) {
      var step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      var i = rows.indexOf(document.activeElement);
      if (!step || i < 0) return;
      e.preventDefault();
      var j = (i + step + rows.length) % rows.length;
      rows[j].focus();
      select(rows[j], o.items[j]);
    });
    var on = rows.filter(function (r) { return r.getAttribute('aria-checked') === 'true'; })[0] || rows[0];
    if (on) on.setAttribute('tabindex', '0');
    return ctx.ui.append(group, rows);
  }

  function focusSoon(selector) {
    setTimeout(function () {
      var el = document.querySelector(selector);
      if (el) el.focus();
    }, 0);
  }

  // opener: the button that copied; focus goes back to it when the sheet closes (M9).
  function copyFailed(ctx, text, opener) {
    var ui = ctx.ui;
    var ta = ui.h('textarea', { class: 'input copy-fallback', readonly: true, rows: '8', 'aria-label': ctx.t('create.btn_copy_script') });
    ta.value = text;
    ui.dialog({ title: ctx.t('errors.title'), testid: 'copy-failed', body: [ui.h('p', { role: 'alert' }, ctx.t('errors.copy_failed')), ta], initialFocus: ta, returnFocus: opener || null });
    ta.select();
  }

  // The copy fallback moves focus to a hidden text box: the button that had focus is kept first.
  function copyNow(ctx, text, toastKey) {
    var opener = document.activeElement;
    return ctx.ui.copyText(text).then(function (ok) {
      if (ok) ctx.toast(ctx.t(toastKey || 'app.toast_copied'));
      else copyFailed(ctx, text, opener);
      return ok;
    });
  }

  // A plan entry for a saved idea, with the snapshot that keeps its title and script link (B4).
  function planEntryFor(ctx, saved, o) {
    return OPS.plan.createEntry({
      now: Date.now(), date: o.date, time: o.time || null, ideaId: saved.id, templateId: saved.templateId, hookId: saved.hookId,
      title: ideaTitle(ctx, saved) || null, lang: saved.lang, format: saved.format, pillar: saved.pillar, existing: ctx.plan.list(),
    });
  }

  // "This idea is already in your plan for DATE" (the next such day, else the latest), or null.
  function alreadyPlannedNote(ctx, saved) {
    var today = OPS.util.localDay(new Date());
    var days = OPS.plan.entriesOfIdea(ctx.plan.list(), saved.id).filter(function (e) { return e.status !== 'skipped'; })
      .map(function (e) { return e.date; }).sort();
    if (!days.length) return null;
    var day = days.filter(function (d) { return d >= today; })[0] || days[days.length - 1];
    return ctx.t('create.already_in_plan_note', { DATE: ctx.date(OPS.util.parseLocalDay(day), { weekday: 'long', day: 'numeric', month: 'long' }) });
  }

  // Removing a saved idea the plan uses asks first (the plan keeps its title). -> Promise<boolean>
  function confirmRemoveIdea(ctx, saved) {
    if (!OPS.plan.entriesOfIdea(ctx.plan.list(), saved.id).length) return Promise.resolve(true);
    return ctx.ui.confirm({
      title: ctx.t('create.btn_remove'), text: ctx.t('create.remove_idea_in_plan_confirm'), confirmLabel: ctx.t('create.btn_remove'), danger: true, testid: 'remove-idea-confirm',
    });
  }

  // "Agregar al plan": the next 14 days, her best day preselected and marked. The idea must be saved.
  function planSheet(ctx, saved, o) {
    o = o || {};
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var bt = bestTime(ctx);
    var today = OPS.util.localDay(new Date());
    var days = nextDays(today, PLAN_DAYS);
    var sug = suggestedDay(days, bt);
    var chosen = sug || today;
    var slot = slotText(ctx, bt);
    var list = radioList(ctx, {
      label: t('create.plan_choose_day'), value: chosen, cls: 'day-list', testid: 'plan-days',
      items: days.map(function (d) {
        return {
          value: d, testid: 'plan-day',
          content: [
            h('span', { class: 'day-name' }, t('create.plan_days.' + dayKey(d)), d === today ? h('span', { class: 'soft' }, ' · ' + t('common.today')) : null),
            h('span', { class: 'soft num' }, ctx.date(OPS.util.parseLocalDay(d), { day: 'numeric', month: 'short' })),
            d === sug && slot ? h('span', { class: 'meta-chip slot-chip' }, ui.icon('clock', 'ico-small'), slot) : null,
          ],
        };
      }),
      onChange: function (d) { chosen = d; },
    });
    var time = h('input', { class: 'input', type: 'time', value: bt && bt.time ? bt.time : '', testid: 'plan-time' });
    var d;
    var save = ui.button({
      label: t('common.save'), variant: 'primary', testid: 'plan-save',
      onClick: function () {
        var entry = planEntryFor(ctx, saved, { date: chosen, time: time.value });
        ctx.plan.put(entry);
        d.close();
        ctx.toast(t('app.toast_added_to_plan'), {
          actionLabel: t('app.toast_undo'),
          onAction: function () { ctx.plan.remove(entry.id); if (o.onChange) o.onChange(); },
        });
        if (o.onChange) o.onChange();
      },
    });
    var again = alreadyPlannedNote(ctx, saved);
    d = ui.dialog({
      title: t('create.plan_choose_day'), testid: 'plan-sheet',
      body: [
        h('p', { class: 'soft' }, staticRich(ctx, ideaTitle(ctx, saved))),
        again ? note(ctx, again) : null,
        list, ui.field({ label: t('posts.col_hour'), control: time }),
      ],
      actions: [ui.button({ label: t('common.cancel'), onClick: function () { d.close(); } }), save],
    });
  }

  // ---------- step 1: pick ----------

  // The three pickers and "Give me ideas": step 1 on its own, and the left column of step 2 from
  // 1100 px (SPEC 7.5). c: the choice the pickers start from (changed in place).
  function pickerSections(ctx, c) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var themeHelp = h('p', { class: 'field-help', 'aria-live': 'polite', testid: 'theme-help' }, t('create.themes.' + c.pillar + '.help'));
    return [
      h('section', { class: 'stack', 'aria-labelledby': 'create-format-h' },
        h('h2', { id: 'create-format-h' }, t('create.step_format')),
        radioList(ctx, {
          labelledby: 'create-format-h', value: c.format, cls: 'format-list', testid: 'format-picker',
          items: FORMATS.map(function (f) {
            return {
              value: f, testid: 'format-' + f,
              content: [ui.icon(FORMAT_ICONS[f], 'format-icon'), h('span', { class: 'radio-text' },
                h('b', null, t('create.formats.' + f + '.label')), h('span', { class: 'small soft' }, t('create.formats.' + f + '.help')))],
            };
          }),
          onChange: function (f) { c.format = f; },
        })),
      h('section', { class: 'stack', 'aria-labelledby': 'create-theme-h' },
        h('h2', { id: 'create-theme-h' }, t('create.step_theme')),
        ui.chips({
          label: t('create.step_theme'), value: c.pillar, testid: 'theme-picker',
          options: [{ value: 'surprise', label: t('create.themes.surprise.label'), icon: 'sparkle' }].concat(pillarIds(ctx).map(function (p) {
            return { value: p, label: t('create.themes.' + p + '.label') };
          })),
          onChange: function (p) { c.pillar = p; themeHelp.textContent = t('create.themes.' + p + '.help'); },
        }),
        themeHelp),
      h('section', { class: 'stack', 'aria-labelledby': 'create-lang-h' },
        h('h2', { id: 'create-lang-h' }, t('create.step_language')),
        h('p', { class: 'field-help' }, t('create.step_language_help')),
        ui.chips({
          label: t('create.step_language'), value: c.lang, testid: 'lang-picker',
          options: LANGS.map(function (l) { return { value: l, label: t('create.language_' + l) }; }),
          onChange: function (l) { c.lang = l; },
        })),
      h('div', { class: 'sticky-bar' }, ui.button({
        label: t('create.btn_get_ideas'), variant: 'primary', block: true, testid: 'get-ideas',
        onClick: function () {
          S.choice = c;
          ctx.setSetting('createChoice', c);
          ctx.go('#/create/ideas?' + query(c));
        },
      })),
    ];
  }

  function renderPick(root, ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var savedN = ctx.saved.list().length;
    view = { name: 'pick' };
    root.classList.add('create-step');
    ui.append(root, [
      h('div', { class: 'page-head' },
        h('h1', null, t('create.title')),
        h('p', { class: 'page-sub' }, t('create.subtitle')),
        h('a', { href: '#/create/saved', class: 'quiet-link saved-link', testid: 'saved-link' },
          t('create.saved_title') + (savedN ? ' (' + ctx.number(savedN) + ')' : ''), ui.icon('chev', 'ico-small'))),
    ].concat(pickerSections(ctx, choiceFrom(ctx, {}))));
  }

  // ---------- step 2: ideas ----------

  function requestChips(ctx, c) {
    return ctx.ui.h('div', { class: 'row', testid: 'request-chips' },
      metaChip(ctx, ctx.t('create.formats.' + c.format + '.label'), FORMAT_ICONS[c.format]),
      metaChip(ctx, ctx.t('create.themes.' + c.pillar + '.label')),
      metaChip(ctx, ctx.t('create.language_' + c.lang)));
  }

  function note(ctx, text, kind) {
    var h = ctx.ui.h;
    return h('div', { class: ['create-note', kind && 'create-note-' + kind] }, ctx.ui.icon(kind === 'warn' ? 'alert' : 'info'), h('p', null, text));
  }

  function saveToggle(ctx, rec, o) {
    var ui = ctx.ui;
    var btn = ui.button({ label: '', icon: 'bookmark', variant: o.variant || 'secondary', block: o.block, cls: o.cls, testid: o.testid, onClick: function () { toggle(); } });
    function paint() {
      var on = isSaved(ctx, rec);
      btn.setAttribute('aria-pressed', String(on));
      btn.querySelector('.btn-label').textContent = ctx.t(on ? 'create.btn_idea_saved' : 'create.btn_save_idea');
      btn.replaceChild(ui.icon(on ? 'check' : 'bookmark'), btn.querySelector('svg'));
    }
    function toggle() {
      if (!isSaved(ctx, rec)) {
        saveRecord(ctx, rec);
        paint();
        ctx.toast(ctx.t('app.toast_saved'));
        return;
      }
      var removed = ctx.saved.get(rec.savedId);
      confirmRemoveIdea(ctx, removed).then(function (yes) {
        if (!yes || !isSaved(ctx, rec)) return;
        ctx.saved.remove(rec.savedId);
        rec.savedId = null;
        paint();
        ctx.toast(ctx.t('app.toast_removed'), {
          actionLabel: ctx.t('app.toast_undo'),
          onAction: function () { ctx.saved.put(removed); rec.savedId = removed.id; paint(); },
        });
      });
    }
    paint();
    btn.paint = paint;
    return btn;
  }

  function ideaCard(ctx, idea, rank, c) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var found = templateById(ctx.kit, idea.templateId);
    var tpl = found.template;
    S.why[idea.id] = idea.why;
    var rec = scriptRecord(ctx, idea.id, c.lang);
    var len = lengthOf(found.kind, tpl);
    var hid = 'idea-h-' + rank;
    return h('li', null, h('article', { class: 'card idea-card', testid: 'idea-card', 'aria-labelledby': hid },
      h('div', { class: 'idea-top' },
        h('span', { class: 'idea-rank', 'aria-hidden': 'true' }, String(rank)),
        h('div', { class: 'idea-head' },
          h('h3', { id: hid, tabindex: '-1' }, h('q', null, staticRich(ctx, ideaTitle(ctx, rec)))),
          h('p', { class: 'small soft' }, ctx.pick(tpl.name)))),
      h('div', { class: 'row' },
        metaChip(ctx, t('create.formats.' + found.kind + '.label')),
        metaChip(ctx, t('create.themes.' + tpl.pillar + '.label')),
        metaChip(ctx, t(len.key, { N: len.n })),
        tpl.difficulty && DIFFICULTY_KEYS[tpl.difficulty] ? metaChip(ctx, t(DIFFICULTY_KEYS[tpl.difficulty])) : null),
      whyBlock(ctx, idea),
      h('div', { class: 'idea-actions' },
        ui.linkButton({ href: scriptHref(rec, idea.id), label: t('create.btn_full_script'), variant: 'primary', block: true, testid: 'open-script' }),
        saveToggle(ctx, rec, { block: true, testid: 'save-idea' }))));
  }

  function renderIdeas(root, ctx, c, basisId) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var key = query(c, basisId);
    var waiting = ctx.mode !== 'none' && !ctx.analysis && ctx.section('media').status !== 'error';
    S.choice = c;
    S.backTo = '#/create/ideas?' + key;
    view = { name: 'ideas', waiting: waiting };
    root.classList.add('create-step');
    var st = waiting ? null : S.lists[key];
    if (!waiting && !st) {
      var basis = basisOf(ctx, basisId);
      var first = generate(ctx, c, basis, 0, []);
      st = S.lists[key] = first.length ? { seed: 0, ideas: first, basis: basis, fallback: false, done: false }
        : { seed: 0, ideas: fallbackIdeas(ctx, c), basis: null, fallback: true, done: true };
    }
    var head = h('div', { class: 'page-head' },
      h('a', { href: '#/create', class: 'quiet-link back-link', testid: 'ideas-back' }, ui.icon('back', 'ico-small'), t('create.btn_back')),
      h('h1', null, t('create.ideas_title')),
      st ? h('p', { class: 'page-sub', testid: 'ideas-count' }, t('create.ideas_count', { N: st.ideas.length })) : null,
      requestChips(ctx, c));
    // From 1100 px the pickers sit in a left column beside the ideas (SPEC 7.5); hidden below.
    var layout = function (content) {
      return h('div', { class: 'ideas-layout' },
        h('div', { class: 'desktop-only create-picker', testid: 'ideas-picker' }, pickerSections(ctx, Object.assign({}, c))),
        h('div', { class: 'ideas-main' }, content));
    };
    if (waiting) {
      ui.append(root, [head, layout([note(ctx, t('create.honest_note')),
        ui.card({ body: [ui.loadingBlock({ text: t('app.loading_ideas'), lines: 6 })] })])]);
      return;
    }
    var more = st.done ? null : ui.button({
      label: t('create.btn_more_ideas'), variant: 'secondary', block: true, testid: 'more-ideas',
      onClick: function () {
        var before = st.ideas.length;
        var next = generate(ctx, c, st.basis, st.seed + 1, st.ideas.map(function (x) { return x.id; })).slice(0, MORE_IDEAS);
        st.seed += 1;
        if (next.length) st.ideas = st.ideas.concat(next); else st.done = true;
        ctx.rerender();
        focusSoon(next.length ? '#idea-h-' + (before + 1) : '#idea-h-' + before);
      },
    });
    ui.append(root, [
      head,
      layout([
        note(ctx, t('create.honest_note')),
        st.fallback ? note(ctx, t('create.no_templates_for_choice'), 'warn') : null,
        h('ol', { class: 'idea-list', testid: 'idea-list' }, st.ideas.map(function (idea, i) { return ideaCard(ctx, idea, i + 1, c); })),
        h('div', { class: 'stack idea-more' }, more,
          ui.button({
            label: t('create.btn_start_over'), variant: 'quiet', testid: 'start-over',
            onClick: function () {
              S.choice = defaults(ctx);
              ctx.setSetting('createChoice', null);
              ctx.go('#/create');
            },
          })),
      ]),
    ]);
  }

  // ---------- step 3: script ----------

  function paintChip(v, b, id) {
    var info = placeholderInfo(v.ctx, id);
    var val = isFilled(v.rec.fills, id) ? String(v.rec.fills[id]).trim() : '';
    b.firstChild.textContent = val || info.label;
    b.classList.toggle('ph-filled', !!val);
    b.setAttribute('aria-label', val ? info.label + ': ' + val : info.label + (info.hint ? ', ' + info.hint : ''));
  }

  function phChip(v, id) {
    var b = v.ctx.ui.h('button', { type: 'button', class: 'ph', dataset: { ph: id }, testid: 'ph-chip' }, v.ctx.ui.h('span', { class: 'ph-text' }));
    b.addEventListener('click', function () { fillSheet(v, id); });
    (v.chips[id] = v.chips[id] || []).push(b);
    paintChip(v, b, id);
    return b;
  }

  // Placeholders become chips; [stage directions] are set apart.
  function rich(v, text) {
    var h = v.ctx.ui.h;
    return OPS.placeholders.segments(text).map(function (seg) {
      if (seg.t === 'ph') return phChip(v, seg.id);
      return seg.v.split(STAGE_SPLIT).filter(Boolean).map(function (part) { return STAGE.test(part) ? h('span', { class: 'stage' }, part) : part; });
    });
  }

  function post(v, T) { return contentT(v.ctx, v.rec.lang, T); }

  function setFill(v, id, value, source) {
    v.rec.fills[id] = value;
    (v.chips[id] || []).forEach(function (b) { paintChip(v, b, id); });
    if (v.inputs[id] && v.inputs[id] !== source) v.inputs[id].value = value;
    markEmpty(v, id);
    paintBanner(v);
    // M11: the hook (the h1) can hold this fill-in; the tab title follows it.
    v.ctx.retitle();
    clearTimeout(v.persistTimer);
    v.persistTimer = setTimeout(function () { persist(v.ctx, v.rec); }, PERSIST_MS);
  }

  // An empty fill-in field is left off the printout (M11); the script shows the blank as [label].
  function markEmpty(v, id) {
    if (v.fields[id]) v.fields[id].classList.toggle('fill-empty', !isFilled(v.rec.fills, id));
  }

  function fillSheet(v, id) {
    var ctx = v.ctx;
    var ui = ctx.ui;
    var h = ui.h;
    var info = placeholderInfo(ctx, id);
    var before = v.rec.fills[id] || '';
    var keep = false;
    var d;
    var helpId = 'fill-sheet-help';
    var input = h('input', { class: 'input', type: 'text', value: before, autocomplete: 'off', 'aria-label': info.label, 'aria-describedby': info.hint ? helpId : null, testid: 'fill-sheet-input' });
    var done = function () { keep = true; d.close(); };
    input.addEventListener('input', function () { setFill(v, id, input.value, null); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); done(); } });
    d = ui.dialog({
      title: info.label, testid: 'fill-sheet',
      body: [info.hint ? h('p', { class: 'field-help', id: helpId }, info.hint) : null, input],
      actions: [ui.button({ label: ctx.t('common.cancel'), onClick: function () { d.close(); } }), ui.button({ label: ctx.t('common.save'), variant: 'primary', onClick: done })],
      initialFocus: input,
      onClose: function () { if (!keep) setFill(v, id, before, null); },
    });
  }

  function paintBanner(v) {
    var ctx = v.ctx;
    var ui = ctx.ui;
    var n = remainingIds(v.script, v.rec.fills).length;
    var text = n === 1 ? ctx.t('create.placeholder_count_one') : n ? ctx.t('create.placeholder_count', { N: n }) : ctx.t('create.placeholder_none');
    ui.clear(v.banner);
    v.banner.className = 'fill-banner ' + (n ? 'fill-banner-warn' : 'fill-banner-ok');
    ui.append(v.banner, [ui.icon(n ? 'alert' : 'check'), ui.h('div', { class: 'fill-banner-body' },
      ui.h('p', { testid: 'fill-count' }, text),
      n ? ui.button({ label: ctx.t('create.sec_fill_in'), variant: 'quiet', cls: 'no-print', onClick: function () { scrollToFill(v, remainingIds(v.script, v.rec.fills)[0]); } }) : null)]);
  }

  function scrollToFill(v, id) {
    if (!v.fillCard) return;
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    v.fillCard.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    var input = v.inputs[id];
    if (input) input.focus({ preventScroll: true });
  }

  function filled(v) { return fillScript(v.script, v.rec.fills); }

  // Copying or sharing text that still has a blank always asks first.
  function guarded(v, text, run) {
    var ids = OPS.placeholders.list(text);
    if (!ids.length) { run(); return; }
    var ctx = v.ctx;
    var ui = ctx.ui;
    var h = ui.h;
    var d;
    var n = ids.length;
    var first = ui.button({ label: ctx.t('create.fill_first'), variant: 'primary', block: true, testid: 'fill-first', onClick: function () { d.close(); scrollToFill(v, ids[0]); } });
    var anyway = ui.button({ label: ctx.t('create.copy_anyway'), variant: 'secondary', block: true, testid: 'copy-anyway', onClick: function () { d.close(); run(); } });
    d = ui.dialog({
      title: ctx.t('create.sec_fill_in'), confirm: true, testid: 'copy-warning',
      body: [
        h('p', null, ctx.t('create.placeholder_warning')),
        h('p', { class: 'fill-count-line' }, n === 1 ? ctx.t('create.placeholder_count_one') : ctx.t('create.placeholder_count', { N: n })),
        h('ul', { class: 'warn-list' }, ids.map(function (id) {
          var info = placeholderInfo(ctx, id);
          return h('li', null, h('span', { class: 'ph ph-static' }, info.label), info.hint ? h('span', { class: 'small soft' }, info.hint) : null);
        })),
      ],
      actions: [first, anyway], initialFocus: first,
    });
  }

  function copyScript(v) {
    var text = OPS.script.toText(filled(v), v.ctx.i18n);
    guarded(v, text, function () { copyNow(v.ctx, text); });
  }

  function copyCaption(v) {
    var text = filled(v).caption;
    guarded(v, text, function () { copyNow(v.ctx, text); });
  }

  function copyHashtags(v) { copyNow(v.ctx, v.script.hashtags.join(' ')); }

  function shareScript(v) {
    var ctx = v.ctx;
    var f = filled(v);
    var text = f.caption != null ? OPS.script.fullCaption(f) : OPS.script.toText(f, ctx.i18n);
    guarded(v, text, function () {
      var opener = document.activeElement;
      ctx.ui.share({ title: ctx.pick(f.templateName), text: text }).then(function (r) {
        if (r === 'copied') ctx.toast(ctx.t('app.toast_copied'));
        else if (r === 'failed') copyFailed(ctx, text, opener);
      });
    });
  }

  function writeWithClaude(v) {
    var ctx = v.ctx;
    var brief = OPS.brief.buildClaudeBrief({
      lang: v.rec.lang, idea: { pillar: v.script.pillar }, script: filled(v), kit: ctx.kit,
      // D6: her best posts by saves and shares (as Posts ranks them), not "pulling people in".
      topPosts: ctx.analysis ? OPS.analysis.topByRate(ctx.analysis.list, { now: Date.now(), followers: (ctx.data('profile') || {}).followers_count, n: 3 }) : [],
      i18n: ctx.i18n,
    });
    copyNow(ctx, brief, 'create.claude_copied').then(function (ok) { if (ok && v.claudeAfter) v.claudeAfter.hidden = false; });
  }

  function addToPlan(v) {
    var ctx = v.ctx;
    var saved = isSaved(ctx, v.rec) ? ctx.saved.get(v.rec.savedId) : saveRecord(ctx, v.rec);
    if (v.saveBtn) v.saveBtn.paint();
    planSheet(ctx, saved, {});
  }

  function swapHook(v) {
    var ctx = v.ctx;
    var found = templateById(ctx.kit, v.rec.templateId);
    var prev = { hookId: v.rec.hookId, caption: v.rec.caption };
    v.rec.hookId = nextHook(hookCycle(ctx.kit, found.kind, found.template), v.rec.hookId);
    v.rec.caption = null;
    assemble(ctx, v.rec);
    persist(ctx, v.rec);
    ctx.rerender();
    focusSoon('[data-testid="swap-hook"]');
    ctx.toast(ctx.t('create.hook_swapped'), {
      actionLabel: ctx.t('app.toast_undo'),
      onAction: function () {
        v.rec.hookId = prev.hookId;
        v.rec.caption = prev.caption;
        persist(ctx, v.rec);
        ctx.rerender();
        focusSoon('[data-testid="swap-hook"]');
      },
    });
  }

  function block(v, key, body, action) {
    return v.ctx.ui.card({ title: v.ctx.t(key), headId: 'sc-' + key.replace(/\W/g, '-'), action: action || null, body: body, cls: 'script-block' });
  }

  function copyIcon(v, labelKey, fn) {
    return v.ctx.ui.button({ variant: 'icon', icon: 'copy', label: v.ctx.t(labelKey), cls: 'no-print', onClick: function () { fn(v); } });
  }

  function band(v, T) {
    var text = post(v, T);
    if (!text) return null;
    return v.ctx.ui.h('p', { class: 'band' }, v.ctx.ui.srOnly(v.ctx.t('create.sec_onscreen') + ': '), rich(v, text));
  }

  function beatsBlock(v) {
    var ctx = v.ctx;
    var ui = ctx.ui;
    var h = ui.h;
    var s = v.script;
    var total = s.length.n || s.beats[s.beats.length - 1].end;
    var bar = h('div', { class: 'tl-bar', 'aria-hidden': 'true' }, s.beats.map(function (b) {
      var seg = h('span', { class: 'tl-seg' });
      seg.style.width = ((b.end - b.start) / total * 100) + '%';
      return seg;
    }));
    return block(v, 'create.sec_beats', [bar, h('ol', { class: 'beats', testid: 'beats' }, s.beats.map(function (b) {
      return h('li', { class: 'beat' },
        h('div', { class: 'beat-time' }, h('span', { class: 'time-pill num' }, ctx.t('create.beat_time', { START: b.start, END: b.end })), h('span', { class: 'beat-rail', 'aria-hidden': 'true' })),
        h('div', { class: 'beat-body' },
          band(v, b.onScreen),
          h('p', { class: 'beat-action' }, rich(v, ctx.pick(b.action))),
          b.voiceover ? h('p', { class: 'voiceover' }, ui.icon('mic'), h('span', null, h('span', { class: 'vo-label' }, ctx.t('create.sec_voiceover') + ': '), rich(v, post(v, b.voiceover)))) : null));
    }))]);
  }

  // A kit hook that does not replace slide or frame 1 (script.opening): its own row above it.
  function openingRow(v) {
    var ctx = v.ctx;
    var h = ctx.ui.h;
    if (!v.script.opening) return [];
    return [h('li', { class: 'frame frame-opening', testid: 'opening-line' },
      h('div', { class: 'beat-time' }, h('span', { class: 'time-pill' }, ctx.t('create.sec_hook'))),
      h('div', { class: 'beat-body' }, band(v, v.script.opening)))];
  }

  function slidesBlock(v) {
    var ctx = v.ctx;
    var h = ctx.ui.h;
    return block(v, 'create.sec_slides', [h('ol', { class: 'frames', testid: 'slides' }, openingRow(v).concat(v.script.slides.map(function (x) {
      return h('li', { class: 'frame' },
        h('div', { class: 'beat-time' }, h('span', { class: 'time-pill' }, ctx.t('create.slide_label', { N: x.n }))),
        h('div', { class: 'beat-body' },
          band(v, x.headline),
          post(v, x.body) ? h('p', null, rich(v, post(v, x.body))) : null,
          h('p', { class: 'visual-note' }, ctx.ui.icon('photo', 'ico-small'), h('span', null, rich(v, ctx.pick(x.visual))))));
    })))]);
  }

  function postBlock(v) {
    var ctx = v.ctx;
    var h = ctx.ui.h;
    var s = v.script;
    return block(v, 'create.sec_visual', [
      h('p', { class: 'visual-note' }, ctx.ui.icon('photo', 'ico-small'), h('span', null, rich(v, ctx.pick(s.visual)))),
      s.textOnImage ? h('div', { class: 'stack on-image' }, h('h3', null, ctx.t('create.sec_onscreen')), band(v, s.textOnImage)) : null,
    ]);
  }

  function stickerBlock(v, st) {
    var ctx = v.ctx;
    var ui = ctx.ui;
    var h = ui.h;
    if (!st || st.type === 'none') return null;
    var quiz = st.type === 'quiz' && st.answer;
    return h('div', { class: 'sticker', testid: 'sticker' },
      metaChip(ctx, ctx.t('create.sec_sticker', { TYPE: { key: 'create.sticker_types.' + st.type } })),
      st.text ? h('p', null, rich(v, post(v, st.text))) : null,
      st.options ? h('ol', { class: 'sticker-options' }, st.options.map(function (opt, i) {
        var right = quiz && i + 1 === st.answer;
        return h('li', { class: ['sticker-option', right && 'sticker-correct'] }, right ? ui.icon('check', 'ico-small') : null, rich(v, post(v, opt)));
      })) : null,
      quiz ? h('p', { class: 'small', testid: 'quiz-answer' }, ctx.t('create.sticker_answer', { N: st.answer })) : null);
  }

  function storiesBlock(v) {
    var ctx = v.ctx;
    var h = ctx.ui.h;
    return block(v, 'create.sec_stories', [h('ol', { class: 'frames', testid: 'stories' }, openingRow(v).concat(v.script.frames.map(function (f) {
      return h('li', { class: 'frame' },
        h('div', { class: 'beat-time' }, h('span', { class: 'time-pill' }, ctx.t('create.story_label', { N: f.n }))),
        h('div', { class: 'beat-body' },
          band(v, f.text),
          h('p', { class: 'visual-note' }, ctx.ui.icon('photo', 'ico-small'), h('span', null, rich(v, ctx.pick(f.visual)))),
          stickerBlock(v, f.sticker)));
    })))]);
  }

  function bestTimeBody(v) {
    var ctx = v.ctx;
    var ui = ctx.ui;
    var bt = bestTime(ctx);
    return [
      ui.h('p', { class: 'best-time', testid: 'best-time' }, ui.icon('clock'), ui.h('b', null, OPS.script.bestTimeText(bt, ctx.i18n, null, bt ? null : noBestTimeReason(ctx)))),
      ui.button({ label: ctx.t('create.btn_add_to_plan'), icon: 'plan', variant: 'secondary', cls: 'no-print', testid: 'add-to-plan', onClick: function () { addToPlan(v); } }),
    ];
  }

  function fillBlock(v) {
    var ctx = v.ctx;
    var ui = ctx.ui;
    var ids = placeholderIds(v.script);
    if (!ids.length) return null;
    v.fillCard = block(v, 'create.sec_fill_in', [
      ui.h('p', { class: 'field-help' }, ctx.t('create.placeholder_warning')),
      ui.h('div', { class: 'fill-list' }, ids.map(function (id) {
        var info = placeholderInfo(ctx, id);
        var input = ui.h('input', { class: 'input', type: 'text', value: v.rec.fills[id] || '', autocomplete: 'off', testid: 'fill-' + id });
        input.addEventListener('input', function () { setFill(v, id, input.value, input); });
        v.inputs[id] = input;
        v.fields[id] = ui.field({ label: info.label, control: input, help: info.hint || null });
        markEmpty(v, id);
        return v.fields[id];
      })),
    ]);
    v.fillCard.classList.add('fill-card');
    v.fillCard.setAttribute('data-testid', 'fill-card');
    return v.fillCard;
  }

  function moreSheet(v) {
    var ctx = v.ctx;
    var ui = ctx.ui;
    var d;
    var item = function (key, icon, fn) {
      return ui.button({ label: ctx.t(key), icon: icon, variant: 'secondary', block: true, onClick: function () { d.close(); fn(v); } });
    };
    d = ui.dialog({
      title: ctx.t('common.show_more'), testid: 'more-sheet',
      body: [ui.h('div', { class: 'stack' },
        item('create.btn_add_to_plan', 'plan', addToPlan),
        v.script.caption != null ? item('create.btn_copy_caption', 'copy', copyCaption) : null,
        v.script.hashtags.length ? item('create.btn_copy_hashtags', 'hash', copyHashtags) : null,
        item('common.share', 'share', shareScript),
        item('create.btn_print', 'print', function () { window.print(); }),
        item('create.btn_claude', 'ext', writeWithClaude))],
    });
  }

  function actionBar(v) {
    var ctx = v.ctx;
    var ui = ctx.ui;
    var s = v.script;
    var barBtn = function (key, icon, fn, cls, testid) {
      return ui.button({ label: ctx.t(key), icon: icon, variant: 'secondary', cls: ['bar-btn', cls].filter(Boolean).join(' '), testid: testid, onClick: function () { fn(v); } });
    };
    v.saveBtn = saveToggle(ctx, v.rec, { cls: 'bar-btn', testid: 'save-idea' });
    return ui.h('div', { class: 'script-bar no-print', testid: 'script-bar' },
      ui.button({ label: ctx.t('create.btn_copy_script'), icon: 'copy', variant: 'primary', cls: 'bar-main', testid: 'copy-script', onClick: function () { copyScript(v); } }),
      s.caption != null ? barBtn('create.btn_copy_caption', 'copy', copyCaption, 'bar-opt', 'copy-caption') : null,
      s.hashtags.length ? barBtn('create.btn_copy_hashtags', 'hash', copyHashtags, 'bar-opt', 'copy-hashtags') : null,
      v.saveBtn,
      barBtn('common.show_more', 'more', moreSheet, null, 'more-actions'));
  }

  function notFound(root, ctx) {
    var ui = ctx.ui;
    view = { name: 'missing' };
    ui.append(root, [
      ui.h('div', { class: 'page-head' },
        ui.h('a', { href: '#/create', class: 'quiet-link back-link' }, ui.icon('back', 'ico-small'), ctx.t('create.btn_back')),
        ui.h('h1', null, ctx.t('create.script_title'))),
      ui.card({ body: [ui.emptyBlock({ text: ctx.t('create.script_not_found'), action: ui.linkButton({ href: '#/create', label: ctx.t('create.btn_get_ideas'), variant: 'primary' }) })] }),
    ]);
  }

  function renderScript(root, ctx, id, q) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var rec = scriptRecord(ctx, id, LANGS.indexOf(q.lang) >= 0 ? q.lang : CONTENT_DEFAULT);
    if (!rec) { notFound(root, ctx); return; }
    var s = assemble(ctx, rec);
    var found = templateById(ctx.kit, rec.templateId);
    var v = view = { name: 'script', ctx: ctx, rec: rec, script: s, chips: {}, inputs: {}, fields: {} };
    var len = s.length;
    var canSwap = canSwapHook(ctx.kit, found.kind, found.template);
    v.banner = h('div', { class: 'fill-banner', testid: 'fill-banner' });
    v.bestBox = h('div', { class: 'stack' }, bestTimeBody(v));
    v.claudeAfter = h('div', { class: 'claude-after', hidden: true, testid: 'claude-after' },
      h('p', null, t('create.claude_copied')),
      h('a', { href: CLAUDE_URL, target: '_blank', rel: 'noopener noreferrer', class: 'btn btn-secondary' }, ui.icon('ext'), h('span', { class: 'btn-label' }, t('create.btn_open_claude'))));
    root.classList.add('create-script');
    var main = h('div', { class: 'script-main', testid: 'script-view' },
      h('header', { class: 'stack script-head' },
        h('h1', { class: 'script-hook' }, h('q', null, rich(v, post(v, s.hook)))),
        h('div', { class: 'row' },
          metaChip(ctx, t('create.formats.' + s.kind + '.label'), FORMAT_ICONS[s.kind]),
          metaChip(ctx, t('create.themes.' + s.pillar + '.label')),
          metaChip(ctx, t(len.key, { N: len.n })),
          found.template.difficulty && DIFFICULTY_KEYS[found.template.difficulty] ? metaChip(ctx, t(DIFFICULTY_KEYS[found.template.difficulty])) : null,
          rec.lang === 'both' ? metaChip(ctx, t('create.language_both')) : null),
        placeholderIds(s).length ? v.banner : null),
      block(v, 'create.sec_hook', [h('p', { class: 'field-help' }, t('create.sec_hook_help')), h('p', { class: 'hook-text' }, rich(v, post(v, s.hook)))],
        canSwap ? ui.button({ label: t('create.btn_swap_hook'), icon: 'swap', variant: 'secondary', cls: 'no-print swap-btn', testid: 'swap-hook', onClick: function () { swapHook(v); } }) : null),
      s.beats ? beatsBlock(v) : null,
      s.slides ? slidesBlock(v) : null,
      s.kind === 'post' ? postBlock(v) : null,
      s.frames ? storiesBlock(v) : null,
      s.shotList.length ? block(v, 'create.sec_shots', [h('ol', { class: 'shots' }, s.shotList.map(function (x) { return h('li', null, rich(v, ctx.pick(x))); }))]) : null,
      s.audio ? block(v, 'create.sec_audio', [h('p', null, rich(v, ctx.pick(s.audio)))]) : null,
      s.caption != null ? block(v, 'create.sec_caption', [h('p', { class: 'caption-text', testid: 'caption' }, rich(v, s.caption))], copyIcon(v, 'create.btn_copy_caption', copyCaption)) : null,
      s.hashtags.length ? block(v, 'create.sec_hashtags', [h('div', { class: 'row', testid: 'hashtags' }, s.hashtags.map(function (tag) { return h('span', { class: 'meta-chip ht-chip' }, tag); }))], copyIcon(v, 'create.btn_copy_hashtags', copyHashtags)) : null,
      block(v, 'create.sec_best_time', [v.bestBox]),
      s.consentNote ? h('section', { class: 'consent-note', 'aria-labelledby': 'sc-consent' }, ui.icon('info'),
        h('div', null, h('h2', { id: 'sc-consent' }, t('create.sec_consent')), h('p', null, rich(v, ctx.pick(s.consentNote))))) : null,
      fillBlock(v),
      h('section', { class: 'stack claude-block no-print' },
        ui.button({ label: t('create.btn_claude'), icon: 'ext', variant: 'secondary', testid: 'claude', onClick: function () { writeWithClaude(v); } }),
        h('p', { class: 'field-help' }, t('create.claude_help')),
        v.claudeAfter,
        h('div', { class: 'row' },
          ui.button({ label: t('create.btn_print'), icon: 'print', variant: 'secondary', testid: 'print', onClick: function () { window.print(); } }),
          ui.button({ label: t('common.share'), icon: 'share', variant: 'secondary', testid: 'share', onClick: function () { shareScript(v); } }))),
      h('p', { class: 'print-only print-footer' }, t('create.print_footer')));
    paintBanner(v);
    ui.append(root, [
      h('div', { class: 'script-subbar no-print' },
        h('a', { href: S.backTo || (rec.savedId ? '#/create/saved' : '#/create'), class: 'quiet-link back-link', testid: 'script-back' }, ui.icon('back', 'ico-small'), t('create.btn_back')),
        h('span', { class: 'subbar-title' }, t('create.script_title'))),
      h('img', { class: 'print-only print-logo', src: 'content-kit/brand/open-padel-logo-navy.svg', alt: t('app.club_name') }),
      h('div', { class: 'script-layout' }, main, actionBar(v)),
    ]);
  }

  // ---------- saved ideas ----------

  function savedCard(ctx, idea, redraw) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    var hid = 'saved-h-' + idea.id.replace(/\W/g, '-');
    return h('li', null, h('article', { class: 'card saved-card', testid: 'saved-card', 'aria-labelledby': hid },
      h('h3', { id: hid, tabindex: '-1' }, h('q', null, staticRich(ctx, ideaTitle(ctx, idea)))),
      h('div', { class: 'row' },
        metaChip(ctx, t('create.formats.' + idea.format + '.label'), FORMAT_ICONS[idea.format]),
        metaChip(ctx, t('create.themes.' + idea.pillar + '.label')),
        statusChip(ctx, idea.status)),
      h('p', { class: 'small soft' }, t('create.saved_on', { DATE: new Date(idea.createdAt) })),
      h('div', { class: 'row saved-actions' },
        ui.linkButton({ href: '#/create/script/' + encodeURIComponent(idea.id), label: t('common.open'), variant: 'primary', testid: 'saved-open' }),
        ui.button({ label: t('create.btn_add_to_plan'), icon: 'plan', variant: 'secondary', testid: 'saved-plan', onClick: function () { planSheet(ctx, idea, {}); } }),
        ui.button({
          label: t('create.btn_remove'), variant: 'quiet', testid: 'saved-remove',
          onClick: function () {
            confirmRemoveIdea(ctx, idea).then(function (yes) {
              if (!yes) return;
              ctx.saved.remove(idea.id);
              redraw();
              ctx.toast(t('app.toast_removed'), {
                actionLabel: t('app.toast_undo'),
                onAction: function () { ctx.saved.put(idea); redraw(); focusSoon('#' + hid); },
              });
            });
          },
        }))));
  }

  function renderSaved(root, ctx) {
    var ui = ctx.ui;
    var h = ui.h;
    var t = ctx.t;
    view = { name: 'saved' };
    S.backTo = '#/create/saved';
    var filters = h('div');
    var list = h('div', { class: 'stack' });
    function draw() {
      var all = ctx.saved.list().sort(byNewest);
      var present = ['saved', 'filmed', 'posted'].filter(function (st) { return all.some(function (x) { return x.status === st; }); });
      if (S.savedFilter !== 'all' && present.indexOf(S.savedFilter) < 0) S.savedFilter = 'all';
      var shown = all.filter(function (x) { return S.savedFilter === 'all' || x.status === S.savedFilter; });
      ui.clear(filters);
      ui.clear(list);
      if (!all.length) {
        list.appendChild(ui.card({ body: [ui.emptyBlock({ icon: 'bookmark', text: t('create.saved_empty'), action: ui.linkButton({ href: '#/create', label: t('create.btn_get_ideas'), variant: 'primary' }) })] }));
        return;
      }
      if (present.length > 1) {
        filters.appendChild(ui.chips({
          label: t('create.saved_title'), value: S.savedFilter, testid: 'saved-filter',
          options: [{ value: 'all', label: t('create.saved_filter_all') }].concat(present.map(function (st) { return { value: st, label: t(STATUS_KEYS[st]) }; })),
          onChange: function (val) { S.savedFilter = val; draw(); },
        }));
      }
      list.appendChild(h('ul', { class: 'saved-list', testid: 'saved-list' }, shown.map(function (x) {
        return savedCard(ctx, x, function () { draw(); focusSoon('h1'); });
      })));
    }
    draw();
    ui.append(root, [
      h('div', { class: 'page-head' },
        h('a', { href: '#/create', class: 'quiet-link back-link' }, ui.icon('back', 'ico-small'), t('create.btn_back')),
        h('h1', null, t('create.saved_title'))),
      filters, list,
    ]);
  }

  // ---------- screen ----------

  function render(root, ctx, params) {
    var q = params.query || {};
    if (params.view === 'script') renderScript(root, ctx, params.id, q);
    else if (params.view === 'saved') renderSaved(root, ctx);
    else if (params.view === 'ideas' || q.format || q.pillar || q.basis) renderIdeas(root, ctx, choiceFrom(ctx, q), q.basis || null);
    else renderPick(root, ctx);
  }

  // Typed fill-ins live in the script view, so data arriving later only touches what depends on it.
  function onData(section, ctx) {
    if (view.name === 'ideas' && view.waiting && (section === 'media' || section === 'profile')) ctx.rerender();
    else if (view.name === 'script' && (section === 'media' || section === 'online')) {
      ctx.ui.clear(view.bestBox);
      ctx.ui.append(view.bestBox, bestTimeBody(view));
    }
  }

  (OPS.screens = OPS.screens || {}).create = {
    render: render,
    onData: onData,
    reset: reset,
    shared: {
      FORMAT_ICONS: FORMAT_ICONS, STATUS_KEYS: STATUS_KEYS, radioList: radioList, ideaTitle: ideaTitle, staticRich: staticRich, statusChip: statusChip,
      metaChip: metaChip, planEntryFor: planEntryFor, alreadyPlannedNote: alreadyPlannedNote, bestTime: bestTime, onlineFailed: onlineFailed, noBestTimeReason: noBestTimeReason, slotText: slotText, focusSoon: focusSoon,
      setBack: function (hash) { S.backTo = hash; },
    },
    helpers: {
      parseIdeaId: parseIdeaId, templateById: templateById, hookCycle: hookCycle, canSwapHook: canSwapHook, whyBlock: whyBlock, nextHook: nextHook, fillScript: fillScript,
      remainingIds: remainingIds, nextDays: nextDays, suggestedDay: suggestedDay, query: query, choiceFrom: choiceFrom, LANGS: LANGS, assemble: assemble,
    },
  };
})(window.OPS);

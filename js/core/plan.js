(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'), require('./analysis.js'));
  else (root.OPS = root.OPS || {}).plan = factory(root.OPS.util, root.OPS.analysis);
})(typeof self !== 'undefined' ? self : globalThis, function (util, analysis) {
  'use strict';

  // Playbook rhythm (create.plan_rhythm): 2 Reels, 2 carousels or photos, Stories on 5 days.
  var DEFAULT_RHYTHM = { reel: 2, carousel: 2, storyDays: 5 };
  var MATCH_WINDOW_HOURS = 48;
  var RESULT_AFTER_HOURS = 48;
  var FEED = { reel: true, carousel: true, post: true };
  // Weekday order used to spread suggestions, starting from the best day.
  var SPREAD = [0, 3, 5, 1, 4, 2, 6];

  // Saved idea: ids plus a text snapshot, so later kit edits do not change it.
  function createSavedIdea(o) {
    var created = new Date(o.now).toISOString();
    return {
      id: o.idea.id + '@' + created, createdAt: created, kitVersion: o.kitVersion,
      format: o.idea.format, pillar: o.idea.pillar, templateKind: o.idea.templateKind, templateId: o.idea.templateId,
      hookId: o.idea.hookId, lang: o.script.lang, caption: o.script.caption, hashtags: o.script.hashtags.slice(),
      fills: {}, status: 'saved', why: o.idea.why,
    };
  }

  // o: {now, date, time, ideaId, templateId, hookId, title, lang, format, pillar, existing}. The
  // idea's template, hook, title (her fills applied) and content language are copied onto the entry,
  // so it keeps its name and its link to the full script if the saved idea is removed later.
  function createEntry(o) {
    return {
      id: 'pe_' + new Date(o.now).getTime().toString(36) + '_' + (o.existing || []).length,
      date: o.date, time: o.time || null, ideaId: o.ideaId || null, templateId: o.templateId || null, hookId: o.hookId || null,
      title: o.title || null, lang: o.lang || null, format: o.format, pillar: o.pillar || null,
      status: 'planned', mediaId: null, postedAt: null, result: null,
    };
  }

  // Entries that use a saved idea (skipped ones included: they still name it).
  function entriesOfIdea(entries, ideaId) {
    return (entries || []).filter(function (e) { return ideaId && e.ideaId === ideaId; });
  }

  // S15: the example's plan for this week (Monday to Sunday of now): one post already out,
  // linked to the example's newest post of the week (else its newest post), one filmed and one
  // planned in the days ahead. media: normalized posts {id, ts, format, pillar}. kit (optional):
  // each entry is linked to a kit template of its format and theme (templateId), so the plan shows
  // the idea's name instead of only the format.
  function demoSeed(media, now, kit) {
    var week = util.mondayOf(now);
    var sunday = util.addDays(week, 6);
    var today = util.localDay(now);
    var newest = (media || []).slice().sort(function (a, b) { return b.ts - a.ts; });
    var post = newest.filter(function (m) { return util.localDay(m.ts) >= week; })[0] || newest[0];
    var ahead = function (n) { var d = util.addDays(today, n); return d > sunday ? sunday : d; };
    var used = {};
    var withTemplate = function (e) {
      var list = !kit ? [] : e.format === 'reel' ? kit.reels : e.format === 'carousel' ? kit.posts.carousels
        : e.format === 'post' ? kit.posts.posts : kit.stories;
      var tpl = (list || []).filter(function (x) { return x.pillar === e.pillar && !used[x.id]; })[0];
      if (tpl) { used[tpl.id] = true; e.templateId = tpl.id; }
      return e;
    };
    var out = [];
    if (post) {
      out.push(withTemplate(Object.assign(createEntry({ now: now, date: util.localDay(post.ts), format: post.format, pillar: post.pillar, existing: out }),
        { status: 'posted', mediaId: post.id, postedAt: new Date(post.ts).toISOString() })));
    }
    out.push(withTemplate(Object.assign(createEntry({ now: now, date: ahead(1), time: '19:00', format: 'reel', pillar: 'aprende', existing: out }), { status: 'filmed' })));
    out.push(withTemplate(createEntry({ now: now, date: ahead(2), time: '18:00', format: 'carousel', pillar: 'clases', existing: out })));
    return out;
  }

  function cell(date, entries, suggested) {
    return {
      date: date, dayKey: util.dayKeyOf(util.parseLocalDay(date)),
      entries: entries.filter(function (e) { return e.date === date; }).sort(function (a, b) { return String(a.time).localeCompare(String(b.time)); }),
      suggested: (suggested || []).filter(function (s) { return s.date === date; }),
    };
  }

  // weekStart: Monday 'YYYY-MM-DD'
  function weekView(entries, weekStart, suggested) {
    var out = [];
    for (var i = 0; i < 7; i++) out.push(cell(util.addDays(weekStart, i), entries, suggested));
    return out;
  }

  // month: 'YYYY-MM' -> rows of 7 cells, Monday first, padded with days of the next/previous month.
  function monthView(entries, month, suggested) {
    var rows = [];
    for (var day = util.mondayOf(util.parseLocalDay(month + '-01')); day.slice(0, 7) <= month; day = util.addDays(day, 7)) {
      rows.push(weekView(entries, day, suggested).map(function (c) { c.inMonth = c.date.slice(0, 7) === month; return c; }));
    }
    return rows;
  }

  function weekEntries(entries, weekStart) {
    var end = util.addDays(weekStart, 6);
    return entries.filter(function (e) { return e.date >= weekStart && e.date <= end && e.status !== 'skipped'; });
  }

  function rhythmProgress(entries, weekStart, rhythm) {
    var r = rhythm || DEFAULT_RHYTHM;
    var week = weekEntries(entries, weekStart);
    var count = function (list, test) { return list.filter(test).length; };
    var isCarousel = function (e) { return e.format === 'carousel' || e.format === 'post'; };
    var storyDays = function (list) { var d = {}; list.forEach(function (e) { if (e.format === 'story') d[e.date] = true; }); return Object.keys(d).length; };
    var posted = week.filter(function (e) { return e.status === 'posted'; });
    return {
      reel: { planned: count(week, function (e) { return e.format === 'reel'; }), posted: count(posted, function (e) { return e.format === 'reel'; }), target: r.reel },
      carousel: { planned: count(week, isCarousel), posted: count(posted, isCarousel), target: r.carousel },
      storyDays: { planned: storyDays(week), posted: storyDays(posted), target: r.storyDays },
    };
  }

  // Fills what the week still lacks: at most one feed post a day, best day first. o.now (ms): no
  // suggestion falls before that day (a week in the past gets none).
  function suggestSlots(o) {
    var r = o.rhythm || DEFAULT_RHYTHM;
    var existing = weekEntries(o.existing || [], o.weekStart);
    var prog = rhythmProgress(existing, o.weekStart, r);
    var days = [];
    for (var i = 0; i < 7; i++) days.push(util.addDays(o.weekStart, i));
    var bestIdx = o.bestTime ? (util.DAY_KEYS.indexOf(o.bestTime.dayKey) + 6) % 7 : 0;
    var first = o.now != null ? util.localDay(o.now) : null;
    var open = function (d) { return !first || d >= first; };
    var order = SPREAD.map(function (k) { return days[(bestIdx + k) % 7]; }).filter(open);
    var time = o.bestTime ? o.bestTime.time : null;
    var feedDays = {};
    var storyDays = {};
    existing.forEach(function (e) { if (FEED[e.format]) feedDays[e.date] = true; else storyDays[e.date] = true; });
    var out = [];
    var need = [];
    for (var a = prog.reel.planned; a < r.reel; a++) need.push('reel');
    for (var b = prog.carousel.planned; b < r.carousel; b++) need.push('carousel');
    need.forEach(function (format) {
      var day = order.filter(function (d) { return !feedDays[d]; })[0];
      if (!day) return;
      feedDays[day] = true;
      out.push({ date: day, time: time, format: format });
    });
    days.filter(function (d) { return open(d) && !storyDays[d]; }).slice(0, Math.max(0, r.storyDays - prog.storyDays.planned)).forEach(function (d) {
      out.push({ date: d, time: null, format: 'story' });
    });
    return out.sort(function (x, y) { return x.date.localeCompare(y.date); });
  }

  function words(s) {
    return String(s || '').toLowerCase().slice(0, 60).match(/[\p{L}\p{N}]{3,}/gu) || [];
  }

  // Candidate posts for "mark as posted": same format, within 48 h of the planned time, not linked yet.
  // entries: all plan entries (to know which media are already linked); media: analysis.normalize() output.
  function matchPosted(entry, media, savedCaption, entries) {
    if (entry.format === 'story') return [];
    var linked = {};
    (entries || []).forEach(function (e) { if (e.mediaId && e.id !== entry.id) linked[e.mediaId] = true; });
    var planned = util.parseLocalDay(entry.date, entry.time || '12:00').getTime();
    var mine = words(savedCaption);
    return media.filter(function (m) {
      return m.format === entry.format && !linked[m.id] && Math.abs(m.ts - planned) <= MATCH_WINDOW_HOURS * 3600000;
    }).map(function (m) {
      var hours = Math.abs(m.ts - planned) / 3600000;
      var theirs = words(m.caption);
      var shared = mine.filter(function (w) { return theirs.indexOf(w) >= 0; }).length;
      var union = mine.length + theirs.length - shared;
      return { mediaId: m.id, hours: hours, score: (1 - hours / MATCH_WINDOW_HOURS) + (union ? shared / union : 0) };
    }).sort(function (a, b) { return b.score - a.score; });
  }

  // Stores the result of a linked post once its numbers were fetched at least 48 h after it went
  // up and its reach is a number; never overwrites a stored result. fetchedAt: when the media
  // section was loaded, and only if that load succeeded (null otherwise: everything stays pending,
  // to be tried again on a later load).
  function attachResults(entries, media, followers, fetchedAt) {
    if (fetchedAt == null) return entries;
    var byId = {};
    media.forEach(function (m) { byId[m.id] = m; });
    return entries.map(function (e) {
      var m = e.mediaId ? byId[e.mediaId] : null;
      // A result is final once it has a rate; one captured without saves or shares is filled in later.
      if ((e.result && e.result.rate != null) || !m || typeof m.reach !== 'number' || fetchedAt - m.ts < RESULT_AFTER_HOURS * 3600000) return e;
      if (e.result && analysis.rate(m) == null) return e;
      var now = fetchedAt;
      return Object.assign({}, e, {
        result: { reach: m.reach, rate: analysis.rate(m), per100Followers: analysis.per100Followers(m, followers), capturedAt: new Date(now).toISOString() },
        updatedAt: new Date(now).toISOString(),
      });
    });
  }

  // {mediaId: {ideaId, templateId, hookType, pillar}} for analysis.normalize()
  function linksFor(entries, ideas, kit) {
    var ideaById = {};
    ideas.forEach(function (i) { ideaById[i.id] = i; });
    var out = {};
    entries.forEach(function (e) {
      if (!e.mediaId) return;
      var idea = e.ideaId ? ideaById[e.ideaId] : null;
      var hookId = idea ? idea.hookId : e.hookId;
      var hook = hookId ? kit.hooks.filter(function (h) { return h.id === hookId; })[0] : null;
      // Without a saved idea, the entry's own template (a plan made from the kit) still counts.
      out[e.mediaId] = { ideaId: e.ideaId, templateId: (idea && idea.templateId) || e.templateId || null, hookType: hook ? hook.type : null, pillar: e.pillar || (idea && idea.pillar) || null };
    });
    return out;
  }

  return {
    DEFAULT_RHYTHM: DEFAULT_RHYTHM, createSavedIdea: createSavedIdea, createEntry: createEntry, entriesOfIdea: entriesOfIdea, demoSeed: demoSeed, weekView: weekView,
    monthView: monthView, rhythmProgress: rhythmProgress, suggestSlots: suggestSlots, matchPosted: matchPosted,
    attachResults: attachResults, linksFor: linksFor,
  };
});

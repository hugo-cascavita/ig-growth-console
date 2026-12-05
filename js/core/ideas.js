(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'), require('./analysis.js'));
  else (root.OPS = root.OPS || {}).ideas = factory(root.OPS.util, root.OPS.analysis);
})(typeof self !== 'undefined' ? self : globalThis, function (util, analysis) {
  'use strict';

  var MAX_IDEAS = 5;
  var MIN_IDEAS = 3;
  var HOOK_REUSE_DAYS = 30;
  var TEMPLATE_REUSE_DAYS = 21;

  function templatesFor(kit, format) {
    if (format === 'reel') return kit.reels;
    if (format === 'carousel') return kit.posts.carousels;
    if (format === 'post') return kit.posts.posts;
    return kit.stories;
  }

  function hashStr(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 233280;
    return h;
  }

  // "Surprise me": the best keep pillar, else the pillar most behind its kit share in this month's plan.
  function surprisePillar(kit, result, monthPlan) {
    var keep = result && result.status === 'ok' ? result.keep.filter(function (f) { return f.dimension === 'pillar'; })[0] : null;
    if (keep) return keep.value;
    var plan = monthPlan || [];
    var best = null;
    var bestGap = -Infinity;
    kit.pillars.pillars.forEach(function (p) {
      var used = plan.filter(function (e) { return e.pillar === p.id; }).length;
      var gap = p.share / 100 - (plan.length ? used / plan.length : 0);
      if (gap > bestGap) { best = p.id; bestGap = gap; }
    });
    return best;
  }

  function usedSince(recentUse, field, id, since) {
    return (recentUse || []).some(function (u) { return u[field] === id && u.ts >= since; });
  }

  // Signals for the chosen pillar and format, highest first; ties keep table order.
  // A post's title for a "why" line: hashtags out first, then the first 60 characters.
  function postTitle(caption) {
    return String(caption || '').replace(/#[\p{L}\p{N}_]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  }

  // Her post of this theme and format with the most saves and shares per 100 (create.why_best_post
  // speaks of that rate, so the ranking is by rate). From o.list when given, else the pulling list.
  function bestRated(o, pillar, format) {
    var pool = o.list ? o.list.map(function (m) { return { caption: m.caption, rate: analysis.rate(m), ts: m.ts, pillar: m.pillar, format: m.format }; })
      : o.analysis.pulling.map(function (p) { return { caption: p.media.caption, rate: p.rate, ts: p.media.ts, pillar: p.media.pillar, format: p.media.format }; });
    return pool.filter(function (p) { return p.pillar === pillar && p.format === format && p.rate != null; })
      .sort(function (a, b) { return b.rate - a.rate || b.ts - a.ts; })[0] || null;
  }

  function signalsFor(o, pillar, hasData) {
    var format = o.format;
    var res = o.analysis;
    var classify = analysis.pillarClassifier(o.kit);
    var out = [];
    var top = o.basis || (hasData ? bestRated(o, pillar, format) : null);
    if (top) {
      out.push({ pts: 3, why: { key: 'create.why_best_post', vars: { POST_TITLE: postTitle(top.caption), RATE: top.rate } },
        basedOn: { key: 'create.based_on_your_post', vars: { DATE: new Date(top.ts) } } });
    }
    // The theme's own Keep finding, with its numbers.
    var pil = hasData ? res.keep.filter(function (f) { return f.dimension === 'pillar' && f.value === pillar; })[0] : null;
    if (pil) {
      out.push({ pts: 2 * pil.lift, why: { key: pil.stringKey, vars: pil.vars },
        basedOn: { key: 'create.based_on_your_post', vars: { DATE: new Date(pil.top.ts) } } });
    }
    var fmt = hasData ? res.keep.filter(function (f) { return f.dimension === 'format' && f.value === format; })[0] : null;
    if (fmt) {
      out.push({ pts: 2 * fmt.lift, why: { key: 'create.why_best_format', vars: { FORMAT: { key: 'create.formats.' + format + '.label' } } },
        basedOn: { key: 'create.based_on_your_post', vars: { DATE: new Date(fmt.top.ts) } } });
    }
    var engOf = function (p) { return p.eng != null ? +p.eng : (+p.likes || 0) + (+p.comments || 0); };
    var peer = (o.peersTop || []).filter(function (p) { return (p.pillar || classify(p.caption, util.hashtagsOf(p.caption))) === pillar; })
      .sort(function (a, b) { return engOf(b) - engOf(a); })[0];
    if (peer) {
      out.push({ pts: 1.5, why: { key: 'create.why_peer_post', vars: { USERNAME: peer.username, N: engOf(peer) } },
        basedOn: { key: 'create.based_on_peer', vars: { USERNAME: peer.username } } });
    }
    var tag = (o.researchedTags || []).filter(function (t) { return classify('', ['#' + String(t).replace(/^#/, '').toLowerCase()]) === pillar; })[0];
    if (tag) {
      var bare = String(tag).replace(/^#/, '');
      out.push({ pts: 1, why: { key: 'create.why_hashtag', vars: { HASHTAG: bare } }, basedOn: { key: 'create.based_on_hashtag', vars: { HASHTAG: bare } } });
    }
    return out.map(function (s, i) { s.order = i; return s; }).sort(function (a, b) { return b.pts - a.pts || a.order - b.order; });
  }

  // Whether a kit hook may headline this template (strict rule, content-kit/README.md): only a
  // hook in rotation whose `templates` list names this template. A hook without that list is never
  // offered. Theme, format and hook type are checked when the kit is built (build-kit.mjs) and
  // again here. The template's own hook is always available besides.
  function hookFits(h, template, format) {
    if (h.in_rotation === false || !Array.isArray(h.templates) || h.templates.indexOf(template.id) < 0) return false;
    return h.pillar === template.pillar && h.formats.indexOf(format) >= 0;
  }

  function hooksOf(kit, template, format) {
    return kit.hooks.filter(function (h) { return hookFits(h, template, format); });
  }

  // Hooks that fit the template, not used in the last 30 days, best first. When every one of them
  // was used lately, all of them (a used hook beats a hook the template does not list).
  function hooksFor(o, template) {
    var since = o.now - HOOK_REUSE_DAYS * util.DAY_MS;
    var keepLift = {};
    if (o.analysis && o.analysis.status === 'ok') {
      o.analysis.keep.forEach(function (f) { if (f.dimension === 'hook_type') keepLift[f.value] = f.lift; });
    }
    var jitter = util.rng((o.seed || 0) * 7919 + hashStr(template.id));
    var fits = hooksOf(o.kit, template, o.format);
    var fresh = fits.filter(function (h) { return !usedSince(o.recentUse, 'hookId', h.id, since); });
    return (fresh.length ? fresh : fits).map(function (h) {
      return { hook: h, rank: (keepLift[h.type] || 0) + jitter() * 0.5 };
    }).sort(function (a, b) { return b.rank - a.rank; }).map(function (x) { return x.hook; });
  }

  // o: {format, pillar | 'surprise', lang, kit, analysis,
  //     peersTop:[{username, caption, pillar?, eng | likes + comments}],
  //     researchedTags:[tag], recentUse:[{templateId, hookId, ts}],
  //     monthPlan:[{pillar}], basis:{caption, rate, ts} | null, exclude:[ideaId], seed, now}
  function rankIdeas(o) {
    var pillar = o.pillar === 'surprise' ? surprisePillar(o.kit, o.analysis, o.monthPlan) : o.pillar;
    var hasData = !!(o.analysis && o.analysis.status === 'ok');
    var pillarDef = o.kit.pillars.pillars.filter(function (p) { return p.id === pillar; })[0];
    var signals = signalsFor(o, pillar, hasData);
    var base = signals.reduce(function (a, s) { return a + s.pts; }, hasData ? 0 : pillarDef.share / 100);
    var why;
    var basedOn;
    if (signals.length) { why = signals[0].why; basedOn = signals[0].basedOn; }
    else if (hasData) { why = { key: 'create.why_theme_goal', vars: { GOAL: pillarDef.goal } }; basedOn = { key: 'create.based_on_starter' }; }
    else { why = { key: 'create.why_starter' }; basedOn = { key: 'create.based_on_starter' }; }

    var exclude = o.exclude || [];
    var since = o.now - TEMPLATE_REUSE_DAYS * util.DAY_MS;
    var options = templatesFor(o.kit, o.format).filter(function (t) { return t.pillar === pillar; }).map(function (t) {
      var hooks = hooksFor(o, t);
      var choices = (hooks.length ? hooks : [null]).map(function (h) { return t.id + ':' + (h ? h.id : 'default'); })
        .filter(function (id) { return exclude.indexOf(id) < 0; });
      var score = base - (usedSince(o.recentUse, 'templateId', t.id, since) ? 2 : 0);
      return { template: t, choices: choices, score: score, tie: util.rng((o.seed || 0) * 104729 + hashStr(t.id))() };
    }).sort(function (a, b) { return b.score - a.score || b.tie - a.tie; });

    // No two ideas share a hook (the hook is the card's headline): each template takes its first
    // choice whose hook is still unused. The template's own hook ('default') is unique to it.
    // Hooks of ideas already on screen (exclude, from "More ideas") count as used.
    var usedHooks = {};
    exclude.forEach(function (id) {
      var h = String(id).split('@')[0].split(':')[1];
      if (h && h !== 'default') usedHooks[h] = true;
    });
    var ideas = [];
    options.forEach(function (opt) { opt.next = 0; });
    for (var pass = 0; ideas.length < MAX_IDEAS; pass++) {
      var added = false;
      options.forEach(function (opt) {
        if (ideas.length >= MAX_IDEAS) return;
        if (pass > 0 && ideas.length >= MIN_IDEAS) return;
        var id = null;
        while (opt.next < opt.choices.length) {
          var c = opt.choices[opt.next++];
          var h = c.split(':')[1];
          if (h === 'default' || !usedHooks[h]) { id = c; break; }
        }
        if (!id) return;
        var hookId = id.split(':')[1];
        usedHooks[hookId] = true;
        ideas.push({
          id: id, templateKind: o.format, templateId: opt.template.id, hookId: hookId === 'default' ? null : hookId,
          format: o.format, pillar: pillar, score: opt.score,
          why: signals.length ? signals[ideas.length % signals.length].why : why,
          basedOn: signals.length ? signals[ideas.length % signals.length].basedOn : basedOn,
        });
        added = true;
      });
      if (!added) break;
    }
    return ideas;
  }

  return { rankIdeas: rankIdeas, templatesFor: templatesFor, surprisePillar: surprisePillar, hookFits: hookFits, hooksOf: hooksOf, postTitle: postTitle };
});

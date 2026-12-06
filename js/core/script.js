(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'), require('./placeholders.js'));
  else (root.OPS = root.OPS || {}).script = factory(root.OPS.util, root.OPS.placeholders);
})(typeof self !== 'undefined' ? self : globalThis, function (util, placeholders) {
  'use strict';

  function byId(list, id) { return list.filter(function (x) { return x.id === id; })[0] || null; }

  // The template's own hook: the Reel's hook, the carousel's cover headline, the photo's text on
  // the image (else its name), the first Story frame.
  function defaultHook(kind, t) {
    if (kind === 'reel') return t.hook;
    if (kind === 'carousel') return t.slides[0].headline;
    if (kind === 'post') return t.text_on_image || t.name;
    return t.frames[0].text;
  }

  // A kit hook that only repeats the template's own hook (its text, or one line of it, in either
  // language): choosing it is the template's own presentation, never a separate opening line.
  function repeatsOwnHook(kind, t, hook) {
    var own = defaultHook(kind, t);
    if (!hook || !hook.text || !own) return false;
    var norm = function (s) { return String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); };
    return ['en', 'es'].some(function (L) {
      var x = norm(hook.text[L]);
      if (!x) return false;
      var whole = norm(own[L]);
      return x === whole || String(own[L] || '').split('\n').some(function (line) { return norm(line) === x; });
    });
  }

  function sameSet(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    var s = a.map(function (x) { return x.toLowerCase(); }).sort().join(' ');
    return s === b.map(function (x) { return x.toLowerCase(); }).sort().join(' ');
  }

  // 2 local, 2 padel in the post's language (one of each for 'both'), 1 from the theme's set.
  // Tags that reached above her median (n >= 2) come first; the rest rotate, and a set identical
  // to the last one is rejected.
  function buildHashtags(o) {
    var kit = o.kit;
    var mix = kit.hashtags.rules.mix;
    var setTags = function (id) { var s = byId(kit.hashtags.sets, id); return s ? s.tags : []; };
    var localTags = [];
    kit.hashtags.sets.forEach(function (s) { if (s.type === 'local') localTags = localTags.concat(s.tags); });
    var ranking = (o.ownRanking || []).filter(function (r) { return r.n >= 2; });
    var med = util.median(ranking.map(function (r) { return r.reach; }));
    var strong = ranking.filter(function (r) { return r.reach > med; }).map(function (r) { return r.tag; });
    var recent = o.recent || [];
    var last = recent[recent.length - 1];

    function pick(tags, count, offset) {
      var lower = tags.map(function (t) { return t.toLowerCase(); });
      var first = strong.filter(function (t) { return lower.indexOf(t) >= 0; }).map(function (t) { return tags[lower.indexOf(t)]; });
      var rest = tags.filter(function (t) { return first.indexOf(t) < 0; });
      var shift = rest.length ? (offset * count) % rest.length : 0;
      return first.concat(rest.slice(shift), rest.slice(0, shift)).slice(0, count);
    }

    var padel = o.lang === 'both'
      ? [{ tags: setTags('padel_general_en'), n: Math.ceil(mix.padel / 2) }, { tags: setTags('padel_general_es'), n: Math.floor(mix.padel / 2) }]
      : [{ tags: setTags('padel_general_' + o.lang), n: mix.padel }];
    var result = [];
    for (var k = 0; k < 50; k++) {
      var offset = recent.length + k;
      result = pick(localTags, mix.local, offset);
      padel.forEach(function (p) { result = result.concat(pick(p.tags, p.n, offset)); });
      result = result.concat(pick(setTags('pillar_' + o.pillar), mix.pillar, offset)).slice(0, kit.hashtags.rules.per_post_max);
      if (!sameSet(result, last)) break;
    }
    return result;
  }

  // The "best time" line for bt (analysis.bestTime): from her posts, postsKey ({{DAY}}, {{TIME}});
  // from the followers-online peak, the followers-online sentence. None: why there is none
  // (results.shared.noBestTimeReason): 'online_failed' (or true) when the followers-online load
  // failed, 'online_thin' when that data has no hour from enough days yet; else best_time_unknown.
  // i18n: {t, formatTime}.
  function bestTimeText(bt, i18n, postsKey, why) {
    if (!bt) {
      if (why === true || why === 'online_failed') return i18n.t('create.best_time_online_failed');
      return i18n.t(why === 'online_thin' ? 'create.best_time_online_thin' : 'create.best_time_unknown');
    }
    var vars = { DAY: { key: 'create.plan_days.' + bt.dayKey }, TIME: i18n.formatTime(bt.time) };
    return i18n.t(bt.source === 'posts' ? (postsKey || 'create.best_time_value') : 'results.sowhat_online', vars);
  }

  function captionIn(L, template, hookT, kit, seed) {
    var cap = template.caption_template_id ? byId(kit.captions.templates, template.caption_template_id) : null;
    if (cap) return cap.body[L];
    var cta = byId(kit.captions.cta_library, template.cta_id);
    var lines = kit.captions.first_lines.filter(function (f) { return f.pillar === template.pillar; });
    var first = lines.length ? lines[(seed || 0) % lines.length].text[L] + '\n\n' : '';
    return first + hookT[L] + '\n\n' + cta.text[L];
  }

  function textsOf(script) {
    var out = [script.hook, script.cta, script.textOnImage];
    (script.beats || []).forEach(function (b) { out.push(b.action, b.onScreen, b.voiceover); });
    (script.slides || []).forEach(function (s) { out.push(s.headline, s.body, s.visual); });
    (script.frames || []).forEach(function (f) { out.push(f.visual, f.text, f.sticker && f.sticker.text); (f.sticker && f.sticker.options || []).forEach(function (x) { out.push(x); }); });
    if (script.visual) out.push(script.visual);
    return out.filter(Boolean).map(function (t) { return t.es + '\n' + t.en; }).concat(script.caption || '').join('\n');
  }

  // A Story frame a kit hook may replace: no sticker and no numbered step (a "1. ..." line). Any
  // other first frame carries content of its own, so the hook goes above it instead.
  function coverFrame(f) {
    var numbered = /^\s*\d+[.)]/m;
    return (!f.sticker || f.sticker.type === 'none') && !numbered.test(f.text.es || '') && !numbered.test(f.text.en || '');
  }

  // ctx: {bestTime, onlineFailed, onlineThin, ownTagRanking, recentTagSets, seed}. A kit hook (o.hook) replaces only a cover:
  // the carousel's slide 1 when its role is 'cover', a Story's frame 1 when coverFrame(). Otherwise
  // it is s.opening, an opening line shown above slide or frame 1, and no slide or frame is lost.
  function assembleScript(o) {
    var kind = o.kind;
    var t = o.template;
    var kit = o.kit;
    var ctx = o.ctx || {};
    var hook = o.hook && !repeatsOwnHook(kind, t, o.hook) ? o.hook : null;
    var hookT = hook ? hook.text : defaultHook(kind, t);
    var cta = byId(kit.captions.cta_library, t.cta_id);
    var s = {
      kind: kind, lang: o.lang, templateId: t.id, templateName: t.name, pillar: t.pillar, hookId: hook ? hook.id : null,
      hook: hookT, cta: cta ? cta.text : null, shotList: t.shot_list || [], audio: t.audio || null,
      consentNote: t.consent_note || null, bestTime: ctx.bestTime || null, onlineFailed: !!ctx.onlineFailed, onlineThin: !!ctx.onlineThin, caption: null, hashtags: [],
    };
    if (kind === 'reel') {
      s.beats = t.beats.map(function (b) { return { start: b.start, end: b.end, action: b.action, onScreen: b.on_screen_text, voiceover: b.voiceover }; });
      s.length = { key: 'create.length_seconds', n: t.length_seconds };
    } else if (kind === 'carousel') {
      var cover = t.slides[0].role === 'cover';
      if (hook && !cover) s.opening = hookT;
      s.slides = t.slides.map(function (x, i) { return { n: x.n, role: x.role, headline: i === 0 && cover ? hookT : x.headline, body: x.body, visual: x.visual }; });
      s.length = { key: 'create.length_slides', n: t.slides.length };
    } else if (kind === 'post') {
      s.visual = t.visual;
      s.textOnImage = t.text_on_image;
      s.length = { key: 'create.length_one_photo', n: 1 };
    } else {
      var replace = !hook || coverFrame(t.frames[0]);
      if (!replace) s.opening = hookT;
      s.frames = t.frames.map(function (f, i) { return { n: f.n, visual: f.visual, text: i === 0 && replace ? hookT : f.text, sticker: f.sticker }; });
      s.length = { key: 'create.length_stories', n: t.frames.length };
    }
    if (kind !== 'story') {
      var langs = o.lang === 'both' ? ['en', 'es'] : [o.lang];
      s.caption = langs.map(function (L) { return captionIn(L, t, hookT, kit, ctx.seed); }).join('\n\n');
      s.hashtags = buildHashtags({ pillar: t.pillar, lang: o.lang, kit: kit, ownRanking: ctx.ownTagRanking, recent: ctx.recentTagSets });
    }
    s.placeholders = placeholders.classify(textsOf(s), kit.placeholders);
    return s;
  }

  function fullCaption(script) {
    if (script.caption == null) return '';
    return script.hashtags.length ? script.caption + '\n\n' + script.hashtags.join(' ') : script.caption;
  }

  // Post text (hook, on-screen, voiceover, slides, frames, caption, hashtags) follows the content
  // language, whatever the interface; with 'both' it is English (the caption carries both).
  // Filming directions, labels and notes follow the interface.
  function contentText(lang, T) {
    if (!T) return '';
    var L = lang === 'es' ? 'es' : 'en';
    return T[L] || T[L === 'es' ? 'en' : 'es'] || '';
  }

  function toText(script, i18n) {
    var content = function (T) { return contentText(script.lang, T); };
    var t = i18n.t;
    var out = [i18n.pick(script.templateName), ''];
    var section = function (key, body) { if (body) out.push(t(key), body, ''); };
    section('create.sec_hook', content(script.hook));
    if (script.beats) {
      section('create.sec_beats', script.beats.map(function (b) {
        var lines = [t('create.beat_time', { START: b.start, END: b.end }) + ': ' + i18n.pick(b.action)];
        if (content(b.onScreen)) lines.push(t('create.sec_onscreen') + ': ' + content(b.onScreen));
        if (b.voiceover) lines.push(t('create.sec_voiceover') + ': ' + content(b.voiceover));
        return lines.join('\n');
      }).join('\n\n'));
    }
    var opening = script.opening ? [t('create.sec_hook') + ': ' + content(script.opening)] : [];
    if (script.slides) {
      section('create.sec_slides', opening.concat(script.slides.map(function (x) {
        return [t('create.slide_label', { N: x.n }) + ': ' + content(x.headline), content(x.body), i18n.pick(x.visual)].filter(Boolean).join('\n');
      })).join('\n\n'));
    }
    if (script.kind === 'post') {
      section('create.sec_visual', i18n.pick(script.visual));
      section('create.sec_onscreen', content(script.textOnImage));
    }
    if (script.frames) {
      section('create.sec_stories', opening.concat(script.frames.map(function (f) {
        var lines = [t('create.story_label', { N: f.n }) + ': ' + content(f.text), i18n.pick(f.visual)];
        var st = f.sticker;
        if (st && st.type !== 'none') {
          var parts = [st.text ? content(st.text) : ''].concat((st.options || []).map(content)).filter(Boolean);
          lines.push(t('create.sec_sticker', { TYPE: { key: 'create.sticker_types.' + st.type } }) + (parts.length ? ': ' + parts.join(' / ') : ''));
          if (st.type === 'quiz' && st.answer) lines.push(t('create.sticker_answer', { N: st.answer }));
        }
        return lines.join('\n');
      })).join('\n\n'));
    }
    section('create.sec_shots', script.shotList.map(function (x) { return '- ' + i18n.pick(x); }).join('\n'));
    section('create.sec_audio', script.audio ? i18n.pick(script.audio) : '');
    section('create.sec_caption', fullCaption(script));
    section('create.sec_cta', content(script.cta));
    section('create.sec_best_time', bestTimeText(script.bestTime, i18n, null, script.onlineFailed ? 'online_failed' : script.onlineThin ? 'online_thin' : null));
    var ph = script.placeholders;
    section('create.sec_fill_in', ph.known.map(function (p) { return '{{' + p.id + '}}: ' + i18n.pick(p.label) + '. ' + i18n.pick(p.hint); })
      .concat(ph.unknown.map(function (id) { return '{{' + id + '}}'; })).join('\n'));
    section('create.sec_consent', script.consentNote ? i18n.pick(script.consentNote) : '');
    return out.join('\n').trim();
  }

  return { assembleScript: assembleScript, buildHashtags: buildHashtags, bestTimeText: bestTimeText, repeatsOwnHook: repeatsOwnHook, toText: toText, contentText: contentText, fullCaption: fullCaption, defaultHook: defaultHook };
});

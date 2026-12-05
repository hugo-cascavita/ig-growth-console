(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./script.js'));
  else (root.OPS = root.OPS || {}).brief = factory(root.OPS.script);
})(typeof self !== 'undefined' ? self : globalThis, function (script) {
  'use strict';

  var MAX_CHARS = 8000;

  // Her own captions can mention other people; their handles never go into the brief.
  function cleanCaption(s, max) {
    return String(s || '').replace(/@[\p{L}\p{N}_.]+/gu, '@').replace(/\s+/g, ' ').trim().slice(0, max);
  }

  // o: {lang: 'es'|'en'|'both', idea, script, kit, topPosts: whatToDo().pulling, i18n}
  // Built from the kit, the draft and her own posts only: no token, account id, usernames or comments.
  function buildClaudeBrief(o) {
    var i18n = o.i18n;
    var t = i18n.t;
    // The piece is asked for in the content language, with that language's brand voice (both
    // voices, English first, for a post in both languages). Headings follow the interface.
    var langs = o.lang === 'both' ? ['en', 'es'] : [o.lang === 'es' ? 'es' : 'en'];
    var s = o.script;

    var head = [
      t('create.claude_brief_intro'),
      [t('create.brief_h_piece'), t('create.formats.' + s.kind + '.label') + ', ' + t('create.themes.' + o.idea.pillar + '.label') + ': ' + i18n.pick(s.templateName)].join('\n'),
      [t('create.brief_h_voice')].concat(langs.map(function (L) { return o.kit.brand.voice[L]; })).join('\n'),
      [t('create.brief_h_avoid')].concat(langs.reduce(function (a, L) { return a.concat(o.kit.brand.avoid[L]); }, []).map(function (x) { return '- ' + x; })).join('\n'),
    ];
    var draft = script.toText(s, i18n);
    // M3: "pulling" is ranked by reach; the brief's "worked best" means most saves and shares, so
    // the three it quotes are re-ranked by that rate (posts with no rate last).
    var byRate = (o.topPosts || []).slice().sort(function (a, b) {
      return (b.rate == null ? -1 : b.rate) - (a.rate == null ? -1 : a.rate);
    });
    var posts = byRate.slice(0, 3).map(function (p) {
      return '- ' + t('create.brief_top_post', {
        FORMAT: { key: 'create.formats.' + p.media.format + '.label' }, DATE: new Date(p.media.ts),
        CAPTION: cleanCaption(p.media.caption, 120), RATE: p.rate, REACH: p.per100 == null ? null : Math.round(p.per100),
      });
    });
    var ph = s.placeholders;
    var blanks = ph.known.map(function (p) { return '- {{' + p.id + '}}: ' + i18n.pick(p.label); })
      .concat(ph.unknown.map(function (id) { return '- {{' + id + '}}'; }));
    var tail = [
      blanks.length ? [t('create.brief_h_blanks')].concat(blanks).join('\n') : '',
      t('create.brief_no_promises'),
      t('create.claude_brief_request', { LANGUAGE: { key: o.lang === 'both' ? 'create.language_both' : 'create.language_' + o.lang } }),
    ];

    function render(postLines, draftText) {
      var parts = head.concat([t('create.brief_h_draft') + '\n' + draftText]);
      if (postLines.length) parts.push([t('create.brief_h_top_posts')].concat(postLines).join('\n'));
      return parts.concat(tail).filter(Boolean).join('\n\n');
    }

    var text = render(posts, draft);
    while (text.length > MAX_CHARS && posts.length) { posts = posts.slice(0, -1); text = render(posts, draft); }
    if (text.length > MAX_CHARS) {
      var over = text.length - MAX_CHARS;
      text = render(posts, draft.slice(0, Math.max(0, draft.length - over - 1)) + '…');
    }
    return text;
  }

  return { MAX_CHARS: MAX_CHARS, buildClaudeBrief: buildClaudeBrief };
});

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./placeholders.js'));
  else (root.OPS = root.OPS || {}).replies = factory(root.OPS.placeholders);
})(typeof self !== 'undefined' ? self : globalThis, function (placeholders) {
  'use strict';

  function anyOf(fragments) {
    return fragments && fragments.length
      ? new RegExp(fragments.map(function (f) { return '(?:' + f + ')'; }).join('|'), 'iu')
      : null;
  }

  // repliesJson: OPS_KIT.replies (replies.json without _meta)
  function compile(repliesJson) {
    return {
      intents: repliesJson.intents.slice().sort(function (a, b) { return a.priority - b.priority; }).map(function (i) {
        return { intent: i, es: anyOf(i.match.es), en: anyOf(i.match.en) };
      }),
      hints: { es: repliesJson.language_hints.es, en: repliesJson.language_hints.en },
      question: anyOf(repliesJson.question_markers),
      fallback: repliesJson.fallback,
    };
  }

  function hintLang(text, hints, uiLang) {
    var words = text.match(/[\p{L}\p{N}']+/gu) || [];
    var count = function (list) { return words.filter(function (w) { return list.indexOf(w) >= 0; }).length; };
    var es = count(hints.es);
    var en = count(hints.en);
    return es > en ? 'es' : en > es ? 'en' : uiLang;
  }

  // Reply language: the language whose patterns matched, then language_hints, then the interface
  // language (content-kit/README.md, CTO ruling 6). Replies rotate per intent, never at random.
  function suggestReply(text, o) {
    var c = o.compiled;
    var lower = String(text || '').toLowerCase();
    var rotation = Object.assign({}, o.rotation);
    var hit = null;
    for (var i = 0; i < c.intents.length && !hit; i++) {
      var ci = c.intents[i];
      var es = !!(ci.es && ci.es.test(lower));
      var en = !!(ci.en && ci.en.test(lower));
      if (es || en) hit = { intent: ci.intent, lang: es && !en ? 'es' : en && !es ? 'en' : null };
    }
    var lang = hit && hit.lang ? hit.lang : hintLang(lower, c.hints, o.uiLang === 'en' ? 'en' : 'es');

    var id = null;
    var list;
    var rotKey;
    if (hit) { id = hit.intent.id; list = hit.intent.replies; rotKey = id; }
    else if (c.question && c.question.test(lower)) { list = c.fallback.question; rotKey = '_question'; }
    else { list = c.fallback.no_match; rotKey = '_no_match'; }

    var reply = null;
    if (list.length) {
      var n = rotation[rotKey] || 0;
      reply = list[n % list.length][lang];
      rotation[rotKey] = n + 1;
    }
    return {
      intentId: id,
      lang: lang,
      text: reply,
      followUp: hit ? hit.intent.follow_up : null,
      placeholders: reply ? placeholders.list(reply) : [],
      action: hit && hit.intent.action ? hit.intent.action : null,
      rotation: rotation,
    };
  }

  return { compile: compile, suggestReply: suggestReply };
});

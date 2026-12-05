(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./placeholders.js'), require('./util.js'));
  else (root.OPS = root.OPS || {}).i18n = factory(root.OPS.placeholders, root.OPS.util);
})(typeof self !== 'undefined' ? self : globalThis, function (placeholders, util) {
  'use strict';

  var LOCALES = { es: 'es-US', en: 'en-US' };

  function other(lang) { return lang === 'es' ? 'en' : 'es'; }

  function formatNumber(n, lang, decimals) {
    var d = decimals == null ? 0 : decimals;
    return new Intl.NumberFormat(LOCALES[lang] || LOCALES.en, { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
  }

  function formatDate(d, lang, opts) {
    return new Intl.DateTimeFormat(LOCALES[lang] || LOCALES.en, opts || { day: 'numeric', month: 'long' }).format(new Date(util.parseTime(d)));
  }

  // The one time formatter (design ruling): 12-hour style in the interface locale, "7:00 PM" /
  // "7:00 p.m.". v: an hour (0-23) or "HH:MM".
  function formatTime(v, lang) {
    var h = v;
    var m = 0;
    if (typeof v !== 'number') {
      var p = /^(\d{1,2}):(\d{2})/.exec(String(v));
      if (!p) return String(v);
      h = +p[1];
      m = +p[2];
    }
    return new Intl.DateTimeFormat(LOCALES[lang] || LOCALES.en, { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(2020, 0, 6, h, m));
  }

  // Spanish writes day names in lower case ("los lunes"); the kit stores them capitalised for use
  // on their own (a heading, a list). Key prefixes of such names:
  // Relative times ("Hace 3 minutos") are written for use on their own too.
  var LOWER_MID_SENTENCE_ES = ['create.plan_days.', 'common.just_now', 'common.minutes_ago', 'common.hours_ago', 'common.days_ago',
    'create.language_es', 'create.language_en', 'create.language_both'];

  // True when {{NAME}} starts the text or a new sentence, so it keeps its capital.
  function atSentenceStart(text, name) {
    var i = text.indexOf('{{' + name + '}}');
    if (i < 0) return true;
    var before = text.slice(0, i).replace(/\s+$/, '');
    return before === '' || /[.!?¡¿]$/.test(before);
  }

  // The one place a day name is cased for its position: lower case mid-sentence in Spanish,
  // unchanged at the start of a sentence and in English.
  function caseForPosition(value, lang, sourceKey, text, name) {
    if (lang !== 'es' || typeof sourceKey !== 'string') return value;
    if (!LOWER_MID_SENTENCE_ES.some(function (p) { return sourceKey.indexOf(p) === 0; })) return value;
    return atSentenceStart(text, name) ? value : value.charAt(0).toLocaleLowerCase('es') + value.slice(1);
  }

  function nonEmpty(s) { return typeof s === 'string' && s.trim() !== ''; }

  function createI18n(strings, lang) {
    // English is the default interface; Spanish is the switch.
    var L = lang === 'es' ? 'es' : 'en';
    var missing = new Set();

    function lookup(key) {
      var node = strings;
      var parts = String(key).split('.');
      for (var i = 0; i < parts.length; i++) {
        if (!node || typeof node !== 'object') return null;
        node = node[parts[i]];
      }
      return node && typeof node === 'object' && ('es' in node || 'en' in node) ? node : null;
    }

    function pick(T) {
      if (!T) return '';
      if (nonEmpty(T[L])) return T[L];
      return nonEmpty(T[other(L)]) ? T[other(L)] : '';
    }

    // Vars may be numbers, Dates, kit texts {es, en} or string references {key, vars}.
    function resolve(v) {
      if (typeof v === 'number') return isFinite(v) ? formatNumber(v, L, Number.isInteger(v) ? 0 : 1) : t('common.not_available');
      if (v instanceof Date) return formatDate(v, L);
      if (v && typeof v === 'object' && typeof v.key === 'string') return t(v.key, v.vars);
      if (v && typeof v === 'object' && ('es' in v || 'en' in v)) return pick(v);
      if (v == null) return t('common.not_available');
      return String(v);
    }

    function t(key, vars) {
      var node = lookup(key);
      var text = node ? pick(node) : '';
      // A key the kit lacks is never shown as its name; tests/strings-usage.test.js keeps this empty.
      if (!text) { missing.add(key); return ''; }
      if (!vars) return text;
      var out = {};
      Object.keys(vars).forEach(function (k) {
        var v = vars[k];
        out[k] = caseForPosition(resolve(v), L, v && typeof v === 'object' ? v.key : null, text, k);
      });
      return placeholders.fillRuntime(text, out);
    }

    function has(key) { return !!lookup(key); }

    // The singular key is used for 1 when the kit has it; until then the plural line is shown.
    function plural(n, oneKey, manyKey) { return t(n === 1 && has(oneKey) ? oneKey : manyKey, { N: n }); }

    // A counted line: "<key>_one" when n is 1 and the kit has it, else the key itself.
    function tn(key, n, vars) { return t(n === 1 && has(key + '_one') ? key + '_one' : key, vars); }

    // An error message whose key may come from stored or cached data (a key a later kit renamed):
    // a key the kit lacks shows the generic errors.unknown text, never an empty message.
    function errorText(key, vars) {
      var text = typeof key === 'string' && key ? t(key, vars) : '';
      return text || t('errors.unknown');
    }

    return { lang: L, t: t, tn: tn, pick: pick, has: has, plural: plural, errorText: errorText, missing: missing };
  }

  return { LOCALES: LOCALES, createI18n: createI18n, formatNumber: formatNumber, formatDate: formatDate, formatTime: formatTime, caseForPosition: caseForPosition };
});

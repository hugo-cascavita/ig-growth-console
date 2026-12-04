(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./placeholders.js'));
  else (root.OPS = root.OPS || {}).i18n = factory(root.OPS.placeholders);
})(typeof self !== 'undefined' ? self : globalThis, function (placeholders) {
  'use strict';

  var LOCALES = { es: 'es-US', en: 'en-US' };

  function other(lang) { return lang === 'es' ? 'en' : 'es'; }

  function formatNumber(n, lang, decimals) {
    var d = decimals == null ? 0 : decimals;
    return new Intl.NumberFormat(LOCALES[lang] || LOCALES.es, { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
  }

  function formatDate(d, lang, opts) {
    return new Intl.DateTimeFormat(LOCALES[lang] || LOCALES.es, opts || { day: 'numeric', month: 'long' }).format(new Date(d));
  }

  function nonEmpty(s) { return typeof s === 'string' && s.trim() !== ''; }

  function createI18n(strings, lang) {
    var L = lang === 'en' ? 'en' : 'es';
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
      if (!text) { missing.add(key); return key; }
      if (!vars) return text;
      var out = {};
      Object.keys(vars).forEach(function (k) { out[k] = resolve(vars[k]); });
      return placeholders.fillRuntime(text, out);
    }

    function has(key) { return !!lookup(key); }

    function plural(n, oneKey, manyKey) { return t(n === 1 ? oneKey : manyKey, { N: n }); }

    return { lang: L, t: t, pick: pick, has: has, plural: plural, missing: missing };
  }

  return { LOCALES: LOCALES, createI18n: createI18n, formatNumber: formatNumber, formatDate: formatDate };
});

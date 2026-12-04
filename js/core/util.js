(function (root, factory) {
  var mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.OPS = root.OPS || {}).util = mod;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var DAY_MS = 86400000;
  var DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function median(a) {
    if (!a.length) return null;
    var s = a.slice().sort(function (x, y) { return x - y; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function avg(a) {
    return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null;
  }

  // Graph media -> 'REELS' | 'STORY' | 'CAROUSEL' | 'VIDEO' | 'IMAGE'
  function productType(m) {
    var p = (m.media_product_type || '').toUpperCase();
    var t = (m.media_type || '').toUpperCase();
    if (p === 'REELS' || (t === 'VIDEO' && p !== 'FEED')) return 'REELS';
    if (p === 'STORY') return 'STORY';
    if (t === 'CAROUSEL_ALBUM') return 'CAROUSEL';
    if (t === 'VIDEO') return 'VIDEO';
    return 'IMAGE';
  }

  // Graph media -> kit format id. Old feed videos count as Reels.
  function formatOf(m) {
    return { REELS: 'reel', VIDEO: 'reel', STORY: 'story', CAROUSEL: 'carousel', IMAGE: 'post' }[productType(m)];
  }

  function hashtagsOf(caption) {
    var found = String(caption || '').match(/#[\p{L}\p{N}_]+/gu) || [];
    var seen = {};
    var out = [];
    found.forEach(function (h) {
      var t = h.toLowerCase();
      if (!seen[t]) { seen[t] = true; out.push(t); }
    });
    return out;
  }

  function unix(d) { return Math.floor(new Date(d).getTime() / 1000); }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // Local calendar day as 'YYYY-MM-DD'.
  function localDay(d) {
    var x = new Date(d);
    return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate());
  }

  // 'YYYY-MM-DD' (+ optional 'HH:MM') -> local Date
  function parseLocalDay(day, time) {
    var p = day.split('-').map(Number);
    var t = (time || '00:00').split(':').map(Number);
    return new Date(p[0], p[1] - 1, p[2], t[0], t[1]);
  }

  function addDays(day, n) {
    var d = parseLocalDay(day);
    d.setDate(d.getDate() + n);
    return localDay(d);
  }

  function mondayOf(d) {
    var x = new Date(d);
    var back = (x.getDay() + 6) % 7;
    return addDays(localDay(x), -back);
  }

  function dayKeyOf(d) { return DAY_KEYS[new Date(d).getDay()]; }

  // Insight windows in unix seconds; insights lag about a day, so the window ends yesterday.
  function windows(now, rangeDays) {
    var until = unix(new Date(new Date(now).getTime() - DAY_MS));
    var since = until - rangeDays * 86400 + 1;
    return { since: since, until: until, pSince: since - rangeDays * 86400, pUntil: since - 1 };
  }

  // Deterministic generator (same constants as the original demo).
  function rng(seed) {
    var s = seed;
    return function () {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
  }

  return {
    DAY_MS: DAY_MS, DAY_KEYS: DAY_KEYS,
    esc: esc, median: median, avg: avg,
    productType: productType, formatOf: formatOf, hashtagsOf: hashtagsOf,
    unix: unix, localDay: localDay, parseLocalDay: parseLocalDay, addDays: addDays,
    mondayOf: mondayOf, dayKeyOf: dayKeyOf, windows: windows, rng: rng,
  };
});

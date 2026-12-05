(function (root, factory) {
  var mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.OPS = root.OPS || {}).util = mod;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var DAY_MS = 86400000;
  var DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

  // The one parser for Graph timestamps. Graph writes the offset without a colon
  // ("2026-12-01T15:30:00+0000"), which iOS Safari rejects; the colon goes in first.
  // Numbers and Dates pass through. -> ms, or NaN when it is not a time.
  function parseTime(v) {
    if (v == null || v === '') return NaN;
    if (typeof v === 'number') return v;
    if (v instanceof Date) return v.getTime();
    return new Date(String(v).replace(/([+-]\d\d)(\d\d)$/, '$1:$2')).getTime();
  }

  // Graph ids (media, comments, hashtags, accounts) are digits, sometimes joined by underscores.
  var ID_RE = /^[0-9]+(?:_[0-9]+)*$/;
  function validId(id) { return typeof id === 'string' && id.length <= 64 && ID_RE.test(id); }
  // Instagram usernames: letters, digits, dots and underscores, at most 30.
  function validUsername(u) { return typeof u === 'string' && /^[A-Za-z0-9._]{1,30}$/.test(u); }
  // Graph API versions look like v26.0; anything else would change the request path.
  function validApiver(v) { return typeof v === 'string' && /^v\d{1,3}\.\d$/.test(v); }

  // One cell of a tab-separated table she pastes into a spreadsheet: no tabs or line breaks, and a
  // value starting with = + - @ (a caption, say) gets a leading apostrophe so it is never a formula.
  function sheetCell(v) {
    var s = String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ');
    return /^[=+\-@]/.test(s) ? "'" + s : s;
  }

  // Aggregates skip null, undefined and NaN; with nothing left they are null, never 0.
  function numbers(a) { return (a || []).filter(function (x) { return typeof x === 'number' && isFinite(x); }); }

  function median(a) {
    var s = numbers(a).sort(function (x, y) { return x - y; });
    if (!s.length) return null;
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function avg(a) {
    var n = numbers(a);
    return n.length ? n.reduce(function (x, y) { return x + y; }, 0) / n.length : null;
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
  // The last rangeDays whole days, ending at the end of yesterday (local; today is not over), and
  // the same length before them, as unix seconds: [since, until] and [pSince, pUntil]. Always
  // exactly rangeDays * 24 h long (across a clock change the start moves by that hour). The weekly
  // report's header names these days (D14).
  function windows(now, rangeDays) {
    var until = unix(parseLocalDay(localDay(now))) - 1;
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
    parseTime: parseTime, validId: validId, validUsername: validUsername, validApiver: validApiver, sheetCell: sheetCell, median: median, avg: avg,
    productType: productType, formatOf: formatOf, hashtagsOf: hashtagsOf,
    unix: unix, localDay: localDay, parseLocalDay: parseLocalDay, addDays: addDays,
    mondayOf: mondayOf, dayKeyOf: dayKeyOf, windows: windows, rng: rng,
  };
});

(function (root, factory) {
  var mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.OPS = root.OPS || {}).placeholders = mod;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  // Only capitals, digits and underscores: "{{ }}" and "{{price}}" are left alone.
  var RE = /\{\{([A-Z0-9_]+)\}\}/g;
  var has = Object.prototype.hasOwnProperty;

  // Single pass, so a substituted value that itself contains {{X}} is never filled again.
  function fillRuntime(text, vars) {
    if (!vars) return String(text);
    return String(text).replace(RE, function (m, name) {
      return has.call(vars, name) && vars[name] != null ? String(vars[name]) : m;
    });
  }

  function list(text) {
    var out = [];
    String(text || '').replace(RE, function (m, name) {
      if (out.indexOf(name) < 0) out.push(name);
      return m;
    });
    return out;
  }

  // registry: placeholders.json entries [{id, label: T, hint: T}]
  function classify(text, registry) {
    var byId = {};
    (registry || []).forEach(function (p) { byId[p.id] = p; });
    var known = [];
    var unknown = [];
    list(text).forEach(function (id) {
      if (byId[id]) known.push({ id: id, label: byId[id].label, hint: byId[id].hint });
      else unknown.push(id);
    });
    return { known: known, unknown: unknown };
  }

  function segments(text) {
    var s = String(text || '');
    var out = [];
    var last = 0;
    var m;
    RE.lastIndex = 0;
    while ((m = RE.exec(s))) {
      if (m.index > last) out.push({ t: 'text', v: s.slice(last, m.index) });
      out.push({ t: 'ph', id: m[1] });
      last = m.index + m[0].length;
    }
    if (last < s.length) out.push({ t: 'text', v: s.slice(last) });
    return out;
  }

  // Manager fills; empty values leave the blank in place.
  function applyFills(text, fills) {
    var clean = {};
    Object.keys(fills || {}).forEach(function (k) {
      if (String(fills[k]).trim()) clean[k] = fills[k];
    });
    return fillRuntime(text, clean);
  }

  function unfilled(text) {
    return list(text).length;
  }

  return { fillRuntime: fillRuntime, list: list, classify: classify, segments: segments, applyFills: applyFills, unfilled: unfilled };
});

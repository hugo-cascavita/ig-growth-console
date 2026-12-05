const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const kit = require(path.join(ROOT, 'js', 'kit.generated.js'));
const { createI18n } = require(path.join(ROOT, 'js', 'core', 'i18n.js'));

const DAY = 86400000;
// A fixed Thursday afternoon, local time.
const NOW = new Date(2026, 11, 3, 15, 0, 0).getTime();

function i18n(lang = 'es') { return createI18n(kit.strings, lang); }

function memoryStorage(opts = {}) {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      if (opts.quota && String(v).length > opts.quota) {
        const e = new Error('full');
        e.name = 'QuotaExceededError';
        throw e;
      }
      m.set(k, String(v));
    },
    removeItem: (k) => { m.delete(k); },
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
    dump: () => [...m.values()].join('\n'),
    map: m,
  };
}

// A normalized Media item (analysis.normalize output) for direct tests.
let seq = 0;
function media(o = {}) {
  const reach = o.reach ?? 1000;
  const total = Math.round(reach * (o.rate ?? 3) / 100);
  const ts = o.ts ?? NOW - (o.ageDays ?? 5) * DAY;
  return {
    id: o.id ?? 'm' + seq++,
    format: o.format ?? 'reel',
    ts,
    reach,
    saves: o.saves ?? Math.round(total * 0.6),
    shares: o.shares ?? total - Math.round(total * 0.6),
    likes: 10, comments: 1, follows: 0,
    caption: o.caption ?? 'caption',
    permalink: o.permalink ?? null,
    tags: o.tags ?? ['#padel', '#miramarfl'],
    pillar: o.pillar === undefined ? 'club' : o.pillar,
    link: o.link ?? null,
  };
}

// An obviously fake Meta-shaped token, built at runtime so no token-like literal sits in the repo.
const FAKE_TOKEN = 'EAA' + 'x'.repeat(60);

module.exports = { FAKE_TOKEN, ROOT, kit, i18n, memoryStorage, media, NOW, DAY };

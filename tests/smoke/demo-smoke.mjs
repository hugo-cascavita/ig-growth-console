// Demo smoke test: opens index.html over file:// in headless Chrome or Edge, dumps the DOM after
// the demo has rendered, and checks Home, Create (ideas list) and Plan in English (first open) and
// Spanish. No npm dependencies. Run with `npm run smoke`.
// Set SMOKE_BROWSER to a browser path to override the search.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PAGE = pathToFileURL(join(ROOT, 'index.html')).href;
const FORBIDDEN = ['Treevita', 'apartment', 'greystar', 'multifamily', 'viral'];
const kit = createRequire(import.meta.url)(join(ROOT, 'js', 'kit.generated.js'));
const S = (lang, key) => key.split('.').reduce((o, k) => o[k], kit.strings)[lang];
// Hook lines as the DOM writes them (text nodes escape &, < and >).
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plainHooks = (lang) => kit.hooks.filter((h) => !h.placeholders.length && !/\{\{/.test(h.text.es + h.text.en)).map((h) => esc(h.text[lang]))
  .filter((t) => !kit.hooks.some((h) => esc(h.text[lang === 'en' ? 'es' : 'en']) === t));

function findBrowser() {
  if (process.env.SMOKE_BROWSER) return process.env.SMOKE_BROWSER;
  const candidates = process.platform === 'win32'
    ? [
      join(process.env.PROGRAMFILES || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe'),
      join(process.env['PROGRAMFILES(X86)'] || 'C:/Program Files (x86)', 'Google/Chrome/Application/chrome.exe'),
      join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe'),
      join(process.env['PROGRAMFILES(X86)'] || 'C:/Program Files (x86)', 'Microsoft/Edge/Application/msedge.exe'),
      join(process.env.PROGRAMFILES || 'C:/Program Files', 'Microsoft/Edge/Application/msedge.exe'),
    ]
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
      : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'];
  for (const c of candidates) {
    if (c.includes('/') || c.includes('\\')) { if (existsSync(c)) return c; continue; }
    const which = spawnSync('which', [c], { encoding: 'utf8' });
    if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
  }
  return null;
}

// Virtual time lets the demo's timers and promise chains finish before the DOM is dumped.
function dump(browser, url) {
  const profile = mkdtempSync(join(tmpdir(), 'ops-smoke-'));
  try {
    const args = [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-sync', '--enable-logging=stderr', '--v=0',
      `--user-data-dir=${profile}`, '--virtual-time-budget=10000', '--window-size=375,812',
      '--dump-dom', url,
    ];
    if (process.platform === 'linux') args.unshift('--no-sandbox');
    const r = spawnSync(browser, args, { encoding: 'utf8', timeout: 60000, maxBuffer: 64 * 1024 * 1024 });
    if (r.error) throw r.error;
    return { dom: r.stdout || '', log: r.stderr || '' };
  } finally {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

const count = (dom, id) => (dom.match(new RegExp(`data-testid="${id}"`, 'g')) || []).length;

// expect: {screen, lang, texts, counts: {testid: [min, max]}, hooks: 'en' | 'es'}
function check(name, { dom, log }, expect) {
  const failures = [];
  if (!dom.includes(`data-testid="screen-${expect.screen}"`)) failures.push(`no data-testid="screen-${expect.screen}"`);
  for (const [id, [min, max]] of Object.entries(expect.counts || {})) {
    const n = count(dom, id);
    if (n < min || n > max) failures.push(`${id} count is ${n}, expected ${min}..${max}`);
  }
  if (expect.hooks) {
    const other = expect.hooks === 'en' ? 'es' : 'en';
    if (!plainHooks(expect.hooks).some((t) => dom.includes(t))) failures.push(`no ${expect.hooks} hook on the page`);
    const wrong = plainHooks(other).filter((t) => dom.includes(t));
    if (wrong.length) failures.push(`${other} hook on the page: "${wrong[0]}"`);
  }
  if (!new RegExp(`<html[^>]*lang="${expect.lang}"`).test(dom)) failures.push(`<html lang> is not "${expect.lang}"`);
  for (const text of expect.texts) if (!dom.includes(text)) failures.push(`missing text "${text}"`);
  for (const word of FORBIDDEN) if (dom.toLowerCase().includes(word.toLowerCase())) failures.push(`DOM contains "${word}"`);
  // Chrome logs every console message (errors, CSP violations, uncaught exceptions) as a
  // ":CONSOLE" line at INFO level. The app logs nothing on a clean run, so any such line fails.
  const consoleLines = log.split(/\r?\n/).filter((l) => /:CONSOLE[:(]|Content Security Policy/.test(l));
  for (const l of consoleLines) failures.push(`console: ${l.trim().slice(0, 240)}`);
  if (failures.length) {
    console.error(`FAIL ${name}`);
    for (const f of failures) console.error(`  - ${f}`);
    return false;
  }
  console.log(`ok   ${name}`);
  return true;
}

const browser = findBrowser();
if (!browser) {
  console.error('No Chrome or Edge found. Install one or set SMOKE_BROWSER to its path.');
  process.exit(1);
}
console.log(`browser: ${browser}`);
console.log(`page:    ${PAGE}`);

const HOME = { screen: 'home', counts: { 'keep-item': [1, 9], 'stop-item': [1, 9], 'pull-item': [3, 3] } };
const IDEAS = '#/create/ideas?format=reel&pillar=aprende';
const results = [
  check('demo first run: English Home', dump(browser, PAGE), { ...HOME, lang: 'en', texts: [S('en', 'home.keep_title'), S('en', 'nav.home')] }),
  check('#/home in Spanish (?lang=es)', dump(browser, `${PAGE}?lang=es#/home`), { ...HOME, lang: 'es', texts: [S('es', 'home.keep_title'), S('es', 'nav.home')] }),
  check('Create ideas in English', dump(browser, `${PAGE}${IDEAS}`), { screen: 'create', lang: 'en', counts: { 'idea-card': [3, 5] }, hooks: 'en', texts: [S('en', 'create.label_why')] }),
  check('Create ideas, Spanish interface: English hooks, Spanish labels', dump(browser, `${PAGE}?lang=es${IDEAS}`),
    { screen: 'create', lang: 'es', counts: { 'idea-card': [3, 5] }, hooks: 'en', texts: [S('es', 'create.label_why')] }),
  check('Plan in English', dump(browser, `${PAGE}#/plan`), { screen: 'plan', lang: 'en', texts: [S('en', 'nav.plan')] }),
  check('Plan in Spanish', dump(browser, `${PAGE}?lang=es#/plan`), { screen: 'plan', lang: 'es', texts: [S('es', 'nav.plan')] }),
];
process.exit(results.every(Boolean) ? 0 : 1);

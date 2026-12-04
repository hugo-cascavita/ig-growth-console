// Demo smoke test: opens index.html over file:// in headless Chrome or Edge, dumps the DOM after
// the demo has rendered, and checks Home. No npm dependencies. Run with `npm run smoke`.
// Set SMOKE_BROWSER to a browser path to override the search.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PAGE = pathToFileURL(join(ROOT, 'index.html')).href;
const FORBIDDEN = ['Treevita', 'apartment', 'greystar', 'multifamily', 'viral'];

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

function check(name, { dom, log }, expect) {
  const failures = [];
  if (!dom.includes('data-testid="screen-home"')) failures.push('no data-testid="screen-home"');
  if (count(dom, 'keep-item') < 1) failures.push('no keep-item');
  if (count(dom, 'stop-item') < 1) failures.push('no stop-item');
  if (count(dom, 'pull-item') !== 3) failures.push(`pull-item count is ${count(dom, 'pull-item')}, expected 3`);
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
  console.log(`ok   ${name} (keep ${count(dom, 'keep-item')}, stop ${count(dom, 'stop-item')}, pull ${count(dom, 'pull-item')})`);
  return true;
}

const browser = findBrowser();
if (!browser) {
  console.error('No Chrome or Edge found. Install one or set SMOKE_BROWSER to its path.');
  process.exit(1);
}
console.log(`browser: ${browser}`);
console.log(`page:    ${PAGE}`);

const results = [
  check('demo first run, Spanish', dump(browser, PAGE), { lang: 'es', texts: ['Sigue haciendo esto', 'Inicio'] }),
  check('#/home in English (?lang=en)', dump(browser, `${PAGE}?lang=en#/home`), { lang: 'en', texts: ['Keep doing this', 'Home'] }),
];
process.exit(results.every(Boolean) ? 0 : 1);

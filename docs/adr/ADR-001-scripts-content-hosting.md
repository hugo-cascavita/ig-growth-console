# ADR-001: How the Content Studio writes scripts, loads its content and gets onto her phone

**Status:** accepted. Approved by the Chairman on 2026-12-04 ("Approve all"): v1 writer with no AI server, GitHub Pages as the host (Chairman, same day: "we are keeping it in github, forget cloudfare"), to be switched on only with his word after the merge, key remembered on her phone, thumbnails from Instagram, branch protection on `main`. Whether the repo stays public is still open.
**Date:** 2026-12-04

### Context
- **Who uses it:** one non-technical social media manager at Open Padel, mostly on her phone, mostly in Spanish.
- **What exists today:** an 835-line, single-file analytics page that calls only `graph.facebook.com` with a Page token kept in the browser.
- **Content:** the CMO's content kit is about 467 KB of JSON: templates, hooks, captions, hashtags, replies and every interface string in Spanish and English.
- **Hard rules:**
  - No AI key anywhere and no server.
  - The page must still open by double-click or from one link.
  - The token stays in her browser only.
  - The repo is public.

### Decision 1: How ideas and scripts are written in v1
**Decided:** the CEO's recommendation, confirmed.
- **(a) Built-in generator.** The page picks 3 to 5 templates of the chosen format and theme from the CMO's kit, attaches a matching hook, and ranks them using her own results: saves and shares per 100 people reached, best format, best time slot, other clubs' best posts and hashtags she looked up. It then assembles the full script: hook, beats with seconds, on-screen text, shot list, caption, 5 hashtags and best time. It works offline, costs nothing, gives the same answer for the same inputs (so it can be tested), and never invents prices or dates. Blanks such as `{{PRICE}}` stay visible until she fills them in.
- **(b) "Write it with Claude".** This copies one complete brief to her clipboard: the brand voice in her language, words to avoid, the chosen template and hook, her top 3 posts with their numbers, and the list of blanks. She pastes it into claude.ai under the company's own account. Nothing is sent from the page.

**Later phase, not built now:** a small server, for example one Cloudflare Worker, that holds an Anthropic key and returns the finished text inside the app, so she skips the copy and paste.
- **Cost:** on Claude Sonnet 5.5 ($2 per million input tokens, $10 per million output) one script is about 5k tokens in and 2k out, roughly $0.03. 200 scripts a month is about $6. With hosting on a free tier, that is **$5 to $20 a month**.
- **What it brings with it:** a second network destination, an access control so strangers cannot spend the key, and someone who owns the key and the bill.
- **Condition:** it needs the Chairman's OK on cost and hosting.

**Rejected:**
- AI key pasted into the page or kept in the repo: forbidden, and anyone with the file or the repo could spend it.
- Chrome's on-device AI: not available on most phones, Spanish quality unknown. Not verified today.
- Server with a key now: the Chairman has not approved cost or hosting.

### Decision 2: How the page loads the kit and how the code is laid out
**Decided:**
- **Kit loading.** `scripts/build-kit.mjs` (Node, no dependencies) reads `content-kit/**/*.json`, plus the voice and words-to-avoid sections of `BRAND.md`.
  - It checks the kit: every id resolves; every text has both `es` and `en`; Reel beats are contiguous and end at `length_seconds`; no text contains "viral".
  - It writes one file, `js/kit.generated.js`, containing `window.OPS_KIT = {…}`, about 380 KB minified.
  - The generated file is committed. CI runs `node scripts/build-kit.mjs --check` and fails if the committed file differs from a fresh build.
- **Code layout.** index.html plus a few plain `.js` files loaded with classic `<script src>` tags, plus one CSS file. No framework, no bundler.
  - Classic scripts load from `file://`. `fetch()` of local files and `type="module"` scripts do not, so neither is used.
  - Each core file ends with a small wrapper: `module.exports` under Node, `window.OPS.x` in the browser. That way `node --test` can `require()` the pure functions directly.
  - With all scripts in separate files, a real Content Security Policy becomes possible; see Decision 6.

**Rejected:**
- Inlining the kit into index.html: a 500 KB file that is painful to review and to hand over.
- `fetch()` of the JSON: fails on `file://`.
- Keeping one single file: cannot be unit-tested without a browser and rules out a strict CSP.
- npm bundler or framework: adds tooling the person taking over would have to learn.

**What this costs us:** the double-click copy must be the whole folder (a zip), not index.html alone. SETUP.md changes to "send the link, or the zipped folder".

### Decision 3: Storage in the browser
A new set of keys. The old key `igc_state_v1` is migrated once and then deleted.

| Key | Content | In backup? |
|---|---|---|
| `ops_token` | the Page token, a plain string. Written to `sessionStorage` instead if she unticks "Remember on this phone" | **Never**. The backup code never reads this key. |
| `ops_data_v1` | `{schema:1, settings:{lang:'es', range:28, apiver:'v26.0', igid, onboarded}, ideas:[Idea], plan:[PlanEntry], lists:{peers:[handle], hashtagLog:[{igid,tag,t}], hashtagCache:{tag:{t,top,recent}}, snapshots:[{date,followers,media}], rotation:{replies:{intentId:n}, hashtags:{pillar:[lastSets]}}}}` | Yes, the whole value |
| `ops_cache_v1` | `{schema:1, igid, savedAt, sections:{profile, totals, prevTotals, reachByFollowType, followerSeries, reachSeries, online, demographics, media(trimmed), peers, pending, tagged}, sectionSavedAt:{…}}` | No (it can be rebuilt) |

Rules:
- Demo data is never written to `ops_data_v1` or `ops_cache_v1`.
- The cache belongs to one `igid` and is wiped on Disconnect.
- A test asserts that the serialized cache and the backup never contain the token string. This matters because Graph `paging.next` URLs contain it.
- Shapes of `Idea` and `PlanEntry` are in the blueprint.

**Migration on first load:** if `igc_state_v1` exists and `ops_data_v1` does not:
- `token` goes to `ops_token`.
- `igid`, `range`, `hashtagLog` and `snapshots` go into `ops_data_v1`.
- `apiver` is moved to `v26.0` if it was the old default `v23.0`.
- The Treevita peers in `competitors` are dropped.
- The old key is then deleted.

### Decision 4: Phone home screen and weak signal
**Decided:**
- **Install:** `manifest.webmanifest` with `name`, `short_name`, `start_url: "./"`, `display: "standalone"`, `theme_color` set to the logo navy from `tokens.css`, and 192 px and 512 px PNG icons plus a maskable 512. Also `apple-touch-icon` (180 px) for iPhone.
  - Chrome's install criteria require only HTTPS and a manifest with name, start_url, display and 192 and 512 icons. A service worker is not listed (web.dev, checked 2026-12-04).
- **Weak signal:** on open, the page draws the last loaded data from `ops_cache_v1` straight away and shows "Actualizado hace X". It refreshes in the background and replaces each section only when that section loads successfully. If a load fails, she sees `app.offline_banner`.
- **No service worker in v1.**
  - A service worker cannot run on `file://`.
  - On the hosted site it would only help when there is no signal at all.
  - It adds a stale-version problem for someone who cannot clear caches.
  - The API puts `access_token` in GET URLs, so a careless worker could save the token to disk.
- **If a worker is added later:** it handles same-origin GETs only, `return`s without calling `respondWith` for anything cross-origin, and uses network-first for HTML.
- **All Graph calls** use `fetch(url, {cache:'no-store'})`, so responses whose URLs contain the token are not kept in the browser's HTTP cache.

**Rejected:**
- A caching service worker now: complexity and token-in-URL risk for a no-signal case nobody has asked for.
- IndexedDB: localStorage's roughly 5 MB is enough at this size.

### Decision 5: Hosting for her phone (a proposal; nothing gets switched on)

| | GitHub Pages (this repo) | **Cloudflare Pages** | Netlify |
|---|---|---|---|
| Monthly cost | $0 | $0 (500 builds/month, 1 at a time) | Free plan has 300 credits; bandwidth costs 20 credits/GB; next tier $9/month |
| Must the repo stay public? | **Yes** on GitHub Free. Private repos need Pro, Team or Enterprise. | **No.** Private repos supported, or upload without git. | Free: "private organization repos" is listed only under Pro |
| Origin (who shares her browser storage) | `hugo-cascavita.github.io` is **shared with every other Pages site on that account** unless a custom domain is set | Its own `<project>.pages.dev` | Its own `<site>.netlify.app` |
| Real security headers (CSP, frame-ancestors) | No header file; meta tag only (my understanding, not re-checked today) | Yes, `_headers` file, up to 100 rules | Yes, `_headers` (not re-checked today) |
| Vendor's own caution | "shouldn't be used for sensitive transactions like sending passwords" | none found | none checked |
| Who controls it | owner of the GitHub account | owner of the Cloudflare account | owner of the Netlify account |
| Custom domain | yes | yes (100 per project) | yes |
| New account needed | no | yes, Cloudflare (free) | yes |

**Token privacy is the same on every host.** The token is typed into her browser and sent only to `graph.facebook.com`; the host never receives it. What the host does control is the code. Anyone who can push to the deployed branch, or who controls the host account, could ship a page that steals the token.
- **Mitigations:** branch protection on `main` (changes only through a reviewed pull request), and the deploy builds from `main` only.

**Recommendation:** Cloudflare Pages, connected to this repo through the Cloudflare GitHub app with "Only select repositories". Deploy `main` only, with no build command, because the generated kit file is committed.
- **Fallback:** if the Chairman does not want another account, GitHub Pages with a custom subdomain such as `studio.<club domain>`, so the app gets its own origin.

**Chairman's decision (2026-12-04): GitHub Pages. Cloudflare is dropped.** What follows from it:
- The repo stays public while it is on the free GitHub plan (a private repo with Pages needs a paid plan).
- No `_headers` file. The security policy is the meta tag in `index.html` only; `frame-ancestors` cannot be set, so the page also refuses to run inside a frame with a small script check.
- At `hugo-cascavita.github.io/ig-growth-console/` the saved key shares browser storage with any other Pages site of the same account. Today there is none. A custom subdomain (for example `studio.<club domain>`) gives the app its own address and removes this; recommended before other Pages sites are added to the account.
- Branch protection on `main` before Pages is switched on.

### Decision 6: Security posture
1. **Token at rest.** The token is a non-expiring Page token that can post comments as the club and read its stats. In localStorage, anyone holding the unlocked phone or using the same browser profile can extract it.
   - Mitigations: a "Remember on this phone" switch (off means sessionStorage), one-tap Disconnect, the requirement of a phone lock screen, and an "if the phone is lost" line in SETUP.md (the admin revokes the app in Facebook settings).
   - On `file://`, every local HTML file opened in that browser shares one storage area. A hosted origin isolates it, which is a reason to prefer hosting.
2. **XSS surface.** Captions, comments, usernames, peer posts and hashtag results are written by strangers.
   - Rule: data is never inserted with `innerHTML`. Use `textContent` or a tiny element-builder helper. Placeholder highlighting is built from segments, not HTML.
   - Links: only `https://www.instagram.com/` permalinks. Images: only `https:` URLs.
   - Today's code escapes consistently with `esc()` (`index.html:310`), but the new screens will triple the rendering code.
3. **CSP.** Once all JavaScript is in external files, a meta CSP is feasible:
   `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://*.cdninstagram.com https://*.fbcdn.net; connect-src https://graph.facebook.com; object-src 'none'; base-uri 'none'; form-action 'none'`
   - Inline `style=""` attributes are why `style-src` keeps `'unsafe-inline'`.
   - `frame-ancestors` cannot be set from a meta tag, so it goes in Cloudflare `_headers`.
   - QA must confirm that `'self'` lets scripts load on `file://` in Chrome and Edge; if not, add `file:` to `script-src`.
4. **Network destinations.** Data calls go only to `graph.facebook.com`. However, post thumbnails already load from Instagram's image servers today (`index.html:718`), and links open instagram.com and claude.ai. These are image loads and user-initiated navigation, with no token involved. The Chairman should know that "only graph.facebook.com" means data calls, not images.
5. **What a hosted origin changes compared with `file://`:**
   - Better: its own isolated storage, HTTPS, install to the home screen, the share sheet, and real security headers.
   - New risks: whoever controls the host account or `main` controls the code, and the site is public. It is harmless without a token; add `noindex`.
   - Storage on the hosted site is separate from the `file://` copy, so she moves her ideas with Download backup / Restore and pastes the key again.

### Consequences
- **Easier:** testing the generator in Node; CMO edits to the kit flow in through one command; phone install; real security headers on the hosted site.
- **Harder:** the hand-over is a folder, not one file; there is one generated file to keep in sync (CI enforces it); kit changes need `node scripts/build-kit.mjs` before committing.
- **Running cost:** $0 a month. About $5 to $20 a month only if the server-with-key phase is approved.
- **What would force a revisit:**
  - Meta removes CORS on the Graph API, or `online_followers`.
  - She needs the tool with no signal at all, which would mean adding a service worker.
  - More than one manager, which would mean shared plans and therefore a server and database.
  - The Chairman approves the AI server.

### Decisions the Chairman owes
1. Do you approve the built-in script writer plus the "Write it with Claude" copy button as the v1, with no AI server and no AI cost?
2. Should we come back later with a costed proposal for an AI server (about $5 to $20 a month)?
3. May we host the app as a website on Cloudflare Pages, free, under a Cloudflare account the company owns?
4. If not Cloudflare: GitHub Pages with a custom subdomain, which keeps the repo public?
5. Should the GitHub repo stay public?
6. May the manager keep the connection key remembered on her phone (yes), or must she paste it each time she opens the app (no)?
7. Do you accept that post thumbnails load from Instagram's image servers, in addition to the data calls to Meta?

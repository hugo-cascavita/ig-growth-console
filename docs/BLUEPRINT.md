# Feature blueprint: Open Padel Content Studio

Written by solution-architect, 2026-12-04. CTO rulings on its open questions are at the end.

## Patterns to mirror (from `index.html`)
- API layer: `rawFetch`/`api`/`apiBatch`/`paginate` at `index.html:337-371`. **Keep as is**, with three changes:
  - add `{cache:'no-store'}`;
  - default `apiver` becomes `v26.0`;
  - errors are mapped to `errors.*` keys by code: 190 → `expired_key`/`invalid_key`; 4, 17 or 32 → `too_many_requests`; 100 → `metric_gone`.
- Dropping metrics Meta rejects: `insightsTotals` at `:373-390`. **Keep.** Change the list: remove `profile_views` and `website_clicks` (see C), add `reposts`. Add one call for `reach` with `breakdown=follow_type, metric_type=total_value` to get account-level reach from non-followers.
- `insightsSeries` (30-day chunks) `:391-402`, `windows()` `:475`, the loaders `:480-593`, `summarizeAccount` `:548`, `slotStats`/`ownHashtagStats` `:600-608`, `productType` `:322`, `hashtagsOf` `:331`, `median`/`avg` `:332`: **keep the logic**. Move the helpers into `js/core/util.js`.
- Demo routing (URL → body) `:406-472`: **keep the shape and replace the data**. Reset `seed` at the start of each refresh so demo numbers are deterministic. Today the seed is global, `:405`.
- `media[].ins` field names `:519-530`: keep.
- **Replace:**
  - all markup and CSS;
  - the tabs and `showTab`;
  - `buildInsights` `:612` → `analysis.whatToDo`;
  - `suggestReply` `:741` → `replies.suggestReply`;
  - `buildReport` `:752` → string-based report;
  - `loadState`/`saveState` `:293-303` → `storage.js`;
  - export/import `:823-825`;
  - the demo default peers `:805`.

## File layout

```
index.html                 shell: header (language switch), <main>, bottom nav (5: Inicio, Crear, Plan, Resultados, Más), CSP meta, manifest link, <script src> in order
manifest.webmanifest
_headers                   Cloudflare Pages security headers
assets/icons/icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png   (from content-kit/brand/open-padel-avatar-512.png)
css/app.css                imports nothing; index.html also links content-kit/brand/tokens.css
js/kit.generated.js        GENERATED. window.OPS_KIT = {strings, pillars, hooks, reels, posts, stories, captions, hashtags, replies, placeholders, peers, brand:{voice:{es,en}, avoid:{es,en}}, version}
js/core/util.js            esc, median, avg, productType→format id, hashtagsOf, dates
js/core/i18n.js
js/core/placeholders.js
js/core/analysis.js
js/core/ideas.js
js/core/script.js
js/core/replies.js
js/core/brief.js
js/core/plan.js
js/core/storage.js
js/api.js                  moved from index.html
js/demo.js                 padel demo responder
js/screens/home.js, create.js, plan.js, results.js, posts.js, peers.js, hashtags.js, comments.js, report.js, advanced.js, connect.js
js/app.js                  state, router (hash-based: #home, #create?...), cache load/save, wiring
scripts/build-kit.mjs      build + --check + kit validation
tests/*.test.js            node:test, one per core module + kit.test.js + strings-usage.test.js
tests/smoke/demo-smoke.mjs headless Chrome/Edge --dump-dom check
package.json               {"private":true,"scripts":{"build":"node scripts/build-kit.mjs","check":"node scripts/build-kit.mjs --check","test":"node --test tests/"}}  no dependencies, no "type"
.github/workflows/ci.yml   setup-node (dev machine major), npm run check, npm test, smoke
```

Wrapper used by every core file:

```js
(function (root, factory) {
  var mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.OPS = root.OPS || {})['i18n'] = mod;
})(typeof self !== 'undefined' ? self : globalThis, function () { /* ... */ return { t: t }; });
```

Core modules take the kit and data as arguments; there are no globals inside them.

## Module contracts

**i18n.js**
- `createI18n(strings, lang = 'es') -> { lang, t(key, vars?) -> string, pick(T) -> string, has(key) -> bool, missing: Set }`
- `t('create.why_best_post', {POST_TITLE, RATE})` looks up the dotted path and uses `lang`, then the other language, then the key itself (recording it in `missing`). It then applies `placeholders.fillRuntime`.
- `pick({es, en})` uses the same fallback for kit texts and never returns an empty string.
- `formatNumber(n, lang, decimals)` and `formatDate(d, lang, opts)` use `Intl` with locale `es-US` or `en-US`.
- `plural(n, oneKey, manyKey)`.
- The chosen language is stored in `settings.lang`, and the page sets `<html lang>`.

**placeholders.js**: only `/\{\{([A-Z0-9_]+)\}\}/g`.
- `fillRuntime(text, vars) -> string`: replaces only the names present in `vars`, in a single pass, so substituted values are never scanned again. Used **only** on strings.json text.
- `list(text) -> string[]`: unique names in order of appearance.
- `classify(text, registry) -> { known: [{id, label: T, hint: T}], unknown: [id] }`. `registry` is placeholders.json; an unknown name is a kit bug.
- `segments(text) -> [{t:'text', v} | {t:'ph', id}]`: used to render highlights without HTML.
- `applyFills(text, fills: {ID: value}) -> string`.
- `unfilled(text, registry) -> number`.

**analysis.js**
- `normalize(rawMedia, followers, kit) -> Media[]`. `Media = {id, format: 'reel'|'carousel'|'post'|'story', ts, reach, saves, shares, likes, comments, follows, caption, tags, pillar|null, link: {ideaId, templateId, hookType}|null}`.
  - `pillar` comes from the post's link if it has one, otherwise from the first tag that matches a `pillar_*` hashtag set, otherwise null.
- `rate(m) = (saves + shares) / reach * 100`; `per100Followers(m) = reach / followers * 100`.
- `whatToDo(media, {followers, now, T = THRESHOLDS}) -> {status: 'ok'|'too_few', n, baseline: {rate, reach}, keep: Finding[], stop: Finding[], unclear: Finding[], pulling: TopPost[]}`.
  - `Finding = {dimension: 'format'|'pillar'|'slot'|'hashtag_count'|'hook_type', value, n, groupRate, lift, belowShare}`. Each finding comes with a `stringKey` and `vars`.
- **Eligible posts:** reach > 0, at least 48 h old (Meta's delay), posted within the last 90 days.
- **Groupings:**
  - slot = weekday or weekend × part of day (morning 6-12, midday 12-17, evening 17-22, night);
  - hashtag count = 0, 1-5, 6 or more;
  - hook_type = linked posts only.
- **THRESHOLDS** (exported, tunable):

| Rule | Value | Why |
|---|---|---|
| Minimum eligible posts before saying anything | 12 | About 3 weeks at the playbook's 3-4 posts a week. Below this, show "not enough posts yet to tell". |
| Keep doing | group n ≥ 5 and group median rate ≥ 1.25 × account median | 5 matches the kit's own "fewer than 5 posts is only a hint" (`posts.small_sample`). Medians stop a single standout post from deciding the result. |
| Stop doing | group n ≥ 8, group median ≤ 0.75 × account median, ≥ 70% of the group's posts below the account median, and not the only group in its dimension | A wrong "stop" costs more than a wrong "keep", so it needs a larger and more consistent sample ("said kindly, only when the sample is big enough"). |
| Unclear | below those sizes or between 0.75× and 1.25× | Uses `posts.insight_no_difference`, or "not enough yet" with n. |
| Shown at most | 3 keep, 2 stop | Keeps the phone screen readable. |
| Pulling people in | top 3 by reach per 100 followers, then by saves and shares per 100 people reached, among posts with reach ≥ 0.5 × median reach (`analysis.pulling`; see CTO ruling 12) | Stops tiny-reach posts with a high rate from winning. The reason line uses the stronger signal: rate ≥ 1.5 × baseline, else reach per 100 followers ≥ 100 ("reached people who don't follow you yet", `posts.col_reach_vs_followers_help`). The account-level non-follower share from `follow_type` is shown as a header figure. Meta gives no per-post follower/non-follower split. |

The 1.25 and 0.75 cut-offs are my assumption, not a measured result; tune them after a month of real data.

**ideas.js**
- `rankIdeas({format, pillar | 'surprise', lang, kit, analysis, peersTop, researchedTags, recentUse, season, seed}) -> Idea[3..5]`.
- `Idea = {id: templateId + ':' + hookId, templateKind, templateId, hookId, format, pillar, score, why: {key, vars}, basedOn: {key, vars}}`.
- **Candidates:** templates of the chosen format and pillar. For "surprise", the pillar is the top keep pillar, otherwise the kit `share` most under-used in this month's plan.
- **Hook choice:** a hook with the same pillar whose `formats` include the chosen format. Prefer `type` ∈ `template.hook_types`, then hook types with a keep lift, and exclude hooks used in the last 30 days.
- **Scoring:**

| Signal | Points | why_* key |
|---|---|---|
| Pillar and format match a "pulling" top post | +3 | `create.why_best_post` (POST_TITLE = first 60 characters of the caption, RATE) |
| Format is a keep finding | +2 × lift | `why_best_format` |
| A peer's top post is in the same pillar | +1.5 | `why_peer_post` |
| Pillar matches a hashtag she looked up | +1 | `why_hashtag` |
| Seasonal rule matches | +1 | `why_seasonal` + `season_reasons.*` |
| No account data | kit share / 100 only | `why_starter` |
| Template used in the last 21 days | −2 | — |

- **Why line:** the positive signal with the most points; ties go in table order. `why_best_slot` is used in the script's best-time line, not for ranking.
- **More ideas:** `seed + 1`, excluding ideas already shown.
- **"Make another like this":** opens `#create?format=&pillar=&basis=<mediaId>`, which forces the top-post signal.

**script.js**
- `assembleScript({kind, template, hook, lang: 'es'|'en'|'both', kit, ctx: {bestTime, ownTagRanking, recentTagSets}}) -> Script`.
- `Script = {kind, lang, hook, beats[{start, end, action, onScreen, voiceover}] | slides[] | frames[], shotList, audio, caption, cta, hashtags[], bestTime: {dayKey, time, source} | null, placeholders: {known, unknown}, consentNote, length: {key, n}}`.
- **Hook:** the chosen hook replaces `template.hook`.
- **Caption:** `captions.templates[caption_template_id].body`. If null: a `first_lines` entry from the same pillar (rotated), a blank line, the hook, a blank line, then `cta_library[cta_id]`.
  - With `lang 'both'`: Spanish caption, blank line, English caption. Everything else follows the interface language.
- **Stories** have no caption or hashtags.
- `buildHashtags({pillar, lang, kit, ownRanking, recent}) -> string[5]`:
  - 2 from `local_*`, 2 from `padel_general_es` or `padel_general_en` (one of each for 'both'), 1 from `pillar_<pillar>`;
  - inside each set, tags with an above-median reach in her own ranking (n ≥ 2) come first, then a rotation offset;
  - reject a set of 5 identical to the last generated one;
  - never more than `rules.per_post_max`.
- Best time is one rule for every screen (`analysis.bestTime(posts, online) -> {dow, hr, avg, n, source: 'posts'|'online', dayKey, time} | null`, called through `results.shared.bestTime(ctx, now)` by the script, the plan add sheet, the weekly report and Results); see CTO ruling 14. `script.bestTimeText(bt, i18n, postsKey)` words it:
  - first choice: her best posting slot with n ≥ 3 (`analysis.BEST_SLOT_MIN_N`);
  - otherwise: the followers-online peak hour, in followers-online wording (`results.sowhat_online`);
  - otherwise null, which shows `create.best_time_unknown`.
- `toText(script, i18n) -> string`: for copy, share and print. Copying warns (`create.placeholder_warning`) when `unfilled > 0`.

**replies.js**
- `compile(repliesJson) -> Compiled`: regexes built with `iu`, intents sorted by `priority`.
- `suggestReply(text, {compiled, rotation}) -> {intentId | null, lang, text | null, followUp: T | null, placeholders: [], action: 'hide_or_report' | null, rotation}`.
- No suggested reply carries a price or a price fill-in (Chairman, 2026-12-05): a price question gets a reply that points to a DM or Playtomic. `scripts/build-kit.mjs` refuses a kit whose reply or fallback text (es or en) has `{{PRICE}}` or a currency sign before a digit, an intent that lists PRICE in `placeholders`, or a follow-up note with `{{PRICE}}` (a note may say "price" in words). PRICE stays a placeholder for scripts and captions.
- **Order:** lower-case the comment; the first intent (lowest priority number) with any fragment matching in either language wins.
- **Reply language:** always English (`lang: 'en'`), whatever the comment's or the interface's language (ruling 6, changed 2026-12-04).
- **Rotation:** `rotation[intentId]` increments and the reply is `replies[i % len]`. Deterministic.
- **Spam** (`replies: []` with `action`): `text = null`, show `followUp` only, no Post button.
- **No intent matched:** `fallback.question` if any `question_markers` match, otherwise `fallback.no_match`, both rotated.
- **Placeholders:** Post stays disabled while a placeholder remains.

**brief.js**
- `buildClaudeBrief({lang, idea, script, kit, topPosts, i18n}) -> string`, at most 8,000 characters; top posts are trimmed first if it runs over. Contents in order:
  1. `create.claude_brief_intro`
  2. format and theme names
  3. brand voice for `lang` (`OPS_KIT.brand.voice`)
  4. words to avoid
  5. the draft from `toText(script)`
  6. top 3 posts: format, date, first 120 characters of the caption, rate per 100, reach per 100 followers
  7. the blanks with their labels ("leave these in {{ }}")
  8. a line that it must not promise results or virality
  9. `create.claude_brief_request` with LANGUAGE
- It must never include the token, the igid, or other people's usernames or comments.

**plan.js**
- `Idea` (saved) = `{id, createdAt, kitVersion, format, pillar, templateKind, templateId, hookId, lang, caption, hashtags, fills: {}, status: 'saved'|'filmed'|'posted', why}`. Ids plus a text snapshot, so later kit edits do not change saved ideas.
- `PlanEntry = {id, date: 'YYYY-MM-DD', time: 'HH:MM' | null, ideaId, format, pillar, status: 'planned'|'filmed'|'posted'|'skipped', mediaId: string | null, postedAt: ISO | null, result: {reach, rate, per100Followers, capturedAt} | null}`.
- `weekView(entries, weekStartISO)`, `monthView(entries, 'YYYY-MM')`: return grid cells containing entries plus suggested slots. Weeks start on Monday (`create.plan_days`).
- `suggestSlots({bestTime, online, rhythm, existing, weekStart}) -> [{date, time, format}]`:
  - default rhythm from the playbook: 2 Reels, 2 carousels or posts, Stories on 5 days (`create.plan_rhythm`);
  - at most one feed post per day.
- `rhythmProgress(entries, weekStart, rhythm) -> {reel: {planned, posted, target}, carousel: …, storyDays: …}`.
- `matchPosted(entry, media, savedCaption) -> Candidate[]`:
  - same format (reel↔REELS, carousel↔CAROUSEL_ALBUM, post↔IMAGE), posted within ±48 h of the planned date and time, mediaId not already linked;
  - score = time closeness + word overlap between the saved caption and the post caption (first 60 characters);
  - the UI preselects the best match, she confirms or chooses "not yet";
  - Stories are marked posted without a link.
- `attachResults(entries, media, followers)`: stores the result once the post is at least 48 h old. Linked posts feed `hook_type` and exact `pillar` into the analysis.

**storage.js**
- `createStore(storageLike, sessionLike) -> {load(), save(data), getToken(), setToken(t, remember), clearToken(), migrateFromV1(), exportBackup() -> string, importBackup(str) -> data | throws 'backup_invalid', loadCache(igid), saveCache(c), eraseAll()}`.
- Storage-full errors are reported as `errors.storage_full`.

## Demo data (padel; made-up numbers, no real names)
- **Profile:** `club.padel.demo`, "Club de Pádel (ejemplo)", 2,340 followers, 180 posts.
- **Posts:** 60 posts over 90 days. Captions are built from kit hooks and first lines, with tags from the kit sets so pillars can be classified. Patterns planted so every Home section shows something:
  - aprende Reels: rate about 2× the median, n ≥ 6 → keep;
  - reserva single photos: rate about 0.5×, n = 9, 8 of them below the median → stop;
  - comunidad Reels: reach of 150-300 per 100 followers → pulling people in;
  - torneos: n = 3 → "not enough yet";
  - 2 posts less than 48 h old → excluded.
- **Account insights:** `reach` by `follow_type` (about 60% non-followers); no `profile_views` (to match live).
- **Followers online:** peaks at 7-9 and 18-21 local time.
- **Demographics:** Miramar, Pembroke Pines, Weston, Hollywood, Fort Lauderdale, Miami; ages 25-34 and 35-44 the largest groups.
- **Comments** (Spanish and English), one per intent family: price, booking, kids, adult classes, tournament, hours, location, spam (no reply), thanks, a question no intent matches, and "gracias, cuánto cuesta?" (must get the price reply).
- **Peers:** `club_demo_uno`, `padel_demo_dos`, `academia_demo_tres`. Fake handles, not the real peers.json handles.
- **Tagged posts:** `jugador_demo_1`, `jugadora_demo_2`.
- **Replies in demo:** blocked with `errors.demo_action_blocked`.

## Slices (in dependency order)

| # | Slice | Files | Depends on | Parallel with | Risk | Validate |
|---|---|---|---|---|---|---|
| S0 | Split index.html into files with no behaviour change; build-kit; CI; empty tests | index.html, js/api.js, js/demo.js, js/app.js, js/core/util.js, scripts/build-kit.mjs, package.json, .github/workflows/ci.yml | none | none | M (file:// load order) | `npm run check` exits 0; `npm test` passes; double-click index.html → old demo works |
| S1 | i18n, placeholders, storage with migration, new shell (bottom nav, ES/EN switch, Home skeleton, Advanced) | core/i18n.js, core/placeholders.js, core/storage.js, index.html, css/app.css, screens/home.js, screens/advanced.js, screens/connect.js | S0 | none | M | `node --test tests/i18n.test.js tests/placeholders.test.js tests/storage.test.js`; reload → Spanish Home; switch → English; reload → language kept |
| S2 | Padel demo + analysis + Home (keep / stop / pulling) | core/analysis.js, js/demo.js, screens/home.js | S1 | S3, S5 | M (thresholds) | `node --test tests/analysis.test.js`; demo Home shows 1 keep (aprende Reels), 1 stop (reserva photos), 3 pulling posts, torneos "not enough" |
| S3 | Create: ideas, script, copy/share/print, Claude brief | core/ideas.js, core/script.js, core/brief.js, screens/create.js | S1 (S2 for ranking against data) | S5 | M | `node --test tests/ideas.test.js tests/script.test.js tests/brief.test.js`; demo, 375 px: Crear → Reel → Aprende → Español → 3-5 ideas → full script → Copy, under 2 minutes |
| S4 | Saved ideas, Plan week/month, slot suggestions, mark as posted | core/plan.js, screens/plan.js | S3 | S5 | M | `node --test tests/plan.test.js`; demo: save → add to next Tuesday → mark posted → match offered |
| S5 | Comments (replies.json), Results/Posts/Other clubs/Hashtags/Report on strings | core/replies.js, screens/comments.js, results.js, posts.js, peers.js, hashtags.js, report.js | S1 | S2, S3, S4 | L | `node --test tests/replies.test.js`; demo: every comment gets the expected intent; spam shows no reply |
| S6 | Manifest/icons, weak-signal cache, CSP, smoke test, docs | manifest.webmanifest, assets/icons/*, _headers, index.html, js/app.js, tests/smoke/demo-smoke.mjs, README.md, SETUP.md, EMPIEZA-AQUI.md / START-HERE.md | S2-S5 | none | M (CSP on file://) | `node tests/smoke/demo-smoke.mjs` exits 0; DevTools Application tab: manifest valid; offline reload shows cached data with the banner |

`js/app.js` and `index.html` are shared by every slice. Keep screen code in `js/screens/*` so S2, S3 and S5 can run in parallel; one engineer owns `app.js` and `index.html`.

**Smoke test without npm dependencies:**
`chrome --headless=new --virtual-time-budget=15000 --dump-dom "file:///…/index.html#demo"` (Edge on Windows: `msedge`), then a Node script checks the DOM for `data-testid` markers (keep/stop/pulling cards, 3+ idea cards, no "Treevita" text).
- GitHub's Ubuntu runner has Chrome installed (not re-checked today).
- If `--virtual-time-budget` does not let the async demo finish, Playwright is the fallback. That is a new dev dependency; see open questions.

## Tests worth having (main path + most likely failure)

| Module | Main path | Most likely failure to cover |
|---|---|---|
| kit (build) | every id resolves; both languages present; beats contiguous | a caption body that does not end with its `cta_id` text; any "viral"/"go viral" in kit text |
| strings usage | every `t('…')` literal in js/ exists in strings.json | a key used in only one language |
| i18n | `t` with vars in es and en | missing `en` falls back to `es`; unknown key returns the key and is recorded in `missing` |
| placeholders | `fillRuntime` replaces `{{N}}` | `create.placeholder_warning` keeps its literal `{{ }}`; a POST_TITLE value containing `{{PRICE}}` is not re-filled; `{{price}}` in lower case is ignored |
| analysis | demo fixture gives the expected keep/stop/pulling | 11 eligible posts → `too_few`; a stop group of 7 → not "stop"; one huge outlier does not create a "keep" |
| ideas | same inputs and seed → same 3-5 ideas; why key correct | no data → all `why_starter`; a format+pillar with no hook for that format → template's default hook, not a crash |
| script | Reel script has 5 hashtags (2/2/1) and a best time | two scripts in a row with the same pillar get different 5-tag sets; story → no hashtags; `lang:'both'` caption contains both texts |
| replies | "¿Cuánto cuesta la cancha?" → `price_court`, es | "gracias, cuánto cuesta?" → price, not thanks; spam → `text:null`; "How much?" → en; rotation does not repeat the same reply twice in a row |
| brief | contains voice, template, top posts, blanks, request | never contains the token, igid or a commenter's username; at most 8,000 characters |
| plan | week and month views place entries; rhythm counts | `matchPosted` with two Reels on the same day picks the closer caption; an already-linked media is excluded; a post under 48 h old gets no result |
| storage | v1 migration moves the token and deletes the old key | backup never contains the token; the cache never contains it (paging URLs); `QuotaExceededError` → `storage_full` |
| demo smoke | Home, Create and Plan render in es and en | no "Treevita", "apartment" or "greystar" text anywhere in the DOM |

## Gaps found in content-kit (borrow the copywriter; these block S2, S4 and S6 wording)
- **No strings for:**
  - Home "Keep doing", "Stop doing", "What is pulling people in";
  - "Make another like this";
  - "Not enough posts yet to tell (n of 12)";
  - the reason lines for pulling posts;
  - month view and suggested-slot labels;
  - the mark-as-posted matching ("Which post was it?", "Not yet");
  - the install-to-home-screen help;
  - "Remember on this phone";
  - "followers online needs 100 followers";
  - section headings inside the Claude brief;
  - a manual "it's raining today" switch (the page has no weather source).
- **No `keywords` per pillar** for classifying her older posts and peer captions. Without them, classification uses hashtag sets only and many old posts will be "unknown".
- **Two rules disagree** on replies: `content-kit/README.md` says reply language comes from the matching pattern, then hints, then the interface language, and that replies rotate. `replies.json` `_meta.note` says ties go to `es` and replies are picked at random. I applied the README rule (testable); the CMO should align the note.
- **Profile visits:** `results.kpi_profile_visits`, `kpi_follows_per_visit` and `report.line_profile_visits` rely on a metric Meta no longer documents (see C). Hide them when no data comes back, or relabel them as "visits from posts" by summing per-post `profile_visits` (feed posts and Stories only, not Reels).
- **Seasonal rules** (business, for the CMO): proposed months for Miramar FL are rainy season Jun-Oct, summer break Jun-Aug, back to school Aug, holidays 20 Nov-31 Dec, new year Jan, weekend Thu-Fri. They map to pillars as rainy → club/reserva, school → clases, holidays → torneos/comunidad, new year → aprende/clases.

## CTO rulings (2026-12-04)

1. Default Graph API version is `v26.0`; it stays editable under Advanced. A live call with the real token is still owed before the manager relies on it.
2. Profile-visit figures are hidden when Meta returns nothing. No relabelling in v1.
3. Smoke test uses headless Chrome or Edge with `--dump-dom`. No new dependency.
4. Icons are resized once on the dev machine from `content-kit/brand/open-padel-avatar-512.png`.
5. Analysis thresholds (12 posts, keep n>=5 at 1.25x, stop n>=8 at 0.75x and 70% below) are the v1 defaults; review after a month of real data.
6. Languages (changed 2026-12-04 by the Chairman): replies to comments are always in English; the interface opens in English (Spanish is the switch); posted content (scripts, captions, hashtags) defaults to English, and her saved content-language choice is kept. Rotation follows `content-kit/README.md`, not the `_meta.note` in `replies.json`.
7. Hand-over by double-click is the whole folder (zip). The link is the main way in.
8. No service worker in v1.
9. Host is Cloudflare Pages (Chairman, 2026-12-04, final). `_headers` file plus the CSP meta tag.
10. Design spec open points (docs/design/SPEC.md): "Stop doing" uses the blueprint thresholds above, not the designer's suggestion; the playbook is rendered inside the app from the kit; month view below 360 px becomes a list of weeks; Create is the first Home action; removing a saved idea is instant with Undo; tap targets are 48 px; four formats as in the kit.
11. Seasonal idea scoring (`why_seasonal`, `season_reasons.*`): not in v1, waits for the CMO's calendar.

### Notes added 2026-12-04 (CTO, design pass M16)

12. "Pulling people in" (Home and Results) is ranked by reach per 100 followers, then by saves and shares per 100 people reached (`analysis.pulling`). The reason line under each post says whether it pulled by saves, shares or new people. The Claude brief's "worked best" posts are her best posts of the last 90 days by saves and shares per 100 people reached (`analysis.topByRate`, used by `create.js` writeWithClaude; QA D6). They match Results' ranking only when Last 90 days is selected there.
13. The "why" line on idea cards rotates through the signals that scored the theme (best post, theme, format, another club's post, hashtag), one per card in order (`ideas.rankIdeas`), so a set of ideas does not repeat one reason. With no signal it says the theme goal, or the starter line with no data.
14. One "best time" rule everywhere (script, weekly report, plan add sheet and week suggestions, Results; QA N2): her own posting slot when it has n ≥ 3 posts in the selected period, otherwise the followers-online peak in followers-online wording, otherwise nothing (`analysis.bestTime` through `results.shared.bestTime`). The peak hour is shown as Results shows it, with no shift.
15. A string key the kit lacks renders as an empty string, never as its name (`i18n.t`). `tests/strings-usage.test.js` fails while any key the code uses is missing, so nothing ships with a blank; pending keys are listed in `docs/MISSING-STRINGS-engineering.md`.
16. Minimum browsers: Safari and iOS 16+, Chrome and Edge 105+, Firefox 110+ (container queries). Older browsers get the safe fallback: every grid stays one column and every screen still works; only the wider layouts are lost.
17. The reply check waits 2 minutes after a send before it may say "not found" (`SETTLE_MS` in `js/app.js` `checkReply`). The 2 minutes is an assumption about how long Instagram takes to list a new reply, not a figure Meta documents. Confirm it in the first live test; raise it if a reply posted from here is not listed after 2 minutes.

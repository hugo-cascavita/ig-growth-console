# Screen contract

Each screen owns `js/screens/<name>.js` and `css/screens/<name>.css` only. Do not edit
`index.html`, `css/app.css`, `js/app.js` or `js/ui.js`; if you need something from them, ask.

## Registering

```js
(function (OPS) {
  'use strict';
  (OPS.screens = OPS.screens || {}).results = {
    render: function (root, ctx, params) { /* append to root */ },
    onData: function (section, ctx) { /* optional */ },
  };
})(window.OPS);
```

- `render` gets an empty `<div class="page page-<name>" data-testid="screen-<name>">`. Start with
  `h('div', {class: 'page-head'}, h('h1', null, ctx.t(...)))`: the shell focuses the first `h1` on a
  route change and uses it for the tab title. Classic scripts only, no `innerHTML`, no inline styles
  except computed chart/meter sizes, every visible word through `ctx.t()` / `ctx.pick()`.
- Data arrives section by section. Without `onData` the shell re-renders the whole screen (scroll is
  kept). With `onData(section, ctx)` you update only what changed: use it when the screen holds
  typed input. To re-render yourself call `ctx.rerender()`.
- `params = {view, id, query}`; `query` is the hash query (`#/create?format=reel` -> `{format: 'reel'}`).

## Routes

| Hash | Screen | params.view | Nav item |
|---|---|---|---|
| `#/home` | home | | home |
| `#/create`, `/ideas`, `/saved`, `/script/<id>` | create | pick, ideas, saved, script (+ `id`) | create |
| `#/plan`, `#/plan/month` | plan | week, month | plan |
| `#/results` / `#/results/posts` | results / posts | / posts | results |
| `#/more` `#/comments` `#/peers` `#/hashtags` `#/report` `#/playbook` `#/start` `#/advanced` | same name | | more |

Unknown hashes go to `#/home`. Home links in: `#/create?format=&pillar=`, `#/create/ideas?format=&pillar=&basis=<mediaId>`, `#/plan`.

## `ctx`

- **Text:** `t(key, vars)`, `pick({es,en})`, `tn(key, n, vars)` (the one way to count: uses
  `<key>_one` when n is 1 and the kit has it, else `key`), `number(n, decimals)`, `date(d, Intl opts)`,
  `time(hourOrDate)` (a clock time in her language), `ago(ts)` ("1 minute ago" counted),
  `agoRef(ts)` (the same as a var: `{key, vars, n}`, counted and cased for its place: "just now" is
  lower case mid-sentence, capitalised at a sentence start), `lang` ('es'|'en'), `i18n` (`has(key)`
  to show an optional heading only when the kit has its key). `retitle()`: call after changing the
  screen's h1 in place; the tab title follows the h1 (the shell sets it on every render).
  `errorText(key, vars)`: an error message whose key may come from stored or cached data; a key the
  kit lacks shows the generic `errors.unknown` text, never an empty line. A missing key is never shown
  by its name (`t()` returns ''): add new keys to `docs/MISSING-STRINGS-engineering.md`
  (`tests/strings-usage.test.js` fails on any key the kit lacks).
- **Saves and shares per 100 people reached:** always `core.analysis.periodRates(list, {now, range,
  complete})` (the per-post median of settled posts; `cur` only with at least `minN` (5) settled
  posts in the period, else null with `curN`: show `results.shared.rateNote(ctx, r)` ("not enough posts
  yet: N of 5"); `prev` only when both periods have `minN` and the one before is fully loaded). Never
  the account total under that label. Show `results.shared.basedOnNote(ctx, now)` wherever the number
  is shown (the post limit cut the list short).
- **Kit and logic:** `kit` (OPS_KIT, including `kit.playbook.{es,en}` Markdown), `core` (= `OPS`:
  `analysis`, `ideas`, `script`, `replies`, `brief`, `plan`, `util`, `placeholders`, `storage`, `api`, `demo`).
- **Mode:** `mode` ('demo'|'live'|'none'), `isDemo`, `offline`, `refreshing`, `lastUpdated` (ms|null),
  `range` (7|28|90), `setRange(n)`, `rangeControl(cls)`, `updatedLine()`.
- **Data:** `section(name)` -> `{status: 'idle'|'loading'|'ok'|'error', data, error: {key, vars}, at}`;
  `data(name)` -> data or null. Data survives a failed reload (`status: 'error'` with old `data`).
  - `profile`: Graph user (`username`, `followers_count`, `media_count`, ...).
  - `totals`: `{totals, prevTotals, dropped}`, metric name -> number; `prevTotals` may be null.
  - `series`: `{followers: {values, error, from, to}, reach: {values, error, from, to}}`; `values` is
    `[{t, v}]`, one per day, `t` = the day the value covers (`api.seriesDay`: Graph `end_time` minus one
    day, ISO string), `v` = number; `from` / `to` = the period asked for (ms; absent in a series cached
    before they were kept: then no summary sentence and no trend line); `error` is `{key, vars}` when a
    30-day chunk failed (the other chunks' values stay), else null. `followers.v` is Meta's `follower_count`: NEW
    followers that day, not a total (unfollows are not in it), so Results shows it as bars of new
    followers a day and draws no line of totals. A day with no value is a gap (shown dashed, never 0),
    except at the edges: up to 1 empty day at the start and 2 at the end are not drawn (Instagram's
    day ends are Pacific time and the newest day comes late).
    `reachByType`: `{follower, non_follower}`.
  - `online`: Graph `online_followers` values or null. `demographics`: `{city, age, gender}` -> `[{k, v}]` or null.
  - `media`: `{media: [raw Graph media + ins], insightsFailed}`. `tagged`: raw tagged posts.
  - `comments`: `{pending: [{id, text, username, timestamp, like_count, post: {id, permalink, caption}}], answered, scanned}`.
- **Analysis:** `analysis` -> `{list, result, at}` or null; `list` = `analysis.normalize()` items,
  `result` = `analysis.whatToDo()`. Recomputed when media, profile or the plan change.
- **Actions** (`ctx.actions`, all return Promises unless noted): `refresh()`, `loadComments(nPosts)`,
  `loadTotals(range)` -> `{totals, prevTotals, dropped, reachByType}` for any of 7/28/90 without
  touching the sections or the saved period (rejects with `{key, vars}`),
  `postReply(commentId, text)` (removes the comment from `pending` on success; demo rejects, so check
  `isDemo` first; rejects with `errors.reply_unknown` and sends nothing while `replyGuard(id)` is set;
  a timeout, network failure, 5xx, a 2xx whose body cannot be read, or Meta code 1/2 rejects with
  `errors.reply_unknown` and keeps the guard), `checkReply(commentId)` -> `'found'` (the club's reply
  is there; it counts as answered) | `'absent'` (it is not and the guard is at least 2 minutes old: the
  guard goes) | `'too_soon'` (not there yet, guard younger than 2 minutes: it stays; show
  `comments.check_not_yet`), `loadPeer(username)` -> `{account, media, complete, dropped}` (`media`
  null when Instagram did not send the posts, also an empty list from an account whose `media_count`
  is above 0; `[]` only for an account with no posts), `hashtagDecision(tag)` and
  `hashtagQuota()` (sync), `lookupHashtag(tag)`, `findAccounts(token)`, `testConnection(token, igid)`,
  `connect({token, igid, remember, username})`, `disconnect()`, `enterDemo()`, `exitDemo()`,
  `exportBackup()` (string, never the key), `previewBackup(text)` -> `{data, ideas, plan, peersCut}`
  (nothing saved; `peersCut`: the file's clubs past the 12-club cap, said in the restore
  confirmation), `importBackup(text)`, `eraseAll()`. Errors arrive already
  mapped by `api.errorKey()` (reply and peer codes included; a club lookup refused for permission,
  Graph code 10 or 200-299, is `errors.peer_not_enabled`): show `ctx.errorOf(e)` as is.
- **Your data:** `saved.list() / get(id) / put(idea) / remove(id)` for saved ideas; `plan.list() /
  put(entry) / remove(id) / replace(entries)`. They return copies; every write recomputes the
  analysis. In demo mode both live in memory only (gone on reload or mode change); `lists` (peers, snapshots, rotation) with
  `update(fn(data))` to change and save; `settings` (a copy, with `mediaLimit` 30|60|100 always set)
  with `setSetting(k, v)`; `mediaLimits` lists the allowed post counts. Do not copy
  section data (Instagram responses) into storage yourself: the shell caches live data only, never demo.
- **Other:** `ui` (the toolkit, `js/ui.js`), `toast(text, {actionLabel, onAction})`, `go(hash)`,
  `route`, `unanswered` (number|null), `peersTop` (copies of the top 3 posts of each club loaded
  with `actions.loadPeer` this session: `[{username, format, pillar, caption, likes, comments, permalink}]`, memory only), `install`, `errorOf(e)` -> `{key, vars}`, `storageBytes()`,
  `hasToken`, `tokenRemembered`, `errorText(key, vars)` (see Text),
  `replyGuard(commentId)` -> `'sending'` (a reply POST in flight) | `'unknown'` (it may be on Instagram:
  stored in `lists.replyUnknown` as `{id, t}`, kept across reloads and tabs until `checkReply` answers)
  | `'sent'` (posted from here in the last 24 h, `lists.replyAnswered`) | null. While it is set, Post is
  disabled. An account change clears both lists. A cleared guard leaves an `{id, t, off: true}` entry
  for 24 h so another tab's older copy cannot bring it back; the lists are also mirrored in session
  storage (`ops_reply_guards_v1`) and merged only for the same account. Backups leave them out.
- **Plan entries** keep a snapshot of their idea: `templateId`, `hookId`, `title`, `lang`, `format`,
  `pillar` (`create.shared.planEntryFor(ctx, savedIdea, {date, time})`), so an entry still shows its
  title and opens the full script after the saved idea is removed. Such an entry opens the kit script
  (`templateId:hookId?lang=`) without her fill-ins, even though its title snapshot shows them filled. `plan.entriesOfIdea(entries, id)`
  lists the entries of one idea; `create.shared.alreadyPlannedNote(ctx, idea)` is the "already in your
  plan on …" line (or null). Removing a saved idea the plan uses asks first.
- **Shared helpers from other screens:** `results.shared.rateNote(ctx, r)` and `basedOnNote(ctx, now)`
  (see Saves and shares above); `results.shared.bestTime(ctx, now)` is the one best-time rule
  (`analysis.bestTime` over Results' selected period) used by the script, the plan add sheet, the
  weekly report and Results; `analysis.topByRate` gives the Claude brief her best posts of the last
  90 days by saves and shares (the same as Results only when Last 90 days is selected); `start.failBlock(ctx, {key, vars}, retry|null)` is the plain "it did
  not connect" block (Start here and Advanced use it).

`ui`: `h, append, clear, icon, srOnly, button, linkButton, setBusy, setDisabled, card, linkCard,
chips, segmented, field, select, switchControl, banner, dialog, confirm, toast, kpiCard, changeLine,
insightCard, postCard, meter, emptyBlock, skeleton, loadingBlock, errorBlock, safeLink,
instagramLink, safeImgUrl, thumb, copyText, share, download, closeAll`. See the comment above each builder.
`ui.closeAll()` closes every open dialog and sheet (the shell calls it on each route change and on
Back, so a sheet never stays over the next screen). `ui.dialog({..., returnFocus})`: the element that
gets focus back on close (default: the element focused when it opened). `ui.kpiCard({..., note})`: shown
instead of the value when the value is null (`p.kpi-note`, e.g. the "not enough posts yet: N of 5"
count); ignored when there is a value. The card's "i" help button is a 48×48 tap target with the
32px circle (`span.kpi-info-dot`) inside it. A tile with no value always has the "i": its reason is
kept to two lines (`.kpi-na > .kpi-note`), and the "i" shows it whole (`.kpi-open`) with the help, if
any. Home's line `home.glance_no_data` shows only when nothing came for the period: no followers
number, no reach, no net followers and no posts in it.

`ui.setDisabled(btn, disabled, reason)`: `disabled` (boolean) alone decides; `reason` (optional) is
the toast text, or an element to focus when the reason is already shown inline. An empty or missing
reason never enables a button.
`ui.button({..., disabled, disabledReason})` follows the same rule.

## Chart tooltips and the drill-down (`js/drill.js`, SPEC-v1.1 3.3, 3.4, 4)

- `ui.chartMarks(plot, {label, marks, info(i), cols, anchor(i), guide, start})`: the one shared
  tooltip (`#chart-tip`, `aria-hidden`). Mouse: hover shows the nearest mark, a click opens it.
  Touch: a tap pins it, a sideways drag scrubs, a tap elsewhere lets go; the pinned tooltip's button
  is "See N posts", or for a mark with no posts its `info.emptyAction` `{label, href}` (followers
  online: "Plan a post for <day> at <time>"). Keyboard: one Tab stop, arrows, Home/End, Enter or Space
  opens. Each mark is `role="img"` named with the tooltip text. `info(i)` ->
  `{title, value, sample, count, key, open(opener) | null, emptyAction}`; `open: null` for marks that
  only show a value (the Other clubs mix bar). `ui.hideTip()` hides it. A pinned tooltip never
  covers its mark's whole tap target (a bar's full-height column): above it, else below, else
  beside it, 8 px inside the viewport, so a second tap on the same spot reaches the mark and lets go.
- `ui.drill({key, opener, testid, content()})`: "the posts behind this number", a bottom sheet below
  768 px and a side panel from 768 px, one at a time. It takes a history entry, so the phone's Back
  closes it and stays on the screen; Esc, the close button and the scrim close it too, and focus goes
  back to the opener. `content()` -> `{title, meta, summary, notes, loading, error, items, sortOptions,
  sort, lead, empty}`, read again on sort, "Show more" and `ui.drillRefresh()` (the shell calls it after
  each render; a screen that repaints part of itself calls it too). Items carry `numbers: [{key,
  label, decimals, missing}]` (`missing`: the words for a number that is not there, default "Not
  available", never 0) and `make` (the "Make another like this" link; the panel closes before it goes).
  On a panel narrower than 400 px the sort label sits above a full-width select.
- `ui.drillOpener(el, key)`: marks the opener (`aria-haspopup="dialog"`, `aria-expanded`, the selected
  look while its panel is open, also after a repaint).

## Other clubs (`#/peers`, SPEC-v1.1 5)

- Her account first, then the clubs, every row from `analysis.peerSummary` (followers, posts per week,
  likes and comments per post and per 100 followers, the post mix of the last 30 days, top 3 posts) and
  a plain read (`analysis.peerRead`). From 1100 px a sortable table whose rows expand in place (top 3
  posts as cards, Update, Remove); below, one card per account with a sort select, and "Top 3 recent
  posts" opens the shared drill-down panel (likes and comments only; hidden likes say "Hidden").
- The mix bar's segments are chart marks with the shared tooltip; nothing opens from them.
- Lookups run one at a time (also the Add form's). A rate limit, a key problem, a refused permission
  or being offline stops the queue, from a run or from Add alike; nothing starts on its own until she
  taps Update, Update all or Try again. While Add waits or looks up, its button says "Loading..." and a
  status line names the club. A paint that throws shows an error with Try again in place of the clubs.
- At most 12 clubs (`storage.MAX_PEERS`); Instagram answers stay in memory only.

## Test ids

`screen-<name>` is set by the shell. Put these on key cards: `keep-item`, `stop-item`, `pull-item`
(Home), `idea-card`, `script-view` (Create), `plan-entry` (Plan), `comment-card` (Comments),
`kpi-card` (default of `ui.kpiCard`). Loading blocks carry `loading`.

## Notes for the parallel screens

- Create: `create.placeholder_count_one` when N = 1; `create.why_theme_goal` puts `{{GOAL}}` after a full stop.
- Plan: `plan.suggested_slot_posts {{TIME}}` when the best time comes from posts, `plan.suggested_slot` when it comes from followers online.
- Results: the day + time sentences `home.keep_item_slot` / `home.stop_item_slot` belong to the best-times card. Charts are yours.
- Playbook: render `kit.playbook[ctx.lang]` as text nodes; no Markdown-to-HTML via `innerHTML`.

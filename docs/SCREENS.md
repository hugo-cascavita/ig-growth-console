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

- **Text:** `t(key, vars)`, `pick({es,en})`, `plural(n, oneKey, manyKey)`, `tn(key, n, vars)` (uses
  `<key>_one` when n is 1 and the kit has it, else `key`), `number(n, decimals)`, `date(d, Intl opts)`,
  `time(hourOrDate)` (a clock time in her language), `ago(ts)`, `lang` ('es'|'en'), `i18n`.
  `errorText(key, vars)`: an error message whose key may come from stored or cached data; a key the
  kit lacks shows the generic `errors.unknown` text, never an empty line. A missing key is never shown
  by its name (`t()` returns ''): add new keys to `docs/MISSING-STRINGS-engineering.md`
  (`tests/strings-usage.test.js` fails on any key the kit lacks).
- **Saves and shares per 100 people reached:** always `core.analysis.periodRates(list, {now, range,
  complete})` (the per-post median of settled posts; `prev` only when the period before is fully
  loaded). Never the account total under that label.
- **Kit and logic:** `kit` (OPS_KIT, including `kit.playbook.{es,en}` Markdown), `core` (= `OPS`:
  `analysis`, `ideas`, `script`, `replies`, `brief`, `plan`, `util`, `placeholders`, `storage`, `api`, `demo`).
- **Mode:** `mode` ('demo'|'live'|'none'), `isDemo`, `offline`, `refreshing`, `lastUpdated` (ms|null),
  `range` (7|28|90), `setRange(n)`, `rangeControl(cls)`, `updatedLine()`.
- **Data:** `section(name)` -> `{status: 'idle'|'loading'|'ok'|'error', data, error: {key, vars}, at}`;
  `data(name)` -> data or null. Data survives a failed reload (`status: 'error'` with old `data`).
  - `profile`: Graph user (`username`, `followers_count`, `media_count`, ...).
  - `totals`: `{totals, prevTotals, dropped}`, metric name -> number; `prevTotals` may be null.
  - `series`: `{followers: {values, error}, reach: {values, error}}`; `values` is `[{t, v}]`, one per day,
    `t` = Graph `end_time` (ISO string), `v` = number; `error` is `{key, vars}` when a 30-day chunk
    failed (the other chunks' values stay), else null. `followers.v` is Meta's `follower_count`: NEW
    followers that day, not a total; a followers-over-time line is `profile.followers_count` minus the
    later days' sum (`OPS.screens.results.followerLine`). `reachByType`: `{follower, non_follower}`.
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
  a timeout, network failure, 5xx or Meta code 1/2 rejects with `errors.reply_unknown` and keeps the
  guard), `checkReply(commentId)` -> true (the club's reply is there) | false (it is not; the guard goes), `loadPeer(username)` -> `{account, media}`, `hashtagDecision(tag)` and
  `hashtagQuota()` (sync), `lookupHashtag(tag)`, `findAccounts(token)`, `testConnection(token, igid)`,
  `connect({token, igid, remember, username})`, `disconnect()`, `enterDemo()`, `exitDemo()`,
  `exportBackup()` (string, never the key), `importBackup(text)`, `eraseAll()`. Errors arrive already
  mapped by `api.errorKey()` (reply and peer codes included): show `ctx.errorOf(e)` as is.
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
  disabled. An account change clears both lists.

`ui`: `h, append, clear, icon, srOnly, button, linkButton, setBusy, setDisabled, card, linkCard,
chips, segmented, field, select, switchControl, banner, dialog, confirm, toast, kpiCard, changeLine,
insightCard, postCard, meter, emptyBlock, skeleton, loadingBlock, errorBlock, safeLink,
instagramLink, safeImgUrl, thumb, copyText, share, download`. See the comment above each builder.

`ui.setDisabled(btn, disabled, reason)`: `disabled` (boolean) alone decides; `reason` (optional) is
the toast text, or an element to focus when the reason is already shown inline. An empty or missing
reason never enables a button. The older `setDisabled(btn, reason)` form still works (null/undefined
enables, anything else, '' included, disables) but new code passes the boolean.
`ui.button({..., disabled, disabledReason})` follows the same rule.

## Test ids

`screen-<name>` is set by the shell. Put these on key cards: `keep-item`, `stop-item`, `pull-item`
(Home), `idea-card`, `script-view` (Create), `plan-entry` (Plan), `comment-card` (Comments),
`kpi-card` (default of `ui.kpiCard`). Loading blocks carry `loading`.

## Notes for the parallel screens

- Create: `create.placeholder_count_one` when N = 1; `create.why_theme_goal` puts `{{GOAL}}` after a full stop.
- Plan: `plan.suggested_slot_posts {{TIME}}` when the best time comes from posts, `plan.suggested_slot` when it comes from followers online.
- Results: the day + time sentences `home.keep_item_slot` / `home.stop_item_slot` belong to the best-times card. Charts are yours.
- Playbook: render `kit.playbook[ctx.lang]` as text nodes; no Markdown-to-HTML via `innerHTML`.

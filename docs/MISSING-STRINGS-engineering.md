# Strings the engineering pass needs (pending in `content-kit/strings/strings.json`)

Updated 2026-12-04 by the engineering pass, after strings.json 1.2. The code uses these keys; until
the copywriter adds them, `i18n.t()` shows the key name itself and `tests/strings-usage.test.js`
prints them as a warning (any other unknown key fails the test). Every key needs `es` and `en`,
written natively, with exactly the `{{VARS}}` listed (same names in both languages). Values in
`{{VARS}}` arrive already formatted.

| Key | Where used | What it must say | Runtime `{{VARS}}` |
|---|---|---|---|
| `app.noscript` | `index.html` `<noscript>`, shown only when JavaScript is off | One short line: the app needs JavaScript turned on in the browser. `index.html` is static, so the engineer pastes the `es` and `en` values into it by hand, Spanish first, separated by " / ". Until then the line shows the key name. | none |
| `home.sample_size_one` | `js/screens/home.js` (insight cards) and `js/screens/results.js` (best-times cells): the singular of `home.sample_size`, used when a finding rests on exactly 1 post. Until it exists `i18n.plural()` shows `home.sample_size` | Same as `home.sample_size`, for one post ("Based on 1 post"). | `{{N}}` (always 1, formatted) |
| `results.sowhat_followers_down` | `js/screens/results.js`, so-what line of the "¿La cuenta está creciendo?" chart when the account lost followers in the period (`sowhat_followers_flat` would say they held steady, which is not true) | One sentence: she lost N followers in this period, said kindly, plus one gentle next step in the voice of `sowhat_followers_flat`. No promise of results. | `{{N}}` (followers lost, a positive number) |
| `results.sowhat_audience` | `js/screens/results.js`, so-what line of the "¿Quiénes nos siguen?" card | One sentence naming the city with most followers and the largest age group, e.g. "Most of your followers are in {{CITY}}, and the largest age group is {{AGE}}." | `{{CITY}}` (city name as Instagram gives it), `{{AGE}}` (an already-written `results.age_range` / `results.age_65_plus` value) |
| `results.online_peak` | `js/screens/results.js`, under the one-day bars of the "¿Cuándo me conviene publicar?" chart on phone, and as the screen-reader summary of each day | One short sentence: on DAY the hours with most followers online are TIMES (mockup: "Jueves: las horas con más seguidores conectados son 19, 20 y 18"). | `{{DAY}}` (weekday name), `{{TIMES}}` (three clock times, comma-separated, already formatted) |
| `peers.col_per_100_followers` | `js/screens/peers.js`, label of the fourth number on each club card (and on "Tu cuenta") | Short label: likes and comments per post for every 100 followers, so clubs of different sizes compare fairly (sits beside `peers.col_interaction`). | none |
| `peers.no_reach_note` | `js/screens/peers.js`, small note above the club cards | One sentence: Instagram does not show how many people other accounts reach, so these numbers are likes and comments only. | none |
| `peers.likes_hidden` | `js/screens/peers.js`, club card when the account hides its like counts | One sentence: this club hides its likes, so its interaction numbers are not available. | none |
| `peers.invalid_username` | `js/screens/peers.js`, error under the username field | One sentence: that is not an Instagram username; use only letters, numbers, dots and underscores (up to 30), or paste the profile link. | none |
| `hashtags.set_brand` | `js/screens/hashtags.js`, title of the card with the kit's `brand` set | Short title: the club's own hashtags (pairs with `hashtags.set_local` / `set_padel`). | none |
| `create.difficulty_easy` | `js/screens/create.js`, meta chip on idea cards and the script header for Reel templates with `difficulty: "easy"` | Two or three words: this one is easy to film. Same style as the other meta chips ("45 segundos"). | none |
| `create.difficulty_medium` | `js/screens/create.js`, same place, `difficulty: "medium"` | Two or three words: this one takes a bit more work to film. | none |
| `create.hook_swapped` | `js/screens/create.js`, toast after "Cambiar el gancho" (`create.btn_swap_hook`); the toast carries `app.toast_undo` to bring the previous hook back | Very short confirmation that the hook (opening line) was changed. | none |
| `create.script_not_found` | `js/screens/create.js`, script view when the link points to an idea that no longer exists (removed from saved ideas, or a template the kit no longer has) | One sentence: this idea is not available any more; get new ideas (the button below is `create.btn_get_ideas`). | none |

## Kit keys Home does not use, and why

- `home.keep_item_slot` and `home.stop_item_slot` name a weekday and a clock time. Home groups its
  slot finding by part of the week, so it uses `home.*_item_part_of_week`; the day+hour sentences
  belong to the Results best-times card (CTO ruling, 2026-12-04).
- `home.stop_item_hashtags` compares with posts that carry fewer tags, so Home only uses it for the
  "6 or more" group.

## Not strings, but kit gaps the code is ready for

- Seasonal rules (which months mean which `create.season_reasons.*` and which themes) are not in
  the kit. `ideas.rankIdeas()` takes them as input `season: [{reason, pillars}]`; screens pass `[]`
  until the CMO approves the calendar in the blueprint's gap list.

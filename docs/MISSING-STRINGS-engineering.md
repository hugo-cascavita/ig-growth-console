# Strings the engineering pass needs (pending in `content-kit/strings/strings.json`)

Updated 2026-12-04 by the engineering pass: strings.json 1.3 has every key that was pending, so the table is empty. List new keys the code needs here; until
the copywriter adds them, `i18n.t()` shows the key name itself and `tests/strings-usage.test.js`
prints them as a warning (any other unknown key fails the test). Every key needs `es` and `en`,
written natively, with exactly the `{{VARS}}` listed (same names in both languages). Values in
`{{VARS}}` arrive already formatted.

| Key | Where used | What it must say | Runtime `{{VARS}}` |
|---|---|---|---|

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

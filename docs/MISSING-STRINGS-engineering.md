# Strings the engineering pass needs (pending in `content-kit/strings/strings.json`)

Updated 2026-12-04 by the second design pass (strings.json 1.6). List new keys the code needs here. A key the kit lacks is never shown by
its name (`i18n.t()` gives an empty string), and `tests/strings-usage.test.js` fails until every
key used is in the kit, so nothing ships while a key here is pending. Every key needs `es` and `en`,
written natively, with exactly the `{{VARS}}` listed (same names in both languages). Values in
`{{VARS}}` arrive already formatted.

| Key | Where used | What it must say | Runtime `{{VARS}}` |
|---|---|---|---|
| (none pending) | | | |

`results.sowhat_formats_numbers` (Results formats card, design item M8) arrived in the kit and is wired.

`errors.reply_unknown`, `app.storage_some_dropped` (with `_one`) and
`home.pull_latest_note` arrived in strings.json 1.7 and are wired.

The nine keys listed here before (storage, backup, report and Results lines) arrived in strings.json 1.6 and are wired.

## Kit keys Home does not use, and why

- `home.keep_item_slot` and `home.stop_item_slot` name a weekday and a clock time. Home groups its
  slot finding by part of the week, so it uses `home.*_item_part_of_week`; the day+hour sentences
  belong to the Results best-times card (CTO ruling, 2026-12-04).
- `home.stop_item_hashtags` compares with posts that carry fewer tags, so Home only uses it for the
  "6 or more" group.

## Not strings, but kit gaps the code is ready for

- Seasonal rules: not in v1 (BLUEPRINT ruling 11). `create.why_seasonal` and `create.season_reasons.*` stay in the kit unused until the CMO's calendar is approved.

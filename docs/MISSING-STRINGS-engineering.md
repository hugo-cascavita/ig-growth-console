# Strings the engineering pass needs (pending in `content-kit/strings/strings.json`)

Updated 2026-12-04 by the second design pass (strings.json 1.6). List new keys the code needs here. A key the kit lacks is never shown by
its name (`i18n.t()` gives an empty string), and `tests/strings-usage.test.js` fails until every
key used is in the kit, so nothing ships while a key here is pending. Every key needs `es` and `en`,
written natively, with exactly the `{{VARS}}` listed (same names in both languages). Values in
`{{VARS}}` arrive already formatted.

| Key | Where used | What it must say | Runtime `{{VARS}}` |
|---|---|---|---|
| `errors.reply_unknown` | Comments, when posting a reply timed out or lost the connection; shown with the "Check comments" button, and sending stays blocked until the check finds no club reply | We are not sure the reply was posted. Check the comment on Instagram first, then tap Check comments; you can send again only if your reply is not there. | none |
| `app.storage_some_dropped` | Banner (once, after loading) when some saved ideas or plan entries could not be read and were left out; the rest loaded and a copy was kept | {{N}} saved items could not be read and were left out. A copy was kept; everything else is here. | `{{N}}` |
| `home.pull_latest_note` | Home, "What is pulling people in", when the selected period has fewer than 3 settled posts and the list falls back to the latest posts | Too few posts in this period, so these are from your latest {{N}} posts. | `{{N}}` |

The nine keys listed here before (storage, backup, report and Results lines) arrived in strings.json 1.6 and are wired.

## Kit keys Home does not use, and why

- `home.keep_item_slot` and `home.stop_item_slot` name a weekday and a clock time. Home groups its
  slot finding by part of the week, so it uses `home.*_item_part_of_week`; the day+hour sentences
  belong to the Results best-times card (CTO ruling, 2026-12-04).
- `home.stop_item_hashtags` compares with posts that carry fewer tags, so Home only uses it for the
  "6 or more" group.

## Not strings, but kit gaps the code is ready for

- Seasonal rules: not in v1 (BLUEPRINT ruling 11). `create.why_seasonal` and `create.season_reasons.*` stay in the kit unused until the CMO's calendar is approved.

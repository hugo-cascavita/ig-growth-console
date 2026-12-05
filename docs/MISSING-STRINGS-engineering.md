# Strings the engineering pass needs (pending in `content-kit/strings/strings.json`)

Updated 2026-12-04 by the review-fix pass (strings.json 1.4). List new keys the code needs here; until
the copywriter adds them, `i18n.t()` shows the key name itself and `tests/strings-usage.test.js`
prints them as a warning (any other unknown key fails the test). Every key needs `es` and `en`,
written natively, with exactly the `{{VARS}}` listed (same names in both languages). Values in
`{{VARS}}` arrive already formatted.

| Key | Where used | What it must say | Runtime `{{VARS}}` |
|---|---|---|---|
| `app.storage_blocked` | Banner on every screen when the browser refuses storage (private mode, blocked site data) | The browser is not letting the studio save. It works for now, but nothing is kept after closing the page. | none |
| `app.storage_corrupt` | Banner when the saved data could not be read | The saved data could not be read. A copy was kept and nothing new is saved until you choose to start fresh. | none |
| `app.btn_start_fresh` | Button in that banner | Start fresh | none |
| `errors.invalid_version` | Advanced, when the API version is not like v26.0 | The API version must look like v26.0. | none |
| `advanced.restore_confirm_counts` | Confirm before restoring a backup | It replaces what is saved now: {{IDEAS}} ideas and {{ENTRIES}} plan entries. | `{{IDEAS}}`, `{{ENTRIES}}` |
| `report.line_comments_at_least` | Report, comments line when some posts' comments could not all be read | At least {{N}} comments came in. | `{{N}}` |
| `report.sections_left_out` | Report, under the text, naming parts that failed to load and were left out | Left out because they did not load: {{LIST}}. | `{{LIST}}` |
| `results.based_on_posts` | Results, when fewer posts are loaded than the period covers | Based on your last {{N}} posts since {{DATE}}. | `{{N}}`, `{{DATE}}` |
| `connect.remember_file_reason` | Under the disabled "remember" switch when the studio is opened as a file | Opened as a file, the key is kept only until you close the page. | none |

## Kit keys Home does not use, and why

- `home.keep_item_slot` and `home.stop_item_slot` name a weekday and a clock time. Home groups its
  slot finding by part of the week, so it uses `home.*_item_part_of_week`; the day+hour sentences
  belong to the Results best-times card (CTO ruling, 2026-12-04).
- `home.stop_item_hashtags` compares with posts that carry fewer tags, so Home only uses it for the
  "6 or more" group.

## Not strings, but kit gaps the code is ready for

- Seasonal rules: not in v1 (BLUEPRINT ruling 11). `create.why_seasonal` and `create.season_reasons.*` stay in the kit unused until the CMO's calendar is approved.

# Strings the engineering pass needs (pending in `content-kit/strings/strings.json`)

Updated 2026-12-04 by the engineering pass (logic layer), after strings.json 1.1. The code already
uses these keys; until the copywriter adds them, `i18n.t()` shows the key name itself and
`tests/strings-usage.test.js` prints them as a warning (any other unknown key fails the test).
Every key needs `es` and `en`, written natively, with exactly the `{{VARS}}` listed (same names in
both languages). Values in `{{VARS}}` arrive already formatted (numbers with the locale's
separators, names in the interface language).

Home now uses the 1.1 keys and their variable names (`home.keep_item_format|theme|hook`,
`home.stop_item_format|theme|hashtags`, `home.unclear_item`, `home.not_enough_posts`,
`home.stop_not_enough`, `home.pull_reason_*`). The keys below are what is still missing.

| Key | Where used | What it must say | Runtime `{{VARS}}` |
|---|---|---|---|
| `home.keep_item_part_of_week` | `js/core/analysis.js` keep finding, dimension slot | What she posts in this part of the week (weekdays or weekends, morning/midday/evening/night) beats her average; both numbers, same shape as `home.keep_item_format`. | `PART` (see `home.slot_*`), `RATE`, `OTHER_RATE` |
| `home.stop_item_part_of_week` | `analysis.js` stop finding, dimension slot | Kind, same shape as `home.stop_item_theme`: this part of the week stays below her average; try another time for a while. | `PART`, `RATE`, `OTHER_RATE` |
| `home.keep_item_hashtags` | `analysis.js` keep finding, dimension hashtag count | Posts with this many hashtags beat her average; both numbers, same shape as `home.keep_item_format`. | `COUNT_RANGE` (see `home.tags_*`), `RATE`, `OTHER_RATE` |
| `home.stop_item_hook` | `analysis.js` stop finding, dimension hook type (posts linked from the plan only) | Kind, same shape as `home.stop_item_theme`, for posts that open with this kind of hook. | `HOOK_TYPE` (hook type name from pillars.json), `RATE`, `OTHER_RATE` |
| `home.slot_weekday_morning` | `analysis.js` part-of-week name (`PART`, and `THING` in `home.unclear_item`) | Short noun phrase: weekdays, morning (6 to 12). | none |
| `home.slot_weekday_midday` | same | Weekdays, midday (12 to 17). | none |
| `home.slot_weekday_evening` | same | Weekdays, evening (17 to 22). | none |
| `home.slot_weekday_night` | same | Weekdays, at night (22 to 6). | none |
| `home.slot_weekend_morning` | same | Weekends, morning. | none |
| `home.slot_weekend_midday` | same | Weekends, midday. | none |
| `home.slot_weekend_evening` | same | Weekends, evening. | none |
| `home.slot_weekend_night` | same | Weekends, at night. | none |
| `home.tags_none` | `analysis.js` hashtag-count name (`COUNT_RANGE`, and `THING` in `home.unclear_item`) | The count only, to read inside "con {{COUNT_RANGE}} hashtags": zero. | none |
| `home.tags_few` | same | 1 to 5. | none |
| `home.tags_many` | same (also the only group `home.stop_item_hashtags` is used for) | 6 or more. | none |
| `create.why_theme_goal` | `js/core/ideas.js` why line when the account has data but no signal matches this theme | Suggested because of what this theme is for; GOAL is the theme's `goal` text from pillars.json. | `GOAL` |
| `create.sec_visual` | `js/core/script.js` `toText()` for a single photo | Label: what the photo shows. | none |
| `create.sec_sticker` | `script.js` `toText()` for a Story frame | Label for the sticker, naming its kind. | `TYPE` (see `create.sticker_types.*`) |
| `create.sticker_answer` | `script.js` `toText()` for a quiz sticker | Mark option number N as the right answer when building the quiz. | `N` |
| `create.sticker_types.poll` | `script.js` sticker kind (`TYPE`) | Instagram's name for the poll sticker. | none |
| `create.sticker_types.question` | same | Question sticker. | none |
| `create.sticker_types.quiz` | same | Quiz sticker. | none |
| `create.sticker_types.countdown` | same | Countdown sticker. | none |
| `create.sticker_types.link` | same | Link sticker. | none |
| `create.sticker_types.mention` | same | Mention sticker. | none |
| `create.sticker_types.location` | same | Location sticker. | none |
| `create.brief_h_piece` | `js/core/brief.js` Claude brief heading | Heading: the piece to write (format, theme, template). | none |
| `create.brief_top_post` | `brief.js` one line per top post | One line: format, date, the start of the caption in quotes, saves and shares per 100 people, people reached per 100 followers. | `FORMAT`, `DATE`, `CAPTION`, `RATE`, `REACH` |

## Kit keys Home does not use, and why

- `home.keep_item_slot` and `home.stop_item_slot` name a weekday and a clock time
  (`{{DAY}}`, `{{TIME}}`; the stop one compares reach, `{{N}}` vs `{{OTHER_N}}`). The blueprint
  groups Home's slot finding by part of the week (weekday or weekend x morning/midday/evening/night),
  which has no single day or time, so Home uses `home.*_item_part_of_week` instead. The day+hour
  sentences fit the Results screen's best-times card, which the screens pass builds from
  `analysis.slotStats()`.
- `home.stop_item_hashtags` compares with posts that carry fewer tags and suggests about 5, so
  Home only uses it for the "6 or more" group; a low "none" or "1 to 5" group is not reported as a
  stop.

## Not strings, but kit gaps the code is ready for

- Seasonal rules (which months mean which `create.season_reasons.*` and which themes) are not in
  the kit. `ideas.rankIdeas()` takes them as input `season: [{reason, pillars}]`; the screens pass
  passes `[]` until the CMO approves the calendar in the blueprint's gap list.

# Strings the engineering pass needs (pending in `content-kit/strings/strings.json`)

Written 2026-12-04 by the engineering pass (logic layer). The code already uses these keys; until
the copywriter adds them, `i18n.t()` shows the key name itself and `tests/strings-usage.test.js`
prints them as a warning. Every key needs `es` and `en`, written natively, with exactly the
`{{VARS}}` listed (same names in both languages). Values in `{{VARS}}` arrive already formatted
(numbers with the locale's separators, names in the interface language).

The design spec (`docs/design/SPEC.md`) uses the same names for the Home keys below; it lists
further screen-only keys (`nav.plan`, `plan.*`, `app.install_*` ...) that the screens pass will add.

| Key | Where used | What it must say | Runtime `{{VARS}}` |
|---|---|---|---|
| `home.too_few_posts` | `js/core/analysis.js` `whatToDo().notes.status` | Not enough posts with results yet to tell what works; shows how many there are out of the minimum. Calm, no blame. | `N` (eligible posts), `TOTAL` (12) |
| `home.keep_item_theme` | `analysis.js` keep finding, dimension pillar | Posts on this theme get more saves and shares per 100 people reached than the others; give both numbers. | `GROUP` (theme name), `RATE`, `OTHER_RATE`, `N` (posts in the group) |
| `home.keep_item_slot` | `analysis.js` keep finding, dimension slot | What she posts in this part of the week gets more saves and shares per 100 people; both numbers. | `GROUP` (slot name, see `home.slot_*`), `RATE`, `OTHER_RATE`, `N` |
| `home.keep_item_hashtags` | `analysis.js` keep finding, dimension hashtag count | Posts with this many hashtags get more saves and shares per 100 people; both numbers. | `GROUP` (see `home.tags_*`), `RATE`, `OTHER_RATE`, `N` |
| `home.keep_item_hook` | `analysis.js` keep finding, dimension hook type (posts linked from the plan only) | Posts that open with this kind of hook get more saves and shares per 100 people; both numbers. | `GROUP` (hook type name from pillars.json), `RATE`, `OTHER_RATE`, `N` |
| `home.stop_item_format` | `analysis.js` stop finding, dimension format | Kind, never "bad": this format gets fewer saves and shares per 100 people than the rest; suggest trying less of it. Both numbers. | `GROUP` and `FORMAT` (same format name), `RATE`, `OTHER_RATE`, `N` |
| `home.stop_item_theme` | `analysis.js` stop finding, dimension pillar | Same tone as above, for a theme. | `GROUP`, `RATE`, `OTHER_RATE`, `N` |
| `home.stop_item_slot` | `analysis.js` stop finding, dimension slot | Same tone, for a part of the week. | `GROUP`, `RATE`, `OTHER_RATE`, `N` |
| `home.stop_item_hashtags` | `analysis.js` stop finding, dimension hashtag count | Same tone, for a number of hashtags. | `GROUP`, `RATE`, `OTHER_RATE`, `N` |
| `home.stop_item_hook` | `analysis.js` stop finding, dimension hook type | Same tone, for a kind of hook. | `GROUP`, `RATE`, `OTHER_RATE`, `N` |
| `home.stop_not_enough` | `analysis.js` `whatToDo().notes.stop` | Not enough posts yet to tell if something is not working; roughly how many more posts are needed. | `N` (posts still needed) |
| `home.not_enough_item` | `analysis.js` unclear finding with fewer than 5 posts | For one group: only N posts so far, not enough to tell yet. | `GROUP`, `N` |
| `home.pull_reason_saves` | `analysis.js` pulling post reason | Many people saved this post: N saves, RATE saves and shares per 100 people. | `N` (saves), `RATE` |
| `home.pull_reason_shares` | `analysis.js` pulling post reason | Many people sent this post to someone: N shares, RATE per 100 people. | `N` (shares), `RATE` |
| `home.pull_reason_new_people` | `analysis.js` pulling post reason | It reached N people per 100 followers, so it got to people who do not follow the club yet. | `N` |
| `home.slot_weekday_morning` | `analysis.js` slot group name (`GROUP`) | Short noun phrase: weekdays, morning (6 to 12). | none |
| `home.slot_weekday_midday` | same | Weekdays, midday (12 to 17). | none |
| `home.slot_weekday_evening` | same | Weekdays, evening (17 to 22). | none |
| `home.slot_weekday_night` | same | Weekdays, at night (22 to 6). | none |
| `home.slot_weekend_morning` | same | Weekends, morning. | none |
| `home.slot_weekend_midday` | same | Weekends, midday. | none |
| `home.slot_weekend_evening` | same | Weekends, evening. | none |
| `home.slot_weekend_night` | same | Weekends, at night. | none |
| `home.tags_none` | `analysis.js` hashtag-count group name (`GROUP`) | No hashtags. | none |
| `home.tags_few` | same | 1 to 5 hashtags. | none |
| `home.tags_many` | same | 6 or more hashtags. | none |
| `create.why_theme_goal` | `js/core/ideas.js` why line when the account has data but no signal matches this theme | Suggested because of what this theme is for; GOAL is the theme's `goal` text from pillars.json. | `GOAL` |
| `create.sec_voiceover` | `js/core/script.js` `toText()` label inside a Reel beat | Label: what is said out loud (voiceover). | none |
| `create.sec_visual` | `script.js` `toText()` for a single photo | Label: what the photo shows. | none |
| `create.sec_sticker` | `script.js` `toText()` for a Story frame | Label for the sticker, naming its kind. | `TYPE` (see `create.sticker_types.*`) |
| `create.sticker_answer` | `script.js` `toText()` for a quiz sticker | Mark option number N as the right answer when building the quiz. | `N` |
| `create.sticker_types.poll` | `script.js` sticker kind (`TYPE`) | Instagram's name for the poll sticker. | none |
| `create.sticker_types.question` | same | Question sticker. | none |
| `create.sticker_types.quiz` | same | Quiz sticker. | none |
| `create.sticker_types.countdown` | same | Countdown sticker. | none |
| `create.sticker_types.link` | same | Link sticker. | none |
| `create.sticker_types.mention` | same | Mention sticker. | none |
| `create.sticker_types.location` | same | Location sticker. | none |
| `create.sec_consent` | `script.js` `toText()` heading over the template's `consent_note` | Heading: permission from the people filmed. | none |
| `create.brief_h_piece` | `js/core/brief.js` Claude brief heading | Heading: the piece to write (format, theme, template). | none |
| `create.brief_h_voice` | `brief.js` heading | Heading: the club's voice. | none |
| `create.brief_h_avoid` | `brief.js` heading | Heading: words and claims to avoid. | none |
| `create.brief_h_draft` | `brief.js` heading | Heading: the draft from the studio, to improve. | none |
| `create.brief_h_top_posts` | `brief.js` heading | Heading: the account's best recent posts, for reference. | none |
| `create.brief_h_blanks` | `brief.js` heading | Heading: blanks to keep exactly as they are, between double curly braces (do not invent the values). | none |
| `create.brief_top_post` | `brief.js` one line per top post | One line: format, date, the start of the caption in quotes, saves and shares per 100 people, people reached per 100 followers. | `FORMAT`, `DATE`, `CAPTION`, `RATE`, `REACH` |
| `create.brief_no_promises` | `brief.js` | One sentence telling Claude not to promise results, reach or that the post will spread widely, and not to invent prices, times or dates. Must not use the word the kit bans. | none |

## Not strings, but kit gaps the code is ready for

- `pillars.json` `pillars[].keywords: {es: [..], en: [..]}` (optional): when present, captions
  without a theme hashtag are classified by whole-word keyword matches. Today only hashtag sets
  classify, so older posts and peer posts without a theme hashtag stay "unknown".
- Seasonal rules (which months mean which `create.season_reasons.*` and which themes) are not in
  the kit. `ideas.rankIdeas()` takes them as input `season: [{reason, pillars}]`; the screens pass
  passes `[]` until the CMO approves the calendar in the blueprint's gap list.

# Open Padel Content Studio v1.1: interaction and polish spec

Owner: product-designer (CTO crew). Version 1.1-draft, 2026-12-06. For: frontend-engineer, qa-engineer.
Builds on `docs/design/SPEC.md` v1.0 (everything there still holds unless this file replaces it).
Visual reference: a mockup file kept outside the repository (it embeds screenshots) (before/after at 375 and 1280 px, drill-down, tooltip).
Brand: `content-kit/BRAND.md` v1.1. Navy `#222B70` stays primary; the ball yellow stays the one spark per
screen (active navigation only); no gradients, no glow, no new colours. All numbers in this file and in the
mockups are the demo club's made-up numbers from `js/demo.js`.

## Problem

The owner, in her words: "make it a little bit more interactive, more drilled down. Make the site better,
like the actual interaction, like the UX and UI. Because right now I see a lot of glitches, formatting,
alignment issues. I wanted to like change hover when the mouse goes over, for example, the other clubs, the
competitors... You had like how many the different types of posts, like the interactions per post and all
that. I would want to see that. Make it better, get inspired. Should be like more tech, a little bit easy
to understand, but still better."

What the current build (main at 16fd23c, demo mode) shows, measured on the screenshots in the handoff folder:

| # | Where | What is wrong |
|---|---|---|
| G1 | Home, 1280 | Left column ends after "Give this a rest" at about y 1430; right column runs to y 2440: about 1000 px of blank page on the left. The four number tiles sit orphaned bottom right, below the fold. |
| G2 | Home, 375 | Number tiles have different heights (the "Saves and shares per 100 people reached" label wraps to 4 lines); numbers do not line up across a row. "Updated just now" sits on the select's baseline, not centred. |
| G3 | Home, all | "Give me ideas" is indented under the sentence by the insight grid and floats with 48 px of empty card under it. |
| G4 | Results, 1280 | Two-column chart grid ends unevenly: "Which format works best?" stops 330 px above "Which hashtags helped?"; "Who follows us?" sits alone in the left column with an empty right half. Charts have no hover, no exact value, nothing to tap into. |
| G5 | Results, all | Tapping anywhere on a chart toggles "What does this mean?" by accident. |
| G6 | Other clubs, 1280 | "Your account" card is shorter than the club card beside it; the best-posts grid starts its second column 12 px lower than the first (border-top on `:first-child` only). No post mix, no plain-language comparison, no way to sort. |
| G7 | Everywhere | Three different gaps between cards (12, 16, 24 px) and three tile number sizes (26, 24, 30 to 36 px). |

## Brief (verbatim from the CTO)

> You are designing v1.1 of the Open Padel Content Studio (interaction and polish pass). [...] E. A more
> "tech" look inside the existing brand [...] D. Desktop interaction layer [...] C. Drill-down [...]
> B. Other clubs as a real comparison [...] Home desktop layout [...] Responsive rules at 375, 768, 1280
> [...] New interface strings [...] A build order split into independent slices.

(Full brief kept with the handoff in `Treevita-HQ/handoffs/2026-12-06-cto-studio-v1.1-design/`.)

## Change (summary)

1. One spacing rhythm, one tile, one card grid (section 1, 2).
2. Number tiles get a small trend line and tabular figures; "Not available" never pretends to be a number (2).
3. Every interactive thing gets hover, focus, pressed and selected states; charts get exact-value tooltips
   reachable by mouse, tap and keyboard (3).
4. KPI tiles, format bars, hashtag bars, heat-map cells and chart points open "the posts behind this number"
   in a side panel (desktop) or bottom sheet (phone), each post with "Make another like this" (4).
5. Other clubs becomes a real comparison: you first, same layout, sortable, post mix bar, likes and comments
   apart, one plain sentence per club (5).
6. Home and Results grids balance at 768 and 1280 (6).

## Do not touch

- Navigation map, routes, the five bottom items and the desktop rail (SPEC.md 2).
- Colour tokens in `content-kit/brand/tokens.css`, the type stacks, the 16 px minimum text size.
- What is computed and how (analysis.js thresholds, rate definition, "48 hours to settle" rule).
- Create, Plan, Comments, Hashtags, Report, Start, Advanced screens (only the shared components they use
  change, and they must look the same or better there).
- CSP: no inline `<style>`, no `style=""` attributes in markup. Dynamic sizes are set from JS through the
  CSSOM (`el.style.setProperty('--w', '42%')`, as `results.js` already does for bars) or SVG attributes.

---

## 1. Tokens (add to `:root` in `css/app.css`; existing tokens unchanged)

```css
/* rhythm: one gap between cards, one inside them */
--gap-card: clamp(16px, 1rem + 0.6vw, 24px);   /* between cards and grid cells, every screen */
--pad-card: var(--sp-4);                        /* phone; 600 px+ stays var(--sp-5) as today */

/* dense numbers */
--fs-tile: clamp(28px, 24px + 0.8vw, 32px);     /* tile number (replaces 26, 24 and --fs-kpi in tiles) */
--fs-num: var(--fs-body);                       /* numbers inside rows and tables: 18px, tabular */
--lh-tight: 1.15;
--tile-label-lines: 2;                          /* label area reserves 2 lines: 2 x 1.3 x 16 = 42 px */
--spark-h: 32px;
--spark-stroke: 2px;

/* surfaces for interaction (derived from brand tokens, no new hues) */
--tint-hover: color-mix(in srgb, var(--op-navy) 5%, var(--op-paper));    /* = #F4F4F8 */
--tint-select: color-mix(in srgb, var(--op-blue) 10%, var(--op-paper));  /* = #E7EFFB */
--el-hover: 0 4px 14px rgb(16 21 46 / .12);
--tip-bg: var(--op-navy-deep);                  /* tooltip */
--tip-text: #FFFFFF;

/* post-mix bar (Other clubs): each segment against white >= 3:1 */
--mix-reel: var(--op-navy);       /* 12.75 on white */
--mix-carousel: var(--op-blue);   /* 5.75 */
--mix-photo: var(--op-line);      /* 3.48 */

/* drill-down panel / sheet */
--panel-w: clamp(400px, 34vw, 480px);
--sheet-max: 88dvh;

/* motion */
--dur-hover: 140ms;
--dur-tip: 100ms;
--dur-panel-in: 280ms;
--dur-panel-out: 200ms;
--ease-standard: cubic-bezier(.2, 0, 0, 1);
```

Fallback for browsers without `color-mix()` (Safari < 16.2): declare `--tint-hover: #F4F4F8;
--tint-select: #E7EFFB;` first, then the `color-mix` line (the second wins where supported).

Type scale used by v1.1 components (all from existing tokens; nothing below 16 px):

| Role | Size | Weight | Font | Numbers |
|---|---|---|---|---|
| Page title H1 | `--fs-h1` 30 to 40 | 800 | heading | |
| Card title H2 | `--fs-h3` 20 (chart and tile cards), `--fs-h2` 24 to 28 (section cards) | 700 / 800 | heading | |
| Tile number | `--fs-tile` 28 to 32 | 800 | heading | tabular |
| Row number, table cell | `--fs-num` 18 | 700 | body | tabular, right aligned in tables |
| Label, meta, tooltip | `--fs-small` 16 | 600 (label) / 400 | body | tabular |

Rule: every number on screen has `font-variant-numeric: tabular-nums` (extend the existing `.num` rule to
`.tile-value, .row-num, .tip, td.num, .mix-legend`).

## 2. Components

### 2.1 Tile (replaces `ui.kpiCard` look; same function signature plus `spark` and `drill`)

Purpose: one number, its change and its trend, and the way into the posts behind it.

Anatomy (top to bottom, CSS grid `grid-template-rows: auto auto auto 1fr`):
1. Label row: label (`--fs-small` 600 `--text-soft`, `line-height 1.3`, `min-height: calc(var(--tile-label-lines) * 1.3em)`,
   wraps, never truncated) and, at the end, the existing 48 px "i" help button.
2. Value: `--fs-tile` 800 `--heading`, `line-height --lh-tight`, tabular.
3. Change line: unchanged component (arrow + words + colour).
4. Sparkline row: `--spark-h` tall, full tile width, bottom aligned (the `1fr` row pushes it down, so the
   sparklines of a row sit on one line even when change lines differ).
5. Drillable tiles only: a 20 px chevron top right of the value row and the whole tile is one `<button>`
   (the "i" button moves outside the button: see accessibility).

Sparkline: inline SVG built like `lineChart` (`viewBox="0 0 100 32" preserveAspectRatio="none"`), one
`polyline` stroke `--op-navy` `--spark-stroke` with `vector-effect: non-scaling-stroke`, round joins; no
fill, no gradient, no axes; a 6 px navy dot on the last point (HTML span positioned in %, as `.line-dot`).
`aria-hidden="true"`. Data per tile:

| Tile | Points |
|---|---|
| Followers | none (corrections A1: Instagram sends new followers per day only, never past totals nor unfollows, so a line of totals would be made up) |
| Net new followers | none (same reason) |
| People reached | daily `reach` values (weekly sums for 90 days, as the chart, without a last short week); none when any day has no number |
| Saves and shares per 100 reached | per-post rate of settled posts in the period, oldest to newest |
| Extra KPIs (views, saves, shares, ...) | no sparkline |

Fewer than 3 points: no polyline; the row keeps its height and shows a 1 px dashed `--op-line-soft` baseline
(decorative). The tile never changes height because a trend is missing.

Row alignment (corrections C1, C2): where `grid-template-rows: subgrid` is supported, `.tiles` is a 60-column
grid with no column gap (59 gaps would be wider than a phone; the gap is each tile's side margins, from
`ui.tiles`: the j-th of n in a row takes j/n of a gap before it and (n-1-j)/n after it, so the tiles of a
row are equally wide and the row ends at the edge) and each tile spans 5 rows as a subgrid (label, value,
change, spark, help), so the label row is as tall
as the tallest label of its row and the values of a row start on one line (`getBoundingClientRect().top`
difference 0). Elsewhere the flex layout with a 2-line label row applies. A tile with the "i" button keeps
40 px free at the end of every label line (`.kpi-has-help .kpi-label { padding-right: 40px }`), so no line
runs under the button.

**"Not available" rule.** When the value is null: the value slot shows the words `common.not_available`
in `--fs-body` 600 `--text-soft` (never in the big number style), followed by one reason line in
`--fs-small` when one exists (`home.not_enough_posts` "Not enough posts yet: 2 of 5", or
`errors.metric_gone`). The sparkline row shows the dashed baseline. The tile is not drillable (no chevron,
not a button) unless posts exist behind it. Same height as its neighbours.

States: default; hover (desktop, `@media (hover: hover) and (pointer: fine)`): `--el-hover`, background
`--card`, chevron moves 2 px right, `--dur-hover --ease-standard`; focus-visible: 3 px `--link` outline,
offset 2; pressed: `transform: scale(.985)` `--dur-1`; selected (its drill panel is open): 2 px inset
`--op-navy` ring + `--tint-select` background; loading: skeleton block 120 x 32 in the value slot and a
skeleton bar in the sparkline row; error: existing inline error under the grid, tiles show "Not available".

**Tile grid (no orphans, no half-empty row).** `.tiles` is a CSS grid with `gap: var(--gap-card)`. JS sets
`data-n` (tile count). Columns:

| Container width | n = 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|
| < 520 px | 2 | 2, last spans 2 | 2 | 2, last spans 2 | 2 | 2, last spans 2 | 2 |
| 520 to 899 | 2 | 3 | 4 (2 x 2 below 680) | 3 + 2, the 2 span 3 cols of a 6-col grid | 3 | 4 + 3 on a 12-col grid | 4 |
| 900 + | 2 | 3 | 4 | 5 | 3 (3 + 3) | 4 + 3 | 4 |

Implementation: a 12-column grid; each tile gets `grid-column: span var(--span)` where JS computes the span
per row so every row fills 12 columns exactly (e.g. 6 tiles at 900+: spans 4,4,4,4,4,4; 7 tiles: 3,3,3,3,4,4,4).
A spanning "wide" tile (phone, odd n) lays out label and value on the left and the sparkline on the right
half (`grid-template-columns: 1fr 1fr`). Results "Show more" (6 extra KPIs) therefore shows 3 + 3, never 4 + 2.

### 2.2 Card and card grid

- One gap: `--gap-card` between every card and grid cell (Home, Results, Other clubs, Posts).
- Card padding: `--pad-card` phone, `--sp-5` from 600 px (unchanged).
- Equal heights in a row: grids use `align-items: stretch`; a card is `display: flex; flex-direction: column`
  and its footer (`.card-foot`, `.sowhat`, the "Give me ideas" action) gets `margin-top: auto`, so bottoms
  and footers line up.
- Fix G3: the insight action aligns to the text column (`.insight-body > .btn-quiet { margin-left: 0; padding-left: 0 }`),
  and a card's last child has no bottom margin.
- Fix G6: list separators use `.post + .post { border-top }` instead of `:first-child` exceptions, so items in
  two columns start on the same line.

### 2.3 Interactive row (format bar, hashtag bar, post-list row, club row)

Anatomy: the whole row is one `<button type="button" class="row-btn">` (or `<a>` when it navigates), min-height
48, full card width, padding `--sp-2 --sp-3`, negative inline margin of `--sp-3` so text stays aligned with
the card's other text; trailing chevron 20 px `--text-soft`.
States: hover `--tint-hover` background, chevron `--op-navy` and 2 px right; focus-visible outline as all
controls (radius 8); pressed `--tint-hover` + scale .99; selected (its panel open) `--tint-select` + 4 px
`--op-navy` left bar. Bars inside the row: fill `--op-navy`; on row hover the track darkens to `--op-line`
only at its edge (1 px inset), no colour change of the fill.

## 3. Interaction layer (D)

### 3.1 State table, every interactive element

| Element | Hover (mouse only) | Focus-visible | Pressed | Selected / current |
|---|---|---|---|---|
| Primary button | `filter: brightness(.92)` (as now) | 3 px `--link` ring, offset 2 (white on navy) | scale .98 | n/a |
| Secondary button | `--surface` fill (as now) + border `--op-navy` | ring | scale .98 | `aria-pressed`: navy fill, white text |
| Quiet button / link | underline 2 px (as now) | ring | none | n/a |
| Icon button | 40 px circle `--tint-hover` behind icon | ring | circle `--op-line-soft` | n/a |
| Link card (Home actions) | `--el-hover`, title underline 1 px | ring on the card | scale .99 | n/a |
| Tile | 2.1 | ring | scale .985 | ring + `--tint-select` |
| Interactive row | 2.3 | ring | `--tint-hover` | `--tint-select` + left bar |
| Rail item | `--tint-hover` | ring inset (offset -3) | none | ball bar + `--surface` (as now) |
| Bottom nav item | none (touch) | ring around indicator pill | indicator `--op-line-soft` | ball indicator (as now) |
| Chip, segmented tab | border `--op-navy` | ring | scale .98 | navy fill (as now) |
| Bar in a bar chart | the column gets a 1 px `--op-line-soft` column band behind it; the bar `--op-blue` | the same as hover + ring on the plot | n/a | bar `--op-blue`, others stay navy |
| Line chart point | a 1 px `--op-line` vertical guide at the nearest point and a 10 px dot with 2 px white ring | same | n/a | same, pinned |
| Heat-map cell | 2 px `--op-ink` outline inside the cell | same + ring on the grid | n/a | 2 px `--op-blue` outline, pinned |
| Table row (Other clubs, Posts) | `--tint-hover` across the row | ring on the row's first cell button | n/a | `--tint-select` + 4 px left bar |
| Sortable column header | underline | ring | n/a | `aria-sort` arrow icon, navy text |

All hover rules sit inside `@media (hover: hover) and (pointer: fine)` so a tap on a phone never leaves a
sticky hover. Transitions: `background-color, box-shadow, transform, color` over `--dur-hover --ease-standard`.

### 3.2 Focus

- Visible focus stays on every interactive element (existing `:focus-visible` rule).
- Headings the app focuses after navigation or when a dialog opens (`h1[tabindex="-1"]`, dialog `h2`) show no
  box: replace `h1:focus-visible { outline ... }` with
  `[tabindex="-1"]:focus, [tabindex="-1"]:focus-visible { outline: none; }`. Screen readers still announce them.
- Focus never lands on a hidden element: the tooltip is never focusable.

### 3.3 Chart tooltips

One shared element per page: `<div class="tip" id="chart-tip" aria-hidden="true" hidden>` appended to
`<body>` (built with `ui.h`, positioned through the CSSOM: `tip.style.setProperty('--x', ...)`).

Anatomy: `--tip-bg` fill, white text, radius 8, padding 8 12, `--el-2`, max-width 260 px; line 1 the label
(`--fs-small` 600, e.g. "Thu, Nov 20"), line 2 the exact value (`--fs-body` 800 tabular, e.g. "2,209 people
reached"), optional line 3 sample (`--fs-small` `--op-mist`, e.g. "3 posts"); on touch a fourth line holds the
button "See 3 posts" (white quiet link, 44 px tall). An 8 px caret points at the mark. Contrast: white on
`#141A47` 16.56; `--op-mist` on it 10.61.

Placement: above the mark, centred; flips below when less than 8 px from the viewport top; clamps 8 px from
the left/right edges (never causes horizontal scroll at 375).

Content per chart:

| Chart | Tooltip lines (string keys in section 8) |
|---|---|
| New followers per day bars | `tip.date` + `tip.new_followers` "12 new followers" + the posts line below |
| Reach per day bars | `tip.date` + `tip.reach` "2,209 people reached" + the posts line below |
| A day (or week) with no number | `tip.date` + `common.not_available` + why (`common.not_available_reason`; a week: `results.week_days_missing`) + the posts line |
| Followers online (bars or heat cell) | `tip.slot` "Thu 7 pm" + `tip.online` "about 380 followers online" |
| Best days and hours heat cell | `tip.slot` + `tip.avg_reach` + sample `home.sample_size` |
| Format / hashtag row | no tooltip (the row shows its numbers in full) |
| Post mix segment (Other clubs) | `peers.mix_tip` "Reels: 5 of 15 posts (33%)" |

The posts line of a day or week counts the settled posts its panel lists (`tip.posts_that_day`, for a week
"N posts"), then `tip.posts_counting` "2 posts still being counted" for posts under 48 h, so the tooltip and
the panel always agree (corrections A3).

Daily series (corrections A2): the bars run over calendar days. A day Meta sent no number for is a dashed
outline (`.bar-none`), never a zero bar, with `results.series_gaps_note` under the chart. For 90 days the
days are grouped in weeks of 7 (oldest first); a week with a day missing has no total (a sum short of that
day would mislead) and the note is `results.series_gaps_week_note`.

The tooltip is measured with `left: 0` before it is placed (corrections B6), so its width, and so the 8 px
clamp, never depends on where it was before. A pointer move over the mark already shown redraws nothing
(B7). A screen render hides it (B5).

### 3.4 How each hover detail is reached without a mouse

| Detail | Mouse | Touch (phone, tablet) | Keyboard |
|---|---|---|---|
| Chart point value | hover shows the tooltip at the nearest mark | tap anywhere in the plot selects the nearest mark and pins the tooltip; drag scrubs; tap outside or the same mark again unpins | Tab reaches the chart (one stop); arrow keys move mark to mark (Home/End first/last; in a heat grid up/down change day); tooltip follows focus |
| Open the posts behind a mark | click the mark | "See N posts" button inside the pinned tooltip | Enter or Space on the focused mark |
| Tile and row details | hover only adds emphasis; everything is already printed | already printed | already printed |
| Club row extra detail | hover tints the row; click expands it | tap the card / row's expand button | Enter on the row button |
| Mix segment counts | hover tooltip | counts are printed in the legend under the bar | legend is text |

Targets on touch: bars (about 12 px wide at 375) are never targets on their own; the whole plot area (343 x
180) is the target and the nearest mark wins, which meets the 48 px rule (BRAND minimum 48; the brief's
44 px is met).

Chart accessibility: the plot becomes `role="group"` with `aria-label` = the chart question and
`aria-roledescription` = `tip.chart_role` ("chart"); one mark at a time has `tabindex="0"` (roving), each mark
`role="img"` with `aria-label` = the full tooltip text ("Thursday, November 20: 2,209 people reached, 1
post"). The existing visually hidden list stays. Remove the "tap the chart toggles the so-what" handler
(G5): the so-what opens only from its own button.

### 3.5 Motion

| What | In | Out | Property |
|---|---|---|---|
| Hover tint, shadow, chevron nudge | `--dur-hover` `--ease-standard` | same | background, box-shadow, transform |
| Tooltip | `--dur-tip` ease-out, from 4 px below | 80 ms | opacity, transform |
| Side panel | `--dur-panel-in` `--ease-out`, from `translateX(24px)` + opacity 0 | `--dur-panel-out` `--ease-in` | transform, opacity |
| Bottom sheet | `--dur-3` `--ease-out` from `translateY(100%)` | `--dur-2` `--ease-in` | transform |
| Scrim | `--dur-2` | `--dur-2` | opacity |
| Sort reorder (Other clubs, panel) | none: rows re-render in place; the sorted header's arrow rotates `--dur-2` | | |
| Numbers | never count up or animate | | |

`@media (prefers-reduced-motion: reduce)`: keep the existing global rule (opacity only at `--dur-1`), and
the chevron nudge, scale on press, sheet slide and panel slide become opacity-only fades. Tooltip appears
without movement.

## 4. Drill-down: "the posts behind this number" (C)

### 4.1 Entry points and what each passes in

Function: `ui.drill(o)` returns `{el, close}`, built on the existing `ui.dialog` (focus trap, Esc, return
focus, `inert` on `#app`) with a new `variant: 'panel'`.
`o = { source, title, summary, posts, sort, sortOptions, empty, opener }`.

| Entry | source | Posts passed | Default sort | Title key |
|---|---|---|---|---|
| Tile "People reached" (Home, Results) | `kpi-reach` | settled posts in the period | reach, high to low | `drill.title_kpi` (METRIC = tile label) + note `drill.note_account` |
| Tile "Saves and shares per 100 reached" | `kpi-rate` | settled posts in the period with a rate (exactly the median's posts); opens only when there is at least one (A8) | rate | `drill.title_kpi` |
| Tile "Followers" / "Net new followers" | `kpi-followers`, `kpi-net` | settled posts in the period | reach | `drill.title_kpi` + note `drill.note_followers` |
| Extra tiles | `kpi-<id>` | settled posts in the period | saves, shares, comments: that number; views, link taps, accounts engaged (no per-post number): reach | `drill.title_kpi` + note `drill.note_account` |
| Format row (Results "Which format works best?") | `format:<format>` | that format's posts in the period | rate | `drill.title_format` |
| Hashtag row | `hashtag:<tag>` | posts whose caption has the tag | reach | `drill.title_hashtag` |
| Best days and hours: top-3 row / heat cell | `slot-row:<dow>:<hr>` / `slot-cell:<dow>:<hr>` | posts published that weekday and hour | reach | `drill.title_slot` |
| Followers online: hour bar (phone) / heat cell | `online-hour:<dow>:<hr>` / `online-cell:<dow>:<hr>` | your settled posts published that weekday within one hour either side, round the week (23:00 takes the next day's 00:00; A9) | reach | `drill.title_slot` + note `drill.note_online`; empty uses `drill.empty_slot` + `drill.btn_plan_slot` |
| Reach bar / new-followers bar (a day or a week) | `reach-day:<from>` / `followers-day:<from>` | settled posts published in that day (or week) | reach | `drill.title_day` + note `drill.note_day` (a week: `drill.note_week`) |
| Home "What is pulling people in" row | `post:<id>` | that post first, then the next two of the list | as listed | `home.pull_title`; from the latest posts: meta `home.pull_latest_range` + note `home.pull_latest_note` (A5) |
| Other clubs: club row "Top posts" | `peer:<username>` | that club's top 3 of the last 30 days | likes + comments | `drill.title_peer`, with `peers.not_for_others` note |

Every opener has a key of its own (B1): a chart prefixes its marks' keys, so only the element she opened the
panel from shows the selected state, and focus returns to a visible element (the phone's hour bars and the
wide heat grid are both in the page, one hidden; the lookup escapes the key with `CSS.escape`).

Fresh posts (under 48 h) are never listed; when any exist inside the filter, the meta line adds
`tip.posts_counting` and the panel shows `drill.not_settled`.

Summary (A6): only panels that compare a subset with the account (format, hashtag, slot, online) have one;
both sides take only posts with people reached. A tile's panel, a day's panel and the pull list have none: a
tile's posts are the period's posts, so the comparison would be the set with itself. When the post limit cut
the list short (`media.complete === false`), a panel with a summary adds `results.based_on_posts`. Saved
numbers add `app.updated_ago`, or while a reload runs "Last updated ... · Refreshing" (A7).

### 4.2 Anatomy

```
+----------------------------------------------+
| [x]                                          |  close icon button 48 (common.close), top right
| Reels: the posts behind it                   |  H2 (drill title), tabindex -1, focused on open
| Last 28 days · 14 posts                      |  meta line --fs-small --text-soft, starts with a capital (D1)
| A typical post here reached 1,582 people;    |  summary (drill.summary), --fs-body; subset panels only (4.1)
| your account's typical post reached 1,060.   |
| Order by [ People reached  v ]               |  native select (drill.sort_label), 48 tall
|----------------------------------------------|
| [thumb 64] Reel · Nov 30                     |  entry (repeat)
|            Which shot took you longest...    |  caption, 2 lines clamp
|            2,310    6.2       96     12      |  value first: --fs-num 18 / 700, tabular (C3)
|            reached  per 100   likes  comments|  label under it, --fs-small --text-soft
|            [Make another like this] View on Instagram ↗   one line from a 350 px list (D7)
|----------------------------------------------|
| ...                                          |
| [ Show 12 more ]                             |
+----------------------------------------------+
```

Entry numbers, own posts: people reached (`posts.col_reach`), saves and shares per 100 (`posts.col_rate`),
then likes and comments; the number the list is sorted by is first and in `--op-navy`. Other clubs' posts:
likes, comments (two numbers only) and the `peers.not_for_others` line once at the top of the list.
The entry is an `<article>` (not one big button; it holds two actions). "Make another like this"
(`drill.btn_make_like`, secondary, small: min-height 48, padding 0 16) opens
`#/create/ideas?format=..&pillar=..&basis=<id>` (own post) or `...&peer=<username>` (another club), the same
URLs "Use as inspiration" uses now; the panel closes first, focus goes to the Create H1.
The two actions sit on one line from a 350 px list, which is a panel about 440 px wide; in a
narrower panel (a 375 phone's sheet, a 400 side panel) they stack, "Make another like this" first
(corrections 2, item 21).

How many: 12 entries, then `drill.show_more` "Show 12 more" (secondary, full width). Sort options use short
labels so the select never truncates in Spanish at 375 (C8): `drill.sort_rate`, `posts.col_reach`,
`drill.sort_per100`, saves, shares, comments, likes, date (other clubs: likes + comments, likes, comments,
date). The entry's rate number is labelled `tile.label_rate_short`; the per-100 number `drill.num_per100`
"People reached per 100 followers" (A4). Changing the sort keeps focus on the select and re-renders the list
in place.

Close button: fixed 48 x 48 (`flex: none`), never squeezed by a long title (C4).

### 4.3 Sizes and placement

| Width | Shape | Size |
|---|---|---|
| < 768 px | bottom sheet (existing sheet look) | full width, max-height `--sheet-max`, top radius `--r-sheet`, handle 40 x 4 in `--border` with `flex: none` (a tall sheet's column must not squeeze it to 0; D5), actions not sticky |
| 768 px and up | side panel from the right | width `--panel-w` (400 to 480), full height under the header (`top: var(--header-h)`), radius 0, left edge 1 px `--op-line-soft`, `--el-2`, own scroll |

Scrim: `rgb(20 26 71 / .24)` on desktop (lighter than dialogs: the numbers behind stay readable),
`.4` on phone. The opener stays visible and shows its selected state while the panel is open. A scrim click
that is the second click of a double click, or comes within 400 ms of opening, does not close it (B3).

History (B4): an open panel owns one entry (same address, `state.opsDrill`) that the phone's Back pops.
Closed any other way, it steps back over its own entry, and only while that entry is still on top (never past
a route change). Until that step back lands, the pop is the panel's: a panel opened meanwhile stays open and
pushes its entry after it. "Make another like this" replaces the panel's entry with the new screen
(`location.replace`), so no step back is left to undo the navigation and Back from Create returns to the
screen. Back that lands on the entry of a panel no longer open steps over it, so Back is never a dead press.

Focus trap (B2): Tab past the last control goes to the first, Shift+Tab before the first goes to the last,
by position in the dialog, so it also holds from the focused title or an entry that is not a Tab stop.

### 4.4 Open and close, focus

- Open: tap/click/Enter on the entry; `#app` gets `inert`; focus to the panel H2; the opener gets
  `aria-expanded="true"` and the selected look.
- Close: close button, Esc, scrim click/tap, the phone's Back (on open `history.pushState({opsDrill: <id>}, '')`
  without changing the hash; `popstate` closes the panel; closing by other means calls `history.back()`
  once, and the shell asks `ui.drillPop()` first so that pop closes nothing; see 4.3 History), or a route
  change (existing `closeAll`).
- Focus returns to the opener (tile, row, or chart mark, which becomes the roving focus).
- Focus trap: Tab and Shift+Tab cycle inside the panel (existing dialog logic).
- ARIA: `role="dialog" aria-modal="true" aria-labelledby=<H2 id> aria-describedby=<summary id>`; the opener
  has `aria-haspopup="dialog"` and an accessible name that ends with `drill.open_hint`.

### 4.5 States

Loading (posts not loaded yet): 3 skeleton entries + `app.loading_instagram`. Empty: centred empty block with
the source's empty key (`drill.empty_generic`, `drill.empty_day`, `drill.empty_slot` + button
`drill.btn_plan_slot` to `#/plan`). Error: the existing error block with `common.try_again`; the panel stays
open. Demo and offline: works on the data already on screen; offline adds `app.offline_banner` text at the
top. Few posts (under 5): `posts.small_sample` under the summary.

## 5. Other clubs as a real comparison (B)

### 5.1 What exists and what Meta allows

For another account, business discovery returns only `followers_count`, `media_count` and recent media
with `like_count` (absent when the club hides likes), `comments_count`, `media_type`,
`media_product_type`, `timestamp`, `permalink`, `caption`. So per club we can show: followers; posts per
week (posts in the last 30 days / (30/7)); likes per post and comments per post (separately) and their sum;
interaction per 100 followers; post mix (Reels, carousels, photos) with counts; top three recent posts with
links. Reach, saves, shares, views and profile visits cannot exist for another club: the screen says so once
(`peers.not_for_others`) and in the drill panel. `analysis.summarizeAccount` already returns all of this
(`mix`, `avgLikes`, `avgComments`, `er`, `perWeek`, `top`).

Meta answers "not found" and "not a professional account" with the same error (code 110/100), so these are
one state.

### 5.2 Desktop (1100 px and up): a sortable table, expandable rows

Choice: a table, because the job is comparing the same number across clubs, which is a column read; cards make
the eye jump. Rows expand in place for the detail (top posts), so the table stays short.

```
Other clubs                                                    [Update all]
Add a club: [ @username              ] [+ Add]
Reach, saves and shares: Instagram does not show these for other accounts.   (i) note line
+-----------------+-----------+---------+------------------+-----------+----------------------+---+
| Club            | Followers | Posts/wk| Interaction/post | Per 100   | Mix of posts (30 d)  |   |
|                 |      ▼    |         | likes · comments | followers |                      |   |
+-----------------+-----------+---------+------------------+-----------+----------------------+---+
|▌You             |   2,340   |   4.7   |   80             |   3.4     | [██████|████|███]    | v |
| @club.padel.demo|           |         |   76 · 4         |           | 9 Reels 6 car. 5 ph. |   |
| Your numbers, for comparison                                                                    |
+-----------------+-----------+---------+------------------+-----------+----------------------+---+
| @padel_demo_dos |  12,800   |   3.5   |  308             |   2.4     | [█████|█████|█████]  | v |
| Posts less often than you; gets fewer likes and comments per follower than you.               |
+ ... expanded row: Top 3 recent posts (3 post cards in a row) + "Make another like this" + Update + Remove
```

- Columns: Club (handle, 700; second line the plain read in `--fs-small` `--text-soft` spanning the full row
  under the numbers), Followers, Posts per week (1 decimal), Interaction per post (sum 700, second line
  "likes · comments" numbers with the words in the header), Per 100 followers (1 decimal), Mix (bar 160 px +
  legend), expand button (48 x 48, chevron, `aria-expanded`, name `peers.btn_details`).
- Numbers right aligned, tabular, `--fs-num`. Header cells are sort buttons (existing `.th-sort` pattern) with
  `aria-sort`; default sort followers high to low; "You" row always stays first whatever the sort (it is the
  reference), marked with a 4 px `--op-navy` left bar, `--tint-hover` background and `peers.you_label`.
- Highest value in each numeric column among the other clubs gets 800 weight (not colour).
- Row hover: `--tint-hover`; the whole row is clickable to expand (the expand button is the accessible
  control; the row click is a mouse convenience).
- Table width at 1280 (content 968 px): Club 20%, Followers 11%, Posts/wk 10%, Interaction 16%, Per 100 13%,
  Mix and expand the rest. Below 1100 the table is not rendered (cards instead), so it never scrolls sideways.
- Short headers (C7): the visible header text is `peers.th_posts_week`, `peers.th_interaction`,
  `peers.th_per_100`, `peers.th_mix` (aria-hidden), with the full column name (`peers.col_*`) in an sr-only
  span; the "likes · comments" line under Interaction (`.th-sub`) never wraps. A header is at most 2 lines
  at 1280 in both languages.
- The expand control is a chevron (right; down when open). A club with no numbers (not loaded, refused,
  loading) has Try again and Remove side by side in its row, not in a row of their own (D4).
- Cards (5.3): each stat shows the value, then the label, then the "likes · comments" split under the label
  on a line of its own (D3). A club with no posts in 30 days posts "0" a week, never "0.0" (A10).

### 5.3 Phone and tablet (below 1100 px): cards

One card per club, your card first, same anatomy for all:

```
+---------------------------------------+
| @padel_demo_dos                  [⋯]  |  H3 handle; [⋯] menu: Update, Remove (48 px)
| Posts less often than you; gets fewer |  plain read, --fs-small, --text
| likes and comments per follower.      |
| +---------+---------+                 |  2 x 2 stat grid (tile style, no sparkline)
| |12,800   | 3.5     |                 |
| |Followers| Posts/wk|                 |
| +---------+---------+                 |
| |308      | 2.4     |                 |
| |294 likes· 14 com. | per 100 foll.   |
| +---------+---------+                 |
| Mix of posts, last 30 days            |
| [██████|█████|█████]                  |  12 px bar, full width
| ■ 5 Reels  ■ 5 carousels  ■ 5 photos  |  legend with counts (always visible)
| [ Top 3 recent posts  > ]             |  row button: opens the drill sheet (source peer)
| Checked 2 min ago                     |
+---------------------------------------+
```

Sort: a select above the cards `peers.sort_label` with the same options as the table columns; your card
stays first. Tablet (600 to 1099): cards in two columns, equal heights (2.2).

### 5.4 Post-mix bar

Stacked horizontal bar, 12 px tall, radius pill, segments in the order Reels (`--mix-reel`), carousels
(`--mix-carousel`), photos (`--mix-photo`), separated by a 2 px `--card` gap (adjacent segments are under
3:1 against each other: navy/blue 2.22, blue/line 1.65, so the gap and the legend carry the distinction;
each segment against white is 12.75, 5.75 and 3.48). Widths set through the CSSOM. Legend below: a 12 px
square of each colour, the count and the word (`peers.mix_reels`, `peers.mix_carousels`, `peers.mix_photos`,
each with a `_one` form), so nothing relies on colour. Hover on a segment: tooltip `peers.mix_tip` (`_one`
form for one post). Bar `role="img"` with `aria-label` = `peers.mix_label`. Zero posts in 30 days, or the
posts not sent: no bar; the reason line under the numbers says why, once (`peers.reason_no_posts`,
`peers.reason_no_media`). Posts of a type Meta does not document stay out of the mix (`peers.note_untyped`);
posts without a readable date are not counted (`peers.note_unreadable`).

### 5.5 The plain read (one sentence per club)

Built from at most two clauses, in this order of priority, comparing the club with your account (same
30-day window):
1. Posting frequency: ratio r = their posts per week / yours. r >= 1.8: `peers.read_twice` (r < 2.5) or
   `peers.read_times` (X = r rounded to one decimal); 1.25 to 1.8: `peers.read_more`; 0.8 to 1.25:
   `peers.read_same`; below 0.8: `peers.read_less`.
2. Mix: if one type is 50 % or more of their posts: `peers.read_share_reels`, `peers.read_share_carousels`
   or `peers.read_share_photos` (PCT), one string per type so Spanish gets its article right.
3. Interaction per 100 followers vs yours, only when clause 2 does not apply: ratio >= 1.2
   `peers.read_more_per_follower`; <= 0.8 `peers.read_less_per_follower`.
Sentence: `peers.read_sentence` "{{A}}; {{B}}." with A starting with the handle. Likes hidden: clause 3 is
skipped. Never words like "better" or "worse"; never a promise.
A count that may be cut short (all 30 posts sent are inside the 30 days) is a lower bound: the club's count
capped gives only `peers.read_more`, never a ratio; her count capped gives only `peers.read_less`; both
capped, no sentence. No sentence at all when the club's posts were not sent, or when her own numbers are
from an earlier load (5.6).
Your own row's line: `peers.read_you` "Your numbers, for comparison."

Demo check (from `js/demo.js`): every demo club posts 3.5 a week vs your 4.7 (r = 0.74): "@padel_demo_dos
posts less often than you; gets fewer likes and comments per follower than you." Their mix is even (5/5/5),
so clause 2 does not apply.

### 5.6 States per club (card and row)

| State | When | Shows |
|---|---|---|
| Not loaded yet | in the list, never loaded this session | handle, `peers.state_not_loaded` (or `peers.state_not_loaded_because` with the reason when a run stopped), numbers as skeletons in "not loaded" style (static `--op-line-soft` blocks, no shimmer), button `peers.btn_update` |
| Loading | lookup running | shimmer skeletons, `aria-busy="true"`, the Update button busy |
| Not found or not professional | `errors.account_not_found`: Graph code 110, or code 100 whose subcode (2207013) or message says the user is not found | `peers.state_not_found` with 6 px `--warn` left bar (not red: it is not her fault), buttons Remove and `peers.btn_check_name` (focuses the add field with the handle filled in); numbers from an earlier good load stay, dimmed, with `peers.last_checked` |
| Instagram refused | rate limit, network, any other code 100, an answer without the account, unknown | `peers.state_refused` with `--op-bad` bar, `common.try_again`; last good numbers stay visible under it, dimmed to 60 % opacity with `peers.last_checked` |
| Likes hidden | `likesHidden` | interaction cells show `peers.hidden_cell` "Hidden" in `--text-soft` 600 (not the number style) + `peers.likes_hidden` in the expanded row |
| No recent posts | `posts30 === 0` | posts per week "0", interaction cells "Not available" (rule 2.1), no mix bar; `peers.reason_no_posts` once |
| Posts not sent | the account came without its media list, and `media_count` is not 0 | posts per week, interaction and mix "Not available" with `peers.reason_no_media`, sorted last, no plain read |
| Demo | demo mode | works on the demo clubs; Add works for demo handles only |

Lookups run one at a time, whoever asked. A rate limit, a dead key, offline or the wrong account stops the
run, and the stop holds for the session: nothing starts on its own again until she presses Update, Update all
or Try again. At most 12 clubs are kept (`storage.MAX_PEERS`) and looked up.

Your own row: loading, error and not-connected states as today (`ownCard`). When her profile or posts are
from an earlier load (cached, or the refresh failed), her row is counted as of that load, dimmed, with
`peers.own_as_of`; no club gets a plain read, and `peers.period_note_stale` replaces `peers.period_note`.

## 6. Grids that balance (Home and Results)

### 6.1 Home

Order on every width (one change from v1.0, see open decision 1): greeting, welcome card (when shown), three
actions, **numbers strip** (period selector + 4 tiles), then Keep / Stop / Pulling.

| Width | Layout |
|---|---|
| 375 | single column. Tiles 2 x 2 (equal heights, 2.1). Pulling people in: 3 compact rows (2.3) with thumbnail 56, type, date, caption 1 line, 2 numbers; the row opens the drill sheet with that post first; "Use as inspiration" moves into the sheet as "Make another like this". |
| 768 | actions 3 across; tiles 4 across (container >= 680) else 2 x 2; Keep and Stop side by side (2 columns, stretch, footers aligned); Pulling full width below as 3 rows. |
| 1280 (content 968) | actions 3 across; tiles 4 across in one row; then a 12-column grid: Keep and Stop stacked in columns 1 to 7, Pulling in 8 to 12. The right column is a single card that stretches to the left column's height; the left column's last card (Stop) stretches to the right card's height. Bottom edges align; no blank half. |

CSS: `.home-columns { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: var(--gap-card); align-items: stretch; }`
`.home-left { display: flex; flex-direction: column; gap: var(--gap-card); } .home-left > :last-child { flex: 1; }`
`.home-right > .card { height: 100%; }`. The glance block leaves `.home-right` and goes above `.home-columns`.

Expected heights at 1280 with demo data: Keep 260 + Stop 210 + gap 24 = 494; Pulling (3 compact rows of 112
+ head 72) = 408, stretched to 494. Difference absorbed by stretch; no blank area over 0 px.

### 6.2 Results

`.charts-grid` keeps two columns from container 900 px, with `align-items: stretch` and `.sowhat { margin-top: auto }`.
Card order and pairing so rows match in height:

| Row | Left | Right |
|---|---|---|
| 1 | Is the account growing? (bars: new followers per day, `results.chart_followers`) | How many people do we reach each day? (bars) |
| 2 | When should I post? (wide) | |
| 3 | Which format works best? | Which hashtags helped? (top 4 rows; `common.show_more` reveals up to 8 inside the card; D8) |
| 4 | Which days and hours worked best? (wide) | |
| 5 | Who follows us? (wide; the three groups cities, ages, gender become three columns at container 900+) | |

Row 3 with demo data: formats 3 rows, hashtags 4 rows: about the same height; stretch closes the rest.

The followers chart (A1) shows Meta's `follower_count` for what it is: new followers per day as bars (weekly
sums for 90 days), each named `tip.new_followers`. No line of totals is drawn (no past totals and no
unfollows are sent). Its so-what is `results.sowhat_followers_up` (with the best day) or
`results.sowhat_followers_flat`, and none when a day has no number. The example data has three posts at one
weekday and hour inside the last 28 days, so best times has rows at 28 days (D9).

### 6.3 Responsive summary

| | 375 | 768 | 1280 |
|---|---|---|---|
| Navigation | bottom bar | bottom bar | left rail 248 |
| Tiles | 2 columns, odd last spans 2 | 4 (>= 680 container) or 2 | 4 / count rule 2.1 |
| Home insights | 1 column | Keep + Stop 2 columns, Pulling below | 7 / 5 columns, balanced |
| Results charts | 1 column | 1 column (container < 900) | 2 columns, paired rows |
| Chart detail | tap = pinned tooltip with "See N posts" | same | hover tooltip, click = drill |
| Drill | bottom sheet 88dvh | side panel 400 | side panel 435 (34vw) |
| Other clubs | cards 1 column, sort select | cards 2 columns | table with expandable rows |
| Horizontal scroll | never (`scrollWidth <= 375`) | never | never |

## 7. Accessibility

- Contrast (WCAG 2.1 ratio = (L1 + 0.05) / (L2 + 0.05), computed): ink on `--tint-hover` 16.38; ink-soft on
  it 7.08; navy on it 11.62; ink on `--tint-select` 15.52; navy on it 11.01; ink-soft on it 6.71; `--op-blue`
  link on it 4.96 (AA); white on tooltip `#141A47` 16.56; mist on tooltip 10.61; mix segments on white 12.75 /
  5.75 / 3.48 (3:1 non-text met; adjacent pairs 2.22 and 1.65, so 2 px white gaps and a text legend are
  required); selected bar `--op-blue` on white 5.75.
- Targets: every control at least 48 x 48 (BRAND); chart plots are single large targets with nearest-mark
  selection; the tooltip's "See N posts" is 44 px tall inside a 260 px box.
- Panel / sheet: `role="dialog"`, `aria-modal`, labelled by its H2, described by the summary, focus trap,
  Esc, focus return (4.4).
- Tooltip: `aria-hidden="true"`; the same text is on the focused mark's `aria-label` (3.4).
- Sortable table: real `<table>` with `<caption class="sr-only">` (`peers.title`), header `<th scope="col">`
  holding a `<button>`; `aria-sort` on the sorted `<th>` only; after sorting, a polite live region says
  `peers.sorted_by`. Expandable row: the expand button has `aria-expanded` and `aria-controls` the detail row
  (`<tr>` with one `<td colspan>`).
- Tiles that open a panel: the tile is a `<button>`; the help "i" button is a sibling placed over the tile's
  corner (positioned, not nested: nested interactive controls are not allowed).
- `prefers-reduced-motion`: 3.5. Language switch re-renders panel contents in place if one is open.

## 8. New interface strings (add to `content-kit/strings/strings.json`, then `npm run build`)

The app says "key", never "token"; no promise of results; no "viral". `{{X}}` filled by code.

| Key | English | Español |
|---|---|---|
| `drill.title_kpi` | {{METRIC}}: the posts behind it | {{METRIC}}: las publicaciones detrás |
| `drill.title_format` | Your {{FORMAT}} posts | Tus publicaciones: {{FORMAT}} |
| `drill.title_hashtag` | Posts with {{HASHTAG}} | Publicaciones con {{HASHTAG}} |
| `drill.title_slot` | Posted on {{DAY}} around {{TIME}} | Publicadas el {{DAY}} cerca de las {{TIME}} |
| `drill.title_day` | Posted on {{DATE}} | Publicadas el {{DATE}} |
| `drill.title_peer` | Top recent posts of @{{USERNAME}} | Mejores publicaciones recientes de @{{USERNAME}} |
| `drill.meta` | {{RANGE}} · {{N}} posts | {{RANGE}} · {{N}} publicaciones |
| `drill.summary` | A typical post here got {{VALUE}} {{METRIC}}. Your account's typical post got {{BASE}}. | Una publicación típica aquí tuvo {{VALUE}} {{METRIC}}. La típica de tu cuenta tuvo {{BASE}}. |
| `drill.note_followers` | Followers come from posts that travel. These are the posts that reached the most people. | Los seguidores vienen de las publicaciones que llegan lejos. Estas son las que llegaron a más personas. |
| `drill.note_day` | The bar's number is for the whole account that day, older posts included, so it is not the sum of these posts. Instagram's day may start at a different hour than yours. | El número de la barra es de toda la cuenta ese día, con las publicaciones anteriores incluidas, así que no es la suma de estas publicaciones. El día de Instagram puede empezar a otra hora que el tuyo. |
| `drill.note_week` | as `drill.note_day`, "that week" | as `drill.note_day`, "esa semana" |
| `drill.note_online` | The followers online are the whole account's at that hour, not these posts'. Instagram's day may start at a different hour than yours. | Los seguidores conectados son los de toda la cuenta a esa hora, no los de estas publicaciones. El día de Instagram puede empezar a otra hora que el tuyo. |
| `drill.num_per100` | People reached per 100 followers | Personas alcanzadas por cada 100 seguidores |
| `drill.sort_rate` | Saves and shares per 100 reached | Guardados y compartidos por 100 |
| `drill.sort_per100` | Reach per 100 followers | Alcance por 100 seguidores |
| `home.pull_latest_range` | Your latest posts | Tus últimas publicaciones |
| `drill.sort_label` | Order by | Ordenar por |
| `drill.btn_make_like` | Make another like this | Haz otra como esta |
| `drill.show_more` | Show {{N}} more | Ver {{N}} más |
| `drill.see_posts` | See {{N}} posts | Ver {{N}} publicaciones |
| `drill.see_post` | See the post | Ver la publicación |
| `drill.open_hint` | opens the posts behind this number | abre las publicaciones detrás de este número |
| `drill.not_settled` | Posts from the last 48 hours are not here yet: Instagram is still counting them. | Las publicaciones de las últimas 48 horas todavía no están: Instagram las sigue contando. |
| `drill.empty_generic` | No posts here in this period. | No hay publicaciones aquí en este periodo. |
| `drill.empty_day` | You did not post that day. People reached that day came from earlier posts. | Ese día no publicaste. Las personas alcanzadas ese día vinieron de publicaciones anteriores. |
| `drill.empty_slot` | You have not posted at this time yet. | Todavía no has publicado a esta hora. |
| `drill.btn_plan_slot` | Plan a post for {{DAY}} {{TIME}} | Planear una publicación el {{DAY}} a las {{TIME}} |
| `tip.chart_role` | chart | gráfico |
| `tip.new_followers` / `_one` | {{N}} new followers / {{N}} new follower | {{N}} seguidores nuevos / {{N}} seguidor nuevo |
| `tip.posts_counting` / `_one` | {{N}} posts still being counted / {{N}} post, still being counted | {{N}} publicaciones que Instagram aún cuenta / {{N}} publicación que Instagram aún cuenta |
| `results.chart_followers` | New followers per day | Seguidores nuevos por día |
| `results.week_days_missing` | Some days of this week are missing. | A esta semana le faltan días. |
| `results.series_gaps_note` | A dashed outline is a day Instagram sent no number for. It does not mean zero. | Un contorno de rayas es un día sin número de Instagram. No quiere decir cero. |
| `results.series_gaps_week_note` | A dashed outline is a week with a day Instagram sent no number for: its total would come up short, so none is shown. | Un contorno de rayas es una semana con algún día sin número de Instagram: su total quedaría corto, así que no se muestra. |
| `tip.reach` | {{N}} people reached | {{N}} personas alcanzadas |
| `tip.posts_that_day` | {{N}} posts that day | {{N}} publicaciones ese día |
| `tip.online` | about {{N}} followers online | unos {{N}} seguidores conectados |
| `tip.avg_reach` | {{N}} people reached on average | {{N}} personas alcanzadas en promedio |
| `tile.trend_label` | Trend for {{RANGE}}: from {{FIRST}} to {{LAST}} | Tendencia de {{RANGE}}: de {{FIRST}} a {{LAST}} |
| `tile.label_rate_short` | Saves and shares per 100 reached | Guardados y compartidos por cada 100 alcanzadas |
| `peers.sort_label` | Order clubs by | Ordenar clubes por |
| `peers.you_label` | You | Tú |
| `peers.col_likes_comments` | likes · comments | me gusta · comentarios |
| `peers.col_mix` | Mix of posts, last 30 days | Tipos de publicación, últimos 30 días |
| `peers.th_posts_week` | Posts / wk | Publ. / sem. |
| `peers.th_interaction` | Interaction / post | Interacción / publ. |
| `peers.th_per_100` | Per 100 followers | Por 100 seguidores |
| `peers.th_mix` | Post mix, 30 days | Tipos, 30 días |
| `peers.mix_reels` / `_one` | {{N}} Reels / {{N}} Reel | {{N}} reels / {{N}} reel |
| `peers.mix_carousels` / `_one` | {{N}} carousels / {{N}} carousel | {{N}} carruseles / {{N}} carrusel |
| `peers.mix_photos` / `_one` | {{N}} photos / {{N}} photo | {{N}} fotos / {{N}} foto |
| `peers.mix_tip` / `_one` | {{TYPE}}: {{N}} of {{TOTAL}} posts ({{PCT}}%) / post | {{TYPE}}: {{N}} de {{TOTAL}} publicaciones ({{PCT}}%) / publicación |
| `peers.top_posts` | Top 3 recent posts | Sus 3 mejores publicaciones recientes |
| `peers.btn_details` | Show details for @{{USERNAME}} | Ver detalles de @{{USERNAME}} |
| `peers.btn_check_name` | Check the name | Revisar el nombre |
| `peers.not_for_others` | Reach, saves and shares: Instagram does not show these for other accounts. | Alcance, guardados y compartidos: Instagram no los muestra para otras cuentas. |
| `peers.hidden_cell` | Hidden | Ocultos |
| `peers.state_not_loaded` | Not loaded yet | Todavía sin cargar |
| `peers.state_not_found` | Instagram can't show this account. It may not exist, or it may not be a professional account. | Instagram no puede mostrar esta cuenta. Puede que no exista o que no sea una cuenta profesional. |
| `peers.state_refused` | Instagram did not answer this time. Try again in a few minutes. | Instagram no respondió esta vez. Vuelve a intentarlo en unos minutos. |
| `peers.sorted_by` | Sorted by {{COLUMN}}, highest first | Ordenado por {{COLUMN}}, de mayor a menor |
| `peers.read_sentence` | {{A}}; {{B}}. | {{A}}; {{B}}. |
| `peers.read_sentence_one` | {{A}}. | {{A}}. |
| `peers.read_twice` | @{{USERNAME}} posts twice as often as you | @{{USERNAME}} publica el doble que tú |
| `peers.read_times` | @{{USERNAME}} posts {{X}} times as often as you | @{{USERNAME}} publica {{X}} veces más que tú |
| `peers.read_more` | @{{USERNAME}} posts more often than you | @{{USERNAME}} publica más seguido que tú |
| `peers.read_same` | @{{USERNAME}} posts about as often as you | @{{USERNAME}} publica más o menos lo mismo que tú |
| `peers.read_less` | @{{USERNAME}} posts less often than you | @{{USERNAME}} publica menos seguido que tú |
| `peers.read_share_reels` | Reels are {{PCT}}% of their posts | los reels son el {{PCT}}% de sus publicaciones |
| `peers.read_share_carousels` | carousels are {{PCT}}% of their posts | los carruseles son el {{PCT}}% de sus publicaciones |
| `peers.read_share_photos` | photos are {{PCT}}% of their posts | las fotos son el {{PCT}}% de sus publicaciones |
| `peers.read_more_per_follower` | gets more likes and comments per follower than you | recibe más me gusta y comentarios por seguidor que tú |
| `peers.read_less_per_follower` | gets fewer likes and comments per follower than you | recibe menos me gusta y comentarios por seguidor que tú |
| `peers.read_you` | Your numbers, for comparison. | Tus números, para comparar. |
| `common.type_reels_plural` | Reels | reels |
| `common.type_carousels_plural` | carousels | carruseles |
| `common.type_photos_plural` | photos | fotos |

(`TYPE` in `peers.mix_tip` uses the `_plural` keys, capitalised by code because it opens the line; English
capital "Reels" is the product name. The other `peers.*` strings S6 added, among them the reasons, notes and
stale-row texts named in 5.4 to 5.6, are in `content-kit/strings/strings.json`.)

## 9. Acceptance

- [ ] At 375, 768 and 1280, in EN and ES, `document.documentElement.scrollWidth` equals the viewport width on
      Home, Results, Other clubs, and with a drill panel open.
- [ ] Home at 1280 and 768 (demo): the bottom edges of the last card in each column differ by 0 px; the four
      tiles are in one row directly under the actions at 1280.
- [ ] Results at 1280: in every two-card row both cards have the same height; no card stands alone in half a row.
- [ ] In any tile row, the value baselines and the sparkline rows line up (QA: compare `getBoundingClientRect().top`
      of `.tile-value` and `.spark` across a row; difference 0).
- [ ] A null value renders the words "Not available" in body size, never in the tile number style; the tile
      keeps its row height.
- [ ] Tile counts 3, 5, 6, 7 never leave an empty grid cell at any width (QA: 6 "Show more" tiles show 3 + 3).
- [ ] Every number is tabular (`getComputedStyle(el).fontVariantNumeric` includes `tabular-nums`).
- [ ] Hover styles exist only under `(hover: hover) and (pointer: fine)`; on a touch emulation no element keeps a hover tint after a tap.
- [ ] Every chart: mouse hover shows the exact value; a tap pins it with "See N posts"; Tab reaches the chart
      once, arrows move, Enter opens the drill; the focused mark's accessible name equals the tooltip text.
- [ ] Tapping a chart no longer toggles "What does this mean?".
- [ ] Each entry point in 4.1 opens the panel with the listed posts and default sort; at most 12 shown, then "Show 12 more".
- [ ] Panel: focus starts on its H2 (no visible box), Tab stays inside, Esc / close / scrim / phone Back close it,
      focus returns to the opener; with reduced motion nothing slides.
- [ ] "Make another like this" opens Create step 2 with the post's format and theme and the based-on line.
- [ ] Other clubs: you are the first row/card under every sort; each club shows followers, posts per week,
      likes and comments separately, interaction per post, per 100 followers, a mix bar with counts, a plain
      read, and top 3 posts with links; reach, saves and shares never appear for another club and the note says why.
- [ ] Each state in 5.6 is reachable in tests (demo: a handle not in the demo list gives "not found").
- [ ] At 1100 px and up Other clubs renders a `<table>` with `aria-sort` on exactly one header; below 1100 no table.
- [ ] No new request leaves the page; CSP unchanged; no `style` attribute in any HTML string (dynamic sizes via CSSOM only).

## 10. Build order (independent slices, one branch each)

| Slice | Scope | Files | Depends on | Estimate |
|---|---|---|---|---|
| S0 Strings | Add section 8 keys EN/ES, rebuild kit | `content-kit/strings/strings.json`, `js/kit.generated.js` | none | 0.5 d |
| S1 Tokens and states | Section 1 tokens, 2.2 card rhythm and footer alignment fixes (G3, G6 separators, G7), 3.1 state table, 3.2 focus rule, 3.5 motion | `css/app.css`, `css/screens/*.css` | none | 1 d |
| S2 Tile | 2.1 tile with sparkline, not-available rule, count rule; used on Home and Results | `js/ui.js`, `js/screens/home.js`, `js/screens/results.js`, `css/app.css` | S1 (S0 for `tile.*`) | 1.5 d |
| S3 Grids | 6.1 Home order and balance, 6.2 Results pairing and hashtag top 4 (corrections D8) | `home.js`, `results.js`, `app.css`, `results.css` | S1 | 1 d |
| S4 Chart interaction | 3.3 tooltip, 3.4 nearest-mark, roving focus, remove chart-tap toggle (G5) | `results.js`, `results.css`, `js/ui.js` (tip helper) | S1 | 2 d |
| S5 Drill-down | 4 panel/sheet variant of `ui.dialog`, history Back, every entry point in 4.1 | `js/ui.js`, `home.js`, `results.js`, `peers.js`, `js/app.js` (router ignores drill popstate), `app.css` | S0, S2, S4 (entry points can land one by one) | 2.5 d |
| S6 Other clubs | 5: table/cards, mix bar, plain read, states, sort | `peers.js`, `more.css`, `js/core/analysis.js` (read helper, pure, tested) | S0, S1; uses S5 for "Top 3" on phone (falls back to inline list until S5 lands) | 2.5 d |

Total 11 engineer-days. S1, S2, S3, S4 and S6 can run in parallel after S0; S5 last.

## 11. Open decisions (recommendation first)

1. **Home order: numbers strip above Keep / Stop on every width.** Recommend yes: the four numbers are the
   first thing a manager checks and today they are below the fold on phone (about y 2750 of a 3268 px page) and orphaned on
   desktop. Alternative: keep v1.0 order and only fix the column balance.
2. **Phone chart taps: two steps (tap shows the value, "See N posts" opens the list).** Recommend yes: a
   12 px bar cannot be aimed at, and opening a sheet on every touch would be noisy. Tiles and rows open in one tap.
3. **"Use as inspiration" on Home's top posts moves into the drill sheet as "Make another like this".**
   Recommend yes: the three big secondary buttons are most of Home's height on a phone today.
4. **Other clubs on desktop: table rather than cards.** Recommend table (comparing columns); cards stay below 1100.
5. **Plain-read thresholds (1.25 / 1.8 / 50 % / 1.2).** Recommend as written; the CTO may move them to
   `analysis.THRESHOLDS` beside the others.

## Result

(To be filled after the build review.)

### Corrections 2 (behaviour as built)

- Day series cover the period asked for: the loader keeps its from / to with each series; a day
  Instagram never sent is a dashed bar, with no weekly total, no so-what and no trend line. Values
  dated outside the period are ignored. A period with no number at all says
  `results.chart_no_numbers`, not "Not enough data".
- 90 days: a last week shorter than 7 days is a faint bar; its tooltip and the screen-reader list
  say `results.partial_week` ("Partial week: 6 days.").
- A followers bar with no posts that day has its own empty text (`drill.empty_day_followers`).
- Other clubs' posts panel: meta "Last 30 days · N posts"; notes for old numbers (`peers.last_checked`
  or `peers.own_as_of`), a refused lookup (its error line) and a lookup running again
  (`peers.loading_club`); no numbers at all: the panel's error with Try again; empty:
  `peers.posts_empty_club` / `peers.posts_empty_you`; "Hidden" likes only for other clubs.
- Clubs an update from the old console could not keep (past 12): one dismissible note on Other
  clubs (`peers.migrated_cut`); closing it clears the count.
- A step back that answers after 600 ms, landing on a closed panel's entry while another panel is
  open, gives that entry to the open panel (no further step back).
- Tiles: padding sits on the tile's content, not the tile, so every state (loading, failed, not
  available) keeps the shared rows. The dashed baseline marks a missing trend only (a data gap);
  tiles with no trend meant (followers, net new followers, the extra tiles) keep an empty row.
- Other clubs: handles never break mid-word (one line, ellipsis, full handle in title); the Club
  column is at least 240 px; card sub-line "76 likes · 4 comments" (`peers.sub_likes`,
  `peers.sub_comments`), each pair unbroken. The table keeps "76 · 4" under the "likes · comments"
  header (see the report for why).
- Mix-bar segments have a 44 px tall hit area; an empty hour's tooltip action reads
  `drill.btn_plan_here`, left-aligned; "Updated just now" is `app.last_updated_now`
  ("Actualizado ahora"); the header handle never breaks mid-word.
- Chart marks keep role img and no aria-expanded (img does not allow it); their selected look shows
  while their panel is open.

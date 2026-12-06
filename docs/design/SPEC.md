# Open Padel Content Studio: screen and component spec

Owner: product-designer (CTO crew). Version 1.0, 2026-12-04. For: frontend-engineer, qa-engineer.
Authority: CEO brief 2 (Treevita-HQ `plans/2026-12-04-ceo-brief-cmo-cto-open-padel-content-studio.md`),
`content-kit/BRAND.md` v1.1, `content-kit/brand/tokens.css`, `content-kit/strings/strings.json` v1.0 (561 strings).
Visual reference: `docs/design/mockups.html` (open it in a browser; seven 375 px frames).

How to read this file: every visible word is a string key from `strings.json`, written as `section.key`
with the Spanish text beside it. Keys marked **MISSING** are not in the kit yet; they are listed in
section 11 for the CTO to get written. Until then the build shows the key itself, never invented copy.
`{{N}}`-style runtime values are filled by code. Numbers in the mockups are invented demo numbers.

---

## 1. Principles

1. One thumb, one screen, one job: each screen answers one question and has one primary button.
2. Say it in her words: plain Spanish first, every number with its meaning and its sample size.
3. Next step always visible: every insight ends in an action (make one, plan it, copy it).
4. Nothing reaches Instagram without a confirm; nothing invented (prices, dates) leaves without a warning.
5. Works on weak signal: last data stays on screen, labelled with its time.

---

## 2. Navigation map

### 2.1 Bottom navigation (phone and tablet, below 1100 px): five items

| Order | Item | Label key | Icon | Contains |
|---|---|---|---|---|
| 1 | Home | `nav.home` "Inicio" | house | Three actions, Keep doing / Stop doing / Pulling people in, week at a glance |
| 2 | Create | `nav.create` "Crear" | plus in rounded square | Step 1 pick, step 2 ideas, step 3 script, saved ideas |
| 3 | Plan | **MISSING** `nav.plan` | calendar | Week view (default), month view, rhythm target, mark as posted |
| 4 | Results | `nav.results` "Resultados" | three bars | Segment "¿Cómo vamos?" (KPIs, charts, what works) and segment "Publicaciones" (post cards) |
| 5 | More | `nav.menu` "Menú" | three lines | Comments, Other clubs, Hashtags, Weekly report, Playbook, Start here, Advanced |

Decision: Comments is not a bottom item. It is the third big action on Home, carries a count badge
on Home and on the Menú item (`comments.unanswered_count`), and is the first row in Menú. Plan
earns the slot because the Chairman's bar names "plan ahead" and the brief's Definition of done
requires adding an idea to next week's plan without help.

### 2.2 Desktop (1100 px and wider)

The bottom bar becomes a left side rail, 248 px wide, full height, white (`--op-paper`) with a
1 px `--op-line-soft` right edge. It lists items 1 to 4, a divider, then the Menú contents
directly (Comentarios, Otros clubes, Hashtags, Informe semanal, Playbook, Empieza aquí, Avanzado),
so "Menú" itself does not appear on desktop. The logo sits at the top of the navy header, not in the rail.

### 2.3 Where each old tab lands

| Old tab (index.html) | New home |
|---|---|
| Setup: token, account id, API version, test | Menú > Empieza aquí (guided, `connect.*`) for her; Menú > Avanzado (`advanced.*`) for the admin |
| Setup: "How this tool helps you grow" | Removed. Replaced by Home blocks and the Playbook link |
| Setup: Data and limits, Backup | Menú > Avanzado (status list, backup, erase) |
| Scorecard: KPIs, followers chart, reach chart, followers online, demographics | Results > "¿Cómo vamos?" |
| Content: insights | Home Keep doing / Stop doing; Results > "¿Cómo vamos?" so-what lines |
| Content: format comparison, best slots, hashtags used | Results > "¿Cómo vamos?" as cards |
| Content: post leaderboard, CSV copy | Results > "Publicaciones" (sortable cards; `posts.btn_copy_table`) |
| Competitors | Menú > Otros clubes |
| Hashtags | Menú > Hashtags |
| Engage: comments, tagged posts | Menú > Comentarios (also Home big action) |
| Weekly report | Menú > Informe semanal |
| (new) | Crear, Plan, Home blocks, install hint, offline banner |

### 2.4 Routing

Hash routes so the page still opens from one file or one link: `#/home` (default), `#/create`,
`#/create/ideas`, `#/create/script/<ideaId>`, `#/create/saved`, `#/plan`, `#/plan/month`,
`#/results`, `#/results/posts`, `#/more`, `#/comments`, `#/peers`, `#/hashtags`, `#/report`,
`#/start`, `#/advanced`. Browser Back walks the same steps. Opening `#/advanced` never happens on
first run.

---

## 3. Design tokens

Use the custom properties in `content-kit/brand/tokens.css` as they are (copy them into the app's
`<style>`; do not retype hex values anywhere else). Add the component tokens below in the same
`:root`. Theme classes: `<body class="op-light">` (default) or `op-dark` (optional).

### 3.1 Colour roles (from tokens.css, light theme)

| Role | Token | Used for |
|---|---|---|
| Page background | `--surface` = `--op-paper-soft` | Behind cards |
| Card | `--card` = `--op-paper` | Cards, sheets, bottom bar, side rail |
| Header | `--op-navy` | Top header band, primary buttons, primary action card on Home |
| Text | `--text` = `--op-ink` | Body |
| Secondary text | `--text-soft` = `--op-ink-soft` | Help, meta lines, inactive nav |
| Headings | `--heading` = `--op-navy` | H1 to H3 on light |
| Link, secondary action, focus ring | `--link` = `--op-blue` | Text links, focus outline |
| Control edge | `--border` = `--op-line` | Inputs, secondary buttons, chips, segmented control |
| Divider only | `--op-line-soft` | Separators; never the only edge of a control |
| Up / warn / down | `--up` `--warn` `--down` | Always with an arrow or a word, never colour alone |
| The spark | `--op-ball` | **One use only:** the active-item indicator in the navigation (fill, navy icon on top). Nowhere else in the light theme |

Placeholder highlight (fill-in chips) uses `--op-warn` text and a 2 px dashed `--op-warn` border
on `--op-paper`. Demo banner uses a 6 px `--op-warn` left bar on `--op-paper`. No other colours.

### 3.2 Contrast pairs used (WCAG 2.1, ratio = (L1 + 0.05) / (L2 + 0.05); values from BRAND.md section 3)

| Pair | Ratio | Where |
|---|---|---|
| `--op-ink` on `--op-paper` / `--op-paper-soft` | 17.97 / 16.62 | Body |
| `--op-navy` on `--op-paper` / soft | 12.75 / 11.79 | Headings, active nav label |
| `--op-ink-soft` on paper / soft | 7.77 / 7.19 | Help, meta, inactive nav |
| `--op-blue` on paper | 5.75 | Links, focus ring (3:1 needed) |
| White on `--op-navy` | 12.75 | Header, primary buttons, on-screen-text bands |
| `--op-mist` on `--op-navy` | 8.17 | Secondary text in header |
| `--op-navy` on `--op-ball` | 10.19 | Active nav indicator icon |
| `--op-ok` / `--op-warn` / `--op-bad` on paper | 5.37 / 5.93 / 6.52 | Change lines, placeholder chips, errors |
| `--op-line` on paper (edges) | 3.48 | Control edges |
| `--op-line-dark` on `--op-navy` (edges) | about 4.5 (L 0.30 vs 0.028) | ES/EN switch edge in header |

Forbidden: `--op-ball` as text or icon on light (1.25); `--op-line-soft` as a control edge; `--op-sky` on light.

### 3.3 Component tokens (add to `:root`)

```
/* spacing: 4 px base */
--sp-1: 4px;  --sp-2: 8px;  --sp-3: 12px; --sp-4: 16px;
--sp-5: 24px; --sp-6: 32px; --sp-7: 48px;
--gutter: clamp(16px, 4vw, 32px);          /* page side padding */

/* type (minimums from BRAND.md: body 18, small 16, never smaller) */
--fs-small: var(--op-size-small);           /* 16px  help, meta, chips, nav labels */
--fs-body:  var(--op-size-body);            /* 18px  body, buttons */
--fs-h3: 20px;
--fs-h2: clamp(24px, 22px + 0.5vw, 28px);
--fs-h1: clamp(30px, 24px + 1.6vw, 40px);
--fs-kpi: clamp(30px, 26px + 1vw, 36px);    /* KPI number, tabular */
--lh-body: 1.5; --lh-head: 1.2;

/* shape */
--r-card: var(--op-radius-card);            /* 12px */
--r-pill: var(--op-radius-pill);
--r-control: 12px;
--r-sheet: 20px;                             /* top corners of bottom sheets */

/* elevation (navy-tinted, never on the logo) */
--el-0: none;
--el-1: 0 1px 2px rgb(16 21 46 / .08), 0 1px 1px rgb(16 21 46 / .04);   /* cards */
--el-2: 0 8px 24px rgb(16 21 46 / .16);                                   /* sheets, toasts, dialogs */

/* sizes */
--tap: var(--op-tap-min);                    /* 48px every control, both axes */
--header-h: 56px;  --nav-h: 64px;  --rail-w: 248px;
--content-max: 720px;                        /* single column reading width */

/* motion */
--dur-1: 120ms;  /* press, toggle */
--dur-2: 200ms;  /* chip select, accordion */
--dur-3: 320ms;  /* sheet in, page step */
--ease-out: cubic-bezier(.2, .8, .2, 1);
--ease-in:  cubic-bezier(.4, 0, 1, 1);
```

Fonts: headings and buttons `var(--op-font-heading)` weight 800 (H1, H2) or 700 (H3, buttons);
body `var(--op-font-body)` 400, emphasis 600. No web-font download: Nunito is used only if the
device has it. Numbers in KPIs, metric rows and time pills: `font-variant-numeric: tabular-nums`.

### 3.4 Breakpoints

| Name | Width | Shell |
|---|---|---|
| phone | below 600 px | Header 56 px, bottom bar, single column, sheets from bottom |
| tablet | 600 to 1099 px | Header 64 px with period selector inside it, bottom bar, content column `--content-max` centred, two-column card grids via container queries |
| desktop | 1100 px and wider | Header 64 px, left rail `--rail-w`, content up to 1040 px with two columns where stated, dialogs centred 480 px wide |

Cards and grids use container queries (`container-type: inline-size` on `.page` and on each card
grid), not viewport queries: grid becomes two columns at container width 520 px, three at 900 px.

### 3.5 Motion rules

- Page step (Create step 1 to 2 to 3): content fades in and moves 8 px up, `--dur-3 --ease-out`.
- Sheet: slides up from bottom `--dur-3 --ease-out`, out `--dur-2 --ease-in`; scrim fades to 40 % navy-deep.
- Toast: rises 8 px and fades in `--dur-2`; leaves after 4 s (6 s when it has Undo).
- Chart so-what line: height and opacity `--dur-2`.
- `@media (prefers-reduced-motion: reduce)`: every transition and animation is `none` or opacity-only
  at `--dur-1`; no transforms; skeleton shimmer off (static `--op-line-soft` blocks).

### 3.6 Dark theme (optional, token mapping only)

`op-dark` from tokens.css. Mapping for component roles: header `--op-navy` stays; page
`--op-navy-deep`; card, rail, bottom bar `--op-navy-raised`; primary button fill `--op-ball` with
`--op-navy-deep` text; secondary button edge `--op-line-dark`, text white; link and focus ring
`--op-sky`; placeholder chip text and dashed edge `--op-warn-dark`; up/down `--op-ok-dark` /
`--op-bad-dark`; nav active indicator stays `--op-ball` (in dark, the primary button also uses
ball: dark theme allows ball for the main call to action per BRAND.md). Light stays the default.

---

## 4. Component library

Each component lists anatomy, sizes, states and accessibility. All interactive elements are at
least `--tap` (48 px) in both directions, including icon buttons and chips. Visible focus on
everything: `outline: 3px solid var(--link); outline-offset: 2px;` (on navy: `outline-color: #FFFFFF`).

### 4.1 Buttons

| Variant | Look | Use |
|---|---|---|
| Primary | Fill `--op-navy`, text white, `--fs-body` 700, pill, min-height 48, padding 0 24 | One per screen or sheet |
| Secondary | Fill `--card`, 2 px `--border` edge, text `--op-navy` | Other actions |
| Quiet | No fill or edge, text `--link`, underline on hover/focus | "Ver más", "Saber más" |
| Icon | 48 x 48, icon 24 px `currentColor`, round; must have `aria-label` from a string key | Refresh, close, back, prev/next |
| Danger | Fill `--op-bad`, text white | Only inside confirm dialogs (erase, disconnect) |
| Full-width | Any variant at width 100 % | Sticky action bars on phone |

States: default, hover (desktop: fill darkens using `filter: brightness(.92)` on primary; secondary
gets `--surface` fill), pressed (scale .98, `--dur-1`; none under reduced motion), focus (ring),
disabled (`aria-disabled="true"`, 45 % opacity, still focusable, a tap shows why in a toast),
busy (label swaps to the `*ing` key such as `app.refreshing`, a 20 px spinner before it,
`aria-busy="true"`, width does not jump: `min-width` set to the idle width).
Labels never truncate; they wrap to two lines inside the pill if needed (min-height grows).

### 4.2 Card

Anatomy: container `--card`, radius `--r-card`, `--el-1`, padding `--sp-4` (phone) / `--sp-5`
(tablet up); optional header row (H2 or H3 + optional quiet action at the end); body; optional footer row of buttons.
Clickable card: whole card is one `<a>` or `<button>`; hover lifts to `--el-2` (desktop only); chevron at the end.
Accessibility: a card that is one link has one accessible name (its title); nested buttons are not allowed inside a link card.

### 4.3 Chip and segmented control

- Chip (choice): pill, min-height 48, padding 0 16, 2 px `--border`, text `--text` `--fs-small` 600. Selected: fill `--op-navy`, text white, check icon 18 px before label. Group is `role="radiogroup"` (single) or a set of `aria-pressed` toggle buttons (multi). Chips wrap onto new lines; never scroll sideways.
- Segmented control (2 or 3 options): track `--surface` with 2 px `--border` edge, radius pill, options equal width; selected option fill `--op-navy`, white text. `role="tablist"` when it switches panels (Results, Plan), each option `role="tab"` with `aria-selected` and `aria-controls`; arrow keys move between tabs.
- Meta chip (read-only, e.g. "Reel", "45 segundos"): no edge, fill `--surface`, text `--text-soft` `--fs-small`, min-height 32 (not interactive).

### 4.4 Bottom navigation

Anatomy: `<nav aria-label="{{nav.main_label MISSING}}">` fixed to bottom, height `--nav-h` plus
`env(safe-area-inset-bottom)`, fill `--card`, 1 px `--op-line-soft` top edge. Five items in a flex
row, each `flex: 1 1 auto; min-width: 48px; padding: 0 4px` (content-sized flex keeps "Resultados"
whole at 16 px on a 320 px screen: label widths sum to about 245 px). Item: icon 24 px in a 56 x 32
indicator pill, label `--fs-small` below. Active: indicator fill `--op-ball`, icon `--op-navy`,
label `--op-navy` 800, `aria-current="page"`. Inactive: icon and label `--text-soft` 600.
Badge on Menú: navy pill with white count (min 24 px), and the item's accessible name adds
`comments.unanswered_count` ("{{N}} sin responder").
Desktop rail: same items as rows 48 px tall, icon + label side by side, active row gets the ball
indicator as a 4 px left bar plus `--surface` fill.

### 4.5 Header

Phone (56 px, `--op-navy`): racket mark `open-padel-mark-white.png` 32 px (alt = `app.name`),
account line (white, `--fs-small` 700; the full string `connect.status_connected` "Conectada
como @{{USERNAME}}", or `connect.status_demo` "Usando datos de ejemplo", or
`connect.status_not_connected` "Sin conectar"; text may wrap to two lines, never ellipsis), ES/EN switch (two 48 x 48 toggle buttons "ES"/"EN" inside a 2 px `--op-line-dark`
pill; group name `app.language_label` "Idioma"; each button `aria-pressed`, `lang` attribute set,
accessible names `app.language_es` "Español" and `app.language_en` "English"), refresh icon button
(`aria-label` = `app.btn_refresh` "Actualizar").
Tablet and desktop (64 px): full logo `open-padel-logo-white.svg` at 140 px width (minimum 120 px
per BRAND.md), account line, period selector (`app.range_label` "Periodo": native `<select>` with
`app.range_7` / `range_28` / `range_90`, white text on navy, 2 px `--op-line-dark` edge), refresh
as a secondary-on-navy button with text `app.btn_refresh`, ES/EN switch.
On phone the period selector is not in the header: it sits at the top of Home's glance block and
of Results (same control, same state). Under the header, `app.last_updated` "Actualizado {{TIME}}"
shows in `--text-soft` on Home and Results only.

### 4.6 Banner (inline, full width, under the header)

Anatomy: `--card` fill, 6 px left bar, icon 24 px, title (700), text, optional buttons row.
Variants: demo (bar `--op-warn`, icon info), offline (bar `--op-ink-soft`, icon wifi-off),
error (bar `--op-bad`, icon alert, `role="alert"`), partial (bar `--op-warn`).
Demo banner full on Home: `app.demo_banner_title` "Estás viendo datos de ejemplo",
`app.demo_banner_text`, `app.demo_banner_how_to_leave`, buttons `app.demo_banner_btn_connect`
"Conectar la cuenta" (primary) and `app.demo_banner_btn_exit` "Salir del ejemplo" (secondary).
On every other screen it is compact: one line `app.demo_banner_title` plus a quiet link
`app.demo_banner_btn_connect`. Offline banner: `app.offline_banner` "Sin internet. Estás viendo los
últimos datos que se cargaron." then `app.last_updated` "Actualizado {{TIME}}" (TIME relative:
`common.minutes_ago` / `hours_ago` / `days_ago`), `role="status"`. Banners do not cover content; they push it down.

### 4.7 Bottom sheet and dialog

Phone: sheet from bottom, `--card`, top radius `--r-sheet`, `--el-2`, max-height 85 vh with its own
scroll, decorative 40 x 4 handle, title H2, close icon button (`common.close` "Cerrar") top right,
actions stuck to the bottom of the sheet. Tablet and desktop: centred dialog 480 px wide, radius `--r-card`.
Confirm dialogs (posting a reply, erase, disconnect, clear plan, hashtag search) are always
dialogs, never toasts, and the safe choice (`common.cancel` "Cancelar") is first in DOM order and
gets initial focus. Accessibility: `role="dialog"` (`role="alertdialog"` for confirms), `aria-modal="true"`,
`aria-labelledby` the title, focus trapped, Esc and scrim tap close (not for confirms: scrim tap does nothing), focus returns to the opener.

### 4.8 Toast

Bottom-centre, above the bottom bar (`bottom: calc(var(--nav-h) + 12px + safe-area)`), max-width
`min(92vw, 480px)`, `--op-navy` fill, white `--fs-body` text, optional action button in white
underline style (`app.toast_undo` "Deshacer"), `--el-2`. One at a time; a new one replaces the old.
Container `role="status" aria-live="polite"` exists in the DOM from page load. Never used for errors
that need reading; those are inline blocks. Keys: `app.toast_copied`, `toast_saved`,
`toast_removed`, `toast_added_to_plan`, `toast_marked_filmed`, `toast_marked_posted`,
`create.claude_copied`, `comments.success`, `connect.disconnected_toast`, `advanced.erased_toast`.

### 4.9 KPI card

Anatomy: label `--fs-small` 600 `--text-soft` (wraps, never truncated), number `--fs-kpi` 800
`--heading` tabular, change line `--fs-small`: arrow icon + text from `results.change_up` /
`change_down` / `change_equal` / `change_none`, coloured `--up` / `--down` / `--text-soft`
(word and arrow carry the meaning; colour is extra). Help: an icon button "i" (`common.learn_more`
as accessible name) toggles the `*_help` text below (`aria-expanded`).
Grid: one column below container 520 px; two columns above; four on desktop.
States: loading (skeleton number block 120 x 36), no data (`common.not_available` "Sin dato" in place of number), small numbers (if both periods under 20, add `results.small_numbers_note` once under the grid).

### 4.10 Insight card (Keep doing / Stop doing items)

Anatomy: leading 32 px round icon (Keep: arrow-up on `--surface`, icon `--up`; Stop: pause icon,
`--warn`), sentence `--fs-body` (from `posts.insight_*` or the MISSING `home.stop_*` keys, numbers
inline in 700), sample line `--fs-small` `--text-soft` (MISSING `home.sample_size` "on {{N}}
posts"), optional quiet action (`create.btn_get_ideas` "Dame ideas" opens Create with the
format/theme preselected). Never truncated.

### 4.11 Post card (Pulling people in, Results > Publicaciones, Comments context, mark-as-posted picker)

Anatomy: thumbnail 72 x 72 radius 8 (`alt` = first 80 characters of caption, or `common.type_*` if no caption);
meta row: type meta chip (`common.type_reel` / `type_carousel` / `type_image` / `type_video`),
date (browser locale, short); caption excerpt: first 2 lines (CSS line clamp is allowed here only,
because it is the post's own text and the full text is one tap away on Instagram); metric row:
up to three metrics as "number + label" pairs (`posts.col_saves`, `col_shares`,
`col_reach_vs_followers`, or `col_reach`, `col_rate`), tabular; reason line (Pulling people in only);
actions: `peers.btn_use_as_inspiration` "Usar como inspiración" (secondary, opens Create prefilled),
`posts.btn_open_post` "Ver en Instagram" (quiet, opens permalink in new tab).
Selected state (picker): 2 px `--op-navy` edge + check.

### 4.12 Idea card

Anatomy: rank number (`--fs-h3` 800 navy, `aria-hidden`, list order carries rank), hook text
`--fs-h3` 700 in quotes (the idea's hook), template name `--fs-small` `--text-soft`, meta chips
(format label `create.formats.*.label`, theme `create.themes.*.label`, length `create.length_seconds`
/ `length_slides` / `length_stories` / `length_one_photo`), why block: label `create.label_why`
"Por qué te la sugerimos" (700, `--fs-small`) + one line from `create.why_*`; based-on line
`create.label_based_on` "Basada en" + `create.based_on_*`. Actions: primary
`create.btn_full_script` "Ver el guion completo"; icon-and-text secondary `create.btn_save_idea`
"Guardar idea" toggling to `create.btn_idea_saved` "Idea guardada" (`aria-pressed`).

### 4.13 Script blocks

Each block is a card with H2 (section key), optional help line, body, optional copy icon button
(`aria-label` = the copy key). Blocks in order: hook, beats/slides/stories, shot list, audio, caption,
hashtags, best time, consent, fill-in. Body text `--fs-body`, preserves line breaks (`white-space: pre-wrap`).

### 4.14 Timeline beat (Reel) and frame (carousel slide, Story)

Overview bar at the top of the beats block: one 12 px tall bar, radius pill, split into segments
whose widths are `(end - start) / length_seconds`; segments alternate `--op-navy` and `--op-blue`
with a 2 px `--card` gap; `aria-hidden="true"` (the list below carries the information).
Beat row: left column 88 px with the time pill (`create.beat_time` "{{START}} a {{END}} s", navy
outline pill, tabular, `--fs-small` 700) and below it a vertical rail whose height grows with the
beat's text (not proportional; the overview bar shows proportion). Right column: on-screen text
shown as it will look on video: white on `--op-navy` band, `--fs-body` 800, padding 8 12, radius 8,
preceded by a visually hidden label `create.sec_onscreen` "Texto en pantalla"; then action text
`--fs-body`; then voiceover, labelled MISSING `create.sec_voiceover`, in `--text-soft` with a mic icon.
Below 360 px the left column becomes a row above the content. Carousel slides use the same row
with `create.slide_label` "Imagen {{N}}" in place of time; Stories use `create.story_label` and
show the sticker (type and options) as meta chips.
List semantics: `<ol>`; each beat `<li>` whose accessible text starts with the time.

### 4.15 Placeholder chip (fill-in)

Inline in caption, on-screen text, voiceover and replies wherever `{{NAME}}` from
`content/placeholders.json` appears. Rendered as a button: dashed 2 px `--op-warn` edge, text
`--op-warn` 700, radius 6, shows the placeholder's `label` in her language (for example "Duración"),
not the raw braces; min-height 32 inline, but its tap area is padded to 48 by an invisible
`::after` outset (inline text cannot reflow to 48). Accessible name: label + ", " + hint.
Tap opens the fill-in sheet: H2 = label, help = hint, one text input, buttons `common.save`
"Guardar" (primary) and `common.cancel`. Saving replaces every occurrence of that placeholder in
this idea and turns the chip into plain text with a 2 px `--op-ok` underline (still tappable to edit).
Copy text always uses the raw `{{NAME}}` for any unfilled placeholder.
Inside an on-screen-text band (navy) the chip uses white text and a 2 px dashed white edge
(12.75:1), since `--op-warn` on navy fails.

### 4.16 Calendar day cell (month view) and day section (week view)

Day section (week): header row with `create.plan_days.*` "Lunes" + date number, MISSING
`plan.suggested_slot` chip when the followers-online data has a peak that day, then plan entries,
then an "add" secondary button `create.btn_add_to_plan` "Agregar al plan". Today: header text
`common.today` "Hoy" appended, 4 px `--op-navy` left bar.
Month cell: button 48 x min 56, date number top-left `--fs-small` 700 tabular, up to three 8 px
dots (navy = planned, ok-green ring = posted, line = skipped) plus a count "+2"; dots are
`aria-hidden`; the cell's accessible name is the full date plus "{{N}} publicaciones" (`common.unit_posts`).
Today: navy ring; selected: navy fill, white text. Outside-month days `--text-soft`, still tappable.
Weekday header row uses `create.plan_days_short.*` "Lun".

### 4.17 Plan entry

Anatomy: format icon 24 px, hook text (700, wraps), meta line (time if set, theme label), status
chip: planned (MISSING `plan.status_planned`), filmed (`create.status_filmed` "Grabada"), posted
(`create.status_posted` "Publicada", ok icon), skipped (MISSING `plan.status_skipped`).
Posted and linked: a result row under it with `posts.col_reach` and `posts.col_rate` values and
`posts.btn_open_post`. Tap entry opens the entry sheet (section 8.4).

### 4.18 Comment card

Anatomy: author line `comments.comment_by` "@{{USERNAME}} escribió:" + relative date; comment
text `--fs-body`; mini post context (thumbnail 40 px + first line of caption); status chip
`comments.status_unanswered` / `status_answered`. Suggestion block (`--surface` fill, radius 8):
label `comments.suggestion_label` "Sugerencia", text with placeholder chips, note
`comments.suggestion_note`, follow-up note for her (MISSING `comments.follow_up_label` as its
label; text from `replies.json` `follow_up`). Reply area: `<label>` (visually hidden,
`comments.btn_reply`) + textarea (min 3 lines, `comments.reply_placeholder`), buttons:
`comments.btn_use_suggestion` "Usar sugerencia" (secondary), `comments.btn_post_reply` "Publicar
respuesta" (primary), `comments.btn_clear` "Borrar" (quiet), `comments.btn_open_instagram` (quiet).
Intent with `action: "hide_or_report"`: no suggestion and no reply area, only the follow-up note
and `comments.btn_open_instagram`.

### 4.19 Empty, loading and error blocks

- Empty: centred in its card, 48 px line icon `--text-soft`, one sentence (screen's `*.empty*`
  key), one action button when there is a next step. Never a blank card.
- Loading: skeleton blocks in the shape of the content (`--op-line-soft` fill, shimmer off under
  reduced motion), the container `aria-busy="true"`, and one visually present line with the
  screen's `app.loading_*` key inside `role="status"`. After 8 s add `app.loading_slow`.
- Error: card with 6 px `--op-bad` left bar, title `errors.title` "Algo no salió bien", message
  from the matching `errors.*` key, button `common.try_again` "Intentar de nuevo". `role="alert"`.
  Previously loaded data stays visible below the error block.
- Partial: banner `errors.partial_data` above the content; content stays.

### 4.20 Progress meter (rhythm target, hashtag counter)

Track 12 px `--op-line-soft` with a 1 px `--op-line` edge, fill `--op-navy`; text label beside it
carries the numbers. `role="meter"` (`aria-valuemin`, `aria-valuemax`, `aria-valuenow`,
`aria-valuetext` = the visible text). At 100 % the fill becomes `--op-ok` and a check icon appears.

---

## 5. App shell and global states

### 5.1 Phone wireframe (375 px)

```
+-----------------------------------------+
| [mark] Usando datos de      [ES|EN] [↻] |  header 56, navy
|        ejemplo                          |
+-----------------------------------------+
| ▌ Estás viendo datos de ejemplo         |  demo banner (compact off Home)
|   Conectar la cuenta                    |
+-----------------------------------------+
|                                         |
|        page content (single column)     |
|        side padding --gutter            |
|        bottom padding nav-h + 24        |
|                                         |
+-----------------------------------------+
| [Inicio] [Crear] [Plan] [Resultados] [Menú] |  bottom nav 64 + safe area
+-----------------------------------------+
```

Skip link `app.skip_to_content` "Ir al contenido" is the first focusable element. Landmarks:
`<header>`, `<nav>`, `<main id="main">`, footer text in Menú only (`app.footer_privacy`,
`app.footer_brand`). Focus order: skip link, header (account, ES/EN, refresh), banner buttons,
main content, toast action, bottom nav. On route change, focus moves to the page H1 (`tabindex="-1"`)
and `document.title` becomes "<H1> · `app.name`".

### 5.2 First run (no stored state)

Opens on `#/home` in demo mode at once: demo data loads from the built-in demo responder (a
made-up padel club, invented numbers, no real names), full demo banner shows, and Home shows the
welcome card (`home.welcome_title` "¡Hola! Te damos la bienvenida", `home.welcome_text`,
`home.welcome_hint`, buttons `home.welcome_btn_start_here` "Empieza aquí" (secondary) and
`home.welcome_btn_dismiss` "Entendido" (quiet)). No Setup wall, no technical word on screen.
`home.welcome_btn_demo` is not shown because demo is already on.

### 5.3 Language

Default `es`; `<html lang>` follows the switch; choice stored in localStorage. Switching re-renders
in place, keeps scroll position and route, and announces nothing (the page simply changes). The
generated script language is chosen in Create, independent of the interface language (default = interface language).

### 5.4 Offline and stale data

Last successful data is cached (localStorage) and rendered on start before any network call. If a
fetch fails with no network: offline banner (4.6), refresh button disabled with
`aria-disabled` and a toast `errors.offline` on tap; Create, Plan, saved ideas and the script view
work fully offline (generator is local). If data is older than 24 h while online, `app.last_updated`
turns `--warn` and gains a clock icon.

### 5.5 Install-to-home-screen hint

Shown once on Home, as the last card, from the second visit on, only when not already installed
(`display-mode: standalone` false). Android/Chrome with `beforeinstallprompt`: button triggers the
prompt. iOS Safari: text explains Share then "Add to Home Screen". Dismiss stores a flag.
Strings all MISSING: `app.install_title`, `app.install_text_android`, `app.install_text_ios`,
`app.install_btn`; dismiss uses `home.welcome_btn_dismiss` "Entendido".
Manifest (for the engineer): name `app.name`, short_name "Open Padel", `display: standalone`,
`background_color #F4F6FB`, `theme_color #222B70`, icons from `open-padel-avatar-512.png`
(plus a 192 px export), `start_url: "./#/home"`.

### 5.6 Shell acceptance criteria

- [ ] At 375 px no screen scrolls sideways (`document.documentElement.scrollWidth <= 375`) in ES and EN.
- [ ] Bottom nav shows exactly five items below 1100 px, a left rail at 1100 px and wider, and "Resultados" is never cut at 320 px.
- [ ] Active nav item has `aria-current="page"`, bold navy label and the ball indicator.
- [ ] Every interactive element measures at least 48 x 48 px (placeholder chips by their padded tap area).
- [ ] First load with empty storage lands on Home in demo mode with the full demo banner; no screen asks for a key.
- [ ] ES/EN switch changes every visible label, keeps the route, and is remembered after reload.
- [ ] With the network off after one load, Home and Results still show numbers, the offline banner shows the update time, and Create still produces a script.
- [ ] Tab order follows 5.1; every route change moves focus to the H1.
- [ ] With reduced motion on, no element moves (only opacity changes).
- [ ] No string on screen differs from `strings.json` (QA: compare rendered text against the file for both languages).

---

## 6. Home (`#/home`)

### 6.1 Wireframe 375 px (demo, Spanish)

```
[header]
[full demo banner: on Home only]
Buenas tardes                                  H1 home.greeting_afternoon
¿Qué hacemos hoy?                              home.greeting_subline
+---------------------------------------+
| [+] Crear contenido                 > |   navy card, white text (primary)
|     Ideas, guiones de Reels y textos  |   home.card_create_*
|     basados en lo que ha funcionado...|
+---------------------------------------+
| [▮] Ver cómo vamos                  > |   white card
|     Seguidores, personas alcanzadas...|
+---------------------------------------+
| [💬] Responder comentarios  (3 sin  > |   badge home.card_comments_badge
|      responder)                       |
+---------------------------------------+

[home.keep_title MISSING]                                H2
 (↑) El formato que mejor te funciona es Reel: 4,8 guardados
     y compartidos por cada 100 personas, frente a 2,1 en los demás.
     [home.sample_size: 14 publicaciones]          Dame ideas >
 (↑) Lo que publicas jueves cerca de las 19:00 llega a más
     personas: 1.240 en promedio.   [sample 6]
 (↑) Los textos con una pregunta reciben 9 comentarios ...

[home.stop_title MISSING]                                H2
 (‖) [home.stop_item_format MISSING, FORMAT = Publicación (una foto)]
     [sample 7]
   or, below threshold:
 (i) [home.stop_not_enough]

[home.pull_title MISSING]                                H2
 [thumb] Reel · 26 nov
         "¿Nunca has jugado pádel? Mejor..."
         38 Guardados  21 Compartidos  182 Alcance frente a seguidores
         [home.pull_reason_shares]
         [Usar como inspiración]   Ver en Instagram
 [second post] [third post]

Esta semana de un vistazo                     H2 home.glance_title
 Periodo [Últimos 7 días v]   Actualizado hace 5 minutos
 +------------------+------------------+
 | Seguidores 1.482 | Seguidores       |
 | ↑ Subió 3%...    | ganados 41       |
 +------------------+------------------+
 | Personas         | Guardados y      |
 | alcanzadas 6.930 | compartidos...3,9|
 +------------------+------------------+
[install hint card, from 2nd visit]
[bottom nav: Inicio active]
```

Greeting key by local hour: 5 to 11 `greeting_morning`, 12 to 18 `greeting_afternoon`, else `greeting_evening`.

### 6.2 Blocks and rules

**Three actions** (in this order: Create first because it is the main job; then Results, then
Comments). Each is one link card (4.2): icon 32 px, title `home.card_*_title` (H3), description
`home.card_*_desc`. On tablet and desktop the three sit in one row (container 900 px: three
columns) and show the button text `home.card_*_btn` as a trailing quiet label. Comments card shows
`home.card_comments_badge` when N > 0. The Create card uses navy fill (white text 12.75:1); the others are white cards.

**Keep doing** (`home.keep_title` MISSING). Up to three insight cards (4.10), chosen in this order
when the data supports them: best format (`posts.insight_best_format`), best slot
(`posts.insight_best_slot`), best theme (MISSING `home.keep_item_theme`), question captions
(`posts.insight_question`), best hashtag (`posts.insight_best_hashtag`). An item qualifies when
its group beats the account's own median save+share rate (or reach, for slot and hashtag) and has
at least 3 posts. Each shows `home.sample_size` (MISSING) with the group's post count. Action:
`create.btn_get_ideas` "Dame ideas" for format and theme items (opens Create step 1 with that
format/theme selected); slot items get `create.btn_add_to_plan` "Agregar al plan" (opens Plan at
the next such day). If nothing qualifies: `posts.insight_no_difference`.

**Stop doing** (`home.stop_title` MISSING). Kind tone, never red. Up to two items from format,
theme, slot and hashtag-count groups that are below 75 % of the account median save+share rate in
the current period and in the previous one, with at least 5 posts in the group (thresholds are
constants `STOP_MIN_N = 5`, `STOP_RATIO = 0.75`, to be confirmed in the solution-architect ADR).
Sentences: MISSING `home.stop_item_format`, `home.stop_item_theme`, `home.stop_item_slot`,
`home.stop_item_hashtags`. Sample line as Keep. If no group meets the sample size: one info row
with MISSING `home.stop_not_enough` (must say: not enough posts yet to tell, and roughly how many
more are needed via `{{N}}`). If groups meet the sample but none is below: `posts.insight_no_difference`.

**Pulling people in** (`home.pull_title` MISSING). Top three posts of the period ranked by
save+share rate, ties broken by reach from non-followers (`reach / followers`). Post card (4.11)
with metrics saves, shares, reach vs followers, and one reason line chosen by the post's strongest
signal: MISSING `home.pull_reason_saves`, `home.pull_reason_shares`, `home.pull_reason_new_people`.
Button `peers.btn_use_as_inspiration` "Usar como inspiración" opens `#/create/ideas` with format
and theme taken from the post and the first idea's based-on line `create.based_on_your_post`
"Tu publicación del {{DATE}}". Fewer than 3 posts in the period: show what exists; zero: `posts.empty`.

**This week at a glance**: `home.glance_title`; period selector (phone only, 4.5); four mini KPI
cards (4.9 without help toggles): `home.glance_followers`, `glance_net_followers`, `glance_reach`,
`glance_save_share_rate`, each with `home.glance_vs_last_week` change line. No data: `home.glance_no_data`.

**Not connected and not demo** (after she taps "Salir del ejemplo"): the three actions stay; the
blocks are replaced by one card `home.not_connected_title`, `home.not_connected_text`, buttons
`connect.btn_connect` "Conectar la cuenta" (primary, to `#/start`) and `connect.btn_demo` "Probar
con datos de ejemplo" (secondary). Link `home.link_start_here` sits under the greeting.

### 6.3 768 px and desktop

768: three actions in one row; Keep and Stop side by side (two columns at container 520+); Pulling
in cards in a two-column grid; glance grid four across. Desktop: content 1040 px max; left column
(Keep, Stop) and right column (Pulling in, glance) at 60/40.

### 6.4 States

Loading: skeletons for blocks, `app.loading_instagram`. Error: error block per failed block, other
blocks render. Demo: full banner + demo data. Offline: banner + cached data. Partial: banner.

### 6.5 Acceptance

- [ ] Home shows Create, Results, Comments action cards in that order, each one tap from Home.
- [ ] Every Keep and Stop item shows a number and a sample size line.
- [ ] With fewer than 5 posts in every group, Stop shows `home.stop_not_enough` and no Stop item.
- [ ] No Stop item uses `--op-bad` or the word "mal"; icons are pause, not cross.
- [ ] "Usar como inspiración" on a top post opens the idea list with that post's format and theme and shows "Tu publicación del {{DATE}}" on the first idea.
- [ ] The comments badge count equals the unanswered count on the Comments screen.

---

## 7. Create (`#/create`, `#/create/ideas`, `#/create/script/<id>`, `#/create/saved`)

### 7.1 Step 1, pick (375 px)

```
Crear contenido                                H1 create.title
Ideas basadas en lo que ha funcionado en tu cuenta.   create.subtitle
Ideas guardadas (3) >                          quiet link create.saved_title + count
1. Elige el formato                            H2 create.step_format
( ) [▶] Reel                                   radio rows 64+ px
        Video corto y vertical. Ideal para...  create.formats.reel.help
( ) [▦] Carrusel
( ) [▢] Publicación (una foto)
( ) [◔] Secuencia de historias
2. Elige el tema                               H2 create.step_theme
[✓ Sorpréndeme] [Aprende pádel] [Vive el club]
[Comunidad] [Clases y academia]
[Torneos y eventos] [Reserva y novedades]      chips wrap
Elegimos el tema según lo que mejor te ha funcionado.   help of selected
3. Elige el idioma                             H2 create.step_language
¿En qué idioma va el texto de la publicación?  create.step_language_help
[✓ Español] [Inglés] [Los dos (español e inglés)]
+---------------------------------------+
|            Dame ideas                 |      sticky primary, above nav
+---------------------------------------+
```

Defaults: format Reel, theme Sorpréndeme (`create.themes.surprise`), language = interface
language. So "Dame ideas" works with zero choices. Format rows are a `role="radiogroup"` with
`aria-labelledby` the H2; theme and language are chip radiogroups. The help of the selected theme
shows under the chips in a `aria-live="polite"` line. Last choices are remembered.
Prefilled entry (from Home or Results "Usar como inspiración", or Keep "Dame ideas") skips this
step and goes straight to step 2 with the choices shown as meta chips at the top and
`create.btn_back` "Volver" to change them.

### 7.2 Step 2, ideas (375 px)

```
[<] Volver                                     icon+text, create.btn_back
Tus ideas · 4 ideas                            H1 create.ideas_title + create.ideas_count
[Reel] [Clases y academia] [Español]           meta chips of the request
(i) Estas ideas salen de lo que ya funcionó...  create.honest_note (info, --surface)
+---------------------------------------+
| 1  "¿Nunca has jugado pádel? Tu       |      idea card 4.12
|    primera clase empieza aquí."       |
|    Así es tu primera clase            |
|    [Reel] [Clases y academia] [45 segundos]
|    Por qué te la sugerimos            |
|    Se parece a tu publicación con más |
|    guardados y compartidos: "...", con|
|    6,2 por cada 100 personas alcanzadas.
|    Basada en: Tu publicación del 26 nov
|    [ Ver el guion completo ]          |
|    [☐ Guardar idea]                   |
+---------------------------------------+
| 2 ... | 3 ... | 4 ...                 |
[ Más ideas ]  Empezar de nuevo
```

Ranking and why-lines follow content-kit README "How an idea is put together"; with too little
data every idea uses `create.why_starter` and `create.based_on_starter`. Loading: three skeleton idea
cards + `app.loading_ideas` (generator is local, expect under 300 ms; skeleton shows only if over 150 ms).
`create.btn_more_ideas` appends up to 3 more (never repeats an idea on screen); when templates run
out the button hides. `create.btn_start_over` returns to step 1 with defaults.

### 7.3 Step 3, script (375 px, Reel)

```
[<] Volver            Guion completo           sub-bar 56: create.btn_back + create.script_title
"Así suele ser una primera clase de pádel,     hook as H1 (quoted)
 aunque nunca hayas jugado."
[Reel] [Clases y academia] [45 segundos]
▌Faltan 1 datos por completar   Completar >    fill-in summary banner (warn bar)
                                               create.placeholder_count (see 11, item 28)
Gancho                         [Cambiar ⇄]     H2 create.sec_hook, btn MISSING create.btn_swap_hook
Lo primero que se ve y se oye...               create.sec_hook_help
"Así suele ser una primera clase..."

Paso a paso, con segundos                      H2 create.sec_beats
[■■■|■■■■■■|■■■■■■■|■■■■■■■|■■■■■|■■■]        overview bar
(0 a 4 s)  ▐Tu primera clase de pádel▌          on-screen band (white on navy)
     │     El alumno entra a la cancha y el...  action
     │     🎙 [voiceover]                       create.sec_voiceover MISSING
(4 a 12 s) ▐Primero, cómo agarrar la raqueta▌
 ...
(40 a 45 s)▐Clases de [Duración]: escríbenos por DM▌   placeholder chip inside band
                                                       (chip on navy: white dashed edge)
Lista de tomas                                 H2 create.sec_shots (ol)
Audio                                          H2 create.sec_audio
Texto de la publicación          [⧉]           H2 create.sec_caption, copy icon
Hashtags                         [⧉]           chips (read-only meta chips) #miramarfl ...
Mejor momento para publicar                    create.sec_best_time
jueves, cerca de las 19:00  [Agregar al plan]  create.best_time_value
[consent heading MISSING create.sec_consent]   consent_note text, info style
Completa antes de publicar                     create.sec_fill_in
Antes de publicar, completa lo que está...     create.placeholder_warning
 [Duración]  Ejemplo: 60 minutos   [Editar]    label + hint + common.edit
Escribirlo con Claude                          secondary button create.btn_claude
Copiamos un resumen completo de esta idea...   create.claude_help (always visible)
Imprimir   Compartir                           quiet buttons create.btn_print, MISSING common.share
+---------------------------------------+
| [Copiar guion]  [⧉ texto] [# ] [☐] [⋯]|      sticky action bar
+---------------------------------------+
```

Sticky action bar (above bottom nav, `--card`, top edge `--op-line-soft`, `--el-2`): primary
`create.btn_copy_script` "Copiar guion" (flex 1), then icon buttons with visible text below at
tablet+: `create.btn_copy_caption`, `create.btn_copy_hashtags`, `create.btn_save_idea`, and
"more" (`common.show_more` as name) opening a sheet with: `create.btn_add_to_plan`, share
(MISSING `common.share`), `create.btn_print`, `create.btn_claude`. At 375 px the icon buttons are
48 px each: 4 x 48 + gaps leaves the primary at about 140 px; if the primary label would wrap to
3 lines, hide the caption and hashtag icons into "more" (container query at bar width < 360).

Copy behaviour: if the copied text contains any unfilled manager placeholder, open the warning
dialog first: title `create.sec_fill_in`, text `create.placeholder_warning` +
`create.placeholder_count`, list of the remaining labels, buttons MISSING `create.fill_first`
(primary, closes and scrolls to "Completa antes de publicar") and MISSING `create.copy_anyway`
(secondary, copies with raw `{{NAME}}`). With nothing left: copy at once, toast
`app.toast_copied`. Copy failure: inline `errors.copy_failed` and the text is selected in a read-only textarea.
"Copiar guion" text format: hook, beats as "0-4 s | on-screen | action | voice", shots, audio,
caption, hashtags, best time; in the script's language.

Swap hook: replaces the hook with the next hook of the same theme and format from `hooks.json`,
cycling; previous hook restorable with the toast's `app.toast_undo`.
Share: `navigator.share({ text })` with the caption + hashtags; if unavailable, copy and toast.
Print: print stylesheet: white, no header/nav/action bar, logo navy at 140 px top, all blocks
expanded, placeholders shown as "[Duración]" bracketed and underlined, footer `create.print_footer`.
Write with Claude: copies the brief (`create.claude_brief_intro`, voice, words to avoid, template,
her top posts, placeholder list, `create.claude_brief_request`); toast `create.claude_copied`;
then `create.btn_open_claude` "Abrir claude.ai" appears under the button (opens
`https://claude.ai/new` in a new tab; no data in the URL).
Add to plan: sheet `create.plan_choose_day` "¿Qué día?" with the next 7 days as radio rows
(`create.plan_days.*` + date), the suggested day pre-selected and marked with `plan.suggested_slot`
(MISSING); `common.save` adds it; toast `app.toast_added_to_plan`.
Carousel scripts show `create.sec_slides` with slide rows; Story sequences show `create.sec_stories`
with frame rows and sticker chips; single posts show the visual and text on image in one block.

### 7.4 Saved ideas (`#/create/saved`)

H1 `create.saved_title`; filter chips `create.saved_filter_all` "Todas", `create.status_saved`,
`create.status_filmed`, `create.status_posted`. Cards: hook, meta chips, status chip,
`create.saved_on`, actions `common.open` "Abrir", `create.btn_add_to_plan`, `create.btn_remove`
"Quitar" (removes at once; toast `app.toast_removed` with `app.toast_undo`). Empty: `create.saved_empty`.

### 7.5 768 px and desktop

768: step 1 format rows become a 2 x 2 grid of radio cards; ideas in a single column at
`--content-max`. Desktop: step 1 left (picker, 400 px) and step 2 right (ideas) on one screen;
the script opens full width with a sticky right column (280 px) holding the action bar as a
vertical list of labelled buttons and the fill-in list.

### 7.6 States

Loading (ideas skeleton), empty (no template for the format and theme: not an error; show `create.why_starter` ideas from other themes and say so with MISSING
`create.no_templates_for_choice`), error (`errors.storage_full` on save), demo (works fully;
why-lines use demo posts), offline (works fully).

### 7.7 Acceptance

- [ ] With no choice changed, "Dame ideas" returns 3 to 5 ideas, each with a why line and a based-on line.
- [ ] Ideas never contain "viral", "garantizado" or "guaranteed" (QA greps rendered text).
- [ ] Every beat shows its time as "{{START}} a {{END}} s", and the overview bar segment widths sum to 100 %.
- [ ] Every `{{NAME}}` from placeholders.json renders as a labelled chip, not as raw braces.
- [ ] Copying text that still has a placeholder always opens the warning dialog first; copying text with none does not.
- [ ] Filling a placeholder updates every occurrence in the script, caption and on-screen text.
- [ ] Share uses the phone's share sheet where supported and falls back to copy elsewhere.
- [ ] Print preview shows no navigation, no buttons, and all sections.
- [ ] The Claude help line is visible without tapping anything, and no request leaves the page when the button is tapped.
- [ ] A saved idea appears in Saved ideas and survives reload.

---

## 8. Plan (`#/plan`, `#/plan/month`)

### 8.1 Week view, 375 px

```
Plan                         [nav.plan MISSING]       H1
[ Semana | Mes ]             [plan.view_week / view_month MISSING]  segmented tablist
[<]  [plan.week_of: Semana del 30 nov]  [>]           prev/next icon buttons
+---------------------------------------+
| Ritmo sugerido por semana: 3 Reels,   |   create.plan_rhythm
| 2 carruseles e historias 4 días.      |
| Reels      [■■■■■□□□□] [plan.rhythm_progress 1 de 3]   meter
| Carruseles [■■■■■■■■■] 2 de 2 ✓       |
| Historias  [■■■■□□□□□] 2 de 4         |
+---------------------------------------+
Lunes 30                                       day section
  [▶] "La bandeja no es para ganar el punto."
      Aprende pádel           (✓ Publicada)
      1.910 Personas alcanzadas · 5,4 Guardados y compartidos por cada 100
Martes 1
  [+ Agregar al plan]
Miércoles 2
  [▦] "3 errores en la pared..."   [Grabada]
Jueves 3  [plan.suggested_slot: 19:00]
  [+ Agregar al plan]
Viernes 4 · Hoy                                navy left bar
  [◔] Historias: encuesta de nivel  [plan.status_planned]
Sábado 5 / Domingo 6 ...
Ideas guardadas >                              quiet link to add from saved
```

### 8.2 Month view, 375 px

```
[ Semana | Mes ]
[<]  diciembre de 2026  [>]       (month name from browser locale)
 Lun Mar Mié Jue Vie Sáb Dom      create.plan_days_short.*
 [30][ 1][ 2][ 3][ 4][ 5][ 6]     cells 4.16, 49 px wide at 375
  ●     ●     ◌  ●
 [ 7][ 8] ...
legend: ● planned  ◎ posted  ○ skipped   (uses plan.status_* keys)
Tap a day -> week view scrolled to that day.
```

At viewport widths below 360 px the month grid would fall under 48 px per cell: the month
segment then shows a list of weeks (each week a row button "Semana del ..." with counts) instead.

### 8.3 Rules

- Week starts Monday (labels from `create.plan_days`).
- Suggested slots: from the followers-online data (Results), the top hour per weekday above 80 % of
  that day's peak; one chip per day maximum, shown on days with no entry yet; tapping the chip
  opens the add sheet with that time prefilled.
- Rhythm target: from `create.plan_rhythm` numbers (default 3 Reels, 2 carousels, Stories 4 days,
  from the research memo; editable in a sheet opened by tapping the rhythm card: three steppers,
  `common.save`). Progress counts planned + posted entries of the visible week.
- Add from saved: the day's add button opens a sheet listing saved ideas (`create.saved_title`)
  as radio cards, optional time input (`posts.col_hour` "Hora" as label), `common.save`. Empty
  saved list: `create.saved_empty` + button `create.title` "Crear contenido" to `#/create`.
- Clear plan: in the overflow of the week header, `create.btn_clear_plan` with confirm
  `create.clear_plan_confirm`, buttons `common.cancel` / `common.yes`.

### 8.4 Entry sheet and mark as posted

Entry sheet: title = hook; actions as full-width buttons: `create.btn_full_script` (opens script),
`create.btn_mark_filmed`, `create.btn_mark_posted`, MISSING `plan.btn_mark_skipped`,
`create.btn_remove_from_plan` (quiet, with undo toast).
Mark as posted: second sheet, title MISSING `plan.pick_post_title` (which of your posts was it?),
help MISSING `plan.pick_post_help`, list of the account's posts from 2 days before to 3 days after
the planned date as selectable post cards (4.11, radio), plus MISSING `plan.pick_post_not_found`
(marks posted without a link; she can link later from the entry). `common.done` "Listo" confirms;
toast `app.toast_marked_posted`. The linked entry then shows the post's reach and save+share
rate (4.17) and feeds the generator's "what worked" (the theme and template of the idea are
credited with that post's result). In demo mode the picker lists demo posts.

### 8.5 768 px and desktop

768: week view shows two days per row (container query). Desktop: week view is a seven-column
board (each column a day section), month view a full calendar with entry titles inside cells (first
two, then "+N"); rhythm card sits in a right column.

### 8.6 States

Empty week: `create.plan_empty` with button to Saved ideas. Loading: none needed (local), except the
post picker (`app.loading_instagram`, skeleton post cards). Picker error: error block with
`common.try_again` and `plan.pick_post_not_found` still available. Offline: plan works; picker shows `errors.offline`.

### 8.7 Acceptance

- [ ] Plan opens on the current week in week view on phone and tablet.
- [ ] From a script, "Agregar al plan" > pick next week's day > Guardar shows the entry on that day after navigating to next week.
- [ ] Rhythm meters update when an entry is added or removed, and expose `role="meter"` with value text.
- [ ] Mark as posted lists only posts within the date window and, after linking, the entry shows reach and rate.
- [ ] Every month cell is at least 48 x 48 px at 360 px and wider; below 360 the week list replaces the grid.
- [ ] Status is never shown by colour alone (chip text or icon always present).

---

## 9. Results (`#/results`, `#/results/posts`)

### 9.1 Segment "¿Cómo vamos?", 375 px

```
Resultados                                     H1 nav.results
[ ¿Cómo vamos? | Publicaciones ]               tablist: results.title / nav.posts
Periodo [Últimos 28 días v]                    (phone only)
Los números de últimos 28 días, comparados con el periodo anterior.  results.subtitle
Instagram puede tardar hasta 48 horas...       results.data_delay_note (small)
+------------------+                           KPI cards 4.9, one column < 520
| Seguidores    (i)|
| 1.482            |
| ↑ Subió 3% frente al periodo anterior |
+------------------+
| Seguidores ganados | Personas alcanzadas | Guardados y compartidos por cada 100 personas |
[ Ver más ]   -> Vistas, Guardados, Compartidos, Visitas al perfil, Clics en el enlace,
                 Cuentas que interactuaron, Seguidores por cada 100 visitas al perfil
+---------------------------------------+
| [results.q_followers MISSING]         |   chart card, title = question
| Seguidores en el tiempo (subtitle)    |   results.chart_followers as subtitle
| ~~~~~~~ line chart, 343 x 180 ~~~~~~~ |
| ▸ [results.tap_hint MISSING]          |
|   so-what (expanded): [results.sowhat_followers_up MISSING]
+---------------------------------------+
| [results.q_reach] bars per day        |
| [results.q_online] day chips Lun..Dom + 24 hour bars  |
|   so-what: results.chart_online_help  |
| [results.q_formats] format cards      |   posts.sec_formats as subtitle
|   Reel        14 publicaciones        |
|   ████████████ 2.140 Promedio de personas alcanzadas
|   4,8 Guardados y compartidos por cada 100
|   so-what: posts.insight_best_format  |
| [results.q_slots] top 3 slots list    |   posts.sec_best_times
|   so-what: posts.insight_best_slot    |
| [results.q_hashtags] hashtag rows     |   posts.sec_hashtags_used
|   #padelmiami  Veces usado 6  ████ 1.420
|   so-what: posts.insight_best_hashtag |
| [results.q_audience] cities/ages/gender bars |  results.chart_cities etc.
+---------------------------------------+
```

Chart cards: the chart is a `<figure>`; a full-width quiet button under it (`results.tap_hint` MISSING as label) toggles the so-what line
(`aria-expanded`, `aria-controls`). Tapping the chart itself also toggles. The so-what line is a
full sentence with numbers. Each chart has a visually hidden data table (or `aria-label` summary on
the `<figure>` with min, max, last value) for screen readers.

Charts at 375 px (canvas or SVG, drawn at devicePixelRatio, content width 343 px):
- Followers: line, 180 px tall, 3 y-gridlines with tabular labels at left (`--fs-small`), x labels
  first/middle/last date only, line 3 px `--op-navy`, last point dot + value label.
- Reach per day: bars, one per day; for 90 days bars are weekly sums (label says "por semana" via
  MISSING `results.per_week_note`); highest bar labelled with its value.
- When followers are online: phone shows seven day chips (`create.plan_days_short.*`, chip
  radiogroup, default = today) and 24 vertical bars for that day, labels every 3 h; the top 3 hours
  are `--op-navy`, the rest `--op-line`. Tablet and up: full 7 x 24 heat grid, navy opacity steps
  (5 steps, each cell also has its value in `title` and the table fallback).
- Formats: one card row per format (no table), bar length = average reach relative to the best.
- Best slots: top three day + hour rows with average reach and sample size; tablet up adds the 7 x 24 heat grid; cells with 1 post at 40 % opacity (as today).
- Hashtags used: rows (tag, `posts.col_times_used`, average reach bar), max 8, `common.show_more`.
- Audience: horizontal bars, top 5 each, percentage at right; under 100 followers: `results.audience_under_100`.

### 9.2 Segment "Publicaciones", 375 px

```
[ ¿Cómo vamos? | Publicaciones ]
Todas tus publicaciones, de mejor a peor       H2 posts.sec_ranked
[posts.sort_label MISSING] [Guardados y compartidos por cada 100 v]   select
Publicaciones a analizar [Últimas 60 v]  [Volver a cargar]
+---------------------------------------+
| [thumb] Reel · 26 nov                 |   post card 4.11, full metrics:
| "¿Nunca has jugado pádel? Mejor..."   |   2 x 3 grid of number+label
| 2.310 Personas alcanzadas | 96 Me gusta |
| 12 Comentarios | 38 Guardados          |
| 21 Compartidos | 6,2 ...por cada 100   |
| 156 Alcance frente a seguidores       |
| [Usar como inspiración]  Ver en Instagram |
+---------------------------------------+
...
[ Copiar tabla ]
```

Sort options use the `posts.col_*` labels: `col_rate` (default), `col_reach`,
`col_reach_vs_followers`, `col_saves`, `col_shares`, `col_comments`, `col_likes`, `col_date`.
Sorting announces nothing; the list re-renders and focus stays on the select. Below 5 posts show
`posts.small_sample` above the list. Lazy-render 20 cards, then `common.show_more`.

### 9.3 768 px and desktop

768: KPI grid two columns, chart cards full width, post cards two columns. Desktop: KPI grid four
columns; charts in a two-column grid; Posts segment becomes a real sortable `<table>` (the old
leaderboard, `posts.col_*` headers as buttons with `aria-sort`, `posts.sort_hint` above) because a
table reads faster at 1100 px+; cards remain below 1100.

### 9.4 States

Loading: KPI and chart skeletons, `app.loading_instagram`. Empty: `results.empty_title` +
`results.empty_text`; per chart `results.chart_empty`; formats/slots/hashtags `posts.empty`,
`posts.empty_times`, `posts.empty_hashtags`. Error: per-card error blocks; `errors.metric_gone`
inline on the affected KPI. Demo, offline, partial: banners as 4.6.

### 9.5 Acceptance

- [ ] Every chart title is a question (MISSING keys until written) and every chart has a so-what toggle that states a number.
- [ ] At 375 px no chart, card or table needs sideways scrolling; below 1100 px no `<table>` is rendered.
- [ ] KPI change lines carry an arrow and a word, not only colour.
- [ ] The online chart on phone shows one day at a time with day chips; at 768+ it shows the heat grid.
- [ ] Sorting posts by each option reorders the cards correctly (QA checks first and last values).
- [ ] Period change re-renders Home glance and Results together.

---

## 10. Menú and its screens

### 10.1 Menú (`#/more`), 375 px

```
Menú                                           H1 nav.menu
[💬] Comentarios              (3 sin responder) >   rows 64 px, list of links
[⌂] Otros clubes                              >
[#] Hashtags                                  >
[📄] Informe semanal                           >
[📘] [nav.playbook MISSING]                    >
[?] Empieza aquí                              >
[⚙] Avanzado                                  >
Todo lo que guardas aquí se queda en este navegador, en este equipo.   app.footer_privacy
Open Padel by Lasaigues, Miramar, Florida      app.footer_brand
```

Rows: `<ul>` of `<a>`, icon 24, label `--fs-body` 600, chevron; badge as 4.4.

### 10.2 Comments (`#/comments`)

```
[<] Menú
Comentarios                                    H1 comments.title
Un comentario cuenta como respondido si...     comments.help (full, it is a safety note)
Publicaciones a revisar [Últimas 20 v]         comments.posts_to_check_label/option
[ Revisar comentarios ]                        comments.btn_check
3 sin responder                                comments.unanswered_count (H2 size)
[comment card 4.18] ...
Publicaciones donde etiquetaron al club        H2 comments.tagged_title
Antes de volver a publicar algo...             comments.tagged_help
[post cards, compact]
```

Rules: comments load automatically on entry (cached first). Unanswered first, newest first;
answered collapsed under `common.show_more`. "Usar sugerencia" fills the textarea (does not post).
"Publicar respuesta" is disabled while the textarea is empty or contains `{{`; tapping it while
disabled shows `create.placeholder_warning` inline under the textarea. When enabled it opens the
confirm dialog: `comments.confirm_title` "¿Publicar esta respuesta?", `comments.confirm_text`, the
reply text quoted, buttons `common.cancel` (first, focused) and `comments.confirm_btn` "Sí, publicar".
During posting: button `comments.posting`; success: card flips to `comments.status_answered`, toast
`comments.success`. Errors inline in the card: `errors.reply_failed` (text kept),
`errors.reply_not_allowed`, `errors.reply_not_enabled`. Demo: the confirm dialog is replaced by an
info dialog `errors.demo_action_blocked` with `app.demo_banner_btn_connect` and `common.close`.
Empty: `comments.empty_all_answered` (with check icon) or `comments.empty_none`; tagged empty
`comments.tagged_empty`. Loading `app.loading_comments`.
Acceptance:
- [ ] No reply is ever sent without the confirm dialog's "Sí, publicar" tap.
- [ ] A reply containing `{{` cannot be posted.
- [ ] In demo mode nothing is sent and the demo dialog appears.
- [ ] Spam/insult intents show only the follow-up note and "Abrir en Instagram".

### 10.3 Other clubs (`#/peers`)

H1 `peers.title`, `peers.help`; form: label `peers.field_label`, input (placeholder
`peers.field_placeholder`, `inputmode="text"`, autocapitalize off), button `peers.btn_add`;
`peers.btn_load_suggested` + `peers.suggested_help` when the list is empty. Club cards (no table):
handle, `peers.col_followers`, `peers.col_posts_week`, `peers.col_interaction` (with
`col_interaction_help` toggle), `peers.last_checked`, actions `peers.btn_update`, `peers.btn_remove`
(confirm `peers.remove_confirm`). Your account card first, labelled `peers.row_you`, navy edge.
`peers.best_posts_title` + `peers.best_posts_help`: post cards with
`peers.btn_use_as_inspiration` (opens Create with `create.based_on_peer`). Errors
`errors.account_not_found`, `peers.already_added`, `peers.max_reached`. Empty `peers.empty`,
`peers.empty_posts`. Toast `peers.added_toast`.

### 10.4 Hashtags (`#/hashtags`)

H1 `hashtags.title`, `hashtags.help`; counter as meter (4.20) with `hashtags.counter`; form
`hashtags.field_label` / `field_placeholder` / `hashtags.btn_search`; confirm dialog
`hashtags.confirm_search` (`common.cancel` / `common.yes`) unless already searched
(`hashtags.searched_before` shown instead, no dialog). History chips `hashtags.history_title`.
Results: `hashtags.advice`, then two segments `hashtags.results_top` / `hashtags.results_recent`,
post cards in a two-column thumbnail grid (thumb + likes/comments), tap opens Instagram.
Ready-made sets: `hashtags.sets_title`, `hashtags.sets_help`, cards for `set_local`, `set_padel`,
`set_mixed` with tags as meta chips and `hashtags.btn_copy_set`. Limit: `hashtags.limit_reached_title`
+ `errors.hashtag_limit`, search disabled. Empty `hashtags.empty`, `hashtags.no_results`,
`errors.hashtag_not_found`.

### 10.5 Weekly report (`#/report`)

H1 `report.title`, `report.help` (always last 7 days, independent of the period selector);
`report.btn_create` primary; preview in a card with `white-space: pre-wrap`, `--fs-body`, built from
`report.*` lines; actions `report.btn_copy` (primary after creation) and share (MISSING
`common.share`, share sheet). Empty `report.empty`; loading `app.loading_report`. Footer line `report.footer` is part of the text.

### 10.6 Start here, guided connection (`#/start`)

One step per screen, progress `connect.step_counter` "Paso {{N}} de {{TOTAL}}" with a 4-dot
indicator; H1 `connect.title` on step 1 with `connect.intro`.
1. `connect.step1_title`, `step1_text`, `step1_note`; `common.next`.
2. `connect.step2_title`, `step2_text`; field `connect.field_key_label`, placeholder
   `field_key_placeholder`, help `field_key_help`, `type="password"` with show/hide toggle
   `connect.btn_show_key` / `btn_hide_key` (`aria-pressed`), `autocomplete="off"`, `spellcheck="false"`;
   `connect.btn_connect` (busy `connect.connecting`).
3. `connect.step3_title`, `step3_text`; `connect.btn_find_account` (busy `searching_accounts`);
   result `accounts_found_one` / `accounts_found_many`; radio cards `connect.account_option`;
   `connect.btn_use_account`.
4. `connect.step4_title`, `step4_text`; `connect.btn_test` (busy `testing`); checklist rows
   `check_key`, `check_account`, `check_data`, `check_comments` each with status `check_ok` /
   `check_fail` / `check_waiting` / `check_unchecked` (icon + word; `check_unchecked` when Meta
   refuses to describe the key, so its expiry and comment permission could not be checked).
Success: `connect.success_title`, `success_text`, `connect.btn_go_home`; plus one soft line when the
comment check did not pass (`connect.success_comments_unchecked`, or `errors.reply_not_enabled`). Failure: `connect.fail_title`,
the matching `errors.*` (expired_key, invalid_key, wrong_account, no_accounts_found,
key_cannot_find_account, not_professional, not_linked, offline, instagram_down, too_many_requests, unknown), `common.try_again`,
`connect.fail_contact_admin`. Every step has `common.back`. `connect.btn_demo` + `connect.demo_help`
at the bottom of step 1. Once connected, this screen shows `connect.status_connected` and
`connect.btn_disconnect` (confirm `disconnect_confirm_title` / `_text` / `_btn`, danger).

### 10.7 Advanced (`#/advanced`)

H1 `advanced.title`; warning banner `advanced.warning` (warn variant). Fields:
`advanced.field_key`, `field_account_number` + help, `field_version` + help; `advanced.btn_save_test`;
`advanced.btn_load_example`. Status card `advanced.status_title` with `status_*` lines. Backup card
`advanced.backup_title`, `backup_help`, `btn_download_backup`, `btn_restore_backup` (confirm
`restore_confirm`; errors `errors.backup_invalid`; toasts `backup_downloaded`, `backup_restored`).
Erase: danger button `advanced.btn_erase`, dialog `erase_confirm_title`, `erase_confirm_text`,
input labelled `erase_confirm_type`, danger button `erase_confirm_btn` enabled only when the input
equals `erase_confirm_word`; toast `advanced.erased_toast`.
Who: the administrator. The manager reaches it only through Menú; nothing on Home or Create links here.

---

## 11. Missing strings

Proposed keys for the CTO to have written (marketing-copywriter, ES and EN natively). "Must say"
is the meaning, not final copy. Until written, the build renders the key name.

| # | Proposed key | Where used | What it must say |
|---|---|---|---|
| 1 | `nav.plan` | Bottom nav item 3, rail, Plan H1 | One short word for the content calendar (fits about 6 characters at 16 px) |
| 2 | `nav.main_label` | `aria-label` of bottom nav and rail | Name of the main navigation |
| 3 | `nav.playbook` | Menú row | Link to the one-page weekly routine (the playbook) |
| 4 | `common.share` | Script view, Report | Share (opens the phone's share sheet) |
| 5 | `common.previous` | Plan prev week/month icon button name | Previous (pairs with `common.next`) |
| 6 | `home.keep_title` | Home block H2 | Keep doing this (imperative, warm) |
| 7 | `home.stop_title` | Home block H2 | Do less of this / pause this (kind, not blaming) |
| 8 | `home.pull_title` | Home block H2 | What is pulling people in |
| 9 | `home.sample_size` | Under each Keep/Stop item | "Based on {{N}} posts" |
| 10 | `home.keep_item_theme` | Keep item | {{THEME}} beats your average: {{RATE}} saves and shares per 100 people vs {{OTHER_RATE}} |
| 11 | `home.stop_item_format` | Stop item | {{FORMAT}} has stayed below your average ({{RATE}} vs {{OTHER_RATE}}); try fewer for a while |
| 12 | `home.stop_item_theme` | Stop item | Same, for a theme |
| 13 | `home.stop_item_slot` | Stop item | Posts on {{DAY}} around {{TIME}} reach fewer people ({{N}} vs {{OTHER_N}}); try another time |
| 14 | `home.stop_item_hashtags` | Stop item | Posts with {{COUNT_RANGE}} hashtags do worse than those with fewer; keep to about 5 |
| 15 | `home.stop_not_enough` | Stop block when sample too small | Not enough posts yet to tell; about {{N}} more posts and we can say |
| 16 | `home.pull_reason_saves` | Top post reason line | Many people saved it to see later: a sign it was useful |
| 17 | `home.pull_reason_shares` | Top post reason line | Many people sent it to someone: it is worth repeating |
| 18 | `home.pull_reason_new_people` | Top post reason line | It reached many people who do not follow the club yet |
| 19 | `app.install_title` | Install hint card | Put the studio on your home screen |
| 20 | `app.install_text_android` | Install hint (Android/Chrome) | One line: tap the button to add it like an app |
| 21 | `app.install_text_ios` | Install hint (iPhone) | One line: tap Share, then "Add to Home Screen" |
| 22 | `app.install_btn` | Install hint button | Add to home screen |
| 23 | `create.btn_swap_hook` | Script view, hook block | Change the hook (try another opening line) |
| 24 | `create.sec_voiceover` | Beat rows | Label for what is said aloud (voice) |
| 25 | `create.sec_consent` | Script consent block H2 | Permission to film people |
| 26 | `create.fill_first` | Copy warning dialog, primary | Fill in first |
| 27 | `create.copy_anyway` | Copy warning dialog, secondary | Copy anyway (I will fill it in later) |
| 28 | `create.placeholder_count_one` | Fill-in banner when N = 1 | Singular form: "1 thing left to fill in" (`placeholder_count` reads "Faltan 1 datos") |
| 29 | `create.no_templates_for_choice` | Ideas list when no template matches | There are no ideas for this mix yet; here are close ones |
| 30 | `plan.view_week` | Plan segmented control | Week |
| 31 | `plan.view_month` | Plan segmented control | Month |
| 32 | `plan.week_of` | Plan week header | "Week of {{DATE}}" |
| 33 | `plan.suggested_slot` | Day section chip, add-to-plan sheet | Good time: {{TIME}} (your followers are online) |
| 34 | `plan.rhythm_progress` | Rhythm meter text | "{{DONE}} of {{TARGET}}" |
| 35 | `plan.status_planned` | Plan entry status chip, legend | Planned |
| 36 | `plan.status_skipped` | Plan entry status chip, legend | Not posted (skipped) |
| 37 | `plan.btn_mark_skipped` | Entry sheet | Mark as not posted |
| 38 | `plan.pick_post_title` | Mark-as-posted sheet H2 | Which of your posts was it? |
| 39 | `plan.pick_post_help` | Mark-as-posted sheet | Choose it so the studio learns what worked |
| 40 | `plan.pick_post_not_found` | Mark-as-posted sheet button | I cannot find it yet (mark as posted without linking) |
| 41 | `results.q_followers` | Chart title | Question: is the account growing? |
| 42 | `results.q_reach` | Chart title | Question: how many people do we reach each day? |
| 43 | `results.q_online` | Chart title | Question: when should I post? |
| 44 | `results.q_formats` | Chart title | Question: which format works best? |
| 45 | `results.q_slots` | Chart title | Question: which days and hours worked best? |
| 46 | `results.q_hashtags` | Chart title | Question: which hashtags helped? |
| 47 | `results.q_audience` | Chart title | Question: who follows us? |
| 48 | `results.tap_hint` | Chart so-what toggle | What does this mean? (tap to see) |
| 49 | `results.sowhat_followers_up` | Followers chart so-what | You gained {{N}} followers; the biggest jump was on {{DATE}} |
| 50 | `results.sowhat_followers_flat` | Followers chart so-what | Followers held steady; more Reels and posts at the best time help |
| 51 | `results.sowhat_reach` | Reach chart so-what | Your best day was {{DATE}} with {{N}} people; average {{AVG}} |
| 52 | `results.per_week_note` | Reach chart at 90 days | Bars show weeks, not days |
| 53 | `posts.sort_label` | Posts segment select label | Sort by |
| 54 | `comments.follow_up_label` | Comment suggestion block | Label for the private note to her (not posted) |

Count: 54. Kit issue found while mapping: `create.placeholder_count` with N = 1 reads "Faltan 1
datos" / "1 things"; item 28 fixes it.

Strings in the kit intentionally not shown: `home.welcome_btn_demo` on first run (demo already on),
`create.remove_confirm` (replaced by Undo), `posts.sort_hint` below 1100 px, `create.step_*` are used
as the three H2s of step 1 (not as a step counter).

---

## 12. Two-minute path (phone, demo mode, Spanish)

Start: first open of the link on a phone, empty storage.

| Tap | Where | What she taps | Result |
|---|---|---|---|
| 0 | Home (demo, opens by itself) | nothing | Greeting, three action cards, demo banner |
| 1 | Home | "Crear contenido" card (`home.card_create_title`) | Create step 1 with Reel, Sorpréndeme, Español preselected |
| 2 | Create step 1 | "Dame ideas" (`create.btn_get_ideas`) | 3 to 5 Reel ideas in Spanish, each with its why |
| 3 | Idea 1 | "Ver el guion completo" (`create.btn_full_script`) | Full script |
| 4 | Script view | "Copiar guion" (`create.btn_copy_script`) | Warning dialog (the Reel has a placeholder) |
| 5 | Warning dialog | `create.copy_anyway` | Spanish Reel script on the clipboard, toast "Copiado" |

Five taps, Setup never touched. If the chosen idea has no placeholder, four taps. Also checkable:
Keep doing / Stop doing are visible on Home with no tap; adding an idea to next week's plan is
script view > more (⋯) > "Agregar al plan" > pick day > "Guardar" (four taps).

---

## 13. Estimate (frontend-engineer days)

| Branch-sized piece | Days |
|---|---|
| Shell: tokens, header, bottom nav and rail, routing, banners, toasts, sheets/dialogs, offline cache, language switch, manifest and install hint | 3 |
| Home: actions, Keep/Stop/Pull logic and cards, glance | 2 |
| Create: step 1, ideas, script view (timeline, placeholders, copy/share/print/Claude), saved ideas | 3.5 |
| Plan: week, month, rhythm, add sheet, mark as posted with picker | 2.5 |
| Results: KPIs, charts redrawn for phone with so-what, format/slot/hashtag cards, posts cards and desktop table | 2.5 |
| Menú screens: comments with confirm, peers, hashtags, report, start here, advanced | 2.5 |
| States pass (loading/empty/error/demo/offline on every screen), a11y pass, reduced motion, print | 1.5 |
| Total | 17.5 |

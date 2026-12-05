# Open Padel: BRAND.md

Owner: CMO. First version 2026-12-04, written for the Open Padel Content Studio.
Status: v1.1. The primary colour is a Chairman decision (2026-12-04: "the dark blue of the
actual Open Padel logo"). The supporting colours, the type and
the retirement of the 2021 petrol and teal were proposed by the CMO and approved by the
Chairman on 2026-12-04; everything else is taken from the club's existing materials.

## 1. Who we are

**Open Padel by Lasaigues** is an indoor padel club in Miramar, Florida. The name in running
text is "Open Padel". The full name "Open Padel by Lasaigues" is used once per piece when
there is room (bio, footer, first mention in a long caption).

Public facts that may be used in content (all appear on the club's own public materials):

| Fact | Value |
|---|---|
| What it is | Indoor padel club, 5 indoor courts, climate controlled |
| Where | 7377 Riviera Blvd, Miramar, FL 33023 |
| Booking | Playtomic app |
| Instagram and TikTok | `@openpadel.club` |
| Website | `openpadel.club` |
| What it offers | Court rental, private lessons, group clinics, Kids Academy, tournaments, company events, pro shop, lounge |
| Also on site | Parking, lounge beside the courts, pro shop |
| Lines already in use | "Play. Connect. Repeat." / "More than a game, a community" / "Padel, Club, Community" |

Everything else (prices, hours, class times, promotions, phone or WhatsApp number, coach
names, tournament dates, prizes) is **never written from memory**. It goes in as a
placeholder such as `{{PRICE}}` that the social media manager fills in. The full list is in
`content/placeholders.json`.

Audience: players who live or work near Miramar, Pembroke Pines, Hollywood and Davie. Many
are Latin American or US-Hispanic and move between Spanish and English. Beginners who have
never held a racket, regular players looking for a match, parents (Kids Academy) and
companies planning an event.

## 2. Logo

Files are in `content-kit/brand/`. Only public logo artwork is included.

| Use | File | Notes |
|---|---|---|
| Full logo on dark blue (the logo as used today) | `open-padel-logo-white.svg` or `.png` on `--op-navy` | First choice for headers, splash, social avatars |
| Full logo on a light surface | `open-padel-logo-navy.svg` or `.png` | Navy on white or on `--op-paper-soft` |
| One colour, print or fax | `open-padel-logo-black.svg` | Only when colour is not available |
| Racket mark alone | `open-padel-mark-white.png`, `open-padel-mark-navy.png` | Small spaces: app header on a phone, section markers |
| App icon, avatar | `open-padel-avatar-512.png`, `favicon-64.png` | White mark on a navy square |
| Reference tile | `open-padel-logo-navy-tile.jpg` | The source the navy was sampled from. Do not use in layouts (JPEG) |

The SVG files come from the club's own vector trace of the logo (`Logo.svg.svg` in the brand
library), recoloured. The PNG files are cut from the club's white transparent logo.

Rules:

- Clear space on every side equal to the height of the "O" in OPEN.
- Minimum width: full logo 120 px on screen, mark alone 28 px. Below 120 px use the mark.
- Colours allowed for the logo: white, navy `#222B70`, black. Nothing else.
- White logo only on navy, deep navy, or a dark area of a photo. Navy logo only on white or
  on a very light surface. Never navy on blue, never white on yellow.
- Never stretch, rotate, outline, add a shadow or glow, or redraw the wordmark in a font.
- Never remove "by Lasaigues" from the full logo. Use the mark alone if space is short.
- On photos, place the logo on a calm area or on a navy band, never over faces or the ball.

The 2021 identity proposal used a petrol blue (`#005677`, Pantone 7701 C) and a teal
(`#008D97`, Pantone 321 C). The club's current materials (logo tile, banners, court
screens, stickers) use navy. The petrol and teal versions are **not** used in the Content
Studio. The Chairman approved this on 2026-12-04.

## 3. Colour

Sampled from the logo files on 2026-12-04, not estimated:

- `open-padel-logo-navy-tile.jpg` (library file `IMG_1193.jpg`): modal pixel `#222B70`,
  median `#222B6F`.
- Sticker art `Open Padel - Miramar, FL.png`: modal pixel `#212A70`. Same navy within JPEG
  and export noise.

| Token | Hex | Role | Source |
|---|---|---|---|
| `--op-navy` | `#222B70` | **Primary.** Header, primary buttons, headings on light, logo | Sampled from the logo |
| `--op-navy-deep` | `#141A47` | Dark surface (dark mode page, footer, hero bands) | Approved 2026-12-04; darker step of the navy |
| `--op-navy-raised` | `#1D2459` | Cards on the dark surface | |
| `--op-blue` | `#0B5FD9` | Links and secondary actions on light surfaces | Approved 2026-12-04; from the "Book your court" button on the club flyer |
| `--op-sky` | `#6FB6F2` | Links, highlights and chart accent on dark surfaces | Approved 2026-12-04; from the light blue lines on club banners |
| `--op-ball` | `#E3F03C` | The padel ball. One highlight per screen: the main call to action on dark, a "new" tag, the best result | Approved 2026-12-04; sampled from the ball on the club banner |
| `--op-ink` | `#10152E` | Body text on light | |
| `--op-ink-soft` | `#4A5170` | Secondary text on light | |
| `--op-paper` | `#FFFFFF` | Light page and cards | |
| `--op-paper-soft` | `#F4F6FB` | Light page background behind white cards | |
| `--op-line` | `#7F88AE` | Borders of inputs and buttons on light (needs 3:1) | |
| `--op-line-soft` | `#D5D9EA` | Decorative dividers only (not the only boundary of a control) | |
| `--op-mist` | `#C9CEE6` | Secondary text on dark | |
| `--op-line-dark` | `#8D96BE` | Borders of inputs and buttons on dark | |
| `--op-ok` / `--op-ok-dark` | `#1B7A43` / `#7BE0A4` | "Went up", success (light / dark surface) | |
| `--op-warn` / `--op-warn-dark` | `#8A5A00` / `#FFD166` | Needs attention | |
| `--op-bad` / `--op-bad-dark` | `#B4232F` / `#FF9AA2` | "Went down", errors | |

### Contrast (WCAG 2.1, computed)

AA needs 4.5:1 for normal text and 3:1 for large text (24 px, or 19 px bold) and for the
edges of controls.

Light surface (`#FFFFFF` page or card, `#F4F6FB` background):

| Foreground | On `#FFFFFF` | On `#F4F6FB` | Result |
|---|---|---|---|
| `--op-ink` `#10152E` | 17.97 | 16.62 | AAA |
| `--op-navy` `#222B70` | 12.75 | 11.79 | AAA |
| `--op-ink-soft` `#4A5170` | 7.77 | 7.19 | AAA |
| `--op-blue` `#0B5FD9` | 5.75 | 5.32 | AA |
| `--op-ok` `#1B7A43` | 5.37 | 4.97 | AA |
| `--op-warn` `#8A5A00` | 5.93 | 5.48 | AA |
| `--op-bad` `#B4232F` | 6.52 | 6.03 | AA |
| `--op-line` `#7F88AE` (control edges) | 3.48 | 3.22 | Passes 3:1 for edges. Not for text |
| `--op-ball` `#E3F03C` | 1.25 | n/a | **Fails.** Never text or icon on light. Use it only as a fill with navy text on top |

Dark surface (`#141A47` page, `#1D2459` card, `#222B70` header):

| Foreground | On `#141A47` | On `#1D2459` | On `#222B70` | Result |
|---|---|---|---|---|
| White `#FFFFFF` | 16.56 | 14.49 | 12.75 | AAA |
| `--op-mist` `#C9CEE6` | 10.61 | 9.29 | 8.17 | AAA |
| `--op-ball` `#E3F03C` | 13.24 | 11.59 | 10.19 | AAA |
| `--op-sky` `#6FB6F2` | 7.61 | 6.66 | 5.86 | AA or better |
| `--op-ok-dark` `#7BE0A4` | 10.28 | 9.00 | n/a | AAA |
| `--op-warn-dark` `#FFD166` | 11.48 | 10.05 | n/a | AAA |
| `--op-bad-dark` `#FF9AA2` | 8.20 | 7.18 | n/a | AAA |
| `--op-line-dark` `#8D96BE` (control edges) | 5.71 | 5.00 | n/a | Passes |

Button pairs: white text on `--op-navy` 12.75. White text on `--op-blue` 5.75. Navy
`#222B70` text on `--op-ball` 10.19 (deep navy on ball 13.24). All pass AA.

Rules: navy is the brand, the ball yellow is the spark. Use the ball colour once per screen.
Never signal "up" or "down" with colour alone: add an arrow or a word. Default theme for
the Content Studio is the **light** surface with a navy header (easier to read in a bright
club and when printed); the dark surface is optional.

## 4. Type

The wordmark is custom lettering: a thin, rounded geometric sans in capitals. "by
Lasaigues" is set in Arial Rounded MT Bold with wide letter spacing. The wordmark is never
retyped in a font; use the logo files.

The brand library holds two display fonts that **cannot be shipped** in this public repo:

| Font | Why it is not included |
|---|---|
| Games (Vladimir Nikolic, 2019) | The file says "All rights reserved" and the library has no licence for it |
| Thundergood (Kotak Kuning Studio) | Demo version, free for personal use only |

For the Content Studio (approved 2026-12-04):

- **Nunito** (SIL Open Font License) for headings and buttons, weights 700 and 800. Its
  rounded ends echo the logo. It may be self-hosted or embedded.
- Body text uses the device's own font so the page works offline and loads at once.
- Heading stack: `Nunito, "Arial Rounded MT Bold", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif`
- Body stack: `system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`
- If Nunito is not loaded the page must still look right with the fallbacks. No layout may
  depend on it.

Sizes for a non-technical user on a phone (minimums): body 18 px, line height 1.5; small
help text 16 px, never smaller; H1 30 px (40 on a laptop), H2 24 px (28), H3 20 px;
buttons 18 px bold, at least 48 px tall. Sentence case everywhere. Capitals only for short
labels of two words or fewer, with letter spacing 0.08em, like "PADEL, CLUB, COMMUNITY" on
the banners. Numbers in tables use tabular figures.

Shape: rounded corners (12 px cards, full pill for main buttons), dotted patterns taken from
the racket holes as a quiet decoration. No gradients on text, no drop shadows on the logo.

## 5. Voice

Open Padel sounds like the friend who gets you on court: **energetic, welcoming, social**.
Short sentences. Talks to one person. Shows the game more than it talks about itself.

### En español

Español latinoamericano natural, como se habla en el sur de la Florida. De tú, nunca de
usted ni de vosotros. Cálido y directo.

- Invita, no presiona: "Ven a probar", "Te guardamos un lugar", "¿Te apuntas?".
- Habla del juego y de la gente: "pádel", "cancha", "partido", "raqueta" o "pala" (las dos
  se usan; "pala" es la palabra del deporte, "raqueta" la entiende todo el mundo),
  "clase", "clínica", "torneo", "nivel", "compañero", "bandeja", "globo", "pared".
- "Reserva tu cancha" (no "pista": en la Florida se dice cancha).
- Un poco de spanglish está bien si suena real: "el open match", "after office". Sin
  exagerar.
- Emojis: uno o dos por texto, al final de una idea. 🎾 y 💙 son los de la casa.
- Signos completos: ¿ ? y ¡ !.

Ejemplos:

> ¿Nunca has jugado pádel? Mejor. Así empezamos todos. Ven a tu primera clase. Reserva en Playtomic.

> Llueve en Miramar. Adentro, cancha seca y aire acondicionado. ¿Juegas hoy? 🎾

### In English

Plain, friendly US English. Same person, same warmth. Contractions are fine.

- Invite, don't push: "Come try it", "We'll save you a spot", "You in?".
- "Padel" (never "paddle"), "court", "match", "racket", "lesson", "clinic", "tournament",
  "level", "partner".
- "Book your court" is the standard call to action.
- One or two emojis at most.

Examples:

> Never played padel? Good. That's how everyone starts. Come to your first lesson. Book on Playtomic.

> Raining in Miramar. Inside: dry courts and cold air. Playing today? 🎾

### Mixing languages

Each piece is written in one language. A Spanish caption may close with one short English
line (or the reverse) when the post is for everyone. On-screen text in a Reel stays in one
language. Never run a caption through a translator: the Content Studio has both versions
written natively.

## 6. Words to use and to avoid

| Use | Avoid | Why | Por qué |
|---|---|---|---|
| pádel (ES), padel (EN) | paddle, padle, paddel | It is the name of the sport | Es el nombre del deporte |
| cancha | pista | Local usage | Así se dice aquí |
| Reserva en Playtomic / Book on Playtomic | "DM for price" as the only answer | Give people the next step | Hay que darle a la gente el siguiente paso |
| ideas basadas en lo que ha funcionado / ideas based on what has worked | viral, se hará viral, will go viral, guaranteed, garantizado | We never promise results | Nunca prometemos resultados |
| para todos los niveles / for every level | "expertos solamente", "pros only", anything that makes beginners feel unwelcome | The club is social | El club es social |
| ven a probar / come try it | "no te lo pierdas" on every post, "last chance", false urgency | Invite, don't pressure | Invitamos, no presionamos |
| indoor, bajo techo, con aire / indoor, climate controlled | "the best club in Florida", "#1", "the only" | No superlatives we cannot prove | Sin superlativos que no podemos demostrar |
| nuestros profes, el equipo / our coaches, the team | Names of staff or members without their written OK | Privacy | Privacidad |
| `{{PRICE}}`, `{{HOURS}}`, `{{DATE}}` placeholders | Any price, time, date or discount written from memory | Wrong information costs trust | Un dato equivocado nos cuesta la confianza |
| comunidad, club, partido, amigos | "clientes", "usuarios", "customers" | People are players, not accounts | Son jugadores, no cuentas |

Also never: comments on anyone's body, age or ability; jokes at a player's expense; health
or weight-loss promises ("quema 600 calorías", "lose weight"); medical claims; alcohol as
the main message of a post; other brands' logos or music we have no right to use; children's
faces without a signed parent consent.

También, nunca: comentarios sobre el cuerpo, la edad o el nivel de nadie; bromas a costa de
un jugador; promesas de salud o de bajar de peso ("quema 600 calorías", "lose weight");
afirmaciones médicas; el alcohol como mensaje principal de una publicación; logos de otras
marcas o música que no tenemos derecho a usar; caras de niños sin el permiso firmado de sus
padres.

## 7. Images and video

- Film at the club: real courts, real play, real sound of the ball on the glass.
- People: only players and staff who said yes. For minors, a signed parent consent is on
  file before filming. When in doubt, film hands, feet, the ball, the court.
- Vertical 9:16 for Reels and Stories, 4:5 for feed posts and carousels. Keep text inside
  the middle 80% so Instagram's buttons do not cover it.
- On-screen text: white on a navy band, or navy on a ball-yellow tag. Seven words or fewer
  per screen.
- No AI-generated people presented as real players. No stock padel footage from other clubs.
- Music: use sounds offered inside Instagram or TikTok for business accounts, or the club's
  own audio. The Content Studio suggests the kind of sound, never a specific commercial song.

## 8. Calls to action

One per piece. In order of preference:

1. "Reserva tu cancha en Playtomic" / "Book your court on Playtomic"
2. "Escríbenos por DM" / "Send us a DM" (classes, Kids Academy, company events)
3. "Guarda este post" / "Save this post" (tips)
4. "Mándaselo a tu compañero de pádel" / "Send this to your padel partner" (community)
5. "Link en la bio" / "Link in bio"

## 9. Decisions: made and still open

1. **Supporting colours and type**: approved 2026-12-04.
2. **Petrol and teal from the 2021 identity** (`#005677`, `#008D97`): retired for the Content
   Studio, approved 2026-12-04.
3. **Fonts**: Games and Thundergood are not shipped (no licence found). If the club bought
   a licence, send it and they can be added.
4. **Phone / WhatsApp number**: left as the `{{PHONE}}` and `{{WHATSAPP}}` placeholders so
   the public repo carries no phone number. Say if the club number may be written in.

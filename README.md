# Open Padel Content Studio

## What it is

A small web app, in English and Spanish, for the person who runs Open Padel's Instagram account,
mostly from her phone. It:

- reads the account's own results from Meta's Instagram API and says what to keep doing, what to
  stop doing and which posts pull new people in;
- proposes ideas and writes full scripts from the club's content kit: hook, beats with seconds,
  on-screen text, shot list, caption, hashtags and a suggested time;
- keeps a weekly plan, compares other clubs, looks up hashtags, suggests comment replies and
  writes a weekly report;
- can copy a complete brief to paste into claude.ai ("Write it with Claude"). Nothing is sent
  from the page.

**Languages** (Chairman's decision, 2026-12-04):
- The interface opens in **English** the first time. A switch in the header changes it to
  Spanish, and her choice is remembered.
- The content written to be posted (hooks, on-screen text, captions, hashtags) is in **English by
  default**, whatever the interface language.
- Filming directions (beats, shot list) follow the interface language.
- Suggested comment replies are always in English, whatever language the comment is in.

It gives ideas based on what has worked on the account. It does not promise reach or followers.

**Who it is for:** the club's social media manager (daily use) and an administrator who creates
the connection key once (`SETUP.md`).

**Resumen en español.** El Content Studio es una página web para la persona que lleva el
Instagram de Open Padel. Muestra qué publicaciones funcionan en la cuenta, propone ideas y guiones
listos para grabar (Reels, carruseles, publicaciones e historias), ayuda a planear la semana y a
responder comentarios. Funciona en el teléfono, sin servidor y sin inteligencia artificial de
pago. La interfaz se abre en inglés la primera vez; se cambia a español con el selector de idioma
y la elección se recuerda. Los textos para publicar (ganchos, texto en pantalla, descripciones,
hashtags) salen en inglés por defecto, las indicaciones de grabación en el idioma de la interfaz,
y las respuestas a comentarios siempre en inglés. Se abre desde un enlace (la forma recomendada)
o desde la carpeta descargada (doble clic en `index.html`); en la carpeta la clave nunca se guarda
y hay que pegarla cada vez. Para empezar: [EMPIEZA-AQUI.md](EMPIEZA-AQUI.md).

## How to open it

- **The link** (recommended): `https://<project>.pages.dev`, once the site is live on Cloudflare
  Pages. On the phone, add it to the home screen. The key can be remembered on the phone
  (**Remember the connection on this phone**; in Spanish "Recordar la conexión en este
  teléfono"). Runbook: [docs/HOSTING.md](docs/HOSTING.md).
- **The folder** (no hosting needed): download the repository as a zip (or receive the zipped
  folder), unzip it, double-click `index.html`. It must be the whole folder; `index.html` alone
  will not work. Opened this way, the Studio **never keeps the key**: "remember" is always off,
  so she pastes the key every time she opens it.

Saved ideas live in the browser where they were made (and, on the link, the key too if she ticks
"remember"). The link and the folder copy are separate places; to move ideas between them use
**Menu > Advanced > Download a backup / Restore a backup** (in Spanish: Menú > Avanzado >
Descargar una copia / Restaurar una copia), then paste the key.

## Demo mode

No key yet? On the first screen choose **Try with example data** (or **Menu > Advanced > Load
example data**; in Spanish "Probar con datos de ejemplo", "Cargar datos de ejemplo"). Every
screen works with made-up padel data, and nothing is published
or saved to the account.

## Where to start

- Manager: [START-HERE.md](START-HERE.md) (English) / [EMPIEZA-AQUI.md](EMPIEZA-AQUI.md) (español).
- Weekly and monthly routine (also shown in the app under **Menu > Your weekly routine**;
  Spanish: Menú > Tu rutina semanal):
  [content-kit/playbook/PLAYBOOK.en.md](content-kit/playbook/PLAYBOOK.en.md) /
  [content-kit/playbook/PLAYBOOK.es.md](content-kit/playbook/PLAYBOOK.es.md).
- Administrator (Meta app, connection key, lost phone): [SETUP.md](SETUP.md).
- Hosting, deploy, rollback, branch protection: [docs/HOSTING.md](docs/HOSTING.md).
- Why it is built this way: [docs/adr/ADR-001-scripts-content-hosting.md](docs/adr/ADR-001-scripts-content-hosting.md).

## What is where

```
index.html                 page shell: header, bottom menu, CSP meta tag, scripts in load order
manifest.webmanifest       home-screen install (name, icons, colours)
_headers                   security headers for Cloudflare Pages (CSP, frame-ancestors, noindex)
assets/icons/              app icons (192, 512, maskable, apple-touch, favicon)
css/app.css                shared styles; css/screens/*.css per screen
js/kit.generated.js        GENERATED from content-kit/ by `npm run build`. Do not edit by hand.
js/core/*.js               pure logic, tested in Node: i18n, analysis, ideas, script, plan,
                           replies, brief, placeholders, storage, util
js/api.js                  calls to graph.facebook.com
js/demo.js                 made-up padel data for demo mode
js/ui.js, js/app.js        element helpers; app state, router, cache
js/screens/*.js            one file per screen (home, create, plan, results, posts, peers,
                           hashtags, comments, report, playbook, start, advanced, more)
content-kit/               the CMO's kit: brand, templates, hooks, captions, hashtags,
                           replies, all interface text (strings/strings.json), playbooks
scripts/build-kit.mjs      checks the kit and writes js/kit.generated.js
tests/*.test.js            unit tests (node:test, no dependencies)
tests/smoke/demo-smoke.mjs headless Chrome/Edge check of the demo home page
docs/                      ADR, blueprint, Meta facts, design spec, hosting runbook
.github/workflows/ci.yml   the CI check ("checks") on every pull request and on main
```

## Changing wording or templates

All text and templates live in `content-kit/` (interface text in
`content-kit/strings/strings.json`; templates and hooks in `content-kit/content/`). Then:

```bash
npm run build      # checks the kit and regenerates js/kit.generated.js
npm test
```

Commit **both** the kit change and `js/kit.generated.js`. The build refuses texts missing
Spanish or English, ids that do not resolve, broken Reel timings and banned words. CI fails if the
generated file is out of date.

## Running the checks

Node 26 (no `npm install`; there are no dependencies).

```bash
npm run check      # the generated kit matches content-kit/
npm test           # unit tests
npm run smoke      # opens the demo in headless Chrome or Edge (set SMOKE_BROWSER to override)
```

The same three run in CI on every pull request and every push to `main`.

## Privacy and security

- The connection key is stored only in her browser, in its own slot (`ops_token`). It survives
  closing the tab only on the hosted link with "remember" on; the folder copy never keeps it.
  It is never in a backup file, in this repository or on the hosting server.
- Data calls go only to `graph.facebook.com`. Post thumbnails load from Instagram's image servers.
- There is no AI key anywhere and no server of our own; "Write it with Claude" only copies text.
- A strict Content Security Policy limits the page to its own files plus those two destinations.
- If her phone is lost, the administrator revokes the key: [SETUP.md](SETUP.md), section 6.

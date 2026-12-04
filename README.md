# IG Growth Console

A single-file Instagram growth console for a Business/Creator account, built on the Instagram API with Facebook Login (Graph API). No server, no dependencies, no build step. Open `index.html` in a browser.

Files:

- `index.html` — the whole app. Scorecard, content analysis, competitor benchmarks, hashtag research, comment inbox with reply, weekly report generator. Includes a demo mode with synthetic data so the manager can learn the tool before the token exists.
- `SETUP.md` — how the admin creates the Meta app and mints a non-expiring Page token, and a failure table.
- `PLAYBOOK.md` — the weekly and monthly operating rhythm for the social media manager, and the growth model the numbers map to.

Data stays in the browser. The only network calls go to `graph.facebook.com`. The token is stored in that browser's local storage and is excluded from the settings export.

Graph API version defaults to `v23.0` and can be changed in Setup. Metrics that Meta deprecates are dropped at runtime with a note on the Scorecard rather than breaking the page.

Smoke-tested in headless Chromium using the demo responder, which exercises the same request, batch, pagination and rendering code as live calls.

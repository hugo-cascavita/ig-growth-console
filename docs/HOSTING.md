# Hosting runbook: Open Padel Content Studio on Cloudflare Pages

Who this is for: the Chairman (Part A, a few clicks) and the administrator or CTO (Part B).
Decision behind it: `docs/adr/ADR-001-scripts-content-hosting.md`, Decision 5 (Cloudflare Pages,
under the company's existing Cloudflare account, decided 2026-12-04).

Cost: **$0 a month.** Cloudflare Pages is free for a site like this (500 builds a month on the
free plan; we use a handful). GitHub Actions checks are free while the repository is public; see
"When the repository goes private" for what changes.

Words used below:
- **Repository (repo):** the folder of code on GitHub, `hugo-cascavita/ig-growth-console`.
- **`main`:** the branch of the repo that is the live version. Whatever is on `main` is what the
  website shows, about a minute after it changes.
- **Pull request (PR):** a proposed change to `main` that can be checked before it goes live.
- **CI check:** the automatic test run on GitHub (file `.github/workflows/ci.yml`). It shows as
  a green tick or a red cross on each pull request. Its name is **checks**.
- **Deployment:** one published version of the site. Cloudflare keeps the earlier ones, so you
  can go back to any of them.

---

## Who does what

| Step | Who | Status |
|---|---|---|
| App code, CI check, `_headers` security file, icons, this runbook | CTO team | Prepared in the repo |
| Merge the pull request into `main` once the CI check is green | CTO, with the Chairman's go | Waiting |
| Protect `main` (Part B, section B1) | CTO runs one command, with the Chairman's go | Waiting; command ready below |
| Sign in to Cloudflare with the company account | **Chairman** | His step |
| Let Cloudflare see this one GitHub repo ("Only select repositories") | **Chairman** | His step |
| Fill four fields and press **Save and Deploy** | **Chairman** | His step |
| Turn preview deployments off | **Chairman** (one setting, right after) | His step |
| Check the live site and its security headers (Part B, section B2) | CTO or administrator | After go-live |
| Send her the link; she adds it to her home screen | Administrator | After go-live |
| Make the repo private, if wanted (read section B6 first) | **Chairman** | His step, later |

Nobody needs to give anyone a password or a key for any of this. Each person signs in with
their own account.

---

## Part A: switch the site on (Chairman, about 10 minutes)

Before you start: the CTO tells you that `main` contains the Content Studio and its CI check is
green. If `main` still holds the old console, stop: the site would publish the old page.

### A1. Open Cloudflare Pages
1. Go to https://dash.cloudflare.com and sign in with the company's Cloudflare account.
2. In the left menu, click **Workers & Pages** (sometimes under "Compute").
3. Click **Create application**. Cloudflare may suggest "Workers" first: at the bottom of the
   page choose **Get started** next to Pages, or **Continue to Pages**.
4. Click **Import an existing Git repository**.

What you should see: a choice between GitHub and GitLab.

### A2. Let Cloudflare see this one repository
1. Click **GitHub**. A GitHub window opens asking you to install **Cloudflare Workers and Pages**.
2. Choose the account `hugo-cascavita`.
3. Under "Repository access", choose **Only select repositories**, then pick
   **ig-growth-console**. Do not choose "All repositories".
4. Click **Install & Authorize** (GitHub may ask for your GitHub password or a code; that is
   GitHub's own page).

What you should see: back in Cloudflare, a list with one repository, `ig-growth-console`.

### A3. Set up the site
1. Select **ig-growth-console** and click **Begin setup**.
2. Fill in the page "Set up builds and deployments" exactly like this:

| Field | Value | Why |
|---|---|---|
| Project name | `open-padel-studio` (or another short name) | It becomes the address: `https://open-padel-studio.pages.dev`. **It cannot be changed later** without deleting the project and starting again, so choose carefully. |
| Production branch | `main` | Only `main` goes live. |
| Framework preset | **None** | There is no framework. |
| Build command | leave **empty** | Nothing needs building; the generated content file is already in the repo. |
| Build output directory | leave **empty** (if the form refuses an empty value, type `/`) | The site's files are at the top of the repo. See the note below. |
| Root directory (advanced) | leave empty | The repo itself is the site. |
| Environment variables | none | The site has no settings or secrets on the server. |

3. Click **Save and Deploy**.

What you should see: a log scrolling for about a minute, then **Success** and a link like
`https://open-padel-studio.pages.dev`. Open it: the Content Studio home page appears in English
on first open, with the bottom menu Home, Create, Plan, Results, Menu (a language switch turns
it into Spanish: Inicio, Crear, Plan, Resultados, Menú). If you see "404" or a blank page
instead, see "If the first deploy shows 404" below.

### A4. Turn preview deployments off (one minute, right after)
1. Click **Continue to project**, then **Settings**, then **Build**, then **Branch control**.
2. Leave **Production branch** as `main` and keep **Enable automatic production branch
   deployments** switched on.
3. Set **Preview branch** to **None (Disable automatic branch deployments)**.
4. Click **Save**.

Why: by default Cloudflare publishes every other branch and every pull request at its own
public address. That copy is a different website as far as her phone is concerned (her saved
key and ideas are not there), and anyone who can push a branch could put code live there without
review. With previews off, only reviewed code on `main` is ever published.

### A5. Send the link
Give the administrator the address. She opens it on her phone and adds it to the home screen
(Android Chrome: menu, **Add to home screen** or **Install app**; iPhone Safari: Share,
**Add to Home Screen**). Her first steps are in `START-HERE.md` / `EMPIEZA-AQUI.md`.

### If the first deploy shows 404
Cloudflare's documentation does not state in so many words what to put in "Build output
directory" when the files are at the top of the repo (see "Facts checked" below). If the address
shows 404: **Settings > Build > Build configuration > Edit**, set Build output directory to `/`,
save, then **Deployments > the latest one > three dots > Retry deployment**.

---

## Part B: admin section

### B1. Protect `main` before go-live (CTO, with the Chairman's go)

Goal: nobody, including the owner, can change the live site except through a pull request whose
CI check passed. No force pushes, no deleting `main`. Required approvals are **0**, because a sole
owner cannot approve their own pull request on GitHub; the protection still forces every change
through a pull request and a green check, which is where the review happens.

Note: the setting can only pick the check named **checks** after the CI has run at least once
(for example on the pull request that adds it).

**Clicks** (GitHub, signed in as the repo owner):
1. Open https://github.com/hugo-cascavita/ig-growth-console, click **Settings**.
2. In the left menu under "Code and automation", click **Branches**.
3. Click **Add classic branch protection rule**.
4. Branch name pattern: `main`.
5. Tick **Require a pull request before merging**. Inside it, untick **Require approvals**
   (or leave the number at 0).
6. Tick **Require status checks to pass before merging**, tick **Require branches to be up to
   date before merging**, and in the search box type `checks` and select it (source: GitHub
   Actions).
7. Tick **Do not allow bypassing the above settings**.
8. Leave **Allow force pushes** and **Allow deletions** unticked.
9. Click **Create**.

**The same as one command** (for the CTO to run later, only with the Chairman's go; not run yet):

```bash
gh api --method PUT repos/hugo-cascavita/ig-growth-console/branches/main/protection \
  -H "Accept: application/vnd.github+json" --input - <<'JSON'
{
  "required_status_checks": { "strict": true, "checks": [ { "context": "checks", "app_id": 15368 } ] },
  "enforce_admins": true,
  "required_pull_request_reviews": { "required_approving_review_count": 0, "dismiss_stale_reviews": false, "require_code_owner_reviews": false },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": false
}
JSON
```

`app_id` 15368 is GitHub Actions, so only the real CI can satisfy the check. Check it worked:
`gh api repos/hugo-cascavita/ig-growth-console/branches/main/protection --jq '{checks: .required_status_checks.checks, admins: .enforce_admins.enabled, force: .allow_force_pushes.enabled, delete: .allow_deletions.enabled}'`.

Emergency: if `main` must be changed and CI itself is broken, the owner can untick
"Do not allow bypassing" for the duration, then tick it again. Say so in the pull request.

### B2. Check the live site after go-live

1. Open the address on a phone. Home loads in English; **Menu > Advanced > Load example data**
   (Spanish: Menú > Avanzado > Cargar datos de ejemplo) shows the demo. No error banner.
2. Check the security headers from any computer (Windows PowerShell: use `curl.exe`):

```bash
curl -sI https://open-padel-studio.pages.dev/
```

Expected lines (they come from the `_headers` file at the top of the repo; the CSP line will
change once `_headers` is updated to mirror `index.html`'s final policy, see B9, so compare it
with the file as merged on `main`):

```
content-security-policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://*.cdninstagram.com https://*.fbcdn.net; connect-src https://graph.facebook.com; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
x-content-type-options: nosniff
referrer-policy: no-referrer
x-robots-tag: noindex, nofollow
permissions-policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
```

   Also expected: `HTTP/2 200` on the first line. If any of the five lines is missing, the
   `_headers` file was not picked up: check that the build output directory is the repo root.
3. `curl -sI https://open-padel-studio.pages.dev/_headers` should **not** return the file (404
   or the home page): Cloudflare reads it and does not serve it.
4. In Cloudflare, **Deployments** shows the latest commit of `main` as **Production**.

### B3. How a change goes live (deploy) and how to undo it (roll back)

**Deploy:** open a pull request against `main`, wait for the green **checks**, merge it.
Cloudflare publishes `main` automatically in about a minute. Nothing else to run.

```bash
git switch -c my-change            # work on a branch
git push -u origin my-change
gh pr create --base main --fill    # then wait for "checks" to pass
gh pr merge --squash               # goes live about a minute later
```

**Roll back (fastest, no code):** Cloudflare dashboard, **Workers & Pages > open-padel-studio >
Deployments**. In **All deployments**, on the last good one, click the three dots and
**Rollback to this deployment**, then confirm. The site switches back within seconds.
- Only earlier **production** deployments that built successfully can be chosen (not previews).
- Cloudflare deletes deployments older than 30 days, except the 100 most recent and the current one.
- You can roll forward again the same way.

**Then fix `main`**, or the next merge would bring the bad version back:
`git revert <bad-commit>` on a branch, open a pull request, merge when green.

Her data is never affected by a deploy or a rollback: the key, ideas and plan live on her phone,
not on Cloudflare.

### B4. Pause or switch the site off

- **Pause publishing** (site stays as it is): **Settings > Build > Branch control**, switch off
  **Enable automatic production branch deployments**, **Save**.
- **Take the site down:** **Settings > General > Delete project** (if a custom domain was added,
  remove it and its DNS record first). The address stops working. Her saved ideas stay on her
  phone but she cannot open them until the site is back; she can still use the folder copy
  (download the repo as a zip and double-click `index.html`).
- **Stop Cloudflare reading the repo:** GitHub, your profile picture > **Settings >
  Applications > Installed GitHub Apps > Cloudflare Workers and Pages > Configure**, remove the
  repository (or **Uninstall**). Earlier deployments stay online; new ones stop.

### B5. Optional: your own address (custom subdomain)
If the club's domain is on the same Cloudflare account: project > **Custom domains > Set up a
custom domain**, type for example `studio.<club domain>`, follow the prompts (Cloudflare adds the
DNS record). Do this **before** she starts using the site, or plan a move: a new address is a new
website for her phone, so she would download a backup on the old address, restore it on the new
one, and paste the key again (see `SETUP.md`, "Moving saved ideas").

### B6. When the repository goes private
Read this before changing visibility (GitHub: repo **Settings > General > Danger Zone > Change
repository visibility**).
- **The website keeps working.** The Cloudflare GitHub app reads private repositories it has
  been given access to; nothing to change in Cloudflare.
- **GitHub Actions stops being free.** A GitHub Free personal account includes **$12 of Actions
  compute a month** for private repositories (GitHub now states it in dollars; on standard Linux
  runners that is about 2,000 minutes). One CI run here takes about 1 to 2 minutes, so that is
  roughly 1,000 runs a month: plenty. Public repositories use standard runners for free.
- **Branch protection may stop being enforced.** GitHub lists protected branches for private
  repositories under **GitHub Pro** (and Team or Enterprise), not under GitHub Free. If the
  account is on GitHub Free, making the repo private switches off the protection in B1, which
  is a key part of keeping the site safe (ADR-001, Decision 5). Before going private, either
  move the account to a paid plan that includes it, or accept that only the account owner's own
  discipline protects `main`. **Open question for the Chairman.**
- The site's files stay public at the website address regardless (see B7). Only the repo's
  history, docs and tests become private.

### B7. Which files get published
Cloudflare publishes the whole repository at `main` as it is: `index.html`, `css/`, `js/`,
`assets/`, `content-kit/` (the app needs `content-kit/brand/tokens.css` and the logos) and also
`docs/`, `tests/`, `scripts/`, `README.md` and so on, each at its own address
(for example `/docs/BLUEPRINT.md`).
- **Is that a problem?** No. None of these files holds a secret, the repo is public today, and
  every response carries `X-Robots-Tag: noindex, nofollow`, so search engines are asked not to
  list them. The connection key is never in the repo.
- **Worth excluding them?** Not now. Cloudflare Pages has no simple "ignore these files" list for
  Git-connected sites that we found. The supported way is a build command that copies only the
  app files into a subfolder and points "Build output directory" at it. That adds a build step
  that can break and must be kept in step with new folders, for files that are harmless.
  Revisit only if the repo goes private and the Chairman wants the docs hidden too.
- **Do not add** a `functions/` folder, `_worker.js`, `_redirects` or `_routes.json` at the top
  of the repo without the CTO: Cloudflare treats those names specially and they change how the
  site behaves.

### B8. If her phone is lost or stolen
The connection key on that phone can read the club's statistics and reply to comments as the
club. Do not wait for the phone to turn up:
1. The administrator follows **`SETUP.md`, section 6 "If the phone is lost: revoke the key"**.
   That cuts off the old key everywhere.
2. Make a new key (SETUP.md, section 2) and give it to her on the new phone.
3. Her saved ideas and plan were only on the lost phone, unless she downloaded a backup
   (**Menu > Advanced > Download a backup**; Spanish: Menú > Avanzado > Descargar una copia). Nothing about the website needs to change.

### B9. Risks that remain after go-live
Hosting cannot remove these risks. The Chairman should know about them:
- **The key lives in her phone's browser until someone revokes it.** It does not expire. Anyone
  holding it can read the club's statistics and **post replies to comments as the club**. With
  "remember" on, it stays on the phone after the tab closes. The protections are the phone's
  screen lock, the **Disconnect** button (Desconectar), and revoking the key from Facebook (SETUP.md,
  section 6) if the phone is lost or she leaves.
- **Other people's comments are kept on the phone.** The Studio keeps a copy of recent
  commenters' usernames and comment text in her browser, so screens open quickly with a weak
  signal. They stay there until she presses **Disconnect** (or **Erase everything from this browser** under Advanced;
  Spanish: Borrar todo de este navegador, under Avanzado).
  They never leave the phone and are not in the backup file.
- **On a private repo with the free GitHub plan, branch protection is lost.** Then only the
  account owner's discipline stops a change from going live without the CI check. See B6.
- **The security policy file will change before go-live.** The Content Security Policy in
  `_headers` will be updated to match the final policy in `index.html`. After go-live, and after
  any change to either file, repeat the `curl -sI` check in B2. Compare the
  `content-security-policy` line with the `<meta http-equiv="Content-Security-Policy">` line in
  `index.html`. Apart from `frame-ancestors 'none'`, which only the header can carry, the two
  must match. The expected output shown in B2 is the policy as of 2026-12-04.

---

## Facts checked (2026-12-04)

| Fact | Source |
|---|---|
| No build step: leave Build command blank (or `exit 0`). Root directory defaults to the repo root. | https://developers.cloudflare.com/pages/configuration/build-configuration/ and https://developers.cloudflare.com/pages/framework-guides/deploy-anything/ |
| Click path: Workers & Pages > Create application > Import an existing Git repository > GitHub > Begin setup > Save and Deploy; projects get a `*.pages.dev` address | https://developers.cloudflare.com/pages/get-started/git-integration/ |
| `*.pages.dev` subdomains cannot be changed; delete and recreate the project to change it | Cloudflare Pages known issues (in https://developers.cloudflare.com/pages/llms-full.txt) |
| `_headers` goes in the build output directory, is parsed and not served; up to 100 rules, 2,000 characters per line | https://developers.cloudflare.com/pages/configuration/headers/ |
| Branch control: Settings > Build > Branch control; Preview branch "None"; "Enable automatic production branch deployments" | https://developers.cloudflare.com/pages/configuration/branch-build-controls/ |
| Previews are public by default at `<hash>.<project>.pages.dev` and branch aliases | https://developers.cloudflare.com/pages/configuration/preview-deployments/ |
| Rollback steps and limits (production only, 30 days except 100 most recent) | https://developers.cloudflare.com/pages/configuration/rollbacks/ |
| Delete project: Settings > General > Delete project; remove custom domain CNAME first | Cloudflare Pages docs (in https://developers.cloudflare.com/pages/llms-full.txt) |
| GitHub app: "Only select repositories"; removing access stops new builds, old deployments stay | https://developers.cloudflare.com/pages/configuration/git-integration/github-integration/ |
| Free plan 500 builds a month; 20,000 files; 25 MiB per file | https://developers.cloudflare.com/pages/platform/limits/ |
| GitHub Free: $12 of Actions compute a month for private repos; public repos on standard runners free | https://docs.github.com/en/billing/concepts/product-billing/github-actions |
| Protected branches in private repos listed under GitHub Pro, not GitHub Free | https://docs.github.com/en/get-started/learning-about-github/githubs-plans |
| Branch protection clicks and checkbox names | https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule |
| Branch protection API fields; `required_approving_review_count` 0 allowed | https://docs.github.com/en/rest/branches/branch-protection |

**Not verified** (check on the day):
- The exact value Cloudflare expects in "Build output directory" for files at the repo root
  (empty vs `/`); the docs use a placeholder. Hence the 404 fallback in Part A.
- Whether Cloudflare's dashboard labels match word for word (it changes often; the Workers &
  Pages screens were being reorganised toward "Workers Builds").
- Whether Cloudflare runs `npm install` because `package.json` exists. Harmless either way: the
  project has no dependencies.
- That the Cloudflare GitHub app keeps building after the repo turns private: expected (the app
  works on repositories it is granted, public or private), but Cloudflare's GitHub page does not
  say it in so many words.
- Which GitHub plan the account `hugo-cascavita` is on (affects B6).

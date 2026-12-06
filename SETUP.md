# Setup for the administrator (one time, about 30 minutes)

The Open Padel Content Studio runs in the manager's browser and talks directly to Meta's
Instagram API (`graph.facebook.com`). There is no server of our own. The one thing it needs is a
**connection key**: a Facebook Page access token for the club's Page, linked to the club's
Instagram professional account. Only someone who administers that Facebook Page can create it.

This guide is for that administrator. The manager's own steps are in `START-HERE.md` /
`EMPIEZA-AQUI.md`; hosting is in `docs/HOSTING.md`.

Click paths below were compared with Meta's developer documentation on 2026-12-04. Meta renames
menus often: where a label could not be confirmed it is marked *(not verified)*.

## 0. Before you start

1. The club's Instagram account is a **Business** account (Instagram app > Settings > Account
   type and tools). A Creator account also works for most things; a Personal account does not.
2. The Instagram account is **linked to the club's Facebook Page**, and you are an admin of that
   Page *(click path in the Instagram app not verified; Meta Business Suite > Settings > Instagram
   account also shows the link)*. Without this link the API cannot see the account.
3. You have a free **Meta developer account** at https://developers.facebook.com, using the same
   Facebook login that administers the Page.

## 1. Create the Meta app

1. Go to https://developers.facebook.com/apps/creation/.
2. Enter an app name (for example `Open Padel Content Studio`) and a contact email, **Next**.
3. On the use-case screen choose **Other**, **Next**, then app type **Business**, **Next**.
   (Business is required: Meta notes that consumer-type apps cannot generate access tokens.)
4. Connect the club's business portfolio if it has one, or choose not to connect one yet.
   Finish with **Go to dashboard** / **Create app**.
5. In the dashboard's left menu, **Add Product**, then **Set up** on **Instagram** (shown as
   "Instagram Graph API" or "Instagram API with Facebook Login" *(exact tile name not verified)*).
   Facebook Login for Business and Webhooks are not needed.
6. Leave the app in **Development mode**. You are the only user and you have a role on the app,
   which is what a development-mode app needs to read accounts you administer
   *(Meta's current wording on this is not verified)*. If a call later fails with a permissions
   error mentioning "Advanced Access", request Standard Access for the listed permissions under
   **App Review > Permissions and Features**.

## 2. Create the connection key (a long-lived Page token)

Use the Graph API Explorer: https://developers.facebook.com/tools/explorer.

1. Top right, **Meta App**: select the app you just created.
2. **User or Page**: choose **Get User Access Token**.
3. Add **exactly these permissions and no others**, click **Generate Access Token**, and in
   the Facebook dialog tick only the club's Page and its Instagram account:
   - `instagram_basic` (account, posts, other clubs, hashtags)
   - `instagram_manage_insights` (results)
   - `instagram_manage_comments` (read and reply to comments)
   - `pages_show_list` (find the club's Page)
   - `pages_read_engagement` (read the Page's link to Instagram)
   - `business_management`: **only** if the club's Page sits in a business portfolio and step 5
     finds no Page without it. If the dialog does not offer this permission for your app, leave
     it out and use the "empty list" route in step 5.

   Do this in an ordinary browser window (for example Chrome). The Facebook login popup may not
   finish inside a browser embedded in another app.

   Do not add anything else (for example `instagram_content_publish`, `pages_manage_posts` or
   `pages_messaging`). The Studio does not use them, and every extra permission is something a
   stolen key could do.
4. That token lasts about an hour. Make it long-lived (about 60 days) **in the browser, with no
   App Secret**:
   1. Copy the token from the **Access Token** field of the Explorer.
   2. Open the Access Token Debugger (https://developers.facebook.com/tools/debug/accesstoken),
      paste it, click **Debug**.
   3. At the bottom of the **Access Token Info** table, click **Extend Access Token**. Copy the
      long-lived token it shows.
5. Get the **Page token** (the connection key), still in the browser:
   1. Back in the Graph API Explorer, paste the long-lived token into the **Access Token** field.
   2. In the query box type
      `me/accounts?fields=name,access_token,instagram_business_account{id,username}`
      (method **GET**) and click **Submit**.
   3. In the reply, find the club's Page. Its `access_token` is the **connection key**. Check
      that `instagram_business_account.username` is the club's Instagram handle.
   4. **If the reply is an empty list** (`"data": []`) even though you ticked the Page: Meta
      sometimes does not list a Page here, for example one that sits in a business portfolio.
      Ask for the Page directly instead. In the query box type
      `PAGE?fields=name,access_token,instagram_business_account{id,username}`, replacing `PAGE`
      with the Page's username (the part after `facebook.com/` in the Page's address) or its
      numeric Page ID (if the address is `facebook.com/profile.php?id=...`, the number after
      `id=`), and click **Submit**. The `access_token` in that reply is the
      **connection key**; check the Instagram handle as above. If this reply has no
      `access_token`, the likely causes are that your Facebook account does not have a role on
      the Page that allows it, or that the Page or a permission was not ticked in step 3
      *(not verified with Meta)*.

   Per Meta, a Page token obtained from a long-lived user token "does not have an expiration
   date"; Meta says it can still be invalidated "under certain conditions". In practice: if you
   lose your role on the Page, remove the app (section 6) or, very likely, change your Facebook
   password *(not confirmed by Meta for Page tokens)*.
6. Check it in the Access Token Debugger: paste the Page token, **Debug**. Expect type **Page**,
   **Expires: Never**, and only the permissions listed in step 3.
7. Close the Explorer and Debugger tabs. Do not keep the user tokens anywhere; only the Page
   token is needed.

*Verified against Meta's docs (2026-12-04):* the Debugger's **Debug** button and the **Extend
Access Token** button "at the bottom of the Access Token Info table" (Marketing API
authentication guide). *Not verified:* that the extended token's Page tokens come back with
"Expires: Never" when obtained this way (Meta documents the never-expiring Page token for the
server-side exchange); step 6 checks it. If it shows an expiry date, use the fallback below.

**Fallback: command line** (only if the Debugger route fails). It needs the App Secret
(**App settings > Basic**), so keep the secret and tokens out of your shell history. In a bash
terminal (macOS, Linux, or Git Bash on Windows), type the values at hidden prompts instead of
putting them in the command:

```bash
read -rs -p "App ID: " APP_ID; echo
read -rs -p "App Secret: " APP_SECRET; echo
read -rs -p "Short-lived token: " SHORT; echo
curl -sG "https://graph.facebook.com/v26.0/oauth/access_token" \
  --data-urlencode grant_type=fb_exchange_token --data-urlencode "client_id=$APP_ID" \
  --data-urlencode "client_secret=$APP_SECRET" --data-urlencode "fb_exchange_token=$SHORT"
unset APP_ID APP_SECRET SHORT
```

Then continue with step 5 in the Explorer using the long-lived token it prints. Afterwards, close
the terminal. If you ever typed or pasted a secret or token directly into a command, remove it
from history: in bash run `history -c` and delete the matching lines from `~/.bash_history`; in
PowerShell run `Clear-History` and delete the lines from the file shown by
`(Get-PSReadLineOption).HistorySavePath`. If the App Secret was exposed anywhere else, reset it in
**App settings > Basic > App Secret > Reset** *(button label not verified)*.

Treat the key like a password. Anyone holding it can read the club's statistics and reply to
comments as the club. Keep one copy in a password manager, nowhere else.

## 3. Hand it over

Send the manager two things:

1. **The link** to the hosted site (`docs/HOSTING.md`). This is the recommended way.
   Only if the site is not hosted: **the whole folder as a zip** (download the repository as a
   zip from GitHub; `index.html` on its own does not work). With the folder copy the Studio
   **never keeps the key**: when it is opened as a file, "remember" is always off, so she has to
   paste the key every time she opens it. That means she needs the key at hand each session,
   which is one more reason to use the link.
2. **The connection key**, over a channel you would use for a password (a password manager's
   share feature, or read it out in person). Not in plain email, WhatsApp or Slack.

She pastes the key once, in **Menu > Start here** (the guided steps) or, for the administrator,
**Menu > Advanced > Connection key (created by the administrator) > Save and test**. In Spanish
these read Menú > Empieza aquí and Menú > Avanzado > Clave de conexión (la crea el
administrador) > Guardar y probar. The app opens in English the first time; she can switch it to
Spanish and the choice is remembered. The app finds the Instagram account by itself; she does not
need the account number.

**"Remember the connection on this phone"** (Spanish: "Recordar la conexión en este teléfono"),
on the hosted link only (the folder copy never remembers the key, see above):
- On (default): the key stays on her phone, so she does not paste it again. Only acceptable if
  the phone has a **screen lock** (PIN, fingerprint or face). Check this with her before handing
  over the key.
- Off: the key is forgotten when she closes the browser tab and she pastes it each time. Use this
  on any shared or borrowed device.
- **Disconnect** (Desconectar) removes the key from that browser at once; her ideas stay.

The key lives only in the browser where it was pasted. It is never included in the backup file,
never written to the repository and never sent anywhere except `graph.facebook.com`.

## 4. Moving saved ideas between the folder copy and the hosted site

The hosted site and a double-clicked folder copy are, for the browser, two different places.
Ideas, the plan and lists do not move by themselves, and the key must be pasted in each.
1. In the old place: **Menu > Advanced > Backup > Download a backup** (Spanish: Menú > Avanzado >
   Copia de seguridad > Descargar una copia). A file is saved to the phone or computer.
2. In the new place: **Menu > Advanced > Restore a backup** (Restaurar una copia), pick that
   file, confirm. This
   replaces what the new place had.
3. Paste the key again in the new place (the backup never contains it). In the folder copy she
   pastes it every session anyway, because the folder copy never keeps the key.

The same applies if the site's address ever changes (for example a custom subdomain).

## 5. Things that will break, and what to do

| What she sees | Cause | Fix |
|---|---|---|
| "La clave de conexión venció" / "La clave no funciona" | The key was revoked, the admin changed their Facebook password, lost the Page role, or the key was copied with a space missing | Repeat section 2 and hand over the new key |
| "No encontramos ninguna cuenta de Instagram con esta clave" | The club's Page was not ticked when the key was made, Instagram is not linked to the Page, `pages_show_list` / `business_management` missing, or the key pasted was the administrator's own long-lived token and Meta does not list the Page for it | Check section 0, then repeat section 2, ticking the club's Page, with the permissions. If section 2, step 5 gave an empty list, use its "empty list" route and hand over that Page key |
| "La cuenta de Instagram no está vinculada a la página de Facebook del club" | The key is a Page key, but that Page has no Instagram professional account linked | Link them (section 0), then she tests the connection again with the same key |
| "No pudimos revisar si esta clave permite responder comentarios" (a line on the "connected" card in Start here), or "No se pudo revisar cuándo vence la clave" (Menu > Advanced, status, after "Save and test" there) | Meta did not let the Studio read the key's details; the account itself loaded | Nothing urgent. Check the key's expiry and permissions yourself in the Access Token Debugger (section 2, step 6) |
| "Con esta clave no se puede buscar la cuenta de Instagram" | The key is not the Page key from section 2, step 5, or the permissions from section 2, step 3 are missing | Repeat section 2 and hand over the new key |
| "Esta clave no permite responder comentarios" | `instagram_manage_comments` missing from the key | Repeat section 2 with the permission |
| No profile visits figure anywhere | Meta no longer provides account profile visits (deprecated from January 2025); the app hides the figure | Nothing to do |
| Some numbers change over the next two days | Meta says insights data "may be delayed up to 48 hours" | Nothing to do; read results after two days |
| No best-time-to-post from followers, no followers-per-day chart, no audience cities or ages | Meta does not provide these for accounts with fewer than 100 followers | Grows past 100; the app falls back to her own posting results |
| Hashtag search refused | Meta allows 30 **different** hashtags in any rolling 7 days per account; searching the same one again does not count, and each search frees up 7 days after it was made | Wait; the Hashtags screen shows when the next search frees up |
| "Other clubs" fails for one club | That account is Personal, not Business or Creator, or the handle is mistyped | Pick another club |
| Everything fails at once with error code 4 or 17 | Meta's rate limit (roughly 200 calls an hour; *not verified*) | Wait an hour |
| Errors after Meta retires an API version | The default is `v26.0` (current, no end date announced). Older v23.0 ends on 8 October 2027 | **Menu > Advanced > Instagram connection version** (Menú > Avanzado > Versión de la conexión con Instagram): set the version the CTO gives you |
| Ideas and key "gone" after opening a new link | A different address (preview link, new domain, folder copy) is a different place for the browser | Section 4 |
| Folder copy asks for the key every time | By design: opened as a file, the Studio never keeps the key | Use the hosted link, where "Remember the connection on this phone" works |
| Blank page when opening `index.html` from the folder | Opened `index.html` alone instead of the unzipped folder, or a browser with strict `file://` rules (Safari) | Unzip the whole folder; use Chrome or Edge; or use the link |

## 6. If the phone is lost: revoke the key

Do this the same day. The key on the lost phone keeps working until it is revoked.

1. Sign in to Facebook as the administrator who created the key.
2. Remove the app's access: **Settings & privacy > Settings > Business integrations** (for some
   accounts **Apps and websites**), select **Open Padel Content Studio**, **Remove**
   *(click path not verified against current Meta help pages)*. Meta documents that removing an
   app's permissions invalidates the person's access tokens for that app.
   - Alternative from the Graph API Explorer, with a fresh user token for this app:
     `DELETE /me/permissions` (Meta documents that this de-authorizes the app and invalidates
     the person's user tokens).
3. Check the old key is dead: paste it into the Access Token Debugger
   (https://developers.facebook.com/tools/debug/accesstoken). It must show as invalid. If it still
   shows as valid, also change the administrator's Facebook password, which Meta lists as a reason
   tokens are invalidated, and check again.
4. Create a new key (section 2; you will be asked to grant the app access again) and hand it
   over (section 3) for the new phone.
5. Her ideas and plan were only on the lost phone unless she downloaded a backup; restore it on
   the new phone (section 4).

Nothing on the website needs to change: the key was never on the website.

## 7. What the Studio deliberately does not do

- **Publish or schedule posts.** Meta Business Suite does this for free; publishing through the
  API would also need the images on a public server.
- **Story insights.** Meta keeps them for 24 hours only; read them in the Instagram app.
- **Who followed or unfollowed.** The API does not expose it.
- **Reach of other clubs' posts.** Meta only shows likes and comments for other accounts; the app
  compares them per follower, which is the fairest comparison available.
- **Write with AI inside the app.** "Write it with Claude" copies a brief to paste into claude.ai
  under the company's own account. There is no AI key in the app.

## Sources (checked 2026-12-04)

- Create an app and "Other" app types: https://developers.facebook.com/docs/development/create-an-app/ and https://developers.facebook.com/docs/development/create-an-app/other-app-types/
- Access Token Debugger, **Debug** and **Extend Access Token**: https://developers.facebook.com/docs/marketing-api/get-started/authentication
- Long-lived user and Page tokens: https://developers.facebook.com/docs/facebook-login/guides/access-tokens/get-long-lived/
- Revoking permissions (`DELETE /{user-id}/permissions`): https://developers.facebook.com/docs/facebook-login/guides/permissions/request-revoke
- Instagram API with Facebook Login, getting started and Graph API Explorer: https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/get-started
- Graph API versions (v26.0 newest, released 29 July 2026; v23.0 expires 8 October 2027): https://developers.facebook.com/docs/graph-api/changelog/versions
- Insights delay, under-100-follower limits, hashtag limit, profile views deprecation: see `docs/META-FACTS.md`

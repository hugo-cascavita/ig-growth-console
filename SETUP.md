# Setup (owner / admin, one time, ~30 minutes)

The console is a single file (`index.html`) that talks directly to Meta's Graph API from the browser. There is no server, no hosting bill and nothing to deploy. The one thing it needs is an access token for the Instagram professional account, and only an admin of the Facebook Page can mint that.

## 0. Prerequisites

1. The Instagram account is a **Business** account (not Creator, if you ever want Stories via API, and not Personal). Instagram app → Settings → Account type and tools.
2. The Instagram account is **linked to a Facebook Page** you admin. Instagram app → Settings → Business tools and controls → Connect a Facebook Page. Without this link the "Facebook Login" flavor of the API cannot see the account at all.
3. You have (or create) a free **Meta developer account** at developers.facebook.com with the same Facebook login that admins the Page.

## 1. Create the app

1. developers.facebook.com → My Apps → **Create App**.
2. Use case: pick **"Other"**, then app type **"Business"**. Name it something like `Treevita IG Console`. Attach your Business Portfolio if asked.
3. In the app dashboard, under **Add products**, add **Instagram** (the tile may read "Instagram Graph API" or "Instagram API with Facebook Login"). You do not need Facebook Login for Business or Webhooks for this tool.
4. Leave the app in **Development mode**. You are the only user, you have a role on the app, and a Business-type app in development mode can call the API for accounts its admins/developers/testers control without going through App Review. (Likely, not certain: Meta has reworded this policy several times. If a call fails with a permissions error citing "Advanced Access", request Standard Access for the listed permissions in App Review → Permissions and Features; for your own Pages it is approved automatically.)

## 2. Mint a long-lived token

Use the Graph API Explorer: developers.facebook.com/tools/explorer.

1. Top right: select your new app.
2. **User or Page** dropdown → "Get User Access Token".
3. Add these permissions, then click **Generate Access Token** and approve the dialog, making sure you tick the right Page and Instagram account:
   - `instagram_basic`
   - `instagram_manage_insights`
   - `instagram_manage_comments`
   - `pages_show_list`
   - `pages_read_engagement`
   - `business_management` (only needed if the Page lives in a Business Portfolio and the lookup in step 4 returns nothing)
4. The token shown is short-lived (about 1 hour). Exchange it for a long-lived user token (60 days). In a terminal:

```bash
curl "https://graph.facebook.com/v23.0/oauth/access_token?grant_type=fb_exchange_token&client_id=APP_ID&client_secret=APP_SECRET&fb_exchange_token=SHORT_LIVED_TOKEN"
```

   App ID and App Secret are under App settings → Basic.

5. Now get the **Page token**, which does not expire as long as the user token it came from was long-lived and you keep your Page role:

```bash
curl "https://graph.facebook.com/v23.0/me/accounts?fields=name,access_token,instagram_business_account{id,username}&access_token=LONG_LIVED_USER_TOKEN"
```

   Copy two things from the response: the Page's `access_token` and the `instagram_business_account.id` (a long number starting with 1784...).

6. Verify it in the Access Token Debugger (developers.facebook.com/tools/debug/accesstoken). It should show type Page, "Expires: Never", and the scopes above.

That Page token is what you hand to the social media manager. Treat it like a password: anyone holding it can post comments and read insights as the account.

## 3. Hand it over

Send the manager three things over a channel you would use for a password (not Slack in the clear):

- `index.html`
- the Page access token
- the Instagram account ID

They open `index.html` in Chrome or Edge, paste both into **Setup**, click **Save & test connection**. The token is stored in that browser's local storage only. If they work from two machines they set it up twice.

Optional: host the file on any static host (Netlify Drop, Vercel, an S3 bucket, an internal intranet page). It works identically; nothing about the file changes. Do not put it on a public URL with the token baked in.

## 4. Things that will break and what to do

| Symptom | Cause | Fix |
|---|---|---|
| "Connection failed … Error validating access token" | Token expired or the admin changed their Facebook password / lost Page role | Repeat step 2 |
| Scorecard loads but says metrics not available: `website_clicks` | Meta deprecated it; the tool falls back to `profile_links_taps` | Nothing |
| Followers chart says series unavailable | Account under 100 followers, or `instagram_manage_insights` missing | Grow past 100; re-mint token with the permission |
| Competitors tab fails for one account | That account is Personal, not Business/Creator, or the handle is wrong | Nothing to do; pick a different peer |
| Hashtag lookup refused | 30 unique tags per rolling 7 days, enforced by Meta | Wait; the counter in the tab shows when a slot frees up |
| Engage shows comments but Reply fails | `instagram_manage_comments` missing from token | Re-mint with the permission |
| Everything fails with code 4 or 17 | Rate limit (200 calls per hour per user as a rule of thumb) | Wait an hour; lower "Posts to analyze" |
| Blank page in Safari | File opened from `file://` with strict settings | Use Chrome/Edge or host the file |

## 5. What this tool deliberately does not do

- **Publishing/scheduling.** Meta Business Suite already does this for free and handles media hosting; the API path would require you to host images on a public URL first.
- **Stories insights.** Story insights expire 24 hours after posting; a tool you open weekly would miss them. Read them in the Instagram app.
- **Follower-level data** (who followed/unfollowed). Not exposed by the API.
- **Reach of competitor posts.** Business discovery only exposes like and comment counts for other accounts; the tool normalizes those by follower count, which is the fairest comparison available.

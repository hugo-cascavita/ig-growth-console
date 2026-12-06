# Meta facts checked against developers.facebook.com (2026-12-04)

| # | Claim | Verdict | Source and the sentence relied on |
|---|---|---|---|
| 1 | Insights data delay "up to 48 hours" | **Confirmed** for **account insights** (`GET /{ig-user-id}/insights`) and **media insights** (`GET /{ig-media-id}/insights`) | Account: "Data used to calculate metrics may be delayed up to 48 hours." (https://developers.facebook.com/docs/instagram-platform/api-reference/instagram-user/insights). Media: "Data used to calculate metrics can be delayed up to 48 hours." (https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights) |
| 2 | 30 unique hashtags per rolling 7 days per account | **Confirmed**, with details the strings miss | "You can query a maximum of 30 unique hashtags on behalf of an Instagram Business or Creator Account within a rolling, 7 day period." "Once you query a hashtag, it will count against this limit for 7 days." "Subsequent queries on the same hashtag within this time frame will not count against your limit" and "will not reset its initial query 7 day timer." "Fetching media for a hashtag counts as querying it", which includes `top_media`/`recent_media` even with a known id. (https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/hashtag-search) |
| 3 | Below 100 followers some metrics are missing | **Confirmed.** Missing below 100: `follower_count`, `online_followers`, `follower_demographics`, `follows_and_unfollows` | "`follower_count` and `online_followers` metrics are not available on Instagram business or creator accounts with fewer than 100 followers." For `follower_demographics` and `follows_and_unfollows`: "Not returned if the IG User has less than 100 followers." (user insights page above) |
| 4 | Daily values (`period=day`, `reach`, `follower_count`) are dated at the end of a Pacific-time day, and the newest day is not returned when `until` is one second before her local midnight | **NOT VERIFIED LIVE** (2026-12-06). Assumed from field reports, not from a Meta page or a live call. The app copes either way: up to 1 day with no value at the start and 2 at the end of the period are not drawn and not counted as gaps (`results.js calendarDays`, tests/series-edges.test.js). A live call on a real account settles both the time zone and the newest day. | none yet |

**Other checks**
- **`online_followers`:** still documented, but only in the Limitations section, not in the current metrics table: "Insights data for the `online_followers` metric is only available for the last 30 days."
  - Confidence it still works on v26: medium.
  - Design impact: best times fall back to her own posting results, then to the research default. Already designed that way.
- **Latest Graph API version:** **v26.0**, released July 29, 2026, expiry "TBD". The page's default **v23.0 expires October 8, 2027** (https://developers.facebook.com/docs/graph-api/changelog/versions).
  - The v26 breaking changes (`pretty`, `debug`, `date_format`, root `GET /?ids=`, ETag/304) do not touch anything the page uses. Batching via POST stays supported (https://developers.facebook.com/blog/post/2026/07/29/introducing-graph-api-v26-and-marketing-api-v26/).
  - Recommendation: default to `v26.0` after one live smoke test.
- **Deprecated metrics the page requests** (`insightsTotals`, `index.html:374`):
  - **`profile_views`:** deprecated. Instagram changelog, 2 October 2024 entry, "Applies to v21.0+. Will apply to all versions on January 8, 2025" (https://developers.facebook.com/docs/instagram-platform/changelog). It is absent from the current user-insights metric table. A secondary source (Supermetrics) says a "Profile views" field returned in March 2025, so confidence is medium; a live call settles it.
  - **`website_clicks`:** deprecated in the same January 8, 2025 group, according to the search summary of Meta's changelog (I did not quote the line myself); absent from the table. `profile_links_taps` is current.
  - All the other metrics in `insightsTotals` are in the current table: `reach`, `views`, `accounts_engaged`, `total_interactions`, `likes`, `comments`, `shares`, `saves`, `replies`, `follows_and_unfollows`, `profile_links_taps`.
  - The runtime drop logic copes, but the demo responder still returns `profile_views` (`index.html:442`), so the demo shows a figure that live data cannot. Fix it in the new demo.
- **Media metrics** (`FEED_METRICS`/`REEL_METRICS`, `index.html:505-507`): all current. `follows` and `profile_visits` apply to FEED and STORY only, not REELS, which matches the code. `impressions` (deprecated for media created after July 2, 2024) is not requested. Optional new ones: `reposts`, `total_views`.
- **New capability for "pulling people in":** account `reach` supports `breakdown=follow_type` with `metric_type=total_value`, which gives the non-follower share for the account. Meta documents no per-post non-follower breakdown.
- **Not verified:** the doc no longer states the 30-day maximum per `since`/`until` request that `index.html:145` mentions. Keep the 30-day chunking (harmless) and drop the sentence.

**strings.json: wording check and corrections**

| Key | Verdict | Correction (es / en) |
|---|---|---|
| `results.data_delay_note` | **Correct.** "hasta 48 horas … algunos números" matches. | none |
| `results.audience_under_100` | **Correct** for cities, ages and gender (`follower_demographics`). | Add a new key, `results.online_under_100`: es "Instagram muestra cuándo están conectados tus seguidores y el total de seguidores por día solo cuando la cuenta tiene al menos 100 seguidores." / en "Instagram shows when your followers are online, and followers per day, only when the account has at least 100 followers." |
| `hashtags.help` | Slightly wrong: "per week" suggests a calendar week, and it omits "different". | es "Busca un hashtag y mira qué publican otros. Instagram deja buscar 30 hashtags distintos cada 7 días." / en "Search a hashtag and see what others post. Instagram lets you look up 30 different hashtags in any 7 days." |
| `hashtags.counter` | Says "this week". | es "{{USED}} de 30 búsquedas usadas en los últimos 7 días" / en "{{USED}} of 30 searches used in the last 7 days" |
| `hashtags.confirm_search` | Says "this week". | es "Esto usa 1 de tus 30 búsquedas de los últimos 7 días. ¿Seguimos?" / en "This uses 1 of your 30 searches for the last 7 days. Continue?" |
| `hashtags.searched_before` | Says "this week"; the rule is 7 days from the first search. | es "Ya lo buscaste en los últimos 7 días, así que no cuenta otra vez." / en "You already searched it in the last 7 days, so it does not count again." |
| `hashtags.history_title` | Says "this week". | es "Buscados en los últimos 7 días" / en "Searched in the last 7 days" |
| `hashtags.limit_reached_title` | Says "this week". | es "No quedan búsquedas por ahora" / en "No searches left for now" |
| `errors.hashtag_limit` | Says "this week", and "open the ones you already searched" is only free while that tag's 7 days last. | es "Ya usaste las 30 búsquedas de hashtags de los últimos 7 días. Cada búsqueda se libera 7 días después de hacerla; la próxima, el {{DATE}}. Mientras tanto, puedes ver lo que ya buscaste." / en "You have used all 30 hashtag searches for the last 7 days. Each search frees up 7 days after you made it; the next one on {{DATE}}. In the meantime, you can see what you already searched." |
| `advanced.status_hashtags` | Says "this week". | es "Búsquedas de hashtags en los últimos 7 días: {{USED}} de 30" / en "Hashtag searches in the last 7 days: {{USED}} of 30" |

What the code must do to match: count searches per Instagram account (`igid`); show results the app already holds for a hashtag instead of fetching again, because fetching `top_media` counts as a query; and show when the next search frees up.

Same fix elsewhere:
- `content-kit/playbook/PLAYBOOK.es.md:24` "Límite: 30 búsquedas por semana" → "30 hashtags distintos cada 7 días". Check the English playbook the same way.
- `index.html:145` and `SETUP.md:71` are already worded as "rolling 7 days" and are fine. `SETUP.md:69` (under 100 followers) is correct.

## Sources (all checked 2026-12-04)
- [Instagram account insights reference](https://developers.facebook.com/docs/instagram-platform/api-reference/instagram-user/insights)
- [Instagram media insights reference](https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights)
- [Hashtag search guide](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/hashtag-search)
- [IG Hashtag Search reference](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-hashtag-search)
- [Instagram Platform changelog](https://developers.facebook.com/docs/instagram-platform/changelog)
- [Graph API versions](https://developers.facebook.com/docs/graph-api/changelog/versions)
- [Graph API v26.0 changelog](https://developers.facebook.com/docs/graph-api/changelog/version26.0)
- [Introducing Graph API v26](https://developers.facebook.com/blog/post/2026/07/29/introducing-graph-api-v26-and-marketing-api-v26/)
- [Supermetrics: Instagram insights field changes March 25 2025](https://docs.supermetrics.com/docs/instagram-insights-field-changes-march-25-2025.md) (secondary source)
- [web.dev install criteria](https://web.dev/articles/install-criteria)
- [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
- [What is GitHub Pages (plans)](https://docs.github.com/en/enterprise-server@3.23/pages/getting-started-with-github-pages/what-is-github-pages)
- [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/)
- [Cloudflare Pages direct upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)
- [Cloudflare Pages headers](https://developers.cloudflare.com/pages/configuration/headers/)
- [Cloudflare Pages GitHub integration](https://developers.cloudflare.com/pages/configuration/git-integration/github-integration/)
- [Netlify pricing](https://www.netlify.com/pricing/)
- [Claude API pricing](https://platform.claude.com/docs/en/about-claude/pricing)

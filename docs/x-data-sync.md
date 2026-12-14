# X-data sync — setup & operations

Daily sync of creator X profiles, campaign-post metrics and site-wide
totals into Firestore. One scheduled GitHub Actions workflow
(`.github/workflows/sync.yml`) runs three scripts in order:

| Step | Script | Writes |
| --- | --- | --- |
| 1 | `scripts/sync-profiles.mjs` | `creators/{uid}`, `creators/{uid}/snapshots/{YYYY-MM-DD}` |
| 2 | `scripts/sync-campaign-posts.mjs` | `campaignPosts/{id}`, `campaignPosts/{id}/metricsHistory/{YYYY-MM-DD}` |
| 3 | `scripts/compute-site-stats.mjs` | `siteStats/global` |

Schedule: **02:00 Asia/Dhaka every day** (`0 20 * * *` UTC — Dhaka is
UTC+6, no DST). Also runnable on demand via `workflow_dispatch`.

## Data model (what the sync writes)

- `creators/{uid}` — uid is the same UID as `profiles/{uid}`.
  `xHandle`, `profile: { followers, following, postsCount, verified,
  joinedAt, displayName, avatarUrl, bio, location, website, status }`
  (status `active | protected | suspended`), `lastGoodAt`,
  `lastAttemptAt`, `source`.
- `creators/{uid}/snapshots/{YYYY-MM-DD}` — `followers, following,
  postsCount, fetchedAt, source`.
- `campaignPosts/{id}` — `campaignId, creatorUid, tweetId, url, status`
  (`submitted | tracking | approved | rejected`), `metrics: { views,
  likes, replies, reposts, fetchedAt, source }`; subcollection
  `metricsHistory/{YYYY-MM-DD}` with the same metric shape.
- `siteStats/global` — `verifiedCreators, combinedFollowers,
  trackedCampaignPosts, totalCampaignPostViews, totalUsdcPaid,
  updatedAt`.
- `manualCreatorMetrics/{uid}` — manually checked totals for
  Posts-tab authored posts made in the last 7 days (replies to other
  people excluded): `views7d, likes7d, replies7d, reposts7d,
  engagement7d, postsChecked, postIds, checkedAt, checkedBy, source,
  notes`. History is stored at
  `manualCreatorMetrics/{uid}/history/{YYYY-MM-DD}` (Asia/Dhaka date).
- `manualSiteMetrics/global` — manually uploaded or batch-derived
  site-wide 7-day total: `views7d, likes7d, replies7d, reposts7d,
  engagement7d, postsChecked, creatorsCount, checkedAt, checkedBy,
  source, notes`. History is stored at
  `manualSiteMetrics/global/history/{YYYY-MM-DD}` (Asia/Dhaka date).
  Metrics are fresh for 36 hours. Homepage weekly totals use the
  newer fresh source: this site total or the complete derived total
  from every approved public creator.

How the totals are derived (step 3):

- `verifiedCreators` — count of `profiles` with `isPublic == true` and
  `verificationStatus == 'approved'` (same filter the site already uses
  in `src/services/firestoreService.ts`).
- `combinedFollowers` — sum of `creators/{uid}.profile.followers`.
- `trackedCampaignPosts` — count of `campaignPosts` docs.
- `totalCampaignPostViews` — sum of `campaignPosts/{id}.metrics.views`.
- `totalUsdcPaid` — sum of `rewards` docs' `amount` where `status ==
  'paid'` (the `rewards` collection in `src/services/firestoreService.ts`
  / `src/types/builders.ts`: fields `amount`, `currency`, `status`
  `pending | approved | paid | cancelled`).

## Security model

The sync job and the validated server route are the **only** writers —
both use the Firebase service account, whose Admin SDK bypasses
Firestore rules entirely. Clients **never** write metrics or stats:
`firestore.rules` grants public `get`/`list` on `creators`,
`creators/{uid}/snapshots`, `campaignPosts`,
`campaignPosts/{id}/metricsHistory` and `siteStats`, and denies all
client `create`/`update`/`delete` on them. A creator's `campaignPosts`
doc is created only through the validated server route (service
account), never directly from the browser. Every field in this model is
public by design (no private fields); the app filters by status (e.g.
only `profile.status == 'active'` creators) when rendering.

## (a) Secrets

### Required: `FIREBASE_SERVICE_ACCOUNT`

The Firebase service-account JSON for project
`gen-lang-client-0498826206` (the same key already used as the Vercel
`FIREBASE_SERVICE_ACCOUNT` env var). Without it the scripts cannot
write to Firestore and the workflow fails.

### Optional: `TWITTERAPI_IO_KEY`

API key for [twitterapi.io](https://twitterapi.io), the paid fallback
source. Only needed if the paid fallback is enabled (see (c)).

### How to add a secret

1. GitHub repo → **Settings → Secrets and variables → Actions**.
2. **New repository secret**.
3. Name: `FIREBASE_SERVICE_ACCOUNT` (or `TWITTERAPI_IO_KEY`).
4. Value: paste the **entire JSON** (for the service account) or the
   API key. For the service-account JSON, paste the raw file contents —
   including the opening/closing braces, on one line or many, exactly
   as in the `.json` key file.
5. **Add secret**. The value is never shown again and never appears in
   logs — the scripts must never `echo` it.

## (b) First run (manual trigger) & reading logs

1. GitHub repo → **Actions** tab → **Sync X data** (left sidebar).
2. **Run workflow** → branch `main` → **Run workflow**.
3. Wait for the run to finish (up to 30 min timeout; normally a few
   minutes). A green check means all three scripts completed; a red
   cross means at least one step failed — open the run, click the
   failed step, and read its log tail. The scripts exit non-zero on
   failure and log per-creator errors without stopping the whole run,
   so check the log even on green runs if numbers look stale.
4. Verify in the Firebase console (project
   `gen-lang-client-0498826206` → Firestore): `creators` has one doc per
   approved creator, `siteStats/global` has today's `updatedAt`.

After the first successful manual run, the daily 02:00 Dhaka schedule
takes over — no further action needed.

## (c) Paid fallback (twitterapi.io) — OFF by default

The free sources are public X mirrors (VxTwitter / FxTwitter /
syndication). If they stop returning data, the scripts can fall back to
the paid provider **twitterapi.io** — but only when explicitly enabled:

1. Add the `TWITTERAPI_IO_KEY` secret (see (a)).
2. Edit `.github/workflows/sync.yml` in the GitHub web UI and change
   `PAID_FALLBACK_ENABLED: "false"` to `PAID_FALLBACK_ENABLED: "true"`
   (both the profile-sync and campaign-post steps).
3. Commit the edit; the next run (scheduled or manual) uses the fallback.

What it does: when a free mirror fetch fails for a creator/post, the
script retries that one lookup via twitterapi.io instead of keeping the
last-good value. **Cap: `PAID_FALLBACK_MAX_CALLS: "20"` per run**
(20 paid calls max per workflow run, across both scripts) — the scripts
stop using the fallback once the cap is hit and keep last-good values
for the rest. Default is **OFF** (`"false"`) so no paid calls happen
unless the owner turns it on.

## (d) Firestore indexes & rules to deploy

### Composite indexes: NONE needed

All reads in this re-scope are single-collection `get`/`list` or
single-field equality filters (`campaignPosts` where `campaignId == …`
or `creatorUid == …`; snapshots / metrics history ordered by document
id, i.e. the `YYYY-MM-DD` date). Single-field filters and single-field
ordering are covered by Firestore's automatic indexes. The sync scripts
use the Admin SDK with the same single-field queries. If a future query
adds a second filter or an `orderBy` on a different field, Firestore
will fail that query with an error containing a direct "create this
index" link — create it via that link; no code change is needed. There
is no `firestore.indexes.json` in the repo.

### Rules: publish the updated `firestore.rules`

The new rule blocks for `creators`, `creators/{uid}/snapshots`,
`campaignPosts`, `campaignPosts/{id}/metricsHistory` and `siteStats`
are already in `firestore.rules` (all pre-existing rules untouched).
Publish them with the repo's scripts — run from the repo root on the
machine that holds the service-account key file (the scripts hard-code
its path under `~/workspace/browser_downloads/`):

```bash
# 1. Create a new ruleset from firestore.rules.
#    Prints: ruleset created: projects/gen-lang-client-0498826206/rulesets/<UUID>
node migration/publish-rules.mjs
```

`publish-rules.mjs` also tries to release the ruleset itself, but that
built-in release step is **BROKEN — it fails with a 400**. If it does
(or if you only want the release step), release the ruleset it just
created with the separate script, passing the **FULL** ruleset name
(`projects/{project}/rulesets/{uuid}` — the bare UUID alone 400s):

```bash
# 2. Release it as cloud.firestore (retry the exact command if the
#    VM proxy drops the connection; the script retries 5x itself).
node migration/release-rules.mjs projects/gen-lang-client-0498826206/rulesets/<UUID-from-step-1>
```

Expected output: `released: projects/gen-lang-client-0498826206/releases/cloud.firestore -> projects/gen-lang-client-0498826206/rulesets/<UUID>`.
Verify in the Firebase console → Firestore → Rules: the release
timestamp is now and the new `creators` / `campaignPosts` / `siteStats`
blocks are present.

> Do NOT use the stale default ruleset baked into `release-rules.mjs`
> (`…/rulesets/82b06df8-0124-4dc4-a285-055fbc79aa13`) — always pass the
> fresh full name printed by step 1.

## (e) KNOWN RISK: mirrors may block GitHub Actions IPs

The free X mirrors (VxTwitter / FxTwitter / syndication) sometimes
rate-limit or block datacenter IPs, and GitHub Actions runners share a
small pool of Microsoft Azure IPs — so a scheduled run can come back
with stale (last-good) numbers even when the same script works from a
laptop. Signs: the run is green but `lastAttemptAt` advances while
`lastGoodAt` does not, or many creators log mirror failures.

If that happens, run the same scripts from a VPS or a local machine
instead (same repo checkout, same env vars). From the repo root:

```bash
# Service-account JSON: paste the key contents into the env var
# (never commit the file, never echo it).
export FIREBASE_SERVICE_ACCOUNT="$(cat /path/to/service-account.json)"

# Optional: only if the paid fallback is wanted for this run.
export TWITTERAPI_IO_KEY="your-twitterapi-io-key"
export PAID_FALLBACK_ENABLED="false"   # "true" to allow paid calls
export PAID_FALLBACK_MAX_CALLS="20"

node scripts/sync-profiles.mjs
node scripts/sync-campaign-posts.mjs
node scripts/compute-site-stats.mjs
```

To automate it on a VPS, add a cron entry (02:00 Dhaka = 20:00 UTC;
adjust if the VPS timezone differs) that cds into the repo, exports
the variables above, and runs the three commands in order. The workflow
can then be left as a backup or disabled (Actions tab → Sync X data →
⋯ → Disable workflow).

## (f) Seed / backfill (run once)

Before the first sync, create the `creators/{uid}` docs for the
already-approved creators (the sync only updates creators that exist;
it does not invent the initial set). From the repo root, with the
service-account env var set as in (e):

```bash
node scripts/seed-creators.mjs
```

This reads the approved, public `profiles` (`isPublic == true`,
`verificationStatus == 'approved'`) and creates one `creators/{uid}`
doc per creator with their `xHandle`. Run it **once** — re-running it
is safe (it only creates missing docs) but unnecessary. Then trigger
the first workflow run (see (b)) to fill in profile data and snapshots.

## (g) Owner checklist (manual steps)

- [ ] 1. Add the `FIREBASE_SERVICE_ACCOUNT` secret (GitHub → Settings →
  Secrets and variables → Actions → New repository secret). Optional:
  `TWITTERAPI_IO_KEY` if the paid fallback will ever be used.
- [ ] 2. Create `.github/workflows/sync.yml` **via the GitHub web UI**
  (workflow files cannot be pushed via the API — it 403s). Repo →
  `.github/workflows/` → Add file → Create new file → name `sync.yml`
  → paste the full contents from the local file → Commit directly to
  `main`.
- [ ] 3. Publish the updated `firestore.rules` (see (d)):
  `node migration/publish-rules.mjs`, then
  `node migration/release-rules.mjs projects/gen-lang-client-0498826206/rulesets/<UUID>`.
  Confirm the new blocks in Firebase console → Firestore → Rules.
- [ ] 4. Run the seed once: `node scripts/seed-creators.mjs` (with
  `FIREBASE_SERVICE_ACCOUNT` set).
- [ ] 5. First run: Actions → Sync X data → Run workflow (see (b)).
  Check the logs and confirm `creators` + `siteStats/global` in
  Firestore.
- [ ] 6. Confirm the next scheduled run fires at 02:00 Dhaka the
  following day (Actions tab shows the scheduled run).
- [ ] 7. (Optional, later) Once this workflow has run successfully,
  consider removing the old `.github/workflows/creator-stats.yml`
  (3-hourly `creatorStats` sync — superseded by this re-scope).
- [ ] 8. (Only if mirrors fail) Either enable the paid fallback (see
  (c)) or move the sync to a VPS/local machine (see (e)).


## Manual 7-day X metrics

Followers, following, total posts and avatar remain automatic. Only
7-day views, likes, replies and reposts are checked manually from each
approved creator's X profile. The definition is the current cumulative
metrics of Posts-tab authored posts made in the last 7 days at check
time; replies to other people are not counted.

Admin → Creators has two separate direct-upload sections:

- **Site total data upload** writes `manualSiteMetrics/global` and its
  dated history for the homepage total.
- **Creator dashboard data upload** writes one creator's
  `manualCreatorMetrics/{uid}` and dated history for that creator's
  dashboard.

The homepage prefers whichever fresh source is newer: the uploaded
site total or the complete derived creator total. The daily agent can
update a checked batch with:

```bash
node scripts/update-manual-creator-metrics.mjs /path/to/metrics.json --dry-run
node scripts/update-manual-creator-metrics.mjs /path/to/metrics.json
```

The script rejects non-approved creators and handle mismatches. When
the batch covers every approved public creator, it also derives and
writes `manualSiteMetrics/global` plus dated history; dry-run reports
that site total without writing. Partial input does not overwrite the
existing site total. If a creator cannot be checked, leave that
creator out of the batch and report the failure; never estimate or
reuse a number as fresh.

## Admin themes and moderator permissions

The admin console has two local themes, **Pure Black** and **Dark**
(charcoal), stored under `akatsuki-admin-theme`. This is separate from
the public site theme.

Only the bootstrapped owner admin can open Admin → Moderators. Creating
a moderator calls `POST /api/moderator-accounts`; the server verifies
the owner's Firebase ID token, creates the Firebase Auth user with a
synthetic `{username}@moderator.akatsukilabs.app` email and
`emailVerified=true`, and writes only `moderatorProfiles/{uid}` plus a
`moderatorUsernames/{username}` reservation. Passwords are handled by
Firebase Auth and are never stored in Firestore or logs. Moderators
sign in at `/admin` with username + password.

Firestore rules enforce each moderator's permission list per
collection/action (`creators.metrics`, `site.metrics`,
`creator_apps.review`, etc.). Hiding a section in the UI is not the
security boundary. `moderators.manage` is owner-only and cannot be
granted to a moderator.

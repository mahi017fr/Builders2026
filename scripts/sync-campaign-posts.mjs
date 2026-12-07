// Sync metrics for campaign posts — NEW design (Dec 2026).
// Usage: node scripts/sync-campaign-posts.mjs
//
// For each `campaignPosts` doc with status `submitted` or `tracking`:
// fetch that ONE tweet's metrics via the mirror single-tweet endpoint
// (FxTwitter primary, VxTwitter fallback — scripts/lib/mirrors.mjs),
// then write metrics + metricsHistory/{YYYY-MM-DD}. No timeline
// crawling, no profile fetches.
//
// Freeze rule: a post whose campaign ended more than 3 days ago is
// skipped (frozen) — its stored metrics stay as the final numbers.
// A metric the answering mirror cannot supply (Vx has no view count)
// stays at its last good value — never 0, never null-overwritten.
// If there are no campaign posts yet, exits 0 with "no posts to track".
// Paid fallback (twitterapi.io) is used ONLY when PAID_FALLBACK_ENABLED
// =true and a key is present, capped at PAID_FALLBACK_MAX_CALLS per run.

import { listDocs, getDocData, patchDoc, writeDoc, todayKey } from "./lib/firestore-admin.mjs";
import {
  fetchTweet,
  fetchTweetPaid,
  paidFallbackEnabled,
  paidCallsSummary,
  randomDelay,
} from "./lib/mirrors.mjs";

const FREEZE_AFTER_DAYS = 3;
const DAY_MS = 24 * 3600 * 1000;

function tweetIdFromUrl(url, tweetId) {
  if (typeof tweetId === "string" && /^\d{2,20}$/.test(tweetId)) return tweetId;
  if (typeof url === "string") {
    const m = url.match(/\/status\/(\d{2,20})/);
    if (m) return m[1];
  }
  return null;
}

function parseEndDate(campaign) {
  if (!campaign) return null;
  const raw = campaign.endDate;
  if (typeof raw !== "string" || !raw) return null;
  const d = new Date(raw.length <= 10 ? `${raw}T23:59:59Z` : raw);
  return Number.isFinite(d.getTime()) ? d : null;
}

async function main() {
  const day = todayKey();
  const now = new Date();
  const posts = await listDocs("campaignPosts");
  const trackable = posts.filter((p) => p.status === "submitted" || p.status === "tracking");

  if (trackable.length === 0) {
    console.log(`no posts to track (${posts.length} campaignPosts doc(s) in total, none submitted/tracking)`);
    console.log(`Paid fallback: enabled=${paidFallbackEnabled()} (used 0/${paidCallsSummary().max} calls)`);
    return;
  }
  console.log(`Tracking ${trackable.length} campaign post(s)`);

  let updated = 0;
  let frozen = 0;
  let failed = 0;
  for (const post of trackable) {
    try {
      // Freeze: campaign ended more than 3 days ago.
      let campaign = null;
      if (typeof post.campaignId === "string" && post.campaignId) {
        campaign = await getDocData("campaigns", post.campaignId).catch(() => null);
      }
      const end = parseEndDate(campaign);
      if (end && now.getTime() - end.getTime() > FREEZE_AFTER_DAYS * DAY_MS) {
        frozen++;
        console.log(`${post.id}: FROZEN — campaign ended ${end.toISOString().slice(0, 10)}`);
        continue;
      }

      const tweetId = tweetIdFromUrl(post.url, post.tweetId);
      if (!tweetId) {
        failed++;
        console.log(`${post.id}: FAILED — no tweet id in url/tweetId, kept last metrics`);
        continue;
      }
      const authorHandle =
        typeof post.creatorHandle === "string" ? post.creatorHandle : "";

      let res = await fetchTweet(tweetId, authorHandle);
      let source = res.source;
      // Paid fallback only when enabled + key present + cap not reached.
      if (!res.metrics && paidFallbackEnabled()) {
        const paid = await fetchTweetPaid(tweetId);
        if (paid.metrics) {
          res = { metrics: paid.metrics, source: paid.source };
          source = paid.source;
        }
      }
      if (!res.metrics) {
        failed++;
        console.log(`${post.id} (tweet ${tweetId}): FAILED — mirrors unreachable, kept last metrics`);
        continue;
      }

      const m = res.metrics;
      // Merge with last good: a null from this fetch means "this mirror
      // does not supply that metric" (Vx has no views) — keep the old
      // value, never write 0 or null over a real number.
      const prev = post.metrics && typeof post.metrics === "object" ? post.metrics : {};
      const merged = {
        views: typeof m.views === "number" ? m.views : typeof prev.views === "number" ? prev.views : null,
        likes: typeof m.likes === "number" ? m.likes : typeof prev.likes === "number" ? prev.likes : null,
        replies: typeof m.replies === "number" ? m.replies : typeof prev.replies === "number" ? prev.replies : null,
        reposts: typeof m.reposts === "number" ? m.reposts : typeof prev.reposts === "number" ? prev.reposts : null,
        fetchedAt: now,
        source: source || "unknown",
      };
      // A metric with no value anywhere is omitted (missing = "—"), never 0.
      const stored = { fetchedAt: merged.fetchedAt, source: merged.source };
      for (const k of ["views", "likes", "replies", "reposts"]) {
        if (typeof merged[k] === "number") stored[k] = merged[k];
      }

      // Patch ONLY metrics (updateMask) — campaignId/status/url untouched.
      await patchDoc("campaignPosts", post.id, { metrics: stored }, ["metrics"]);
      await writeDoc(`campaignPosts/${post.id}/metricsHistory`, day, stored);
      updated++;
      console.log(
        `${post.id} (tweet ${tweetId}): views=${stored.views ?? "?"} likes=${stored.likes ?? "?"} replies=${stored.replies ?? "?"} reposts=${stored.reposts ?? "?"} source=${source}`
      );
    } catch (err) {
      failed++;
      console.log(`${post.id}: FAILED (${err.message}) — kept last metrics`);
    }
    await randomDelay(2000, 5000);
  }
  const paid = paidCallsSummary();
  console.log(
    `Done: updated=${updated} frozen=${frozen} failed=${failed} total=${trackable.length} | paid fallback used ${paid.used}/${paid.max} (enabled=${paid.enabled})`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

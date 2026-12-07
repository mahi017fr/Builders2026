// Compute siteStats/global from STORED data only — NEW design (Dec 2026).
// Usage: node scripts/compute-site-stats.mjs
//
//   verifiedCreators      — count of profiles with verificationStatus =
//                           'approved' AND isPublic = true
//   combinedFollowers     — sum of each creators/{uid} doc's last good
//                           profile.followers (valid integers >= 0 only;
//                           a creator with no stored followers adds 0)
//   trackedCampaignPosts  — campaignPosts docs with status 'submitted'
//                           or 'tracking'
//   totalCampaignPostViews — sum of stored metrics.views across
//                           campaignPosts docs that have one (any status
//                           except 'rejected'; a post with no stored views
//                           adds 0 — never invented)
//   totalUsdcPaid         — sum of rewards.amount where status = 'paid'
//                           (collection `rewards`, fields amount/currency/
//                           status per src/types/builders.ts Reward and
//                           firestore.rules isValidReward; only USDC rows
//                           count). The collection exists and is readable,
//                           so this is always derivable — 0 when no paid
//                           reward exists yet, never null.
//   updatedAt             — now
//
// Nothing is fetched from X here: if the stored data is missing, the
// totals are 0 / absent, never guessed. Writes siteStats/global.

import { listDocs, writeDoc } from "./lib/firestore-admin.mjs";

function validNonNegativeInt(v) {
  return Number.isInteger(v) && v >= 0 ? v : null;
}

async function main() {
  const [profiles, creators, posts, rewards] = await Promise.all([
    listDocs("profiles"),
    listDocs("creators"),
    listDocs("campaignPosts"),
    listDocs("rewards"),
  ]);

  const verifiedCreators = profiles.filter(
    (p) => p.verificationStatus === "approved" && p.isPublic === true
  ).length;

  let combinedFollowers = 0;
  let creatorsWithFollowers = 0;
  for (const c of creators) {
    const f = validNonNegativeInt(c.profile && c.profile.followers);
    if (f !== null) {
      combinedFollowers += f;
      creatorsWithFollowers++;
    }
  }

  const trackedCampaignPosts = posts.filter(
    (p) => p.status === "submitted" || p.status === "tracking"
  ).length;

  let totalCampaignPostViews = 0;
  for (const p of posts) {
    if (p.status === "rejected") continue;
    const v =
      p.metrics && typeof p.metrics === "object"
        ? validNonNegativeInt(p.metrics.views)
        : null;
    if (v !== null) totalCampaignPostViews += v;
  }

  let totalUsdcPaid = 0;
  let paidRewards = 0;
  for (const r of rewards) {
    if (r.status !== "paid") continue;
    if (r.currency !== undefined && r.currency !== "USDC") continue;
    if (typeof r.amount === "number" && Number.isFinite(r.amount) && r.amount >= 0) {
      totalUsdcPaid += r.amount;
      paidRewards++;
    }
  }

  const stats = {
    verifiedCreators,
    combinedFollowers,
    trackedCampaignPosts,
    totalCampaignPostViews,
    totalUsdcPaid,
    updatedAt: new Date(),
  };
  await writeDoc("siteStats", "global", stats);
  console.log(
    `siteStats/global: verifiedCreators=${verifiedCreators} combinedFollowers=${combinedFollowers} ` +
      `(from ${creatorsWithFollowers}/${creators.length} creators docs with stored followers) ` +
      `trackedCampaignPosts=${trackedCampaignPosts} totalCampaignPostViews=${totalCampaignPostViews} ` +
      `totalUsdcPaid=${totalUsdcPaid} (from ${paidRewards} paid reward(s))`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

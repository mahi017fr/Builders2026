// Seed the new `creators` collection — one-time backfill, idempotent.
// Usage: node scripts/seed-creators.mjs [--handles=a,b]
//
// For every verified + public creator in `profiles`, fetch the profile
// from the free X mirrors and write creators/{uid} + the FIRST snapshot
// creators/{uid}/snapshots/{YYYY-MM-DD}. Safe to re-run: a re-run just
// refreshes the same doc and overwrites today's snapshot with fresh
// numbers (same acceptance rules as the regular sync — see
// scripts/lib/creator-sync.mjs). No timeline crawling.

import { listDocs } from "./lib/firestore-admin.mjs";
import { syncOneCreator, readPrevCreator, randomDelay } from "./lib/creator-sync.mjs";

async function main() {
  const args = process.argv.slice(2);
  const handlesArg = args.find((a) => a.startsWith("--handles="));

  const profiles = await listDocs("profiles");
  let creators = profiles
    .filter(
      (p) =>
        p.verificationStatus === "approved" &&
        p.isPublic === true &&
        typeof p.username === "string" &&
        p.username
    )
    .map((p) => ({ uid: p.id, handle: p.username.toLowerCase() }));

  if (handlesArg) {
    const wanted = new Set(
      handlesArg
        .slice("--handles=".length)
        .split(",")
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean)
    );
    creators = creators.filter((c) => wanted.has(c.handle));
    console.log(`Seed test mode: ${creators.length} handle(s)`);
  }
  console.log(`Seeding ${creators.length} verified public creator(s)`);

  let written = 0;
  let failed = 0;
  for (const creator of creators) {
    try {
      const prev = await readPrevCreator(creator.uid);
      const r = await syncOneCreator({ uid: creator.uid, handle: creator.handle, prev });
      if (r.written) written++;
      else failed++;
      console.log(
        `${creator.handle}: ${r.reason} followers=${r.followers ?? "?"} source=${r.source || "-"} status=${r.status || "-"}`
      );
    } catch (err) {
      failed++;
      console.log(`${creator.handle}: FAILED (${err.message})`);
    }
    await randomDelay(2000, 5000);
  }
  console.log(`Seed done: written=${written} failed=${failed} total=${creators.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

// Sync verified creators' X profiles — NEW design (Dec 2026).
// Usage: node scripts/sync-profiles.mjs [--handles=a,b]
//
// For every verified + public creator in `profiles` (the source of truth
// for WHO is a creator — verificationStatus=approved, isPublic=true):
// fetch the profile from the free X mirrors (FxTwitter primary,
// VxTwitter fallback — scripts/lib/mirrors.mjs), validate it, and write
// creators/{uid} + today's snapshot creators/{uid}/snapshots/{YYYY-MM-DD}.
//
// Rules (see scripts/lib/creator-sync.mjs): sequential requests, random
// 2–5s delay between creators, up to 3 retries with exponential backoff
// per mirror, fail over to the second mirror; accept only a matching
// handle with integer followers >= 0, and a >20% follower jump only when
// BOTH mirrors agree. On failure the last good value is kept and only
// lastAttemptAt is stamped — good data is NEVER overwritten with 0/null.
// --handles overrides the Firestore list (test only). Exits 0 even when
// some creators fail; one creator failing never stops the others.
// No timeline crawling: the old sync-creator-stats.mjs is untouched.

import { listDocs } from "./lib/firestore-admin.mjs";
import { syncOneCreator, readPrevCreator, randomDelay } from "./lib/creator-sync.mjs";

const cleanHandle = (v) =>
  typeof v === "string" ? v.trim().replace(/^@/, "").toLowerCase() : "";

async function fetchVerifiedCreators() {
  const [profiles, creators] = await Promise.all([
    listDocs("profiles"),
    listDocs("creators").catch(() => []),
  ]);
  const creatorById = new Map(creators.map((c) => [c.id, c]));
  return profiles
    .filter((p) => p.verificationStatus === "approved" && p.isPublic === true)
    .map((p) => {
      // SECURITY: only the server-written creators/{uid}.xHandle is
      // trusted — it is set by the X sign-in bridge from a verified
      // X login and is not client-editable. Self-typed fields
      // (users/profiles/applications xUsername or username) must
      // never be promoted into xHandle: anyone could claim another
      // person's handle, and account linking + post authorship
      // checks trust xHandle as verified identity. Creators who
      // have not signed in with X yet simply do not sync until
      // they do.
      const handle = cleanHandle(creatorById.get(p.id)?.xHandle);
      return { uid: p.id, handle };
    })
    .filter((c) => c.handle);
}

async function main() {
  const args = process.argv.slice(2);
  const handlesArg = args.find((a) => a.startsWith("--handles="));

  let creators;
  if (handlesArg) {
    creators = handlesArg
      .slice("--handles=".length)
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
      .map((handle) => ({ uid: null, handle }));
    console.log(`Test mode: ${creators.length} handle(s): ${creators.map((c) => c.handle).join(", ")}`);
    // Test mode resolves UIDs from profiles so the write still lands on
    // the real creators/{uid} doc.
    const all = await fetchVerifiedCreators();
    const byHandle = new Map(all.map((c) => [c.handle, c.uid]));
    creators = creators
      .map((c) => ({ ...c, uid: byHandle.get(c.handle) || null }))
      .filter((c) => {
        if (!c.uid) console.log(`${c.handle}: SKIPPED — no approved public profile with that handle`);
        return !!c.uid;
      });
  } else {
    creators = await fetchVerifiedCreators();
    console.log(`Verified public creators in Firestore: ${creators.length}`);
  }

  let written = 0;
  let kept = 0;
  let failed = 0;
  for (const creator of creators) {
    try {
      const prev = await readPrevCreator(creator.uid);
      const r = await syncOneCreator({ uid: creator.uid, handle: creator.handle, prev });
      if (r.written) written++;
      else if (r.ok) kept++;
      else failed++;
      console.log(
        `${creator.handle}: ${r.reason} followers=${r.followers ?? "?"} source=${r.source || "-"} status=${r.status || "-"}`
      );
    } catch (err) {
      failed++;
      console.log(`${creator.handle}: FAILED (${err.message}) — last good kept`);
    }
    await randomDelay(2000, 5000);
  }
  console.log(`Done: written=${written} kept-last-good=${kept} failed=${failed} total=${creators.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

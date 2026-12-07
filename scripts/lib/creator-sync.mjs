// Shared per-creator sync step, used by sync-profiles.mjs and
// seed-creators.mjs so both enforce the SAME acceptance rules.
//
// Acceptance (a profile is written ONLY if ALL hold):
//   1. the returned handle matches the expected handle case-insensitively
//   2. followers is an integer >= 0
//   3. followers does not jump more than 20% from the last good value
//      UNLESS both mirrors agree on the new level (second mirror's
//      followers within 20% of the NEW value)
// On any failure: keep the last good value, update lastAttemptAt, NEVER
// overwrite good data with 0 or null. A suspended account records
// status="suspended" (a real answer, not a transient failure).
//
// Writes: creators/{uid} (profile + lastGoodAt/lastAttemptAt/source) and
// creators/{uid}/snapshots/{YYYY-MM-DD} (followers/following/postsCount).
// Always checks `arr && arr.length > 0` — never treats an empty array
// as success (the old sync-creator-stats.mjs `if (posts)` bug).

import { fetchProfile, fetchProfileBoth, randomDelay, sleep } from "./mirrors.mjs";
import { getDocData, writeDoc, todayKey } from "./firestore-admin.mjs";

const MAX_JUMP = 0.2; // 20%

function jumpRatio(next, prev) {
  if (typeof prev !== "number" || prev <= 0) return 0;
  return Math.abs(next - prev) / prev;
}

function asDate(v) {
  if (v instanceof Date) return v;
  if (typeof v === "string" && v) {
    const d = new Date(v);
    if (Number.isFinite(d.getTime())) return d;
  }
  return undefined;
}

// Firestore REST decodes timestamps as ISO strings; re-writing them raw
// would demote them to plain strings. Convert the known timestamp fields
// back to Date objects before any write that spreads a previous doc.
function rehydrateTimestamps(doc) {
  const out = { ...doc };
  const lg = asDate(out.lastGoodAt);
  const la = asDate(out.lastAttemptAt);
  if (lg) out.lastGoodAt = lg;
  else delete out.lastGoodAt;
  if (la) out.lastAttemptAt = la;
  else delete out.lastAttemptAt;
  if (out.profile && typeof out.profile === "object") {
    const p = { ...out.profile };
    const j = asDate(p.joinedAt);
    if (j) p.joinedAt = j;
    else delete p.joinedAt;
    out.profile = p;
  }
  return out;
}

function isValidProfile(p, expectedHandle) {
  if (!p || typeof p !== "object") return false;
  if (typeof p.handle !== "string" || p.handle.toLowerCase() !== expectedHandle.toLowerCase()) return false;
  if (!Number.isInteger(p.followers) || p.followers < 0) return false;
  if (!Number.isInteger(p.following) || p.following < 0) return false;
  if (!Number.isInteger(p.postsCount) || p.postsCount < 0) return false;
  return true;
}

/**
 * Sync ONE creator. `prev` is the existing creators/{uid} doc (or null).
 * Returns { ok, written, reason, followers, source, status }.
 */
export async function syncOneCreator({ uid, handle, prev }) {
  const now = new Date();
  const day = todayKey();
  const prevFollowers =
    prev && prev.profile && Number.isInteger(prev.profile.followers)
      ? prev.profile.followers
      : null;

  const res = await fetchProfile(handle);
  let profile = res.profile;
  let source = res.source;

  // Suspended is a real answer: record the status, keep the old numbers.
  if (!profile && res.suspended) {
    const doc = rehydrateTimestamps({
      xHandle: handle,
      profile: {
        ...(prev && prev.profile ? prev.profile : {}),
        status: "suspended",
      },
      lastAttemptAt: now,
      source: source || "fxtwitter",
      ...(prev && prev.lastGoodAt ? { lastGoodAt: prev.lastGoodAt } : {}),
    });
    await writeDoc("creators", uid, doc);
    return { ok: true, written: false, reason: "suspended", followers: prevFollowers, source, status: "suspended" };
  }

  if (!isValidProfile(profile, handle)) {
    // Transient failure: keep last good, stamp the attempt only.
    if (prev) {
      await writeDoc(
        "creators",
        uid,
        rehydrateTimestamps({ ...prev, lastAttemptAt: now, ...(source ? { source } : {}) })
      );
    }
    return { ok: false, written: false, reason: "fetch-failed", followers: prevFollowers, source, status: null };
  }

  // >20% jump vs last good: ask the other mirror to confirm the new level.
  if (prevFollowers !== null && jumpRatio(profile.followers, prevFollowers) > MAX_JUMP) {
    const both = await fetchProfileBoth(handle);
    const other = source === "fxtwitter" ? both.vx : both.fx;
    const agrees =
      other &&
      isValidProfile(other, handle) &&
      jumpRatio(other.followers, profile.followers) <= MAX_JUMP;
    if (!agrees) {
      if (prev) {
        await writeDoc("creators", uid, rehydrateTimestamps({ ...prev, lastAttemptAt: now }));
      }
      return {
        ok: false,
        written: false,
        reason: `jump-rejected (${prevFollowers} -> ${profile.followers}, mirrors disagree)`,
        followers: prevFollowers,
        source,
        status: null,
      };
    }
    // Both mirrors agree on the new level — accept it.
  }

  const doc = {
    xHandle: handle,
    profile: {
      followers: profile.followers,
      following: profile.following,
      postsCount: profile.postsCount,
      verified: profile.verified, // boolean when known, omitted when unknown
      joinedAt: profile.joinedAt ? new Date(profile.joinedAt) : null,
      displayName: profile.displayName,
      avatarUrl: profile.avatarUrl,
      bio: profile.bio,
      location: profile.location,
      website: profile.website,
      status: profile.status,
    },
    lastGoodAt: now,
    lastAttemptAt: now,
    source,
  };
  // joinedAt unknown (null) must not be written as a null timestamp:
  // omit it so the reader sees "unknown", never a fake date.
  if (!doc.profile.joinedAt) delete doc.profile.joinedAt;
  // verified unknown (null) is omitted the same way.
  if (doc.profile.verified === null || doc.profile.verified === undefined) {
    delete doc.profile.verified;
  }

  await writeDoc("creators", uid, doc);
  await writeDoc(`creators/${uid}/snapshots`, day, {
    followers: profile.followers,
    following: profile.following,
    postsCount: profile.postsCount,
    fetchedAt: now,
    source,
  });
  return { ok: true, written: true, reason: "ok", followers: profile.followers, source, status: profile.status };
}

/** Read the previous creators/{uid} doc (null when none exists yet). */
export async function readPrevCreator(uid) {
  try {
    return await getDocData("creators", uid);
  } catch {
    return null;
  }
}

export { sleep, randomDelay };

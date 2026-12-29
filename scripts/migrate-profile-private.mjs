#!/usr/bin/env node
/**
 * Migrate private creator fields out of the public `profiles`
 * collection into the owner/admin-only `profilePrivate/{uid}`
 * collection, then delete them from `profiles`.
 *
 * Fields moved: telegram, discord, walletAddress.
 *
 * Usage:
 *   node scripts/migrate-profile-private.mjs --dry-run   # report only
 *   node scripts/migrate-profile-private.mjs             # migrate
 *
 * Credentials: FIREBASE_SERVICE_ACCOUNT env or the default key file
 * (see scripts/lib/firestore-admin.mjs). Run this BEFORE publishing
 * the updated firestore.rules that forbid these fields in profiles,
 * and after deploying the client that reads profilePrivate.
 * Idempotent: existing profilePrivate values are kept when profiles
 * has no value; re-running is safe.
 */
import { listDocs, getDocData, patchDoc } from "./lib/firestore-admin.mjs";

const DRY_RUN = process.argv.includes("--dry-run");
const FIELDS = ["telegram", "discord", "walletAddress"];

const profiles = await listDocs("profiles");
let moved = 0;
let cleaned = 0;

for (const profile of profiles) {
  const uid = profile.id;
  const present = FIELDS.filter(
    (f) => typeof profile[f] === "string" && profile[f].trim() !== ""
  );
  const hasAnyField = FIELDS.some((f) => f in profile);
  if (!hasAnyField) continue;

  if (present.length > 0) {
    const existing = (await getDocData("profilePrivate", uid)) || {};
    const data = { uid, updatedAt: new Date() };
    for (const f of present) {
      // Prefer the profiles value (most recently edited there);
      // fall back to an existing private value.
      data[f] = profile[f] || existing[f];
    }
    console.log(
      `${DRY_RUN ? "[dry-run] would copy" : "copying"} ${present.join(", ")} for ${uid} -> profilePrivate/${uid}`
    );
    if (!DRY_RUN) {
      await patchDoc("profilePrivate", uid, data, Object.keys(data));
    }
    moved++;
  }

  console.log(
    `${DRY_RUN ? "[dry-run] would delete" : "deleting"} ${FIELDS.join(", ")} from profiles/${uid}`
  );
  if (!DRY_RUN) {
    // PATCH with updateMask and no fields deletes the masked fields.
    await patchDoc("profiles", uid, {}, FIELDS);
  }
  cleaned++;
}

console.log(
  `${DRY_RUN ? "[dry-run] " : ""}done: ${profiles.length} profiles scanned, ${moved} with private values copied, ${cleaned} profiles cleaned.`
);

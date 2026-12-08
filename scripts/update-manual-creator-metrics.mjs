// Update manually checked 7-day X metrics from a JSON file.
//
// Usage:
//   node scripts/update-manual-creator-metrics.mjs <metrics.json> [--dry-run]
//
// Input is either an array or { "metrics": [...] }. Each row:
// {
//   "uid": "creator uid",
//   "xHandle": "handle without @",
//   "views7d": 12345,
//   "likes7d": 123,
//   "replies7d": 45,
//   "reposts7d": 6,
//   "postsChecked": 10,
//   "postIds": ["123", "456"],
//   "checkedAt": "2026-12-08T17:30:00+06:00", // optional
//   "checkedBy": "kuchu puchu manual X check", // optional
//   "notes": "optional"
// }
//
// The script refuses rows for creators who are not approved/public and
// rows whose handle does not match the approved profile username. It
// writes manualCreatorMetrics/{uid} plus one history doc per
// Asia/Dhaka date. Missing creators are left untouched; partial totals
// are handled by the site, which shows "—" until every approved
// creator has fresh metrics.

import { readFile } from "node:fs/promises";
import { listDocs, writeDoc } from "./lib/firestore-admin.mjs";

const inputPath = process.argv[2];
const dryRun = process.argv.includes("--dry-run");

if (!inputPath) {
  console.error(
    "Usage: node scripts/update-manual-creator-metrics.mjs <metrics.json> [--dry-run]"
  );
  process.exit(1);
}

function requireNonNegativeInt(row, field) {
  const value = row[field];
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${row.uid || row.xHandle || "row"}: ${field} must be a non-negative integer`);
  }
  return value;
}

function dhakaDateKey(date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

const raw = JSON.parse(await readFile(inputPath, "utf8"));
const rows = Array.isArray(raw) ? raw : raw.metrics;
if (!Array.isArray(rows) || rows.length === 0) {
  throw new Error("Input must be a non-empty array or { metrics: [...] }.");
}

const profiles = await listDocs("profiles", 100);
const approvedByUid = new Map(
  profiles
    .filter(
      (profile) =>
        profile.verificationStatus === "approved" && profile.isPublic === true
    )
    .map((profile) => [profile.id, profile])
);

const seenUids = new Set();
const prepared = rows.map((row) => {
  if (!row || typeof row !== "object") throw new Error("Every metric row must be an object.");
  const uid = String(row.uid || "").trim();
  const xHandle = String(row.xHandle || "").replace(/^@/, "").trim().toLowerCase();
  if (!uid || !xHandle) throw new Error("Every metric row needs uid and xHandle.");
  if (seenUids.has(uid)) throw new Error(`Duplicate metric row for uid ${uid}.`);
  seenUids.add(uid);

  const profile = approvedByUid.get(uid);
  if (!profile) throw new Error(`${uid} is not an approved public creator.`);
  if (String(profile.username || "").toLowerCase() !== xHandle) {
    throw new Error(
      `${uid}: xHandle @${xHandle} does not match approved profile @${profile.username}.`
    );
  }

  const views7d = requireNonNegativeInt(row, "views7d");
  const likes7d = requireNonNegativeInt(row, "likes7d");
  const replies7d = requireNonNegativeInt(row, "replies7d");
  const reposts7d = requireNonNegativeInt(row, "reposts7d");
  const postsChecked = requireNonNegativeInt(row, "postsChecked");
  const postIds = Array.isArray(row.postIds)
    ? [...new Set(row.postIds.map((id) => String(id).trim()).filter(Boolean))]
    : [];
  if (postIds.length > 200) {
    throw new Error(`${uid}: at most 200 postIds can be stored.`);
  }

  const checkedAt = row.checkedAt ? new Date(row.checkedAt) : new Date();
  if (!Number.isFinite(checkedAt.getTime())) {
    throw new Error(`${uid}: checkedAt is not a valid date.`);
  }
  if (checkedAt.getTime() > Date.now() + 5 * 60 * 1000) {
    throw new Error(`${uid}: checkedAt cannot be in the future.`);
  }

  return {
    uid,
    xHandle,
    views7d,
    likes7d,
    replies7d,
    reposts7d,
    engagement7d: likes7d + replies7d + reposts7d,
    postsChecked,
    postIds,
    checkedAt,
    checkedBy: String(row.checkedBy || "kuchu puchu manual X check").slice(0, 254),
    source: "manual-x-profile",
    ...(row.notes ? { notes: String(row.notes).slice(0, 1000) } : {}),
    updatedAt: new Date(),
  };
});

for (const metrics of prepared) {
  const historyDate = dhakaDateKey(metrics.checkedAt);
  if (dryRun) {
    console.log(
      `[dry-run] @${metrics.xHandle}: views7d=${metrics.views7d} engagement7d=${metrics.engagement7d} postsChecked=${metrics.postsChecked} history=${historyDate}`
    );
    continue;
  }
  await writeDoc("manualCreatorMetrics", metrics.uid, metrics);
  await writeDoc(
    `manualCreatorMetrics/${metrics.uid}/history`,
    historyDate,
    metrics
  );
  console.log(
    `updated @${metrics.xHandle}: views7d=${metrics.views7d} engagement7d=${metrics.engagement7d} postsChecked=${metrics.postsChecked}`
  );
}

console.log(
  `${dryRun ? "Validated" : "Updated"} ${prepared.length} creator(s); approved creators total ${approvedByUid.size}.`
);

// BUILDERS — X stats sync for verified creators (runs every 3 hours).
// Usage: node scripts/sync-creator-stats.mjs [--handles a,b]
//   --handles overrides the Firestore creator list (test only).
// Reads every approved, public creator profile from Firestore through the
// public REST API (same project the site uses), fetches each creator's X
// followers + last-7-days / last-24-hours views/engagement from the same
// free public mirrors as the X profile tracker (VxTwitter, then FxTwitter
// v2, with syndication as a post fallback), and writes the numbers to TWO
// places:
//   1. the `creatorStats` collection in Firestore (one doc per username)
//      — this is the LIVE source the site reads first, so fresh numbers
//      reach the site with no commit and no deploy; and
//   2. public/creator-stats.json — kept as the fallback the site reads
//      when Firestore is unavailable.
// The Firestore write uses the service-account key: in GitHub Actions it
// comes from the FIREBASE_SERVICE_ACCOUNT secret; locally it is read from
// the key file (FIREBASE_SA_KEY_PATH or the default path below). Without
// a key the Firestore write is skipped and the JSON is still written.
// Never invents a number: a failed fetch keeps the last good value for
// that creator, and a metric with no real data at all stays null. One
// creator failing never stops the others, and the script exits 0 even
// when some creators fail — the workflow must stay green.
// Run by .github/workflows/creator-stats.yml every 3 hours.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";

// Firebase web config is client-public by design and already lives in the
// repo (firebase-applet-config.json); the script reads it instead of
// duplicating the key here.
const FIREBASE_CONFIG = JSON.parse(
  await readFile(new URL("../firebase-applet-config.json", import.meta.url), "utf8")
);
const PROJECT_ID = FIREBASE_CONFIG.projectId;
const DATABASE_ID = FIREBASE_CONFIG.firestoreDatabaseId;
const API_KEY = FIREBASE_CONFIG.apiKey;
const OUT_PATH = new URL("../public/creator-stats.json", import.meta.url).pathname;
const UA = { "User-Agent": "builders-creator-stats/1.0 (free public tracker)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WEEK_MS = 7 * 24 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

async function fetchJson(url, timeoutMs = 25000, headers = UA) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: ctrl.signal });
    const text = await res.text();
    if (!res.ok) return { ok: false, status: res.status };
    try {
      return { ok: true, status: res.status, json: JSON.parse(text) };
    } catch {
      return { ok: false, status: res.status };
    }
  } catch {
    return { ok: false, status: 0 };
  } finally {
    clearTimeout(t);
  }
}

async function fetchWithRetry(url, tries = 2, pauseMs = 3000) {
  let last = null;
  for (let i = 0; i < tries; i++) {
    last = await fetchJson(url);
    if (last.ok) return last;
    if (i < tries - 1) await sleep(pauseMs);
  }
  return last;
}

// ---- Firestore WRITE (the live source) via the service account ----
// The write needs an OAuth2 access token from the service-account key.
// In GitHub Actions the key JSON is the FIREBASE_SERVICE_ACCOUNT secret;
// locally it is read from the key file (FIREBASE_SA_KEY_PATH or the
// default VM path). Without a key the write is skipped — the JSON file
// below is still written, so the run degrades instead of failing.
const SA_KEY_PATH =
  process.env.FIREBASE_SA_KEY_PATH ||
  "/home/hatch/workspace/browser_downloads/sess-2643976268/browser-download-20261203T132214.849635567Z-0-gen-lang-client-0498826206-firebase-adminsdk-fbsvc-51ab05b11a.json";

// GitHub/Vercel secrets are sometimes pasted with the PEM newlines escaped
// once ("\\n" after JSON.parse), twice ("\\\\n"), or with the whole JSON
// double-encoded. Collapse every escaped-newline form and re-wrap the
// base64 body so importPKCS8 always receives a clean PEM. Never log the key.
function normalizePrivateKey(key) {
  if (typeof key !== "string") return key;
  let k = key.trim();
  while (
    k.length >= 2 &&
    ((k.startsWith('"') && k.endsWith('"')) || (k.startsWith("'") && k.endsWith("'")))
  ) {
    k = k.slice(1, -1).trim();
  }
  k = k
    .replace(/\\+r\\+n/g, "\n")
    .replace(/\\+n/g, "\n")
    .replace(/\\+r/g, "\n")
    .replace(/\r\n?/g, "\n");
  const pem = k.match(/-----BEGIN ([^-]+)-----([\s\S]*?)-----END \1-----/);
  if (pem) {
    const label = pem[1].trim();
    const body = pem[2].replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/=]/g, "");
    if (body) {
      return `-----BEGIN ${label}-----\n${body.match(/.{1,64}/g).join("\n")}\n-----END ${label}-----\n`;
    }
    return k;
  }
  const body = k.replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/=]/g, "");
  if (body) {
    return `-----BEGIN PRIVATE KEY-----\n${body.match(/.{1,64}/g).join("\n")}\n-----END PRIVATE KEY-----\n`;
  }
  return k;
}

function normalizeServiceAccount(sa) {
  if (typeof sa?.private_key === "string") {
    sa.private_key = normalizePrivateKey(sa.private_key);
  }
  return sa;
}

function parseServiceAccount(raw) {
  let parsed = JSON.parse(raw);
  if (typeof parsed === "string") parsed = JSON.parse(parsed);
  return normalizeServiceAccount(parsed);
}

async function loadServiceAccount() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    try {
      const sa = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT);
      if (sa.project_id === PROJECT_ID && sa.private_key && sa.client_email) return sa;
      console.log("Firestore write skipped: FIREBASE_SERVICE_ACCOUNT is not a valid key for this project.");
      return null;
    } catch {
      console.log("Firestore write skipped: FIREBASE_SERVICE_ACCOUNT is not valid JSON.");
      return null;
    }
  }
  try {
    const sa = parseServiceAccount(await readFile(SA_KEY_PATH, "utf8"));
    if (sa.project_id !== PROJECT_ID) {
      console.log("Firestore write skipped: service-account key is for a different project.");
      return null;
    }
    return sa;
  } catch {
    console.log("Firestore write skipped: no service-account key found (set FIREBASE_SERVICE_ACCOUNT or FIREBASE_SA_KEY_PATH).");
    return null;
  }
}

async function getAccessToken(sa) {
  const { SignJWT, importPKCS8 } = await import("jose");
  const now = Math.floor(Date.now() / 1000);
  const key = await importPKCS8(sa.private_key, "RS256");
  const jwt = await new SignJWT({ scope: "https://www.googleapis.com/auth/cloud-platform" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT", kid: sa.private_key_id })
    .setIssuer(sa.client_email)
    .setSubject(sa.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error("token exchange failed: " + (data.error_description || data.error || res.status));
  return data.access_token;
}

// One doc per username in the `creatorStats` collection. Null metrics are
// omitted (the site treats a missing field as "no data" / "—"); a doc is
// only written when it carries at least one real number or an avatar.
function toFirestoreFields(entry) {
  const fields = {
    username: { stringValue: entry.username },
    displayName: { stringValue: entry.displayName },
    fetchedAt: { timestampValue: entry.fetchedAt },
  };
  if (typeof entry.followers === "number") fields.followers = { integerValue: String(entry.followers) };
  if (typeof entry.views7d === "number") fields.views7d = { integerValue: String(entry.views7d) };
  if (typeof entry.engagement7d === "number") fields.engagement7d = { integerValue: String(entry.engagement7d) };
  if (typeof entry.views24h === "number") fields.views24h = { integerValue: String(entry.views24h) };
  if (typeof entry.engagement24h === "number") fields.engagement24h = { integerValue: String(entry.engagement24h) };
  if (typeof entry.avatarUrl === "string" && entry.avatarUrl) fields.avatarUrl = { stringValue: entry.avatarUrl };
  if (typeof entry.source === "string" && entry.source) fields.source = { stringValue: entry.source };
  return fields;
}

function hasRealData(entry) {
  return (
    typeof entry.followers === "number" ||
    typeof entry.views7d === "number" ||
    typeof entry.engagement7d === "number" ||
    typeof entry.views24h === "number" ||
    typeof entry.engagement24h === "number" ||
    (typeof entry.avatarUrl === "string" && entry.avatarUrl)
  );
}

async function writeCreatorStatsToFirestore(results) {
  const sa = await loadServiceAccount();
  if (!sa) return { written: 0, failed: 0, skipped: 0, enabled: false };
  let token;
  try {
    token = await getAccessToken(sa);
  } catch (err) {
    console.log(`Firestore write skipped: could not get an access token (${err.message}). JSON is still the live fallback.`);
    return { written: 0, failed: 0, skipped: 0, enabled: false };
  }
  let written = 0;
  let failed = 0;
  let skipped = 0;
  for (const entry of results) {
    if (!hasRealData(entry)) {
      skipped++;
      console.log(`Firestore: ${entry.username} skipped (no real data yet)`);
      continue;
    }
    const url =
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/creatorStats/${encodeURIComponent(entry.username)}`;
    try {
      const res = await fetch(url, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ fields: toFirestoreFields(entry) }),
        signal: AbortSignal.timeout(25000),
      });
      if (res.ok) {
        written++;
        console.log(`Firestore: ${entry.username} written`);
      } else {
        failed++;
        const body = await res.text().catch(() => "");
        console.log(`Firestore: ${entry.username} write FAILED (HTTP ${res.status}): ${body.slice(0, 200)}`);
      }
    } catch (err) {
      failed++;
      console.log(`Firestore: ${entry.username} write FAILED (${err.message})`);
    }
    await sleep(500);
  }
  return { written, failed, skipped, enabled: true };
}

// ---- Firestore: approved, public creator profiles (public read) ----
function parseDoc(doc) {
  const f = doc.fields || {};
  const str = (k) => (f[k] && typeof f[k].stringValue === "string" ? f[k].stringValue : "");
  const bool = (k) => f[k] && f[k].booleanValue === true;
  const num = (k) => (f[k] && f[k].integerValue !== undefined ? Number(f[k].integerValue) : null);
  return {
    uid: str("uid"),
    username: str("username").toLowerCase(),
    displayName: str("displayName"),
    verificationStatus: str("verificationStatus"),
    isPublic: bool("isPublic"),
    reviewedAudienceSize: num("reviewedAudienceSize"),
  };
}

async function fetchApprovedCreators() {
  const creators = [];
  let pageToken = "";
  for (let page = 0; page < 5; page++) {
    const url =
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/profiles` +
      `?pageSize=100&key=${API_KEY}` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "");
    const res = await fetchJson(url);
    if (!res.ok) {
      // Network/API failure (not "no creators"): signal failure so the
      // caller can fall back to the previous snapshot's handles instead
      // of wiping the file with an empty list.
      return { creators: null, ok: false };
    }
    for (const doc of res.json.documents || []) {
      const c = parseDoc(doc);
      if (c.username && c.verificationStatus === "approved" && c.isPublic) {
        creators.push(c);
      }
    }
    pageToken = res.json.nextPageToken || "";
    if (!pageToken) break;
  }
  return { creators, ok: true };
}

// ---- X mirrors (same order as the X profile tracker skill) ----
// X avatar URLs come back with a size suffix (_normal = 48px, _bigger,
// _mini). Strip it to get the full-size original — the site shows these
// photos large, and a 48px avatar would look blurry.
function toFullSizeAvatar(url) {
  if (typeof url !== "string") return null;
  const clean = url.replace(/_(normal|bigger|mini|400x400)(\.[a-z]+)(\?.*)?$/i, "$2$3");
  return /^https?:\/\//.test(clean) ? clean : null;
}

function parseVxProfile(d, handle) {
  if (!d || typeof d.followers_count !== "number") return null;
  return {
    username: (d.screen_name || handle).toLowerCase(),
    followers: d.followers_count,
    avatarUrl: toFullSizeAvatar(d.profile_image_url),
  };
}

function parseFxProfile(d, handle) {
  const u = d && d.user;
  if (!u || typeof u.followers !== "number") return null;
  return {
    username: (u.screen_name || handle).toLowerCase(),
    followers: u.followers,
    avatarUrl: toFullSizeAvatar(
      u.avatar_url || u.profile_image_url_https || u.profile_image_url
    ),
  };
}

async function fetchProfile(handle) {
  const vx = await fetchWithRetry(`https://api.vxtwitter.com/${encodeURIComponent(handle)}`);
  if (vx.ok) {
    const p = parseVxProfile(vx.json, handle);
    if (p) return { profile: p, source: "VxTwitter" };
  }
  await sleep(2000);
  const fx = await fetchWithRetry(`https://api.fxtwitter.com/2/profile/${encodeURIComponent(handle)}`);
  if (fx.ok) {
    const p = parseFxProfile(fx.json, handle);
    if (p) return { profile: p, source: "FxTwitter v2" };
  }
  return { profile: null, source: null };
}

function parseFxStatuses(d, handle) {
  if (!d || !Array.isArray(d.results)) return null;
  const seen = new Set();
  const own = [];
  for (const r of d.results) {
    if (!r || !r.author || String(r.author.screen_name || "").toLowerCase() !== handle.toLowerCase()) continue;
    if (seen.has(String(r.id))) continue;
    seen.add(String(r.id));
    own.push(r);
  }
  return own.map((r) => ({
    createdTimestamp: r.created_timestamp || 0,
    views: typeof r.views === "number" ? r.views : null,
    likes: r.likes ?? null,
    replies: r.replies ?? null,
    reposts: r.reposts ?? null,
  }));
}

function parseSyndication(html) {
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/s);
  if (!m) return null;
  let data;
  try {
    data = JSON.parse(m[1]);
  } catch {
    return null;
  }
  const entries = data?.props?.pageProps?.timeline?.entries || [];
  const posts = [];
  const seen = new Set();
  for (const e of entries) {
    const t = e?.content?.tweet;
    if (!t || !t.id_str || seen.has(String(t.id_str))) continue;
    seen.add(String(t.id_str));
    const created = Date.parse(t.created_at);
    if (!Number.isFinite(created)) continue;
    posts.push({
      createdTimestamp: Math.floor(created / 1000),
      views: typeof t.view_count === "number" ? t.view_count : null,
      likes: t.favorite_count ?? null,
      replies: t.reply_count ?? null,
      reposts: t.retweet_count ?? null,
    });
  }
  return posts;
}

async function fetchPosts(handle) {
  const fx = await fetchWithRetry(
    `https://api.fxtwitter.com/2/profile/${encodeURIComponent(handle)}/statuses`,
    3,
    10000
  );
  if (fx.ok) {
    const posts = parseFxStatuses(fx.json, handle);
    if (posts) return { posts, source: "FxTwitter v2 statuses" };
  }
  await sleep(5000);
  for (const host of ["syndication.twitter.com", "syndication.x.com"]) {
    const url = `https://${host}/srv/timeline-profile/screen-name/${encodeURIComponent(handle)}`;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 25000);
    try {
      const res = await fetch(url, { headers: { ...UA, Accept: "text/html" }, signal: ctrl.signal });
      const html = await res.text();
      if (res.ok) {
        const posts = parseSyndication(html);
        if (posts && posts.length > 0) return { posts, source: `X syndication (${host})` };
      } else {
        await sleep(60000);
      }
    } catch {
      // Try the next host.
    } finally {
      clearTimeout(t);
    }
    await sleep(5000);
  }
  return { posts: null, source: null };
}

function totalsInWindow(posts, nowMs, windowMs) {
  const inWindow = posts.filter((p) => nowMs - p.createdTimestamp * 1000 <= windowMs);
  const sum = (key) =>
    inWindow.reduce((a, p) => a + (typeof p[key] === "number" ? p[key] : 0), 0);
  const counted = (key) => inWindow.filter((p) => typeof p[key] === "number").length;
  return {
    posts: inWindow.length,
    views: counted("views") ? sum("views") : null,
    engagement:
      counted("likes") + counted("replies") + counted("reposts") > 0
        ? sum("likes") + sum("replies") + sum("reposts")
        : null,
  };
}

// 7-day totals (spotlight + marquee) and 24-hour totals (dashboard "Today").
function totals7d(posts, nowMs) {
  return totalsInWindow(posts, nowMs, WEEK_MS);
}

function totals24h(posts, nowMs) {
  return totalsInWindow(posts, nowMs, DAY_MS);
}

async function main() {
  const args = process.argv.slice(2);
  const handlesArg = args.find((a) => a.startsWith("--handles="));
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();

  // Load the previous snapshot first: a failed Firestore read falls back
  // to its handles instead of wiping the file, and a failed X fetch keeps
  // its last-good numbers.
  let previous = { creators: [] };
  if (existsSync(OUT_PATH)) {
    try {
      previous = JSON.parse(await readFile(OUT_PATH, "utf8"));
    } catch {
      previous = { creators: [] };
    }
  }
  const prevByName = new Map(
    (previous.creators || []).map((c) => [String(c.username || "").toLowerCase(), c])
  );

  let creators;
  if (handlesArg) {
    creators = handlesArg
      .slice("--handles=".length)
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
      .map((username) => ({ username, displayName: username, reviewedAudienceSize: null }));
    console.log(`Test mode: tracking ${creators.length} handle(s): ${creators.map((c) => c.username).join(", ")}`);
  } else {
    const read = await fetchApprovedCreators();
    if (read.ok) {
      creators = read.creators;
      console.log(`Approved public creators in Firestore: ${creators.length}`);
    } else {
      // Firestore read failed: keep tracking the previous snapshot's
      // handles instead of wiping the file.
      const prevHandles = (previous.creators || [])
        .map((c) => String(c.username || "").toLowerCase())
        .filter(Boolean);
      creators = prevHandles.map((username) => ({
        username,
        displayName: username,
        reviewedAudienceSize: null,
      }));
      console.log(
        `Firestore profiles read failed; falling back to ${creators.length} handle(s) from the previous snapshot.`
      );
    }
  }


  const results = [];
  for (const creator of creators) {
    const key = creator.username.toLowerCase();
    const prev = prevByName.get(key) || null;
    try {
      const entry = {
        username: key,
        displayName: creator.displayName || prev?.displayName || key,
        followers: null,
        views7d: null,
        engagement7d: null,
        views24h: null,
        engagement24h: null,
        // The creator's current X avatar. The site shows this instead of
        // the Google photo stored on the profile — a creator's identity
        // here is their X account, so their X picture is the one that
        // shows, for every creator.
        avatarUrl: null,
        fetchedAt: nowIso,
        source: null,
      };

      const prof = await fetchProfile(key);
      const gotFreshProfile = !!prof.profile;
      if (prof.profile) {
        entry.followers = prof.profile.followers;
        entry.source = prof.source;
        if (prof.profile.avatarUrl) entry.avatarUrl = prof.profile.avatarUrl;
      } else if (prev && typeof prev.followers === "number") {
        entry.followers = prev.followers; // last good, never invent
        entry.source = prev.source || "last good";
      }
      // A failed X fetch keeps the last-good avatar instead of wiping it.
      if (!entry.avatarUrl && prev && typeof prev.avatarUrl === "string" && prev.avatarUrl) {
        entry.avatarUrl = prev.avatarUrl;
      }

      const postsRes = await fetchPosts(key);
      const gotFreshPosts = !!(postsRes.posts && postsRes.posts.length > 0);
      if (gotFreshPosts) {
        const t = totals7d(postsRes.posts, nowMs);
        entry.views7d = t.views;
        entry.engagement7d = t.engagement;
        const t24 = totals24h(postsRes.posts, nowMs);
        entry.views24h = t24.views;
        entry.engagement24h = t24.engagement;
      } else if (prev) {
        entry.views7d = typeof prev.views7d === "number" ? prev.views7d : null;
        entry.engagement7d = typeof prev.engagement7d === "number" ? prev.engagement7d : null;
        entry.views24h = typeof prev.views24h === "number" ? prev.views24h : null;
        entry.engagement24h = typeof prev.engagement24h === "number" ? prev.engagement24h : null;
      }

      // fetchedAt means "when these numbers were actually fetched". When
      // nothing fresh came back this run, keep the last successful fetch
      // time instead of stamping the numbers as fresh.
      if (!gotFreshProfile && !gotFreshPosts && prev && typeof prev.fetchedAt === "string" && prev.fetchedAt) {
        entry.fetchedAt = prev.fetchedAt;
      }

      results.push(entry);
      console.log(
        `${key}: followers=${entry.followers ?? "?"} views7d=${entry.views7d ?? "?"} engagement7d=${entry.engagement7d ?? "?"} views24h=${entry.views24h ?? "?"} engagement24h=${entry.engagement24h ?? "?"} avatar=${entry.avatarUrl ? "yes" : "no"} (${entry.source || "no source"})`
      );
    } catch (err) {
      // One creator failing must never stop the others or fail the run:
      // keep their last-good numbers (or nothing, if they have none).
      console.log(`${key}: FAILED (${err.message}) — keeping last-good values`);
      if (prev) {
        results.push({
          username: key,
          displayName: prev.displayName || key,
          followers: typeof prev.followers === "number" ? prev.followers : null,
          views7d: typeof prev.views7d === "number" ? prev.views7d : null,
          engagement7d: typeof prev.engagement7d === "number" ? prev.engagement7d : null,
          views24h: typeof prev.views24h === "number" ? prev.views24h : null,
          engagement24h: typeof prev.engagement24h === "number" ? prev.engagement24h : null,
          avatarUrl: typeof prev.avatarUrl === "string" ? prev.avatarUrl : null,
          fetchedAt: typeof prev.fetchedAt === "string" ? prev.fetchedAt : nowIso,
          source: prev.source || "last good",
        });
      } else {
        results.push({
          username: key,
          displayName: key,
          followers: null,
          views7d: null,
          engagement7d: null,
          views24h: null,
          engagement24h: null,
          avatarUrl: null,
          fetchedAt: nowIso,
          source: null,
        });
      }
    }
    await sleep(4000); // space requests out; bursts trigger rate limits
  }

  const withFollowers = results.filter((r) => typeof r.followers === "number");
  const withViews = results.filter((r) => typeof r.views7d === "number");
  const withEngagement = results.filter((r) => typeof r.engagement7d === "number");
  const totals = {
    totalFollowers: withFollowers.length
      ? withFollowers.reduce((a, r) => a + r.followers, 0)
      : null,
    weeklyViews: withViews.length ? withViews.reduce((a, r) => a + r.views7d, 0) : null,
    avgWeeklyEngagement: withEngagement.length
      ? Math.round(
          withEngagement.reduce((a, r) => a + r.engagement7d, 0) / withEngagement.length
        )
      : null,
  };

  const out = {
    updatedAt: nowIso,
    source: "x-tracked",
    note: "Free public X sources only. Missing values are null, never zero-filled.",
    totals,
    creators: results,
  };
  await mkdir(new URL("../public", import.meta.url).pathname, { recursive: true });
  await writeFile(OUT_PATH, JSON.stringify(out, null, 2) + "\n", "utf8");
  console.log(`Wrote ${OUT_PATH}`);
  console.log(`Totals: ${JSON.stringify(totals)}`);

  // Write the same numbers to Firestore (the live source the site reads
  // first) — fresh numbers reach the site with no commit and no deploy.
  // A failed Firestore write never fails the run: the JSON above is
  // still written and the site falls back to it.
  let fsWrite = { written: 0, failed: 0, skipped: 0, enabled: false };
  try {
    fsWrite = await writeCreatorStatsToFirestore(results);
  } catch (err) {
    console.log(`Firestore write error (JSON still written): ${err.message}`);
  }
  console.log(
    `Firestore creatorStats: written=${fsWrite.written} failed=${fsWrite.failed} skipped=${fsWrite.skipped} (enabled=${fsWrite.enabled})`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

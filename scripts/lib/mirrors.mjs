// X mirror adapter — AkatsukiLabs data sync (NEW design, Dec 2026).
//
// FxTwitter v2 is PRIMARY, VxTwitter is the FALLBACK. No timeline
// crawling: only (a) one user profile per creator and (b) one single
// tweet per campaign post. The old sync-creator-stats.mjs timeline code
// (profile statuses / syndication) is NOT reused here.
//
// Endpoints + field names verified 2026-12-07 against the live spec
// https://api.fxtwitter.com/2/openapi.json and live probes:
//
//   FxTwitter profile (GET https://api.fxtwitter.com/2/profile/{handle})
//     -> { code, message, user: { screen_name, name, avatar_url,
//        description, location, url, website: { url, display_url } | null,
//        protected, followers, following, statuses, likes, media_count,
//        joined, verification: { verified, type, verified_at,
//        identity_verified } } }
//     404 with reason "suspended" => suspended account. NOTE: there is NO
//     `created_at` on the Fx user object — the join date is `joined`.
//   FxTwitter status (GET https://api.fxtwitter.com/2/status/{id})
//     -> { code, status: { id, url, text, created_at, created_timestamp,
//        likes, reposts, quotes, replies, views, bookmarks,
//        author: { screen_name, ... } }, thread, author }
//   VxTwitter profile (GET https://api.vxtwitter.com/{handle}, flat)
//     -> { screen_name, name, followers_count, following_count,
//        tweet_count, protected, created_at, description, location,
//        profile_image_url, id }
//     Vx has NO verified/blue-check field and NO website field.
//   VxTwitter status (GET https://api.vxtwitter.com/{handle}/status/{id})
//     -> flat { tweetID, tweetURL, user_screen_name, likes, replies,
//        retweets, ... } — NOTE: Vx status has NO views/impressions
//        field at all, so a Vx fallback can never supply `views`; the
//        caller must keep the last good views value instead of 0/null.
//
// Paid fallback (twitterapi.io) is a STUB: DISABLED by default and NEVER
// called unless PAID_FALLBACK_ENABLED=true AND TWITTERAPI_IO_KEY is set.
// Hard cap: PAID_FALLBACK_MAX_CALLS per run (default 20). The key is
// never logged. Field names viewCount/likeCount/replyCount/retweetCount
// come from the re-scope spec; verify the endpoint shape against
// twitterapi.io docs before ever enabling it in production.

const UA = { "User-Agent": "akatsukilabs-sync/1.0 (free public mirrors)" };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const randomDelay = (minMs = 2000, maxMs = 5000) =>
  sleep(minMs + Math.random() * (maxMs - minMs));

async function fetchJson(url, timeoutMs = 25_000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: UA, signal: ctrl.signal });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    if (!res.ok) return { ok: false, status: res.status, json, body: text.slice(0, 300) };
    if (json === null) return { ok: false, status: res.status, json: null, body: "unparsable JSON" };
    return { ok: true, status: res.status, json };
  } catch (err) {
    return { ok: false, status: 0, body: String(err?.message || err).slice(0, 200) };
  } finally {
    clearTimeout(t);
  }
}

/** GET with up to `tries` attempts and exponential backoff (2s, 4s, 8s). */
async function fetchWithRetry(url, tries = 3, baseDelayMs = 2000) {
  let last = null;
  for (let i = 0; i < tries; i++) {
    last = await fetchJson(url);
    if (last.ok) return last;
    if (i < tries - 1) await sleep(baseDelayMs * 2 ** i);
  }
  return last;
}

// X avatar URLs carry a size suffix (_normal = 48px). Strip it for the
// full-size original — the site shows these photos large.
export function toFullSizeAvatar(url) {
  if (typeof url !== "string") return null;
  const clean = url.replace(/_(normal|bigger|mini|400x400)(\.[a-z]+)(\?.*)?$/i, "$2$3");
  return /^https?:\/\//.test(clean) ? clean : null;
}

function toIsoOrNull(s) {
  if (typeof s !== "string" || !s) return null;
  const d = new Date(s);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

/** Normalised profile — the single shape both mirrors feed into. */
export function parseFxProfile(json, handle) {
  const u = json && json.user;
  if (!u || typeof u !== "object") return null;
  if (typeof u.followers !== "number") return null;
  const verified =
    u.verification && typeof u.verification.verified === "boolean"
      ? u.verification.verified
      : null;
  return {
    handle: String(u.screen_name || handle).toLowerCase(),
    displayName: typeof u.name === "string" ? u.name : "",
    avatarUrl: toFullSizeAvatar(u.avatar_url),
    bio: typeof u.description === "string" ? u.description : "",
    location: typeof u.location === "string" ? u.location : "",
    website:
      u.website && typeof u.website.url === "string"
        ? u.website.url
        : "",
    followers: u.followers,
    following: typeof u.following === "number" ? u.following : 0,
    postsCount: typeof u.statuses === "number" ? u.statuses : 0,
    verified, // boolean when Fx knows, null when it does not
    joinedAt: toIsoOrNull(u.joined),
    protected: u.protected === true,
    status: u.protected === true ? "protected" : "active",
  };
}

export function parseVxProfile(json, handle) {
  if (!json || typeof json !== "object") return null;
  if (typeof json.followers_count !== "number") return null;
  return {
    handle: String(json.screen_name || handle).toLowerCase(),
    displayName: typeof json.name === "string" ? json.name : "",
    avatarUrl: toFullSizeAvatar(json.profile_image_url),
    bio: typeof json.description === "string" ? json.description : "",
    location: typeof json.location === "string" ? json.location : "",
    website: "", // Vx exposes no website field
    followers: json.followers_count,
    following: typeof json.following_count === "number" ? json.following_count : 0,
    postsCount: typeof json.tweet_count === "number" ? json.tweet_count : 0,
    verified: null, // Vx exposes no verified/blue-check field
    joinedAt: toIsoOrNull(json.created_at),
    protected: json.protected === true,
    status: json.protected === true ? "protected" : "active",
  };
}

async function fetchProfileFromMirror(handle, mirror) {
  if (mirror === "fxtwitter") {
    const res = await fetchWithRetry(
      `https://api.fxtwitter.com/2/profile/${encodeURIComponent(handle)}`
    );
    if (res.ok) {
      const p = parseFxProfile(res.json, handle);
      if (p) return { profile: p, source: "fxtwitter", suspended: false };
    }
    // Fx 404 with reason "suspended" is a real answer, not a retryable
    // failure — surface it so the caller can record status=suspended.
    if (res.status === 404 && res.json && res.json.reason === "suspended") {
      return { profile: null, source: "fxtwitter", suspended: true };
    }
    return { profile: null, source: "fxtwitter", suspended: false };
  }
  const res = await fetchWithRetry(`https://api.vxtwitter.com/${encodeURIComponent(handle)}`);
  if (res.ok) {
    const p = parseVxProfile(res.json, handle);
    if (p) return { profile: p, source: "vxtwitter", suspended: false };
  }
  return { profile: null, source: "vxtwitter", suspended: false };
}

/**
 * Fetch one profile: FxTwitter first (3 retries, exp backoff), then
 * VxTwitter (same). Returns { profile, source, suspended }.
 * profile is null only when BOTH mirrors failed (or the account is
 * suspended — then suspended=true and the caller records that status
 * instead of treating it as a transient failure).
 */
export async function fetchProfile(handle) {
  const fx = await fetchProfileFromMirror(handle, "fxtwitter");
  if (fx.profile) return fx;
  if (fx.suspended) return fx;
  await sleep(2000);
  return fetchProfileFromMirror(handle, "vxtwitter");
}

/**
 * Fetch BOTH mirrors (for the >20% follower-jump agreement check).
 * Returns { fx: profile|null, vx: profile|null }.
 */
export async function fetchProfileBoth(handle) {
  const fx = await fetchProfileFromMirror(handle, "fxtwitter");
  await sleep(2000);
  const vx = await fetchProfileFromMirror(handle, "vxtwitter");
  return { fx: fx.profile, vx: vx.profile };
}

// ---- Single tweet ----

export function parseFxStatus(json) {
  const s = json && json.status;
  if (!s || typeof s !== "object") return null;
  if (typeof s.id !== "string" && typeof s.id !== "number") return null;
  const author = s.author || {};
  return {
    tweetId: String(s.id),
    url: typeof s.url === "string" ? s.url : "",
    authorScreenName:
      typeof author.screen_name === "string" ? author.screen_name.toLowerCase() : "",
    views: typeof s.views === "number" ? s.views : null,
    likes: typeof s.likes === "number" ? s.likes : null,
    replies: typeof s.replies === "number" ? s.replies : null,
    reposts: typeof s.reposts === "number" ? s.reposts : null,
    createdAt: toIsoOrNull(s.created_at),
  };
}

/** Vx status: likes/replies/reposts only — views is ALWAYS null (no such field). */
export function parseVxStatus(json) {
  if (!json || typeof json !== "object") return null;
  if (typeof json.tweetID !== "string" && typeof json.tweetID !== "number") return null;
  return {
    tweetId: String(json.tweetID),
    url: typeof json.tweetURL === "string" ? json.tweetURL : "",
    authorScreenName:
      typeof json.user_screen_name === "string" ? json.user_screen_name.toLowerCase() : "",
    views: null, // Vx exposes no view/impression count — never 0, just unknown
    likes: typeof json.likes === "number" ? json.likes : null,
    replies: typeof json.replies === "number" ? json.replies : null,
    reposts: typeof json.retweets === "number" ? json.retweets : null,
    createdAt: toIsoOrNull(json.date),
  };
}

/**
 * Fetch one tweet's metrics: Fx first, Vx fallback (needs the author's
 * handle for its URL). Returns { metrics, source } or { metrics: null }.
 * `views` is null (not 0) whenever the source that answered has no view
 * count — the caller keeps the last good views value.
 */
export async function fetchTweet(tweetId, authorHandle = "") {
  const fx = await fetchWithRetry(`https://api.fxtwitter.com/2/status/${encodeURIComponent(tweetId)}`);
  if (fx.ok) {
    const m = parseFxStatus(fx.json);
    if (m) return { metrics: m, source: "fxtwitter" };
  }
  if (authorHandle) {
    await sleep(2000);
    const vx = await fetchWithRetry(
      `https://api.vxtwitter.com/${encodeURIComponent(authorHandle)}/status/${encodeURIComponent(tweetId)}`
    );
    if (vx.ok) {
      const m = parseVxStatus(vx.json);
      if (m) return { metrics: m, source: "vxtwitter" };
    }
  }
  return { metrics: null, source: null };
}

// ---- Paid fallback stub (twitterapi.io) — DISABLED by default ----

let paidCallsUsed = 0;

export function paidFallbackEnabled() {
  return (
    process.env.PAID_FALLBACK_ENABLED === "true" &&
    typeof process.env.TWITTERAPI_IO_KEY === "string" &&
    process.env.TWITTERAPI_IO_KEY.length > 0
  );
}

export function paidFallbackMaxCalls() {
  const n = Number(process.env.PAID_FALLBACK_MAX_CALLS || 20);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 20;
}

/**
 * STUB — single-tweet metrics via twitterapi.io. Never called unless
 * paidFallbackEnabled() is true AND the per-run cap is not exhausted.
 * Field names per the re-scope spec (viewCount/likeCount/replyCount/
 * retweetCount); the endpoint shape is assumed — verify against
 * twitterapi.io docs before enabling. The key is sent in a header and
 * NEVER logged (no URL, no body, no error text containing it).
 */
export async function fetchTweetPaid(tweetId) {
  if (!paidFallbackEnabled()) return { metrics: null, source: null, skipped: "disabled" };
  if (paidCallsUsed >= paidFallbackMaxCalls()) {
    return { metrics: null, source: null, skipped: "cap-reached" };
  }
  paidCallsUsed++;
  const key = process.env.TWITTERAPI_IO_KEY;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 25_000);
  try {
    const res = await fetch(
      `https://api.twitterapi.io/twitter/tweet/${encodeURIComponent(tweetId)}`,
      { headers: { "x-api-key": key, "User-Agent": UA["User-Agent"] }, signal: ctrl.signal }
    );
    if (!res.ok) return { metrics: null, source: null, skipped: `http-${res.status}` };
    const json = await res.json();
    const d = json?.data || json || {};
    const num = (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
    const views = num(d.viewCount ?? d.views ?? d.impressionCount);
    const likes = num(d.likeCount ?? d.likes ?? d.favoriteCount);
    const replies = num(d.replyCount ?? d.replies ?? d.reply_count);
    const reposts = num(d.retweetCount ?? d.reposts ?? d.retweet_count);
    if (views === null && likes === null && replies === null && reposts === null) {
      return { metrics: null, source: null, skipped: "no-counts" };
    }
    return {
      metrics: {
        tweetId: String(tweetId),
        url: typeof d.url === "string" ? d.url : "",
        authorScreenName:
          typeof d.author?.screen_name === "string" ? d.author.screen_name.toLowerCase() : "",
        views, likes, replies, reposts,
        createdAt: toIsoOrNull(d.created_at),
      },
      source: "twitterapi.io",
    };
  } catch {
    return { metrics: null, source: null, skipped: "error" };
  } finally {
    clearTimeout(t);
  }
}

export function paidCallsSummary() {
  return { used: paidCallsUsed, max: paidFallbackMaxCalls(), enabled: paidFallbackEnabled() };
}

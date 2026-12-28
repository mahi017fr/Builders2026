import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * GET /api/x-avatar?handle=<x username>
 *
 * Server-side X profile picture lookup using the same free X data
 * sources as the sync scripts (FxTwitter primary, VxTwitter fallback —
 * scripts/lib/mirrors.mjs). Returns the high-resolution avatar URL
 * (size suffix stripped, never "_normal"). Responses are CDN-cached
 * for a day, and the daily sync also stores the picture on the
 * creator doc, so this is the fill-in path for creators whose stored
 * picture is missing or stale — including newly approved creators.
 *
 * Response: { handle, avatarUrl: string | null, source }
 * Errors: 400 for a malformed handle; 502 when both mirrors fail
 * (avatarUrl is never a guessed or placeholder URL).
 */

const UA = { 'User-Agent': 'akatsukilabs-sync/1.0 (free public mirrors)' };

function toFullSizeAvatar(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const clean = url.replace(
    /_(normal|bigger|mini|400x400)(\.[a-z]+)(\?.*)?$/i,
    '$2$3'
  );
  return /^https?:\/\//.test(clean) ? clean : null;
}

async function fetchJson(url: string): Promise<any | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, { headers: UA, signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const handle = String(req.query.handle || '')
    .trim()
    .replace(/^@/, '')
    .toLowerCase();
  if (!/^[a-z0-9_]{1,15}$/.test(handle)) {
    return res.status(400).json({ error: 'Invalid X handle' });
  }

  const fx = await fetchJson(
    `https://api.fxtwitter.com/2/profile/${encodeURIComponent(handle)}`
  );
  const fxAvatar = toFullSizeAvatar(fx?.user?.avatar_url);
  if (fxAvatar || typeof fx?.user?.followers === 'number') {
    res.setHeader(
      'Cache-Control',
      'public, s-maxage=300, stale-while-revalidate=3600'
    );
    return res.status(200).json({
      handle,
      avatarUrl: fxAvatar,
      followers: typeof fx?.user?.followers === 'number' ? fx.user.followers : null,
      following: typeof fx?.user?.following === 'number' ? fx.user.following : null,
      postsCount: typeof fx?.user?.statuses === 'number' ? fx.user.statuses : null,
      joinedAt: typeof fx?.user?.joined === 'string' ? fx.user.joined : null,
      verified:
        typeof fx?.user?.verification?.verified === 'boolean'
          ? fx.user.verification.verified
          : null,
      source: 'fxtwitter',
    });
  }

  const vx = await fetchJson(
    `https://api.vxtwitter.com/${encodeURIComponent(handle)}`
  );
  const vxAvatar = toFullSizeAvatar(vx?.profile_image_url);
  if (vxAvatar || typeof vx?.followers_count === 'number') {
    res.setHeader(
      'Cache-Control',
      'public, s-maxage=300, stale-while-revalidate=3600'
    );
    return res.status(200).json({
      handle,
      avatarUrl: vxAvatar,
      followers: typeof vx?.followers_count === 'number' ? vx.followers_count : null,
      following: typeof vx?.following_count === 'number' ? vx.following_count : null,
      postsCount: typeof vx?.tweet_count === 'number' ? vx.tweet_count : null,
      joinedAt: typeof vx?.created_at === 'string' ? vx.created_at : null,
      // Vx has no verified field; carry Fx's answer when it gave one.
      verified:
        typeof fx?.user?.verification?.verified === 'boolean'
          ? fx.user.verification.verified
          : null,
      source: 'vxtwitter',
    });
  }

  // Both mirrors failed or the account has no picture: say so plainly
  // (short cache so a transient failure retries soon).
  res.setHeader('Cache-Control', 'public, s-maxage=300');
  return res.status(502).json({ handle, avatarUrl: null, source: null });
}

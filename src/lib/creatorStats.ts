import type { CreatorProfile } from '../types/builders';

/**
 * Stats for the Verified Creators spotlight.
 *
 * Source of truth is `public/creator-stats.json`, written every 24 hours by
 * the `creator-stats` GitHub workflow (scripts/sync-creator-stats.mjs), which
 * tracks every approved creator on X through the same free public mirrors as
 * the X profile tracker. When that file is missing or a metric has no real
 * number yet, we fall back to the admin-verified numbers stored on the
 * creator profiles themselves. A missing metric is shown as "—" — a number
 * is never invented.
 */
export interface CreatorStatsTotals {
  totalFollowers: number | null;
  weeklyViews: number | null;
  avgWeeklyEngagement: number | null;
}

export interface CreatorStats {
  source: 'x-tracked' | 'profiles';
  updatedAt: string | null;
  totals: CreatorStatsTotals;
}

export interface CreatorStatsFile {
  updatedAt?: string;
  source?: string;
  totals?: {
    totalFollowers?: number | null;
    weeklyViews?: number | null;
    avgWeeklyEngagement?: number | null;
  };
}

function asNumberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

export function parseCreatorStatsFile(data: unknown): CreatorStats | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as CreatorStatsFile;
  if (!d.totals || typeof d.totals !== 'object') return null;
  const totals: CreatorStatsTotals = {
    totalFollowers: asNumberOrNull(d.totals.totalFollowers),
    weeklyViews: asNumberOrNull(d.totals.weeklyViews),
    avgWeeklyEngagement: asNumberOrNull(d.totals.avgWeeklyEngagement),
  };
  if (
    totals.totalFollowers === null &&
    totals.weeklyViews === null &&
    totals.avgWeeklyEngagement === null
  ) {
    return null;
  }
  return {
    source: 'x-tracked',
    updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : null,
    totals,
  };
}

export async function fetchCreatorStats(): Promise<CreatorStats | null> {
  try {
    const res = await fetch('/creator-stats.json', { cache: 'no-cache' });
    if (!res.ok) return null;
    return parseCreatorStatsFile(await res.json());
  } catch {
    return null;
  }
}

/** Fallback from the admin-verified numbers on the creator profiles. */
export function computeProfileStats(creators: CreatorProfile[]): CreatorStats {
  const list = creators.filter((c) => c.verificationStatus === 'approved');
  const sum = (pick: (c: CreatorProfile) => number | undefined) =>
    list.reduce((acc, c) => acc + (pick(c) ?? 0), 0);
  const totalFollowers = sum((c) => c.reviewedAudienceSize);
  const weeklyViews = sum((c) => c.verifiedViews);
  const engagementSum = sum((c) => c.verifiedEngagement);
  // A 0 here means "not verified/tracked yet", not a real weekly zero —
  // these fields are cumulative verified totals, not 7-day numbers — so a
  // zero total is shown as missing ("—") rather than a misleading 0.
  return {
    source: 'profiles',
    updatedAt: null,
    totals: {
      totalFollowers: list.length > 0 && totalFollowers > 0 ? totalFollowers : null,
      weeklyViews: list.length > 0 && weeklyViews > 0 ? weeklyViews : null,
      avgWeeklyEngagement:
        list.length > 0 && engagementSum > 0
          ? Math.round(engagementSum / list.length)
          : null,
    },
  };
}

/**
 * X avatars, tracked daily by the creator-stats workflow.
 *
 * A creator's identity on BUILDERS is their X account — so everywhere a
 * creator photo shows, it must be their X profile picture, never the
 * Google photo they signed up with. The workflow writes each approved
 * creator's current X avatar into `public/creator-stats.json`
 * (scripts/sync-creator-stats.mjs), and the profile loaders below swap
 * it in over whatever `avatarUrl` is stored on the profile. The map is
 * fetched once per page load and cached; a slow or missing file simply
 * leaves the stored avatars in place.
 */
let xAvatarMapPromise: Promise<Record<string, string>> | null = null;

export function getXAvatarMap(): Promise<Record<string, string>> {
  if (!xAvatarMapPromise) {
    xAvatarMapPromise = (async () => {
      try {
        const res = await fetch('/creator-stats.json', { cache: 'no-cache' });
        if (!res.ok) return {};
        const data = (await res.json()) as {
          creators?: { username?: unknown; avatarUrl?: unknown }[];
        };
        const map: Record<string, string> = {};
        const list = Array.isArray(data?.creators) ? data.creators : [];
        for (const c of list) {
          const username =
            typeof c?.username === 'string' ? c.username.toLowerCase() : '';
          const avatarUrl =
            typeof c?.avatarUrl === 'string' ? c.avatarUrl : '';
          if (username && /^https?:\/\//.test(avatarUrl)) map[username] = avatarUrl;
        }
        return map;
      } catch {
        return {};
      }
    })();
  }
  return xAvatarMapPromise;
}

/** Per-creator tracked X numbers (followers, 7d + 24h views/engagement)
 * from `public/creator-stats.json`, written daily by the creator-stats
 * workflow. A newly approved creator appears here after the next sync
 * (or a manual run) — until then the card falls back to the
 * admin-verified numbers on the profile and omits the 7d line.
 * The 24h fields are null until the sync that writes them has run. */
export interface CreatorTrackedStats {
  followers: number | null;
  views7d: number | null;
  engagement7d: number | null;
  views24h: number | null;
  engagement24h: number | null;
}

let creatorTrackedMapPromise: Promise<Record<string, CreatorTrackedStats>> | null = null;

export function getCreatorTrackedMap(): Promise<
  Record<string, CreatorTrackedStats>
> {
  if (!creatorTrackedMapPromise) {
    creatorTrackedMapPromise = (async () => {
      try {
        const res = await fetch('/creator-stats.json', { cache: 'no-cache' });
        if (!res.ok) return {};
        const data = (await res.json()) as {
          creators?: {
            username?: unknown;
            followers?: unknown;
            views7d?: unknown;
            engagement7d?: unknown;
            views24h?: unknown;
            engagement24h?: unknown;
          }[];
        };
        const map: Record<string, CreatorTrackedStats> = {};
        const list = Array.isArray(data?.creators) ? data.creators : [];
        for (const c of list) {
          const username =
            typeof c?.username === 'string' ? c.username.toLowerCase() : '';
          if (!username) continue;
          map[username] = {
            followers: asNumberOrNull(c?.followers),
            views7d: asNumberOrNull(c?.views7d),
            engagement7d: asNumberOrNull(c?.engagement7d),
            views24h: asNumberOrNull(c?.views24h),
            engagement24h: asNumberOrNull(c?.engagement24h),
          };
        }
        return map;
      } catch {
        return {};
      }
    })();
  }
  return creatorTrackedMapPromise;
}

/** The X avatar for one creator, or undefined when it is not tracked yet. */
export function xAvatarFor(
  creator: { username?: string },
  avatars: Record<string, string>,
): string | undefined {
  const key = (creator.username || '').toLowerCase();
  return (key && avatars[key]) || undefined;
}

/**
 * The X profile picture for a handle, derived from the username alone —
 * no sync, no manual step, no waiting. unavatar.io resolves the handle
 * to the creator's current X avatar on every image load. This is the
 * automatic fallback: the moment a creator is approved (or applies),
 * their picture comes from their username/X login by itself.
 */
export function unavatarUrl(username: string): string {
  const handle = (username || '').trim().replace(/^@/, '').toLowerCase();
  return handle ? `https://unavatar.io/twitter/${handle}` : '';
}

/** True when a stored avatar URL is a Google/Gmail photo — never shown. */
export function isGooglePhotoUrl(url: string | undefined): boolean {
  return typeof url === 'string' && url.includes('googleusercontent.com');
}

/**
 * Best-effort: give every loaded profile its X avatar, automatically.
 * Priority per profile:
 *   1. the tracked X avatar from creator-stats.json (direct pbs URL,
 *      refreshed daily by the sync workflow), then
 *   2. the X picture derived from the username alone (unavatar) — used
 *      when the creator is new and the sync has not reached them yet,
 *      or when the stored photo is a Google picture (never shown).
 * Profiles with a real stored photo that is not a Google picture keep
 * it (samples keep their portraits). Never blocks the profile load for
 * long — if the stats file does not answer within a few seconds, the
 * username-derived avatars still apply.
 */
export async function applyXAvatars<
  T extends { username?: string; avatarUrl?: string },
>(profiles: T[]): Promise<T[]> {
  if (profiles.length === 0) return profiles;
  const map = await Promise.race([
    getXAvatarMap(),
    new Promise<Record<string, string>>((resolve) =>
      setTimeout(() => resolve({}), 4000),
    ),
  ]).catch(() => ({} as Record<string, string>));
  for (const p of profiles) {
    const x = xAvatarFor(p, map);
    if (x) {
      p.avatarUrl = x;
      continue;
    }
    // No tracked avatar yet — derive it from the username alone so the
    // picture appears the moment the creator exists, with no sync run
    // and no manual step. Also replaces any stored Google photo.
    const handle = (p.username || '').trim().replace(/^@/, '').toLowerCase();
    if (!handle) continue;
    const stored = p.avatarUrl || '';
    if (!stored || isGooglePhotoUrl(stored)) {
      p.avatarUrl = unavatarUrl(handle);
    }
  }
  return profiles;
}

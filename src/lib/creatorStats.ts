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

/** The X avatar for one creator, or undefined when it is not tracked yet. */
export function xAvatarFor(
  creator: { username?: string },
  avatars: Record<string, string>,
): string | undefined {
  const key = (creator.username || '').toLowerCase();
  return (key && avatars[key]) || undefined;
}

/**
 * Best-effort: replace each loaded profile's `avatarUrl` with its
 * tracked X avatar when one exists. Profiles without a tracked avatar
 * (samples, creators the sync has not reached yet) keep their stored
 * photo. Never blocks the profile load for long — if the stats file
 * does not answer within a few seconds, the stored avatars stand.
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
  if (Object.keys(map).length === 0) return profiles;
  for (const p of profiles) {
    const x = xAvatarFor(p, map);
    if (x) p.avatarUrl = x;
  }
  return profiles;
}

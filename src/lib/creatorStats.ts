import { collection, getDocs } from 'firebase/firestore';
import { db } from './firebase';
import type { CreatorProfile } from '../types/builders';

/**
 * Stats for the Verified Creators spotlight.
 *
 * Live source is the `creatorStats` collection in Firestore (one doc per
 * username), written every 3 hours by the `creator-stats` GitHub workflow
 * (scripts/sync-creator-stats.mjs), which tracks every approved creator
 * on X through the same free public mirrors as the X profile tracker.
 * When Firestore is unavailable or the collection is empty, the site
 * falls back to `public/creator-stats.json` (the same workflow keeps
 * that file as a backup). When that file is missing or a metric has no
 * real number yet, we fall back to the admin-verified numbers stored on
 * the creator profiles themselves. A missing metric is shown as "—" —
 * a number is never invented, and a failed read never shows an error.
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

/** Per-creator tracked X numbers (followers, 7d + 24h views/engagement). */
export interface CreatorTrackedStats {
  followers: number | null;
  views7d: number | null;
  engagement7d: number | null;
  views24h: number | null;
  engagement24h: number | null;
}

interface FirestoreTracked {
  tracked: Record<string, CreatorTrackedStats>;
  avatars: Record<string, string>;
  updatedAt: string | null;
}

/**
 * The live source: the `creatorStats` Firestore collection, written every
 * 3 hours by the sync workflow. Read once per page load and shared by the
 * tracked map, the avatar map and the totals below. Returns null when
 * Firestore is unavailable, the collection is empty, or the public-read
 * rules have not been published yet — every caller then falls back to
 * the JSON snapshot. Never throws, and never waits more than ~5s: a slow
 * Firestore must not block the page.
 */
let firestoreTrackedPromise: Promise<FirestoreTracked | null> | null = null;

function getFirestoreTracked(): Promise<FirestoreTracked | null> {
  if (!firestoreTrackedPromise) {
    firestoreTrackedPromise = (async () => {
      try {
        const snap = await Promise.race([
          getDocs(collection(db, 'creatorStats')),
          new Promise<never>((_resolve, reject) =>
            setTimeout(() => reject(new Error('creatorStats read timeout')), 5000),
          ),
        ]);
        const tracked: Record<string, CreatorTrackedStats> = {};
        const avatars: Record<string, string> = {};
        let updatedAt: string | null = null;
        for (const d of snap.docs) {
          const data = d.data() as {
            username?: unknown;
            followers?: unknown;
            views7d?: unknown;
            engagement7d?: unknown;
            views24h?: unknown;
            engagement24h?: unknown;
            avatarUrl?: unknown;
            fetchedAt?: unknown;
          };
          const username =
            (typeof data?.username === 'string' ? data.username : d.id).toLowerCase();
          if (!username) continue;
          tracked[username] = {
            followers: asNumberOrNull(data?.followers),
            views7d: asNumberOrNull(data?.views7d),
            engagement7d: asNumberOrNull(data?.engagement7d),
            views24h: asNumberOrNull(data?.views24h),
            engagement24h: asNumberOrNull(data?.engagement24h),
          };
          const avatarUrl = typeof data?.avatarUrl === 'string' ? data.avatarUrl : '';
          if (/^https?:\/\//.test(avatarUrl)) avatars[username] = avatarUrl;
          // fetchedAt is a Firestore Timestamp on the doc; keep the
          // newest one as the "last updated" marker.
          const fetchedAt = data?.fetchedAt as { toDate?: unknown } | string | undefined;
          let fetchedIso: string | null = null;
          if (fetchedAt && typeof fetchedAt === 'object' && typeof fetchedAt.toDate === 'function') {
            try {
              fetchedIso = (fetchedAt.toDate as () => Date)().toISOString();
            } catch {
              fetchedIso = null;
            }
          } else if (typeof fetchedAt === 'string') {
            fetchedIso = fetchedAt;
          }
          if (fetchedIso && (!updatedAt || fetchedIso > updatedAt)) updatedAt = fetchedIso;
        }
        if (Object.keys(tracked).length === 0) return null;
        return { tracked, avatars, updatedAt };
      } catch {
        return null;
      }
    })();
  }
  return firestoreTrackedPromise;
}

/** Totals (spotlight stats row) computed from a per-creator tracked map. */
function totalsFromTracked(
  tracked: Record<string, CreatorTrackedStats>,
): CreatorStatsTotals | null {
  const names = Object.keys(tracked);
  if (names.length === 0) return null;
  const pick = (key: keyof CreatorTrackedStats): number[] =>
    names
      .map((n) => tracked[n][key])
      .filter((v): v is number => typeof v === 'number');
  const followers = pick('followers');
  const views = pick('views7d');
  const engagement = pick('engagement7d');
  const totals: CreatorStatsTotals = {
    totalFollowers: followers.length ? followers.reduce((a, b) => a + b, 0) : null,
    weeklyViews: views.length ? views.reduce((a, b) => a + b, 0) : null,
    avgWeeklyEngagement: engagement.length
      ? Math.round(engagement.reduce((a, b) => a + b, 0) / engagement.length)
      : null,
  };
  if (
    totals.totalFollowers === null &&
    totals.weeklyViews === null &&
    totals.avgWeeklyEngagement === null
  ) {
    return null;
  }
  return totals;
}

export async function fetchCreatorStats(): Promise<CreatorStats | null> {
  // Live source first: totals from the Firestore-backed tracked map.
  const fromFirestore = await getFirestoreTracked();
  if (fromFirestore) {
    const totals = totalsFromTracked(fromFirestore.tracked);
    if (totals) {
      return { source: 'x-tracked', updatedAt: fromFirestore.updatedAt, totals };
    }
  }
  // Fallback: the JSON snapshot's totals.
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
      // Live source first: avatars from the Firestore creatorStats docs.
      const fromFirestore = await getFirestoreTracked();
      if (fromFirestore) return fromFirestore.avatars;
      // Fallback: the JSON snapshot.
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

let creatorTrackedMapPromise: Promise<Record<string, CreatorTrackedStats>> | null = null;

export function getCreatorTrackedMap(): Promise<
  Record<string, CreatorTrackedStats>
> {
  if (!creatorTrackedMapPromise) {
    creatorTrackedMapPromise = (async () => {
      // Live source first: the Firestore `creatorStats` collection.
      const fromFirestore = await getFirestoreTracked();
      if (fromFirestore) return fromFirestore.tracked;
      // Fallback: the JSON snapshot.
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
 *   1. the tracked X avatar from the Firestore `creatorStats` docs
 *      (direct pbs URL, refreshed every 3h by the sync workflow) or,
 *      when Firestore is unavailable, from creator-stats.json, then
 *   2. the X picture derived from the username alone (unavatar) — used
 *      when the creator is new and the sync has not reached them yet,
 *      or when the stored photo is a Google picture (never shown).
 * Profiles with a real stored photo that is not a Google picture keep
 * it (samples keep their portraits). Never blocks the profile load for
 * long — if the stats source does not answer within a few seconds, the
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

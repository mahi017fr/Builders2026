// Reader lib for the NEW creator data model (Dec 2026 re-scope).
//
// Collections (written by scripts/sync-profiles.mjs, seed-creators.mjs,
// sync-campaign-posts.mjs, compute-site-stats.mjs — server-side only):
//   creators/{uid}                       — X profile snapshot (last good)
//   creators/{uid}/snapshots/{YYYY-MM-DD} — daily followers/following/posts
//   campaignPosts/{id}                   — one tracked tweet per campaign post
//   campaignPosts/{id}/metricsHistory/{YYYY-MM-DD}
//   manualCreatorMetrics/{uid}           — manually checked 7-day X totals
//   manualCreatorMetrics/{uid}/history/{YYYY-MM-DD}
//   manualSiteMetrics/global             — manually uploaded site 7-day total
//   manualSiteMetrics/global/history/{YYYY-MM-DD}
//   siteStats/global                     — totals computed from stored data
//
// Rules for every function here: never throw (return null / [] on any
// failure, including a slow Firestore — reads time out after ~5s), and
// never invent a number: a missing metric is null, growth is null until
// enough snapshot history exists. This file deliberately does NOT import
// anything from the old src/lib/creatorStats.ts (creatorStats collection
// + views7d/engagement7d fields are retired).

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { db } from './firebase';

// ---- Types ----

export type CreatorProfileStatus = 'active' | 'protected' | 'suspended';

export interface CreatorProfileData {
  followers: number | null;
  following: number | null;
  postsCount: number | null;
  /** Blue-check / verified on X. null when the answering mirror did not know. */
  verified: boolean | null;
  /** ISO date string, or null when unknown. */
  joinedAt: string | null;
  displayName: string;
  avatarUrl: string;
  bio: string;
  location: string;
  website: string;
  status: CreatorProfileStatus;
}

export interface CreatorDoc {
  uid: string;
  xHandle: string;
  profile: CreatorProfileData;
  /** ISO timestamp of the last successful fetch, or null. */
  lastGoodAt: string | null;
  /** ISO timestamp of the last fetch attempt, or null. */
  lastAttemptAt: string | null;
  source: string;
}

export interface CreatorSnapshot {
  date: string; // YYYY-MM-DD (doc id)
  followers: number | null;
  following: number | null;
  postsCount: number | null;
  fetchedAt: string | null;
  source: string;
}

export type CampaignPostStatus = 'submitted' | 'tracking' | 'approved' | 'rejected';

export interface CampaignPostMetrics {
  views: number | null;
  likes: number | null;
  replies: number | null;
  reposts: number | null;
  fetchedAt: string | null;
  source: string;
}

export interface CampaignPost {
  id: string;
  campaignId: string;
  creatorUid: string;
  tweetId: string;
  url: string;
  status: CampaignPostStatus;
  metrics: CampaignPostMetrics | null;
}

export interface ManualCreatorMetrics {
  uid: string;
  xHandle: string;
  views7d: number;
  likes7d: number;
  replies7d: number;
  reposts7d: number;
  engagement7d: number;
  postsChecked: number;
  postIds: string[];
  checkedAt: string | null;
  checkedBy: string;
  source: string;
  notes: string;
}

export interface ManualSiteMetrics {
  views7d: number;
  likes7d: number;
  replies7d: number;
  reposts7d: number;
  engagement7d: number;
  postsChecked: number;
  creatorsCount: number;
  checkedAt: string | null;
  checkedBy: string;
  source: string;
  notes: string;
}

export interface ManualMetricsTotals {
  views7d: number;
  engagement7d: number;
  averageEngagement7d: number;
  checkedAt: string;
  completeCount: number;
  totalCount: number;
}

export interface SiteStats {
  verifiedCreators: number;
  combinedFollowers: number;
  trackedCampaignPosts: number;
  totalCampaignPostViews: number;
  totalUsdcPaid: number;
  updatedAt: string | null;
}

// ---- Small guards ----

function asNonNegativeInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function asIsoString(value: unknown): string | null {
  if (typeof value === 'string' && value) return value;
  if (value && typeof value === 'object' && typeof (value as { toDate?: unknown }).toDate === 'function') {
    try {
      return ((value as { toDate: () => Date }).toDate)().toISOString();
    } catch {
      return null;
    }
  }
  return null;
}

/** Never let a slow Firestore block the page: ~5s, then give up quietly. */
async function withTimeout<T>(promise: Promise<T>, ms = 5000): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_resolve, reject) =>
      setTimeout(() => reject(new Error('creatorData read timeout')), ms),
    ),
  ]);
}

// ---- Parsers (missing/invalid fields become null — never 0, never guessed) ----

function parseCreatorProfile(data: Record<string, unknown>): CreatorProfileData {
  const p = (data?.profile ?? {}) as Record<string, unknown>;
  const statusRaw = asString(p.status);
  const status: CreatorProfileStatus =
    statusRaw === 'protected' || statusRaw === 'suspended' ? statusRaw : 'active';
  return {
    followers: asNonNegativeInt(p.followers),
    following: asNonNegativeInt(p.following),
    postsCount: asNonNegativeInt(p.postsCount),
    verified: typeof p.verified === 'boolean' ? p.verified : null,
    joinedAt: asIsoString(p.joinedAt),
    displayName: asString(p.displayName),
    avatarUrl: asString(p.avatarUrl),
    bio: asString(p.bio),
    location: asString(p.location),
    website: asString(p.website),
    status,
  };
}

function parseCreatorDoc(id: string, data: Record<string, unknown>): CreatorDoc {
  return {
    uid: id,
    xHandle: asString(data.xHandle).toLowerCase(),
    profile: parseCreatorProfile(data),
    lastGoodAt: asIsoString(data.lastGoodAt),
    lastAttemptAt: asIsoString(data.lastAttemptAt),
    source: asString(data.source),
  };
}

function parseMetrics(data: Record<string, unknown> | null | undefined): CampaignPostMetrics | null {
  if (!data || typeof data !== 'object') return null;
  const hasAny =
    data.views !== undefined ||
    data.likes !== undefined ||
    data.replies !== undefined ||
    data.reposts !== undefined;
  if (!hasAny && !data.fetchedAt && !data.source) return null;
  return {
    views: asNonNegativeInt(data.views),
    likes: asNonNegativeInt(data.likes),
    replies: asNonNegativeInt(data.replies),
    reposts: asNonNegativeInt(data.reposts),
    fetchedAt: asIsoString(data.fetchedAt),
    source: asString(data.source),
  };
}

function parseManualCreatorMetrics(
  id: string,
  data: Record<string, unknown>,
): ManualCreatorMetrics | null {
  const views7d = asNonNegativeInt(data.views7d);
  const likes7d = asNonNegativeInt(data.likes7d);
  const replies7d = asNonNegativeInt(data.replies7d);
  const reposts7d = asNonNegativeInt(data.reposts7d);
  const postsChecked = asNonNegativeInt(data.postsChecked);
  if (
    views7d === null ||
    likes7d === null ||
    replies7d === null ||
    reposts7d === null ||
    postsChecked === null
  ) {
    return null;
  }
  const postIds = Array.isArray(data.postIds)
    ? data.postIds.filter((value): value is string => typeof value === 'string')
    : [];
  return {
    uid: id,
    xHandle: asString(data.xHandle).toLowerCase(),
    views7d,
    likes7d,
    replies7d,
    reposts7d,
    engagement7d: likes7d + replies7d + reposts7d,
    postsChecked,
    postIds,
    checkedAt: asIsoString(data.checkedAt),
    checkedBy: asString(data.checkedBy),
    source: asString(data.source),
    notes: asString(data.notes),
  };
}

function parseManualSiteMetrics(
  data: Record<string, unknown>,
): ManualSiteMetrics | null {
  const views7d = asNonNegativeInt(data.views7d);
  const likes7d = asNonNegativeInt(data.likes7d);
  const replies7d = asNonNegativeInt(data.replies7d);
  const reposts7d = asNonNegativeInt(data.reposts7d);
  const postsChecked = asNonNegativeInt(data.postsChecked);
  const creatorsCount = asNonNegativeInt(data.creatorsCount);
  if (
    views7d === null ||
    likes7d === null ||
    replies7d === null ||
    reposts7d === null ||
    postsChecked === null ||
    creatorsCount === null ||
    creatorsCount === 0
  ) {
    return null;
  }
  return {
    views7d,
    likes7d,
    replies7d,
    reposts7d,
    engagement7d: likes7d + replies7d + reposts7d,
    postsChecked,
    creatorsCount,
    checkedAt: asIsoString(data.checkedAt),
    checkedBy: asString(data.checkedBy),
    source: asString(data.source),
    notes: asString(data.notes),
  };
}

// ---- Readers (never throw) ----

/** All creator docs (one per verified creator). Returns [] on failure. */
export async function getCreators(): Promise<CreatorDoc[]> {
  try {
    const snap = await withTimeout(getDocs(collection(db, 'creators')));
    return snap.docs.map((d) => parseCreatorDoc(d.id, d.data() as Record<string, unknown>));
  } catch {
    return [];
  }
}

/** One creator doc, or null when missing / unreadable. */
export async function getCreator(uid: string): Promise<CreatorDoc | null> {
  if (!uid) return null;
  try {
    const snap = await withTimeout(getDoc(doc(db, 'creators', uid)));
    if (!snap.exists()) return null;
    return parseCreatorDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

/**
 * Daily snapshots for one creator, newest first, up to `days` entries.
 * Doc ids are YYYY-MM-DD so ordering by id is chronological.
 */
export async function getCreatorSnapshots(uid: string, days = 30): Promise<CreatorSnapshot[]> {
  if (!uid) return [];
  try {
    const snap = await withTimeout(
      getDocs(
        query(
          collection(db, 'creators', uid, 'snapshots'),
          orderBy('__name__', 'desc'),
          limit(Math.max(1, Math.min(90, days))),
        ),
      ),
    );
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        date: d.id,
        followers: asNonNegativeInt(data.followers),
        following: asNonNegativeInt(data.following),
        postsCount: asNonNegativeInt(data.postsCount),
        fetchedAt: asIsoString(data.fetchedAt),
        source: asString(data.source),
      };
    });
  } catch {
    return [];
  }
}

/** Campaign posts, optionally filtered by campaign, creator and/or status. */
export async function getCampaignPosts(filter?: {
  campaignId?: string;
  creatorUid?: string;
  status?: CampaignPostStatus | CampaignPostStatus[];
}): Promise<CampaignPost[]> {
  try {
    const constraints: Parameters<typeof query>[1][] = [];
    if (filter?.campaignId) constraints.push(where('campaignId', '==', filter.campaignId));
    if (filter?.creatorUid) constraints.push(where('creatorUid', '==', filter.creatorUid));
    if (filter?.status) {
      const statuses = Array.isArray(filter.status) ? filter.status : [filter.status];
      if (statuses.length === 1) constraints.push(where('status', '==', statuses[0]));
      else if (statuses.length > 1) constraints.push(where('status', 'in', statuses));
    }
    const snap = await withTimeout(
      getDocs(query(collection(db, 'campaignPosts'), ...constraints)),
    );
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        campaignId: asString(data.campaignId),
        creatorUid: asString(data.creatorUid),
        tweetId: asString(data.tweetId),
        url: asString(data.url),
        status: (['submitted', 'tracking', 'approved', 'rejected'] as const).includes(
          data.status as CampaignPostStatus,
        )
          ? (data.status as CampaignPostStatus)
          : 'submitted',
        metrics: parseMetrics(data.metrics as Record<string, unknown> | null),
      };
    });
  } catch {
    return [];
  }
}

/** Daily metric history for one campaign post, newest first. */
export async function getCampaignPostMetricsHistory(
  postId: string,
  days = 30,
): Promise<(CampaignPostMetrics & { date: string })[]> {
  if (!postId) return [];
  try {
    const snap = await withTimeout(
      getDocs(
        query(
          collection(db, 'campaignPosts', postId, 'metricsHistory'),
          orderBy('__name__', 'desc'),
          limit(Math.max(1, Math.min(90, days))),
        ),
      ),
    );
    return snap.docs
      .map((d) => {
        const m = parseMetrics(d.data() as Record<string, unknown>);
        return m ? { ...m, date: d.id } : null;
      })
      .filter((m): m is CampaignPostMetrics & { date: string } => m !== null);
  } catch {
    return [];
  }
}

/** Latest manually checked 7-day metrics for every creator. */
export async function getManualCreatorMetrics(): Promise<ManualCreatorMetrics[]> {
  try {
    const snap = await withTimeout(getDocs(collection(db, 'manualCreatorMetrics')));
    return snap.docs
      .map((d) => parseManualCreatorMetrics(d.id, d.data() as Record<string, unknown>))
      .filter((metrics): metrics is ManualCreatorMetrics => metrics !== null);
  } catch {
    return [];
  }
}

/** Latest manually checked 7-day metrics for one creator. */
export async function getManualCreatorMetric(
  uid: string,
): Promise<ManualCreatorMetrics | null> {
  if (!uid) return null;
  try {
    const snap = await withTimeout(getDoc(doc(db, 'manualCreatorMetrics', uid)));
    if (!snap.exists()) return null;
    return parseManualCreatorMetrics(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

/** Latest manually uploaded site-wide 7-day total, or null. */
export async function getManualSiteMetrics(): Promise<ManualSiteMetrics | null> {
  try {
    const snap = await withTimeout(getDoc(doc(db, 'manualSiteMetrics', 'global')));
    if (!snap.exists()) return null;
    return parseManualSiteMetrics(snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

/** Manual metrics are current for 36 hours, allowing one daily cycle plus slack. */
export function isFreshManualMetrics(
  metrics: ManualCreatorMetrics | ManualSiteMetrics | null | undefined,
  now = Date.now(),
): boolean {
  if (!metrics?.checkedAt) return false;
  const checkedAt = Date.parse(metrics.checkedAt);
  return Number.isFinite(checkedAt) && now - checkedAt <= 36 * 60 * 60 * 1000;
}

/**
 * Site totals are returned only when every approved creator has fresh
 * manual metrics. Partial totals are never shown as complete totals.
 */
export function manualMetricsTotals(
  metrics: ManualCreatorMetrics[],
  approvedUids: string[],
  now = Date.now(),
): ManualMetricsTotals | null {
  const uniqueApprovedUids = [...new Set(approvedUids.filter(Boolean))];
  if (uniqueApprovedUids.length === 0) return null;
  const byUid = new Map(metrics.map((item) => [item.uid, item]));
  const complete = uniqueApprovedUids.map((uid) => byUid.get(uid));
  if (complete.some((item) => !isFreshManualMetrics(item, now))) return null;
  const rows = complete as ManualCreatorMetrics[];
  const views7d = rows.reduce((sum, item) => sum + item.views7d, 0);
  const engagement7d = rows.reduce((sum, item) => sum + item.engagement7d, 0);
  const checkedAt = rows
    .map((item) => item.checkedAt as string)
    .sort()[0];
  return {
    views7d,
    engagement7d,
    averageEngagement7d: Math.round(engagement7d / rows.length),
    checkedAt,
    completeCount: rows.length,
    totalCount: uniqueApprovedUids.length,
  };
}

/** Convert a fresh manually uploaded site total to homepage totals. */
export function manualSiteMetricsTotals(
  metrics: ManualSiteMetrics | null | undefined,
  now = Date.now(),
): ManualMetricsTotals | null {
  if (!metrics || !metrics.checkedAt || !isFreshManualMetrics(metrics, now)) {
    return null;
  }
  return {
    views7d: metrics.views7d,
    engagement7d: metrics.engagement7d,
    averageEngagement7d: Math.round(metrics.engagement7d / metrics.creatorsCount),
    checkedAt: metrics.checkedAt,
    completeCount: metrics.creatorsCount,
    totalCount: metrics.creatorsCount,
  };
}

/**
 * Prefer the newer fresh source: a direct site-total upload or the
 * complete derived total from every approved creator. This prevents an
 * older site upload masking a newer daily creator check (and vice versa).
 */
export function resolveManualMetricsTotals(
  siteMetrics: ManualSiteMetrics | null | undefined,
  creatorMetrics: ManualCreatorMetrics[],
  approvedUids: string[],
  now = Date.now(),
): ManualMetricsTotals | null {
  const siteTotals = manualSiteMetricsTotals(siteMetrics, now);
  const creatorTotals = manualMetricsTotals(creatorMetrics, approvedUids, now);
  if (!siteTotals) return creatorTotals;
  if (!creatorTotals) return siteTotals;
  return Date.parse(siteTotals.checkedAt) >= Date.parse(creatorTotals.checkedAt)
    ? siteTotals
    : creatorTotals;
}

/** siteStats/global, or null when missing / unreadable. */
export async function getSiteStats(): Promise<SiteStats | null> {
  try {
    const snap = await withTimeout(getDoc(doc(db, 'siteStats', 'global')));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
    return {
      verifiedCreators: num(data.verifiedCreators),
      combinedFollowers: num(data.combinedFollowers),
      trackedCampaignPosts: num(data.trackedCampaignPosts),
      totalCampaignPostViews: num(data.totalCampaignPostViews),
      totalUsdcPaid: num(data.totalUsdcPaid),
      updatedAt: asIsoString(data.updatedAt),
    };
  } catch {
    return null;
  }
}

// ---- Derived helpers (pure; null until enough history exists) ----

export interface FollowerGrowth {
  absolute: number;
  percent: number | null; // null when the starting value was 0
}

function daysBetween(aDate: string, bDate: string): number {
  const a = Date.parse(`${aDate}T00:00:00Z`);
  const b = Date.parse(`${bDate}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((a - b) / (24 * 3600 * 1000));
}

/**
 * Follower growth over the last `days` days from snapshots (newest first).
 * Returns null until the snapshots span at least `days` days with real
 * follower numbers at both ends — no growth is ever guessed from a
 * single day of history.
 */
export function followerGrowth(
  snapshots: CreatorSnapshot[],
  days = 7,
): FollowerGrowth | null {
  if (!snapshots || snapshots.length < 2) return null;
  const newest = snapshots[0];
  if (newest.followers === null) return null;
  const oldest = snapshots
    .filter((s) => s.followers !== null && daysBetween(newest.date, s.date) >= days)
    .pop();
  if (!oldest || oldest.followers === null) return null;
  const absolute = newest.followers - oldest.followers;
  return {
    absolute,
    percent: oldest.followers > 0 ? (absolute / oldest.followers) * 100 : null,
  };
}

export function followerGrowth7d(snapshots: CreatorSnapshot[]): FollowerGrowth | null {
  return followerGrowth(snapshots, 7);
}

export function followerGrowth30d(snapshots: CreatorSnapshot[]): FollowerGrowth | null {
  return followerGrowth(snapshots, 30);
}

/**
 * New posts in the last 7 days = postsCount now minus postsCount ~7 days
 * ago. Null until 7 days of snapshot history exists (a creator who just
 * joined has no 7-day baseline — "—", not 0).
 */
export function postsInLast7Days(snapshots: CreatorSnapshot[]): number | null {
  if (!snapshots || snapshots.length < 2) return null;
  const newest = snapshots[0];
  if (newest.postsCount === null) return null;
  const oldest = snapshots
    .filter((s) => s.postsCount !== null && daysBetween(newest.date, s.date) >= 7)
    .pop();
  if (!oldest || oldest.postsCount === null) return null;
  const diff = newest.postsCount - oldest.postsCount;
  return diff >= 0 ? diff : null;
}

/** Follower counts oldest → newest for a sparkline (up to 30 points). */
export function followerSparkline30d(snapshots: CreatorSnapshot[]): number[] {
  if (!snapshots || snapshots.length === 0) return [];
  return snapshots
    .filter((s) => s.followers !== null)
    .map((s) => s.followers as number)
    .reverse()
    .slice(-30);
}

export interface FastestGrowingEntry {
  uid: string;
  xHandle: string;
  growth: FollowerGrowth;
}

/**
 * Rank creators by follower growth over `days` days. Callers pass the
 * snapshots they already loaded (one getCreatorSnapshots per creator);
 * creators without enough history are left out, never ranked on a guess.
 */
export function fastestGrowing(
  creators: CreatorDoc[],
  snapshotsByUid: Record<string, CreatorSnapshot[]>,
  days = 7,
): FastestGrowingEntry[] {
  const out: FastestGrowingEntry[] = [];
  for (const c of creators) {
    const growth = followerGrowth(snapshotsByUid[c.uid] || [], days);
    if (!growth) continue;
    out.push({ uid: c.uid, xHandle: c.xHandle, growth });
  }
  return out.sort((a, b) => {
    const pa = a.growth.percent ?? (a.growth.absolute > 0 ? Infinity : -Infinity);
    const pb = b.growth.percent ?? (b.growth.absolute > 0 ? Infinity : -Infinity);
    return pb - pa;
  });
}

/** Convenience: load snapshots for every creator and rank by 7d growth. */
export async function getFastestGrowing(days = 7): Promise<FastestGrowingEntry[]> {
  try {
    const creators = await getCreators();
    if (creators.length === 0) return [];
    const snapshotsByUid: Record<string, CreatorSnapshot[]> = {};
    await Promise.all(
      creators.map(async (c) => {
        snapshotsByUid[c.uid] = await getCreatorSnapshots(c.uid, days + 2);
      }),
    );
    return fastestGrowing(creators, snapshotsByUid, days);
  } catch {
    return [];
  }
}

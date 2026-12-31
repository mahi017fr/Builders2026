import { z } from 'zod';
import { PlatformSettings } from '../types/builders';

export const safeUrlSchema = z
  .string()
  .trim()
  .min(8, 'Enter a valid https:// URL')
  .max(500, 'URL must be 500 characters or fewer')
  .refine((val) => /^https?:\/\/.+/i.test(val), {
    message: 'URL must start with https:// or http://',
  });

export const optionalUrlSchema = z
  .string()
  .trim()
  .max(500, 'URL must be 500 characters or fewer')
  .refine((val) => val === '' || /^https?:\/\/.+/i.test(val), {
    message: 'URL must start with https:// or http://',
  })
  .optional()
  .or(z.literal(''));

/** Brand logo/banner: an https URL or an uploaded image stored as a
 *  compressed data URL (client-side resize, see AdminDashboard). */
export const imageUrlOrDataSchema = (maxChars: number) =>
  z
    .string()
    .trim()
    .max(maxChars, 'Image is too large — upload a smaller image')
    .refine(
      (val) =>
        val === '' ||
        /^https?:\/\/.+/i.test(val) ||
        /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(val),
      { message: 'Upload an image or enter an https:// URL' }
    )
    .optional()
    .or(z.literal(''));

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Username must be at least 3 characters')
  .max(32, 'Username must be 32 characters or fewer')
  .regex(/^[a-z0-9_]+$/, 'Use lowercase letters, numbers, and underscores only');

/** USDC payout wallet address (EVM 0x… or Solana/base58). Optional everywhere. */
export const walletAddressSchema = z
  .string()
  .trim()
  .max(100, 'Wallet address must be 100 characters or fewer')
  .refine((val) => val === '' || /^[A-Za-z0-9]+$/.test(val), {
    message: 'Wallet address uses letters and numbers only',
  })
  .refine((val) => val === '' || val.length >= 20, {
    message: 'Wallet address looks too short',
  })
  .optional()
  .or(z.literal(''));

export function normalizeXHandle(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\/(www\.)?(x\.com|twitter\.com)\//i, '')
    .replace(/^@+/, '')
    .split(/[/?#]/)[0]
    .replace(/[^a-zA-Z0-9_]/g, '')
    .slice(0, 32);
}

/** Extract an X/Twitter handle only from a genuine x.com or twitter.com URL. */
export function extractXHandleFromUrl(url: string | undefined | null): string {
  if (!url) return '';
  try {
    const parsed = new URL(url.trim());
    const host = parsed.hostname.toLowerCase();
    if (
      host !== 'x.com' &&
      host !== 'www.x.com' &&
      host !== 'twitter.com' &&
      host !== 'www.twitter.com' &&
      host !== 'mobile.twitter.com'
    ) {
      return '';
    }
    const segment = parsed.pathname.split('/').filter(Boolean)[0] || '';
    if (
      !segment ||
      ['i', 'intent', 'home', 'search', 'share', 'explore'].includes(
        segment.toLowerCase()
      )
    ) {
      return '';
    }
    return segment
      .replace(/^@+/, '')
      .replace(/[^a-zA-Z0-9_]/g, '')
      .slice(0, 32);
  } catch {
    return '';
  }
}

/**
 * Resolve a creator's canonical X handle (without @).
 * Priority: synced creators doc -> verified userAccount.xUsername ->
 * application.xUsername -> profile.xUrl -> application.xUrl -> profile.username.
 */
export function resolveCreatorXHandle(
  profile: { xUrl?: string; username?: string },
  sources?: {
    creatorDoc?: { xHandle?: string } | null;
    userAccount?: { xUsername?: string } | null;
    application?: { xUsername?: string; xUrl?: string } | null;
  }
): string {
  return (
    normalizeXHandle(sources?.creatorDoc?.xHandle || '') ||
    normalizeXHandle(sources?.userAccount?.xUsername || '') ||
    normalizeXHandle(sources?.application?.xUsername || '') ||
    extractXHandleFromUrl(profile.xUrl) ||
    extractXHandleFromUrl(sources?.application?.xUrl) ||
    normalizeXHandle(profile.username || '')
  );
}

/**
 * Resolve the locked X-login identity shown on leaderboards.
 * Unlike profile cards, leaderboards ignore user-editable profile fields
 * (`profile.displayName` / `profile.xUrl`) whenever a verified X identity
 * exists in `creators/{uid}` (server-written on X sign-in and daily X sync),
 * `userAccount` (owner/admin only), or `profile.username` (immutable).
 */
export function resolveLeaderboardIdentity(
  profile: { displayName?: string; username?: string; avatarUrl?: string },
  sources?: {
    creatorDoc?: {
      xHandle?: string;
      profile?: { displayName?: string; avatarUrl?: string } | null;
    } | null;
    userAccount?: { xUsername?: string; displayName?: string } | null;
    application?: { xUsername?: string; displayName?: string } | null;
  }
): { displayName: string; xHandle: string; avatarUrl: string } {
  const lockedXName =
    sources?.creatorDoc?.profile?.displayName?.trim() ||
    (sources?.userAccount?.xUsername
      ? sources.userAccount.displayName?.trim()
      : '') ||
    (sources?.application?.xUsername
      ? sources.application.displayName?.trim()
      : '') ||
    '';

  const displayName =
    lockedXName || profile.displayName?.trim() || profile.username || 'Creator';

  const xHandle =
    normalizeXHandle(sources?.creatorDoc?.xHandle || '') ||
    normalizeXHandle(sources?.userAccount?.xUsername || '') ||
    normalizeXHandle(sources?.application?.xUsername || '') ||
    normalizeXHandle(profile.username || '');

  const syncedAvatar = sources?.creatorDoc?.profile?.avatarUrl?.trim() || '';
  const avatarUrl =
    syncedAvatar && !syncedAvatar.includes('googleusercontent.com')
      ? syncedAvatar
      : profile.avatarUrl || '';

  return { displayName, xHandle, avatarUrl };
}

export const creatorApplicationSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(254).optional().or(z.literal('')),
  fullName: z.string().trim().min(2, 'Full name is required').max(100),
  displayName: z.string().trim().min(2, 'Display name is required').max(80),
  username: usernameSchema,
  avatarUrl: optionalUrlSchema,
  country: z.string().trim().min(2, 'Country is required').max(80),
  bio: z.string().trim().max(1000).optional().or(z.literal('')),
  xUsername: z.string().trim().max(80).optional().or(z.literal('')),
  xUrl: safeUrlSchema.refine((u) => u.length <= 300, 'X URL max 300 characters'),
  discord: z.string().trim().max(80).optional().or(z.literal('')),
  telegram: z.string().trim().min(2, 'Telegram username is required').max(80),
  youtubeUrl: optionalUrlSchema,
  portfolioUrl: optionalUrlSchema,
  audienceSummary: z
    .string()
    .trim()
    .min(3, 'Summarize your content niche')
    .max(400),
  estimatedFollowers: z.coerce.number().min(0, 'Must be 0 or higher').max(100000000),
  experience: z.string().trim().max(1500).optional().or(z.literal('')),
  portfolioLinks: z
    .array(safeUrlSchema)
    .max(5, 'Maximum 5 portfolio links allowed'),
  reason: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const profileEditSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  avatarUrl: optionalUrlSchema,
  country: z.string().trim().max(80).optional().or(z.literal('')),
  showCountry: z.boolean(),
  bio: z.string().trim().min(10).max(1000),
  xUrl: safeUrlSchema.refine((u) => u.length <= 300, 'X URL max 300 characters'),
  discord: z.string().trim().max(80).optional().or(z.literal('')),
  telegram: z.string().trim().max(80).optional().or(z.literal('')),
  youtubeUrl: optionalUrlSchema,
  portfolioUrl: optionalUrlSchema,
  specialty: z.string().trim().max(120).optional().or(z.literal('')),
  isPublic: z.boolean(),
});

export const projectApplicationSchema = z.object({
  projectName: z.string().trim().min(2, 'Project name is required').max(120),
  website: safeUrlSchema.refine((u) => u.length <= 300, 'Website max 300 chars'),
  xUrl: safeUrlSchema.refine((u) => u.length <= 300, 'X profile max 300 chars'),
  discord: z.string().trim().max(120).optional().or(z.literal('')),
  telegram: z.string().trim().max(120).optional().or(z.literal('')),
  contactEmail: z.string().trim().email('Enter a valid contact email').max(254),
  description: z.string().trim().min(20, 'Minimum 20 characters').max(2000),
  objectives: z.string().trim().min(10, 'Minimum 10 characters').max(1500),
  budgetRange: z.string().trim().min(2, 'Budget range is required').max(80),
  currency: z.string().trim().min(2, 'Currency is required').max(20),
  timeline: z.string().trim().min(2, 'Timeline is required').max(120),
  targetAudience: z.string().trim().min(5, 'Target audience is required').max(500),
  desiredPlatforms: z
    .array(z.string().trim().min(1).max(40))
    .min(1, 'Select at least one platform')
    .max(6, 'Maximum 6 platforms'),
  additionalNotes: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const campaignSchema = z.object({
  // Legacy Partner Project link, preserved when editing old
  // campaigns. Brand details below are the source of truth.
  projectId: z.string().trim().max(128).optional().or(z.literal('')),
  projectName: z.string().trim().min(2, 'Brand / project name is required').max(120),
  projectWebsite: optionalUrlSchema,
  projectXUrl: optionalUrlSchema,
  projectDiscord: z.string().trim().max(120).optional().or(z.literal('')),
  projectTelegram: z.string().trim().max(120).optional().or(z.literal('')),
  projectCategory: z.string().trim().max(80).optional().or(z.literal('')),
  projectDescription: z.string().trim().max(2000).optional().or(z.literal('')),
  projectLogoUrl: imageUrlOrDataSchema(300000),
  title: z.string().trim().min(4, 'Title min 4 characters').max(140),
  summary: z.string().trim().min(10, 'Summary min 10 characters').max(500),
  goals: z.string().trim().min(10, 'Goals min 10 characters').max(2000),
  eligibility: z.string().trim().min(5, 'Eligibility min 5 characters').max(1000),
  requirements: z.string().trim().min(10, 'Requirements min 10 characters').max(2000),
  bannerUrl: imageUrlOrDataSchema(500000),
  rewardPool: z.coerce.number().min(0).max(100000000),
  currency: z.string().trim().min(2).max(20),
  rewardTerms: z.string().trim().min(5).max(1000),
  rewardDistribution: z.string().trim().max(300).optional().or(z.literal('')),
  platforms: z.array(z.string().trim().min(1).max(40)).min(1).max(6),
  maxSlots: z.coerce.number().int().min(1).max(10000),
  status: z.enum(['draft', 'upcoming', 'active', 'paused', 'completed', 'cancelled']),
  startDate: z.string().trim().min(4).max(40),
  endDate: z.string().trim().min(4).max(40),
  applicationDeadline: z.string().trim().min(4).max(40),
});

export const submissionSchema = z.object({
  campaignId: z.string().trim().min(1, 'Select a campaign').max(128),
  postUrl: safeUrlSchema,
  platform: z.string().trim().min(1, 'Select a platform').max(40),
  caption: z.string().trim().max(1000).optional().or(z.literal('')),
  evidenceUrl: optionalUrlSchema,
});

export const metricEntrySchema = z.object({
  views: z.coerce.number().int().min(0).max(1000000000),
  likes: z.coerce.number().int().min(0).max(1000000000),
  comments: z.coerce.number().int().min(0).max(1000000000),
  shares: z.coerce.number().int().min(0).max(1000000000),
  clicks: z.coerce.number().int().min(0).max(1000000000),
  recordedDate: z.string().trim().min(4).max(40),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const DEFAULT_PLATFORM_SETTINGS: Omit<PlatformSettings, 'updatedBy' | 'updatedAt'> = {
  viewWeight: 0.01,
  likeWeight: 0.5,
  commentWeight: 1.5,
  shareWeight: 2.0,
  campaignBonus: 120,
  allowResubmission: true,
};

export function computeEngagementTotal(m: {
  likes: number;
  comments: number;
  shares: number;
}): number {
  return m.likes + m.comments + m.shares;
}

export function computeEngagementRate(views: number, engagementTotal: number): number {
  if (views <= 0) return 0;
  return Number(((engagementTotal / views) * 100).toFixed(2));
}

export function computeCreatorScore(
  stats: {
    views: number;
    likes: number;
    comments: number;
    shares: number;
    completedCampaigns: number;
  },
  weights: Pick<
    PlatformSettings,
    'viewWeight' | 'likeWeight' | 'commentWeight' | 'shareWeight' | 'campaignBonus'
  > = DEFAULT_PLATFORM_SETTINGS
): number {
  const raw =
    stats.views * weights.viewWeight +
    stats.likes * weights.likeWeight +
    stats.comments * weights.commentWeight +
    stats.shares * weights.shareWeight +
    stats.completedCampaigns * weights.campaignBonus;
  return Math.round(raw);
}

export function sanitizeId(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
}

export function formatNumberCompact(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return value.toLocaleString();
}

/**
 * Relative time for the small muted "Updated …" line under every stat
 * card, in the existing "Updated 6h ago" style. Returns null when the
 * timestamp is missing or unparseable (callers render nothing then).
 */
export function formatRelativeTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const secs = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (secs < 60) return 'just now';
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Account age from an X joinedAt date, e.g. "6y 2mo". Null when unknown. */
export function formatAccountAge(joinedAt: string | null | undefined): string | null {
  if (!joinedAt) return null;
  const d = new Date(joinedAt);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let months =
    (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
  if (now.getDate() < d.getDate()) months -= 1;
  if (months < 0) return null;
  if (months < 1) return 'Joined this month';
  const years = Math.floor(months / 12);
  const rem = months % 12;
  if (years === 0) return `${months}mo`;
  return rem > 0 ? `${years}y ${rem}mo` : `${years}y`;
}

export function formatCurrency(amount: number, currency: string): string {
  return `${amount.toLocaleString()} ${currency}`;
}

export function exportRowsToCsv(filename: string, rows: Record<string, unknown>[]) {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const escapeCell = (val: unknown) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => escapeCell(r[h])).join(',')),
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

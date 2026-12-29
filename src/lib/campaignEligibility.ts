// Shared campaign audience / eligibility model.
//
// Data model (2026-12-30 campaign-flow rebuild):
//   campaigns/{id}            — audienceType ('all' | 'selected') +
//                               eligibilityRules { countries, niches,
//                               minFollowers }. Public-safe: NO creator list.
//   campaignAudience/{id}     — { campaignId, selectedCreatorIds[] }.
//                               Staff-only in firestore.rules; creators
//                               never read it. A creator learns whether
//                               THEY are eligible only from the server
//                               API (api/campaign-eligibility.ts), which
//                               returns { eligible, reason } per campaign.
//   profiles/{uid}.country    — set from the application at approval;
//                               staff-editable only after approval.
//   profiles/{uid}.niche      — one of CREATOR_NICHES; staff-set only.
//   creators/{uid}.profile.followers — server-synced X followers; the
//                               ONLY follower source for eligibility.
//
// Backward compatibility: a campaign with no audienceType is treated
// as 'all' with no rules (every approved creator is eligible).

export const CREATOR_NICHES = [
  'DeFi',
  'NFTs & Gaming',
  'Layer 1 / Layer 2',
  'ZK & Privacy',
  'Security & Audits',
  'Trading & Markets',
  'Memecoins',
  'AI x Crypto',
  'Infrastructure & DevTools',
  'Governance & DAOs',
  'Education & Threads',
  'Video & Streaming',
  'Research & Analytics',
  'Community & Events',
] as const;

export type CreatorNiche = (typeof CREATOR_NICHES)[number];

export const COMMON_COUNTRIES = [
  'United States',
  'United Kingdom',
  'Singapore',
  'Bangladesh',
  'India',
  'United Arab Emirates',
  'Germany',
  'Canada',
  'Australia',
  'Japan',
  'South Korea',
  'Indonesia',
  'Vietnam',
  'Nigeria',
  'Brazil',
  'France',
  'Netherlands',
  'Switzerland',
  'Pakistan',
  'Philippines',
  'Turkey',
  'Spain',
  'Sweden',
  'China',
  'Hong Kong',
  'Thailand',
  'Malaysia',
  'Kenya',
  'Ghana',
  'Argentina',
];

export type CampaignAudienceType = 'all' | 'selected';

export interface CampaignEligibilityRules {
  /** Allowed countries (exact profile country names). Empty = any. */
  countries?: string[];
  /** Allowed niches from CREATOR_NICHES. Empty = any. */
  niches?: string[];
  /** Minimum server-synced X followers. 0/undefined = no minimum. */
  minFollowers?: number;
}

export interface CampaignEligibilityResult {
  eligible: boolean;
  /** Short human reason when not eligible; null when eligible. */
  reason: string | null;
}

export interface EligibilitySubject {
  /** profiles/{uid}.verificationStatus === 'approved' */
  approved: boolean;
  country?: string | null;
  niche?: string | null;
  /** Server-synced followers (creators/{uid}.profile.followers). */
  followers?: number | null;
  /** Whether the uid is in campaignAudience selectedCreatorIds. */
  selected?: boolean;
}

const norm = (v: string | null | undefined) => (v || '').trim().toLowerCase();

/**
 * Pure eligibility evaluation, shared by the admin preview (client)
 * and mirrored by the server APIs (api/_lib/campaign.ts). The server
 * result is authoritative; this client copy only powers previews.
 */
export function evaluateEligibility(
  audienceType: CampaignAudienceType | undefined,
  rules: CampaignEligibilityRules | undefined,
  subject: EligibilitySubject,
): CampaignEligibilityResult {
  if (!subject.approved) {
    return { eligible: false, reason: 'Approved creators only' };
  }
  if (audienceType === 'selected' && !subject.selected) {
    return { eligible: false, reason: 'Selected creators only' };
  }
  const countries = (rules?.countries || []).filter(Boolean);
  if (countries.length > 0) {
    const mine = norm(subject.country);
    if (!mine || !countries.some((c) => norm(c) === mine)) {
      return { eligible: false, reason: 'Country not eligible' };
    }
  }
  const niches = (rules?.niches || []).filter(Boolean);
  if (niches.length > 0) {
    const mine = norm(subject.niche);
    if (!mine || !niches.some((n) => norm(n) === mine)) {
      return { eligible: false, reason: 'Niche not eligible' };
    }
  }
  const minFollowers = rules?.minFollowers || 0;
  if (minFollowers > 0) {
    if (subject.followers === null || subject.followers === undefined) {
      return { eligible: false, reason: 'Follower data unavailable' };
    }
    if (subject.followers < minFollowers) {
      return {
        eligible: false,
        reason: `Minimum ${minFollowers.toLocaleString()} followers`,
      };
    }
  }
  return { eligible: true, reason: null };
}

/** Real results for a completed campaign (server-computed, public). */
export interface CompletedCampaignResults {
  /** Distinct creators with an approved campaign application
   *  (fallback: distinct creators with an approved post). */
  creatorsJoined: number;
  /** Approved posts (approved submissions; fallback approved campaignPosts). */
  posts: number;
  views: number;
  likes: number;
  replies: number;
  reposts: number;
  /** Sum of rewards with status 'paid' for this campaign. */
  rewardPaid: number;
}

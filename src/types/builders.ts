import type {
  CampaignAudienceType,
  CampaignEligibilityRules,
  CompletedCampaignResults,
} from '../lib/campaignEligibility';

export type { CampaignAudienceType, CampaignEligibilityRules, CompletedCampaignResults };

export type UserRole = 'creator' | 'admin' | 'moderator';
export type AccountStatus = 'active' | 'suspended';
export type CreatorVerificationStatus =
  | 'none'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'revision_requested';

export type CampaignStatus =
  | 'draft'
  | 'upcoming'
  | 'active'
  | 'paused'
  | 'completed'
  | 'cancelled';

export type CampaignApplicationStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'withdrawn';

export type SubmissionStatus =
  | 'pending_review'
  | 'approved'
  | 'rejected'
  | 'revision_requested';

export type RewardStatus = 'pending' | 'approved' | 'paid' | 'cancelled';

export type ProjectApplicationStatus =
  | 'pending'
  | 'info_requested'
  | 'approved'
  | 'rejected';

export type LeaderboardPeriod = 'weekly' | 'monthly' | 'all_time';

export type AppRoute =
  | 'home'
  | 'join'
  | 'programs'
  | 'program-detail'
  | 'creators'
  | 'creator-detail'
  | 'partnership'
  | 'about'
  | 'terms'
  | 'privacy'
  | 'dashboard'
  | 'admin';

export interface UserAccount {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  /** The creator's verified X handle (without @), set automatically at X sign-in. */
  xUsername?: string;
  role: UserRole;
  accountStatus: AccountStatus;
  creatorStatus: CreatorVerificationStatus;
  createdAt: any;
  updatedAt: any;
}

export interface CreatorProfile {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  country?: string;
  /** Staff-set creator niche (one of CREATOR_NICHES). Not creator-editable. */
  niche?: string;
  showCountry: boolean;
  bio: string;
  xUrl: string;
  discord?: string;
  telegram?: string;
  youtubeUrl?: string;
  portfolioUrl?: string;
  specialty?: string;
  /** USDC payout wallet address, set by the creator (Receive modal / profile). */
  walletAddress?: string;
  reviewedAudienceSize?: number;
  lastReviewedAt?: any;
  creatorScore: number;
  weeklyScore: number;
  monthlyScore: number;
  verifiedViews: number;
  verifiedEngagement: number;
  completedCampaigns: number;
  pinned?: boolean;
  isPublic: boolean;
  verificationStatus: 'approved' | 'suspended';
  updatedAt: any;
}

export interface CreatorApplication {
  uid: string;
  email?: string;
  fullName: string;
  displayName: string;
  username: string;
  avatarUrl?: string;
  country: string;
  niche?: string;
  bio?: string;
  xUsername?: string;
  xUrl: string;
  discord?: string;
  telegram?: string;
  youtubeUrl?: string;
  portfolioUrl?: string;
  audienceSummary: string;
  estimatedFollowers: number;
  experience?: string;
  portfolioLinks: string[];
  reason?: string;
  status: 'pending' | 'approved' | 'rejected' | 'revision_requested';
  adminFeedback?: string;
  reviewedBy?: string;
  createdAt: any;
  updatedAt: any;
}

export interface Project {
  projectId: string;
  name: string;
  website: string;
  logoUrl?: string;
  xUrl?: string;
  discord?: string;
  telegram?: string;
  description: string;
  category: string;
  status: 'active' | 'archived';
  createdBy: string;
  createdAt: any;
  updatedAt: any;
}

export interface ProjectApplication {
  applicationId: string;
  projectName: string;
  website: string;
  xUrl: string;
  discord?: string;
  telegram?: string;
  contactEmail: string;
  description: string;
  objectives: string;
  budgetRange: string;
  currency: string;
  timeline: string;
  targetAudience: string;
  desiredPlatforms: string[];
  additionalNotes?: string;
  status: ProjectApplicationStatus;
  adminNotes?: string;
  /** Legacy: applications converted before 2026-12-31 created a
   *  Partner Project. New conversions create a draft campaign. */
  convertedProjectId?: string;
  convertedCampaignId?: string;
  createdAt: any;
  updatedAt: any;
}

export interface Campaign {
  campaignId: string;
  /** Legacy link to a Partner Project doc. Optional since
   *  2026-12-31: brand details live on the campaign itself. */
  projectId?: string;
  projectName: string;
  projectLogoUrl?: string;
  projectWebsite?: string;
  projectXUrl?: string;
  projectDiscord?: string;
  projectTelegram?: string;
  projectCategory?: string;
  projectDescription?: string;
  title: string;
  summary: string;
  goals: string;
  eligibility: string;
  requirements: string;
  bannerUrl?: string;
  rewardPool: number;
  currency: string;
  rewardTerms: string;
  rewardDistribution?: string;
  platforms: string[];
  maxSlots: number;
  filledSlots: number;
  status: CampaignStatus;
  pinned?: boolean;
  /** 'all' approved creators or only staff-'selected' creators.
   *  Missing (legacy campaigns) = 'all'. The selected list itself is
   *  private: campaignAudience/{campaignId}, staff-only. */
  audienceType?: CampaignAudienceType;
  eligibilityRules?: CampaignEligibilityRules;
  /** Staff toggle: notify eligible creators when saved active/upcoming. */
  sendNotification?: boolean;
  startDate: string;
  endDate: string;
  applicationDeadline: string;
  createdBy: string;
  createdAt: any;
  updatedAt: any;
}

export interface CampaignApplication {
  appId: string;
  campaignId: string;
  campaignTitle: string;
  creatorUid: string;
  creatorName: string;
  creatorUsername: string;
  creatorAvatarUrl?: string;
  message?: string;
  portfolioSnapshot?: string;
  status: CampaignApplicationStatus;
  adminFeedback?: string;
  reviewedBy?: string;
  createdAt: any;
  updatedAt: any;
}

export interface SubmissionHistoryEntry {
  status: SubmissionStatus;
  timestamp: string;
  actor: string;
  note?: string;
}

export interface CampaignTaskReferenceLink {
  label: string;
  url: string;
}

/**
 * One campaign task (private brief). Stored in campaignTasks/{taskId},
 * readable only by staff and creators with an approved application
 * for the campaign — never public.
 */
export interface CampaignTask {
  taskId: string;
  campaignId: string;
  title: string;
  instructions: string;
  hashtags?: string[];
  mentions?: string[];
  dos?: string;
  donts?: string;
  referenceLinks?: CampaignTaskReferenceLink[];
  /** ISO date (yyyy-mm-dd) or datetime; submissions close after it. */
  deadline: string;
  postsRequired: number;
  rewardAmount?: number;
  rewardCurrency?: string;
  sortOrder?: number;
  createdBy: string;
  createdAt: any;
  updatedAt: any;
}

export interface Submission {
  submissionId: string;
  campaignId: string;
  campaignTitle: string;
  /** Set for task submissions (api/submit-campaign-post.ts). */
  taskId?: string;
  taskTitle?: string;
  creatorUid: string;
  creatorName: string;
  creatorUsername: string;
  postUrl: string;
  platform: string;
  caption?: string;
  evidenceUrl?: string;
  status: SubmissionStatus;
  adminFeedback?: string;
  statusHistory: SubmissionHistoryEntry[];
  verifiedViews: number;
  verifiedLikes: number;
  verifiedComments: number;
  verifiedShares: number;
  verifiedClicks: number;
  verifiedEngagement: number;
  createdAt: any;
  updatedAt: any;
}

export interface MetricRecord {
  recordId: string;
  submissionId: string;
  campaignId: string;
  creatorUid: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  clicks: number;
  engagementTotal: number;
  engagementRate: number;
  recordedDate: string;
  verifiedBy: string;
  notes?: string;
  createdAt: any;
}

export interface Reward {
  rewardId: string;
  campaignId: string;
  campaignTitle: string;
  creatorUid: string;
  creatorName: string;
  amount: number;
  currency: string;
  terms?: string;
  status: RewardStatus;
  txReference?: string;
  notes?: string;
  updatedBy: string;
  createdAt: any;
  updatedAt: any;
}

export interface PayoutRequest {
  payoutId: string;
  creatorUid: string;
  creatorName: string;
  amount: number;
  currency: string;
  walletAddress: string;
  status: 'pending' | 'approved' | 'paid' | 'rejected' | 'cancelled';
  /** Rewards this request covers (oldest approved first). */
  coveredRewardIds?: string[];
  rewardAllocations?: { rewardId: string; amount: number }[];
  txReference?: string;
  adminFeedback?: string;
  createdAt: any;
  updatedAt: any;
}

export interface NotificationItem {
  notificationId: string;
  recipientUid: string;
  title: string;
  message: string;
  category: 'verification' | 'campaign' | 'submission' | 'reward' | 'system';
  linkView?: string;
  isRead: boolean;
  createdAt: any;
}

export interface AdminLog {
  logId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetCollection: string;
  targetId: string;
  reason?: string;
  createdAt: any;
}

export interface PlatformSettings {
  viewWeight: number;
  likeWeight: number;
  commentWeight: number;
  shareWeight: number;
  campaignBonus: number;
  allowResubmission: boolean;
  updatedBy: string;
  updatedAt: any;
}

/** A completed campaign plus its real, server-computed results. */
export interface CompletedCampaign extends Campaign {
  results: CompletedCampaignResults;
}

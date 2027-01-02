import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  QueryDocumentSnapshot,
  DocumentData,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { applyCreatorAvatars } from '../lib/xAvatar';
import type { CampaignEligibilityResult } from '../lib/campaignEligibility';
import {
  AdminLog,
  Campaign,
  CampaignApplication,
  CampaignAudienceType,
  CampaignEligibilityRules,
  CampaignStatus,
  CampaignTask,
  CompletedCampaign,
  CreatorApplication,
  CreatorProfile,
  MetricRecord,
  NotificationItem,
  PayoutRequest,
  PlatformSettings,
  Project,
  ProjectApplication,
  ProjectApplicationStatus,
  Reward,
  RewardStatus,
  Submission,
  SubmissionHistoryEntry,
  SubmissionStatus,
  UserAccount,
} from '../types/builders';
import {
  computeCreatorScore,
  computeEngagementRate,
  computeEngagementTotal,
  DEFAULT_PLATFORM_SETTINGS,
  sanitizeId,
} from '../lib/validation';
import {
  CAMPAIGN_L2_BANNER,
  CAMPAIGN_ZK_BANNER,
  CREATOR_ARIA_AVATAR,
  CREATOR_MARCUS_AVATAR,
} from '../lib/demoData';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return sanitizeId(`${prefix}_${Date.now()}_${rand}`);
}

export function cleanOptional<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== '') {
      out[k] = v;
    }
  }
  return out as T;
}

// ---------- PUBLIC QUERIES (WITH CURSOR PAGINATION) ----------

export async function fetchPublicCampaigns(options?: {
  statusFilter?: CampaignStatus | 'all';
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
  isAdminView?: boolean;
}): Promise<{
  items: Campaign[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  const pageSize = options?.pageSize ?? 12;
  const colRef = collection(db, 'campaigns');
  try {
    const constraints: any[] = [];
    if (options?.isAdminView) {
      if (options?.statusFilter && options.statusFilter !== 'all') {
        constraints.push(where('status', '==', options.statusFilter));
      }
    } else {
      // Public visibility: ONLY completed campaigns. Active/upcoming
      // campaigns are for approved creators (dashboard) and staff;
      // firestore.rules enforces the same boundary server-side.
      constraints.push(where('status', '==', 'completed'));
    }
    constraints.push(limit(pageSize + 1));
    if (options?.cursor) {
      constraints.push(startAfter(options.cursor));
    }
    const q = query(colRef, ...constraints);
    const snap = await getDocs(q);
    const docs = snap.docs;
    const hasMore = docs.length > pageSize;
    const slice = hasMore ? docs.slice(0, pageSize) : docs;
    return {
      items: slice.map((d) => d.data() as Campaign),
      lastDoc: slice.length > 0 ? slice[slice.length - 1] : null,
      hasMore,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'campaigns');
  }
}

export async function fetchCampaignById(campaignId: string): Promise<Campaign | null> {
  const path = `campaigns/${campaignId}`;
  try {
    const snap = await getDoc(doc(db, 'campaigns', campaignId));
    return snap.exists() ? (snap.data() as Campaign) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

/**
 * Completed campaigns with real results, from the public server API
 * (api/completed-campaigns.ts). This is the ONLY campaign list the
 * public homepage / Programs page may show. Returns [] on failure —
 * never sample data.
 */
export async function fetchCompletedCampaigns(): Promise<CompletedCampaign[]> {
  try {
    const res = await fetch('/api/completed-campaigns');
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data?.campaigns) ? (data.campaigns as CompletedCampaign[]) : [];
  } catch {
    return [];
  }
}

/**
 * Active + upcoming campaigns for the signed-in approved creator
 * dashboard. firestore.rules only allows approved creators and staff
 * to read non-completed campaigns.
 */
export async function fetchCreatorCampaigns(): Promise<Campaign[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'campaigns'),
        where('status', 'in', ['active', 'upcoming']),
        limit(50)
      )
    );
    const rank = (c: Campaign) => (c.status === 'active' ? 0 : 1);
    return snap.docs
      .map((d) => d.data() as Campaign)
      .sort((a, b) => rank(a) - rank(b) || a.endDate.localeCompare(b.endDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'campaigns');
  }
}

/**
 * Per-campaign eligibility for the signed-in creator, from the server
 * API. The selected-creator list itself is never exposed to creators.
 */
export async function fetchCampaignEligibility(
  campaignIds: string[]
): Promise<Record<string, CampaignEligibilityResult>> {
  if (campaignIds.length === 0) return {};
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) return {};
  const res = await fetch('/api/campaign-eligibility', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ campaignIds }),
  });
  if (!res.ok) return {};
  const data = await res.json().catch(() => ({}));
  return (data?.results || {}) as Record<string, CampaignEligibilityResult>;
}

export async function fetchPublicProfiles(options?: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
  sortBy?: 'creatorScore' | 'weeklyScore' | 'monthlyScore' | 'verifiedViews';
  isAdminView?: boolean;
}): Promise<{
  items: CreatorProfile[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  const pageSize = options?.pageSize ?? 20;
  const sortField = options?.sortBy ?? 'creatorScore';
  try {
    const constraints: any[] = [];
    if (!options?.isAdminView) {
      constraints.push(where('isPublic', '==', true));
      constraints.push(where('verificationStatus', '==', 'approved'));
    }
    constraints.push(orderBy(sortField, 'desc'));
    constraints.push(limit(pageSize + 1));
    if (options?.cursor) {
      constraints.push(startAfter(options.cursor));
    }
    const snap = await getDocs(query(collection(db, 'profiles'), ...constraints));
    const docs = snap.docs;
    const hasMore = docs.length > pageSize;
    const slice = hasMore ? docs.slice(0, pageSize) : docs;
    const items = slice.map((d) => d.data() as CreatorProfile);
    // A creator's photo is their X avatar, never the Google photo stored
    // on the profile — swap in the tracked X avatar when we have one.
    await applyCreatorAvatars(items);
    return {
      items,
      lastDoc: slice.length > 0 ? slice[slice.length - 1] : null,
      hasMore,
    };
  } catch (err) {
    // Fallback without composite index if Firestore index is still building
    try {
      const fallbackConstraints: any[] = [];
      if (!options?.isAdminView) {
        fallbackConstraints.push(where('isPublic', '==', true));
        fallbackConstraints.push(where('verificationStatus', '==', 'approved'));
      }
      fallbackConstraints.push(limit(50));
      const snap = await getDocs(query(collection(db, 'profiles'), ...fallbackConstraints));
      const items = snap.docs
        .map((d) => d.data() as CreatorProfile)
        .sort((a, b) => (b[sortField] ?? 0) - (a[sortField] ?? 0));
      const page = items.slice(0, pageSize);
      await applyCreatorAvatars(page);
      return {
        items: page,
        lastDoc: null,
        hasMore: false,
      };
    } catch (innerErr) {
      handleFirestoreError(innerErr, OperationType.LIST, 'profiles');
    }
  }
}

export async function fetchCreatorProfileById(uid: string): Promise<CreatorProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'profiles', uid));
    if (!snap.exists()) return null;
    const profile = snap.data() as CreatorProfile;
    await applyCreatorAvatars([profile]);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `profiles/${uid}`);
  }
}

// Fetch one public, approved creator profile by X username (lowercase).
// Used to resolve a deep link like /creators/hasibulhasanm2 on a fresh
// load, when the app cannot yet know the creator from the list. Returns
// null when no such public profile exists.
export async function fetchCreatorProfileByUsername(
  username: string
): Promise<CreatorProfile | null> {
  const handle = username.toLowerCase().trim();
  if (!handle) return null;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'profiles'),
        where('username', '==', handle),
        where('isPublic', '==', true),
        where('verificationStatus', '==', 'approved'),
        limit(1)
      )
    );
    if (snap.empty) return null;
    const profile = snap.docs[0].data() as CreatorProfile;
    await applyCreatorAvatars([profile]);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `profiles:username=${handle}`);
  }
}

export async function fetchApprovedSubmissionsForCampaignOrCreator(filter: {
  campaignId?: string;
  creatorUid?: string;
}): Promise<Submission[]> {
  try {
    const constraints: any[] = [where('status', '==', 'approved')];
    if (filter.campaignId) {
      constraints.push(where('campaignId', '==', filter.campaignId));
    }
    if (filter.creatorUid) {
      constraints.push(where('creatorUid', '==', filter.creatorUid));
    }
    constraints.push(limit(50));
    const snap = await getDocs(query(collection(db, 'submissions'), ...constraints));
    return snap.docs.map((d) => d.data() as Submission);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'submissions');
  }
}

export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  try {
    const snap = await getDoc(doc(db, 'platformSettings', 'global'));
    if (snap.exists()) {
      return snap.data() as PlatformSettings;
    }
    return {
      ...DEFAULT_PLATFORM_SETTINGS,
      updatedBy: 'default',
      updatedAt: null,
    };
  } catch (err) {
    return {
      ...DEFAULT_PLATFORM_SETTINGS,
      updatedBy: 'default',
      updatedAt: null,
    };
  }
}

// ---------- PUBLIC PARTNERSHIP APPLICATION ----------

export async function submitProjectPartnershipApplication(payload: {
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
}): Promise<string> {
  const applicationId = makeId('partner');
  const data = cleanOptional({
    ...payload,
    applicationId,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'projectApplications', applicationId), data);
    return applicationId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `projectApplications/${applicationId}`);
  }
}

// ---------- CREATOR VERIFICATION & PROFILE ----------

export async function submitCreatorApplication(
  uid: string,
  payload: Omit<
    CreatorApplication,
    'uid' | 'status' | 'adminFeedback' | 'reviewedBy' | 'createdAt' | 'updatedAt'
  >,
  isResubmit = false
): Promise<void> {
  const ref = doc(db, 'creatorApplications', uid);
  try {
    if (isResubmit) {
      const updatePayload = cleanOptional({
        ...payload,
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
      await updateDoc(ref, updatePayload);
    } else {
      const createPayload = cleanOptional({
        ...payload,
        uid,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(ref, createPayload);
    }
  } catch (err) {
    handleFirestoreError(
      err,
      isResubmit ? OperationType.UPDATE : OperationType.CREATE,
      `creatorApplications/${uid}`
    );
  }
}

export async function updateOwnCreatorProfile(
  uid: string,
  payload: Partial<CreatorProfile>
): Promise<void> {
  // Only include fields the caller actually passed. Firestore's
  // updateDoc REJECTS `undefined` values, so stuffing every field in
  // unconditionally broke calls that only pass { walletAddress }
  // (the auto-wallet save, and the Receive-modal save) — the whole
  // update threw and nothing was written. `updatedAt` is always set.
  const allowed: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (payload.displayName !== undefined) allowed.displayName = payload.displayName;
  // country/niche are staff-controlled after approval (eligibility
  // inputs) — never accepted from the creator's own profile edit.
  if (payload.showCountry !== undefined) allowed.showCountry = payload.showCountry;
  if (payload.bio !== undefined) allowed.bio = payload.bio;
  if (payload.xUrl !== undefined) allowed.xUrl = payload.xUrl;
  if (payload.isPublic !== undefined) allowed.isPublic = payload.isPublic;
  if (payload.avatarUrl) allowed.avatarUrl = payload.avatarUrl;
  if (payload.youtubeUrl) allowed.youtubeUrl = payload.youtubeUrl;
  if (payload.portfolioUrl) allowed.portfolioUrl = payload.portfolioUrl;
  if (payload.specialty) allowed.specialty = payload.specialty;
  // Private fields (telegram/discord/walletAddress) live in the
  // owner/admin-only profilePrivate collection, never in the public
  // profiles doc.
  const privateFields: Record<string, unknown> = {};
  if (payload.discord) privateFields.discord = payload.discord;
  if (payload.telegram) privateFields.telegram = payload.telegram;
  if (payload.walletAddress) privateFields.walletAddress = payload.walletAddress;

  try {
    if (Object.keys(privateFields).length > 0) {
      await setDoc(
        doc(db, 'profilePrivate', uid),
        { uid, ...privateFields, updatedAt: serverTimestamp() },
        { merge: true }
      );
    }
    if (Object.keys(allowed).length > 1) {
      await updateDoc(doc(db, 'profiles', uid), allowed);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${uid}`);
  }
}

// ---------- CREATOR CAMPAIGN APPLICATIONS & SUBMISSIONS ----------

export async function fetchCreatorCampaignApplications(
  creatorUid: string
): Promise<CampaignApplication[]> {
  try {
    const q = query(
      collection(db, 'campaignApplications'),
      where('creatorUid', '==', creatorUid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CampaignApplication);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'campaignApplications');
  }
}

export async function applyToCampaign(params: {
  campaign: Campaign;
  profile: CreatorProfile;
  message?: string;
}): Promise<string> {
  // Created server-side only (api/apply-campaign.ts): eligibility
  // (audience, country, niche, min followers) is enforced there with
  // server-synced data. Direct client creates are blocked in rules.
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) throw new Error('Sign in again to apply to this campaign.');
  const res = await fetch('/api/apply-campaign', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      campaignId: params.campaign.campaignId,
      message: params.message,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'Unable to submit application. Try again.');
  }
  return data.appId as string;
}

export async function withdrawCampaignApplication(appId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'campaignApplications', appId), {
      status: 'withdrawn',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `campaignApplications/${appId}`);
  }
}

export async function fetchCreatorSubmissions(creatorUid: string): Promise<Submission[]> {
  try {
    const q = query(
      collection(db, 'submissions'),
      where('creatorUid', '==', creatorUid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Submission);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'submissions');
  }
}

export async function createCampaignSubmission(params: {
  campaignId: string;
  campaignTitle: string;
  profile: CreatorProfile;
  postUrl: string;
  platform: string;
  caption?: string;
  evidenceUrl?: string;
}): Promise<string> {
  const submissionId = makeId('sub');
  const historyEntry: SubmissionHistoryEntry = {
    status: 'pending_review',
    timestamp: new Date().toISOString(),
    actor: params.profile.username,
    note: 'Initial submission',
  };
  const payload = cleanOptional({
    submissionId,
    campaignId: params.campaignId,
    campaignTitle: params.campaignTitle,
    creatorUid: params.profile.uid,
    creatorName: params.profile.displayName,
    creatorUsername: params.profile.username,
    postUrl: params.postUrl,
    platform: params.platform,
    caption: params.caption,
    evidenceUrl: params.evidenceUrl,
    status: 'pending_review',
    statusHistory: [historyEntry],
    verifiedViews: 0,
    verifiedLikes: 0,
    verifiedComments: 0,
    verifiedShares: 0,
    verifiedClicks: 0,
    verifiedEngagement: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'submissions', submissionId), payload);
    return submissionId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `submissions/${submissionId}`);
  }
}

export async function resubmitCampaignSubmission(params: {
  submission: Submission;
  postUrl: string;
  platform: string;
  caption?: string;
  evidenceUrl?: string;
}): Promise<void> {
  const nextHistory: SubmissionHistoryEntry[] = [
    ...(params.submission.statusHistory || []).slice(-18),
    {
      status: 'pending_review',
      timestamp: new Date().toISOString(),
      actor: params.submission.creatorUsername,
      note: 'Revised and resubmitted by creator',
    },
  ];
  const payload: Record<string, unknown> = {
    postUrl: params.postUrl,
    platform: params.platform,
    status: 'pending_review',
    statusHistory: nextHistory,
    updatedAt: serverTimestamp(),
  };
  if (params.caption) payload.caption = params.caption;
  if (params.evidenceUrl) payload.evidenceUrl = params.evidenceUrl;
  try {
    await updateDoc(doc(db, 'submissions', params.submission.submissionId), payload);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `submissions/${params.submission.submissionId}`
    );
  }
}

export async function fetchCreatorRewards(creatorUid: string): Promise<Reward[]> {
  try {
    const q = query(
      collection(db, 'rewards'),
      where('creatorUid', '==', creatorUid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Reward);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'rewards');
  }
}

/** Create a USDC withdrawal (payout) request for a creator. The request
 * starts as 'pending' — an admin reviews and pays it out. The amount
 * must be positive and the payout wallet address must be set. */
export async function createPayoutRequest(params: {
  creatorUid: string;
  creatorName: string;
  amount: number;
  walletAddress: string;
}): Promise<string> {
  const amount = Math.floor(Number(params.amount));
  if (!Number.isFinite(amount) || amount < 10) {
    throw new Error('Minimum withdrawal is 10 USDC.');
  }
  const walletAddress = (params.walletAddress || '').trim();
  if (walletAddress.length < 20 || walletAddress.length > 100) {
    throw new Error('Add your USDC payout wallet address first.');
  }
  // Created server-side only: the API verifies the Firebase token,
  // the 10 USDC minimum, and the available balance (approved rewards
  // minus paid minus pending requests). Direct client creates are
  // blocked in firestore.rules.
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) throw new Error('Sign in again to request a payout.');
  const res = await fetch('/api/create-payout-request', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ amount, walletAddress }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'Could not create the payout request. Try again.');
  }
  return data.payoutId as string;
}

/** A creator's own payout (withdrawal) requests, newest first. */
export async function fetchCreatorPayoutRequests(
  creatorUid: string
): Promise<PayoutRequest[]> {
  try {
    const q = query(
      collection(db, 'payoutRequests'),
      where('creatorUid', '==', creatorUid),
      limit(50)
    );
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => d.data() as PayoutRequest);
    const ts = (v: any) =>
      typeof v?.toMillis === 'function' ? v.toMillis() : 0;
    return rows.sort((a, b) => ts(b.createdAt) - ts(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'payoutRequests');
  }
}

export async function fetchCreatorMetrics(creatorUid: string): Promise<MetricRecord[]> {
  try {
    const q = query(
      collection(db, 'metricRecords'),
      where('creatorUid', '==', creatorUid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MetricRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'metricRecords');
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      isRead: true,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

// ---------- ADMIN HELPERS & OPERATIONS ----------

async function writeNotificationAndLog(params: {
  actorUid: string;
  actorEmail: string;
  action: string;
  targetCollection: string;
  targetId: string;
  reason?: string;
  notification?: {
    recipientUid: string;
    title: string;
    message: string;
    category: NotificationItem['category'];
    linkView?: string;
  };
}) {
  const batch = writeBatch(db);
  const logId = makeId('log');
  batch.set(
    doc(db, 'adminLogs', logId),
    cleanOptional({
      logId,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: params.action,
      targetCollection: params.targetCollection,
      targetId: params.targetId,
      reason: params.reason,
      createdAt: serverTimestamp(),
    })
  );
  if (params.notification) {
    const notifId = makeId('notif');
    batch.set(
      doc(db, 'notifications', notifId),
      cleanOptional({
        notificationId: notifId,
        recipientUid: params.notification.recipientUid,
        title: params.notification.title,
        message: params.notification.message,
        category: params.notification.category,
        linkView: params.notification.linkView,
        isRead: false,
        createdAt: serverTimestamp(),
      })
    );
  }
  await batch.commit();
}

export async function adminFetchCollection<T>(
  colName: string,
  pageSize = 100
): Promise<T[]> {
  try {
    const snap = await getDocs(query(collection(db, colName), limit(pageSize)));
    return snap.docs.map((d) => d.data() as T);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colName);
  }
}

export async function adminReviewCreatorApplication(params: {
  application: CreatorApplication;
  decision: 'approved' | 'rejected' | 'revision_requested';
  feedback?: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const { application, decision, feedback, adminUid, adminEmail } = params;
  const appRef = doc(db, 'creatorApplications', application.uid);
  const userRef = doc(db, 'users', application.uid);
  const profileRef = doc(db, 'profiles', application.uid);

  try {
    // Idempotent: approving an already-approved creator (double
    // click, two admins) must not send the notification twice.
    const currentSnap = await getDoc(appRef);
    if (currentSnap.exists() && currentSnap.data()?.status === decision) {
      return;
    }
    const batch = writeBatch(db);
    batch.update(
      appRef,
      cleanOptional({
        status: decision,
        adminFeedback: feedback || undefined,
        reviewedBy: adminUid,
        updatedAt: serverTimestamp(),
      })
    );
    batch.update(userRef, {
      creatorStatus: decision,
      updatedAt: serverTimestamp(),
    });

    if (decision === 'approved') {
      batch.set(
        profileRef,
        cleanOptional({
          uid: application.uid,
          username: application.username,
          displayName: application.displayName,
          avatarUrl: application.avatarUrl,
          country: application.country,
          niche: application.niche,
          showCountry: true,
          bio:
            application.bio && application.bio.trim().length >= 10
              ? application.bio.trim()
              : `Verified Web3 creator covering ${application.audienceSummary}.`,
          xUrl: application.xUrl,
          youtubeUrl: application.youtubeUrl,
          portfolioUrl: application.portfolioUrl || application.portfolioLinks?.[0],
          // Firestore rules cap profile specialty at 120 chars while the
          // application audience summary can be longer; an over-long value
          // fails rules validation and the whole approve batch is denied.
          specialty:
            application.audienceSummary.length > 120
              ? `${application.audienceSummary.slice(0, 117).trimEnd()}...`
              : application.audienceSummary,
          reviewedAudienceSize: application.estimatedFollowers,
          lastReviewedAt: serverTimestamp(),
          creatorScore: 0,
          weeklyScore: 0,
          monthlyScore: 0,
          verifiedViews: 0,
          verifiedEngagement: 0,
          completedCampaigns: 0,
          isPublic: true,
          verificationStatus: 'approved',
          updatedAt: serverTimestamp(),
        })
      );
      // Contact handles go to the owner/admin-only private doc.
      batch.set(
        doc(db, 'profilePrivate', application.uid),
        cleanOptional({
          uid: application.uid,
          discord: application.discord,
          telegram: application.telegram,
          updatedAt: serverTimestamp(),
        }),
        { merge: true }
      );
    } else {
      // Rejected / revision requested: hide the profile from the public
      // site until the creator is approved again. Only when a profile
      // already exists — a creator rejected at first review has none yet,
      // and batch.update would fail on a missing doc.
      const profileSnap = await getDoc(profileRef);
      if (profileSnap.exists()) {
        batch.update(profileRef, {
          verificationStatus: decision,
          isPublic: false,
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();

    const notifTitle =
      decision === 'approved'
        ? 'Creator Verification Approved'
        : decision === 'revision_requested'
        ? 'Creator Application Needs Revision'
        : 'Creator Application Rejected';

    const notifMsg =
      decision === 'approved'
        ? 'Your creator profile is now live. You can apply to active AkatsukiLabs campaigns.'
        : feedback || `Your creator application status was updated to ${decision}.`;

    await writeNotificationAndLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: `CREATOR_VERIFICATION_${decision.toUpperCase()}`,
      targetCollection: 'creatorApplications',
      targetId: application.uid,
      reason: feedback,
      notification: {
        recipientUid: application.uid,
        title: notifTitle,
        message: notifMsg,
        category: 'verification',
        linkView: 'dashboard',
      },
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `creatorApplications/${application.uid}`);
  }
}

export async function adminToggleCreatorSuspension(params: {
  profile: CreatorProfile;
  suspend: boolean;
  reason: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'profiles', params.profile.uid), {
      verificationStatus: params.suspend ? 'suspended' : 'approved',
      isPublic: !params.suspend,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', params.profile.uid), {
      accountStatus: params.suspend ? 'suspended' : 'active',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: params.suspend ? 'SUSPEND_CREATOR' : 'UNSUSPEND_CREATOR',
      targetCollection: 'profiles',
      targetId: params.profile.uid,
      reason: params.reason,
      notification: {
        recipientUid: params.profile.uid,
        title: params.suspend ? 'Account Suspended' : 'Account Reinstated',
        message: params.reason,
        category: 'system',
      },
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${params.profile.uid}`);
  }
}

// Permanently delete a creator and every record tied to them: public
// profile, application, account doc, tracked X profile + snapshots and
// manual metrics + history. After this nothing of theirs shows anywhere
// on the site, and signing in again with any X account starts fresh —
// no old username or details can come back. Irreversible.
export async function adminDeleteCreator(params: {
  profile: CreatorProfile;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const uid = params.profile.uid;
  if (uid === params.adminUid) {
    throw new Error('You cannot delete your own account.');
  }
  try {
    const refs = [
      doc(db, 'profiles', uid),
      doc(db, 'profilePrivate', uid),
      doc(db, 'creatorApplications', uid),
      doc(db, 'users', uid),
      doc(db, 'creators', uid),
      doc(db, 'manualCreatorMetrics', uid),
    ];
    for (const sub of [
      collection(db, 'creators', uid, 'snapshots'),
      collection(db, 'manualCreatorMetrics', uid, 'history'),
    ]) {
      const snap = await getDocs(sub);
      snap.docs.forEach((d) => refs.push(d.ref));
    }
    // Firestore batches cap at 500 writes; chunk to stay safe.
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: 'DELETE_CREATOR',
      targetCollection: 'profiles',
      targetId: uid,
      reason: `Deleted creator @${params.profile.username} and all their data`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `profiles/${uid}`);
  }
}

export async function adminSaveManualCreatorMetrics(params: {
  uid: string;
  xHandle: string;
  views7d: number;
  likes7d: number;
  replies7d: number;
  reposts7d: number;
  postsChecked: number;
  postIds: string[];
  notes?: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const integerFields = [
    params.views7d,
    params.likes7d,
    params.replies7d,
    params.reposts7d,
    params.postsChecked,
  ];
  if (integerFields.some((value) => !Number.isInteger(value) || value < 0)) {
    throw new Error('Manual metrics must be non-negative whole numbers.');
  }
  const postIds = [...new Set(params.postIds.map((id) => id.trim()).filter(Boolean))];
  if (postIds.length > 200) {
    throw new Error('At most 200 post IDs can be stored for one manual check.');
  }

  const checkedAt = new Date();
  const historyDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(checkedAt);
  const data = cleanOptional({
    uid: params.uid,
    xHandle: params.xHandle.replace(/^@/, '').trim().toLowerCase(),
    views7d: params.views7d,
    likes7d: params.likes7d,
    replies7d: params.replies7d,
    reposts7d: params.reposts7d,
    engagement7d: params.likes7d + params.replies7d + params.reposts7d,
    postsChecked: params.postsChecked,
    postIds,
    checkedAt,
    checkedBy: params.adminEmail || params.adminUid,
    source: 'manual-x-profile',
    notes: params.notes?.trim() || undefined,
    updatedAt: serverTimestamp(),
  });

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'manualCreatorMetrics', params.uid), data);
    batch.set(
      doc(db, 'manualCreatorMetrics', params.uid, 'history', historyDate),
      data,
    );
    await batch.commit();
    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: 'MANUAL_CREATOR_METRICS_UPDATE',
      targetCollection: 'manualCreatorMetrics',
      targetId: params.uid,
      reason: `7d views ${params.views7d}, engagement ${params.likes7d + params.replies7d + params.reposts7d}, posts checked ${params.postsChecked}`,
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `manualCreatorMetrics/${params.uid}`,
    );
  }
}

export async function adminSaveManualSiteMetrics(params: {
  views7d: number;
  likes7d: number;
  replies7d: number;
  reposts7d: number;
  postsChecked: number;
  creatorsCount: number;
  notes?: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const integerFields = [
    params.views7d,
    params.likes7d,
    params.replies7d,
    params.reposts7d,
    params.postsChecked,
    params.creatorsCount,
  ];
  if (
    integerFields.some((value) => !Number.isInteger(value) || value < 0) ||
    params.creatorsCount === 0
  ) {
    throw new Error('Manual site metrics must be non-negative whole numbers.');
  }

  const checkedAt = new Date();
  const historyDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(checkedAt);
  const data = cleanOptional({
    views7d: params.views7d,
    likes7d: params.likes7d,
    replies7d: params.replies7d,
    reposts7d: params.reposts7d,
    engagement7d: params.likes7d + params.replies7d + params.reposts7d,
    postsChecked: params.postsChecked,
    creatorsCount: params.creatorsCount,
    checkedAt,
    checkedBy: params.adminEmail || params.adminUid,
    source: 'manual-x-profile',
    notes: params.notes?.trim() || undefined,
    updatedAt: serverTimestamp(),
  });

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'manualSiteMetrics', 'global'), data);
    batch.set(
      doc(db, 'manualSiteMetrics', 'global', 'history', historyDate),
      data,
    );
    await batch.commit();
    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: 'MANUAL_SITE_METRICS_UPDATE',
      targetCollection: 'manualSiteMetrics',
      targetId: 'global',
      reason: `7d views ${params.views7d}, engagement ${params.likes7d + params.replies7d + params.reposts7d}, posts checked ${params.postsChecked}, creators ${params.creatorsCount}`,
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      'manualSiteMetrics/global',
    );
  }
}

export async function adminSaveProject(params: {
  existingId?: string;
  data: Omit<Project, 'projectId' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  adminUid: string;
  adminEmail: string;
}): Promise<string> {
  const projectId = params.existingId || makeId('proj');
  const ref = doc(db, 'projects', projectId);
  try {
    if (params.existingId) {
      await updateDoc(
        ref,
        cleanOptional({
          ...params.data,
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      await setDoc(
        ref,
        cleanOptional({
          ...params.data,
          projectId,
          createdBy: params.adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: params.existingId ? 'UPDATE_PROJECT' : 'CREATE_PROJECT',
      targetCollection: 'projects',
      targetId: projectId,
      reason: params.data.name,
    });
    return projectId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `projects/${projectId}`);
  }
}

// Permanently delete a partner project plus the partnership
// application(s) that were converted into it
// (projectApplications.convertedProjectId == projectId). Full-admin
// only, mirroring campaign delete: the UI hides the button for
// moderators and firestore.rules restricts projects delete to
// isFullAdmin(). Blocked while any campaign still references the
// project — campaigns carry reward money and must be deleted first
// (Admin → Campaigns), never orphaned or cascade-deleted here.
// Irreversible.
export async function adminDeleteProject(params: {
  project: Project;
  adminUid: string;
  adminEmail: string;
}): Promise<{ deletedApplications: number }> {
  const { projectId, name } = params.project;
  try {
    const campaignsSnap = await getDocs(
      query(collection(db, 'campaigns'), where('projectId', '==', projectId))
    );
    if (!campaignsSnap.empty) {
      throw new Error(
        `Cannot delete "${name}": ${campaignsSnap.size} campaign(s) still use this project. Delete those campaigns first (Admin → Campaigns), then delete the project.`
      );
    }
    const appsSnap = await getDocs(
      query(
        collection(db, 'projectApplications'),
        where('convertedProjectId', '==', projectId)
      )
    );
    const refs = [
      doc(db, 'projects', projectId),
      ...appsSnap.docs.map((d) => d.ref),
    ];
    // Firestore batches cap at 500 writes; chunk to stay safe.
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: 'DELETE_PROJECT',
      targetCollection: 'projects',
      targetId: projectId,
      reason: `Deleted project "${name}" and ${appsSnap.size} linked partnership application(s)`,
    });
    return { deletedApplications: appsSnap.size };
  } catch (err) {
    // Keep the plain-language campaign block readable in the toast.
    if (err instanceof Error && err.message.startsWith('Cannot delete')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}`);
  }
}

// Permanently delete one partnership application. Only the
// application doc is removed: if it was already converted, the
// draft campaign (or legacy project) stays.
// Gated by the project_apps.review permission in firestore.rules,
// same as reviewing. Irreversible.
export async function adminDeleteProjectApplication(params: {
  application: ProjectApplication;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const { applicationId, projectName, convertedProjectId, convertedCampaignId } =
    params.application;
  try {
    await deleteDoc(doc(db, 'projectApplications', applicationId));
    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: 'DELETE_PROJECT_APPLICATION',
      targetCollection: 'projectApplications',
      targetId: applicationId,
      reason: convertedCampaignId
        ? `Deleted partnership application "${projectName}" (converted draft campaign ${convertedCampaignId} kept)`
        : convertedProjectId
          ? `Deleted partnership application "${projectName}" (converted project ${convertedProjectId} kept)`
          : `Deleted partnership application "${projectName}"`,
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `projectApplications/${applicationId}`
    );
  }
}

export async function adminDeleteNotification(params: {
  notification: NotificationItem;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const { notificationId, title, recipientUid } = params.notification;
  try {
    await deleteDoc(doc(db, 'notifications', notificationId));
    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: 'DELETE_NOTIFICATION',
      targetCollection: 'notifications',
      targetId: notificationId,
      reason: `Deleted notification "${title}" (recipient ${recipientUid})`,
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `notifications/${notificationId}`
    );
  }
}

export async function adminSendCustomNotification(params: {
  recipientUids: string[];
  title: string;
  message: string;
  linkView?: string;
  adminUid: string;
  adminEmail: string;
}): Promise<{ sent: number }> {
  const title = params.title.trim().slice(0, 140);
  const message = params.message.trim().slice(0, 500);
  const linkView = params.linkView?.trim().slice(0, 80) || undefined;
  const recipients = [...new Set(params.recipientUids.filter(Boolean))];
  if (title.length < 2) throw new Error('Title is too short.');
  if (message.length < 2) throw new Error('Message is too short.');
  if (!recipients.length) throw new Error('No recipients selected.');
  try {
    // Firestore batches cap at 500 writes; chunk to stay safe.
    for (let i = 0; i < recipients.length; i += 400) {
      const batch = writeBatch(db);
      recipients.slice(i, i + 400).forEach((recipientUid) => {
        const notifId = makeId('notif');
        batch.set(
          doc(db, 'notifications', notifId),
          cleanOptional({
            notificationId: notifId,
            recipientUid,
            title,
            message,
            category: 'system',
            linkView,
            isRead: false,
            createdAt: serverTimestamp(),
          })
        );
      });
      await batch.commit();
    }
    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: 'SEND_CUSTOM_NOTIFICATION',
      targetCollection: 'notifications',
      targetId: recipients.length === 1 ? recipients[0] : 'broadcast',
      reason: `Sent custom notification "${title}" to ${recipients.length} recipient(s)`,
    });
    return { sent: recipients.length };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'notifications');
  }
}

export async function adminUpdateProjectApplication(params: {
  application: ProjectApplication;
  status: ProjectApplicationStatus;
  adminNotes?: string;
  /** Approve & convert: create a DRAFT campaign prefilled with the
   *  application's brand details (no separate Partner Project).
   *  Staff then finish reward/dates/tasks in Admin → Campaigns and
   *  publish. Requires campaigns.manage (rules) like any campaign
   *  create; reward pool starts at 0 — never invented from the
   *  application's budget range text. */
  convertToDraftCampaign?: boolean;
  adminUid: string;
  adminEmail: string;
}): Promise<{ convertedCampaignId?: string }> {
  try {
    // Idempotent: same status again (double click / two admins) must not
    // log or notify twice.
    const currentSnap = await getDoc(
      doc(db, 'projectApplications', params.application.applicationId)
    );
    if (
      currentSnap.exists() &&
      (currentSnap.data() as ProjectApplication).status === params.status &&
      !params.convertToDraftCampaign
    ) {
      return {
        convertedCampaignId:
          (currentSnap.data() as ProjectApplication).convertedCampaignId,
      };
    }
    let convertedCampaignId = params.application.convertedCampaignId;
    if (params.convertToDraftCampaign && !convertedCampaignId) {
      const app = params.application;
      const day = 24 * 60 * 60 * 1000;
      const iso = (offsetDays: number) =>
        new Date(Date.now() + offsetDays * day).toISOString().slice(0, 10);
      const summary = app.description.slice(0, 500);
      convertedCampaignId = await adminSaveCampaign({
        data: {
          projectName: app.projectName.slice(0, 120),
          projectWebsite: app.website || undefined,
          projectXUrl: app.xUrl || undefined,
          projectDiscord: app.discord,
          projectTelegram: app.telegram,
          projectCategory: 'Web3 Partner',
          projectDescription: app.description.slice(0, 2000),
          title: `${app.projectName} Creator Campaign`.slice(0, 140),
          summary,
          goals: app.objectives.slice(0, 2000),
          eligibility: 'Approved AkatsukiLabs creators.',
          requirements: [
            `Target audience: ${app.targetAudience}`,
            app.additionalNotes ? `Notes: ${app.additionalNotes}` : '',
            `Timeline: ${app.timeline}`,
            `Budget range: ${app.budgetRange} ${app.currency} (confirm reward pool before publishing)`,
          ]
            .filter(Boolean)
            .join('\n')
            .slice(0, 2000),
          rewardPool: 0,
          currency: (app.currency || 'USDC').slice(0, 20),
          rewardTerms: 'To be confirmed with partner before publishing.',
          platforms: (app.desiredPlatforms?.length
            ? app.desiredPlatforms
            : ['X']
          ).slice(0, 6),
          maxSlots: 20,
          status: 'draft',
          startDate: iso(0),
          endDate: iso(30),
          applicationDeadline: iso(14),
          audienceType: 'all',
          eligibilityRules: { countries: [], niches: [], minFollowers: 0 },
          sendNotification: false,
        },
        selectedCreatorIds: [],
        adminUid: params.adminUid,
        adminEmail: params.adminEmail,
      });
    }
    await updateDoc(
      doc(db, 'projectApplications', params.application.applicationId),
      cleanOptional({
        status: params.status,
        adminNotes: params.adminNotes,
        convertedCampaignId,
        updatedAt: serverTimestamp(),
      })
    );
    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: `PARTNERSHIP_${params.status.toUpperCase()}`,
      targetCollection: 'projectApplications',
      targetId: params.application.applicationId,
      reason: params.adminNotes || params.application.projectName,
    });
    return { convertedCampaignId };
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `projectApplications/${params.application.applicationId}`
    );
  }
}

export async function adminSaveCampaign(params: {
  existingCampaign?: Campaign;
  data: {
    /** Legacy Partner Project link; brand fields below are primary. */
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
    status: CampaignStatus;
    pinned?: boolean;
    startDate: string;
    endDate: string;
    applicationDeadline: string;
    audienceType?: CampaignAudienceType;
    eligibilityRules?: CampaignEligibilityRules;
    sendNotification?: boolean;
  };
  /** Private selected list — stored in campaignAudience/{id} (staff-only),
   *  never on the campaign doc. */
  selectedCreatorIds?: string[];
  /** Creators the admin UI computed as eligible (selected AND rules).
   *  Notified when data.sendNotification is on and the campaign is
   *  saved as active/upcoming. */
  notifyCreatorIds?: string[];
  /** Campaign tasks to sync into the private campaignTasks
   *  collection. Undefined = leave existing tasks untouched;
   *  an array (possibly empty) replaces the campaign's task set. */
  tasks?: CampaignTask[];
  adminUid: string;
  adminEmail: string;
}): Promise<string> {
  const campaignId = params.existingCampaign?.campaignId || makeId('camp');
  const ref = doc(db, 'campaigns', campaignId);
  try {
    if (params.existingCampaign) {
      await updateDoc(
        ref,
        cleanOptional({
          ...params.data,
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      await setDoc(
        ref,
        cleanOptional({
          ...params.data,
          campaignId,
          filledSlots: 0,
          createdBy: params.adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
    // Selected list: private staff-only doc. Written on every save so
    // switching back to "all" clears the previous selection.
    await setDoc(doc(db, 'campaignAudience', campaignId), {
      campaignId,
      selectedCreatorIds:
        params.data.audienceType === 'selected'
          ? [...new Set(params.selectedCreatorIds || [])]
          : [],
      updatedBy: params.adminUid,
      updatedAt: serverTimestamp(),
    });
    if (params.tasks !== undefined) {
      await adminSyncCampaignTasks({
        campaignId,
        tasks: params.tasks,
        adminUid: params.adminUid,
      });
    }
    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: params.existingCampaign ? 'UPDATE_CAMPAIGN' : 'CREATE_CAMPAIGN',
      targetCollection: 'campaigns',
      targetId: campaignId,
      reason: `${params.data.title} (${params.data.status})`,
    });
    // Notify only creators who are selected (when audience=selected)
    // AND meet the eligibility rules — computed by the admin UI from
    // approved profiles + server-synced followers, passed in here.
    if (
      params.data.sendNotification &&
      (params.data.status === 'active' || params.data.status === 'upcoming') &&
      params.notifyCreatorIds &&
      params.notifyCreatorIds.length > 0
    ) {
      const recipients = [...new Set(params.notifyCreatorIds)];
      for (let i = 0; i < recipients.length; i += 400) {
        const batch = writeBatch(db);
        for (const recipientUid of recipients.slice(i, i + 400)) {
          const notifId = makeId('notif');
          batch.set(doc(db, 'notifications', notifId), {
            notificationId: notifId,
            recipientUid,
            title: `New campaign: ${params.data.title}`,
            message: `${params.data.projectName} is running a creator campaign you are eligible for. Open your dashboard to apply.`,
            category: 'campaign',
            linkView: 'dashboard',
            isRead: false,
            createdAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    }
    return campaignId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `campaigns/${campaignId}`);
  }
}


// ---------- CAMPAIGN TASKS (private briefs) ----------

/**
 * Tasks for one campaign. Rules allow this read only for staff and
 * creators with an approved application for the campaign.
 */
export async function fetchCampaignTasks(
  campaignId: string
): Promise<CampaignTask[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'campaignTasks'), where('campaignId', '==', campaignId), limit(100))
    );
    return snap.docs
      .map((d) => d.data() as CampaignTask)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'campaignTasks');
  }
}

/** Staff: every task (admin campaign form + submissions filter). */
export async function adminFetchCampaignTasks(): Promise<CampaignTask[]> {
  try {
    const snap = await getDocs(query(collection(db, 'campaignTasks'), limit(500)));
    return snap.docs
      .map((d) => d.data() as CampaignTask)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'campaignTasks');
  }
}

/**
 * Replace a campaign's task set: upsert the given tasks, delete ones
 * removed in the form. Task reward money is full-admin only in
 * firestore.rules (moderators keep the existing amount).
 */
export async function adminSyncCampaignTasks(params: {
  campaignId: string;
  tasks: CampaignTask[];
  adminUid: string;
}): Promise<void> {
  const existingSnap = await getDocs(
    query(collection(db, 'campaignTasks'), where('campaignId', '==', params.campaignId))
  );
  const keepIds = new Set(params.tasks.map((t) => t.taskId));
  const batch = writeBatch(db);
  existingSnap.docs.forEach((d) => {
    if (!keepIds.has(d.id)) batch.delete(d.ref);
  });
  params.tasks.forEach((task, i) => {
    const existing = existingSnap.docs.find((d) => d.id === task.taskId);
    batch.set(
      doc(db, 'campaignTasks', task.taskId),
      cleanOptional({
        taskId: task.taskId,
        campaignId: params.campaignId,
        title: task.title,
        instructions: task.instructions,
        hashtags: task.hashtags?.length ? task.hashtags : undefined,
        mentions: task.mentions?.length ? task.mentions : undefined,
        dos: task.dos || undefined,
        donts: task.donts || undefined,
        referenceLinks: task.referenceLinks?.length ? task.referenceLinks : undefined,
        deadline: task.deadline,
        postsRequired: task.postsRequired,
        rewardAmount: task.rewardAmount,
        rewardCurrency: task.rewardCurrency || undefined,
        sortOrder: i,
        createdBy: existing
          ? ((existing.data() as CampaignTask).createdBy || params.adminUid)
          : params.adminUid,
        createdAt: existing
          ? ((existing.data() as CampaignTask).createdAt || serverTimestamp())
          : serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });
  await batch.commit();
}

export function makeCampaignTaskId(): string {
  return makeId('task');
}

/**
 * Wallet addresses for admin submission review, read at display time
 * from profilePrivate (never stored on submission docs). Rules allow
 * this read only for the owner and staff with rewards.manage — call
 * only when the signed-in staff member has that permission.
 */
export async function adminFetchWalletAddresses(
  uids: string[]
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  await Promise.all(
    [...new Set(uids)].map(async (uid) => {
      try {
        const snap = await getDoc(doc(db, 'profilePrivate', uid));
        const wallet = snap.exists()
          ? (snap.data() as { walletAddress?: unknown }).walletAddress
          : undefined;
        if (typeof wallet === 'string' && wallet) out[uid] = wallet;
      } catch {
        // No permission / no doc: wallet stays hidden.
      }
    })
  );
  return out;
}

/** Staff-only read of the private selected-creator list. */
export async function adminFetchCampaignAudience(
  campaignId: string
): Promise<string[]> {
  try {
    const snap = await getDoc(doc(db, 'campaignAudience', campaignId));
    if (!snap.exists()) return [];
    const ids = (snap.data() as { selectedCreatorIds?: unknown }).selectedCreatorIds;
    return Array.isArray(ids) ? ids.filter((v): v is string => typeof v === 'string') : [];
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `campaignAudience/${campaignId}`);
  }
}

/**
 * Staff-only country/niche correction. Creators cannot change these
 * after approval (they are campaign-eligibility inputs); the profile
 * edit path and firestore.rules both block creator edits.
 */
export async function adminUpdateCreatorCountryNiche(params: {
  uid: string;
  country?: string;
  niche?: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  try {
    const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (params.country !== undefined) patch.country = params.country;
    if (params.niche !== undefined) patch.niche = params.niche;
    await updateDoc(doc(db, 'profiles', params.uid), patch);
    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: 'UPDATE_CREATOR_COUNTRY_NICHE',
      targetCollection: 'profiles',
      targetId: params.uid,
      reason: `country=${params.country ?? '—'} niche=${params.niche ?? '—'}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${params.uid}`);
  }
}

export async function adminToggleCampaignPin(params: {
  campaign: Campaign;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const ref = doc(db, 'campaigns', params.campaign.campaignId);
  try {
    await updateDoc(ref, {
      pinned: !params.campaign.pinned,
      updatedAt: serverTimestamp(),
    });
    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: params.campaign.pinned ? 'UNPIN_CAMPAIGN' : 'PIN_CAMPAIGN',
      targetCollection: 'campaigns',
      targetId: params.campaign.campaignId,
      reason: params.campaign.title,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `campaigns/${params.campaign.campaignId}`);
  }
}

export async function adminToggleCreatorPin(params: {
  profile: CreatorProfile;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const ref = doc(db, 'profiles', params.profile.uid);
  try {
    await updateDoc(ref, {
      pinned: !params.profile.pinned,
      updatedAt: serverTimestamp(),
    });
    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: params.profile.pinned ? 'UNPIN_CREATOR' : 'PIN_CREATOR',
      targetCollection: 'profiles',
      targetId: params.profile.uid,
      reason: params.profile.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `profiles/${params.profile.uid}`);
  }
}

export async function adminDeleteCampaign(params: {
  campaignId: string;
  campaignTitle: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'campaigns', params.campaignId));
    batch.delete(doc(db, 'campaignAudience', params.campaignId));
    const appsSnap = await getDocs(
      query(
        collection(db, 'campaignApplications'),
        where('campaignId', '==', params.campaignId)
      )
    );
    appsSnap.docs.forEach((d) => batch.delete(d.ref));
    const tasksSnap = await getDocs(
      query(
        collection(db, 'campaignTasks'),
        where('campaignId', '==', params.campaignId)
      )
    );
    tasksSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: 'DELETE_CAMPAIGN',
      targetCollection: 'campaigns',
      targetId: params.campaignId,
      reason: params.campaignTitle,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `campaigns/${params.campaignId}`);
  }
}

export async function adminReviewCampaignApplication(params: {
  application: CampaignApplication;
  decision: 'approved' | 'rejected';
  feedback?: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const appRef = doc(db, 'campaignApplications', params.application.appId);
  const campRef = doc(db, 'campaigns', params.application.campaignId);

  try {
    await runTransaction(db, async (tx) => {
      const appSnap = await tx.get(appRef);
      const campSnap = await tx.get(campRef);
      if (!appSnap.exists() || !campSnap.exists()) {
        throw new Error('Application or campaign not found.');
      }
      const currentApp = appSnap.data() as CampaignApplication;
      const currentCamp = campSnap.data() as Campaign;

      if (params.decision === 'approved' && currentApp.status !== 'approved') {
        if (currentCamp.filledSlots >= currentCamp.maxSlots) {
          throw new Error('Campaign has reached maximum creator slots.');
        }
        tx.update(campRef, {
          filledSlots: currentCamp.filledSlots + 1,
          updatedAt: serverTimestamp(),
        });
      } else if (params.decision === 'rejected' && currentApp.status === 'approved') {
        tx.update(campRef, {
          filledSlots: Math.max(0, currentCamp.filledSlots - 1),
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(
        appRef,
        cleanOptional({
          status: params.decision,
          adminFeedback: params.feedback,
          reviewedBy: params.adminUid,
          updatedAt: serverTimestamp(),
        })
      );
    });

    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: `CAMPAIGN_APP_${params.decision.toUpperCase()}`,
      targetCollection: 'campaignApplications',
      targetId: params.application.appId,
      reason: params.feedback,
      notification: {
        recipientUid: params.application.creatorUid,
        title:
          params.decision === 'approved'
            ? `You're selected for ${params.application.campaignTitle}`.slice(0, 140)
            : `Application Update: ${params.application.campaignTitle}`,
        message:
          params.decision === 'approved'
            ? 'Open your campaign brief to see the task and submit your post.'
            : params.feedback || 'Your campaign application was not selected.',
        category: 'campaign',
        // Deep-link into the private brief; the dashboard checks the
        // approved application before rendering anything. linkView is
        // capped at 80 chars in firestore.rules.
        linkView:
          params.decision === 'approved' &&
          `campaign-brief:${params.application.campaignId}`.length <= 80
            ? `campaign-brief:${params.application.campaignId}`
            : 'dashboard',
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('maximum creator slots')) {
      throw err;
    }
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `campaignApplications/${params.application.appId}`
    );
  }
}

export async function adminReviewSubmissionAndMetrics(params: {
  submission: Submission;
  decision: SubmissionStatus;
  feedback?: string;
  metrics?: {
    views: number;
    likes: number;
    comments: number;
    shares: number;
    clicks: number;
    recordedDate: string;
    notes?: string;
  };
  settings: PlatformSettings;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  const { submission, decision, feedback, metrics, settings, adminUid, adminEmail } = params;
  const subRef = doc(db, 'submissions', submission.submissionId);
  const profileRef = doc(db, 'profiles', submission.creatorUid);

  try {
    const nextHistory: SubmissionHistoryEntry[] = [
      ...(submission.statusHistory || []).slice(-18),
      {
        status: decision,
        timestamp: new Date().toISOString(),
        actor: adminEmail,
        note: feedback || `Status updated to ${decision}`,
      },
    ];

    const views = metrics ? metrics.views : submission.verifiedViews;
    const likes = metrics ? metrics.likes : submission.verifiedLikes;
    const comments = metrics ? metrics.comments : submission.verifiedComments;
    const shares = metrics ? metrics.shares : submission.verifiedShares;
    const clicks = metrics ? metrics.clicks : submission.verifiedClicks;
    const engagementTotal = computeEngagementTotal({ likes, comments, shares });
    const engagementRate = computeEngagementRate(views, engagementTotal);

    const batch = writeBatch(db);
    batch.update(
      subRef,
      cleanOptional({
        status: decision,
        adminFeedback: feedback,
        statusHistory: nextHistory,
        verifiedViews: decision === 'approved' ? views : submission.verifiedViews,
        verifiedLikes: decision === 'approved' ? likes : submission.verifiedLikes,
        verifiedComments: decision === 'approved' ? comments : submission.verifiedComments,
        verifiedShares: decision === 'approved' ? shares : submission.verifiedShares,
        verifiedClicks: decision === 'approved' ? clicks : submission.verifiedClicks,
        verifiedEngagement:
          decision === 'approved' ? engagementTotal : submission.verifiedEngagement,
        updatedAt: serverTimestamp(),
      })
    );

    if (decision === 'approved' && metrics) {
      const recordId = makeId('metric');
      batch.set(
        doc(db, 'metricRecords', recordId),
        cleanOptional({
          recordId,
          submissionId: submission.submissionId,
          campaignId: submission.campaignId,
          creatorUid: submission.creatorUid,
          views,
          likes,
          comments,
          shares,
          clicks,
          engagementTotal,
          engagementRate,
          recordedDate: metrics.recordedDate,
          verifiedBy: adminUid,
          notes: metrics.notes,
          createdAt: serverTimestamp(),
        })
      );
    }

    await batch.commit();

    // Recalculate verified profile aggregates from all approved submissions for this creator
    if (decision === 'approved') {
      const approvedSubs = await fetchApprovedSubmissionsForCampaignOrCreator({
        creatorUid: submission.creatorUid,
      });
      const totals = approvedSubs.reduce(
        (acc, s) => {
          acc.views += s.verifiedViews;
          acc.likes += s.verifiedLikes;
          acc.comments += s.verifiedComments;
          acc.shares += s.verifiedShares;
          acc.engagement += s.verifiedEngagement;
          acc.campaigns.add(s.campaignId);
          return acc;
        },
        {
          views: 0,
          likes: 0,
          comments: 0,
          shares: 0,
          engagement: 0,
          campaigns: new Set<string>(),
        }
      );

      const score = computeCreatorScore(
        {
          views: totals.views,
          likes: totals.likes,
          comments: totals.comments,
          shares: totals.shares,
          completedCampaigns: totals.campaigns.size,
        },
        settings
      );

      await updateDoc(profileRef, {
        verifiedViews: totals.views,
        verifiedEngagement: totals.engagement,
        completedCampaigns: totals.campaigns.size,
        creatorScore: score,
        weeklyScore: Math.round(score * 0.25),
        monthlyScore: Math.round(score * 0.65),
        updatedAt: serverTimestamp(),
      });
    }

    await writeNotificationAndLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: `SUBMISSION_${decision.toUpperCase()}`,
      targetCollection: 'submissions',
      targetId: submission.submissionId,
      reason: feedback,
      notification: {
        recipientUid: submission.creatorUid,
        title: `Submission ${decision.replace('_', ' ')}`,
        message:
          feedback ||
          `Your submission for ${submission.campaignTitle} was marked ${decision.replace('_', ' ')}.`,
        category: 'submission',
        linkView: 'dashboard',
      },
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `submissions/${submission.submissionId}`);
  }
}

export async function adminSaveReward(params: {
  existingReward?: Reward;
  data: {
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
  };
  adminUid: string;
  adminEmail: string;
}): Promise<string> {
  const rewardId = params.existingReward?.rewardId || makeId('rew');
  const ref = doc(db, 'rewards', rewardId);
  try {
    if (params.existingReward) {
      await updateDoc(
        ref,
        cleanOptional({
          ...params.data,
          updatedBy: params.adminUid,
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      await setDoc(
        ref,
        cleanOptional({
          ...params.data,
          rewardId,
          updatedBy: params.adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: `REWARD_${params.data.status.toUpperCase()}`,
      targetCollection: 'rewards',
      targetId: rewardId,
      reason: `${params.data.amount} ${params.data.currency}`,
      notification: {
        recipientUid: params.data.creatorUid,
        title: `Reward Update: ${params.data.amount} ${params.data.currency}`,
        message: `Reward for ${params.data.campaignTitle} is now ${params.data.status}.`,
        category: 'reward',
        linkView: 'dashboard',
      },
    });
    return rewardId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rewards/${rewardId}`);
  }
}

export async function adminSavePlatformSettings(params: {
  settings: Omit<PlatformSettings, 'updatedBy' | 'updatedAt'>;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  try {
    await setDoc(doc(db, 'platformSettings', 'global'), {
      ...params.settings,
      updatedBy: params.adminUid,
      updatedAt: serverTimestamp(),
    });
    await writeNotificationAndLog({
      actorUid: params.adminUid,
      actorEmail: params.adminEmail,
      action: 'UPDATE_PLATFORM_SETTINGS',
      targetCollection: 'platformSettings',
      targetId: 'global',
      reason: 'Updated leaderboard scoring weights',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'platformSettings/global');
  }
}

export async function adminSeedInitialPlatformData(
  adminUid: string,
  adminEmail: string
): Promise<void> {
  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'platformSettings', 'global'), {
      ...DEFAULT_PLATFORM_SETTINGS,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });

    const p1 = 'proj_aetheris_l2';
    const p2 = 'proj_verity_zk';
    batch.set(doc(db, 'projects', p1), {
      projectId: p1,
      name: 'Aetheris Rollup',
      website: 'https://aetheris.example.org',
      xUrl: 'https://x.com/aetherisl2',
      description:
        'High-throughput optimistic rollup built for institutional DeFi settlement and verifiable off-chain execution.',
      category: 'Layer 2 Infrastructure',
      status: 'active',
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'projects', p2), {
      projectId: p2,
      name: 'Verity ZK',
      website: 'https://verityzk.example.org',
      xUrl: 'https://x.com/verityzk',
      description:
        'Modular zero-knowledge proving network enabling private identity attestations and cross-chain state proofs.',
      category: 'ZK Infrastructure',
      status: 'active',
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'campaigns', 'camp_aetheris_mainnet'), {
      campaignId: 'camp_aetheris_mainnet',
      projectId: p1,
      projectName: 'Aetheris Rollup',
      title: 'Aetheris Mainnet Liquidity & Bridge Deep-Dive',
      summary:
        'Educate technical DeFi users on Aetheris sub-second settlement, gas abstraction, and canonical bridge mechanics.',
      goals:
        'Drive qualified developer and DeFi liquidity awareness ahead of the v2 liquidity epoch through long-form X threads and walkthrough videos.',
      eligibility:
        'Approved AkatsukiLabs creators with demonstrated DeFi, Layer-2, or protocol research experience.',
      requirements:
        '1 long-form X thread (8+ posts) with architecture diagrams OR 1 YouTube technical walkthrough (6+ minutes) tagging @aetherisl2.',
      bannerUrl: CAMPAIGN_L2_BANNER,
      rewardPool: 25000,
      currency: 'USDC',
      rewardTerms:
        'Base allocation of 600 USDC per approved deliverable plus performance tier bonuses based on verified impressions.',
      rewardDistribution: 'Admin-verified milestone payout in USDC',
      platforms: ['X', 'YouTube'],
      maxSlots: 25,
      filledSlots: 2,
      status: 'active',
      startDate: '2026-11-10',
      endDate: '2026-12-15',
      applicationDeadline: '2026-12-01',
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'campaigns', 'camp_verity_prover_testnet'), {
      campaignId: 'camp_verity_prover_testnet',
      projectId: p2,
      projectName: 'Verity ZK',
      title: 'Verity Prover Network Testnet Launch',
      summary:
        'Explain client-side ZK proof generation and node operator incentives to Web3 builders and infrastructure researchers.',
      goals:
        'Attract 1,500+ testnet prover setups and establish clear educational documentation across community channels.',
      eligibility:
        'Verified technical writers, ZK researchers, and developer-focused video educators.',
      requirements:
        'Step-by-step prover setup thread or tutorial article with verifiable testnet deployment transaction link.',
      bannerUrl: CAMPAIGN_ZK_BANNER,
      rewardPool: 18000,
      currency: 'USDC',
      rewardTerms:
        'Fixed 500 USDC per approved guide plus top-5 engagement pool share.',
      rewardDistribution: 'Manual verification & settlement on completion',
      platforms: ['X', 'Substack', 'YouTube'],
      maxSlots: 20,
      filledSlots: 1,
      status: 'active',
      startDate: '2026-11-15',
      endDate: '2026-12-20',
      applicationDeadline: '2026-12-05',
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'profiles', 'seed_creator_aria'), {
      uid: 'seed_creator_aria',
      username: 'ariachen_eth',
      displayName: 'Aria Chen',
      avatarUrl: CREATOR_ARIA_AVATAR,
      country: 'Singapore',
      showCountry: true,
      bio: 'Protocol researcher dissecting Layer-2 rollups, MEV architecture, and tokenomics for institutional and builder audiences.',
      xUrl: 'https://x.com/ariachen_eth',
      youtubeUrl: 'https://youtube.com/@ariachen',
      portfolioUrl: 'https://ariachen.example.org',
      specialty: 'Protocol Research & X Threads',
      reviewedAudienceSize: 84500,
      lastReviewedAt: serverTimestamp(),
      creatorScore: 8420,
      weeklyScore: 1940,
      monthlyScore: 5210,
      verifiedViews: 412000,
      verifiedEngagement: 19400,
      completedCampaigns: 9,
      isPublic: true,
      verificationStatus: 'approved',
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'profiles', 'seed_creator_marcus'), {
      uid: 'seed_creator_marcus',
      username: 'marcus_onchain',
      displayName: 'Marcus Vance',
      avatarUrl: CREATOR_MARCUS_AVATAR,
      country: 'United Kingdom',
      showCountry: true,
      bio: 'Technical video producer creating deep-dive protocol walkthroughs, developer tooling benchmarks, and DeFi security breakdowns.',
      xUrl: 'https://x.com/marcus_onchain',
      youtubeUrl: 'https://youtube.com/@marcusonchain',
      portfolioUrl: 'https://marcusonchain.example.org',
      specialty: 'Technical Video & Walkthroughs',
      reviewedAudienceSize: 61200,
      lastReviewedAt: serverTimestamp(),
      creatorScore: 6890,
      weeklyScore: 1510,
      monthlyScore: 4180,
      verifiedViews: 328000,
      verifiedEngagement: 14850,
      completedCampaigns: 7,
      isPublic: true,
      verificationStatus: 'approved',
      updatedAt: serverTimestamp(),
    });

    const logId = makeId('log');
    batch.set(doc(db, 'adminLogs', logId), {
      logId,
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: 'SEED_INITIAL_DATA',
      targetCollection: 'platformSettings',
      targetId: 'global',
      reason: 'Seeded baseline projects, active campaigns, and initial creator profiles',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seed');
  }
}

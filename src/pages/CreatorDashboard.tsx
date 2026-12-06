import React, { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpRight,
  Award,
  Bell,
  Briefcase,
  Check,
  Copy,
  Eye,
  EyeOff,
  Heart,
  LayoutDashboard,
  LogOut,
  ShieldAlert,
  Trophy,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AppRoute,
  Campaign,
  CampaignApplication,
  CreatorProfile,
  MetricRecord,
  PayoutRequest,
  Reward,
  Submission,
} from '../types/builders';
import { useAuth } from '../context/AuthContext';
import {
  applyToCampaign,
  createCampaignSubmission,
  createPayoutRequest,
  fetchCreatorCampaignApplications,
  fetchCreatorMetrics,
  fetchCreatorPayoutRequests,
  fetchCreatorRewards,
  fetchCreatorSubmissions,
  fetchPublicCampaigns,
  fetchPublicProfiles,
  markNotificationRead,
  resubmitCampaignSubmission,
  submitCreatorApplication,
  updateOwnCreatorProfile,
  withdrawCampaignApplication,
} from '../services/firestoreService';
import {
  creatorApplicationSchema,
  formatNumberCompact,
  profileEditSchema,
  submissionSchema,
  walletAddressSchema,
} from '../lib/validation';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  FormField,
  inputBaseClass,
  LoadingRows,
  ResilientImage,
  StatusLabel,
  useToast,
} from '../components/ui/Primitives';
import { CreatorOnboardingForm } from '../components/auth/CreatorOnboardingForm';
import { ReviewCountdownGate } from '../components/dashboard/ReviewCountdownGate';
import { isPrivyXUser } from '../lib/privy';
import {
  getCreatorTrackedMap,
  unavatarUrl,
  type CreatorTrackedStats,
} from '../lib/creatorStats';

type CreatorTab =
  | 'overview'
  | 'verification'
  | 'profile'
  | 'programs'
  | 'applications'
  | 'campaigns'
  | 'submissions'
  | 'rewards'
  | 'leaderboard'
  | 'notifications'
  | 'settings';

/**
 * The sidebar shows AT MOST 5 menus. The 11 content tabs are grouped
 * under them — Campaigns and Profile each open a sub-tab pill bar inside
 * the main area. Notifications is not a menu: it lives on the bell in
 * the top bar. The tab itself stays the single source of truth for
 * which content renders, so every existing in-content navigation
 * (setTab('programs'), setTab('submissions'), …) keeps working.
 */
type DashSection = 'dashboard' | 'campaigns' | 'rewards' | 'profile' | 'leaderboard';

function sectionForTab(t: CreatorTab): DashSection | 'notifications' {
  switch (t) {
    case 'overview':
      return 'dashboard';
    case 'programs':
    case 'applications':
    case 'campaigns':
    case 'submissions':
      return 'campaigns';
    case 'rewards':
      return 'rewards';
    case 'profile':
    case 'verification':
    case 'settings':
      return 'profile';
    case 'leaderboard':
      return 'leaderboard';
    case 'notifications':
      return 'notifications';
  }
}

const TAB_META: Record<CreatorTab, { title: string; subtitle: string }> = {
  overview: {
    title: 'Dashboard',
    subtitle: 'Your wallet, X stats & campaign overview.',
  },
  verification: {
    title: 'Verification',
    subtitle: 'Your creator verification application.',
  },
  profile: {
    title: 'My Profile',
    subtitle: 'Control your public creator card.',
  },
  programs: {
    title: 'Explore Programs',
    subtitle: 'Apply directly to open AkatsukiLabs campaigns.',
  },
  applications: {
    title: 'My Applications',
    subtitle: 'Track review status or withdraw pending applications.',
  },
  campaigns: {
    title: 'My Campaigns',
    subtitle: 'Campaigns where your participation has been approved.',
  },
  submissions: {
    title: 'My Submissions',
    subtitle: 'Submit published content links and track verification feedback.',
  },
  rewards: {
    title: 'Rewards',
    subtitle: 'Reward allocations, payout statuses & withdrawal requests.',
  },
  leaderboard: {
    title: 'Leaderboard',
    subtitle: 'Where you stand among verified creators.',
  },
  notifications: {
    title: 'Notifications',
    subtitle: 'Updates on verification, campaigns, submissions & rewards.',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Account identity, email verification & session.',
  },
};

const SECTION_MENUS: {
  id: DashSection;
  label: string;
  icon: React.ComponentType<any>;
  defaultTab: CreatorTab;
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, defaultTab: 'overview' },
  { id: 'campaigns', label: 'Campaigns', icon: Briefcase, defaultTab: 'programs' },
  { id: 'rewards', label: 'Rewards', icon: Award, defaultTab: 'rewards' },
  { id: 'profile', label: 'Profile', icon: UserCheck, defaultTab: 'profile' },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy, defaultTab: 'leaderboard' },
];

const CAMPAIGN_SUB_TABS: { id: CreatorTab; label: string }[] = [
  { id: 'programs', label: 'Explore Programs' },
  { id: 'applications', label: 'My Applications' },
  { id: 'campaigns', label: 'My Campaigns' },
  { id: 'submissions', label: 'My Submissions' },
];

const PROFILE_SUB_TABS: { id: CreatorTab; label: string }[] = [
  { id: 'profile', label: 'My Profile' },
  { id: 'verification', label: 'Verification' },
  { id: 'settings', label: 'Settings' },
];

/** Shorten a wallet address for display: 0x1234…abcd. */
function truncateWallet(addr: string): string {
  const a = (addr || '').trim();
  return a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

interface CreatorDashboardProps {
  onNavigate: (route: AppRoute) => void;
  onSelectCampaign: (camp: Campaign) => void;
}

export function CreatorDashboard({
  onNavigate,
  onSelectCampaign,
}: CreatorDashboardProps) {
  const {
    firebaseUser,
    userAccount,
    creatorProfile,
    creatorApplication,
    notifications,
    unreadCount,
    isAdmin,
    resendVerificationEmail,
    refreshUserRecords,
    logout,
  } = useAuth();
  const { showToast } = useToast();

  // Sidebar avatar — fully automatic, never set by hand. Priority:
  //   1. the approved profile's X avatar (already X-swapped on load),
  //   2. the pending application's X avatar (unavatar URL from Join),
  //   3. the signed-in X user's stored X avatar (account doc, set at
  //      X sign-in) — only for X logins, never a Google photo,
  //   4. the X picture derived from any known username (unavatar).
  // Otherwise initials. A Google/Gmail photo is never shown.
  const sidebarAvatar =
    creatorProfile?.avatarUrl ||
    creatorApplication?.avatarUrl ||
    (isPrivyXUser(firebaseUser) ? userAccount?.photoURL || undefined : undefined) ||
    unavatarUrl(
      creatorProfile?.username ||
        creatorApplication?.xUsername ||
        creatorApplication?.username ||
        userAccount?.xUsername ||
        ''
    ) ||
    undefined;

  const [tab, setTab] = useState<CreatorTab>('overview');
  const [loadingData, setLoadingData] = useState(true);

  const [applications, setApplications] = useState<CampaignApplication[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [metrics, setMetrics] = useState<MetricRecord[]>([]);
  const [activeCampaigns, setActiveCampaigns] = useState<Campaign[]>([]);
  const [leaderboard, setLeaderboard] = useState<CreatorProfile[]>([]);

  // Verification Application Form State
  const [verForm, setVerForm] = useState({
    fullName: '',
    displayName: '',
    username: '',
    avatarUrl: '',
    country: '',
    bio: '',
    xUrl: '',
    discord: '',
    telegram: '',
    youtubeUrl: '',
    portfolioUrl: '',
    audienceSummary: '',
    estimatedFollowers: '5000',
    experience: '',
    portfolioLinksText: '',
    reason: '',
  });
  const [verErrors, setVerErrors] = useState<Record<string, string>>({});
  const [verBusy, setVerBusy] = useState(false);

  // Profile Edit State
  const [profForm, setProfForm] = useState({
    displayName: '',
    avatarUrl: '',
    country: '',
    showCountry: true,
    bio: '',
    xUrl: '',
    discord: '',
    telegram: '',
    youtubeUrl: '',
    portfolioUrl: '',
    specialty: '',
    walletAddress: '',
    isPublic: true,
  });
  const [profBusy, setProfBusy] = useState(false);

  // Submission Form State
  const [subForm, setSubForm] = useState({
    campaignId: '',
    postUrl: '',
    platform: 'X',
    caption: '',
    evidenceUrl: '',
  });
  const [editingSub, setEditingSub] = useState<Submission | null>(null);
  const [subErrors, setSubErrors] = useState<Record<string, string>>({});
  const [subBusy, setSubBusy] = useState(false);

  // Withdraw Confirm State
  const [withdrawTarget, setWithdrawTarget] = useState<CampaignApplication | null>(null);
  const [withdrawBusy, setWithdrawBusy] = useState(false);

  // Today's X stats (24h, from creator-stats.json) + payout requests.
  const [tracked, setTracked] = useState<Record<string, CreatorTrackedStats>>({});
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);

  // Receive / Send (withdraw) modals.
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [receiveInput, setReceiveInput] = useState('');
  const [receiveBusy, setReceiveBusy] = useState(false);
  const [copiedWallet, setCopiedWallet] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [sendAmount, setSendAmount] = useState('');
  const [sendBusy, setSendBusy] = useState(false);
  // Mobile-only: hide the balance amount behind the eye toggle.
  const [balanceHidden, setBalanceHidden] = useState(false);

  const loadDashboardData = async () => {
    // X users (Privy) have no real email, so emailVerified is false for
    // them — but the X OAuth IS their verification, so their dashboard
    // data must still load. Only X login is needed.
    if (
      !firebaseUser?.uid ||
      (!firebaseUser.emailVerified && !isPrivyXUser(firebaseUser))
    ) {
      setLoadingData(false);
      return;
    }
    setLoadingData(true);
    try {
      const [apps, subs, rews, mets, camps, leaders, pays] = await Promise.all([
        fetchCreatorCampaignApplications(firebaseUser.uid),
        fetchCreatorSubmissions(firebaseUser.uid),
        fetchCreatorRewards(firebaseUser.uid),
        fetchCreatorMetrics(firebaseUser.uid),
        fetchPublicCampaigns({ statusFilter: 'active', pageSize: 20 }),
        fetchPublicProfiles({ pageSize: 25, sortBy: 'creatorScore' }),
        fetchCreatorPayoutRequests(firebaseUser.uid),
      ]);
      setApplications(apps);
      setSubmissions(subs);
      setRewards(rews);
      setMetrics(mets);
      setActiveCampaigns(camps.items);
      setLeaderboard(leaders.items);
      setPayouts(pays);
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Failed to load dashboard data',
        description: err?.message,
      });
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    void loadDashboardData();
  }, [firebaseUser?.uid, firebaseUser?.emailVerified]);

  // Today's X stats come from the daily creator-stats sync (24h window).
  // Loads once; a creator missing from the file simply shows "—".
  useEffect(() => {
    let mounted = true;
    getCreatorTrackedMap()
      .then((m) => {
        if (mounted) setTracked(m);
      })
      .catch(() => {
        // Missing file = no tracked numbers; the cards show "—".
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (creatorApplication) {
      setVerForm({
        fullName: creatorApplication.fullName || '',
        displayName: creatorApplication.displayName || '',
        username: creatorApplication.username || '',
        avatarUrl: creatorApplication.avatarUrl || '',
        country: creatorApplication.country || '',
        bio: creatorApplication.bio || '',
        xUrl: creatorApplication.xUrl || '',
        discord: creatorApplication.discord || '',
        telegram: creatorApplication.telegram || '',
        youtubeUrl: creatorApplication.youtubeUrl || '',
        portfolioUrl: creatorApplication.portfolioUrl || '',
        audienceSummary: creatorApplication.audienceSummary || '',
        estimatedFollowers: String(creatorApplication.estimatedFollowers ?? 5000),
        experience: creatorApplication.experience || '',
        portfolioLinksText: (creatorApplication.portfolioLinks || []).join('\n'),
        reason: creatorApplication.reason || '',
      });
    } else if (firebaseUser) {
      setVerForm((prev) => ({
        ...prev,
        fullName: prev.fullName || firebaseUser.displayName || '',
        displayName: prev.displayName || firebaseUser.displayName || '',
        avatarUrl: prev.avatarUrl || '',
      }));
    }
  }, [creatorApplication, firebaseUser]);

  useEffect(() => {
    if (creatorProfile) {
      setProfForm({
        displayName: creatorProfile.displayName,
        avatarUrl: creatorProfile.avatarUrl || '',
        country: creatorProfile.country || '',
        showCountry: creatorProfile.showCountry,
        bio: creatorProfile.bio,
        xUrl: creatorProfile.xUrl,
        discord: creatorProfile.discord || '',
        telegram: creatorProfile.telegram || '',
        youtubeUrl: creatorProfile.youtubeUrl || '',
        portfolioUrl: creatorProfile.portfolioUrl || '',
        specialty: creatorProfile.specialty || '',
        walletAddress: creatorProfile.walletAddress || '',
        isPublic: creatorProfile.isPublic,
      });
    }
  }, [creatorProfile]);

  if (!firebaseUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-white">
          Creator Portal Sign-In Required
        </h1>
        <p className="text-sm text-zinc-400">
          Please sign in to access your AkatsukiLabs creator dashboard, verification
          application, and campaign submissions.
        </p>
        <Button onClick={() => onNavigate('home')}>Return Home</Button>
      </div>
    );
  }

  // X users (Privy) have no real email — the X OAuth IS their
  // verification, so they never see the email-verification gate.
  if (!firebaseUser.emailVerified && !isPrivyXUser(firebaseUser)) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20">
        <div className="rounded-xl bg-[#111115] border border-white/10 p-8 space-y-5">
          <h1 className="font-display text-xl font-bold text-white">
            Verify Your Email Address
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            A verification link was sent to{' '}
            <span className="text-zinc-200 font-medium">{firebaseUser.email}</span>.
            Verify your email before submitting creator applications or campaign work.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void refreshUserRecords()}>
              I Verified My Email
            </Button>
            <Button
              variant="secondary"
              onClick={async () => {
                await resendVerificationEmail();
                showToast({ type: 'success', title: 'Verification email resent' });
              }}
            >
              Resend Email
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (userAccount?.accountStatus === 'suspended') {
    return (
      <div className="max-w-xl mx-auto px-4 py-20">
        <div className="rounded-xl bg-[#111115] border border-rose-500/30 p-8 space-y-4">
          <div className="flex items-center gap-2 text-rose-400">
            <ShieldAlert className="w-5 h-5" />
            <h1 className="font-display text-xl font-bold text-white">
              Account Suspended
            </h1>
          </div>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Your AkatsukiLabs creator account has been suspended by an administrator. Please
            contact AkatsukiLabs support if you believe this was in error.
          </p>
          <Button variant="secondary" onClick={() => void logout()}>
            Sign Out
          </Button>
        </div>
      </div>
    );
  }

  const isApprovedCreator = creatorProfile?.verificationStatus === 'approved';

  // Strict Approval Gate: show 24-hour review countdown or onboarding form until approved
  if (!isApprovedCreator) {
    // Pending review: the gate is a full-screen hero with NO header
    // bar above it — Sign Out lives inside the review card instead.
    if (creatorApplication?.status === 'pending') {
      return (
        <ReviewCountdownGate
          application={creatorApplication}
          onRefresh={refreshUserRecords}
          onSignOut={() => void logout()}
        />
      );
    }
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#111115] border border-white/[0.08] px-5 py-3.5">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">
              {firebaseUser.displayName || firebaseUser.email}
            </p>
            <p className="text-xs text-zinc-400 truncate">
              Complete your creator onboarding dossier to enter 24h review
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            {isAdmin && (
              <Button
                size="sm"
                onClick={() => onNavigate('admin')}
              >
                Open Admin Console
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => void logout()}>
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </Button>
          </div>
        </div>

        <div className="rounded-2xl bg-[#0D0D12] border border-white/[0.08] p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  {creatorApplication?.status === 'revision_requested'
                    ? 'Update Your Creator Application'
                    : creatorApplication?.status === 'rejected'
                    ? 'Resubmit Creator Application'
                    : 'Join AkatsukiLabs as Creator'}
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  Provide your Email, X handle, Telegram, Name, and Country to start your
                  24-hour verification countdown.
                </p>
              </div>
              {creatorApplication && (
                <StatusLabel status={creatorApplication.status} />
              )}
            </div>

            {creatorApplication?.adminFeedback && (
              <div className="rounded-xl bg-[#14141A] border border-amber-400/30 p-4 text-sm text-amber-200">
                <p className="font-medium text-amber-300">Reviewer Feedback</p>
                <p className="mt-1 text-xs leading-relaxed">
                  {creatorApplication.adminFeedback}
                </p>
              </div>
            )}

            <CreatorOnboardingForm onSubmitted={() => void refreshUserRecords()} />
          </div>
      </div>
    );
  }

  const approvedApplications = applications.filter((a) => a.status === 'approved');
  const pendingApplications = applications.filter((a) => a.status === 'pending');

  const paidRewards = rewards
    .filter((r) => r.status === 'paid')
    .reduce((acc, r) => acc + r.amount, 0);
  const pendingRewards = rewards
    .filter((r) => r.status === 'pending' || r.status === 'approved')
    .reduce((acc, r) => acc + r.amount, 0);

  // Total earned = paid + pending/approved. The balance hero shows this.
  const totalBalance = paidRewards + pendingRewards;

  // Today's X numbers for this creator (24h window, real tracked data
  // from the daily sync). Missing = null, shown as "—", never invented.
  const myTracked = creatorProfile
    ? tracked[(creatorProfile.username || '').toLowerCase()]
    : undefined;

  const walletAddress = creatorProfile?.walletAddress || '';
  const currentSection = sectionForTab(tab);

  const myRankIndex = leaderboard.findIndex((p) => p.uid === firebaseUser.uid);
  const myRank = myRankIndex >= 0 ? `#${myRankIndex + 1}` : 'Unranked';

  const chartData = metrics
    .slice()
    .sort((a, b) => a.recordedDate.localeCompare(b.recordedDate))
    .map((m) => ({
      date: m.recordedDate,
      views: m.views,
      engagement: m.engagementTotal,
    }));

  const handleVerificationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const portfolioLinks = verForm.portfolioLinksText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const parsed = creatorApplicationSchema.safeParse({
      ...verForm,
      portfolioLinks,
    });

    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || 'form');
        if (!errs[key]) errs[key] = issue.message;
      }
      setVerErrors(errs);
      showToast({ type: 'error', title: 'Review highlighted application fields' });
      return;
    }

    setVerErrors({});
    setVerBusy(true);
    try {
      const isResubmit = Boolean(
        creatorApplication &&
          (creatorApplication.status === 'rejected' ||
            creatorApplication.status === 'revision_requested')
      );
      await submitCreatorApplication(
        firebaseUser.uid,
        {
          fullName: parsed.data.fullName,
          displayName: parsed.data.displayName,
          username: parsed.data.username,
          avatarUrl: parsed.data.avatarUrl || undefined,
          country: parsed.data.country,
          bio: parsed.data.bio,
          xUrl: parsed.data.xUrl,
          discord: parsed.data.discord || undefined,
          telegram: parsed.data.telegram || undefined,
          youtubeUrl: parsed.data.youtubeUrl || undefined,
          portfolioUrl: parsed.data.portfolioUrl || undefined,
          audienceSummary: parsed.data.audienceSummary,
          estimatedFollowers: parsed.data.estimatedFollowers,
          experience: parsed.data.experience,
          portfolioLinks: parsed.data.portfolioLinks,
          reason: parsed.data.reason,
        },
        isResubmit
      );
      showToast({
        type: 'success',
        title: isResubmit
          ? 'Verification Application Resubmitted'
          : 'Verification Application Submitted',
        description: 'Admins will review your portfolio and update your status.',
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Unable to submit verification',
        description: err?.message,
      });
    } finally {
      setVerBusy(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creatorProfile) return;
    const parsed = profileEditSchema.safeParse(profForm);
    if (!parsed.success) {
      showToast({
        type: 'error',
        title: parsed.error.issues[0]?.message || 'Invalid profile fields',
      });
      return;
    }
    setProfBusy(true);
    try {
      await updateOwnCreatorProfile(firebaseUser.uid, parsed.data);
      showToast({ type: 'success', title: 'Public profile updated' });
    } catch (err: any) {
      showToast({ type: 'error', title: 'Update failed', description: err?.message });
    } finally {
      setProfBusy(false);
    }
  };

  const handleSubmissionSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creatorProfile) return;

    const targetCampaignId = editingSub ? editingSub.campaignId : subForm.campaignId;
    const parsed = submissionSchema.safeParse({
      ...subForm,
      campaignId: targetCampaignId,
    });

    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || 'form');
        if (!errs[key]) errs[key] = issue.message;
      }
      setSubErrors(errs);
      return;
    }

    setSubErrors({});
    setSubBusy(true);
    try {
      if (editingSub) {
        await resubmitCampaignSubmission({
          submission: editingSub,
          postUrl: parsed.data.postUrl,
          platform: parsed.data.platform,
          caption: parsed.data.caption || undefined,
          evidenceUrl: parsed.data.evidenceUrl || undefined,
        });
        showToast({ type: 'success', title: 'Submission updated for review' });
        setEditingSub(null);
      } else {
        const campApp = approvedApplications.find(
          (a) => a.campaignId === parsed.data.campaignId
        );
        if (!campApp) {
          throw new Error('You must have an approved application for this campaign.');
        }
        await createCampaignSubmission({
          campaignId: campApp.campaignId,
          campaignTitle: campApp.campaignTitle,
          profile: creatorProfile,
          postUrl: parsed.data.postUrl,
          platform: parsed.data.platform,
          caption: parsed.data.caption || undefined,
          evidenceUrl: parsed.data.evidenceUrl || undefined,
        });
        showToast({ type: 'success', title: 'Campaign deliverable submitted' });
      }
      setSubForm({
        campaignId: '',
        postUrl: '',
        platform: 'X',
        caption: '',
        evidenceUrl: '',
      });
      await loadDashboardData();
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Submission error',
        description: err?.message,
      });
    } finally {
      setSubBusy(false);
    }
  };

  const handleWithdrawConfirm = async () => {
    if (!withdrawTarget) return;
    setWithdrawBusy(true);
    try {
      await withdrawCampaignApplication(withdrawTarget.appId);
      showToast({ type: 'info', title: 'Application withdrawn' });
      setWithdrawTarget(null);
      await loadDashboardData();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Failed to withdraw', description: err?.message });
    } finally {
      setWithdrawBusy(false);
    }
  };

  // ---- Receive (USDC payout wallet) ----
  const openReceive = () => {
    setReceiveInput(walletAddress);
    setCopiedWallet(false);
    setReceiveOpen(true);
  };

  const handleSaveWallet = async () => {
    const input = receiveInput.trim();
    if (!input) {
      showToast({ type: 'error', title: 'Enter your USDC wallet address' });
      return;
    }
    const parsed = walletAddressSchema.safeParse(input);
    if (!parsed.success) {
      showToast({
        type: 'error',
        title: parsed.error.issues[0]?.message || 'Invalid wallet address',
      });
      return;
    }
    if (!creatorProfile) return;
    setReceiveBusy(true);
    try {
      await updateOwnCreatorProfile(firebaseUser.uid, {
        walletAddress: parsed.data || '',
      });
      await refreshUserRecords();
      setProfForm((p) => ({ ...p, walletAddress: parsed.data || '' }));
      showToast({ type: 'success', title: 'Payout wallet saved' });
      setReceiveOpen(false);
    } catch (err: any) {
      showToast({ type: 'error', title: 'Could not save wallet', description: err?.message });
    } finally {
      setReceiveBusy(false);
    }
  };

  const copyWallet = async () => {
    if (!walletAddress) return;
    try {
      await navigator.clipboard.writeText(walletAddress);
      setCopiedWallet(true);
      showToast({ type: 'success', title: 'Wallet address copied' });
      setTimeout(() => setCopiedWallet(false), 2000);
    } catch {
      showToast({ type: 'error', title: 'Could not copy address' });
    }
  };

  // ---- Send / Withdraw (USDC payout request) ----
  const openSend = () => {
    setSendAmount('');
    setSendOpen(true);
  };

  const handleSendSubmit = async () => {
    if (!walletAddress) {
      showToast({
        type: 'error',
        title: 'Add your payout wallet first',
        description: 'Set your USDC wallet address in Receive before withdrawing.',
      });
      setSendOpen(false);
      openReceive();
      return;
    }
    const amount = Math.floor(Number(sendAmount));
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast({ type: 'error', title: 'Enter an amount greater than 0 USDC' });
      return;
    }
    if (amount > pendingRewards) {
      showToast({
        type: 'error',
        title: 'Amount exceeds available balance',
        description: `Available to withdraw: ${pendingRewards.toLocaleString()} USDC.`,
      });
      return;
    }
    if (!creatorProfile) return;
    setSendBusy(true);
    try {
      await createPayoutRequest({
        creatorUid: firebaseUser.uid,
        creatorName: creatorProfile.displayName,
        amount,
        walletAddress,
      });
      showToast({
        type: 'success',
        title: 'Withdrawal requested',
        description: `${amount.toLocaleString()} USDC → ${truncateWallet(
          walletAddress
        )}. An admin will review and pay it out.`,
      });
      setSendAmount('');
      setSendOpen(false);
      await loadDashboardData();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Withdrawal failed', description: err?.message });
    } finally {
      setSendBusy(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
        {/* Sidebar — profile card + at most 5 menus */}
        <aside className="lg:w-72 shrink-0 space-y-5 lg:sticky lg:top-6 self-start">
          {/* Profile card is desktop-only. On mobile it was a redundant box
              above the Dashboard header — Mahi asked for it removed (the
              wallet + verification live in the Balance card / Profile tab). */}
          <div className="hidden lg:block rounded-2xl bg-[#0D0D11] border border-white/[0.08] p-5 space-y-4">
            <div className="flex items-center gap-3">
              <ResilientImage
                src={sidebarAvatar}
                alt={firebaseUser.displayName || 'Creator'}
                className="w-12 h-12 rounded-xl object-cover border border-white/10 shrink-0"
                fallbackTitle={(firebaseUser.displayName || 'C')[0]}
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {creatorProfile?.displayName || firebaseUser.displayName || 'Creator'}
                </p>
                <p className="text-xs text-zinc-400 truncate">
                  {creatorProfile
                    ? `@${creatorProfile.username}`
                    : firebaseUser.email}
                </p>
              </div>
            </div>
            <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs">
              <span className="text-zinc-500">Verification</span>
              <StatusLabel
                status={
                  creatorProfile?.verificationStatus ||
                  creatorApplication?.status ||
                  'unverified'
                }
              />
            </div>
            <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2 text-xs">
              <span className="text-zinc-500 shrink-0">USDC Wallet</span>
              {walletAddress ? (
                <button
                  type="button"
                  onClick={copyWallet}
                  title={walletAddress}
                  className="font-mono text-zinc-200 hover:text-amber-300 truncate"
                >
                  {truncateWallet(walletAddress)}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={openReceive}
                  className="text-amber-400 hover:text-amber-300 font-medium shrink-0"
                >
                  Add wallet
                </button>
              )}
            </div>
            {isAdmin && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onNavigate('admin')}
                className="w-full"
              >
                Open Admin Console
              </Button>
            )}
          </div>

          {/* Desktop-only sidebar nav. On mobile the nav lives in the
              fixed bottom pill bar (see below) — never both at once. */}
          <nav aria-label="Creator dashboard navigation" className="hidden lg:flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0">
            {SECTION_MENUS.map((item) => {
              const Icon = item.icon;
              const active = currentSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.defaultTab)}
                  className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-amber-400/15 text-amber-300 border border-amber-400/35'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'campaigns' && pendingApplications.length > 0 && (
                    <span className="font-mono text-xs text-amber-400 tabular-nums">
                      {pendingApplications.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => void logout()}
            className="hidden lg:flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] transition-colors w-full"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign Out</span>
          </button>
        </aside>

        {/* Main Viewport — pb-24 on mobile clears the fixed bottom nav */}
        <div className="flex-1 min-w-0 space-y-5 pb-24 lg:pb-0">
          {/* Slim top bar — page title, notification bell, creator identity */}
          <header className="rounded-2xl bg-[#0D0D11] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h1 className="font-display text-xl sm:text-2xl font-bold text-white truncate">
                {TAB_META[tab].title}
              </h1>
              <p className="text-xs sm:text-sm text-zinc-400 truncate">
                {TAB_META[tab].subtitle}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setTab('notifications')}
                aria-label="Notifications"
                className={`relative w-10 h-10 rounded-xl border flex items-center justify-center transition-colors ${
                  tab === 'notifications'
                    ? 'bg-amber-400/15 text-amber-300 border-amber-400/35'
                    : 'bg-white/[0.03] text-zinc-300 border-white/[0.08] hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Bell className="w-4.5 h-4.5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-amber-400 text-zinc-900 text-[11px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>
              <div className="hidden sm:flex items-center gap-2.5 pl-3 border-l border-white/[0.08]">
                <ResilientImage
                  src={sidebarAvatar}
                  alt={creatorProfile?.displayName || 'Creator'}
                  className="w-9 h-9 rounded-full object-cover border border-white/10 shrink-0"
                  fallbackTitle={(creatorProfile?.displayName || 'C')[0]}
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate max-w-[140px]">
                    {creatorProfile?.displayName || firebaseUser.displayName || 'Creator'}
                  </p>
                  <p className="text-xs text-zinc-400 truncate max-w-[140px]">
                    {creatorProfile ? `@${creatorProfile.username}` : 'Creator'}
                  </p>
                </div>
              </div>
            </div>
          </header>

          {/* Sub-tabs inside the Campaigns / Profile sections */}
          {currentSection === 'campaigns' && (
            <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Campaigns">
              {CAMPAIGN_SUB_TABS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === s.id}
                  onClick={() => setTab(s.id)}
                  className={`px-4 py-2 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors border ${
                    tab === s.id
                      ? 'bg-amber-400 text-zinc-900 border-amber-400'
                      : 'bg-white/[0.03] text-zinc-300 border-white/[0.08] hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
          {currentSection === 'profile' && (
            <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Profile">
              {PROFILE_SUB_TABS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === s.id}
                  onClick={() => setTab(s.id)}
                  className={`px-4 py-2 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors border ${
                    tab === s.id
                      ? 'bg-amber-400 text-zinc-900 border-amber-400'
                      : 'bg-white/[0.03] text-zinc-300 border-white/[0.08] hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          {/* Verification Banner if not approved */}
          {!isApprovedCreator && tab !== 'verification' && (
            <div className="rounded-xl bg-[#111115] border border-amber-400/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">
                  {creatorApplication?.status === 'pending'
                    ? 'Creator Verification Pending Review'
                    : creatorApplication?.status === 'revision_requested'
                    ? 'Creator Application Needs Revision'
                    : creatorApplication?.status === 'rejected'
                    ? 'Creator Application Rejected'
                    : 'Complete Creator Verification to Apply to Campaigns'}
                </p>
                <p className="text-xs text-zinc-400">
                  {creatorApplication?.adminFeedback ||
                    'Submit your portfolio, social links, and creator background for admin approval.'}
                </p>
              </div>
              <Button size="sm" onClick={() => setTab('verification')}>
                {creatorApplication ? 'View Application' : 'Start Verification'}
              </Button>
            </div>
          )}

          <main className="space-y-6">

          {tab === 'overview' && (
            <div className="space-y-6">
              {loadingData ? (
                <LoadingRows count={3} />
              ) : (
                <>
                  {/* Total Balance — wallet-style hero, gold-accented.
                      Total earned = paid + pending/approved rewards.
                      On mobile it echoes the reference wallet card:
                      rounded-3xl, eye toggle on the amount, and
                      Receive / Send as pills inside the card. */}
                  <div className="relative overflow-hidden rounded-3xl lg:rounded-2xl border border-amber-400/30 bg-[#0D0D11] p-6 sm:p-8">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-24 right-0 h-64 w-64 rounded-full bg-amber-400/20 blur-3xl"
                    />
                    <div className="relative">
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-amber-400 dark:text-white">
                        <Wallet className="w-4 h-4" />
                        <span>Total Balance</span>
                      </div>
                      <div className="mt-3 flex items-center gap-3">
                        <p className="font-mono text-4xl sm:text-5xl font-bold text-white tabular-nums">
                          {balanceHidden ? '••••••' : totalBalance.toLocaleString()}{' '}
                          <span className="text-xl sm:text-2xl text-zinc-400">USDC</span>
                        </p>
                        <button
                          type="button"
                          onClick={() => setBalanceHidden((v) => !v)}
                          aria-label={balanceHidden ? 'Show balance' : 'Hide balance'}
                          className="lg:hidden w-9 h-9 rounded-full border border-white/[0.08] bg-white/[0.03] flex items-center justify-center text-zinc-400 hover:text-white shrink-0"
                        >
                          {balanceHidden ? (
                            <EyeOff className="w-4.5 h-4.5" />
                          ) : (
                            <Eye className="w-4.5 h-4.5" />
                          )}
                        </button>
                      </div>
                      <p className="mt-2 text-sm text-zinc-400">
                        Paid:{' '}
                        <span className="font-mono text-emerald-400 tabular-nums">
                          {paidRewards.toLocaleString()} USDC
                        </span>
                        {' · '}
                        Pending:{' '}
                        <span className="font-mono text-amber-400 tabular-nums">
                          {pendingRewards.toLocaleString()} USDC
                        </span>
                      </p>
                      {/* Mobile-only Receive / Send pills — like the
                          reference's Deposit / Withdraw pills. Desktop
                          keeps the 3-button grid below the card. */}
                      <div className="mt-5 flex gap-2.5 lg:hidden">
                        <button
                          type="button"
                          onClick={openReceive}
                          className="flex-1 rounded-full bg-amber-400 hover:bg-amber-300 text-zinc-900 px-4 py-2.5 flex items-center justify-center gap-2 text-sm font-semibold transition-colors"
                        >
                          <ArrowDownToLine className="w-4 h-4" />
                          Receive
                        </button>
                        <button
                          type="button"
                          onClick={openSend}
                          className="flex-1 rounded-full border border-white/[0.14] bg-white/[0.03] hover:bg-white/[0.06] text-white px-4 py-2.5 flex items-center justify-center gap-2 text-sm font-semibold transition-colors"
                        >
                          <ArrowUpRight className="w-4 h-4 text-amber-400" />
                          Send
                        </button>
                      </div>
                      <div className="mt-5 pt-4 border-t border-white/[0.06] flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                        <span className="shrink-0">Payout wallet</span>
                        {walletAddress ? (
                          <>
                            <span
                              className="font-mono text-zinc-200"
                              title={walletAddress}
                            >
                              {truncateWallet(walletAddress)}
                            </span>
                            <button
                              type="button"
                              onClick={() => void copyWallet()}
                              className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 font-medium"
                            >
                              {copiedWallet ? (
                                <>
                                  <Check className="w-3.5 h-3.5" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" /> Copy
                                </>
                              )}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={openReceive}
                            className="text-amber-400 hover:text-amber-300 font-medium"
                          >
                            Add your USDC wallet →
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Quick actions — desktop 3-button grid.
                      On mobile it is replaced by the 4-button
                      Quick Actions row below (reference-style). */}
                  <div className="hidden lg:grid grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={openReceive}
                      className="rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-900 px-3 py-3.5 flex flex-col items-center gap-1.5 transition-colors"
                    >
                      <ArrowDownToLine className="w-5 h-5" />
                      <span className="text-sm font-semibold">Receive</span>
                      <span className="text-[11px] opacity-70">USDC wallet</span>
                    </button>
                    <button
                      type="button"
                      onClick={openSend}
                      className="rounded-xl bg-[#0D0D11] hover:bg-[#16161C] border border-white/[0.08] text-white px-3 py-3.5 flex flex-col items-center gap-1.5 transition-colors"
                    >
                      <ArrowUpRight className="w-5 h-5 text-amber-400" />
                      <span className="text-sm font-semibold">Send</span>
                      <span className="text-[11px] text-zinc-400">Withdraw USDC</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('rewards')}
                      className="rounded-xl bg-[#0D0D11] hover:bg-[#16161C] border border-white/[0.08] text-white px-3 py-3.5 flex flex-col items-center gap-1.5 transition-colors"
                    >
                      <Award className="w-5 h-5 text-amber-400" />
                      <span className="text-sm font-semibold">Rewards</span>
                      <span className="text-[11px] text-zinc-400">View ledger</span>
                    </button>
                  </div>

                  {/* Quick Actions — mobile only, reference-style row
                      directly under the balance card. Same actions as
                      the desktop grid, plus a Campaigns shortcut. */}
                  <div className="lg:hidden">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-400 mb-3">
                      Quick Actions
                    </p>
                    <div className="grid grid-cols-4 gap-2.5">
                      <button
                        type="button"
                        onClick={openReceive}
                        className="rounded-2xl bg-[#111115] border border-white/[0.08] px-1 py-3.5 flex flex-col items-center gap-1.5 transition-colors active:bg-white/[0.06]"
                      >
                        <ArrowDownToLine className="w-5 h-5 text-amber-400" />
                        <span className="text-[11px] font-semibold text-white leading-tight text-center">
                          Receive
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={openSend}
                        className="rounded-2xl bg-[#111115] border border-white/[0.08] px-1 py-3.5 flex flex-col items-center gap-1.5 transition-colors active:bg-white/[0.06]"
                      >
                        <ArrowUpRight className="w-5 h-5 text-amber-400" />
                        <span className="text-[11px] font-semibold text-white leading-tight text-center">
                          Send
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTab('rewards')}
                        className="rounded-2xl bg-[#111115] border border-white/[0.08] px-1 py-3.5 flex flex-col items-center gap-1.5 transition-colors active:bg-white/[0.06]"
                      >
                        <Award className="w-5 h-5 text-amber-400" />
                        <span className="text-[11px] font-semibold text-white leading-tight text-center">
                          Rewards
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTab('programs')}
                        className="rounded-2xl bg-[#111115] border border-white/[0.08] px-1 py-3.5 flex flex-col items-center gap-1.5 transition-colors active:bg-white/[0.06]"
                      >
                        <Briefcase className="w-5 h-5 text-amber-400" />
                        <span className="text-[11px] font-semibold text-white leading-tight text-center">
                          Campaigns
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Today's X stats — real 24h tracked numbers (missing = "—") */}
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-400 mb-3">
                      Today on X
                    </p>
                    <div className="grid grid-cols-3 gap-3 sm:gap-4">
                      <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-4 sm:p-5">
                        <div className="flex items-center gap-2 text-xs text-zinc-400">
                          <Eye className="w-4 h-4 text-amber-400 shrink-0" />
                          <span>Today&apos;s Views</span>
                        </div>
                        <p className="font-mono text-xl sm:text-2xl font-semibold text-white mt-2 tabular-nums">
                          {myTracked?.views24h == null
                            ? '—'
                            : formatNumberCompact(myTracked.views24h)}
                        </p>
                        <p className="text-[11px] text-zinc-500 mt-1">Last 24 hours</p>
                      </div>
                      <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-4 sm:p-5">
                        <div className="flex items-center gap-2 text-xs text-zinc-400">
                          <Heart className="w-4 h-4 text-amber-400 shrink-0" />
                          <span>Today&apos;s Engagement</span>
                        </div>
                        <p className="font-mono text-xl sm:text-2xl font-semibold text-white mt-2 tabular-nums">
                          {myTracked?.engagement24h == null
                            ? '—'
                            : formatNumberCompact(myTracked.engagement24h)}
                        </p>
                        <p className="text-[11px] text-zinc-500 mt-1">
                          Likes + replies + reposts, 24h
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-4 sm:p-5">
                        <div className="flex items-center gap-2 text-xs text-zinc-400">
                          <Users className="w-4 h-4 text-amber-400 shrink-0" />
                          <span>Followers</span>
                        </div>
                        <p className="font-mono text-xl sm:text-2xl font-semibold text-white mt-2 tabular-nums">
                          {myTracked?.followers == null
                            ? '—'
                            : myTracked.followers.toLocaleString()}
                        </p>
                        <p className="text-[11px] text-zinc-500 mt-1">Current on X</p>
                      </div>
                    </div>
                  </div>

                  {/* Verified Performance Chart */}
                  <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="font-display text-base font-semibold text-white">
                          Verified Performance History
                        </h2>
                        <p className="text-xs text-zinc-400">
                          Plotted exclusively from admin-verified metric snapshots.
                        </p>
                      </div>
                    </div>
                    {chartData.length === 0 ? (
                      <p className="text-sm text-zinc-500 py-8 text-center">
                        Verified metric records will appear here once your campaign
                        submissions are audited.
                      </p>
                    ) : (
                      <div className="h-64 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={chartData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#27272A" />
                            <XAxis dataKey="date" stroke="#71717A" fontSize={12} />
                            <YAxis stroke="#71717A" fontSize={12} />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: '#121217',
                                borderColor: 'rgba(255,255,255,0.1)',
                                borderRadius: '8px',
                                fontSize: '12px',
                              }}
                            />
                            <Area
                              type="monotone"
                              dataKey="views"
                              stroke="#FACC15"
                              fill="#FACC15"
                              fillOpacity={0.18}
                              name="Verified Views"
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>

                  {/* Compact strip — the other overview facts, de-cluttered */}
                  <div className="rounded-xl bg-[#111115] border border-white/[0.08] px-5 py-4 grid grid-cols-2 sm:grid-cols-5 gap-4">
                    <div>
                      <p className="text-[11px] text-zinc-500">Active Campaigns</p>
                      <p className="font-mono text-lg font-semibold text-white tabular-nums mt-0.5">
                        {approvedApplications.length}
                      </p>
                      <p className="text-[11px] text-zinc-500 tabular-nums">
                        {creatorProfile?.completedCampaigns ?? 0} completed ·{' '}
                        {pendingApplications.length} pending
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-zinc-500">Leaderboard Rank</p>
                      <p className="font-mono text-lg font-semibold text-amber-400 tabular-nums mt-0.5">
                        {myRank}
                      </p>
                      <p className="text-[11px] text-zinc-500 tabular-nums">
                        Score: {(creatorProfile?.creatorScore ?? 0).toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-zinc-500">Submissions</p>
                      <p className="font-mono text-lg font-semibold text-white tabular-nums mt-0.5">
                        {submissions.length}
                      </p>
                      <p className="text-[11px] text-zinc-500 tabular-nums">
                        {submissions.filter((s) => s.status === 'approved').length}{' '}
                        verified
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-zinc-500">Verified Views</p>
                      <p className="font-mono text-lg font-semibold text-white tabular-nums mt-0.5">
                        {formatNumberCompact(creatorProfile?.verifiedViews ?? 0)}
                      </p>
                      <p className="text-[11px] text-zinc-500">Admin-audited</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-zinc-500">Verified Engagement</p>
                      <p className="font-mono text-lg font-semibold text-white tabular-nums mt-0.5">
                        {formatNumberCompact(creatorProfile?.verifiedEngagement ?? 0)}
                      </p>
                      <p className="text-[11px] text-zinc-500">Likes + comments + shares</p>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'verification' && (
            <div className="space-y-6">
              {creatorApplication && (
                <div className="flex items-center justify-end">
                  <StatusLabel status={creatorApplication.status} />
                </div>
              )}

              {creatorApplication?.adminFeedback && (
                <div className="rounded-xl bg-[#111115] border border-amber-500/30 p-4 text-sm text-amber-200">
                  <p className="font-medium text-amber-300">Reviewer Feedback</p>
                  <p className="mt-1 text-xs leading-relaxed">
                    {creatorApplication.adminFeedback}
                  </p>
                </div>
              )}

              {creatorApplication?.status === 'approved' ? (
                <div className="rounded-xl bg-[#111115] border border-emerald-500/30 p-6 space-y-3">
                  <p className="text-base font-semibold text-white">
                    Your Creator Profile Is Verified
                  </p>
                  <p className="text-sm text-zinc-400">
                    Username @{creatorApplication.username} is approved. Manage your
                    public profile under My Profile or explore active campaigns.
                  </p>
                  <div className="flex gap-3 pt-1">
                    <Button size="sm" onClick={() => setTab('programs')}>
                      Explore Active Programs
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setTab('profile')}
                    >
                      Edit Public Profile
                    </Button>
                  </div>
                </div>
              ) : creatorApplication?.status === 'pending' ? (
                <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-3">
                  <p className="text-base font-semibold text-white">
                    Application Under Review
                  </p>
                  <p className="text-sm text-zinc-400">
                    Your verification application for @{creatorApplication.username} is
                    currently queued for AkatsukiLabs admin review. You will receive a
                    notification once reviewed.
                  </p>
                </div>
              ) : (
                <form
                  onSubmit={handleVerificationSubmit}
                  className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <FormField
                      label="Full Legal Name"
                      required
                      error={verErrors.fullName}
                    >
                      <input
                        type="text"
                        value={verForm.fullName}
                        onChange={(e) =>
                          setVerForm({ ...verForm, fullName: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField
                      label="Public Display Name"
                      required
                      error={verErrors.displayName}
                    >
                      <input
                        type="text"
                        value={verForm.displayName}
                        onChange={(e) =>
                          setVerForm({ ...verForm, displayName: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField
                      label="Username Handle"
                      required
                      hint="Lowercase letters, numbers, underscores (3-32 chars)"
                      error={verErrors.username}
                    >
                      <input
                        type="text"
                        value={verForm.username}
                        onChange={(e) =>
                          setVerForm({
                            ...verForm,
                            username: e.target.value.toLowerCase(),
                          })
                        }
                        placeholder="aria_eth"
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField
                      label="Country"
                      required
                      error={verErrors.country}
                    >
                      <input
                        type="text"
                        value={verForm.country}
                        onChange={(e) =>
                          setVerForm({ ...verForm, country: e.target.value })
                        }
                        placeholder="Singapore"
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField
                      label="X (Twitter) Profile URL"
                      required
                      error={verErrors.xUrl}
                    >
                      <input
                        type="url"
                        value={verForm.xUrl}
                        onChange={(e) =>
                          setVerForm({ ...verForm, xUrl: e.target.value })
                        }
                        placeholder="https://x.com/handle"
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField
                      label="Avatar Image URL (optional)"
                      error={verErrors.avatarUrl}
                    >
                      <input
                        type="url"
                        value={verForm.avatarUrl}
                        onChange={(e) =>
                          setVerForm({ ...verForm, avatarUrl: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField label="Discord (optional)">
                      <input
                        type="text"
                        value={verForm.discord}
                        onChange={(e) =>
                          setVerForm({ ...verForm, discord: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField label="Telegram (optional)">
                      <input
                        type="text"
                        value={verForm.telegram}
                        onChange={(e) =>
                          setVerForm({ ...verForm, telegram: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField
                      label="YouTube URL (optional)"
                      error={verErrors.youtubeUrl}
                    >
                      <input
                        type="url"
                        value={verForm.youtubeUrl}
                        onChange={(e) =>
                          setVerForm({ ...verForm, youtubeUrl: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField
                      label="Portfolio URL (optional)"
                      error={verErrors.portfolioUrl}
                    >
                      <input
                        type="url"
                        value={verForm.portfolioUrl}
                        onChange={(e) =>
                          setVerForm({ ...verForm, portfolioUrl: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField
                      label="Primary Niche & Audience Summary"
                      required
                      error={verErrors.audienceSummary}
                    >
                      <input
                        type="text"
                        value={verForm.audienceSummary}
                        onChange={(e) =>
                          setVerForm({ ...verForm, audienceSummary: e.target.value })
                        }
                        placeholder="DeFi Protocol Research & X Threads"
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField
                      label="Combined Follower Count"
                      required
                      error={verErrors.estimatedFollowers}
                    >
                      <input
                        type="number"
                        min={0}
                        value={verForm.estimatedFollowers}
                        onChange={(e) =>
                          setVerForm({
                            ...verForm,
                            estimatedFollowers: e.target.value,
                          })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                  </div>

                  <FormField label="Creator Bio" required error={verErrors.bio}>
                    <textarea
                      rows={3}
                      value={verForm.bio}
                      onChange={(e) => setVerForm({ ...verForm, bio: e.target.value })}
                      placeholder="Summarize your technical focus, content formats, and Web3 ecosystem coverage..."
                      className={inputBaseClass}
                    />
                  </FormField>

                  <FormField
                    label="Previous Creator Experience"
                    required
                    error={verErrors.experience}
                  >
                    <textarea
                      rows={3}
                      value={verForm.experience}
                      onChange={(e) =>
                        setVerForm({ ...verForm, experience: e.target.value })
                      }
                      placeholder="Describe past protocol campaigns, technical threads, or video series..."
                      className={inputBaseClass}
                    />
                  </FormField>

                  <FormField
                    label="Sample Content / Portfolio Links (one URL per line, max 5)"
                    error={verErrors.portfolioLinks}
                  >
                    <textarea
                      rows={3}
                      value={verForm.portfolioLinksText}
                      onChange={(e) =>
                        setVerForm({
                          ...verForm,
                          portfolioLinksText: e.target.value,
                        })
                      }
                      placeholder="https://x.com/handle/status/123456"
                      className={inputBaseClass}
                    />
                  </FormField>

                  <FormField
                    label="Why Do You Want to Join AkatsukiLabs?"
                    required
                    error={verErrors.reason}
                  >
                    <textarea
                      rows={2}
                      value={verForm.reason}
                      onChange={(e) =>
                        setVerForm({ ...verForm, reason: e.target.value })
                      }
                      className={inputBaseClass}
                    />
                  </FormField>

                  <div className="flex justify-end">
                    <Button type="submit" disabled={verBusy}>
                      {verBusy
                        ? 'Submitting...'
                        : creatorApplication
                        ? 'Resubmit Verification Application'
                        : 'Submit Verification Application'}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}

          {tab === 'profile' && (
            <div className="space-y-6">
              {!creatorProfile ? (
                <EmptyState
                  title="Profile Not Active Yet"
                  description="Your public creator profile is created automatically once your creator verification application is approved."
                  actionLabel="Go to Verification"
                  onAction={() => setTab('verification')}
                />
              ) : (
                <form
                  onSubmit={handleProfileSave}
                  className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <FormField label="Display Name" required>
                      <input
                        type="text"
                        value={profForm.displayName}
                        onChange={(e) =>
                          setProfForm({ ...profForm, displayName: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField label="Specialty">
                      <input
                        type="text"
                        value={profForm.specialty}
                        onChange={(e) =>
                          setProfForm({ ...profForm, specialty: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField label="X URL" required>
                      <input
                        type="url"
                        value={profForm.xUrl}
                        onChange={(e) =>
                          setProfForm({ ...profForm, xUrl: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField label="Avatar URL">
                      <input
                        type="url"
                        value={profForm.avatarUrl}
                        onChange={(e) =>
                          setProfForm({ ...profForm, avatarUrl: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField label="YouTube URL">
                      <input
                        type="url"
                        value={profForm.youtubeUrl}
                        onChange={(e) =>
                          setProfForm({ ...profForm, youtubeUrl: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField label="Portfolio URL">
                      <input
                        type="url"
                        value={profForm.portfolioUrl}
                        onChange={(e) =>
                          setProfForm({ ...profForm, portfolioUrl: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                  </div>

                  <FormField
                    label="USDC Payout Wallet Address"
                    hint="Where your USDC rewards are sent. Also set from the Receive button on your Dashboard."
                  >
                    <input
                      type="text"
                      value={profForm.walletAddress}
                      onChange={(e) =>
                        setProfForm({ ...profForm, walletAddress: e.target.value })
                      }
                      placeholder="0x… or Solana address"
                      autoComplete="off"
                      spellCheck={false}
                      className={inputBaseClass}
                    />
                  </FormField>

                  <FormField label="Bio" required>
                    <textarea
                      rows={3}
                      value={profForm.bio}
                      onChange={(e) => setProfForm({ ...profForm, bio: e.target.value })}
                      className={inputBaseClass}
                    />
                  </FormField>

                  <div className="flex flex-wrap gap-6 pt-1 text-sm text-zinc-300">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={profForm.isPublic}
                        onChange={(e) =>
                          setProfForm({ ...profForm, isPublic: e.target.checked })
                        }
                        className="rounded border-white/20 bg-[#0A0A0D] text-amber-400"
                      />
                      <span>List profile publicly in Creator Directory</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={profForm.showCountry}
                        onChange={(e) =>
                          setProfForm({ ...profForm, showCountry: e.target.checked })
                        }
                        className="rounded border-white/20 bg-[#0A0A0D] text-amber-400"
                      />
                      <span>Show country on public profile</span>
                    </label>
                  </div>

                  <div className="flex justify-end">
                    <Button type="submit" disabled={profBusy}>
                      {profBusy ? 'Saving...' : 'Save Profile Changes'}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}

          {tab === 'programs' && (
            <div className="space-y-6">
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onNavigate('programs')}
                >
                  Open Full Directory
                </Button>
              </div>

              {activeCampaigns.length === 0 ? (
                <EmptyState
                  title="No Active Campaigns"
                  description="Check back soon or ask an administrator to publish new programs."
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {activeCampaigns.map((camp) => {
                    const existingApp = applications.find(
                      (a) => a.campaignId === camp.campaignId
                    );
                    const remaining = Math.max(0, camp.maxSlots - camp.filledSlots);
                    return (
                      <div
                        key={camp.campaignId}
                        className="rounded-xl bg-[#111115] border border-white/[0.08] p-5 flex flex-col justify-between space-y-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs text-zinc-400">
                            <span>
                              {camp.projectName} · {camp.platforms.join(' / ')}
                            </span>
                            <span className="font-mono tabular-nums">
                              {remaining}/{camp.maxSlots} slots
                            </span>
                          </div>
                          <h2 className="font-display text-base font-semibold text-white">
                            {camp.title}
                          </h2>
                          <p className="text-sm text-zinc-400 line-clamp-2">
                            {camp.summary}
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-white/[0.06]">
                          <span className="font-mono text-sm font-semibold text-white tabular-nums">
                            {camp.rewardPool.toLocaleString()} {camp.currency}
                          </span>
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => onSelectCampaign(camp)}
                            >
                              Brief
                            </Button>
                            {existingApp ? (
                              <StatusLabel status={existingApp.status} />
                            ) : (
                              <Button
                                size="sm"
                                disabled={!isApprovedCreator || remaining === 0}
                                onClick={async () => {
                                  if (!creatorProfile) return;
                                  try {
                                    await applyToCampaign({
                                      campaign: camp,
                                      profile: creatorProfile,
                                    });
                                    showToast({
                                      type: 'success',
                                      title: 'Application submitted',
                                    });
                                    await loadDashboardData();
                                  } catch (err: any) {
                                    showToast({
                                      type: 'error',
                                      title: 'Cannot apply',
                                      description: err?.message,
                                    });
                                  }
                                }}
                              >
                                Quick Apply
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'applications' && (
            <div className="space-y-6">
              {applications.length === 0 ? (
                <EmptyState
                  title="No Applications Yet"
                  description="Explore open creator programs and submit your first campaign application."
                  actionLabel="Explore Programs"
                  onAction={() => setTab('programs')}
                />
              ) : (
                <div className="rounded-xl bg-[#111115] border border-white/[0.08] overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                        <th className="py-3 px-4 font-medium">Campaign</th>
                        <th className="py-3 px-4 font-medium">Status</th>
                        <th className="py-3 px-4 font-medium">Feedback</th>
                        <th className="py-3 px-4 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06] text-sm">
                      {applications.map((app) => (
                        <tr key={app.appId}>
                          <td className="py-3.5 px-4 font-medium text-white">
                            {app.campaignTitle}
                          </td>
                          <td className="py-3.5 px-4">
                            <StatusLabel status={app.status} />
                          </td>
                          <td className="py-3.5 px-4 text-xs text-zinc-400">
                            {app.adminFeedback || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            {app.status === 'pending' ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setWithdrawTarget(app)}
                              >
                                Withdraw
                              </Button>
                            ) : app.status === 'approved' ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setSubForm((p) => ({
                                    ...p,
                                    campaignId: app.campaignId,
                                  }));
                                  setTab('submissions');
                                }}
                              >
                                Submit Work
                              </Button>
                            ) : (
                              <span className="text-xs text-zinc-500">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'campaigns' && (
            <div className="space-y-6">
              {approvedApplications.length === 0 ? (
                <EmptyState
                  title="No Approved Campaigns Yet"
                  description="Once an admin approves one of your campaign applications, it will appear here for deliverable submission."
                  actionLabel="Explore Programs"
                  onAction={() => setTab('programs')}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {approvedApplications.map((app) => (
                    <div
                      key={app.appId}
                      className="rounded-xl bg-[#111115] border border-white/[0.08] p-5 flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-1.5">
                        <StatusLabel status={app.status} />
                        <h2 className="font-display text-base font-semibold text-white">
                          {app.campaignTitle}
                        </h2>
                        <p className="text-xs text-zinc-400">
                          Approved participant · @{app.creatorUsername}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        onClick={() => {
                          setSubForm((p) => ({ ...p, campaignId: app.campaignId }));
                          setTab('submissions');
                        }}
                      >
                        Submit Campaign Deliverable
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'submissions' && (
            <div className="space-y-6">
              {approvedApplications.length > 0 && (
                <form
                  onSubmit={handleSubmissionSave}
                  className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-5"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-semibold text-white">
                      {editingSub
                        ? `Revise Submission for ${editingSub.campaignTitle}`
                        : 'Submit Campaign Work'}
                    </h2>
                    {editingSub && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingSub(null);
                          setSubForm({
                            campaignId: '',
                            postUrl: '',
                            platform: 'X',
                            caption: '',
                            evidenceUrl: '',
                          });
                        }}
                      >
                        Cancel Revision
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {!editingSub && (
                      <FormField
                        label="Approved Campaign"
                        required
                        error={subErrors.campaignId}
                      >
                        <select
                          value={subForm.campaignId}
                          onChange={(e) =>
                            setSubForm({ ...subForm, campaignId: e.target.value })
                          }
                          className={inputBaseClass}
                        >
                          <option value="">Select campaign...</option>
                          {approvedApplications.map((a) => (
                            <option key={a.appId} value={a.campaignId}>
                              {a.campaignTitle}
                            </option>
                          ))}
                        </select>
                      </FormField>
                    )}

                    <FormField
                      label="Platform"
                      required
                      error={subErrors.platform}
                    >
                      <select
                        value={subForm.platform}
                        onChange={(e) =>
                          setSubForm({ ...subForm, platform: e.target.value })
                        }
                        className={inputBaseClass}
                      >
                        <option value="X">X (Twitter)</option>
                        <option value="YouTube">YouTube</option>
                        <option value="Substack">Substack</option>
                        <option value="Discord">Discord</option>
                        <option value="Telegram">Telegram</option>
                      </select>
                    </FormField>
                  </div>

                  <FormField
                    label="Published Content URL"
                    required
                    error={subErrors.postUrl}
                  >
                    <input
                      type="url"
                      value={subForm.postUrl}
                      onChange={(e) =>
                        setSubForm({ ...subForm, postUrl: e.target.value })
                      }
                      placeholder="https://x.com/handle/status/..."
                      className={inputBaseClass}
                    />
                  </FormField>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField
                      label="Supporting Evidence URL (optional)"
                      error={subErrors.evidenceUrl}
                    >
                      <input
                        type="url"
                        value={subForm.evidenceUrl}
                        onChange={(e) =>
                          setSubForm({ ...subForm, evidenceUrl: e.target.value })
                        }
                        placeholder="https://..."
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField label="Caption / Summary (optional)">
                      <input
                        type="text"
                        value={subForm.caption}
                        onChange={(e) =>
                          setSubForm({ ...subForm, caption: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                  </div>

                  <div className="flex justify-end">
                    <Button type="submit" disabled={subBusy}>
                      {subBusy
                        ? 'Submitting...'
                        : editingSub
                        ? 'Submit Revision'
                        : 'Submit Deliverable'}
                    </Button>
                  </div>
                </form>
              )}

              {submissions.length === 0 ? (
                <EmptyState
                  title="No Submissions Yet"
                  description="Once approved for a campaign, submit your published URLs here for verification."
                />
              ) : (
                <div className="rounded-xl bg-[#111115] border border-white/[0.08] divide-y divide-white/[0.06]">
                  {submissions.map((sub) => (
                    <div
                      key={sub.submissionId}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <p className="text-sm font-semibold text-white truncate">
                            {sub.campaignTitle}
                          </p>
                          <StatusLabel status={sub.status} />
                        </div>
                        <p className="text-xs text-zinc-400 truncate">
                          {sub.platform} ·{' '}
                          <a
                            href={sub.postUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-amber-400 hover:underline"
                          >
                            {sub.postUrl}
                          </a>
                        </p>
                        {sub.adminFeedback && (
                          <p className="text-xs text-amber-300 pt-1">
                            Reviewer note: {sub.adminFeedback}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        {sub.status === 'approved' && (
                          <div className="text-right font-mono text-xs text-zinc-300 tabular-nums">
                            <p>{formatNumberCompact(sub.verifiedViews)} views</p>
                            <p className="text-zinc-500">
                              {formatNumberCompact(sub.verifiedEngagement)} eng.
                            </p>
                          </div>
                        )}
                        {(sub.status === 'revision_requested' ||
                          sub.status === 'pending_review') && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditingSub(sub);
                              setSubForm({
                                campaignId: sub.campaignId,
                                postUrl: sub.postUrl,
                                platform: sub.platform,
                                caption: sub.caption || '',
                                evidenceUrl: sub.evidenceUrl || '',
                              });
                            }}
                          >
                            Edit / Revise
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'rewards' && (
            <div className="space-y-6">
              {rewards.length === 0 ? (
                <EmptyState
                  title="No Rewards Recorded"
                  description="Approved campaign rewards will appear here with transparent pending, approved, and paid statuses."
                />
              ) : (
                <div className="rounded-xl bg-[#111115] border border-white/[0.08] overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                        <th className="py-3 px-4 font-medium">Campaign</th>
                        <th className="py-3 px-4 font-medium">Status</th>
                        <th className="py-3 px-4 font-medium">Reference / Notes</th>
                        <th className="py-3 px-4 font-medium text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06] text-sm">
                      {rewards.map((rew) => (
                        <tr key={rew.rewardId}>
                          <td className="py-3.5 px-4 font-medium text-white">
                            {rew.campaignTitle}
                          </td>
                          <td className="py-3.5 px-4">
                            <StatusLabel status={rew.status} />
                          </td>
                          <td className="py-3.5 px-4 text-xs text-zinc-400">
                            {rew.txReference || rew.notes || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-semibold text-white tabular-nums">
                            {rew.amount.toLocaleString()} {rew.currency}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Withdrawal (payout) requests — created from Send */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-base font-semibold text-white">
                    Withdrawal Requests
                  </h2>
                  <Button
                    size="sm"
                    onClick={openSend}
                    disabled={pendingRewards <= 0}
                  >
                    Request Withdrawal
                  </Button>
                </div>
                {payouts.length === 0 ? (
                  <p className="text-sm text-zinc-500">
                    No withdrawal requests yet. Use Send on your Dashboard to withdraw
                    available rewards to your USDC wallet.
                  </p>
                ) : (
                  <div className="rounded-xl bg-[#111115] border border-white/[0.08] overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                          <th className="py-3 px-4 font-medium">Amount</th>
                          <th className="py-3 px-4 font-medium">Wallet</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium">Reference</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] text-sm">
                        {payouts.map((p) => (
                          <tr key={p.payoutId}>
                            <td className="py-3.5 px-4 font-mono font-semibold text-white tabular-nums">
                              {p.amount.toLocaleString()} {p.currency}
                            </td>
                            <td
                              className="py-3.5 px-4 font-mono text-xs text-zinc-300"
                              title={p.walletAddress}
                            >
                              {truncateWallet(p.walletAddress)}
                            </td>
                            <td className="py-3.5 px-4">
                              <StatusLabel status={p.status} />
                            </td>
                            <td className="py-3.5 px-4 text-xs text-zinc-400">
                              {p.txReference || p.adminFeedback || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'leaderboard' && (
            <div className="space-y-5">
              <p className="text-sm text-zinc-400">
                Current rank: <span className="font-mono text-white">{myRank}</span>
              </p>
              <div className="rounded-xl bg-[#111115] border border-white/[0.08] overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                      <th className="py-3 px-4 font-medium">Rank</th>
                      <th className="py-3 px-4 font-medium">Creator</th>
                      <th className="py-3 px-4 font-medium text-right">Views</th>
                      <th className="py-3 px-4 font-medium text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-sm">
                    {leaderboard.slice(0, 15).map((p, i) => (
                      <tr
                        key={p.uid}
                        className={p.uid === firebaseUser.uid ? 'bg-amber-400/10' : ''}
                      >
                        <td className="py-3 px-4 font-mono text-zinc-400 tabular-nums">
                          #{i + 1}
                        </td>
                        <td className="py-3 px-4 text-white font-medium">
                          {p.displayName}{' '}
                          <span className="text-xs text-zinc-500">@{p.username}</span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-zinc-300 tabular-nums">
                          {formatNumberCompact(p.verifiedViews)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-amber-400 tabular-nums">
                          {p.creatorScore.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'notifications' && (
            <div className="space-y-5">
              {notifications.length === 0 ? (
                <EmptyState
                  title="All Caught Up"
                  description="You have no notifications yet."
                />
              ) : (
                <div className="rounded-xl bg-[#111115] border border-white/[0.08] divide-y divide-white/[0.06]">
                  {notifications.map((n) => (
                    <div
                      key={n.notificationId}
                      className={`p-4 flex items-start justify-between gap-4 ${
                        !n.isRead ? 'bg-amber-400/[0.06]' : ''
                      }`}
                    >
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-white">{n.title}</p>
                        <p className="text-xs text-zinc-400 leading-relaxed">
                          {n.message}
                        </p>
                      </div>
                      {!n.isRead && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void markNotificationRead(n.notificationId)}
                        >
                          Mark Read
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'settings' && (
            <div className="space-y-6">
              <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-4 text-sm">
                <div className="flex justify-between border-b border-white/[0.06] pb-3">
                  <span className="text-zinc-400">Account Email</span>
                  <span className="text-zinc-100">{firebaseUser.email}</span>
                </div>
                <div className="flex justify-between border-b border-white/[0.06] pb-3">
                  <span className="text-zinc-400">Role</span>
                  <span className="text-zinc-100 capitalize">
                    {isAdmin ? 'Admin & Creator' : userAccount?.role || 'Creator'}
                  </span>
                </div>
                <div className="flex justify-between pb-1">
                  <span className="text-zinc-400">Account Status</span>
                  <StatusLabel status={userAccount?.accountStatus || 'active'} />
                </div>
                <div className="pt-3">
                  <Button variant="secondary" onClick={() => void logout()}>
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out</span>
                  </Button>
                </div>
              </div>
            </div>
          )}
        </main>
        </div>
      </div>

      {/* Mobile bottom navigation — floating pill bar, reference-style.
          Fixed at the bottom, mobile only (lg:hidden); desktop keeps
          the sidebar. The ACTIVE menu gets a gold pill with its label
          (like the reference's dark "Home" pill); the others are icons.
          Tapping a menu switches to that section's default tab, exactly
          like the desktop sidebar. z-40 sits below the modals (z-50). */}
      <nav
        aria-label="Creator dashboard navigation"
        className="lg:hidden fixed bottom-3 inset-x-3 z-40"
      >
        <div className="mx-auto max-w-md rounded-full bg-[#0D0D11] border border-white/[0.08] shadow-2xl px-2 py-1.5 flex items-center justify-between">
          {SECTION_MENUS.map((item) => {
            const Icon = item.icon;
            const active = currentSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.defaultTab)}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                className={`relative flex items-center gap-2 rounded-full transition-colors ${
                  active
                    ? 'bg-amber-400 text-zinc-900 px-4 py-2.5'
                    : 'text-zinc-400 hover:text-zinc-100 px-3 py-2.5'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                {active && (
                  <span className="text-xs font-semibold whitespace-nowrap">
                    {item.label}
                  </span>
                )}
                {item.id === 'campaigns' && pendingApplications.length > 0 && (
                  <span
                    className={`absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums ${
                      active ? 'bg-zinc-900 text-amber-400' : 'bg-amber-400 text-zinc-900'
                    }`}
                  >
                    {pendingApplications.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      <ConfirmDialog
        open={Boolean(withdrawTarget)}
        title="Withdraw Campaign Application?"
        description={`Withdraw your pending application for "${withdrawTarget?.campaignTitle}"? You may lose your queue position.`}
        confirmLabel="Withdraw Application"
        variant="danger"
        isBusy={withdrawBusy}
        onConfirm={handleWithdrawConfirm}
        onCancel={() => setWithdrawTarget(null)}
      />

      {/* Receive USDC — payout wallet address + copy */}
      {receiveOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Receive USDC"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#0D0D11] border border-amber-400/25 p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-white">
                  Receive USDC
                </h3>
                <p className="text-xs text-zinc-400 mt-1">
                  Your USDC payout wallet address. Rewards are paid to this wallet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiveOpen(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.06] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {walletAddress ? (
              <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-4 space-y-2">
                <p className="text-xs text-zinc-400">Payout wallet address</p>
                <p className="font-mono text-sm text-white break-all">{walletAddress}</p>
                <button
                  type="button"
                  onClick={() => void copyWallet()}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 hover:text-amber-300"
                >
                  {copiedWallet ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copy address
                    </>
                  )}
                </button>
              </div>
            ) : (
              <p className="text-sm text-zinc-400">
                No payout wallet saved yet. Add the USDC wallet address where your
                rewards should be sent.
              </p>
            )}

            <FormField
              label={walletAddress ? 'Change payout wallet address' : 'USDC payout wallet address'}
              hint="EVM (0x…) or Solana address. Letters and numbers only."
            >
              <input
                type="text"
                value={receiveInput}
                onChange={(e) => setReceiveInput(e.target.value)}
                placeholder="0x…"
                autoComplete="off"
                spellCheck={false}
                className={inputBaseClass}
              />
            </FormField>

            <div className="flex items-center justify-end gap-3 pt-1">
              <Button variant="secondary" onClick={() => setReceiveOpen(false)}>
                Close
              </Button>
              <Button onClick={() => void handleSaveWallet()} disabled={receiveBusy}>
                {receiveBusy ? 'Saving…' : 'Save wallet address'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Send / Withdraw USDC — payout request */}
      {sendOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Send USDC"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#0D0D11] border border-amber-400/25 p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-white">
                  Send / Withdraw USDC
                </h3>
                <p className="text-xs text-zinc-400 mt-1">
                  Request a withdrawal of your available rewards. An admin reviews
                  and pays it out.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSendOpen(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.06] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-4 space-y-1.5">
              <p className="text-xs text-zinc-400">Available to withdraw</p>
              <p className="font-mono text-2xl font-semibold text-white tabular-nums">
                {pendingRewards.toLocaleString()} USDC
              </p>
              <p className="text-xs text-zinc-500">Pending + approved rewards</p>
            </div>

            <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-4 flex items-center justify-between gap-3 text-sm">
              <span className="text-zinc-400">To wallet</span>
              {walletAddress ? (
                <span className="font-mono text-zinc-100 truncate" title={walletAddress}>
                  {truncateWallet(walletAddress)}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSendOpen(false);
                    openReceive();
                  }}
                  className="text-amber-400 hover:text-amber-300 font-medium"
                >
                  Add wallet address →
                </button>
              )}
            </div>

            <FormField label="Amount (USDC)" hint={`Maximum ${pendingRewards.toLocaleString()} USDC`}>
              <input
                type="number"
                min={1}
                max={pendingRewards}
                step={1}
                value={sendAmount}
                onChange={(e) => setSendAmount(e.target.value)}
                placeholder="0"
                inputMode="numeric"
                className={inputBaseClass}
              />
            </FormField>

            <div className="flex items-center justify-end gap-3 pt-1">
              <Button variant="secondary" onClick={() => setSendOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => void handleSendSubmit()}
                disabled={sendBusy || pendingRewards <= 0}
              >
                {sendBusy ? 'Requesting…' : 'Request Withdrawal'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

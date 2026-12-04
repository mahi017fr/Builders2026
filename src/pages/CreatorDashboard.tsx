import React, { useEffect, useState } from 'react';
import {
  Award,
  Bell,
  Briefcase,
  CheckCircle2,
  Compass,
  FileText,
  LayoutDashboard,
  LogOut,
  Send,
  Settings,
  ShieldAlert,
  Trophy,
  UserCheck,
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
  Reward,
  Submission,
} from '../types/builders';
import { useAuth } from '../context/AuthContext';
import {
  applyToCampaign,
  createCampaignSubmission,
  fetchCreatorCampaignApplications,
  fetchCreatorMetrics,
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
import { unavatarUrl } from '../lib/creatorStats';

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
      const [apps, subs, rews, mets, camps, leaders] = await Promise.all([
        fetchCreatorCampaignApplications(firebaseUser.uid),
        fetchCreatorSubmissions(firebaseUser.uid),
        fetchCreatorRewards(firebaseUser.uid),
        fetchCreatorMetrics(firebaseUser.uid),
        fetchPublicCampaigns({ statusFilter: 'active', pageSize: 20 }),
        fetchPublicProfiles({ pageSize: 25, sortBy: 'creatorScore' }),
      ]);
      setApplications(apps);
      setSubmissions(subs);
      setRewards(rews);
      setMetrics(mets);
      setActiveCampaigns(camps.items);
      setLeaderboard(leaders.items);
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

  const navItems: { id: CreatorTab; label: string; icon: React.ComponentType<any> }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'verification', label: 'Verification', icon: UserCheck },
    { id: 'profile', label: 'My Profile', icon: CheckCircle2 },
    { id: 'programs', label: 'Explore Programs', icon: Compass },
    { id: 'applications', label: 'My Applications', icon: FileText },
    { id: 'campaigns', label: 'My Campaigns', icon: Briefcase },
    { id: 'submissions', label: 'My Submissions', icon: Send },
    { id: 'rewards', label: 'Rewards', icon: Award },
    { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col lg:flex-row gap-8">
        {/* Sidebar */}
        <aside className="lg:w-64 shrink-0 space-y-6">
          <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-4 space-y-3">
            <div className="flex items-center gap-3">
              <ResilientImage
                src={sidebarAvatar}
                alt={firebaseUser.displayName || 'Creator'}
                className="w-10 h-10 rounded-lg object-cover border border-white/10 shrink-0"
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
            <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-xs">
              <span className="text-zinc-500">Verification</span>
              <StatusLabel
                status={
                  creatorProfile?.verificationStatus ||
                  creatorApplication?.status ||
                  'unverified'
                }
              />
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

          <nav aria-label="Creator dashboard navigation" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? 'bg-amber-400/15 text-amber-300 border border-amber-400/35'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'notifications' && unreadCount > 0 && (
                    <span className="font-mono text-xs text-amber-400 tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 min-w-0 space-y-6">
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

          {tab === 'overview' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  Creator Overview
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  Your verified campaign execution, reach metrics, and reward ledger.
                </p>
              </div>

              {loadingData ? (
                <LoadingRows count={3} />
              ) : (
                <>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Paid Rewards</p>
                      <p className="font-mono text-2xl font-semibold text-emerald-400 mt-1.5 tabular-nums">
                        {paidRewards.toLocaleString()} USDC
                      </p>
                      <p className="text-xs text-zinc-500 mt-1 font-mono tabular-nums">
                        Pending/Approved: {pendingRewards.toLocaleString()} USDC
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Campaigns</p>
                      <p className="font-mono text-2xl font-semibold text-white mt-1.5 tabular-nums">
                        {approvedApplications.length} active
                      </p>
                      <p className="text-xs text-zinc-500 mt-1 font-mono tabular-nums">
                        {creatorProfile?.completedCampaigns ?? 0} completed ·{' '}
                        {pendingApplications.length} pending apps
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Leaderboard Rank</p>
                      <p className="font-mono text-2xl font-semibold text-amber-400 mt-1.5 tabular-nums">
                        {myRank}
                      </p>
                      <p className="text-xs text-zinc-500 mt-1 font-mono tabular-nums">
                        Score: {(creatorProfile?.creatorScore ?? 0).toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Total Submissions</p>
                      <p className="font-mono text-2xl font-semibold text-white mt-1.5 tabular-nums">
                        {submissions.length}
                      </p>
                      <p className="text-xs text-zinc-500 mt-1 font-mono tabular-nums">
                        {submissions.filter((s) => s.status === 'approved').length}{' '}
                        verified
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Verified Views</p>
                      <p className="font-mono text-2xl font-semibold text-white mt-1.5 tabular-nums">
                        {formatNumberCompact(creatorProfile?.verifiedViews ?? 0)}
                      </p>
                      <p className="text-xs text-zinc-500 mt-1">Admin-audited</p>
                    </div>
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Verified Engagement</p>
                      <p className="font-mono text-2xl font-semibold text-white mt-1.5 tabular-nums">
                        {formatNumberCompact(creatorProfile?.verifiedEngagement ?? 0)}
                      </p>
                      <p className="text-xs text-zinc-500 mt-1">
                        Likes + comments + shares
                      </p>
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
                </>
              )}
            </div>
          )}

          {tab === 'verification' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h1 className="font-display text-2xl font-bold text-white">
                    Creator Verification Application
                  </h1>
                  <p className="text-sm text-zinc-400 mt-1">
                    Required once to unlock campaign applications and public creator
                    directory listing.
                  </p>
                </div>
                {creatorApplication && (
                  <StatusLabel status={creatorApplication.status} />
                )}
              </div>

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
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  Public Creator Profile
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  Control your public creator card. Scores and verified counts are
                  admin-controlled.
                </p>
              </div>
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
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="font-display text-2xl font-bold text-white">
                    Active Creator Programs
                  </h1>
                  <p className="text-sm text-zinc-400 mt-1">
                    Apply directly to open AkatsukiLabs campaigns.
                  </p>
                </div>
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
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  My Campaign Applications
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  Track review status or withdraw pending applications.
                </p>
              </div>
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
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  My Active Campaigns
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  Campaigns where your participation has been approved.
                </p>
              </div>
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
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  My Submissions
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  Submit published content links for approved campaigns and track
                  verification feedback.
                </p>
              </div>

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
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  Rewards Ledger
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  Reward allocations and payout statuses administered manually by
                  AkatsukiLabs.
                </p>
              </div>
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
            </div>
          )}

          {tab === 'leaderboard' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="font-display text-2xl font-bold text-white">
                    Leaderboard Standing
                  </h1>
                  <p className="text-sm text-zinc-400 mt-1">
                    Current rank: <span className="font-mono text-white">{myRank}</span>
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onNavigate('leaderboard')}
                >
                  Public Leaderboard
                </Button>
              </div>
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
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  Notifications
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  Updates on verification, campaign decisions, submissions, and rewards.
                </p>
              </div>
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
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  Account Settings
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  Account identity, email verification status, and session management.
                </p>
              </div>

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
    </div>
  );
}

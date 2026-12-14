import React, { useEffect, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  FileText,
  FolderKanban,
  Handshake,
  LayoutDashboard,
  Pin,
  ScrollText,
  Settings,
  ShieldCheck,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AdminLog,
  Campaign,
  CampaignApplication,
  CampaignStatus,
  CreatorApplication,
  CreatorProfile,
  MetricRecord,
  PlatformSettings,
  Project,
  ProjectApplication,
  Reward,
  RewardStatus,
  Submission,
  SubmissionStatus,
  UserAccount,
} from '../types/builders';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { useAuth } from '../context/AuthContext';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL } from '../lib/firebase';
import {
  adminDeleteCampaign,
  adminFetchCollection,
  adminReviewCampaignApplication,
  adminReviewCreatorApplication,
  adminReviewSubmissionAndMetrics,
  adminSaveCampaign,
  adminSaveManualCreatorMetrics,
  adminSaveManualSiteMetrics,
  adminSavePlatformSettings,
  adminSaveProject,
  adminSaveReward,
  adminSeedInitialPlatformData,
  adminToggleCampaignPin,
  adminToggleCreatorPin,
  adminToggleCreatorSuspension,
  adminUpdateProjectApplication,
  fetchPlatformSettings,
} from '../services/firestoreService';
import {
  campaignSchema,
  DEFAULT_PLATFORM_SETTINGS,
  exportRowsToCsv,
  formatNumberCompact,
  formatRelativeTime,
  metricEntrySchema,
} from '../lib/validation';
import {
  getCampaignPosts,
  getFastestGrowing,
  getManualCreatorMetrics,
  getManualSiteMetrics,
  getSiteStats,
  isFreshManualMetrics,
  type FollowerGrowth,
  type ManualCreatorMetrics,
  type ManualSiteMetrics,
  type SiteStats,
} from '../lib/creatorData';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  FormField,
  inputBaseClass,
  LoadingRows,
  StatusLabel,
  useToast,
} from '../components/ui/Primitives';

type AdminTab =
  | 'overview'
  | 'creator_apps'
  | 'creators'
  | 'projects'
  | 'project_apps'
  | 'campaigns'
  | 'campaign_apps'
  | 'submissions'
  | 'analytics'
  | 'leaderboard'
  | 'rewards'
  | 'notifications'
  | 'settings'
  | 'audit';

/** Turn a raw Firestore error (JSON with auth info) into a readable message. */
function friendlyFirestoreError(err: any): string {
  const raw = err?.message || '';
  if (raw.includes('Missing or insufficient permissions')) {
    return 'Firestore permission denied. If you signed in with email and password, verify your email first, then try again.';
  }
  try {
    const parsed = JSON.parse(raw);
    return parsed.error || raw;
  } catch {
    return raw || 'Something went wrong.';
  }
}

export function AdminDashboard({ onBackToSite }: { onBackToSite: () => void }) {
  const { firebaseUser, isAdmin, notifications, signInEmail, resendVerificationEmail, logout } =
    useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [creatorApps, setCreatorApps] = useState<CreatorApplication[]>([]);
  const [profiles, setProfiles] = useState<CreatorProfile[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectApps, setProjectApps] = useState<ProjectApplication[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [campaignApps, setCampaignApps] = useState<CampaignApplication[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [metrics, setMetrics] = useState<MetricRecord[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminLog[]>([]);
  // Campaign-post scoring (new model): per-creator totals summed from
  // the creator's tracked campaignPosts — views + likes + replies +
  // reposts. A creator with no tracked posts has no entry here and
  // their score shows "—", never 0.
  const [campaignPostScores, setCampaignPostScores] = useState<
    Record<string, { views: number; engagement: number; total: number }>
  >({});
  const [fastestGrowing, setFastestGrowing] = useState<
    Record<string, FollowerGrowth>
  >({});
  const [siteStats, setSiteStats] = useState<SiteStats | null>(null);
  const [manualMetrics, setManualMetrics] = useState<ManualCreatorMetrics[]>([]);
  const [manualMetricUid, setManualMetricUid] = useState('');
  const [manualMetricForm, setManualMetricForm] = useState({
    views7d: '',
    likes7d: '',
    replies7d: '',
    reposts7d: '',
    postsChecked: '',
    postIds: '',
    notes: '',
  });
  const [manualMetricBusy, setManualMetricBusy] = useState(false);
  const [manualSiteMetrics, setManualSiteMetrics] =
    useState<ManualSiteMetrics | null>(null);
  const [manualSiteMetricForm, setManualSiteMetricForm] = useState({
    views7d: '',
    likes7d: '',
    replies7d: '',
    reposts7d: '',
    postsChecked: '',
    notes: '',
  });
  const [manualSiteMetricBusy, setManualSiteMetricBusy] = useState(false);
  const [settings, setSettings] = useState<PlatformSettings>({
    ...DEFAULT_PLATFORM_SETTINGS,
    updatedBy: 'default',
    updatedAt: null,
  });

  // Modals / Inline Forms
  const [reviewCreatorTarget, setReviewCreatorTarget] =
    useState<CreatorApplication | null>(null);
  const [reviewCreatorFeedback, setReviewCreatorFeedback] = useState('');

  const [suspendTarget, setSuspendTarget] = useState<CreatorProfile | null>(null);
  const [suspendReason, setSuspendReason] = useState('');

  const [projForm, setProjForm] = useState({
    name: '',
    website: '',
    xUrl: '',
    category: 'Layer 2 Infrastructure',
    description: '',
  });
  const [projBusy, setProjBusy] = useState(false);

  const [campForm, setCampForm] = useState({
    projectId: '',
    projectLogoUrl: '',
    bannerUrl: '',
    title: '',
    summary: '',
    goals: '',
    eligibility: 'Approved AkatsukiLabs creators.',
    requirements: '',
    rewardPool: '10000',
    currency: 'USDC',
    rewardTerms: '',
    platforms: ['X', 'YouTube'],
    maxSlots: '20',
    status: 'active' as CampaignStatus,
    startDate: '2026-11-20',
    endDate: '2026-12-20',
    applicationDeadline: '2026-12-10',
  });
  const [editingCamp, setEditingCamp] = useState<Campaign | null>(null);
  const [campBusy, setCampBusy] = useState(false);
  const [deleteCampTarget, setDeleteCampTarget] = useState<Campaign | null>(null);
  const [pinBusyId, setPinBusyId] = useState<string | null>(null);

  const [reviewSubTarget, setReviewSubTarget] = useState<Submission | null>(null);
  const [subDecision, setSubDecision] = useState<SubmissionStatus>('approved');
  const [subFeedback, setSubFeedback] = useState('');
  const [metricInputs, setMetricInputs] = useState({
    views: '0',
    likes: '0',
    comments: '0',
    shares: '0',
    clicks: '0',
    recordedDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });
  const [subReviewBusy, setSubReviewBusy] = useState(false);

  const [rewardForm, setRewardForm] = useState({
    campaignId: '',
    creatorUid: '',
    amount: '500',
    currency: 'USDC',
    status: 'pending' as RewardStatus,
    terms: '',
    txReference: '',
    notes: '',
  });
  const [rewardBusy, setRewardBusy] = useState(false);

  const [settingsForm, setSettingsForm] = useState(DEFAULT_PLATFORM_SETTINGS);
  const [settingsBusy, setSettingsBusy] = useState(false);

  // Admin email + password sign-in shown on the gate.
  const [adminLoginEmail, setAdminLoginEmail] = useState(BOOTSTRAPPED_ADMIN_EMAIL);
  const [adminLoginPassword, setAdminLoginPassword] = useState('');
  const [adminLoginBusy, setAdminLoginBusy] = useState(false);
  const [adminLoginError, setAdminLoginError] = useState('');

  // Email verification step for the admin email/password account.
  const [verifySent, setVerifySent] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState('');

  const loadAll = async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [
        uList,
        caList,
        pList,
        projList,
        paList,
        campList,
        cAppList,
        subList,
        metList,
        rewList,
        logList,
        cfg,
      ] = await Promise.all([
        adminFetchCollection<UserAccount>('users'),
        adminFetchCollection<CreatorApplication>('creatorApplications'),
        adminFetchCollection<CreatorProfile>('profiles'),
        adminFetchCollection<Project>('projects'),
        adminFetchCollection<ProjectApplication>('projectApplications'),
        adminFetchCollection<Campaign>('campaigns'),
        adminFetchCollection<CampaignApplication>('campaignApplications'),
        adminFetchCollection<Submission>('submissions'),
        adminFetchCollection<MetricRecord>('metricRecords'),
        adminFetchCollection<Reward>('rewards'),
        adminFetchCollection<AdminLog>('adminLogs'),
        fetchPlatformSettings(),
      ]);
      setUsers(uList);
      setCreatorApps(caList);
      setProfiles(pList.sort((a, b) => b.creatorScore - a.creatorScore));
      setProjects(projList);
      setProjectApps(paList);
      setCampaigns(campList);
      setCampaignApps(cAppList);
      setSubmissions(subList);
      setMetrics(metList);
      setRewards(rewList);
      setAuditLogs(
        logList.sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        })
      );
      setSettings(cfg);
      setSettingsForm({
        viewWeight: cfg.viewWeight,
        likeWeight: cfg.likeWeight,
        commentWeight: cfg.commentWeight,
        shareWeight: cfg.shareWeight,
        campaignBonus: cfg.campaignBonus,
        allowResubmission: cfg.allowResubmission,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Admin load error',
        description: friendlyFirestoreError(err),
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [isAdmin]);

  // Campaign-post scores + fastest-growing ranking + site totals, from
  // the new collections. Independent of the admin data load above.
  useEffect(() => {
    if (!isAdmin) return;
    let mounted = true;
    (async () => {
      const [posts, growing, stats, manual, manualSite] = await Promise.all([
        getCampaignPosts(),
        getFastestGrowing(7),
        getSiteStats(),
        getManualCreatorMetrics(),
        getManualSiteMetrics(),
      ]);
      if (!mounted) return;
      const scores: Record<string, { views: number; engagement: number; total: number }> = {};
      for (const post of posts) {
        const m = post.metrics;
        if (!m) continue;
        const views = m.views ?? 0;
        const engagement =
          (m.likes ?? 0) + (m.replies ?? 0) + (m.reposts ?? 0);
        // Only count a post toward the score when it carries at least
        // one real metric — a post with no metrics yet is not scored.
        if (m.views === null && m.likes === null && m.replies === null && m.reposts === null) continue;
        const prev = scores[post.creatorUid] || { views: 0, engagement: 0, total: 0 };
        scores[post.creatorUid] = {
          views: prev.views + views,
          engagement: prev.engagement + engagement,
          total: prev.total + views + engagement,
        };
      }
      setCampaignPostScores(scores);
      const growthMap: Record<string, FollowerGrowth> = {};
      for (const g of growing) growthMap[g.uid] = g.growth;
      setFastestGrowing(growthMap);
      setSiteStats(stats);
      setManualMetrics(manual);
      setManualSiteMetrics(manualSite);
      if (manualSite) {
        setManualSiteMetricForm({
          views7d: String(manualSite.views7d),
          likes7d: String(manualSite.likes7d),
          replies7d: String(manualSite.replies7d),
          reposts7d: String(manualSite.reposts7d),
          postsChecked: String(manualSite.postsChecked),
          notes: manualSite.notes || '',
        });
      }
    })();
    return () => {
      mounted = false;
    };
  }, [isAdmin]);

  // Signed in as the admin email, but the email isn't verified yet. Firestore
  // only grants admin access to verified accounts, so send the link once.
  const needsEmailVerification =
    Boolean(firebaseUser) &&
    !isAdmin &&
    firebaseUser?.email === BOOTSTRAPPED_ADMIN_EMAIL &&
    !firebaseUser?.emailVerified;

  useEffect(() => {
    if (!needsEmailVerification || verifySent) return;
    let cancelled = false;
    void resendVerificationEmail()
      .then(() => {
        if (!cancelled) setVerifySent(true);
      })
      .catch(() => {
        if (!cancelled)
          setVerifyError('Could not send the verification email. Try the button below.');
      });
    return () => {
      cancelled = true;
    };
  }, [needsEmailVerification, verifySent]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = adminLoginEmail.trim();
    const password = adminLoginPassword;
    if (!email || !password) {
      setAdminLoginError('Email and password are both required.');
      return;
    }
    setAdminLoginError('');
    setAdminLoginBusy(true);
    try {
      await signInEmail(email, password);
    } catch (err: any) {
      // First-time admin setup: no email/password account exists yet in Firebase Auth.
      // Create it on the spot when the password matches the admin email (the setup
      // rule for this console), so the admin can sign in without touching the
      // Firebase console. Any other password just shows a wrong-password error,
      // so a typo can never lock in the wrong password.
      const isMissingAccount =
        err?.code === 'auth/user-not-found' || err?.code === 'auth/invalid-credential';
      if (email === BOOTSTRAPPED_ADMIN_EMAIL && password === email && isMissingAccount) {
        try {
          await createUserWithEmailAndPassword(auth, email, password);
        } catch (createErr: any) {
          setAdminLoginError(
            createErr?.code === 'auth/operation-not-allowed'
              ? 'Email/password sign-in is not enabled in Firebase Authentication. Enable it in the Firebase console, then try again.'
              : 'Could not set up the admin account. Please try again.'
          );
        }
      } else if (err?.code === 'auth/operation-not-allowed') {
        setAdminLoginError(
          'Email/password sign-in is not enabled in Firebase Authentication. Enable it in the Firebase console, then try again.'
        );
      } else {
        setAdminLoginError('Wrong email or password.');
      }
    } finally {
      setAdminLoginBusy(false);
    }
  };

  const handleSendVerification = async () => {
    setVerifyError('');
    setVerifyBusy(true);
    try {
      await resendVerificationEmail();
      setVerifySent(true);
      showToast({
        type: 'success',
        title: 'Verification email sent',
        description: 'Check your inbox and click the link.',
      });
    } catch (err: any) {
      setVerifyError('Could not send the verification email. Please try again.');
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleCheckVerified = async () => {
    setVerifyError('');
    setVerifyBusy(true);
    try {
      await auth.currentUser?.reload();
      await auth.currentUser?.getIdToken(true);
      if (auth.currentUser?.emailVerified) {
        showToast({
          type: 'success',
          title: 'Email verified',
          description: 'Reloading the console...',
        });
        window.location.reload();
      } else {
        setVerifyError(
          'Still not verified — click the link in your inbox first, then try again.'
        );
      }
    } catch {
      setVerifyError('Could not check yet — please try again.');
    } finally {
      setVerifyBusy(false);
    }
  };

  if (!firebaseUser) {
    return (
      <div className="max-w-md mx-auto px-4 py-20">
        <form
          onSubmit={handleAdminLogin}
          className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-4"
        >
          <div className="text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-amber-400 mx-auto" />
            <h1 className="font-display text-2xl font-bold text-white">
              Admin Sign In
            </h1>
            <p className="text-sm text-zinc-400">
              Sign in with the administrator email and password to open the console.
            </p>
          </div>
          <FormField label="Admin Email">
            <input
              type="email"
              required
              value={adminLoginEmail}
              onChange={(e) => setAdminLoginEmail(e.target.value)}
              className={inputBaseClass}
              autoComplete="username"
            />
          </FormField>
          <FormField label="Password">
            <input
              type="password"
              required
              value={adminLoginPassword}
              onChange={(e) => setAdminLoginPassword(e.target.value)}
              className={inputBaseClass}
              autoComplete="current-password"
              placeholder="Password"
            />
          </FormField>
          {adminLoginError && (
            <p className="text-sm text-rose-400">{adminLoginError}</p>
          )}
          <Button type="submit" disabled={adminLoginBusy} className="w-full justify-center">
            {adminLoginBusy ? 'Signing in...' : 'Sign In as Admin'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={onBackToSite}
            className="w-full justify-center"
          >
            Return to Platform
          </Button>
        </form>
      </div>
    );
  }

  if (!isAdmin) {
    if (needsEmailVerification) {
      return (
        <div className="max-w-md mx-auto px-4 py-20">
          <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-4 text-center">
            <ShieldCheck className="w-8 h-8 text-amber-400 mx-auto" />
            <h1 className="font-display text-2xl font-bold text-white">
              Verify Your Email
            </h1>
            <p className="text-sm text-zinc-400">
              You&apos;re signed in as {firebaseUser.email}, but the email isn&apos;t
              verified yet. Firestore only gives admin access to verified accounts,
              so campaign uploads and other admin actions stay blocked until you
              verify.
            </p>
            <p className="text-sm text-zinc-400">
              {verifySent
                ? 'A verification link was sent to your inbox. Click it, then press the button below.'
                : 'Press the button below to get a verification link in your inbox.'}
            </p>
            {verifyError && <p className="text-sm text-rose-400">{verifyError}</p>}
            <Button
              onClick={handleSendVerification}
              disabled={verifyBusy}
              className="w-full justify-center"
            >
              {verifyBusy
                ? 'Sending...'
                : verifySent
                  ? 'Resend Verification Email'
                  : 'Send Verification Email'}
            </Button>
            <Button
              variant="secondary"
              onClick={handleCheckVerified}
              disabled={verifyBusy}
              className="w-full justify-center"
            >
              I&apos;ve Verified — Open the Console
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={onBackToSite}
              className="w-full justify-center"
            >
              Return to Platform
            </Button>
            <button
              type="button"
              onClick={() => void logout()}
              className="text-xs text-zinc-500 underline"
            >
              Sign out
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <ShieldCheck className="w-8 h-8 text-rose-400 mx-auto" />
        <h1 className="font-display text-2xl font-bold text-white">
          Administrator Access Required
        </h1>
        <p className="text-sm text-zinc-400">
          You&apos;re signed in as {firebaseUser.email}, which is not an administrator
          account. This console is strictly restricted to verified AkatsukiLabs
          administrators.
        </p>
        <Button variant="secondary" onClick={onBackToSite}>
          Return to Platform
        </Button>
      </div>
    );
  }

  const adminUid = firebaseUser.uid;
  const adminEmail = firebaseUser.email || 'admin@builders';

  const handleSeedData = async () => {
    setSeeding(true);
    try {
      await adminSeedInitialPlatformData(adminUid, adminEmail);
      showToast({
        type: 'success',
        title: 'Initial platform data seeded to Firestore',
      });
      await loadAll();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Seeding failed', description: friendlyFirestoreError(err) });
    } finally {
      setSeeding(false);
    }
  };

  const handleCreatorDecision = async (
    app: CreatorApplication,
    decision: 'approved' | 'rejected' | 'revision_requested'
  ) => {
    try {
      await adminReviewCreatorApplication({
        application: app,
        decision,
        feedback: reviewCreatorFeedback.trim() || undefined,
        adminUid,
        adminEmail,
      });
      showToast({ type: 'success', title: `Creator application ${decision}` });
      setReviewCreatorTarget(null);
      setReviewCreatorFeedback('');
      await loadAll();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Action failed', description: friendlyFirestoreError(err) });
    }
  };

  const handleProjectCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projForm.name.trim() || !projForm.website.trim()) return;
    setProjBusy(true);
    try {
      await adminSaveProject({
        data: {
          name: projForm.name.trim(),
          website: projForm.website.trim(),
          xUrl: projForm.xUrl.trim() || undefined,
          category: projForm.category.trim(),
          description: projForm.description.trim(),
          status: 'active',
        },
        adminUid,
        adminEmail,
      });
      showToast({ type: 'success', title: 'Partner project saved' });
      setProjForm({
        name: '',
        website: '',
        xUrl: '',
        category: 'Layer 2 Infrastructure',
        description: '',
      });
      await loadAll();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Project save failed', description: friendlyFirestoreError(err) });
    } finally {
      setProjBusy(false);
    }
  };

  const handleCampaignSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = campaignSchema.safeParse(campForm);
    if (!parsed.success) {
      showToast({
        type: 'error',
        title: parsed.error.issues[0]?.message || 'Check campaign fields',
      });
      return;
    }
    const proj = projects.find((p) => p.projectId === parsed.data.projectId);
    if (!proj) {
      showToast({ type: 'error', title: 'Select a valid partner project' });
      return;
    }
    setCampBusy(true);
    try {
      await adminSaveCampaign({
        existingCampaign: editingCamp || undefined,
        data: {
          projectId: proj.projectId,
          projectName: proj.name,
          projectLogoUrl: parsed.data.projectLogoUrl || proj.logoUrl || undefined,
          title: parsed.data.title,
          summary: parsed.data.summary,
          goals: parsed.data.goals,
          eligibility: parsed.data.eligibility,
          requirements: parsed.data.requirements,
          bannerUrl: parsed.data.bannerUrl || undefined,
          rewardPool: parsed.data.rewardPool,
          currency: parsed.data.currency,
          rewardTerms: parsed.data.rewardTerms,
          rewardDistribution: parsed.data.rewardDistribution || undefined,
          platforms: parsed.data.platforms,
          maxSlots: parsed.data.maxSlots,
          status: parsed.data.status,
          pinned: editingCamp?.pinned ?? false,
          startDate: parsed.data.startDate,
          endDate: parsed.data.endDate,
          applicationDeadline: parsed.data.applicationDeadline,
        },
        adminUid,
        adminEmail,
      });
      showToast({
        type: 'success',
        title: editingCamp ? 'Campaign updated' : 'Campaign created',
      });
      setEditingCamp(null);
      setCampForm({
        projectId: projects[0]?.projectId || '',
        projectLogoUrl: '',
        bannerUrl: '',
        title: '',
        summary: '',
        goals: '',
        eligibility: 'Approved AkatsukiLabs creators.',
        requirements: '',
        rewardPool: '10000',
        currency: 'USDC',
        rewardTerms: '',
        platforms: ['X', 'YouTube'],
        maxSlots: '20',
        status: 'active',
        startDate: '2026-11-20',
        endDate: '2026-12-20',
        applicationDeadline: '2026-12-10',
      });
      await loadAll();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Campaign save failed', description: friendlyFirestoreError(err) });
    } finally {
      setCampBusy(false);
    }
  };

  const handleSubmissionReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewSubTarget) return;
    let parsedMetrics:
      | {
          views: number;
          likes: number;
          comments: number;
          shares: number;
          clicks: number;
          recordedDate: string;
          notes?: string;
        }
      | undefined;

    if (subDecision === 'approved') {
      const m = metricEntrySchema.safeParse(metricInputs);
      if (!m.success) {
        showToast({
          type: 'error',
          title: m.error.issues[0]?.message || 'Check metric numbers',
        });
        return;
      }
      parsedMetrics = m.data;
    }

    setSubReviewBusy(true);
    try {
      await adminReviewSubmissionAndMetrics({
        submission: reviewSubTarget,
        decision: subDecision,
        feedback: subFeedback.trim() || undefined,
        metrics: parsedMetrics,
        settings,
        adminUid,
        adminEmail,
      });
      showToast({ type: 'success', title: 'Submission review & metrics saved' });
      setReviewSubTarget(null);
      setSubFeedback('');
      await loadAll();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Review failed', description: friendlyFirestoreError(err) });
    } finally {
      setSubReviewBusy(false);
    }
  };

  const handleRewardCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const camp = campaigns.find((c) => c.campaignId === rewardForm.campaignId);
    const prof = profiles.find((p) => p.uid === rewardForm.creatorUid);
    if (!camp || !prof) {
      showToast({ type: 'error', title: 'Select both campaign and verified creator' });
      return;
    }
    setRewardBusy(true);
    try {
      await adminSaveReward({
        data: {
          campaignId: camp.campaignId,
          campaignTitle: camp.title,
          creatorUid: prof.uid,
          creatorName: prof.displayName,
          amount: Number(rewardForm.amount) || 0,
          currency: rewardForm.currency.trim() || 'USDC',
          status: rewardForm.status,
          terms: rewardForm.terms.trim() || undefined,
          txReference: rewardForm.txReference.trim() || undefined,
          notes: rewardForm.notes.trim() || undefined,
        },
        adminUid,
        adminEmail,
      });
      showToast({ type: 'success', title: 'Reward record saved' });
      await loadAll();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Reward error', description: friendlyFirestoreError(err) });
    } finally {
      setRewardBusy(false);
    }
  };


  const navItems: { id: AdminTab; label: string; icon: React.ComponentType<any> }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'creator_apps', label: 'Creator Applications', icon: ClipboardCheck },
    { id: 'creators', label: 'Creators', icon: Users },
    { id: 'projects', label: 'Projects', icon: FolderKanban },
    { id: 'project_apps', label: 'Project Applications', icon: Handshake },
    { id: 'campaigns', label: 'Campaigns', icon: Briefcase },
    { id: 'campaign_apps', label: 'Campaign Applications', icon: FileText },
    { id: 'submissions', label: 'Submissions', icon: Activity },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
    { id: 'rewards', label: 'Rewards', icon: Award },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'settings', label: 'Admin Settings', icon: Settings },
    { id: 'audit', label: 'Audit Logs', icon: ScrollText },
  ];

  const pendingCreatorAppsCount = creatorApps.filter((a) => a.status === 'pending').length;
  const pendingCampaignAppsCount = campaignApps.filter((a) => a.status === 'pending').length;
  const pendingSubsCount = submissions.filter((s) => s.status === 'pending_review').length;
  const pendingPartnerCount = projectApps.filter((a) => a.status === 'pending').length;

  const verifiedProfiles = profiles.filter((p) => p.verificationStatus === 'approved');

  const manualMetricsByUid = new Map(manualMetrics.map((item) => [item.uid, item]));
  const freshManualMetricsCount = verifiedProfiles.filter((profile) =>
    isFreshManualMetrics(manualMetricsByUid.get(profile.uid))
  ).length;

  const selectManualMetricCreator = (uid: string) => {
    setManualMetricUid(uid);
    const existing = manualMetricsByUid.get(uid);
    setManualMetricForm({
      views7d: existing ? String(existing.views7d) : '',
      likes7d: existing ? String(existing.likes7d) : '',
      replies7d: existing ? String(existing.replies7d) : '',
      reposts7d: existing ? String(existing.reposts7d) : '',
      postsChecked: existing ? String(existing.postsChecked) : '',
      postIds: existing ? existing.postIds.join('\n') : '',
      notes: existing?.notes || '',
    });
  };

  const handleSaveManualMetrics = async (e: React.FormEvent) => {
    e.preventDefault();
    const profile = verifiedProfiles.find((item) => item.uid === manualMetricUid);
    if (!profile) {
      showToast({ type: 'error', title: 'Select an approved creator first' });
      return;
    }
    const values = {
      views7d: Number(manualMetricForm.views7d),
      likes7d: Number(manualMetricForm.likes7d),
      replies7d: Number(manualMetricForm.replies7d),
      reposts7d: Number(manualMetricForm.reposts7d),
      postsChecked: Number(manualMetricForm.postsChecked),
    };
    if (Object.values(values).some((value) => !Number.isInteger(value) || value < 0)) {
      showToast({
        type: 'error',
        title: 'Manual metrics must be non-negative whole numbers',
      });
      return;
    }
    setManualMetricBusy(true);
    try {
      await adminSaveManualCreatorMetrics({
        uid: profile.uid,
        xHandle: profile.username,
        ...values,
        postIds: manualMetricForm.postIds
          .split(/[\s,]+/)
          .map((id) => id.trim())
          .filter(Boolean),
        notes: manualMetricForm.notes,
        adminUid,
        adminEmail,
      });
      setManualMetrics(await getManualCreatorMetrics());
      showToast({
        type: 'success',
        title: `Manual 7-day metrics saved for @${profile.username}`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Manual metrics save failed',
        description: friendlyFirestoreError(err),
      });
    } finally {
      setManualMetricBusy(false);
    }
  };


  const handleSaveManualSiteMetrics = async (e: React.FormEvent) => {
    e.preventDefault();
    const values = {
      views7d: Number(manualSiteMetricForm.views7d),
      likes7d: Number(manualSiteMetricForm.likes7d),
      replies7d: Number(manualSiteMetricForm.replies7d),
      reposts7d: Number(manualSiteMetricForm.reposts7d),
      postsChecked: Number(manualSiteMetricForm.postsChecked),
    };
    if (
      Object.values(values).some(
        (value) => !Number.isInteger(value) || value < 0,
      ) ||
      verifiedProfiles.length === 0
    ) {
      showToast({
        type: 'error',
        title: 'Site metrics must be non-negative whole numbers',
      });
      return;
    }
    setManualSiteMetricBusy(true);
    try {
      await adminSaveManualSiteMetrics({
        ...values,
        creatorsCount: verifiedProfiles.length,
        notes: manualSiteMetricForm.notes,
        adminUid,
        adminEmail,
      });
      setManualSiteMetrics(await getManualSiteMetrics());
      showToast({ type: 'success', title: 'Site total metrics saved' });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Site metrics save failed',
        description: friendlyFirestoreError(err),
      });
    } finally {
      setManualSiteMetricBusy(false);
    }
  };

  /* Pending applications first, then revision requests, then decided ones. */
  const sortedCreatorApps = [...creatorApps].sort((a, b) => {
    const rank = (s: string) =>
      s === 'pending' ? 0 : s === 'revision_requested' ? 1 : s === 'approved' ? 2 : 3;
    return rank(a.status) - rank(b.status);
  });

  /* Pinned campaigns first, then ending soonest. */
  const sortedCampaigns = [...campaigns].sort(
    (a, b) =>
      Number(b.pinned ?? false) - Number(a.pinned ?? false) ||
      a.endDate.localeCompare(b.endDate)
  );

  const campaignAnalyticsData = campaigns.map((c) => {
    const campSubs = submissions.filter(
      (s) => s.campaignId === c.campaignId && s.status === 'approved'
    );
    return {
      name: c.title.slice(0, 18),
      views: campSubs.reduce((acc, s) => acc + s.verifiedViews, 0),
      engagement: campSubs.reduce((acc, s) => acc + s.verifiedEngagement, 0),
    };
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col lg:flex-row gap-8">
        {/* Sidebar */}
        <aside className="lg:w-64 shrink-0 space-y-4">
          <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-4 space-y-1">
            <p className="text-xs font-medium text-amber-400">Admin Console</p>
            <p className="text-sm font-semibold text-white truncate">{adminEmail}</p>
          </div>
          <nav aria-label="Admin navigation" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? 'bg-amber-400/15 text-amber-300 border border-amber-400/35'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 space-y-6">
          {loading ? (
            <LoadingRows count={4} />
          ) : (
            <>
              {tab === 'overview' && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h1 className="font-display text-2xl font-bold text-white">
                        Platform Operations Overview
                      </h1>
                      <p className="text-sm text-zinc-400 mt-1">
                        Live queues and administrative totals across AkatsukiLabs.
                      </p>
                    </div>
                    {campaigns.length === 0 && (
                      <Button onClick={handleSeedData} disabled={seeding}>
                        <Database className="w-4 h-4" />
                        <span>
                          {seeding ? 'Seeding...' : 'Seed Initial Platform Data'}
                        </span>
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Total Accounts</p>
                      <p className="font-mono text-2xl font-semibold text-white mt-1.5 tabular-nums">
                        {users.length}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Verified Creators</p>
                      <p className="font-mono text-2xl font-semibold text-white mt-1.5 tabular-nums">
                        {profiles.filter((p) => p.verificationStatus === 'approved').length}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Combined Followers</p>
                      <p className="font-mono text-2xl font-semibold text-emerald-400 mt-1.5 tabular-nums">
                        {siteStats ? formatNumberCompact(siteStats.combinedFollowers) : '—'}
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-1">
                        X followers across all verified creators
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Tracked Campaign Posts</p>
                      <p className="font-mono text-2xl font-semibold text-white mt-1.5 tabular-nums">
                        {siteStats ? formatNumberCompact(siteStats.trackedCampaignPosts) : '—'}
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-1">
                        {siteStats
                          ? `${formatNumberCompact(siteStats.totalCampaignPostViews)} total views on tracked posts`
                          : 'Across all verified creators'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Pending Verifications</p>
                      <p className="font-mono text-2xl font-semibold text-amber-400 mt-1.5 tabular-nums">
                        {pendingCreatorAppsCount}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Active Campaigns</p>
                      <p className="font-mono text-2xl font-semibold text-white mt-1.5 tabular-nums">
                        {campaigns.filter((c) => c.status === 'active').length}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Campaign Apps Queue</p>
                      <p className="font-mono text-2xl font-semibold text-amber-400 mt-1.5 tabular-nums">
                        {pendingCampaignAppsCount}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Submissions Queue</p>
                      <p className="font-mono text-2xl font-semibold text-amber-400 mt-1.5 tabular-nums">
                        {pendingSubsCount}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Partnership Inquiries</p>
                      <p className="font-mono text-2xl font-semibold text-white mt-1.5 tabular-nums">
                        {pendingPartnerCount}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5">
                      <p className="text-xs text-zinc-400">Total Rewards Logged</p>
                      <p className="font-mono text-2xl font-semibold text-emerald-400 mt-1.5 tabular-nums">
                        {rewards.reduce((a, r) => a + r.amount, 0).toLocaleString()}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'creator_apps' && (
                <div className="space-y-5">
                  <h1 className="font-display text-2xl font-bold text-white">
                    Creator Verification Applications
                  </h1>
                  {creatorApps.length === 0 ? (
                    <EmptyState
                      title="No Verification Applications"
                      description="Creator verification dossiers will appear here when users apply."
                    />
                  ) : (
                    <div className="space-y-4">
                      {sortedCreatorApps.map((app) => (
                        <div
                          key={app.uid}
                          className="rounded-xl bg-[#111115] border border-white/[0.08] p-5 space-y-4"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2.5">
                                <h2 className="font-semibold text-white">
                                  {app.displayName} (@{app.username})
                                </h2>
                                <StatusLabel status={app.status} />
                              </div>
                              <p className="text-xs text-zinc-400 mt-0.5">
                                {app.fullName} · {app.country} · Est.{' '}
                                {app.estimatedFollowers.toLocaleString()} followers
                              </p>
                              <p className="text-xs text-zinc-400 mt-1 flex flex-wrap gap-x-3 gap-y-1">
                                {app.email && <span>Email: {app.email}</span>}
                                <span>X: {app.xUsername || app.xUrl}</span>
                                {app.telegram && <span>Telegram: {app.telegram}</span>}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {app.status === 'pending' && (
                                <>
                                  <Button
                                    size="sm"
                                    onClick={() =>
                                      void handleCreatorDecision(app, 'approved')
                                    }
                                  >
                                    Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    onClick={() =>
                                      void handleCreatorDecision(app, 'rejected')
                                    }
                                  >
                                    Reject
                                  </Button>
                                </>
                              )}
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setReviewCreatorTarget(app);
                                  setReviewCreatorFeedback(app.adminFeedback || '');
                                }}
                              >
                                Review Dossier
                              </Button>
                            </div>
                          </div>
                          {app.bio && <p className="text-sm text-zinc-300">{app.bio}</p>}
                        </div>
                      ))}
                    </div>
                  )}

                  {reviewCreatorTarget && (
                    <div
                      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
                      role="dialog"
                      aria-modal="true"
                    >
                      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl bg-[#121217] border border-white/10 p-6 space-y-4">
                        <h3 className="font-display text-lg font-semibold text-white">
                          Review @{reviewCreatorTarget.username}
                        </h3>
                        <div className="text-xs text-zinc-300 space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg bg-[#0B0B0F] border border-white/[0.06] p-3">
                            <p>
                              <span className="text-zinc-500">Full Name:</span>{' '}
                              {reviewCreatorTarget.fullName}
                            </p>
                            <p>
                              <span className="text-zinc-500">Country:</span>{' '}
                              {reviewCreatorTarget.country}
                            </p>
                            <p>
                              <span className="text-zinc-500">Email:</span>{' '}
                              {reviewCreatorTarget.email || '—'}
                            </p>
                            <p>
                              <span className="text-zinc-500">Telegram:</span>{' '}
                              {reviewCreatorTarget.telegram || '—'}
                            </p>
                            <p>
                              <span className="text-zinc-500">X Handle:</span>{' '}
                              {reviewCreatorTarget.xUsername || '—'}
                            </p>
                            <p>
                              <span className="text-zinc-500">Followers:</span>{' '}
                              {reviewCreatorTarget.estimatedFollowers.toLocaleString()}
                            </p>
                          </div>
                          <p>
                            <span className="text-zinc-500">X URL:</span>{' '}
                            <a
                              href={reviewCreatorTarget.xUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-amber-400 underline"
                            >
                              {reviewCreatorTarget.xUrl}
                            </a>
                          </p>
                          <p>
                            <span className="text-zinc-500">Niche & Audience:</span>{' '}
                            {reviewCreatorTarget.audienceSummary}
                          </p>
                          {reviewCreatorTarget.bio && (
                            <p>
                              <span className="text-zinc-500">Bio:</span>{' '}
                              {reviewCreatorTarget.bio}
                            </p>
                          )}
                          {reviewCreatorTarget.experience && (
                            <p>
                              <span className="text-zinc-500">Experience:</span>{' '}
                              {reviewCreatorTarget.experience}
                            </p>
                          )}
                          {reviewCreatorTarget.reason && (
                            <p>
                              <span className="text-zinc-500">Reason:</span>{' '}
                              {reviewCreatorTarget.reason}
                            </p>
                          )}
                          {reviewCreatorTarget.portfolioLinks?.length > 0 && (
                            <div>
                              <span className="text-zinc-500">Portfolio Links:</span>
                              <ul className="list-disc pl-5 mt-1 space-y-1">
                                {reviewCreatorTarget.portfolioLinks.map((lnk) => (
                                  <li key={lnk}>
                                    <a
                                      href={lnk}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-amber-400 underline break-all"
                                    >
                                      {lnk}
                                    </a>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                        <FormField label="Admin Feedback / Notes">
                          <textarea
                            rows={3}
                            value={reviewCreatorFeedback}
                            onChange={(e) => setReviewCreatorFeedback(e.target.value)}
                            className={inputBaseClass}
                          />
                        </FormField>
                        <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                          <Button
                            variant="ghost"
                            onClick={() => setReviewCreatorTarget(null)}
                          >
                            Close
                          </Button>
                          <Button
                            variant="danger"
                            onClick={() =>
                              void handleCreatorDecision(reviewCreatorTarget, 'rejected')
                            }
                          >
                            Reject
                          </Button>
                          <Button
                            variant="secondary"
                            onClick={() =>
                              void handleCreatorDecision(
                                reviewCreatorTarget,
                                'revision_requested'
                              )
                            }
                          >
                            Request Revision
                          </Button>
                          <Button
                            onClick={() =>
                              void handleCreatorDecision(reviewCreatorTarget, 'approved')
                            }
                          >
                            Approve Creator
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {tab === 'creators' && (
                <div className="space-y-5">
                  <h1 className="font-display text-2xl font-bold text-white">
                    Verified Creators Management
                  </h1>
                  <div className="rounded-xl bg-[#111115] border border-white/[0.08] overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                          <th className="py-3 px-4 font-medium">Creator</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium text-right">Campaign Score</th>
                          <th className="py-3 px-4 font-medium text-right">Post Views</th>
                          <th className="py-3 px-4 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] text-sm">
                        {[...profiles]
                          .sort(
                            (a, b) =>
                              Number(b.pinned ?? false) - Number(a.pinned ?? false) ||
                              (campaignPostScores[b.uid]?.total ?? -1) -
                                (campaignPostScores[a.uid]?.total ?? -1),
                          )
                          .map((p) => (
                          <tr key={p.uid}>
                            <td className="py-3.5 px-4">
                              <p className="font-medium text-white flex items-center gap-1.5">
                                {p.displayName}
                                {p.pinned && (
                                  <Pin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                )}
                              </p>
                              <p className="text-xs text-zinc-500">@{p.username}</p>
                            </td>
                            <td className="py-3.5 px-4">
                              <StatusLabel status={p.verificationStatus} />
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono text-zinc-300 tabular-nums">
                              {campaignPostScores[p.uid]
                                ? campaignPostScores[p.uid].total.toLocaleString()
                                : '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono text-zinc-300 tabular-nums">
                              {campaignPostScores[p.uid]
                                ? formatNumberCompact(campaignPostScores[p.uid].views)
                                : '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex gap-2">
                                <Button
                                  size="sm"
                                  variant={p.pinned ? 'primary' : 'ghost'}
                                  disabled={pinBusyId === p.uid}
                                  onClick={async () => {
                                    setPinBusyId(p.uid);
                                    try {
                                      await adminToggleCreatorPin({
                                        profile: p,
                                        adminUid,
                                        adminEmail,
                                      });
                                      showToast({
                                        type: 'success',
                                        title: p.pinned
                                          ? 'Creator unpinned'
                                          : 'Creator pinned to spotlight',
                                      });
                                      await loadAll();
                                    } catch (err: any) {
                                      showToast({
                                        type: 'error',
                                        title: 'Pin failed',
                                        description: friendlyFirestoreError(err),
                                      });
                                    } finally {
                                      setPinBusyId(null);
                                    }
                                  }}
                                >
                                  {p.pinned ? 'Unpin' : 'Pin'}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => {
                                    setSuspendTarget(p);
                                    setSuspendReason('');
                                  }}
                                >
                                  {p.verificationStatus === 'suspended'
                                    ? 'Reinstate'
                                    : 'Suspend'}
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <section className="rounded-xl bg-[#111115] border border-white/[0.08] p-5 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div>
                        <h2 className="font-display text-lg font-semibold text-white">
                          Site total data upload
                        </h2>
                        <p className="text-sm text-zinc-400 mt-1 max-w-2xl">
                          Directly upload the site-wide last-7-days total from
                          verified creators&apos; Posts-tab posts only. Replies
                          to other people are not counted. A fresh upload is
                          used on the homepage unless complete creator metrics
                          are newer.
                        </p>
                      </div>
                      <p className="text-sm font-medium text-zinc-200 whitespace-nowrap">
                        {manualSiteMetrics
                          ? `${isFreshManualMetrics(manualSiteMetrics) ? 'Fresh' : 'Stale'} · ${formatRelativeTime(manualSiteMetrics.checkedAt) || 'checked'}`
                          : 'Missing'}
                      </p>
                    </div>

                    {manualSiteMetrics && (
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                        {[
                          ['Current views · 7d', manualSiteMetrics.views7d],
                          ['Engagement · 7d', manualSiteMetrics.engagement7d],
                          [
                            'Avg engagement',
                            Math.round(
                              manualSiteMetrics.engagement7d /
                                manualSiteMetrics.creatorsCount,
                            ),
                          ],
                          ['Posts checked', manualSiteMetrics.postsChecked],
                        ].map(([label, value]) => (
                          <div
                            key={label as string}
                            className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-3"
                          >
                            <p className="text-xs text-zinc-500">{label}</p>
                            <p className="font-mono text-zinc-100 mt-1 tabular-nums">
                              {(value as number).toLocaleString()}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    <form onSubmit={handleSaveManualSiteMetrics} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {([
                          ['views7d', 'Total views · 7 days'],
                          ['likes7d', 'Total likes · 7 days'],
                          ['replies7d', 'Total replies · 7 days'],
                          ['reposts7d', 'Total reposts · 7 days'],
                          ['postsChecked', 'Total posts checked'],
                        ] as const).map(([field, label]) => (
                          <FormField key={field} label={label} required>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              inputMode="numeric"
                              value={manualSiteMetricForm[field]}
                              onChange={(e) =>
                                setManualSiteMetricForm({
                                  ...manualSiteMetricForm,
                                  [field]: e.target.value,
                                })
                              }
                              required
                              className={inputBaseClass}
                            />
                          </FormField>
                        ))}
                        <FormField label="Verified creators">
                          <input
                            type="number"
                            value={verifiedProfiles.length}
                            readOnly
                            className={inputBaseClass}
                          />
                        </FormField>
                      </div>
                      <FormField label="Notes (optional)">
                        <textarea
                          rows={2}
                          value={manualSiteMetricForm.notes}
                          onChange={(e) =>
                            setManualSiteMetricForm({
                              ...manualSiteMetricForm,
                              notes: e.target.value,
                            })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <p className="text-sm text-zinc-400">
                          Engagement total:{' '}
                          <span className="font-mono text-zinc-100">
                            {(
                              (Number(manualSiteMetricForm.likes7d) || 0) +
                              (Number(manualSiteMetricForm.replies7d) || 0) +
                              (Number(manualSiteMetricForm.reposts7d) || 0)
                            ).toLocaleString()}
                          </span>
                          {' · '}Average:{' '}
                          <span className="font-mono text-zinc-100">
                            {verifiedProfiles.length
                              ? Math.round(
                                  ((Number(manualSiteMetricForm.likes7d) || 0) +
                                    (Number(manualSiteMetricForm.replies7d) || 0) +
                                    (Number(manualSiteMetricForm.reposts7d) || 0)) /
                                    verifiedProfiles.length,
                                ).toLocaleString()
                              : '—'}
                          </span>
                        </p>
                        <Button type="submit" disabled={manualSiteMetricBusy}>
                          {manualSiteMetricBusy
                            ? 'Uploading...'
                            : 'Upload site total'}
                        </Button>
                      </div>
                    </form>
                  </section>

                  <section className="rounded-xl bg-[#111115] border border-white/[0.08] p-5 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div>
                        <h2 className="font-display text-lg font-semibold text-white">
                          Creator dashboard data upload
                        </h2>
                        <p className="text-sm text-zinc-400 mt-1 max-w-2xl">
                          Upload one verified creator&apos;s last-7-days views,
                          likes, replies and reposts from Posts-tab posts only;
                          replies to other people are not counted. This updates
                          that creator&apos;s dashboard. Followers, following,
                          total posts and avatar stay automatic. Metrics are
                          fresh for 36 hours.
                        </p>
                      </div>
                      <p className="text-sm font-medium text-zinc-200 whitespace-nowrap">
                        {freshManualMetricsCount}/{verifiedProfiles.length} fresh
                      </p>
                    </div>

                    <form onSubmit={handleSaveManualMetrics} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        <FormField label="Approved creator" required>
                          <select
                            value={manualMetricUid}
                            onChange={(e) => selectManualMetricCreator(e.target.value)}
                            required
                            className={inputBaseClass}
                          >
                            <option value="">Select creator</option>
                            {[...verifiedProfiles]
                              .sort((a, b) => a.username.localeCompare(b.username))
                              .map((profile) => (
                                <option key={profile.uid} value={profile.uid}>
                                  @{profile.username} — {profile.displayName}
                                </option>
                              ))}
                          </select>
                        </FormField>
                        {([
                          ['views7d', 'Views · 7 days'],
                          ['likes7d', 'Likes · 7 days'],
                          ['replies7d', 'Replies · 7 days'],
                          ['reposts7d', 'Reposts · 7 days'],
                          ['postsChecked', 'Posts checked'],
                        ] as const).map(([field, label]) => (
                          <FormField key={field} label={label} required>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              inputMode="numeric"
                              value={manualMetricForm[field]}
                              onChange={(e) =>
                                setManualMetricForm({
                                  ...manualMetricForm,
                                  [field]: e.target.value,
                                })
                              }
                              required
                              className={inputBaseClass}
                            />
                          </FormField>
                        ))}
                      </div>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <FormField label="Post IDs checked (optional, one per line)">
                          <textarea
                            rows={3}
                            value={manualMetricForm.postIds}
                            onChange={(e) =>
                              setManualMetricForm({
                                ...manualMetricForm,
                                postIds: e.target.value,
                              })
                            }
                            className={inputBaseClass}
                          />
                        </FormField>
                        <FormField label="Notes (optional)">
                          <textarea
                            rows={3}
                            value={manualMetricForm.notes}
                            onChange={(e) =>
                              setManualMetricForm({
                                ...manualMetricForm,
                                notes: e.target.value,
                              })
                            }
                            className={inputBaseClass}
                          />
                        </FormField>
                      </div>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <p className="text-sm text-zinc-400">
                          Engagement total:{' '}
                          <span className="font-mono text-zinc-100">
                            {(
                              (Number(manualMetricForm.likes7d) || 0) +
                              (Number(manualMetricForm.replies7d) || 0) +
                              (Number(manualMetricForm.reposts7d) || 0)
                            ).toLocaleString()}
                          </span>
                        </p>
                        <Button type="submit" disabled={manualMetricBusy}>
                          {manualMetricBusy
                            ? 'Uploading...'
                            : 'Upload creator dashboard data'}
                        </Button>
                      </div>
                    </form>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                            <th className="py-3 px-3 font-medium">Creator</th>
                            <th className="py-3 px-3 font-medium">Status</th>
                            <th className="py-3 px-3 font-medium text-right">Views 7d</th>
                            <th className="py-3 px-3 font-medium text-right">Engagement 7d</th>
                            <th className="py-3 px-3 font-medium text-right">Posts</th>
                            <th className="py-3 px-3 font-medium text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06] text-sm">
                          {[...verifiedProfiles]
                            .sort((a, b) => a.username.localeCompare(b.username))
                            .map((profile) => {
                              const metrics = manualMetricsByUid.get(profile.uid);
                              const fresh = isFreshManualMetrics(metrics);
                              return (
                                <tr key={profile.uid}>
                                  <td className="py-3 px-3">
                                    <p className="font-medium text-white">{profile.displayName}</p>
                                    <p className="text-xs text-zinc-500">@{profile.username}</p>
                                  </td>
                                  <td className="py-3 px-3 text-zinc-300">
                                    {metrics
                                      ? `${fresh ? 'Fresh' : 'Stale'} · ${formatRelativeTime(metrics.checkedAt) || 'checked'}`
                                      : 'Missing'}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono text-zinc-300 tabular-nums">
                                    {metrics ? metrics.views7d.toLocaleString() : '—'}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono text-zinc-300 tabular-nums">
                                    {metrics ? metrics.engagement7d.toLocaleString() : '—'}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono text-zinc-300 tabular-nums">
                                    {metrics ? metrics.postsChecked.toLocaleString() : '—'}
                                  </td>
                                  <td className="py-3 px-3 text-right">
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      onClick={() => selectManualMetricCreator(profile.uid)}
                                    >
                                      Edit
                                    </Button>
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <ConfirmDialog
                    open={Boolean(suspendTarget)}
                    title={
                      suspendTarget?.verificationStatus === 'suspended'
                        ? 'Reinstate Creator Account?'
                        : 'Suspend Creator Account?'
                    }
                    description={`Change verification and public visibility status for @${suspendTarget?.username}.`}
                    confirmLabel={
                      suspendTarget?.verificationStatus === 'suspended'
                        ? 'Reinstate'
                        : 'Suspend'
                    }
                    variant={
                      suspendTarget?.verificationStatus === 'suspended'
                        ? 'primary'
                        : 'danger'
                    }
                    onConfirm={async () => {
                      if (!suspendTarget) return;
                      await adminToggleCreatorSuspension({
                        profile: suspendTarget,
                        suspend: suspendTarget.verificationStatus !== 'suspended',
                        reason: suspendReason || 'Administrative moderation action',
                        adminUid,
                        adminEmail,
                      });
                      setSuspendTarget(null);
                      await loadAll();
                    }}
                    onCancel={() => setSuspendTarget(null)}
                  />
                </div>
              )}

              {tab === 'projects' && (
                <div className="space-y-6">
                  <h1 className="font-display text-2xl font-bold text-white">
                    Partner Projects
                  </h1>
                  <form
                    onSubmit={handleProjectCreate}
                    className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-4"
                  >
                    <h2 className="font-display text-base font-semibold text-white">
                      Add Partner Project
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FormField label="Project Name" required>
                        <input
                          type="text"
                          value={projForm.name}
                          onChange={(e) =>
                            setProjForm({ ...projForm, name: e.target.value })
                          }
                          required
                          className={inputBaseClass}
                        />
                      </FormField>
                      <FormField label="Website URL" required>
                        <input
                          type="url"
                          value={projForm.website}
                          onChange={(e) =>
                            setProjForm({ ...projForm, website: e.target.value })
                          }
                          required
                          className={inputBaseClass}
                        />
                      </FormField>
                      <FormField label="X URL">
                        <input
                          type="url"
                          value={projForm.xUrl}
                          onChange={(e) =>
                            setProjForm({ ...projForm, xUrl: e.target.value })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                      <FormField label="Category" required>
                        <input
                          type="text"
                          value={projForm.category}
                          onChange={(e) =>
                            setProjForm({ ...projForm, category: e.target.value })
                          }
                          required
                          className={inputBaseClass}
                        />
                      </FormField>
                    </div>
                    <FormField label="Description" required>
                      <textarea
                        rows={2}
                        value={projForm.description}
                        onChange={(e) =>
                          setProjForm({ ...projForm, description: e.target.value })
                        }
                        required
                        className={inputBaseClass}
                      />
                    </FormField>
                    <div className="flex justify-end">
                      <Button type="submit" disabled={projBusy}>
                        {projBusy ? 'Saving...' : 'Create Project'}
                      </Button>
                    </div>
                  </form>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {projects.map((p) => (
                      <div
                        key={p.projectId}
                        className="rounded-xl bg-[#111115] border border-white/[0.08] p-5 space-y-2"
                      >
                        <div className="flex justify-between items-center">
                          <h3 className="font-semibold text-white">{p.name}</h3>
                          <StatusLabel status={p.status} />
                        </div>
                        <p className="text-xs text-zinc-400">
                          {p.category} · {p.website}
                        </p>
                        <p className="text-sm text-zinc-300">{p.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'project_apps' && (
                <div className="space-y-5">
                  <h1 className="font-display text-2xl font-bold text-white">
                    Project Partnership Applications
                  </h1>
                  {projectApps.length === 0 ? (
                    <EmptyState
                      title="No Partnership Inquiries"
                      description="Inquiries submitted via the Partners page will appear here."
                    />
                  ) : (
                    <div className="space-y-4">
                      {projectApps.map((pa) => (
                        <div
                          key={pa.applicationId}
                          className="rounded-xl bg-[#111115] border border-white/[0.08] p-5 space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2.5">
                                <h2 className="font-semibold text-white">
                                  {pa.projectName}
                                </h2>
                                <StatusLabel status={pa.status} />
                              </div>
                              <p className="text-xs text-zinc-400 mt-0.5">
                                {pa.contactEmail} · {pa.budgetRange} {pa.currency} ·{' '}
                                {pa.timeline}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={async () => {
                                  await adminUpdateProjectApplication({
                                    application: pa,
                                    status: 'info_requested',
                                    adminNotes: 'Requested further campaign scope.',
                                    adminUid,
                                    adminEmail,
                                  });
                                  await loadAll();
                                }}
                              >
                                Request Info
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={async () => {
                                  await adminUpdateProjectApplication({
                                    application: pa,
                                    status: 'rejected',
                                    adminUid,
                                    adminEmail,
                                  });
                                  await loadAll();
                                }}
                              >
                                Reject
                              </Button>
                              <Button
                                size="sm"
                                onClick={async () => {
                                  await adminUpdateProjectApplication({
                                    application: pa,
                                    status: 'approved',
                                    convertToProject: true,
                                    adminUid,
                                    adminEmail,
                                  });
                                  showToast({
                                    type: 'success',
                                    title: 'Partnership approved & converted to project',
                                  });
                                  await loadAll();
                                }}
                              >
                                Approve & Convert to Project
                              </Button>
                            </div>
                          </div>
                          <p className="text-sm text-zinc-300">{pa.description}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'campaigns' && (
                <div className="space-y-6">
                  <h1 className="font-display text-2xl font-bold text-white">
                    Campaign Management
                  </h1>
                  <form
                    onSubmit={handleCampaignSave}
                    className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-base font-semibold text-white">
                        {editingCamp ? `Edit ${editingCamp.title}` : 'Create Campaign'}
                      </h2>
                      {editingCamp && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingCamp(null)}
                        >
                          Cancel Edit
                        </Button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FormField label="Partner Project" required>
                        <select
                          value={campForm.projectId}
                          onChange={(e) =>
                            setCampForm({ ...campForm, projectId: e.target.value })
                          }
                          className={inputBaseClass}
                        >
                          <option value="">Select project...</option>
                          {projects.map((p) => (
                            <option key={p.projectId} value={p.projectId}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </FormField>
                      <FormField label="Campaign Status" required>
                        <select
                          value={campForm.status}
                          onChange={(e) =>
                            setCampForm({
                              ...campForm,
                              status: e.target.value as CampaignStatus,
                            })
                          }
                          className={inputBaseClass}
                        >
                          <option value="draft">Draft</option>
                          <option value="upcoming">Upcoming</option>
                          <option value="active">Active</option>
                          <option value="paused">Paused</option>
                          <option value="completed">Completed</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </FormField>
                      <FormField label="Campaign Title" required>
                        <input
                          type="text"
                          value={campForm.title}
                          onChange={(e) =>
                            setCampForm({ ...campForm, title: e.target.value })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                      <div className="grid grid-cols-3 gap-2">
                        <FormField label="Reward Pool" required>
                          <input
                            type="number"
                            value={campForm.rewardPool}
                            onChange={(e) =>
                              setCampForm({ ...campForm, rewardPool: e.target.value })
                            }
                            className={inputBaseClass}
                          />
                        </FormField>
                        <FormField label="Currency" required>
                          <input
                            type="text"
                            value={campForm.currency}
                            onChange={(e) =>
                              setCampForm({ ...campForm, currency: e.target.value })
                            }
                            className={inputBaseClass}
                          />
                        </FormField>
                        <FormField label="Max Slots" required>
                          <input
                            type="number"
                            value={campForm.maxSlots}
                            onChange={(e) =>
                              setCampForm({ ...campForm, maxSlots: e.target.value })
                            }
                            className={inputBaseClass}
                          />
                        </FormField>
                      </div>
                      <FormField label="Start Date" required>
                        <input
                          type="date"
                          value={campForm.startDate}
                          onChange={(e) =>
                            setCampForm({ ...campForm, startDate: e.target.value })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                      <FormField label="End Date" required>
                        <input
                          type="date"
                          value={campForm.endDate}
                          onChange={(e) =>
                            setCampForm({ ...campForm, endDate: e.target.value })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                      <FormField label="Application Deadline" required>
                        <input
                          type="date"
                          value={campForm.applicationDeadline}
                          onChange={(e) =>
                            setCampForm({
                              ...campForm,
                              applicationDeadline: e.target.value,
                            })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                      <FormField label="Eligibility" required>
                        <input
                          type="text"
                          value={campForm.eligibility}
                          onChange={(e) =>
                            setCampForm({ ...campForm, eligibility: e.target.value })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                    </div>
                    <FormField label="Summary" required>
                      <input
                        type="text"
                        value={campForm.summary}
                        onChange={(e) =>
                          setCampForm({ ...campForm, summary: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FormField label="Goals" required>
                        <textarea
                          rows={2}
                          value={campForm.goals}
                          onChange={(e) =>
                            setCampForm({ ...campForm, goals: e.target.value })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                      <FormField label="Requirements" required>
                        <textarea
                          rows={2}
                          value={campForm.requirements}
                          onChange={(e) =>
                            setCampForm({ ...campForm, requirements: e.target.value })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                    </div>
                    <FormField label="Reward Terms" required>
                      <input
                        type="text"
                        value={campForm.rewardTerms}
                        onChange={(e) =>
                          setCampForm({ ...campForm, rewardTerms: e.target.value })
                        }
                        className={inputBaseClass}
                      />
                    </FormField>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FormField
                        label="Project Logo URL"
                        hint="Logo shown on the campaign card. Leave empty to use the project's logo."
                      >
                        <input
                          type="url"
                          value={campForm.projectLogoUrl}
                          onChange={(e) =>
                            setCampForm({ ...campForm, projectLogoUrl: e.target.value })
                          }
                          className={inputBaseClass}
                          placeholder="https://..."
                        />
                      </FormField>
                      <FormField
                        label="Banner Image URL"
                        hint="Banner shown on the campaign card. Leave empty to use the project's banner."
                      >
                        <input
                          type="url"
                          value={campForm.bannerUrl}
                          onChange={(e) =>
                            setCampForm({ ...campForm, bannerUrl: e.target.value })
                          }
                          className={inputBaseClass}
                          placeholder="https://..."
                        />
                      </FormField>
                    </div>
                    <div className="flex justify-end">
                      <Button type="submit" disabled={campBusy}>
                        {campBusy
                          ? 'Saving...'
                          : editingCamp
                          ? 'Update Campaign'
                          : 'Publish Campaign'}
                      </Button>
                    </div>
                  </form>

                  <div className="rounded-xl bg-[#111115] border border-white/[0.08] overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                          <th className="py-3 px-4 font-medium">Campaign</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium text-right">Slots</th>
                          <th className="py-3 px-4 font-medium text-right">Pool</th>
                          <th className="py-3 px-4 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] text-sm">
                        {sortedCampaigns.map((c) => (
                          <tr key={c.campaignId}>
                            <td className="py-3.5 px-4">
                              <p className="font-medium text-white flex items-center gap-1.5">
                                {c.pinned && (
                                  <Pin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                )}
                                {c.title}
                              </p>
                              <p className="text-xs text-zinc-500">{c.projectName}</p>
                            </td>
                            <td className="py-3.5 px-4">
                              <StatusLabel status={c.status} />
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono text-zinc-300 tabular-nums">
                              {c.filledSlots}/{c.maxSlots}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono text-zinc-300 tabular-nums">
                              {c.rewardPool.toLocaleString()} {c.currency}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex gap-2">
                                <Button
                                  size="sm"
                                  variant={c.pinned ? 'primary' : 'ghost'}
                                  disabled={pinBusyId === c.campaignId}
                                  onClick={async () => {
                                    setPinBusyId(c.campaignId);
                                    try {
                                      await adminToggleCampaignPin({
                                        campaign: c,
                                        adminUid,
                                        adminEmail,
                                      });
                                      showToast({
                                        type: 'success',
                                        title: c.pinned
                                          ? 'Campaign unpinned'
                                          : 'Campaign pinned to top',
                                      });
                                      await loadAll();
                                    } catch (err: any) {
                                      showToast({
                                        type: 'error',
                                        title: 'Pin failed',
                                        description: friendlyFirestoreError(err),
                                      });
                                    } finally {
                                      setPinBusyId(null);
                                    }
                                  }}
                                >
                                  {c.pinned ? 'Unpin' : 'Pin'}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => {
                                    setEditingCamp(c);
                                    setCampForm({
                                      projectId: c.projectId,
                                      projectLogoUrl: c.projectLogoUrl || '',
                                      bannerUrl: c.bannerUrl || '',
                                      title: c.title,
                                      summary: c.summary,
                                      goals: c.goals,
                                      eligibility: c.eligibility,
                                      requirements: c.requirements,
                                      rewardPool: String(c.rewardPool),
                                      currency: c.currency,
                                      rewardTerms: c.rewardTerms,
                                      platforms: c.platforms,
                                      maxSlots: String(c.maxSlots),
                                      status: c.status,
                                      startDate: c.startDate,
                                      endDate: c.endDate,
                                      applicationDeadline: c.applicationDeadline,
                                    });
                                  }}
                                >
                                  Edit
                                </Button>
                                <Button
                                  size="sm"
                                  variant="danger"
                                  onClick={() => setDeleteCampTarget(c)}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete</span>
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <ConfirmDialog
                    open={Boolean(deleteCampTarget)}
                    title={`Delete "${deleteCampTarget?.title}"?`}
                    description="This permanently removes the campaign and its creator applications. This cannot be undone."
                    confirmLabel="Delete Campaign"
                    variant="danger"
                    onConfirm={async () => {
                      if (!deleteCampTarget) return;
                      try {
                        await adminDeleteCampaign({
                          campaignId: deleteCampTarget.campaignId,
                          campaignTitle: deleteCampTarget.title,
                          adminUid,
                          adminEmail,
                        });
                        setDeleteCampTarget(null);
                        showToast({ type: 'success', title: 'Campaign deleted' });
                        await loadAll();
                      } catch (err: any) {
                        showToast({
                          type: 'error',
                          title: 'Delete failed',
                          description: friendlyFirestoreError(err),
                        });
                      }
                    }}
                    onCancel={() => setDeleteCampTarget(null)}
                  />
                </div>
              )}

              {tab === 'campaign_apps' && (
                <div className="space-y-5">
                  <h1 className="font-display text-2xl font-bold text-white">
                    Campaign Applications
                  </h1>
                  {campaignApps.length === 0 ? (
                    <EmptyState
                      title="No Campaign Applications"
                      description="Applications from verified creators will appear here."
                    />
                  ) : (
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                            <th className="py-3 px-4 font-medium">Creator</th>
                            <th className="py-3 px-4 font-medium">Campaign</th>
                            <th className="py-3 px-4 font-medium">Status</th>
                            <th className="py-3 px-4 font-medium text-right">Decision</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06] text-sm">
                          {campaignApps.map((app) => (
                            <tr key={app.appId}>
                              <td className="py-3.5 px-4">
                                <p className="font-medium text-white">{app.creatorName}</p>
                                <p className="text-xs text-zinc-500">
                                  @{app.creatorUsername}
                                </p>
                              </td>
                              <td className="py-3.5 px-4 text-zinc-300">
                                {app.campaignTitle}
                              </td>
                              <td className="py-3.5 px-4">
                                <StatusLabel status={app.status} />
                              </td>
                              <td className="py-3.5 px-4 text-right">
                                <div className="inline-flex gap-2">
                                  <Button
                                    size="sm"
                                    disabled={app.status === 'approved'}
                                    onClick={async () => {
                                      try {
                                        await adminReviewCampaignApplication({
                                          application: app,
                                          decision: 'approved',
                                          adminUid,
                                          adminEmail,
                                        });
                                        showToast({
                                          type: 'success',
                                          title: 'Creator approved for campaign',
                                        });
                                        await loadAll();
                                      } catch (err: any) {
                                        showToast({
                                          type: 'error',
                                          title: 'Approval failed',
                                          description: friendlyFirestoreError(err),
                                        });
                                      }
                                    }}
                                  >
                                    Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    disabled={app.status === 'rejected'}
                                    onClick={async () => {
                                      await adminReviewCampaignApplication({
                                        application: app,
                                        decision: 'rejected',
                                        feedback: 'Slots allocated to other matches.',
                                        adminUid,
                                        adminEmail,
                                      });
                                      await loadAll();
                                    }}
                                  >
                                    Reject
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {tab === 'submissions' && (
                <div className="space-y-5">
                  <h1 className="font-display text-2xl font-bold text-white">
                    Submission Review & Metric Verification
                  </h1>
                  {submissions.length === 0 ? (
                    <EmptyState
                      title="No Submissions Yet"
                      description="Campaign submissions from approved creators will appear here."
                    />
                  ) : (
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                            <th className="py-3 px-4 font-medium">Creator</th>
                            <th className="py-3 px-4 font-medium">Campaign & Link</th>
                            <th className="py-3 px-4 font-medium">Status</th>
                            <th className="py-3 px-4 font-medium text-right">
                              Verified Views
                            </th>
                            <th className="py-3 px-4 font-medium text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06] text-sm">
                          {submissions.map((sub) => (
                            <tr key={sub.submissionId}>
                              <td className="py-3.5 px-4">
                                <p className="font-medium text-white">{sub.creatorName}</p>
                                <p className="text-xs text-zinc-500">
                                  @{sub.creatorUsername}
                                </p>
                              </td>
                              <td className="py-3.5 px-4">
                                <p className="text-zinc-200">{sub.campaignTitle}</p>
                                <a
                                  href={sub.postUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-xs text-amber-400 hover:underline"
                                >
                                  {sub.platform} · View Post
                                </a>
                              </td>
                              <td className="py-3.5 px-4">
                                <StatusLabel status={sub.status} />
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono text-zinc-300 tabular-nums">
                                {sub.verifiedViews.toLocaleString()}
                              </td>
                              <td className="py-3.5 px-4 text-right">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => {
                                    setReviewSubTarget(sub);
                                    setSubDecision('approved');
                                    setSubFeedback(sub.adminFeedback || '');
                                    setMetricInputs({
                                      views: String(sub.verifiedViews || 0),
                                      likes: String(sub.verifiedLikes || 0),
                                      comments: String(sub.verifiedComments || 0),
                                      shares: String(sub.verifiedShares || 0),
                                      clicks: String(sub.verifiedClicks || 0),
                                      recordedDate: new Date().toISOString().slice(0, 10),
                                      notes: '',
                                    });
                                  }}
                                >
                                  Review & Verify
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {reviewSubTarget && (
                    <div
                      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
                      role="dialog"
                      aria-modal="true"
                    >
                      <form
                        onSubmit={handleSubmissionReview}
                        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl bg-[#121217] border border-white/10 p-6 space-y-4"
                      >
                        <h3 className="font-display text-lg font-semibold text-white">
                          Verify Deliverable & Enter Metrics
                        </h3>
                        <p className="text-xs text-zinc-400">
                          Creator: @{reviewSubTarget.creatorUsername} ·{' '}
                          <a
                            href={reviewSubTarget.postUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-amber-400 underline"
                          >
                            {reviewSubTarget.postUrl}
                          </a>
                        </p>

                        <FormField label="Review Decision">
                          <select
                            value={subDecision}
                            onChange={(e) =>
                              setSubDecision(e.target.value as SubmissionStatus)
                            }
                            className={inputBaseClass}
                          >
                            <option value="approved">Approved (Verify Metrics)</option>
                            <option value="revision_requested">Request Revision</option>
                            <option value="rejected">Reject</option>
                          </select>
                        </FormField>

                        {subDecision === 'approved' && (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                            <FormField label="Views">
                              <input
                                type="number"
                                min={0}
                                value={metricInputs.views}
                                onChange={(e) =>
                                  setMetricInputs({ ...metricInputs, views: e.target.value })
                                }
                                className={inputBaseClass}
                              />
                            </FormField>
                            <FormField label="Likes">
                              <input
                                type="number"
                                min={0}
                                value={metricInputs.likes}
                                onChange={(e) =>
                                  setMetricInputs({ ...metricInputs, likes: e.target.value })
                                }
                                className={inputBaseClass}
                              />
                            </FormField>
                            <FormField label="Comments">
                              <input
                                type="number"
                                min={0}
                                value={metricInputs.comments}
                                onChange={(e) =>
                                  setMetricInputs({
                                    ...metricInputs,
                                    comments: e.target.value,
                                  })
                                }
                                className={inputBaseClass}
                              />
                            </FormField>
                            <FormField label="Shares / Reposts">
                              <input
                                type="number"
                                min={0}
                                value={metricInputs.shares}
                                onChange={(e) =>
                                  setMetricInputs({
                                    ...metricInputs,
                                    shares: e.target.value,
                                  })
                                }
                                className={inputBaseClass}
                              />
                            </FormField>
                            <FormField label="Clicks">
                              <input
                                type="number"
                                min={0}
                                value={metricInputs.clicks}
                                onChange={(e) =>
                                  setMetricInputs({
                                    ...metricInputs,
                                    clicks: e.target.value,
                                  })
                                }
                                className={inputBaseClass}
                              />
                            </FormField>
                            <FormField label="Recorded Date">
                              <input
                                type="date"
                                value={metricInputs.recordedDate}
                                onChange={(e) =>
                                  setMetricInputs({
                                    ...metricInputs,
                                    recordedDate: e.target.value,
                                  })
                                }
                                className={inputBaseClass}
                              />
                            </FormField>
                          </div>
                        )}

                        <FormField label="Review Notes">
                          <textarea
                            rows={2}
                            value={subFeedback}
                            onChange={(e) => setSubFeedback(e.target.value)}
                            className={inputBaseClass}
                          />
                        </FormField>

                        <div className="flex justify-end gap-3 pt-2">
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setReviewSubTarget(null)}
                          >
                            Cancel
                          </Button>
                          <Button type="submit" disabled={subReviewBusy}>
                            {subReviewBusy ? 'Saving...' : 'Save Review'}
                          </Button>
                        </div>
                      </form>
                    </div>
                  )}
                </div>
              )}

              {tab === 'analytics' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-white">
                      Campaign & Growth Analytics
                    </h1>
                    <p className="text-sm text-zinc-400 mt-1">
                      Aggregated strictly from verified submissions and approved metric
                      records.
                    </p>
                  </div>

                  <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-4">
                    <h2 className="font-display text-base font-semibold text-white">
                      Verified Views by Campaign
                    </h2>
                    {campaignAnalyticsData.length === 0 ? (
                      <p className="text-sm text-zinc-500 py-8 text-center">
                        No campaign metric records yet.
                      </p>
                    ) : (
                      <div className="h-72 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={campaignAnalyticsData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#27272A" />
                            <XAxis dataKey="name" stroke="#71717A" fontSize={12} />
                            <YAxis stroke="#71717A" fontSize={12} />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: '#121217',
                                borderColor: 'rgba(255,255,255,0.1)',
                                borderRadius: '8px',
                                fontSize: '12px',
                              }}
                            />
                            <Bar dataKey="views" fill="#FACC15" name="Verified Views" />
                            <Bar
                              dataKey="engagement"
                              fill="#10B981"
                              name="Verified Engagement"
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {tab === 'leaderboard' && (
                <div className="space-y-5">
                  <h1 className="font-display text-2xl font-bold text-white">
                    Verified Creator Standings
                  </h1>
                  <p className="text-sm text-zinc-400">
                    Scored on tracked campaign posts only (views + likes +
                    replies + reposts). A creator with no tracked posts
                    shows "—", never 0. The 7d growth column comes from
                    the fastest-growing ranking.
                  </p>
                  <div className="rounded-xl bg-[#111115] border border-white/[0.08] overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                          <th className="py-3 px-4 font-medium">Rank</th>
                          <th className="py-3 px-4 font-medium">Creator</th>
                          <th className="py-3 px-4 font-medium text-right">
                            Post Views
                          </th>
                          <th className="py-3 px-4 font-medium text-right">
                            Post Engagement
                          </th>
                          <th className="py-3 px-4 font-medium text-right">Score</th>
                          <th className="py-3 px-4 font-medium text-right">
                            Growth 7d
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] text-sm">
                        {[...verifiedProfiles]
                          .sort(
                            (a, b) =>
                              (campaignPostScores[b.uid]?.total ?? -1) -
                              (campaignPostScores[a.uid]?.total ?? -1),
                          )
                          .map((p, i) => {
                            const score = campaignPostScores[p.uid];
                            const growth = fastestGrowing[p.uid];
                            return (
                              <tr key={p.uid}>
                                <td className="py-3 px-4 font-mono text-zinc-400 tabular-nums">
                                  #{i + 1}
                                </td>
                                <td className="py-3 px-4 text-white font-medium">
                                  {p.displayName} (@{p.username})
                                </td>
                                <td className="py-3 px-4 text-right font-mono text-zinc-300 tabular-nums">
                                  {score ? formatNumberCompact(score.views) : '—'}
                                </td>
                                <td className="py-3 px-4 text-right font-mono text-zinc-300 tabular-nums">
                                  {score ? formatNumberCompact(score.engagement) : '—'}
                                </td>
                                <td className="py-3 px-4 text-right font-mono text-amber-400 font-semibold tabular-nums">
                                  {score ? score.total.toLocaleString() : '—'}
                                </td>
                                <td className="py-3 px-4 text-right font-mono text-zinc-300 tabular-nums">
                                  {growth
                                    ? `${growth.absolute >= 0 ? '+' : ''}${growth.absolute.toLocaleString()}`
                                    : '—'}
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {tab === 'rewards' && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <h1 className="font-display text-2xl font-bold text-white">
                      Reward Administration
                    </h1>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={rewards.length === 0}
                      onClick={() =>
                        exportRowsToCsv(
                          'builders-rewards-report.csv',
                          rewards.map((r) => ({
                            rewardId: r.rewardId,
                            campaignTitle: r.campaignTitle,
                            creatorName: r.creatorName,
                            amount: r.amount,
                            currency: r.currency,
                            status: r.status,
                            txReference: r.txReference || '',
                          }))
                        )
                      }
                    >
                      <Download className="w-4 h-4" />
                      <span>Export CSV</span>
                    </Button>
                  </div>

                  <form
                    onSubmit={handleRewardCreate}
                    className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-4"
                  >
                    <h2 className="font-display text-base font-semibold text-white">
                      Allocate Reward
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <FormField label="Campaign" required>
                        <select
                          value={rewardForm.campaignId}
                          onChange={(e) =>
                            setRewardForm({ ...rewardForm, campaignId: e.target.value })
                          }
                          className={inputBaseClass}
                        >
                          <option value="">Select campaign...</option>
                          {campaigns.map((c) => (
                            <option key={c.campaignId} value={c.campaignId}>
                              {c.title}
                            </option>
                          ))}
                        </select>
                      </FormField>
                      <FormField label="Verified Creator" required>
                        <select
                          value={rewardForm.creatorUid}
                          onChange={(e) =>
                            setRewardForm({ ...rewardForm, creatorUid: e.target.value })
                          }
                          className={inputBaseClass}
                        >
                          <option value="">Select creator...</option>
                          {profiles.map((p) => (
                            <option key={p.uid} value={p.uid}>
                              {p.displayName} (@{p.username})
                            </option>
                          ))}
                        </select>
                      </FormField>
                      <FormField label="Amount" required>
                        <input
                          type="number"
                          value={rewardForm.amount}
                          onChange={(e) =>
                            setRewardForm({ ...rewardForm, amount: e.target.value })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                      <FormField label="Status" required>
                        <select
                          value={rewardForm.status}
                          onChange={(e) =>
                            setRewardForm({
                              ...rewardForm,
                              status: e.target.value as RewardStatus,
                            })
                          }
                          className={inputBaseClass}
                        >
                          <option value="pending">Pending</option>
                          <option value="approved">Approved</option>
                          <option value="paid">Paid</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </FormField>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FormField label="Payment / Tx Reference (optional)">
                        <input
                          type="text"
                          value={rewardForm.txReference}
                          onChange={(e) =>
                            setRewardForm({ ...rewardForm, txReference: e.target.value })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                      <FormField label="Notes (optional)">
                        <input
                          type="text"
                          value={rewardForm.notes}
                          onChange={(e) =>
                            setRewardForm({ ...rewardForm, notes: e.target.value })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                    </div>
                    <div className="flex justify-end">
                      <Button type="submit" disabled={rewardBusy}>
                        {rewardBusy ? 'Saving...' : 'Save Reward Record'}
                      </Button>
                    </div>
                  </form>

                  <div className="rounded-xl bg-[#111115] border border-white/[0.08] overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                          <th className="py-3 px-4 font-medium">Creator</th>
                          <th className="py-3 px-4 font-medium">Campaign</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium text-right">Amount</th>
                          <th className="py-3 px-4 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] text-sm">
                        {rewards.map((r) => (
                          <tr key={r.rewardId}>
                            <td className="py-3.5 px-4 font-medium text-white">
                              {r.creatorName}
                            </td>
                            <td className="py-3.5 px-4 text-zinc-300">
                              {r.campaignTitle}
                            </td>
                            <td className="py-3.5 px-4">
                              <StatusLabel status={r.status} />
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono text-white tabular-nums">
                              {r.amount.toLocaleString()} {r.currency}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              {r.status !== 'paid' && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={async () => {
                                    await adminSaveReward({
                                      existingReward: r,
                                      data: {
                                        campaignId: r.campaignId,
                                        campaignTitle: r.campaignTitle,
                                        creatorUid: r.creatorUid,
                                        creatorName: r.creatorName,
                                        amount: r.amount,
                                        currency: r.currency,
                                        terms: r.terms,
                                        status: 'paid',
                                        txReference: r.txReference || 'Manual settlement',
                                        notes: r.notes,
                                      },
                                      adminUid,
                                      adminEmail,
                                    });
                                    await loadAll();
                                  }}
                                >
                                  Mark Paid
                                </Button>
                              )}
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
                  <h1 className="font-display text-2xl font-bold text-white">
                    Admin Notifications
                  </h1>
                  {notifications.length === 0 ? (
                    <EmptyState
                      title="No Admin Notifications"
                      description="System notifications appear here."
                    />
                  ) : (
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] divide-y divide-white/[0.06]">
                      {notifications.map((n) => (
                        <div key={n.notificationId} className="p-4 space-y-1">
                          <p className="text-sm font-medium text-white">{n.title}</p>
                          <p className="text-xs text-zinc-400">{n.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'settings' && (
                <div className="space-y-6">
                  <h1 className="font-display text-2xl font-bold text-white">
                    Scoring & Platform Settings
                  </h1>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setSettingsBusy(true);
                      try {
                        await adminSavePlatformSettings({
                          settings: settingsForm,
                          adminUid,
                          adminEmail,
                        });
                        showToast({ type: 'success', title: 'Platform settings saved' });
                        await loadAll();
                      } finally {
                        setSettingsBusy(false);
                      }
                    }}
                    className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <FormField label="View Weight">
                        <input
                          type="number"
                          step="0.001"
                          value={settingsForm.viewWeight}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              viewWeight: Number(e.target.value),
                            })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                      <FormField label="Like Weight">
                        <input
                          type="number"
                          step="0.1"
                          value={settingsForm.likeWeight}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              likeWeight: Number(e.target.value),
                            })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                      <FormField label="Comment Weight">
                        <input
                          type="number"
                          step="0.1"
                          value={settingsForm.commentWeight}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              commentWeight: Number(e.target.value),
                            })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                      <FormField label="Share Weight">
                        <input
                          type="number"
                          step="0.1"
                          value={settingsForm.shareWeight}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              shareWeight: Number(e.target.value),
                            })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                      <FormField label="Campaign Completion Bonus">
                        <input
                          type="number"
                          value={settingsForm.campaignBonus}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              campaignBonus: Number(e.target.value),
                            })
                          }
                          className={inputBaseClass}
                        />
                      </FormField>
                    </div>
                    <label className="flex items-center gap-2 text-sm text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsForm.allowResubmission}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            allowResubmission: e.target.checked,
                          })
                        }
                        className="rounded border-white/20 bg-[#0A0A0D] text-amber-400"
                      />
                      <span>Allow rejected creators to resubmit verification dossier</span>
                    </label>
                    <div className="flex justify-end">
                      <Button type="submit" disabled={settingsBusy}>
                        {settingsBusy ? 'Saving...' : 'Save Scoring Settings'}
                      </Button>
                    </div>
                  </form>
                </div>
              )}

              {tab === 'audit' && (
                <div className="space-y-5">
                  <h1 className="font-display text-2xl font-bold text-white">
                    Immutable Audit Logs
                  </h1>
                  {auditLogs.length === 0 ? (
                    <EmptyState
                      title="No Audit Logs Yet"
                      description="Administrative actions are recorded automatically here."
                    />
                  ) : (
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                            <th className="py-3 px-4 font-medium">Action</th>
                            <th className="py-3 px-4 font-medium">Actor</th>
                            <th className="py-3 px-4 font-medium">Target</th>
                            <th className="py-3 px-4 font-medium">Reason / Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06] text-xs">
                          {auditLogs.map((log) => (
                            <tr key={log.logId}>
                              <td className="py-3 px-4 font-mono text-amber-300">
                                {log.action}
                              </td>
                              <td className="py-3 px-4 text-zinc-300">{log.actorEmail}</td>
                              <td className="py-3 px-4 font-mono text-zinc-400">
                                {log.targetCollection}/{log.targetId}
                              </td>
                              <td className="py-3 px-4 text-zinc-400">
                                {log.reason || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

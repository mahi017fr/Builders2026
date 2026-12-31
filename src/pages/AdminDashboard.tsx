import React, { useEffect, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Database,
  Download,
  FileText,
  Handshake,
  LayoutDashboard,
  Moon,
  Pin,
  RefreshCw,
  ScrollText,
  Search,
  Sun,
  Settings,
  ShieldCheck,
  Trash2,
  Trophy,
  UserCog,
  Users,
  X,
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
  CampaignTask,
  CreatorApplication,
  CreatorProfile,
  MetricRecord,
  NotificationItem,
  PlatformSettings,
  Project,
  ProjectApplication,
  Reward,
  RewardStatus,
  Submission,
  SubmissionStatus,
  UserAccount,
} from '../types/builders';
import { useAuth } from '../context/AuthContext';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL } from '../lib/firebase';
import {
  adminLoginEmailForIdentifier,
  ALL_MODERATOR_PERMISSIONS,
  STAFF_PERMISSION_LABELS,
  STAFF_PERMISSION_PRESETS,
  STAFF_PERMISSIONS,
  type ModeratorProfile,
  type StaffPermission,
} from '../lib/staffPermissions';
import {
  adminDeleteCampaign,
  adminFetchCampaignAudience,
  adminFetchCampaignTasks,
  adminFetchWalletAddresses,
  adminFetchCollection,
  adminReviewCampaignApplication,
  adminReviewCreatorApplication,
  adminReviewSubmissionAndMetrics,
  adminSaveCampaign,
  adminSaveManualCreatorMetrics,
  adminSaveManualSiteMetrics,
  adminSavePlatformSettings,
  adminSaveReward,
  adminSeedInitialPlatformData,
  adminToggleCampaignPin,
  adminToggleCreatorPin,
  adminToggleCreatorSuspension,
  adminUpdateCreatorCountryNiche,
  adminDeleteCreator,
  adminDeleteNotification,
  adminDeleteProjectApplication,
  adminSendCustomNotification,
  adminUpdateProjectApplication,
  fetchPlatformSettings,
  makeCampaignTaskId,
} from '../services/firestoreService';
import {
  COMMON_COUNTRIES,
  CREATOR_NICHES,
  evaluateEligibility,
  type CampaignAudienceType,
} from '../lib/campaignEligibility';
import {
  campaignSchema,
  DEFAULT_PLATFORM_SETTINGS,
  exportRowsToCsv,
  formatNumberCompact,
  formatRelativeTime,
  metricEntrySchema,
  resolveLeaderboardIdentity,
} from '../lib/validation';
import {
  getCampaignPosts,
  getCreators,
  getFastestGrowing,
  getManualCreatorMetrics,
  getManualSiteMetrics,
  getSiteStats,
  isFreshManualMetrics,
  type CreatorDoc,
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
  | 'project_apps'
  | 'campaigns'
  | 'campaign_apps'
  | 'submissions'
  | 'analytics'
  | 'leaderboard'
  | 'rewards'
  | 'notifications'
  | 'settings'
  | 'audit'
  | 'moderators';

/** Turn a raw Firestore error (JSON with auth info) into a readable message. */
function friendlyFirestoreError(err: any): string {
  const raw = err?.message || '';
  if (raw.startsWith('Permission denied')) return raw;
  if (raw.includes('Missing or insufficient permissions')) {
    return 'Firestore permission denied for this action. If you signed in with email and password, verify your email first; otherwise your moderator permissions may not include it.';
  }
  try {
    const parsed = JSON.parse(raw);
    return parsed.error || raw;
  } catch {
    return raw || 'Something went wrong.';
  }
}

/** Compress an uploaded image client-side to a data URL that fits the
 *  campaign doc (no Firebase Storage setup needed). Shrinks dimension
 *  then quality until under maxChars. */
async function imageFileToDataUrl(file: File, maxDim: number, maxChars: number): Promise<string> {
  const bitmap = await createImageBitmap(file);
  let dim = maxDim;
  for (let attempt = 0; attempt < 6; attempt++) {
    const scale = Math.min(1, dim / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not process that image.');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.8, 0.7, 0.6]) {
      const url = canvas.toDataURL('image/webp', quality);
      if (url.length <= maxChars) return url;
    }
    dim = Math.round(dim * 0.7);
  }
  throw new Error('Image is too large even after compression — try a smaller image.');
}

function ImageUploadField({ label, hint, value, onChange, maxDim, maxChars, previewClass }: {
  label: string; hint?: string; value: string; onChange: (v: string) => void;
  maxDim: number; maxChars: number; previewClass: string;
}) {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const isData = value.startsWith('data:image/');
  return (
    <FormField label={label} hint={hint}>
      <div className="flex items-center gap-3">
        {value ? (
          <img src={value} alt="" className={`${previewClass} rounded-lg object-cover border border-white/10 bg-white/5`} />
        ) : (
          <div className={`${previewClass} rounded-lg border border-dashed border-white/15 bg-white/[0.03]`} />
        )}
        <div className="flex flex-wrap gap-2">
          <label className="ak-admin-chip cursor-pointer">
            {busy ? 'Uploading…' : value ? 'Change image' : 'Upload image'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              disabled={busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setBusy(true);
                try {
                  onChange(await imageFileToDataUrl(file, maxDim, maxChars));
                } catch (err: any) {
                  showToast({ type: 'error', title: 'Image upload failed', description: err?.message || 'Try another image.' });
                } finally { setBusy(false); }
              }}
            />
          </label>
          {value && (
            <button type="button" className="ak-admin-chip" onClick={() => onChange('')}>Remove</button>
          )}
        </div>
      </div>
      <input
        type="url"
        value={isData ? '' : value}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputBaseClass} mt-2`}
        placeholder={isData ? 'Uploaded image — or paste an https:// URL to replace' : 'or paste https:// image URL'}
      />
    </FormField>
  );
}

export function AdminDashboard({ onBackToSite }: { onBackToSite: () => void }) {
  const { firebaseUser, isAdmin, isOwnerAdmin, isStaff, staffRole, moderatorProfile, can, notifications, signInEmail, resendVerificationEmail, logout } =
    useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [adminTheme, setAdminTheme] = useState<'black' | 'dark'>(() =>
    typeof window !== 'undefined' && window.localStorage.getItem('akatsuki-admin-theme') === 'dark'
      ? 'dark'
      : 'black'
  );
  const [navSearch, setNavSearch] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [sectionQuery, setSectionQuery] = useState('');
  const [sortMode, setSortMode] = useState<'default' | 'newest' | 'oldest' | 'name' | 'status'>('default');
  const [moderators, setModerators] = useState<ModeratorProfile[]>([]);
  const [moderatorBusy, setModeratorBusy] = useState(false);
  const [moderatorForm, setModeratorForm] = useState({ username: '', displayName: '', password: '' });
  const [moderatorPermissions, setModeratorPermissions] = useState<StaffPermission[]>(['overview.view']);
  const [moderatorFullControl, setModeratorFullControl] = useState(false);
  const [editingModerator, setEditingModerator] = useState<ModeratorProfile | null>(null);
  const [resetModerator, setResetModerator] = useState<ModeratorProfile | null>(null);
  const [resetPassword, setResetPassword] = useState('');

  useEffect(() => {
    window.localStorage.setItem('akatsuki-admin-theme', adminTheme);
  }, [adminTheme]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(true);
      }
      if (event.key === 'Escape') setPaletteOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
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
  const [creatorDocsByUid, setCreatorDocsByUid] = useState<
    Record<string, CreatorDoc>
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
  const [deleteTarget, setDeleteTarget] = useState<CreatorProfile | null>(null);

  const [deleteProjectAppTarget, setDeleteProjectAppTarget] =
    useState<ProjectApplication | null>(null);
  const [deleteProjectAppBusy, setDeleteProjectAppBusy] = useState(false);

  const [allNotifications, setAllNotifications] = useState<NotificationItem[]>([]);
  const [deleteNotifTarget, setDeleteNotifTarget] =
    useState<NotificationItem | null>(null);
  const [deleteNotifBusy, setDeleteNotifBusy] = useState(false);
  const [customNotif, setCustomNotif] = useState({
    title: '',
    message: '',
    linkView: '',
    audience: 'approved' as 'approved' | 'all' | 'specific',
    creatorUid: '',
    creatorSearch: '',
  });
  const [customNotifBusy, setCustomNotifBusy] = useState(false);

  const [campForm, setCampForm] = useState({
    // Legacy Partner Project link (preserved on edit, never required).
    projectId: '',
    // Brand details live on the campaign itself — no separate
    // Partner Project step.
    projectName: '',
    projectWebsite: '',
    projectXUrl: '',
    projectDiscord: '',
    projectTelegram: '',
    projectCategory: '',
    projectDescription: '',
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
  // Campaign audience + eligibility rules (2026-12-30 rebuild).
  const [campAudienceType, setCampAudienceType] =
    useState<CampaignAudienceType>('all');
  const [campSelectedIds, setCampSelectedIds] = useState<string[]>([]);
  const [campCreatorSearch, setCampCreatorSearch] = useState('');
  const [campCreatorNicheFilter, setCampCreatorNicheFilter] = useState('all');
  const [campCreatorCountryFilter, setCampCreatorCountryFilter] = useState('all');
  const [campRuleCountries, setCampRuleCountries] = useState<string[]>([]);
  const [campRuleCountryInput, setCampRuleCountryInput] = useState('');
  const [campRuleNiches, setCampRuleNiches] = useState<string[]>([]);
  const [campMinFollowers, setCampMinFollowers] = useState('');
  const [campSendNotification, setCampSendNotification] = useState(false);
  // Campaign tasks (private briefs in campaignTasks collection).
  const [campaignTasks, setCampaignTasks] = useState<CampaignTask[]>([]);
  const [campTasks, setCampTasks] = useState<
    {
      taskId: string;
      title: string;
      instructions: string;
      hashtagsText: string;
      mentionsText: string;
      dos: string;
      donts: string;
      referenceLinksText: string;
      deadline: string;
      postsRequired: string;
      rewardAmount: string;
    }[]
  >([]);
  const [subCampaignFilter, setSubCampaignFilter] = useState('all');
  const [subTaskFilter, setSubTaskFilter] = useState('all');
  // Wallet addresses for submission review, read from profilePrivate
  // at display time; only loaded with rewards.manage (rules enforce).
  const [walletByUid, setWalletByUid] = useState<Record<string, string>>({});
  const [copiedWalletUid, setCopiedWalletUid] = useState('');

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
  const [adminLoginEmail, setAdminLoginEmail] = useState('');
  const [adminLoginPassword, setAdminLoginPassword] = useState('');
  const [adminLoginBusy, setAdminLoginBusy] = useState(false);
  const [adminLoginError, setAdminLoginError] = useState('');

  // Email verification step for the admin email/password account.
  const [verifySent, setVerifySent] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState('');

  const loadAll = async () => {
    if (!isStaff) return;
    const fetchIf = async <T,>(allowed: boolean, collectionName: string): Promise<T[]> =>
      allowed ? adminFetchCollection<T>(collectionName) : [];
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
        taskList,
        notifList,
        logList,
        cfg,
      ] = await Promise.all([
        fetchIf<UserAccount>(can('overview.view') || can('creator_apps.review') || can('creators.manage'), 'users'),
        fetchIf<CreatorApplication>(can('creator_apps.review') || can('overview.view'), 'creatorApplications'),
        fetchIf<CreatorProfile>(can('overview.view') || can('creator_apps.review') || can('creators.manage') || can('creators.metrics') || can('site.metrics') || can('leaderboard.view') || can('rewards.manage') || can('campaigns.manage') || can('notifications.manage'), 'profiles'),
        fetchIf<Project>(can('projects.manage') || can('campaigns.manage') || can('overview.view'), 'projects'),
        fetchIf<ProjectApplication>(can('project_apps.review') || can('overview.view'), 'projectApplications'),
        fetchIf<Campaign>(can('campaigns.manage') || can('campaign_apps.review') || can('submissions.review') || can('rewards.manage') || can('analytics.view') || can('overview.view'), 'campaigns'),
        fetchIf<CampaignApplication>(can('campaign_apps.review') || can('overview.view'), 'campaignApplications'),
        fetchIf<Submission>(can('submissions.review') || can('analytics.view') || can('overview.view'), 'submissions'),
        fetchIf<MetricRecord>(can('submissions.review') || can('analytics.view'), 'metricRecords'),
        fetchIf<Reward>(can('rewards.manage') || can('overview.view'), 'rewards'),
        can('campaigns.manage') || can('submissions.review')
          ? adminFetchCampaignTasks().catch(() => [] as CampaignTask[])
          : Promise.resolve([] as CampaignTask[]),
        fetchIf<NotificationItem>(can('notifications.manage'), 'notifications'),
        fetchIf<AdminLog>(can('audit.view'), 'adminLogs'),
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
      setCampaignTasks(taskList);
      setAllNotifications(
        notifList.sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        })
      );
      if (can('rewards.manage')) {
        void adminFetchWalletAddresses(subList.map((sub) => sub.creatorUid))
          .then(setWalletByUid)
          .catch(() => setWalletByUid({}));
      } else {
        setWalletByUid({});
      }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStaff, moderatorProfile?.uid, moderatorProfile?.permissions?.join(',')]);

  // Campaign-post scores + fastest-growing ranking + site totals, from
  // the new collections. Independent of the admin data load above.
  useEffect(() => {
    if (!isStaff) return;
    let mounted = true;
    (async () => {
      const [posts, growing, stats, manual, manualSite, allCreators] = await Promise.all([
        getCampaignPosts(),
        getFastestGrowing(7),
        getSiteStats(),
        getManualCreatorMetrics(),
        getManualSiteMetrics(),
        getCreators(),
      ]);
      if (!mounted) return;
      const docsMap: Record<string, CreatorDoc> = {};
      for (const c of allCreators) docsMap[c.uid] = c;
      setCreatorDocsByUid(docsMap);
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
  }, [isStaff]);

  // Signed in as the admin email, but the email isn't verified yet. Firestore
  // only grants admin access to verified accounts, so send the link once.
  const needsEmailVerification =
    Boolean(firebaseUser) &&
    !isStaff &&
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
    const identifier = adminLoginEmail.trim();
    const password = adminLoginPassword;
    if (!identifier || !password) {
      setAdminLoginError('Username/email and password are both required.');
      return;
    }
    // Moderators sign in with a username; the owner/full admin uses email.
    // There is deliberately no client-side account auto-setup path.
    // adminLoginEmailForIdentifier canonicalises @username, bare
    // username and the full synthetic moderator email to the exact
    // address the create endpoint stored; treating "@username" as an
    // email address was the "wrong password" bug.
    const email = adminLoginEmailForIdentifier(identifier);
    setAdminLoginError('');
    setAdminLoginBusy(true);
    try {
      await signInEmail(email, password);
    } catch (err: any) {
      // Only genuine credential rejections may say "wrong password".
      // Service/config errors (auth/internal-error, auth/api-key-not-valid,
      // auth/app-not-authorized, ...) used to fall through to that same
      // message, which made a broken sign-in service indistinguishable
      // from a wrong moderator password. Surface the code instead.
      const code = String(err?.code || '');
      setAdminLoginError(
        code === 'auth/operation-not-allowed'
          ? 'Email/password sign-in is not enabled in Firebase Authentication. Enable it in the Firebase console, then try again.'
          : code === 'auth/user-disabled'
            ? 'This moderator account is disabled. Ask the owner admin to enable it.'
            : code === 'auth/too-many-requests'
              ? 'Too many failed attempts. Wait a few minutes, then try again.'
              : code === 'auth/network-request-failed'
                ? 'Network problem while signing in. Check your connection and try again.'
                : code === 'auth/invalid-credential' ||
                    code === 'auth/user-not-found' ||
                    code === 'auth/wrong-password' ||
                    code === 'auth/invalid-email'
                  ? 'Wrong username/email or password.'
                  : `Sign-in failed (${code || 'unknown error'}). Screenshot this message and send it to the owner admin.`
      );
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

  // NOTE: nav computation, moderator loading and their effects MUST stay
  // above the first early return below. Hooks after a gate change the
  // hook count when auth/staff state flips and crash React (#300/#310).
  const verifiedProfiles = profiles.filter((p) => p.verificationStatus === 'approved');
  const pendingCreatorAppsCount = creatorApps.filter((a) => a.status === 'pending').length;
  const pendingCampaignAppsCount = campaignApps.filter((a) => a.status === 'pending').length;
  const pendingSubsCount = submissions.filter((s) => s.status === 'pending_review').length;
  const pendingPartnerCount = projectApps.filter((a) => a.status === 'pending').length;

  const allNavItems: {
    id: AdminTab;
    label: string;
    icon: React.ComponentType<any>;
    group: 'Platform' | 'Operations' | 'System';
    permission?: StaffPermission;
    anyPermission?: StaffPermission[];
    badge?: number;
    ownerOnly?: boolean;
  }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, group: 'Platform', permission: 'overview.view' },
    { id: 'creator_apps', label: 'Creator Applications', icon: ClipboardCheck, group: 'Platform', permission: 'creator_apps.review', badge: pendingCreatorAppsCount },
    { id: 'creators', label: 'Creators', icon: Users, group: 'Platform', anyPermission: ['creators.manage', 'creators.metrics', 'site.metrics'], badge: verifiedProfiles.length },
    { id: 'project_apps', label: 'Project Applications', icon: Handshake, group: 'Operations', permission: 'project_apps.review', badge: pendingPartnerCount },
    { id: 'campaigns', label: 'Campaigns', icon: Briefcase, group: 'Operations', permission: 'campaigns.manage', badge: campaigns.filter((c) => c.status === 'active').length },
    { id: 'campaign_apps', label: 'Campaign Applications', icon: FileText, group: 'Operations', permission: 'campaign_apps.review', badge: pendingCampaignAppsCount },
    { id: 'submissions', label: 'Submissions', icon: Activity, group: 'Operations', permission: 'submissions.review', badge: pendingSubsCount },
    { id: 'analytics', label: 'Analytics', icon: BarChart3, group: 'Operations', permission: 'analytics.view' },
    { id: 'leaderboard', label: 'Leaderboard', icon: Trophy, group: 'Operations', permission: 'leaderboard.view' },
    { id: 'rewards', label: 'Rewards', icon: Award, group: 'Operations', permission: 'rewards.manage', badge: rewards.filter((r) => r.status === 'pending').length },
    { id: 'notifications', label: 'Notifications', icon: Bell, group: 'System', permission: 'notifications.manage' },
    { id: 'moderators', label: 'Moderators', icon: UserCog, group: 'System', permission: 'moderators.manage', ownerOnly: true, badge: moderators.filter((m) => m.active).length },
    { id: 'settings', label: 'Admin Settings', icon: Settings, group: 'System', permission: 'settings.manage' },
    { id: 'audit', label: 'Audit Logs', icon: ScrollText, group: 'System', permission: 'audit.view' },
  ];
  const navItems = allNavItems.filter((item) =>
    item.ownerOnly
      ? isOwnerAdmin
      : item.anyPermission
        ? item.anyPermission.some((permission) => can(permission))
        : !item.permission || can(item.permission)
  );
  const visibleNavItems = navItems.filter((item) =>
    item.label.toLowerCase().includes(navSearch.trim().toLowerCase())
  );

  // Keep the open section inside the staff member's permissions.
  useEffect(() => {
    if (navItems.length && !navItems.some((item) => item.id === tab)) {
      setTab(navItems[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, isOwnerAdmin, moderatorProfile?.permissions?.join(',')]);

  const moderatorApi = async (payload: Record<string, unknown>) => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('Owner session expired. Sign in again.');
    const res = await fetch('/api/moderator-accounts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Moderator request failed');
    return data;
  };

  const loadModerators = async () => {
    if (!isOwnerAdmin) return;
    try {
      const data = await moderatorApi({ action: 'list' });
      setModerators(data.moderators || []);
    } catch (err: any) {
      showToast({ type: 'error', title: 'Could not load moderators', description: err.message });
    }
  };

  useEffect(() => {
    if (isOwnerAdmin) void loadModerators();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOwnerAdmin]);

  if (!firebaseUser) {
    return (
      <div className={`ak-admin ak-admin--${adminTheme} max-w-none px-4 py-20`}><div className="max-w-md mx-auto">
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
              Owner/full admin: sign in with email. Moderator: sign in with your username. Use the password the owner gave you.
            </p>
          </div>
          <FormField label="Admin email or moderator username">
            <input
              type="text"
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
            {adminLoginBusy ? 'Signing in...' : 'Sign In to Admin Console'}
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
      </div></div>
    );
  }

  if (!isStaff) {
    if (needsEmailVerification) {
      return (
        <div className={`ak-admin ak-admin--${adminTheme} max-w-none px-4 py-20`}><div className="max-w-md mx-auto">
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
        </div></div>
      );
    }
    return (
      <div className={`ak-admin ak-admin--${adminTheme} px-4 py-20`}><div className="max-w-xl mx-auto text-center space-y-4">
        <ShieldCheck className="w-8 h-8 text-rose-400 mx-auto" />
        <h1 className="font-display text-2xl font-bold text-white">
          Administrator Access Required
        </h1>
        <p className="text-sm text-zinc-400">
          You&apos;re signed in as {firebaseUser.email}, which does not have an active staff permission profile. This console is restricted to the owner admin and active moderators.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button onClick={() => void logout()}>
            Sign out &amp; use moderator login
          </Button>
          <Button variant="secondary" onClick={onBackToSite}>
            Return to Platform
          </Button>
        </div>
        <p className="text-xs text-zinc-500">
          Moderator? You are signed in with a creator account. Sign out first,
          then sign in here with your moderator username and password.
        </p>
      </div></div>
    );
  }

  const adminUid = firebaseUser.uid;
  const adminEmail = moderatorProfile ? `@${moderatorProfile.username}` : firebaseUser.email || 'admin@builders';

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
      if (decision === 'approved') {
        try {
          const token = await auth.currentUser?.getIdToken();
          const res = await fetch('/api/send-approval-email', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ uid: app.uid }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          showToast({
            type: res.ok ? 'success' : 'error',
            title: res.ok
              ? 'Approval email sent'
              : `Approval email failed: ${data.error || res.status}`,
          });
        } catch {
          showToast({ type: 'error', title: 'Approval email failed: network' });
        }
      }
      showToast({ type: 'success', title: `Creator application ${decision}` });
      setReviewCreatorTarget(null);
      setReviewCreatorFeedback('');
      await loadAll();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Action failed', description: friendlyFirestoreError(err) });
    }
  };

  // Eligible-creator preview for the campaign form: approved creators
  // who are selected (when audience=selected) AND meet the rules.
  // Followers come from the server-synced creators docs, matching the
  // server-side enforcement in api/apply-campaign.ts.
  const campEligibilityRules = {
    countries: campRuleCountries,
    niches: campRuleNiches,
    minFollowers: Math.max(0, parseInt(campMinFollowers, 10) || 0),
  };
  const campEligibleCreators = profiles.filter(
    (prof) =>
      prof.verificationStatus === 'approved' &&
      evaluateEligibility(campAudienceType, campEligibilityRules, {
        approved: true,
        country: prof.country,
        niche: prof.niche,
        followers: creatorDocsByUid[prof.uid]?.profile.followers ?? null,
        selected: campSelectedIds.includes(prof.uid),
      }).eligible
  );
  const resetCampAudience = () => {
    setCampAudienceType('all');
    setCampSelectedIds([]);
    setCampCreatorSearch('');
    setCampCreatorNicheFilter('all');
    setCampCreatorCountryFilter('all');
    setCampRuleCountries([]);
    setCampRuleCountryInput('');
    setCampRuleNiches([]);
    setCampMinFollowers('');
    setCampSendNotification(false);
    setCampTasks([]);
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
    // Legacy campaigns may still link a Partner Project; use it only
    // as a logo fallback. New campaigns need no project at all.
    const legacyProj = parsed.data.projectId
      ? projects.find((p) => p.projectId === parsed.data.projectId)
      : undefined;
    const invalidTask = campTasks.find(
      (t) =>
        !t.title.trim() ||
        !t.instructions.trim() ||
        !t.deadline ||
        !(parseInt(t.postsRequired, 10) >= 1)
    );
    if (invalidTask) {
      showToast({
        type: 'error',
        title: 'Each task needs a title, instructions, deadline and posts required',
      });
      return;
    }
    const tasksToSave: CampaignTask[] = campTasks.map((t) => ({
      taskId: t.taskId,
      campaignId: editingCamp?.campaignId || '',
      title: t.title.trim(),
      instructions: t.instructions.trim(),
      hashtags: t.hashtagsText.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean),
      mentions: t.mentionsText.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean),
      dos: t.dos.trim() || undefined,
      donts: t.donts.trim() || undefined,
      referenceLinks: t.referenceLinksText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [label, url] = line.includes('|')
            ? line.split('|').map((x) => x.trim())
            : ['', line];
          return { label: label || url, url };
        }),
      deadline: t.deadline,
      postsRequired: Math.max(1, parseInt(t.postsRequired, 10) || 1),
      rewardAmount: t.rewardAmount.trim()
        ? Math.max(0, Number(t.rewardAmount) || 0)
        : undefined,
      rewardCurrency: parsed.data.currency,
      createdBy: adminUid,
      createdAt: null,
      updatedAt: null,
    }));
    setCampBusy(true);
    try {
      await adminSaveCampaign({
        existingCampaign: editingCamp || undefined,
        data: {
          projectId: parsed.data.projectId || undefined,
          projectName: parsed.data.projectName,
          projectLogoUrl:
            parsed.data.projectLogoUrl || legacyProj?.logoUrl || undefined,
          projectWebsite: parsed.data.projectWebsite || undefined,
          projectXUrl: parsed.data.projectXUrl || undefined,
          projectDiscord: parsed.data.projectDiscord || undefined,
          projectTelegram: parsed.data.projectTelegram || undefined,
          projectCategory: parsed.data.projectCategory || undefined,
          projectDescription: parsed.data.projectDescription || undefined,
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
          audienceType: campAudienceType,
          eligibilityRules: campEligibilityRules,
          sendNotification: campSendNotification,
        },
        selectedCreatorIds: campSelectedIds,
        tasks: tasksToSave,
        notifyCreatorIds: campEligibleCreators.map((c) => c.uid),
        adminUid,
        adminEmail,
      });
      showToast({
        type: 'success',
        title: editingCamp ? 'Campaign updated' : 'Campaign created',
      });
      setEditingCamp(null);
      resetCampAudience();
      setCampForm({
        projectId: '',
        projectName: '',
        projectWebsite: '',
        projectXUrl: '',
        projectDiscord: '',
        projectTelegram: '',
        projectCategory: '',
        projectDescription: '',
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


  const matchesSectionQuery = (value: unknown) => {
    const q = sectionQuery.trim().toLowerCase();
    return !q || JSON.stringify(value).toLowerCase().includes(q);
  };
  const sortRows = <T,>(rows: T[]): T[] => {
    if (sortMode === 'default') return rows;
    const time = (row: any) => row?.createdAt?.toMillis?.() ?? row?.updatedAt?.toMillis?.() ?? 0;
    const name = (row: any) => String(row?.displayName || row?.title || row?.name || row?.username || row?.action || '');
    return [...rows].sort((a: any, b: any) =>
      sortMode === 'newest' ? time(b) - time(a)
      : sortMode === 'oldest' ? time(a) - time(b)
      : sortMode === 'name' ? name(a).localeCompare(name(b))
      : String(a?.status || a?.verificationStatus || '').localeCompare(String(b?.status || b?.verificationStatus || ''))
    );
  };
  const filteredCreatorApps = sortRows(sortedCreatorApps.filter(matchesSectionQuery));
  const filteredProfiles = sortRows(profiles.filter(matchesSectionQuery));
  const filteredProjectApps = sortRows(projectApps.filter(matchesSectionQuery));
  const filteredCampaigns = sortRows(sortedCampaigns.filter(matchesSectionQuery));
  const filteredCampaignApps = sortRows(campaignApps.filter(matchesSectionQuery));
  const filteredSubmissions = sortRows(
    submissions
      .filter(matchesSectionQuery)
      .filter(
        (sub) =>
          (subCampaignFilter === 'all' || sub.campaignId === subCampaignFilter) &&
          (subTaskFilter === 'all' ||
            (subTaskFilter === 'none' ? !sub.taskId : sub.taskId === subTaskFilter))
      )
  );
  const filteredRewards = sortRows(rewards.filter(matchesSectionQuery));
  const filteredAuditLogs = sortRows(auditLogs.filter(matchesSectionQuery));
  const filteredModerators = sortRows(moderators.filter(matchesSectionQuery));

  const exportCurrentSection = () => {
    const rowsByTab: Partial<Record<AdminTab, Record<string, unknown>[]>> = {
      creator_apps: filteredCreatorApps as any,
      creators: filteredProfiles as any,
      project_apps: filteredProjectApps as any,
      campaigns: filteredCampaigns as any,
      campaign_apps: filteredCampaignApps as any,
      submissions: filteredSubmissions as any,
      rewards: filteredRewards as any,
      audit: filteredAuditLogs as any,
      moderators: filteredModerators.map((m) => ({ uid: m.uid, username: m.username, displayName: m.displayName, active: m.active, permissions: m.permissions.join(' ') })),
    };
    const rows = rowsByTab[tab] || [];
    if (!rows.length) {
      showToast({ type: 'error', title: 'Nothing to export in this section' });
      return;
    }
    exportRowsToCsv(`akatsukilabs-admin-${tab}.csv`, rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v && typeof v === 'object' ? JSON.stringify(v) : v]))));
  };

  const toggleModeratorPermission = (permission: StaffPermission) => {
    if (moderatorFullControl) setModeratorFullControl(false);
    setModeratorPermissions((prev) =>
      prev.includes(permission) ? prev.filter((p) => p !== permission) : [...prev, permission]
    );
  };

  const handleSaveModerator = async (e: React.FormEvent) => {
    e.preventDefault();
    setModeratorBusy(true);
    try {
      if (editingModerator) {
        await moderatorApi({
          action: 'update',
          uid: editingModerator.uid,
          displayName: moderatorForm.displayName,
          permissions: moderatorPermissions,
          fullControl: moderatorFullControl,
          active: editingModerator.active,
        });
        showToast({ type: 'success', title: `Moderator @${editingModerator.username} updated` });
      } else {
        await moderatorApi({
          action: 'create',
          username: moderatorForm.username,
          displayName: moderatorForm.displayName,
          password: moderatorForm.password,
          permissions: moderatorPermissions,
          fullControl: moderatorFullControl,
        });
        showToast({
          type: 'success',
          title: 'Moderator created',
          description: 'They can now sign in at /admin with their username and password.',
        });
      }
      setEditingModerator(null);
      setModeratorForm({ username: '', displayName: '', password: '' });
      setModeratorPermissions(['overview.view']); setModeratorFullControl(false);
      await loadModerators();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Moderator save failed', description: err.message });
    } finally {
      setModeratorBusy(false);
    }
  };

  const handleModeratorActive = async (moderator: ModeratorProfile) => {
    setModeratorBusy(true);
    try {
      await moderatorApi({
        action: 'update', uid: moderator.uid, displayName: moderator.displayName,
        permissions: moderator.permissions, fullControl: Boolean(moderator.fullControl), active: !moderator.active,
      });
      showToast({ type: 'success', title: moderator.active ? 'Moderator disabled' : 'Moderator enabled' });
      await loadModerators();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Moderator update failed', description: err.message });
    } finally { setModeratorBusy(false); }
  };

  const handleModeratorReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetModerator) return;
    setModeratorBusy(true);
    try {
      await moderatorApi({ action: 'resetPassword', uid: resetModerator.uid, password: resetPassword });
      showToast({ type: 'success', title: `Password reset for @${resetModerator.username}` });
      setResetModerator(null);
      setResetPassword('');
    } catch (err: any) {
      showToast({ type: 'error', title: 'Password reset failed', description: err.message });
    } finally { setModeratorBusy(false); }
  };

  const handleModeratorDelete = async (moderator: ModeratorProfile) => {
    if (!window.confirm(`Delete moderator @${moderator.username}? Their login will stop working.`)) return;
    setModeratorBusy(true);
    try {
      await moderatorApi({ action: 'delete', uid: moderator.uid });
      showToast({ type: 'success', title: 'Moderator deleted' });
      await loadModerators();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Moderator delete failed', description: err.message });
    } finally { setModeratorBusy(false); }
  };

  const weeklyManual = manualSiteMetrics && isFreshManualMetrics(manualSiteMetrics)
    ? manualSiteMetrics
    : null;
  const queueChartData = [
    { name: 'Creator apps', pending: pendingCreatorAppsCount, total: creatorApps.length },
    { name: 'Project apps', pending: pendingPartnerCount, total: projectApps.length },
    { name: 'Campaign apps', pending: pendingCampaignAppsCount, total: campaignApps.length },
    { name: 'Submissions', pending: pendingSubsCount, total: submissions.length },
    { name: 'Rewards', pending: rewards.filter((r) => r.status === 'pending').length, total: rewards.length },
  ];
  const paletteItems = [
    ...navItems.map((item) => ({ id: `tab-${item.id}`, label: item.label, hint: 'Open section', tab: item.id })),
    ...profiles.slice(0, 30).map((profile) => ({ id: `creator-${profile.uid}`, label: `${profile.displayName} @${profile.username}`, hint: 'Creator', tab: 'creators' as AdminTab })),
    ...campaigns.slice(0, 30).map((campaign) => ({ id: `campaign-${campaign.campaignId}`, label: campaign.title, hint: 'Campaign', tab: 'campaigns' as AdminTab })),
  ].filter((item) => navItems.some((nav) => nav.id === item.tab))
   .filter((item) => `${item.label} ${item.hint}`.toLowerCase().includes(paletteQuery.trim().toLowerCase()))
   .slice(0, 20);

  return (
    <div className={`ak-admin ak-admin--${adminTheme}`} data-admin-theme={adminTheme}>
      <div className="ak-admin-shell">
        <aside className="ak-admin-sidebar">
          <div className="ak-admin-brand">
            <div>
              <p className="ak-admin-eyebrow">AkatsukiLabs</p>
              <p className="ak-admin-title">Admin Console</p>
              <p className="ak-admin-user">{adminEmail}</p>
              <p className="ak-admin-role">{staffRole === 'owner' ? 'Owner admin' : staffRole === 'admin' ? 'Full admin' : 'Moderator'}</p>
            </div>
            <span className="ak-admin-live-dot" aria-label="Live" />
          </div>

          <button type="button" className="ak-admin-search" onClick={() => setPaletteOpen(true)}>
            <Search className="w-4 h-4" />
            <span>Search admin…</span>
            <kbd>Ctrl K</kbd>
          </button>
          <input
            value={navSearch}
            onChange={(e) => setNavSearch(e.target.value)}
            placeholder="Filter sections"
            className="ak-admin-nav-filter"
            aria-label="Filter admin sections"
          />

          <nav aria-label="Admin navigation" className="ak-admin-nav">
            {(['Platform', 'Operations', 'System'] as const).map((group) => {
              const items = visibleNavItems.filter((item) => item.group === group);
              if (!items.length) return null;
              return (
                <div key={group} className="ak-admin-nav-group">
                  <p>{group}</p>
                  {items.map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => { setTab(item.id); setSectionQuery(''); }}
                        className={active ? 'is-active' : ''}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                        {typeof item.badge === 'number' && item.badge > 0 && <b>{item.badge}</b>}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </nav>

          <div className="ak-admin-theme-toggle" role="group" aria-label="Admin theme">
            <button type="button" className={adminTheme === 'black' ? 'is-active' : ''} onClick={() => setAdminTheme('black')}>
              <Moon className="w-3.5 h-3.5" /> Pure Black
            </button>
            <button type="button" className={adminTheme === 'dark' ? 'is-active' : ''} onClick={() => setAdminTheme('dark')}>
              <Sun className="w-3.5 h-3.5" /> Dark
            </button>
          </div>
          <button type="button" className="ak-admin-signout" onClick={() => void logout()}>Sign out</button>
        </aside>

        <main className="ak-admin-main">
          <div className="ak-admin-toolbar">
            <div className="ak-admin-toolbar-search">
              <Search className="w-4 h-4" />
              <input
                value={sectionQuery}
                onChange={(e) => setSectionQuery(e.target.value)}
                placeholder={`Search ${navItems.find((item) => item.id === tab)?.label || 'section'}…`}
                aria-label="Search current admin section"
              />
              {sectionQuery && <button type="button" onClick={() => setSectionQuery('')} aria-label="Clear search"><X className="w-4 h-4" /></button>}
            </div>
            <select value={sortMode} onChange={(e) => setSortMode(e.target.value as typeof sortMode)} aria-label="Sort current section">
              <option value="default">Default sort</option>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name">Name A–Z</option>
              <option value="status">Status</option>
            </select>
            <button type="button" onClick={() => { void loadAll(); if (isOwnerAdmin) void loadModerators(); }}>
              <RefreshCw className="w-4 h-4" /> Refresh
            </button>
            <button type="button" onClick={exportCurrentSection}>
              <Download className="w-4 h-4" /> CSV
            </button>
          </div>

          {loading ? (
            <LoadingRows count={4} />
          ) : (
            <>
              {tab === 'overview' && (
                <div className="space-y-5">
                  <div className="ak-admin-page-head">
                    <div>
                      <p className="ak-admin-eyebrow">Platform</p>
                      <h1>Overview</h1>
                      <p>Real AkatsukiLabs queues, creators, campaigns and manually checked X totals.</p>
                    </div>
                    {campaigns.length === 0 && isAdmin && (
                      <Button onClick={handleSeedData} disabled={seeding}>
                        <Database className="w-4 h-4" />
                        <span>{seeding ? 'Seeding...' : 'Seed Initial Platform Data'}</span>
                      </Button>
                    )}
                  </div>

                  <div className="ak-admin-kpis">
                    {[
                      ['Verified creators', verifiedProfiles.length.toLocaleString(), `${profiles.length} creator profiles`, 'green'],
                      ['Combined followers', siteStats ? formatNumberCompact(siteStats.combinedFollowers) : '—', 'Across verified creators', 'green'],
                      ['Weekly views', weeklyManual ? formatNumberCompact(weeklyManual.views7d) : '—', weeklyManual ? `${weeklyManual.postsChecked} Posts-tab posts checked` : 'Manual check pending', weeklyManual ? 'green' : 'red'],
                      ['Avg weekly engagement', weeklyManual ? formatNumberCompact(Math.round(weeklyManual.engagement7d / weeklyManual.creatorsCount)) : '—', weeklyManual ? `${weeklyManual.creatorsCount} creators in site total` : 'Manual check pending', weeklyManual ? 'green' : 'red'],
                      ['Pending queues', (pendingCreatorAppsCount + pendingPartnerCount + pendingCampaignAppsCount + pendingSubsCount).toLocaleString(), 'Applications + submissions waiting', pendingCreatorAppsCount + pendingPartnerCount + pendingCampaignAppsCount + pendingSubsCount ? 'red' : 'green'],
                      ['Active campaigns', campaigns.filter((c) => c.status === 'active').length.toLocaleString(), `${campaigns.length} campaigns total`, 'green'],
                      ['Tracked campaign posts', siteStats ? formatNumberCompact(siteStats.trackedCampaignPosts) : '—', siteStats ? `${formatNumberCompact(siteStats.totalCampaignPostViews)} tracked post views` : 'Sync data unavailable', 'green'],
                      ['Rewards logged', rewards.reduce((a, r) => a + r.amount, 0).toLocaleString(), `${rewards.filter((r) => r.status === 'pending').length} pending rewards`, 'green'],
                    ].map(([label, value, note, tone]) => (
                      <div key={label as string} className="ak-admin-kpi">
                        <div><p>{label}</p><span className={`ak-admin-dot is-${tone}`} /></div>
                        <strong>{value}</strong>
                        <small>{note}</small>
                      </div>
                    ))}
                  </div>

                  <section className="ak-admin-panel">
                    <div className="ak-admin-panel-head">
                      <div>
                        <h2>Queue workload</h2>
                        <p>Pending work compared with the real total in each queue. No estimated series.</p>
                      </div>
                      <div className="ak-admin-legend"><span className="is-pending" /> Pending <span className="is-total" /> Total</div>
                    </div>
                    <div className="h-[300px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={queueChartData} margin={{ top: 12, right: 12, left: -18, bottom: 0 }}>
                          <CartesianGrid stroke="rgba(255,255,255,0.07)" vertical={false} />
                          <XAxis dataKey="name" tick={{ fill: '#8b8b93', fontSize: 11 }} axisLine={false} tickLine={false} />
                          <YAxis allowDecimals={false} tick={{ fill: '#8b8b93', fontSize: 11 }} axisLine={false} tickLine={false} />
                          <Tooltip contentStyle={{ background: '#101014', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#fff' }} />
                          <Bar dataKey="total" fill="#3f3f46" radius={[5, 5, 0, 0]} />
                          <Bar dataKey="pending" fill="#34d399" radius={[5, 5, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </section>

                  <div className="ak-admin-lower-grid">
                    <section className="ak-admin-panel">
                      <div className="ak-admin-panel-head"><div><h2>Needs attention</h2><p>Oldest operational queues first.</p></div></div>
                      <div className="ak-admin-queue-list">
                        {[
                          ['Creator applications', pendingCreatorAppsCount, 'creator_apps'],
                          ['Project applications', pendingPartnerCount, 'project_apps'],
                          ['Campaign applications', pendingCampaignAppsCount, 'campaign_apps'],
                          ['Submissions', pendingSubsCount, 'submissions'],
                        ].map(([label, count, target]) => (
                          <button key={label as string} type="button" disabled={!navItems.some((item) => item.id === target)} onClick={() => setTab(target as AdminTab)}>
                            <span>{label}</span><b className={Number(count) ? 'is-alert' : ''}>{count}</b>
                          </button>
                        ))}
                      </div>
                    </section>
                    <section className="ak-admin-panel">
                      <div className="ak-admin-panel-head"><div><h2>Manual X metrics</h2><p>Posts-tab posts only; replies to others excluded.</p></div></div>
                      <div className="ak-admin-status-list">
                        <p><span>Site total</span><b>{manualSiteMetrics ? (isFreshManualMetrics(manualSiteMetrics) ? 'Fresh' : 'Stale') : 'Missing'}</b></p>
                        <p><span>Creator dashboards fresh</span><b>{freshManualMetricsCount} / {verifiedProfiles.length}</b></p>
                        <p><span>Site views · 7d</span><b>{weeklyManual ? weeklyManual.views7d.toLocaleString() : '—'}</b></p>
                        <p><span>Site engagement · 7d</span><b>{weeklyManual ? weeklyManual.engagement7d.toLocaleString() : '—'}</b></p>
                      </div>
                    </section>
                    <section className="ak-admin-panel">
                      <div className="ak-admin-panel-head"><div><h2>Recent activity</h2><p>{can('audit.view') ? 'Latest immutable audit actions.' : 'Audit activity needs audit permission.'}</p></div></div>
                      <div className="ak-admin-activity-list">
                        {can('audit.view') && auditLogs.length ? auditLogs.slice(0, 6).map((log) => (
                          <p key={log.logId}><span>{log.action}</span><small>{log.actorEmail}</small></p>
                        )) : <p><span>No activity to show</span><small>Real admin actions will appear here.</small></p>}
                      </div>
                    </section>
                  </div>
                </div>
              )}

              {tab === 'creator_apps' && (
                <div className="space-y-5">
                  <h1 className="font-display text-2xl font-bold text-white">
                    Creator Verification Applications
                  </h1>
                  {filteredCreatorApps.length === 0 ? (
                    <EmptyState
                      title="No Verification Applications"
                      description="Creator verification dossiers will appear here when users apply."
                    />
                  ) : (
                    <div className="space-y-4">
                      {filteredCreatorApps.map((app) => (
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
                  {can('creators.manage') && (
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
                        {[...filteredProfiles]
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
                              <div className="inline-flex flex-wrap justify-end gap-2">
                                {/* Staff-only country/niche (eligibility inputs;
                                    creators cannot edit these after approval) */}
                                <input
                                  type="text"
                                  list="camp-country-list"
                                  defaultValue={p.country || ''}
                                  placeholder="Country"
                                  aria-label={`Country for @${p.username}`}
                                  className="w-28 rounded-md bg-[#0A0A0D] border border-white/[0.12] px-2 py-1.5 text-xs text-zinc-200"
                                  onBlur={async (e) => {
                                    const v = e.target.value.trim();
                                    if (v === (p.country || '')) return;
                                    try {
                                      await adminUpdateCreatorCountryNiche({
                                        uid: p.uid,
                                        country: v,
                                        adminUid,
                                        adminEmail,
                                      });
                                      showToast({ type: 'success', title: 'Country updated' });
                                      await loadAll();
                                    } catch (err: any) {
                                      showToast({
                                        type: 'error',
                                        title: 'Country update failed',
                                        description: friendlyFirestoreError(err),
                                      });
                                    }
                                  }}
                                />
                                <select
                                  value={p.niche || ''}
                                  aria-label={`Niche for @${p.username}`}
                                  className="rounded-md bg-[#0A0A0D] border border-white/[0.12] px-2 py-1.5 text-xs text-zinc-200"
                                  onChange={async (e) => {
                                    try {
                                      await adminUpdateCreatorCountryNiche({
                                        uid: p.uid,
                                        niche: e.target.value,
                                        adminUid,
                                        adminEmail,
                                      });
                                      showToast({ type: 'success', title: 'Niche updated' });
                                      await loadAll();
                                    } catch (err: any) {
                                      showToast({
                                        type: 'error',
                                        title: 'Niche update failed',
                                        description: friendlyFirestoreError(err),
                                      });
                                    }
                                  }}
                                >
                                  <option value="">No niche</option>
                                  {CREATOR_NICHES.map((n) => (
                                    <option key={n} value={n}>{n}</option>
                                  ))}
                                </select>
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
                                {can('creator_apps.review') && (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  onClick={() => setDeleteTarget(p)}
                                >
                                  Delete
                                </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  )}

                  {can('site.metrics') && (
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
                  )}

                  {can('creators.metrics') && (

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
                  )}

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

                  <ConfirmDialog
                    open={Boolean(deleteTarget)}
                    title="Delete Creator Permanently?"
                    description={`@${deleteTarget?.username} and ALL their data (profile, application, account, tracked X data and metrics) will be permanently deleted and will not show anywhere on the site. This cannot be undone.`}
                    confirmLabel="Delete forever"
                    variant="danger"
                    onConfirm={async () => {
                      if (!deleteTarget) return;
                      try {
                        await adminDeleteCreator({
                          profile: deleteTarget,
                          adminUid,
                          adminEmail,
                        });
                        showToast({
                          type: 'success',
                          title: 'Creator deleted',
                          description: `@${deleteTarget.username} and all their data were removed.`,
                        });
                      } catch (err: any) {
                        showToast({
                          type: 'error',
                          title: 'Delete failed',
                          description: friendlyFirestoreError(err),
                        });
                      }
                      setDeleteTarget(null);
                      await loadAll();
                    }}
                    onCancel={() => setDeleteTarget(null)}
                  />
                </div>
              )}

              {tab === 'project_apps' && (
                <div className="space-y-5">
                  <h1 className="font-display text-2xl font-bold text-white">
                    Project Partnership Applications
                  </h1>
                  {filteredProjectApps.length === 0 ? (
                    <EmptyState
                      title="No Partnership Inquiries"
                      description="Inquiries submitted via the Partners page will appear here."
                    />
                  ) : (
                    <div className="space-y-4">
                      {filteredProjectApps.map((pa) => (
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
                                  try {
                                    await adminUpdateProjectApplication({
                                      application: pa,
                                      status: 'approved',
                                      convertToDraftCampaign: true,
                                      adminUid,
                                      adminEmail,
                                    });
                                    showToast({
                                      type: 'success',
                                      title: 'Partnership approved — draft campaign created',
                                      description:
                                        'Finish reward, dates and tasks in Admin → Campaigns, then publish.',
                                    });
                                    await loadAll();
                                  } catch (err: any) {
                                    showToast({
                                      type: 'error',
                                      title: 'Approve & convert failed',
                                      description: friendlyFirestoreError(err),
                                    });
                                  }
                                }}
                              >
                                Approve & Create Draft Campaign
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => setDeleteProjectAppTarget(pa)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </Button>
                            </div>
                          </div>
                          <p className="text-sm text-zinc-300">{pa.description}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <ConfirmDialog
                    open={Boolean(deleteProjectAppTarget)}
                    title={`Delete application "${deleteProjectAppTarget?.projectName}"?`}
                    description={
                      deleteProjectAppTarget?.convertedCampaignId ||
                      deleteProjectAppTarget?.convertedProjectId
                        ? 'This permanently removes only the partnership application. The draft campaign it was converted into stays — delete that separately in Admin → Campaigns if needed. This cannot be undone.'
                        : 'This permanently removes this partnership application. This cannot be undone.'
                    }
                    confirmLabel="Delete Application"
                    variant="danger"
                    isBusy={deleteProjectAppBusy}
                    onConfirm={async () => {
                      if (!deleteProjectAppTarget || deleteProjectAppBusy)
                        return;
                      setDeleteProjectAppBusy(true);
                      try {
                        await adminDeleteProjectApplication({
                          application: deleteProjectAppTarget,
                          adminUid,
                          adminEmail,
                        });
                        showToast({
                          type: 'success',
                          title: 'Application deleted',
                          description: `"${deleteProjectAppTarget.projectName}" partnership application was removed.`,
                        });
                        await loadAll();
                      } catch (err: any) {
                        showToast({
                          type: 'error',
                          title: 'Delete failed',
                          description: friendlyFirestoreError(err),
                        });
                      } finally {
                        setDeleteProjectAppBusy(false);
                        setDeleteProjectAppTarget(null);
                      }
                    }}
                    onCancel={() => setDeleteProjectAppTarget(null)}
                  />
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
                          onClick={() => { setEditingCamp(null); resetCampAudience(); }}
                        >
                          Cancel Edit
                        </Button>
                      )}
                    </div>
                    {/* Brand details — stored on the campaign itself,
                        no separate Partner Project needed. */}
                    <div className="rounded-xl border border-white/[0.08] p-4 space-y-4">
                      <h3 className="font-display text-sm font-semibold text-white">
                        Brand / Project Details
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <FormField label="Brand / Project Name" required>
                          <input
                            type="text"
                            value={campForm.projectName}
                            onChange={(e) =>
                              setCampForm({ ...campForm, projectName: e.target.value })
                            }
                            className={inputBaseClass}
                            placeholder="e.g. Aetheris"
                          />
                        </FormField>
                        <FormField label="Category">
                          <input
                            type="text"
                            value={campForm.projectCategory}
                            onChange={(e) =>
                              setCampForm({ ...campForm, projectCategory: e.target.value })
                            }
                            className={inputBaseClass}
                            placeholder="e.g. Layer 2 Infrastructure"
                          />
                        </FormField>
                        <FormField label="Website URL">
                          <input
                            type="url"
                            value={campForm.projectWebsite}
                            onChange={(e) =>
                              setCampForm({ ...campForm, projectWebsite: e.target.value })
                            }
                            className={inputBaseClass}
                            placeholder="https://..."
                          />
                        </FormField>
                        <FormField label="X / Twitter URL">
                          <input
                            type="url"
                            value={campForm.projectXUrl}
                            onChange={(e) =>
                              setCampForm({ ...campForm, projectXUrl: e.target.value })
                            }
                            className={inputBaseClass}
                            placeholder="https://x.com/..."
                          />
                        </FormField>
                        <FormField label="Telegram">
                          <input
                            type="text"
                            value={campForm.projectTelegram}
                            onChange={(e) =>
                              setCampForm({ ...campForm, projectTelegram: e.target.value })
                            }
                            className={inputBaseClass}
                            placeholder="@handle or https://t.me/..."
                          />
                        </FormField>
                        <FormField label="Discord">
                          <input
                            type="text"
                            value={campForm.projectDiscord}
                            onChange={(e) =>
                              setCampForm({ ...campForm, projectDiscord: e.target.value })
                            }
                            className={inputBaseClass}
                            placeholder="Invite link or server name"
                          />
                        </FormField>
                        <ImageUploadField
                          label="Brand Logo"
                          hint="Upload a logo (auto-compressed) or paste a URL. Shown on the campaign card and brief."
                          value={campForm.projectLogoUrl}
                          onChange={(v) => setCampForm({ ...campForm, projectLogoUrl: v })}
                          maxDim={512}
                          maxChars={280000}
                          previewClass="h-14 w-14 shrink-0"
                        />
                        <ImageUploadField
                          label="Banner Image"
                          hint="Upload a banner (auto-compressed) or paste a URL."
                          value={campForm.bannerUrl}
                          onChange={(v) => setCampForm({ ...campForm, bannerUrl: v })}
                          maxDim={1280}
                          maxChars={480000}
                          previewClass="h-14 w-24 shrink-0"
                        />
                      </div>
                      <FormField label="About the Brand / Project">
                        <textarea
                          rows={2}
                          value={campForm.projectDescription}
                          onChange={(e) =>
                            setCampForm({ ...campForm, projectDescription: e.target.value })
                          }
                          className={inputBaseClass}
                          placeholder="Short description shown to creators in the brief."
                        />
                      </FormField>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                            min={0}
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
                            min={1}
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
                    {/* Audience + eligibility rules */}
                    <div className="rounded-xl border border-white/[0.08] p-4 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h3 className="font-display text-sm font-semibold text-white">
                          Audience &amp; Eligibility
                        </h3>
                        <p className="text-xs text-zinc-400">
                          Eligible creators:{' '}
                          <span className="font-mono font-semibold text-white tabular-nums">
                            {campEligibleCreators.length}
                          </span>
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <FormField label="Audience">
                          <select
                            value={campAudienceType}
                            onChange={(e) =>
                              setCampAudienceType(e.target.value as CampaignAudienceType)
                            }
                            className={inputBaseClass}
                          >
                            <option value="all">All approved creators</option>
                            <option value="selected">Selected creators</option>
                          </select>
                        </FormField>
                        <FormField label="Minimum X Followers" hint="From server-synced X data. Empty = no minimum.">
                          <input
                            type="number"
                            min={0}
                            value={campMinFollowers}
                            onChange={(e) => setCampMinFollowers(e.target.value)}
                            placeholder="e.g. 5000"
                            className={inputBaseClass}
                          />
                        </FormField>
                      </div>

                      {campAudienceType === 'selected' && (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <input
                              type="search"
                              value={campCreatorSearch}
                              onChange={(e) => setCampCreatorSearch(e.target.value)}
                              placeholder="Search name or @handle..."
                              aria-label="Search creators"
                              className={inputBaseClass}
                            />
                            <select
                              value={campCreatorNicheFilter}
                              onChange={(e) => setCampCreatorNicheFilter(e.target.value)}
                              aria-label="Filter by niche"
                              className={inputBaseClass}
                            >
                              <option value="all">All niches</option>
                              {CREATOR_NICHES.map((n) => (
                                <option key={n} value={n}>{n}</option>
                              ))}
                            </select>
                            <select
                              value={campCreatorCountryFilter}
                              onChange={(e) => setCampCreatorCountryFilter(e.target.value)}
                              aria-label="Filter by country"
                              className={inputBaseClass}
                            >
                              <option value="all">All countries</option>
                              {[...new Set(profiles.map((pr) => pr.country).filter(Boolean))].sort().map((c) => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </select>
                          </div>
                          <div className="max-h-56 overflow-y-auto rounded-lg border border-white/[0.08] divide-y divide-white/[0.06]">
                            {profiles
                              .filter((prof) => prof.verificationStatus === 'approved')
                              .filter((prof) => {
                                const q = campCreatorSearch.trim().toLowerCase();
                                const matchesSearch =
                                  !q ||
                                  prof.displayName.toLowerCase().includes(q) ||
                                  prof.username.toLowerCase().includes(q);
                                const matchesNiche =
                                  campCreatorNicheFilter === 'all' ||
                                  prof.niche === campCreatorNicheFilter;
                                const matchesCountry =
                                  campCreatorCountryFilter === 'all' ||
                                  prof.country === campCreatorCountryFilter;
                                return matchesSearch && matchesNiche && matchesCountry;
                              })
                              .map((prof) => {
                                const checked = campSelectedIds.includes(prof.uid);
                                const followers =
                                  creatorDocsByUid[prof.uid]?.profile.followers;
                                return (
                                  <label
                                    key={prof.uid}
                                    className="flex items-center gap-3 px-3 py-2 text-sm text-zinc-300 cursor-pointer hover:bg-white/[0.03]"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) =>
                                        setCampSelectedIds((prev) =>
                                          e.target.checked
                                            ? [...prev, prof.uid]
                                            : prev.filter((id) => id !== prof.uid)
                                        )
                                      }
                                      className="rounded border-white/20 bg-[#0A0A0D] text-amber-400"
                                    />
                                    <span className="flex-1 min-w-0 truncate">
                                      {prof.displayName}{' '}
                                      <span className="text-zinc-500">@{prof.username}</span>
                                    </span>
                                    <span className="text-xs text-zinc-500 shrink-0">
                                      {prof.niche || 'No niche'} · {prof.country || '—'} ·{' '}
                                      {followers === null || followers === undefined
                                        ? '—'
                                        : followers.toLocaleString()}{' '}
                                      followers
                                    </span>
                                  </label>
                                );
                              })}
                          </div>
                          <p className="text-xs text-zinc-500">
                            {campSelectedIds.length} selected. The selected list is
                            private — creators never see who else was selected.
                          </p>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <FormField label="Allowed Countries" hint="Empty = any country.">
                          <div className="space-y-2">
                            <div className="flex gap-2">
                              <input
                                type="text"
                                list="camp-country-list"
                                value={campRuleCountryInput}
                                onChange={(e) => setCampRuleCountryInput(e.target.value)}
                                placeholder="Add country..."
                                className={inputBaseClass}
                              />
                              <datalist id="camp-country-list">
                                {COMMON_COUNTRIES.map((c) => (
                                  <option key={c} value={c} />
                                ))}
                              </datalist>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  const v = campRuleCountryInput.trim();
                                  if (v && !campRuleCountries.includes(v)) {
                                    setCampRuleCountries([...campRuleCountries, v]);
                                  }
                                  setCampRuleCountryInput('');
                                }}
                              >
                                Add
                              </Button>
                            </div>
                            {campRuleCountries.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {campRuleCountries.map((c) => (
                                  <button
                                    key={c}
                                    type="button"
                                    onClick={() =>
                                      setCampRuleCountries(campRuleCountries.filter((x) => x !== c))
                                    }
                                    className="rounded-full border border-white/[0.14] px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/[0.06]"
                                    title="Remove"
                                  >
                                    {c} ×
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </FormField>
                        <FormField label="Allowed Niches" hint="Empty = any niche.">
                          <div className="flex flex-wrap gap-1.5">
                            {CREATOR_NICHES.map((n) => {
                              const active = campRuleNiches.includes(n);
                              return (
                                <button
                                  key={n}
                                  type="button"
                                  onClick={() =>
                                    setCampRuleNiches(
                                      active
                                        ? campRuleNiches.filter((x) => x !== n)
                                        : [...campRuleNiches, n]
                                    )
                                  }
                                  className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                                    active
                                      ? 'bg-white text-zinc-950 border-white font-semibold'
                                      : 'border-white/[0.14] text-zinc-300 hover:bg-white/[0.06]'
                                  }`}
                                >
                                  {n}
                                </button>
                              );
                            })}
                          </div>
                        </FormField>
                      </div>

                      <label className="flex items-center gap-2 text-sm text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={campSendNotification}
                          onChange={(e) => setCampSendNotification(e.target.checked)}
                          className="rounded border-white/20 bg-[#0A0A0D] text-amber-400"
                        />
                        <span>
                          Send notification to eligible creators when saved as
                          active/upcoming ({campEligibleCreators.length} creators)
                        </span>
                      </label>
                    </div>
                    {/* Campaign tasks — private briefs, approved participants only */}
                    <div className="rounded-xl border border-white/[0.08] p-4 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="font-display text-sm font-semibold text-white">
                            Tasks
                          </h3>
                          <p className="text-xs text-zinc-500 mt-0.5">
                            Private briefs. Only creators with an approved
                            application for this campaign can see them.
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setCampTasks([
                              ...campTasks,
                              {
                                taskId: makeCampaignTaskId(),
                                title: '',
                                instructions: '',
                                hashtagsText: '',
                                mentionsText: '',
                                dos: '',
                                donts: '',
                                referenceLinksText: '',
                                deadline: campForm.endDate,
                                postsRequired: '1',
                                rewardAmount: '',
                              },
                            ])
                          }
                        >
                          Add Task
                        </Button>
                      </div>
                      {campTasks.length === 0 && (
                        <p className="text-xs text-zinc-500">
                          No tasks yet. Campaigns without tasks work as before.
                        </p>
                      )}
                      {campTasks.map((task, idx) => {
                        const patch = (fields: Partial<typeof task>) =>
                          setCampTasks(
                            campTasks.map((t, i) => (i === idx ? { ...t, ...fields } : t))
                          );
                        return (
                          <div
                            key={task.taskId}
                            className="rounded-lg border border-white/[0.08] p-4 space-y-3"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <p className="text-xs font-semibold text-zinc-300">
                                Task {idx + 1}
                              </p>
                              <Button
                                type="button"
                                size="sm"
                                variant="danger"
                                onClick={() =>
                                  setCampTasks(campTasks.filter((_, i) => i !== idx))
                                }
                              >
                                Remove
                              </Button>
                            </div>
                            <FormField label="Task Title" required>
                              <input
                                type="text"
                                value={task.title}
                                onChange={(e) => patch({ title: e.target.value })}
                                placeholder="e.g. Launch announcement post"
                                className={inputBaseClass}
                              />
                            </FormField>
                            <FormField label="Instructions (how to post)" required>
                              <textarea
                                rows={3}
                                value={task.instructions}
                                onChange={(e) => patch({ instructions: e.target.value })}
                                className={inputBaseClass}
                              />
                            </FormField>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <FormField label="Required Hashtags" hint="Space or comma separated.">
                                <input
                                  type="text"
                                  value={task.hashtagsText}
                                  onChange={(e) => patch({ hashtagsText: e.target.value })}
                                  placeholder="#AkatsukiLabs #Web3"
                                  className={inputBaseClass}
                                />
                              </FormField>
                              <FormField label="Required Mentions" hint="Space or comma separated.">
                                <input
                                  type="text"
                                  value={task.mentionsText}
                                  onChange={(e) => patch({ mentionsText: e.target.value })}
                                  placeholder="@project"
                                  className={inputBaseClass}
                                />
                              </FormField>
                              <FormField label="Dos">
                                <textarea
                                  rows={2}
                                  value={task.dos}
                                  onChange={(e) => patch({ dos: e.target.value })}
                                  className={inputBaseClass}
                                />
                              </FormField>
                              <FormField label="Don'ts">
                                <textarea
                                  rows={2}
                                  value={task.donts}
                                  onChange={(e) => patch({ donts: e.target.value })}
                                  className={inputBaseClass}
                                />
                              </FormField>
                            </div>
                            <FormField
                              label="Reference Documents / Links"
                              hint="One per line. Optional label: Label | https://..."
                            >
                              <textarea
                                rows={2}
                                value={task.referenceLinksText}
                                onChange={(e) =>
                                  patch({ referenceLinksText: e.target.value })
                                }
                                placeholder="Brand kit | https://..."
                                className={inputBaseClass}
                              />
                            </FormField>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <FormField label="Deadline" required>
                                <input
                                  type="date"
                                  value={task.deadline}
                                  onChange={(e) => patch({ deadline: e.target.value })}
                                  className={inputBaseClass}
                                />
                              </FormField>
                              <FormField label="Posts Required" required>
                                <input
                                  type="number"
                                  min={1}
                                  max={50}
                                  value={task.postsRequired}
                                  onChange={(e) =>
                                    patch({ postsRequired: e.target.value })
                                  }
                                  className={inputBaseClass}
                                />
                              </FormField>
                              <FormField label="Task Reward (optional)">
                                <input
                                  type="number"
                                  min={0}
                                  value={task.rewardAmount}
                                  onChange={(e) =>
                                    patch({ rewardAmount: e.target.value })
                                  }
                                  placeholder="USDC"
                                  className={inputBaseClass}
                                />
                              </FormField>
                            </div>
                          </div>
                        );
                      })}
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
                        {filteredCampaigns.map((c) => (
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
                                  onClick={async () => {
                                    setEditingCamp(c);
                                    setCampAudienceType(c.audienceType || 'all');
                                    setCampRuleCountries(c.eligibilityRules?.countries || []);
                                    setCampRuleNiches(c.eligibilityRules?.niches || []);
                                    setCampMinFollowers(
                                      c.eligibilityRules?.minFollowers
                                        ? String(c.eligibilityRules.minFollowers)
                                        : ''
                                    );
                                    setCampSendNotification(Boolean(c.sendNotification));
                                    setCampTasks(
                                      campaignTasks
                                        .filter((t) => t.campaignId === c.campaignId)
                                        .map((t) => ({
                                          taskId: t.taskId,
                                          title: t.title,
                                          instructions: t.instructions,
                                          hashtagsText: (t.hashtags || []).join(' '),
                                          mentionsText: (t.mentions || []).join(' '),
                                          dos: t.dos || '',
                                          donts: t.donts || '',
                                          referenceLinksText: (t.referenceLinks || [])
                                            .map((l) => (l.label && l.label !== l.url ? `${l.label} | ${l.url}` : l.url))
                                            .join('\n'),
                                          deadline: t.deadline,
                                          postsRequired: String(t.postsRequired || 1),
                                          rewardAmount:
                                            t.rewardAmount === undefined
                                              ? ''
                                              : String(t.rewardAmount),
                                        }))
                                    );
                                    setCampSelectedIds(
                                      c.audienceType === 'selected'
                                        ? await adminFetchCampaignAudience(c.campaignId).catch(() => [])
                                        : []
                                    );
                                    const legacyProj = c.projectId
                                      ? projects.find(
                                          (p) => p.projectId === c.projectId
                                        )
                                      : undefined;
                                    setCampForm({
                                      projectId: c.projectId || '',
                                      projectName:
                                        c.projectName || legacyProj?.name || '',
                                      projectWebsite:
                                        c.projectWebsite ||
                                        legacyProj?.website ||
                                        '',
                                      projectXUrl:
                                        c.projectXUrl || legacyProj?.xUrl || '',
                                      projectDiscord:
                                        c.projectDiscord ||
                                        legacyProj?.discord ||
                                        '',
                                      projectTelegram:
                                        c.projectTelegram ||
                                        legacyProj?.telegram ||
                                        '',
                                      projectCategory:
                                        c.projectCategory ||
                                        legacyProj?.category ||
                                        '',
                                      projectDescription:
                                        c.projectDescription ||
                                        legacyProj?.description ||
                                        '',
                                      projectLogoUrl:
                                        c.projectLogoUrl ||
                                        legacyProj?.logoUrl ||
                                        '',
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
                  {filteredCampaignApps.length === 0 ? (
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
                          {filteredCampaignApps.map((app) => (
                            <tr key={app.appId}>
                              <td className="py-3.5 px-4">
                                <p className="font-medium text-white">{app.creatorName}</p>
                                <p className="text-xs text-zinc-500">
                                  @{app.creatorUsername}
                                </p>
                                <p className="text-xs text-zinc-500 tabular-nums">
                                  {creatorDocsByUid[app.creatorUid]?.profile.followers != null
                                    ? `${creatorDocsByUid[app.creatorUid].profile.followers!.toLocaleString()} followers`
                                    : '— followers'}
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
                                        try {
                                          const token =
                                            await auth.currentUser?.getIdToken();
                                          const res = await fetch(
                                            '/api/send-approval-email',
                                            {
                                              method: 'POST',
                                              headers: {
                                                'Content-Type': 'application/json',
                                                ...(token
                                                  ? {
                                                      Authorization: `Bearer ${token}`,
                                                    }
                                                  : {}),
                                              },
                                              body: JSON.stringify({
                                                campaignAppId: app.appId,
                                              }),
                                            }
                                          );
                                          const data = (await res
                                            .json()
                                            .catch(() => ({}))) as {
                                            error?: string;
                                          };
                                          showToast({
                                            type: res.ok ? 'success' : 'error',
                                            title: res.ok
                                              ? 'Campaign approval email sent'
                                              : `Campaign email failed: ${data.error || res.status}`,
                                          });
                                        } catch {
                                          showToast({
                                            type: 'error',
                                            title: 'Campaign email failed: network',
                                          });
                                        }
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
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      value={subCampaignFilter}
                      onChange={(e) => {
                        setSubCampaignFilter(e.target.value);
                        setSubTaskFilter('all');
                      }}
                      aria-label="Filter submissions by campaign"
                      className={inputBaseClass}
                    >
                      <option value="all">All campaigns</option>
                      {campaigns.map((c) => (
                        <option key={c.campaignId} value={c.campaignId}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                    <select
                      value={subTaskFilter}
                      onChange={(e) => setSubTaskFilter(e.target.value)}
                      aria-label="Filter submissions by task"
                      className={inputBaseClass}
                    >
                      <option value="all">All tasks</option>
                      <option value="none">No task (legacy)</option>
                      {campaignTasks
                        .filter(
                          (t) =>
                            subCampaignFilter === 'all' ||
                            t.campaignId === subCampaignFilter
                        )
                        .map((t) => (
                          <option key={t.taskId} value={t.taskId}>
                            {t.title}
                          </option>
                        ))}
                    </select>
                  </div>
                  {filteredSubmissions.length === 0 ? (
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
                            <th className="py-3 px-4 font-medium">Campaign / Task & Link</th>
                            <th className="py-3 px-4 font-medium">Status</th>
                            <th className="py-3 px-4 font-medium">Metrics</th>
                            <th className="py-3 px-4 font-medium">Submitted</th>
                            <th className="py-3 px-4 font-medium">Wallet</th>
                            <th className="py-3 px-4 font-medium text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06] text-sm">
                          {filteredSubmissions.map((sub) => (
                            <tr key={sub.submissionId}>
                              <td className="py-3.5 px-4">
                                <p className="font-medium text-white">{sub.creatorName}</p>
                                <p className="text-xs text-zinc-500">
                                  @{sub.creatorUsername}
                                </p>
                              </td>
                              <td className="py-3.5 px-4">
                                <p className="text-zinc-200">{sub.campaignTitle}</p>
                                {sub.taskTitle && (
                                  <p className="text-xs text-zinc-400">
                                    Task: {sub.taskTitle}
                                  </p>
                                )}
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
                                {sub.adminFeedback && (
                                  <p className="text-xs text-zinc-500 mt-1 max-w-[180px]">
                                    {sub.adminFeedback}
                                  </p>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-xs font-mono text-zinc-300 tabular-nums">
                                <p>{sub.verifiedViews.toLocaleString()} views</p>
                                <p className="text-zinc-500">
                                  {sub.verifiedLikes.toLocaleString()} likes ·{' '}
                                  {sub.verifiedComments.toLocaleString()} replies ·{' '}
                                  {sub.verifiedShares.toLocaleString()} reposts
                                </p>
                              </td>
                              <td className="py-3.5 px-4 text-xs text-zinc-400 whitespace-nowrap">
                                {formatRelativeTime(sub.createdAt?.toDate ? sub.createdAt.toDate().toISOString() : sub.createdAt) || '—'}
                              </td>
                              <td className="py-3.5 px-4">
                                {can('rewards.manage') ? (
                                  walletByUid[sub.creatorUid] ? (
                                    <span className="inline-flex items-center gap-1.5">
                                      <span
                                        className="font-mono text-xs text-zinc-300"
                                        title={walletByUid[sub.creatorUid]}
                                      >
                                        {walletByUid[sub.creatorUid].slice(0, 6)}…
                                        {walletByUid[sub.creatorUid].slice(-4)}
                                      </span>
                                      <button
                                        type="button"
                                        aria-label="Copy wallet address"
                                        title="Copy wallet address"
                                        className="text-zinc-400 hover:text-white"
                                        onClick={async () => {
                                          await navigator.clipboard
                                            .writeText(walletByUid[sub.creatorUid])
                                            .catch(() => undefined);
                                          setCopiedWalletUid(sub.creatorUid);
                                        }}
                                      >
                                        <Copy className="w-3.5 h-3.5" />
                                      </button>
                                      {copiedWalletUid === sub.creatorUid && (
                                        <span className="text-[11px] text-zinc-500">
                                          Copied
                                        </span>
                                      )}
                                    </span>
                                  ) : (
                                    <span className="text-xs text-zinc-500">
                                      No wallet
                                    </span>
                                  )
                                ) : (
                                  <span className="text-xs text-zinc-500">
                                    Hidden — rewards permission required
                                  </span>
                                )}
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
                            const identity = resolveLeaderboardIdentity(p, {
                              creatorDoc: creatorDocsByUid[p.uid],
                              userAccount: users.find((u) => u.uid === p.uid),
                              application: creatorApps.find((a) => a.uid === p.uid),
                            });
                            return (
                              <tr key={p.uid}>
                                <td className="py-3 px-4 font-mono text-zinc-400 tabular-nums">
                                  #{i + 1}
                                </td>
                                <td className="py-3 px-4 text-white font-medium">
                                  {identity.displayName} {identity.xHandle ? `(@${identity.xHandle})` : ''}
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
                        {filteredRewards.map((r) => (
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
                    Notifications
                  </h1>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (customNotifBusy) return;
                      const recipientUids =
                        customNotif.audience === 'approved'
                          ? profiles
                              .filter((pr) => pr.verificationStatus === 'approved')
                              .map((pr) => pr.uid)
                          : customNotif.audience === 'all'
                            ? profiles.map((pr) => pr.uid)
                            : customNotif.creatorUid
                              ? [customNotif.creatorUid]
                              : [];
                      if (!recipientUids.length) {
                        showToast({
                          type: 'error',
                          title: 'No recipients',
                          description:
                            customNotif.audience === 'specific'
                              ? 'Select a creator first.'
                              : 'No creators match this audience yet.',
                        });
                        return;
                      }
                      setCustomNotifBusy(true);
                      try {
                        const { sent } = await adminSendCustomNotification({
                          recipientUids,
                          title: customNotif.title,
                          message: customNotif.message,
                          linkView: customNotif.linkView || undefined,
                          adminUid,
                          adminEmail,
                        });
                        showToast({
                          type: 'success',
                          title: 'Notification sent',
                          description: `Sent to ${sent} creator${sent === 1 ? '' : 's'}.`,
                        });
                        setCustomNotif({
                          title: '',
                          message: '',
                          linkView: '',
                          audience: customNotif.audience,
                          creatorUid: '',
                          creatorSearch: '',
                        });
                        await loadAll();
                      } catch (err: any) {
                        showToast({
                          type: 'error',
                          title: 'Could not send notification',
                          description: friendlyFirestoreError(err),
                        });
                      } finally {
                        setCustomNotifBusy(false);
                      }
                    }}
                    className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-4"
                  >
                    <h2 className="text-sm font-semibold text-white">
                      Send custom notification
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FormField label="Title">
                        <input
                          required
                          maxLength={140}
                          value={customNotif.title}
                          onChange={(e) =>
                            setCustomNotif({ ...customNotif, title: e.target.value })
                          }
                          placeholder="e.g. New campaign is live"
                          className={inputBaseClass}
                        />
                      </FormField>
                      <FormField label="Audience">
                        <select
                          value={customNotif.audience}
                          onChange={(e) =>
                            setCustomNotif({
                              ...customNotif,
                              audience: e.target.value as typeof customNotif.audience,
                            })
                          }
                          className={inputBaseClass}
                        >
                          <option value="approved">
                            All approved creators (
                            {
                              profiles.filter(
                                (pr) => pr.verificationStatus === 'approved'
                              ).length
                            }
                            )
                          </option>
                          <option value="all">
                            All creators ({profiles.length})
                          </option>
                          <option value="specific">Specific creator</option>
                        </select>
                      </FormField>
                    </div>
                    {customNotif.audience === 'specific' && (
                      <FormField label="Creator">
                        <input
                          value={customNotif.creatorSearch}
                          onChange={(e) =>
                            setCustomNotif({
                              ...customNotif,
                              creatorSearch: e.target.value,
                            })
                          }
                          placeholder="Search name or @handle"
                          className={inputBaseClass}
                        />
                        <div className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-white/[0.08] divide-y divide-white/[0.06]">
                          {profiles
                            .filter((pr) => {
                              const q = customNotif.creatorSearch
                                .trim()
                                .toLowerCase();
                              return (
                                !q ||
                                pr.displayName.toLowerCase().includes(q) ||
                                pr.username.toLowerCase().includes(q)
                              );
                            })
                            .slice(0, 30)
                            .map((pr) => (
                              <button
                                key={pr.uid}
                                type="button"
                                onClick={() =>
                                  setCustomNotif({
                                    ...customNotif,
                                    creatorUid: pr.uid,
                                    creatorSearch: `${pr.displayName} @${pr.username}`,
                                  })
                                }
                                className={`w-full text-left px-3 py-2 text-sm ${
                                  customNotif.creatorUid === pr.uid
                                    ? 'bg-white/[0.08] text-white'
                                    : 'text-zinc-300 hover:bg-white/[0.04]'
                                }`}
                              >
                                {pr.displayName}{' '}
                                <span className="text-zinc-500">@{pr.username}</span>
                                {customNotif.creatorUid === pr.uid && (
                                  <span className="text-amber-400"> ✓</span>
                                )}
                              </button>
                            ))}
                        </div>
                      </FormField>
                    )}
                    <FormField label="Message">
                      <textarea
                        required
                        maxLength={500}
                        rows={3}
                        value={customNotif.message}
                        onChange={(e) =>
                          setCustomNotif({ ...customNotif, message: e.target.value })
                        }
                        placeholder="Write the notification message…"
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField label="Link view (optional)">
                      <input
                        maxLength={80}
                        value={customNotif.linkView}
                        onChange={(e) =>
                          setCustomNotif({ ...customNotif, linkView: e.target.value })
                        }
                        placeholder="dashboard"
                        className={inputBaseClass}
                      />
                    </FormField>
                    <Button type="submit" disabled={customNotifBusy}>
                      {customNotifBusy ? 'Sending…' : 'Send Notification'}
                    </Button>
                  </form>

                  <h2 className="text-sm font-semibold text-white">
                    All notifications
                  </h2>
                  {allNotifications.length === 0 ? (
                    <EmptyState
                      title="No Notifications"
                      description="Notifications sent to creators appear here."
                    />
                  ) : (
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] divide-y divide-white/[0.06]">
                      {allNotifications.map((n) => {
                        const recipient = profiles.find(
                          (pr) => pr.uid === n.recipientUid
                        );
                        return (
                          <div
                            key={n.notificationId}
                            className="p-4 flex items-start justify-between gap-3"
                          >
                            <div className="space-y-1 min-w-0">
                              <p className="text-sm font-medium text-white">
                                {n.title}
                                {!n.isRead && (
                                  <span className="ml-2 text-[10px] uppercase tracking-wide text-amber-400">
                                    Unread
                                  </span>
                                )}
                              </p>
                              <p className="text-xs text-zinc-400">{n.message}</p>
                              <p className="text-[11px] text-zinc-500">
                                To:{' '}
                                {recipient
                                  ? `${recipient.displayName} @${recipient.username}`
                                  : n.recipientUid}{' '}
                                · {n.category}
                                {n.createdAt?.toMillis
                                  ? ` · ${formatRelativeTime(new Date(n.createdAt.toMillis()).toISOString())}`
                                  : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setDeleteNotifTarget(n)}
                              className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 px-2.5 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <ConfirmDialog
                    open={Boolean(deleteNotifTarget)}
                    title={`Delete notification "${deleteNotifTarget?.title}"?`}
                    description="This permanently removes this notification from the creator's inbox. This cannot be undone."
                    confirmLabel="Delete Notification"
                    variant="danger"
                    isBusy={deleteNotifBusy}
                    onConfirm={async () => {
                      if (!deleteNotifTarget || deleteNotifBusy) return;
                      setDeleteNotifBusy(true);
                      try {
                        await adminDeleteNotification({
                          notification: deleteNotifTarget,
                          adminUid,
                          adminEmail,
                        });
                        showToast({
                          type: 'success',
                          title: 'Notification deleted',
                          description: `"${deleteNotifTarget.title}" was removed.`,
                        });
                        setDeleteNotifTarget(null);
                        await loadAll();
                      } catch (err: any) {
                        showToast({
                          type: 'error',
                          title: 'Could not delete notification',
                          description: friendlyFirestoreError(err),
                        });
                      } finally {
                        setDeleteNotifBusy(false);
                      }
                    }}
                    onCancel={() => setDeleteNotifTarget(null)}
                  />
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


              {tab === 'moderators' && isOwnerAdmin && (
                <div className="space-y-5">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-white">Moderators</h1>
                    <p className="text-sm text-zinc-400 mt-1">
                      Create a username + password login for a moderator and choose exactly what they can change.
                      They sign in at <span className="text-zinc-100">/admin</span> with that username and password.
                      Passwords are stored only by Firebase Auth, never in Firestore.
                    </p>
                  </div>

                  <form onSubmit={handleSaveModerator} className="rounded-xl bg-[#111115] border border-white/[0.08] p-5 space-y-5">
                    <h2 className="font-display text-lg font-semibold text-white">
                      {editingModerator ? `Edit @${editingModerator.username}` : 'Create moderator login'}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <FormField label="Username" required>
                        <input
                          value={moderatorForm.username}
                          onChange={(e) => setModeratorForm({ ...moderatorForm, username: e.target.value.toLowerCase() })}
                          disabled={Boolean(editingModerator)}
                          placeholder="e.g. rakib_mod"
                          className={inputBaseClass}
                          autoComplete="off"
                        />
                      </FormField>
                      <FormField label="Display name" required>
                        <input
                          value={moderatorForm.displayName}
                          onChange={(e) => setModeratorForm({ ...moderatorForm, displayName: e.target.value })}
                          placeholder="Moderator name"
                          className={inputBaseClass}
                        />
                      </FormField>
                      {!editingModerator && (
                        <FormField label="Password" required>
                          <input
                            type="password"
                            value={moderatorForm.password}
                            onChange={(e) => setModeratorForm({ ...moderatorForm, password: e.target.value })}
                            placeholder="At least 8 characters"
                            className={inputBaseClass}
                            autoComplete="new-password"
                          />
                        </FormField>
                      )}
                    </div>

                    <label className="ak-admin-permission" style={{ borderColor: moderatorFullControl ? 'rgba(232,211,160,0.55)' : undefined }}>
                      <input
                        type="checkbox"
                        checked={moderatorFullControl}
                        onChange={(e) => {
                          setModeratorFullControl(e.target.checked);
                          if (e.target.checked) setModeratorPermissions([...ALL_MODERATOR_PERMISSIONS]);
                        }}
                      />
                      <span>
                        <strong>Full control</strong>
                        <small>Almost everything the owner can do — all permissions below, campaign/reward money and deletes included. Only managing moderators stays owner-only.</small>
                      </span>
                    </label>

                    <div className="flex flex-wrap gap-2">
                      {Object.entries(STAFF_PERMISSION_PRESETS).map(([name, permissions]) => (
                        <button
                          key={name}
                          type="button"
                          className="ak-admin-chip"
                          onClick={() => { setModeratorFullControl(false); setModeratorPermissions(permissions); }}
                        >
                          {name}
                        </button>
                      ))}
                      <button type="button" className="ak-admin-chip" onClick={() => { setModeratorFullControl(false); setModeratorPermissions([]); }}>Clear</button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {STAFF_PERMISSIONS.map((permission) => {
                        const ownerOnly = permission === 'moderators.manage';
                        return (
                          <label key={permission} className={`ak-admin-permission ${ownerOnly ? 'is-disabled' : ''}`}>
                            <input
                              type="checkbox"
                              checked={!ownerOnly && moderatorPermissions.includes(permission)}
                              disabled={ownerOnly}
                              onChange={() => toggleModeratorPermission(permission)}
                            />
                            <span>
                              <strong>{STAFF_PERMISSION_LABELS[permission]}</strong>
                              <small>{permission}</small>
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" disabled={moderatorBusy}>
                        {moderatorBusy ? 'Saving…' : editingModerator ? 'Save moderator' : 'Create moderator'}
                      </Button>
                      {editingModerator && (
                        <Button type="button" variant="ghost" onClick={() => {
                          setEditingModerator(null);
                          setModeratorForm({ username: '', displayName: '', password: '' });
                          setModeratorPermissions(['overview.view']); setModeratorFullControl(false);
                        }}>Cancel edit</Button>
                      )}
                    </div>
                  </form>

                  {resetModerator && (
                    <form onSubmit={handleModeratorReset} className="rounded-xl bg-[#111115] border border-white/[0.08] p-5 space-y-4">
                      <h2 className="font-display text-lg font-semibold text-white">Reset password for @{resetModerator.username}</h2>
                      <FormField label="New password" required>
                        <input type="password" value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} className={inputBaseClass} autoComplete="new-password" placeholder="At least 8 characters" />
                      </FormField>
                      <div className="flex gap-2">
                        <Button type="submit" disabled={moderatorBusy}>Reset password</Button>
                        <Button type="button" variant="ghost" onClick={() => setResetModerator(null)}>Cancel</Button>
                      </div>
                    </form>
                  )}

                  {filteredModerators.length === 0 ? (
                    <EmptyState title="No moderators yet" description="Create the first moderator login above. They will only see the sections you allow." />
                  ) : (
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead><tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                          <th className="py-3 px-4 font-medium">Moderator</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium">Permissions</th>
                          <th className="py-3 px-4 font-medium text-right">Actions</th>
                        </tr></thead>
                        <tbody className="divide-y divide-white/[0.06] text-sm">
                          {filteredModerators.map((moderator) => (
                            <tr key={moderator.uid}>
                              <td className="py-3.5 px-4">
                                <p className="font-medium text-white">{moderator.displayName}</p>
                                <p className="text-xs text-zinc-500">@{moderator.username} · logs in at /admin</p>
                              </td>
                              <td className="py-3.5 px-4"><StatusLabel status={moderator.active ? 'active' : 'suspended'} /></td>
                              <td className="py-3.5 px-4 text-xs text-zinc-400">{moderator.fullControl ? 'Full control' : `${moderator.permissions.length} permissions`}</td>
                              <td className="py-3.5 px-4">
                                <div className="flex flex-wrap justify-end gap-2">
                                  <Button size="sm" variant="secondary" onClick={() => {
                                    setEditingModerator(moderator);
                                    setModeratorForm({ username: moderator.username, displayName: moderator.displayName, password: '' });
                                    setModeratorPermissions(moderator.permissions);
                                    setModeratorFullControl(Boolean(moderator.fullControl));
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                  }}>Edit</Button>
                                  <Button size="sm" variant="ghost" disabled={moderatorBusy} onClick={() => void handleModeratorActive(moderator)}>
                                    {moderator.active ? 'Disable' : 'Enable'}
                                  </Button>
                                  <Button size="sm" variant="ghost" onClick={() => setResetModerator(moderator)}>Reset password</Button>
                                  <Button size="sm" variant="danger" disabled={moderatorBusy} onClick={() => void handleModeratorDelete(moderator)}>Delete</Button>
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

              {tab === 'audit' && (
                <div className="space-y-5">
                  <h1 className="font-display text-2xl font-bold text-white">
                    Immutable Audit Logs
                  </h1>
                  {filteredAuditLogs.length === 0 ? (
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
                          {filteredAuditLogs.map((log) => (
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
      {paletteOpen && (
        <div className="ak-admin-palette-backdrop" onClick={() => setPaletteOpen(false)}>
          <div className="ak-admin-palette" role="dialog" aria-label="Admin search" onClick={(e) => e.stopPropagation()}>
            <div className="ak-admin-palette-search">
              <Search className="w-4 h-4" />
              <input autoFocus value={paletteQuery} onChange={(e) => setPaletteQuery(e.target.value)} placeholder="Search sections, creators, campaigns…" />
              <button type="button" onClick={() => setPaletteOpen(false)} aria-label="Close search"><X className="w-4 h-4" /></button>
            </div>
            <div className="ak-admin-palette-list">
              {paletteItems.length === 0 ? <p>No matching admin item.</p> : paletteItems.map((item) => (
                <button key={item.id} type="button" onClick={() => { setTab(item.tab); setPaletteOpen(false); setPaletteQuery(''); }}>
                  <span>{item.label}</span><small>{item.hint}</small>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDownToLine,
  ArrowUpRight,
  Award,
  Bell,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Heart,
  LayoutDashboard,
  Lock,
  LogOut,
  QrCode,
  Search,
  ShieldAlert,
  Trophy,
  UserCheck,
  UserPlus,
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
import { PrivyXButton } from '../components/auth/PrivyXButton';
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

/** Robustly turn a Firestore Timestamp / string / number into a Date. */
function toDate(v: any): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v?.toDate === 'function') {
    try {
      return v.toDate();
    } catch {
      return null;
    }
  }
  if (typeof v?.seconds === 'number') return new Date(v.seconds * 1000);
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "Dec 2026" — the Creator ID card's Member since value. */
function formatMonthYear(v: any): string {
  const d = toDate(v);
  if (!d) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

/** "Dec 5 2026" — reward / payout row dates. */
function formatRewardDate(v: any): string {
  const d = toDate(v);
  if (!d) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Real, scannable QR code for the creator's payout wallet address.
 * Uses the `qrcode` package (QRCode.toDataURL) — the image encodes
 * the exact address string, so any wallet app can scan it. Renders
 * nothing when there is no address (never a QR for an empty address).
 */
function WalletQR({ address, size = 188 }: { address: string; size?: number }) {
  const [src, setSrc] = useState<string>('');
  useEffect(() => {
    let alive = true;
    const addr = (address || '').trim();
    if (!addr) {
      setSrc('');
      return;
    }
    QRCode.toDataURL(addr, {
      width: size,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#141414', light: '#ffffff' },
    })
      .then((url) => {
        if (alive) setSrc(url);
      })
      .catch(() => {
        if (alive) setSrc('');
      });
    return () => {
      alive = false;
    };
  }, [address, size]);
  if (!src) return null;
  return (
    <img
      src={src}
      alt={`QR code for wallet address ${address}`}
      width={size}
      height={size}
      className="rounded-[18px] bg-white p-3 shrink-0"
    />
  );
}

/**
 * Gold sparkline (SVG polyline) from a series of numbers. Used in the
 * Today on X cards. Returns null when there is no usable series.
 */
function Sparkline({
  values,
  width = 104,
  height = 30,
}: {
  values: number[];
  width?: number;
  height?: number;
}) {
  const pts = (values || []).filter((v) => Number.isFinite(v));
  if (pts.length < 2) return null;
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const stepX = width / (pts.length - 1);
  const coords = pts
    .map((v, i) => {
      const x = i * stepX;
      const y = height - 3 - ((v - min) / span) * (height - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      className="shrink-0"
    >
      <polyline
        points={coords}
        fill="none"
        stroke="#F5B82E"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Semicircular campaign-progress gauge. `pct` is the paid share of the
 * total balance (0–100). Geometry matches the design specimen:
 * arc M20 104 A 82 82 0 0 1 180 104, dasharray 257.6.
 */
function ProgressGauge({ pct }: { pct: number }) {
  const clamped = Math.max(0, Math.min(100, pct));
  const dasharray = 257.6;
  const offset = dasharray * (1 - clamped / 100);
  return (
    <svg
      width="230"
      height="118"
      viewBox="0 0 200 118"
      role="img"
      aria-label={`Campaign progress ${Math.round(clamped)} percent`}
      className="w-full max-w-[230px] mx-auto"
      style={{ filter: 'drop-shadow(0 0 7px rgba(245,184,46,0.55))' }}
    >
      <path
        d="M20 104 A 82 82 0 0 1 180 104"
        fill="none"
        stroke="#2b2b2b"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path
        d="M20 104 A 82 82 0 0 1 180 104"
        fill="none"
        stroke="#F5B82E"
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={dasharray}
        strokeDashoffset={offset}
        style={{ transition: 'stroke-dashoffset 1s ease' }}
      />
      <text
        x="100"
        y="86"
        textAnchor="middle"
        fill="#F5B82E"
        fontSize="25"
        fontWeight="700"
        fontFamily="'JetBrains Mono', monospace"
      >
        {Math.round(clamped)}%
      </text>
      <text
        x="100"
        y="106"
        textAnchor="middle"
        fill="#a5a5a5"
        fontSize="8.5"
        letterSpacing="2.5"
        fontFamily="'JetBrains Mono', monospace"
      >
        CAMPAIGN PROGRESS
      </text>
    </svg>
  );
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
  const [receiveError, setReceiveError] = useState('');
  const [copiedWallet, setCopiedWallet] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [sendStep, setSendStep] = useState<1 | 2>(1);
  const [sendAmount, setSendAmount] = useState('');
  const [sendDest, setSendDest] = useState('');
  const [sendErrors, setSendErrors] = useState<{ amount?: string; dest?: string }>({});
  const [sendBusy, setSendBusy] = useState(false);
  // Mobile-only: hide the balance amount behind the eye toggle.
  const [balanceHidden, setBalanceHidden] = useState(false);

  // Esc closes any open modal / sheet.
  useEffect(() => {
    if (!receiveOpen && !sendOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setReceiveOpen(false);
        setSendOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [receiveOpen, sendOpen]);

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

  // ---- New-design derived values (all real data, missing → "—") ----
  // Member since: the account's real join date (application date as fallback).
  const memberSince = formatMonthYear(
    userAccount?.createdAt ?? creatorApplication?.createdAt ?? null
  );

  // X is connected when the creator has an X identity: a profile
  // username/xUrl, or a Privy X sign-in. Otherwise the stats grid is
  // replaced by the Connect X panel.
  const isXConnected = Boolean(
    creatorProfile?.username ||
      creatorProfile?.xUrl ||
      (firebaseUser && isPrivyXUser(firebaseUser)) ||
      userAccount?.xUsername
  );

  // Paid share of the total balance — drives the campaign-progress gauge.
  const paidSharePct = totalBalance > 0 ? (paidRewards / totalBalance) * 100 : 0;

  // Earnings in the last 7 days (rewards by createdAt) — the mobile
  // week badge. Hidden when there is nothing to show.
  const weekEarnings = rewards
    .filter((r) => {
      const d = toDate(r.createdAt);
      return d && Date.now() - d.getTime() <= 7 * 24 * 60 * 60 * 1000;
    })
    .reduce((acc, r) => acc + r.amount, 0);

  // Sparkline series from the verified metrics (real time series).
  const sparkViews = chartData.map((m) => m.views);
  const sparkEngagement = chartData.map((m) => m.engagement);

  // Campaign posts = campaign deliverables the creator has submitted.
  const campaignPostsCount = submissions.length;

  // Featured live campaign for the Campaigns panel (first active).
  const featuredCampaign = activeCampaigns.length > 0 ? activeCampaigns[0] : null;
  const featuredApp = featuredCampaign
    ? applications.find((a) => a.campaignId === featuredCampaign.campaignId)
    : undefined;
  const featuredSubs = featuredCampaign
    ? submissions.filter((s) => s.campaignId === featuredCampaign.campaignId)
    : [];
  const featuredReward = featuredCampaign
    ? rewards.find((r) => r.campaignId === featuredCampaign.campaignId)
    : undefined;
  // Tracker step for the featured campaign (3 steps: Post → Verify → Earn).
  // 0 = not started, 1 = Post is current, 2 = Verify is current,
  // 3 = Earn is current / done. Driven by the real application +
  // submission + reward state for this campaign.
  const trackerStep = !featuredCampaign
    ? 0
    : featuredReward && featuredReward.status === 'paid'
    ? 3
    : featuredSubs.some((s) => s.status === 'approved') || featuredReward
    ? 3
    : featuredSubs.length > 0
    ? 2
    : featuredApp && featuredApp.status === 'approved'
    ? 1
    : 0;
  const trackerDone = (step: number) => trackerStep > step;
  const trackerNow = (step: number) => trackerStep === step;

  // Recent activity: rewards (earned, +) + payout requests (sent, −),
  // newest first. The Recent rewards panel shows the top 5.
  const activityRows = [
    ...rewards.map((r) => ({
      key: `r-${r.rewardId}`,
      kind: 'reward' as const,
      title: r.campaignTitle,
      date: formatRewardDate(r.createdAt),
      dateMs: toDate(r.createdAt)?.getTime() ?? 0,
      amount: r.amount,
      currency: r.currency,
      sign: '+' as const,
      status: r.status,
    })),
    ...payouts.map((p) => ({
      key: `p-${p.payoutId}`,
      kind: 'payout' as const,
      title: 'Withdrawal to payout wallet',
      date: formatRewardDate(p.createdAt),
      dateMs: toDate(p.createdAt)?.getTime() ?? 0,
      amount: p.amount,
      currency: p.currency,
      sign: '−' as const,
      status: p.status === 'paid' ? 'sent' : p.status,
    })),
  ]
    .sort((a, b) => b.dateMs - a.dateMs)
    .slice(0, 5);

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
      setReceiveError('Enter your USDC wallet address');
      return;
    }
    const parsed = walletAddressSchema.safeParse(input);
    if (!parsed.success) {
      setReceiveError(
        parsed.error.issues[0]?.message || 'Invalid wallet address'
      );
      return;
    }
    setReceiveError('');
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

  // ---- Send / Withdraw (USDC payout request) — 2 steps ----
  // Step 1: amount + destination (prefilled with the saved wallet).
  // Step 2: review (Amount / To / Network fee) then Done submits.
  const openSend = () => {
    if (!walletAddress) {
      showToast({
        type: 'error',
        title: 'Add your payout wallet first',
        description: 'Set your USDC wallet address in Receive before withdrawing.',
      });
      openReceive();
      return;
    }
    setSendAmount('');
    setSendDest(walletAddress);
    setSendErrors({});
    setSendStep(1);
    setSendOpen(true);
  };

  /** Step 1 validation — inline red errors; valid input advances to review. */
  const handleSendNext = () => {
    const errs: { amount?: string; dest?: string } = {};
    const amount = Math.floor(Number(sendAmount));
    if (!Number.isFinite(amount) || amount <= 0) {
      errs.amount = 'Enter an amount greater than 0 USDC';
    } else if (amount > pendingRewards) {
      errs.amount = `Amount exceeds available balance (${pendingRewards.toLocaleString()} USDC)`;
    }
    const dest = sendDest.trim();
    if (!dest) {
      errs.dest = 'Enter a destination wallet address';
    } else {
      const parsed = walletAddressSchema.safeParse(dest);
      if (!parsed.success) {
        errs.dest = parsed.error.issues[0]?.message || 'Enter a valid wallet address';
      }
    }
    setSendErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setSendStep(2);
  };

  /** Step 2 Done — creates the real payout request to the reviewed address. */
  const handleSendConfirm = async () => {
    const amount = Math.floor(Number(sendAmount));
    const dest = sendDest.trim();
    if (!creatorProfile || !Number.isFinite(amount) || amount <= 0 || !dest) return;
    setSendBusy(true);
    try {
      await createPayoutRequest({
        creatorUid: firebaseUser.uid,
        creatorName: creatorProfile.displayName,
        amount,
        walletAddress: dest,
      });
      showToast({
        type: 'success',
        title: 'Withdrawal requested',
        description: `${amount.toLocaleString()} USDC → ${truncateWallet(
          dest
        )}. An admin will review and pay it out.`,
      });
      setSendAmount('');
      setSendDest('');
      setSendErrors({});
      setSendStep(1);
      setSendOpen(false);
      await loadDashboardData();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Withdrawal failed', description: err?.message });
    } finally {
      setSendBusy(false);
    }
  };

  return (
    <div className="cd-grid-bg min-h-screen bg-[#0a0a0a]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-[30px] lg:py-8">
        <div className="flex gap-[30px]">
          {/* Left pill dock — replaces the old sidebar. Desktop only;
              on mobile the nav lives in the fixed bottom pill bar.
              52×52 icon buttons, active = gold fill / dark ink. */}
          <nav
            aria-label="Creator dashboard navigation"
            className="hidden lg:flex flex-col items-center gap-1.5 sticky top-[98px] self-start rounded-full bg-[#121212] border border-[#262626] cd-dock-shadow px-2 py-2.5 shrink-0"
          >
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
                  className={`group relative w-[52px] h-[52px] rounded-full flex items-center justify-center transition-colors ${
                    active
                      ? 'bg-[#F5B82E] text-[#1a1200]'
                      : 'text-[#a5a5a5] hover:text-[#f4f4f4] hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon className="w-[22px] h-[22px] shrink-0" />
                  {item.id === 'campaigns' && pendingApplications.length > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-[#F5B82E] text-[#1a1200] text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {pendingApplications.length}
                    </span>
                  )}
                  <span className="pointer-events-none absolute left-[calc(100%+14px)] top-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-[#171717] border border-[#262626] px-3 py-1.5 text-xs font-semibold text-[#f4f4f4] opacity-0 group-hover:opacity-100 transition-opacity shadow-xl z-10">
                    {item.label}
                  </span>
                </button>
              );
            })}
            <div aria-hidden="true" className="w-[26px] h-px bg-[#262626] my-1" />
            <button
              type="button"
              onClick={() => setTab('profile')}
              aria-label="My Profile"
              className="w-[52px] h-[52px] rounded-full border border-[#F5B82E] bg-[#F5B82E]/10 flex items-center justify-center overflow-hidden shrink-0"
            >
              {sidebarAvatar ? (
                <ResilientImage
                  src={sidebarAvatar}
                  alt={creatorProfile?.displayName || 'Creator'}
                  className="w-full h-full object-cover"
                  fallbackTitle={(creatorProfile?.displayName || 'C')[0]}
                />
              ) : (
                <span className="font-display text-[15px] font-bold text-[#F5B82E]">
                  {(creatorProfile?.displayName || firebaseUser.displayName || 'C')[0]}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Sign Out"
              className="group relative w-[52px] h-[52px] rounded-full flex items-center justify-center text-[#a5a5a5] hover:text-[#f4f4f4] hover:bg-white/[0.06] transition-colors"
            >
              <LogOut className="w-[22px] h-[22px] shrink-0" />
              <span className="pointer-events-none absolute left-[calc(100%+14px)] top-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-[#171717] border border-[#262626] px-3 py-1.5 text-xs font-semibold text-[#f4f4f4] opacity-0 group-hover:opacity-100 transition-opacity shadow-xl z-10">
                Sign Out
              </span>
            </button>
          </nav>
          {/* The old sidebar profile card is REMOVED — its content now
              lives in the Creator ID card (title row, desktop) and the
              mobile Profile screen. The admin console button moves
              into the ID card. */}

        {/* Main Viewport — pb-24 on mobile clears the fixed bottom nav */}
        <div className="flex-1 min-w-0 space-y-5 pb-24 lg:pb-0">
          {/* Title row — DESKTOP ONLY (hidden on mobile). The mobile
              overview starts with the phone header instead, and the ID
              card must not reappear on the mobile Dashboard home. The
              bell (only way into Notifications) sits top-right here on
              desktop; on mobile it lives in the phone header (overview)
              and in the compact mobile header below (other tabs). */}
          <div className="hidden lg:grid gap-[26px] lg:grid-cols-[minmax(0,1fr)_auto] items-end">
            <div className="min-w-0">
              <p className="cd-label text-[#F5B82E]">
                {tab === 'overview'
                  ? 'Creator Dashboard'
                  : currentSection === 'campaigns'
                  ? 'Campaigns'
                  : currentSection === 'rewards'
                  ? 'Rewards'
                  : currentSection === 'profile'
                  ? 'Profile'
                  : currentSection === 'leaderboard'
                  ? 'Leaderboard'
                  : 'Notifications'}
              </p>
              {tab === 'overview' ? (
                <h1 className="cd-title-grad font-display font-extrabold leading-[0.94] tracking-[-0.02em] text-[clamp(58px,8.4vw,108px)] mt-1.5 mb-3">
                  Dashboard
                </h1>
              ) : (
                <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-[#f4f4f4] tracking-[-0.02em] mt-1.5">
                  {TAB_META[tab].title}
                </h1>
              )}
              <p
                className={
                  tab === 'overview'
                    ? 'text-base text-[#a5a5a5] max-w-[46ch]'
                    : 'text-sm text-[#a5a5a5] mt-2'
                }
              >
                {TAB_META[tab].subtitle}
              </p>
              {creatorApplication?.status === 'pending' && tab === 'overview' && (
                <span className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#F5B82E] bg-[#F5B82E]/10 px-3.5 py-2 font-mono text-[11px] font-bold tracking-[0.16em] uppercase text-[#F5B82E]">
                  <Clock className="w-3.5 h-3.5" />
                  Under 24h review
                </span>
              )}
            </div>
            <div className="flex flex-col items-stretch lg:items-end gap-3">
              <button
                type="button"
                onClick={() => setTab('notifications')}
                aria-label="Notifications"
                className={`relative self-end w-10 h-10 rounded-full border flex items-center justify-center transition-colors shrink-0 ${
                  tab === 'notifications'
                    ? 'bg-[#F5B82E]/10 text-[#F5B82E] border-[#F5B82E]/40'
                    : 'bg-[#121212] text-[#a5a5a5] border-[#262626] hover:text-[#f4f4f4]'
                }`}
              >
                <Bell className="w-[18px] h-[18px]" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-[#F5B82E] text-[#1a1200] text-[11px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>
              {tab === 'overview' && (
                <div className="relative w-full max-w-[480px] lg:w-[348px] overflow-hidden rounded-3xl bg-[#121212] border border-[#F5B82E] p-5">
                  <img
                    src="/src/assets/images/akatsuki-cloud.webp"
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-[26px] -bottom-[30px] w-[150px] h-[98px] object-contain opacity-10"
                  />
                  <div className="relative">
                    <div className="flex items-start gap-3">
                      <ResilientImage
                        src={sidebarAvatar}
                        alt={creatorProfile?.displayName || 'Creator'}
                        className="w-[54px] h-[54px] rounded-full object-cover border-[1.5px] border-[#F5B82E] bg-[#F5B82E]/10 shrink-0"
                        fallbackTitle={(creatorProfile?.displayName || 'C')[0]}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-[19px] font-bold leading-[1.15] text-[#f4f4f4] truncate">
                          {creatorProfile?.displayName || firebaseUser.displayName || 'Creator'}
                        </p>
                        <p className="font-mono text-[12.5px] text-[#a5a5a5] truncate mt-[3px]">
                          {creatorProfile ? `@${creatorProfile.username}` : firebaseUser.email}
                        </p>
                      </div>
                      <span
                        className={`rotate-6 shrink-0 rounded-lg border-[1.5px] px-2 py-1.5 font-mono text-[10px] font-bold tracking-[0.18em] uppercase ${
                          creatorApplication?.status === 'pending'
                            ? 'border-[#F5B82E] text-[#F5B82E]'
                            : 'border-[#5fe08a] text-[#5fe08a]'
                        }`}
                      >
                        {creatorApplication?.status === 'pending'
                          ? 'In Review'
                          : 'Verified Creator'}
                      </span>
                    </div>
                    <div className="mt-4 space-y-[9px] text-[13.5px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-[#a5a5a5]">
                          Verification
                        </span>
                        {creatorApplication?.status === 'pending' ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#F5B82E]">
                            <Clock className="w-3.5 h-3.5" />
                            Under 24h review
                          </span>
                        ) : (
                          <span className="font-semibold text-[#5fe08a]">Approved</span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-[#a5a5a5]">
                          USDC Wallet
                        </span>
                        {walletAddress ? (
                          <button
                            type="button"
                            onClick={() => void copyWallet()}
                            title={walletAddress}
                            className="font-mono text-[12.5px] text-[#f4f4f4] hover:text-[#F5B82E] truncate"
                          >
                            {truncateWallet(walletAddress)}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={openReceive}
                            className="text-[13.5px] font-semibold text-[#F5B82E] hover:opacity-80"
                          >
                            Add wallet
                          </button>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-[#a5a5a5]">
                          Member since
                        </span>
                        <span className="font-mono text-[12.5px] text-[#f4f4f4]">
                          {memberSince}
                        </span>
                      </div>
                    </div>
                    {isAdmin && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onNavigate('admin')}
                        className="w-full mt-4"
                      >
                        Open Admin Console
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Mobile compact header — non-overview tabs only (the overview
              uses the phone header). Keeps the bell reachable on mobile
              from every tab, since Notifications is not in the bottom nav. */}
          {tab !== 'overview' && (
            <div className="lg:hidden flex items-end justify-between gap-3">
              <div className="min-w-0">
                <h1 className="font-display text-[26px] font-extrabold text-[#f4f4f4] tracking-[-0.02em] leading-tight truncate">
                  {TAB_META[tab].title}
                </h1>
                <p className="text-[13px] text-[#a5a5a5] mt-0.5 truncate">
                  {TAB_META[tab].subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('notifications')}
                aria-label="Notifications"
                className="relative w-11 h-11 rounded-full border border-[#262626] bg-[#121212] flex items-center justify-center text-[#a5a5a5] shrink-0"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-[10px] right-[11px] w-[7px] h-[7px] rounded-full bg-[#F5B82E]" />
                )}
              </button>
            </div>
          )}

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
            <div className="space-y-6 lg:space-y-[26px]">
              {/* Mobile phone header — avatar, handle + verified, name,
                  QR button + bell. Desktop uses the title row above. */}
              <div className="lg:hidden flex items-center gap-3">
                <ResilientImage
                  src={sidebarAvatar}
                  alt={creatorProfile?.displayName || 'Creator'}
                  className="w-[46px] h-[46px] rounded-full object-cover border-[1.5px] border-[#F5B82E] bg-[#F5B82E]/10 shrink-0"
                  fallbackTitle={(creatorProfile?.displayName || 'C')[0]}
                />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-mono text-[13.5px] font-semibold text-[#f4f4f4] truncate">
                    {creatorProfile ? `@${creatorProfile.username}` : 'Creator'}
                    {isApprovedCreator && (
                      <CheckCircle2 className="w-4 h-4 text-[#5fe08a] shrink-0" />
                    )}
                  </p>
                  <p className="text-[12.5px] text-[#a5a5a5] truncate">
                    {creatorProfile?.displayName || firebaseUser.displayName || 'Creator'}
                    {isApprovedCreator ? ' · Verified creator' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openReceive}
                  aria-label="Show my QR code"
                  className="w-11 h-11 rounded-full border border-[#262626] bg-[#121212] flex items-center justify-center text-[#F5B82E] shrink-0"
                >
                  <QrCode className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setTab('notifications')}
                  aria-label="Notifications"
                  className="relative w-11 h-11 rounded-full border border-[#262626] bg-[#121212] flex items-center justify-center text-[#a5a5a5] shrink-0"
                >
                  <Bell className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-[10px] right-[11px] w-[7px] h-[7px] rounded-full bg-[#F5B82E]" />
                  )}
                </button>
              </div>

              {/* Balance card — desktop: halftone + Doto + gauge + square
                  actions. Mobile: wallet card (USDC selector, week badge,
                  Doto balance, eye, Receive/Send pills, More). */}
              <div className="relative overflow-hidden rounded-[26px] lg:rounded-[26px] border border-[#262626] bg-[#121212] p-[22px] sm:p-[30px_32px]">
                <div aria-hidden="true" className="cd-halftone absolute inset-y-0 right-0 w-[58%] pointer-events-none" />
                <div className="relative">
                  {/* Mobile top row: USDC selector + week badge */}
                  <div className="lg:hidden flex items-center justify-between gap-2 mb-5">
                    <span className="inline-flex items-center gap-2 rounded-full border border-[#262626] bg-[#171717] px-3.5 py-2 text-[13px] font-semibold text-[#f4f4f4] min-h-[40px]">
                      <span className="w-[9px] h-[9px] rounded-full bg-[#F5B82E]" />
                      USDC Wallet
                    </span>
                    {weekEarnings > 0 && (
                      <span className="rounded-full border border-[#5fe08a]/40 bg-[#5fe08a]/10 px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#5fe08a] whitespace-nowrap">
                        +{weekEarnings.toFixed(2)} this week
                      </span>
                    )}
                  </div>
                  <div className="grid gap-[30px] lg:grid-cols-[minmax(0,1fr)_auto]">
                    <div className="min-w-0">
                      <p className="cd-label text-[#F5B82E]">Total Balance</p>
                      <div className="mt-3 flex items-center gap-3.5">
                        <p className="font-doto font-extrabold leading-none text-[#F5B82E] tracking-[0.01em] text-[clamp(46px,6vw,64px)] tabular-nums">
                          {balanceHidden ? (
                            '••.••'
                          ) : (
                            <>
                              {totalBalance.toLocaleString(undefined, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </>
                          )}
                          <span className="font-display font-bold text-[24px] text-[#f4f4f4] ml-3.5">
                            USDC
                          </span>
                        </p>
                        <button
                          type="button"
                          onClick={() => setBalanceHidden((v) => !v)}
                          aria-label={balanceHidden ? 'Show balance' : 'Hide balance'}
                          className="w-11 h-11 rounded-full border border-[#262626] bg-[#171717] flex items-center justify-center text-[#a5a5a5] hover:text-[#f4f4f4] shrink-0"
                        >
                          {balanceHidden ? (
                            <EyeOff className="w-5 h-5" />
                          ) : (
                            <Eye className="w-5 h-5" />
                          )}
                        </button>
                      </div>
                      <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                        <span className="inline-flex items-center gap-2 rounded-full border border-[#262626] bg-[#171717] px-3.5 py-2 text-[13.5px] font-semibold text-[#f4f4f4]">
                          <span className="w-2 h-2 rounded-full bg-[#5fe08a]" />
                          Paid
                          <span className="font-mono text-[13px] text-[#a5a5a5]">
                            {paidRewards.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-2 rounded-full border border-[#262626] bg-[#171717] px-3.5 py-2 text-[13.5px] font-semibold text-[#f4f4f4]">
                          <span className="w-2 h-2 rounded-full bg-[#F5B82E]" />
                          Pending
                          <span className="font-mono text-[13px] text-[#a5a5a5]">
                            {pendingRewards.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        </span>
                      </div>
                      {walletAddress ? (
                        <p className="mt-[18px] flex flex-wrap items-center gap-2.5 text-sm text-[#a5a5a5]">
                          <span className="cd-label !text-[11px]">Payout wallet</span>
                          <span className="font-mono text-[13.5px] text-[#f4f4f4]">
                            {truncateWallet(walletAddress)}
                          </span>
                          <button
                            type="button"
                            onClick={openReceive}
                            className="text-[#F5B82E] font-semibold hover:opacity-80"
                          >
                            (Change)
                          </button>
                        </p>
                      ) : (
                        <div className="mt-[18px] rounded-2xl border border-dashed border-[#F5B82E] bg-[#F5B82E]/10 px-4.5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
                          <p className="text-sm font-semibold text-[#f4f4f4] flex-1">
                            Add your USDC wallet to receive payouts.
                          </p>
                          <button
                            type="button"
                            onClick={openReceive}
                            className="rounded-full bg-[#F5B82E] text-[#1a1200] text-sm font-bold px-4.5 py-2 min-h-[38px] shrink-0 hover:opacity-90"
                          >
                            Add wallet
                          </button>
                        </div>
                      )}
                    </div>
                    {/* Desktop square actions — 148×148 */}
                    <div className="hidden lg:flex gap-3.5 items-start">
                      <button
                        type="button"
                        onClick={openReceive}
                        className="w-[148px] h-[148px] rounded-3xl bg-[#F5B82E] text-[#1a1200] p-[18px] flex flex-col justify-between text-left hover:opacity-90 transition-opacity"
                      >
                        <ArrowDownToLine className="w-[26px] h-[26px]" />
                        <span>
                          <span className="block font-display text-[19px] font-bold leading-tight">
                            Receive
                          </span>
                          <span className="block text-[12.5px] text-[#1a1200]/70 mt-0.5">
                            Show address &amp; QR
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={openSend}
                        disabled={pendingRewards <= 0 || !walletAddress}
                        className="w-[148px] h-[148px] rounded-3xl bg-[#171717] border border-[#262626] text-[#f4f4f4] p-[18px] flex flex-col justify-between text-left hover:border-[#F5B82E] transition-colors disabled:opacity-40 disabled:hover:border-[#262626]"
                      >
                        <ArrowUpRight className="w-[26px] h-[26px] text-[#F5B82E]" />
                        <span>
                          <span className="block font-display text-[19px] font-bold leading-tight">
                            Send
                          </span>
                          <span className="block text-[12.5px] text-[#a5a5a5] mt-0.5">
                            Withdraw USDC
                          </span>
                        </span>
                      </button>
                    </div>
                  </div>
                  {/* Mobile actions — Receive / Send pills + More */}
                  {walletAddress ? (
                    <div className="lg:hidden mt-6 flex gap-2.5">
                      <button
                        type="button"
                        onClick={openReceive}
                        className="flex-1 rounded-full bg-[#F5B82E] text-[#1a1200] text-[15px] font-bold min-h-[50px] hover:opacity-90"
                      >
                        Receive
                      </button>
                      <button
                        type="button"
                        onClick={openSend}
                        disabled={pendingRewards <= 0}
                        className="flex-1 rounded-full bg-[#171717] border border-[#262626] text-[#f4f4f4] text-[15px] font-bold min-h-[50px] disabled:opacity-40"
                      >
                        Send
                      </button>
                      <button
                        type="button"
                        onClick={openReceive}
                        aria-label="More wallet options"
                        className="w-[50px] h-[50px] rounded-full bg-[#171717] border border-[#262626] text-[#f4f4f4] flex items-center justify-center shrink-0"
                      >
                        <span className="text-lg leading-none tracking-widest">•••</span>
                      </button>
                    </div>
                  ) : (
                    <div className="lg:hidden mt-6">
                      <button
                        type="button"
                        onClick={openReceive}
                        className="w-full rounded-full bg-[#F5B82E] text-[#1a1200] text-[15px] font-bold min-h-[52px] hover:opacity-90"
                      >
                        Add your USDC wallet
                      </button>
                    </div>
                  )}
                  {/* Gauge row — desktop only */}
                  <div className="hidden lg:grid mt-7 pt-6 border-t border-[#262626] grid-cols-[230px_minmax(0,1fr)] gap-7 items-center">
                    <ProgressGauge pct={paidSharePct} />
                    <div className="flex gap-[34px]">
                      <div>
                        <p className="cd-label">Next payout</p>
                        <p className="font-display text-[21px] font-bold text-[#f4f4f4] mt-1.5">
                          {pendingRewards.toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}{' '}
                          USDC
                        </p>
                        <p className="text-[13px] text-[#a5a5a5] mt-1">
                          Pending rewards clear after campaign verification.
                        </p>
                      </div>
                      <div>
                        <p className="cd-label">Payout threshold</p>
                        <p className="font-display text-[21px] font-bold text-[#f4f4f4] mt-1.5">
                          10 USDC
                        </p>
                        <p className="text-[13px] text-[#a5a5a5] mt-1">
                          Minimum balance for a withdrawal request.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Stats ticker — desktop only, 36s loop, pause on hover.
                  Real values only; missing data shows "—". */}
              <div
                aria-hidden="true"
                className="cd-ticker hidden lg:block border-y border-[#262626] py-[11px] overflow-hidden"
              >
                <div className="cd-ticker-track flex w-max">
                  {[
                    {
                      k: 'Followers',
                      v:
                        myTracked?.followers != null
                          ? myTracked.followers.toLocaleString()
                          : '—',
                    },
                    {
                      k: 'Engagement 7d',
                      v:
                        myTracked?.engagement7d != null
                          ? formatNumberCompact(myTracked.engagement7d)
                          : '—',
                    },
                    { k: 'Impressions 7d', v: '—' },
                    { k: 'Campaign posts', v: String(campaignPostsCount) },
                    { k: 'New followers this week', v: '—' },
                    {
                      k: 'Paid out',
                      v: `${paidRewards.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })} USDC`,
                    },
                  ]
                    .concat([
                      {
                        k: 'Followers',
                        v:
                          myTracked?.followers != null
                            ? myTracked.followers.toLocaleString()
                            : '—',
                      },
                      {
                        k: 'Engagement 7d',
                        v:
                          myTracked?.engagement7d != null
                            ? formatNumberCompact(myTracked.engagement7d)
                            : '—',
                      },
                      { k: 'Impressions 7d', v: '—' },
                      { k: 'Campaign posts', v: String(campaignPostsCount) },
                      { k: 'New followers this week', v: '—' },
                      {
                        k: 'Paid out',
                        v: `${paidRewards.toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })} USDC`,
                      },
                    ])
                    .map((item, i) => (
                      <span
                        key={i}
                        className="px-[22px] font-mono text-[11.5px] font-medium tracking-[0.2em] uppercase text-[#a5a5a5] whitespace-nowrap"
                      >
                        {item.k}{' '}
                        <b className="text-[#F5B82E] font-bold">{item.v}</b>
                      </span>
                    ))}
                </div>
              </div>

              {/* Quick Actions — mobile only. Join / Rewards / Connect X /
                  Leaderboard, wired to real tabs and the Privy X flow. */}
              <div className="lg:hidden">
                <div className="flex items-center justify-between mx-0.5 mb-3.5">
                  <h3 className="font-display text-[17px] font-bold text-[#f4f4f4]">
                    Quick Actions
                  </h3>
                  <button
                    type="button"
                    onClick={() => setTab('rewards')}
                    className="text-[13px] font-semibold text-[#F5B82E]"
                  >
                    More
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setTab('programs')}
                    className="rounded-[20px] bg-[#121212] border border-[#262626] px-1.5 pt-[15px] pb-3 min-h-[84px] flex flex-col items-center gap-2"
                  >
                    <UserPlus className="w-[22px] h-[22px] text-[#F5B82E]" />
                    <span className="text-[11.5px] font-semibold text-[#f4f4f4]">Join</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('rewards')}
                    className="rounded-[20px] bg-[#121212] border border-[#262626] px-1.5 pt-[15px] pb-3 min-h-[84px] flex flex-col items-center gap-2"
                  >
                    <Award className="w-[22px] h-[22px] text-[#F5B82E]" />
                    <span className="text-[11.5px] font-semibold text-[#f4f4f4]">Rewards</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('verification')}
                    className="rounded-[20px] bg-[#121212] border border-[#262626] px-1.5 pt-[15px] pb-3 min-h-[84px] flex flex-col items-center gap-2"
                  >
                    <X className="w-[22px] h-[22px] text-[#F5B82E]" />
                    <span className="text-[11.5px] font-semibold text-[#f4f4f4]">Connect X</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('leaderboard')}
                    className="rounded-[20px] bg-[#121212] border border-[#262626] px-1.5 pt-[15px] pb-3 min-h-[84px] flex flex-col items-center gap-2"
                  >
                    <Trophy className="w-[22px] h-[22px] text-[#F5B82E]" />
                    <span className="text-[11.5px] font-semibold text-[#f4f4f4]">
                      Leaderboard
                    </span>
                  </button>
                </div>
              </div>

              {/* Today on X — section head + 4 stat cards. Loading shows
                  skeleton cards; X not connected shows the Connect X panel.
                  Impressions 7d has no data source — it shows "—", never
                  an invented number. Engagement is the real 7d count. */}
              <section aria-label="Today on X">
                <div className="flex items-baseline justify-between gap-3 mb-4">
                  <h2 className="cd-label !text-[11px] text-[#F5B82E]">Today on X</h2>
                  <span className="text-[13px] text-[#a5a5a5]">
                    Synced from your connected X account
                  </span>
                </div>
                {loadingData ? (
                  <div className="flex gap-3 overflow-x-auto lg:grid lg:grid-cols-4 lg:gap-4 lg:overflow-visible pb-1">
                    {[0, 1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="cd-skeleton min-w-[142px] lg:min-w-0 rounded-3xl border border-[#262626] bg-[#121212] p-5 h-[132px]"
                      />
                    ))}
                  </div>
                ) : !isXConnected ? (
                  <div className="rounded-3xl border border-[#262626] bg-[#121212] p-6 sm:p-8 text-center">
                    <img
                      src="/src/assets/images/akatsuki-cloud.webp"
                      alt=""
                      aria-hidden="true"
                      className="w-[88px] h-[58px] object-contain mx-auto opacity-40"
                    />
                    <h3 className="font-display text-xl font-bold text-[#f4f4f4] mt-4">
                      Connect X to see your stats
                    </h3>
                    <p className="text-sm text-[#a5a5a5] mt-2 max-w-[46ch] mx-auto">
                      Link your X account to sync today&apos;s views, engagement and
                      followers into your dashboard.
                    </p>
                    <PrivyXButton
                      label="Connect X"
                      onBeforeRedirect={undefined}
                      className="mt-5"
                    />
                  </div>
                ) : (
                  <div className="flex gap-3 overflow-x-auto lg:grid lg:grid-cols-4 lg:gap-4 lg:overflow-visible pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    <div className="min-w-[142px] lg:min-w-0 rounded-3xl border border-[#262626] bg-[#121212] p-5 pb-4">
                      <p className="cd-label">Followers</p>
                      <p className="font-display text-[32px] font-bold text-[#f4f4f4] mt-2.5 leading-none">
                        {myTracked?.followers != null
                          ? formatNumberCompact(myTracked.followers)
                          : '—'}
                      </p>
                      <p className="text-[13px] text-[#a5a5a5] mt-1.5">Current on X</p>
                      <div className="mt-2">
                        <Sparkline values={sparkViews} width={104} height={30} />
                      </div>
                    </div>
                    <div className="min-w-[142px] lg:min-w-0 rounded-3xl border border-[#262626] bg-[#121212] p-5 pb-4">
                      <p className="cd-label">Engagement 7d</p>
                      <p className="font-display text-[32px] font-bold text-[#f4f4f4] mt-2.5 leading-none">
                        {myTracked?.engagement7d != null
                          ? formatNumberCompact(myTracked.engagement7d)
                          : '—'}
                      </p>
                      <p className="text-[13px] text-[#a5a5a5] mt-1.5">
                        Likes + replies + reposts, 7d
                      </p>
                      <div className="mt-2">
                        <Sparkline values={sparkEngagement} width={104} height={30} />
                      </div>
                    </div>
                    <div className="min-w-[142px] lg:min-w-0 rounded-3xl border border-[#262626] bg-[#121212] p-5 pb-4">
                      <p className="cd-label">Impressions 7d</p>
                      <p className="font-display text-[32px] font-bold text-[#f4f4f4] mt-2.5 leading-none">
                        —
                      </p>
                      <p className="text-[13px] text-[#a5a5a5] mt-1.5">
                        No impression data
                      </p>
                    </div>
                    <div className="min-w-[142px] lg:min-w-0 rounded-3xl border border-[#262626] bg-[#121212] p-5 pb-4">
                      <p className="cd-label">Campaign posts</p>
                      <p className="font-display text-[32px] font-bold text-[#f4f4f4] mt-2.5 leading-none">
                        {campaignPostsCount}
                      </p>
                      <p className="text-[13px] text-[#a5a5a5] mt-1.5 truncate">
                        {featuredCampaign
                          ? featuredCampaign.title
                          : 'Campaign deliverables'}
                      </p>
                    </div>
                  </div>
                )}
              </section>

              {/* Two columns — Campaigns panel + Recent rewards panel. */}
              <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-4">
                <section
                  aria-label="Featured campaign"
                  className="rounded-[26px] border border-[#262626] bg-[#121212] p-[22px] sm:p-[26px_28px]"
                >
                  <div className="flex items-center justify-between mb-[18px]">
                    <h2 className="cd-label !text-[11px] text-[#F5B82E]">Campaigns</h2>
                    <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-[#a5a5a5]">
                      {featuredCampaign ? '1 Live' : '0 Live'}
                    </span>
                  </div>
                  {featuredCampaign ? (
                    <>
                      <div className="flex items-start gap-3.5">
                        <div className="w-12 h-12 rounded-[14px] border border-[#F5B82E] bg-[#F5B82E]/10 flex items-center justify-center shrink-0 overflow-hidden">
                          <img
                            src="/src/assets/images/akatsuki-cloud.webp"
                            alt=""
                            aria-hidden="true"
                            className="w-6 h-4 object-contain"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-display text-[20px] font-bold text-[#f4f4f4] leading-tight">
                            {featuredCampaign.title}
                          </h3>
                          <p className="mt-1.5 flex items-center gap-1.5 font-mono text-[10.5px] font-bold tracking-[0.16em] uppercase text-[#5fe08a]">
                            <span className="w-[7px] h-[7px] rounded-full bg-[#5fe08a]" />
                            Live
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 mt-4 mb-1">
                        <span className="rounded-full border border-[#262626] bg-[#171717] px-3.5 py-[7px] text-[12.5px] font-semibold text-[#a5a5a5]">
                          Pool{' '}
                          <b className="font-mono font-bold text-[#f4f4f4]">
                            {featuredCampaign.rewardPool.toLocaleString()}{' '}
                            {featuredCampaign.currency || 'USDC'}
                          </b>
                        </span>
                        <span className="rounded-full border border-[#262626] bg-[#171717] px-3.5 py-[7px] text-[12.5px] font-semibold text-[#a5a5a5]">
                          Slots{' '}
                          <b className="font-mono font-bold text-[#f4f4f4]">
                            {featuredCampaign.maxSlots}
                          </b>
                        </span>
                        <span className="rounded-full border border-[#262626] bg-[#171717] px-3.5 py-[7px] text-[12.5px] font-semibold text-[#a5a5a5]">
                          Apply by{' '}
                          <b className="font-mono font-bold text-[#f4f4f4]">
                            {toDate(featuredCampaign.applicationDeadline)
                              ? toDate(featuredCampaign.applicationDeadline)!.toLocaleDateString(
                                  'en-US',
                                  { month: 'short', day: 'numeric' },
                                )
                              : '—'}
                          </b>
                        </span>
                        <span className="rounded-full border border-[#262626] bg-[#171717] px-3.5 py-[7px] text-[12.5px] font-semibold text-[#a5a5a5]">
                          Ends{' '}
                          <b className="font-mono font-bold text-[#f4f4f4]">
                            {toDate(featuredCampaign.endDate)
                              ? toDate(featuredCampaign.endDate)!.toLocaleDateString('en-US', {
                                  month: 'short',
                                  day: 'numeric',
                                })
                              : '—'}
                          </b>
                        </span>
                      </div>
                      {/* 3-step tracker — Post → Verify → Earn. Apply is a
                          separate button below; the specimen screenshot's
                          4-step version (Apply as step 1) is stale. */}
                      <div className="mt-[22px] mb-1.5 flex items-start">
                        {[
                          { n: 1, name: 'Post' },
                          { n: 2, name: 'Verify' },
                          { n: 3, name: 'Earn' },
                        ].map((step, i) => (
                          <div key={step.n} className="flex items-start flex-1 last:flex-none">
                            <div className="w-[74px] shrink-0 text-center">
                              <span
                                className={`mx-auto w-[30px] h-[30px] rounded-full border-[1.5px] flex items-center justify-center font-mono text-[11px] font-bold ${
                                  trackerDone(step.n)
                                    ? 'bg-[#F5B82E] border-[#F5B82E] text-[#1a1200]'
                                    : trackerNow(step.n)
                                    ? 'border-[#F5B82E] text-[#F5B82E]'
                                    : 'border-[#2b2b2b] text-[#a5a5a5]'
                                }`}
                              >
                                {trackerDone(step.n) ? <Check className="w-4 h-4" /> : step.n}
                              </span>
                              <span
                                className={`block mt-2 font-mono text-[10px] tracking-[0.16em] uppercase ${
                                  trackerDone(step.n) || trackerNow(step.n)
                                    ? 'text-[#f4f4f4]'
                                    : 'text-[#a5a5a5]'
                                }`}
                              >
                                {step.name}
                              </span>
                            </div>
                            {i < 2 && (
                              <div
                                aria-hidden="true"
                                className={`flex-1 h-[1.5px] mt-[15px] ${
                                  trackerDone(step.n + 1) || trackerNow(step.n + 1)
                                    ? 'bg-[#F5B82E]'
                                    : 'bg-[#2b2b2b]'
                                }`}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                      <div className="mt-[18px] flex flex-wrap items-center gap-3.5">
                        {featuredApp?.status === 'approved' ? (
                          <span className="inline-flex items-center gap-2 rounded-full bg-[#5fe08a]/10 border border-[#5fe08a]/40 text-[#5fe08a] text-sm font-bold px-7 py-2.5 min-h-[44px]">
                            <Check className="w-4 h-4" />
                            Applied — you&apos;re in
                          </span>
                        ) : featuredApp?.status === 'pending' ? (
                          <span className="inline-flex items-center gap-2 rounded-full bg-[#F5B82E]/10 border border-[#F5B82E]/40 text-[#F5B82E] text-sm font-bold px-7 py-2.5 min-h-[44px]">
                            <Lock className="w-4 h-4" />
                            Locked — under review
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setTab('programs')}
                            className="rounded-full bg-[#F5B82E] text-[#1a1200] text-sm font-bold px-7 py-2.5 min-h-[44px] hover:opacity-90"
                          >
                            Apply now
                          </button>
                        )}
                        <span className="text-[13px] text-[#a5a5a5]">
                          <b className="font-mono font-bold text-[#F5B82E]">
                            {Math.max(
                              0,
                              featuredCampaign.maxSlots - featuredCampaign.filledSlots,
                            )}{' '}
                            of {featuredCampaign.maxSlots}
                          </b>{' '}
                          slots open
                        </span>
                      </div>
                      <p className="mt-5 rounded-2xl border border-dashed border-[#262626] px-4 py-3.5 text-[13.5px] text-[#a5a5a5]">
                        More campaigns are matched to you after verification.
                      </p>
                    </>
                  ) : (
                    <div className="text-center py-8">
                      <img
                        src="/src/assets/images/akatsuki-cloud.webp"
                        alt=""
                        aria-hidden="true"
                        className="w-[88px] h-[58px] object-contain mx-auto opacity-40"
                      />
                      <h3 className="font-display text-[17px] font-bold text-[#f4f4f4] mt-4">
                        No live campaigns yet
                      </h3>
                      <p className="text-[13.5px] text-[#a5a5a5] mt-1.5 max-w-[30ch] mx-auto">
                        New reward pools appear here as soon as they go live.
                      </p>
                      <button
                        type="button"
                        onClick={() => setTab('programs')}
                        className="mt-5 rounded-full bg-[#F5B82E] text-[#1a1200] text-sm font-bold px-7 py-2.5 min-h-[44px] hover:opacity-90"
                      >
                        Explore programs
                      </button>
                    </div>
                  )}
                </section>

                <section
                  aria-label="Recent rewards"
                  className="rounded-[26px] border border-[#262626] bg-[#121212] p-[22px] sm:p-[26px_28px]"
                >
                  <div className="flex items-center justify-between mb-[18px]">
                    <h2 className="cd-label !text-[11px] text-[#F5B82E]">Recent rewards</h2>
                    <button
                      type="button"
                      onClick={() => setTab('rewards')}
                      className="font-mono text-[11px] tracking-[0.14em] uppercase text-[#a5a5a5] hover:text-[#f4f4f4]"
                    >
                      USDC
                    </button>
                  </div>
                  {activityRows.length === 0 ? (
                    <div className="text-center py-8">
                      <img
                        src="/src/assets/images/akatsuki-cloud.webp"
                        alt=""
                        aria-hidden="true"
                        className="w-[170px] h-[111px] object-contain mx-auto opacity-[0.07]"
                      />
                      <h3 className="font-display text-[17px] font-bold text-[#f4f4f4] mt-4">
                        No rewards yet
                      </h3>
                      <p className="text-[13.5px] text-[#a5a5a5] mt-1.5 max-w-[30ch] mx-auto">
                        Rewards from your campaigns will show up here.
                      </p>
                    </div>
                  ) : (
                    <ul>
                      {activityRows.map((row) => (
                        <li
                          key={row.key}
                          className="flex items-center gap-3.5 py-[13px] border-b border-[#262626] last:border-b-0"
                        >
                          <span className="w-[42px] h-[42px] rounded-xl border border-[#262626] bg-[#171717] flex items-center justify-center shrink-0">
                            {row.kind === 'reward' ? (
                              <Award className="w-[19px] h-[19px] text-[#F5B82E]" />
                            ) : (
                              <ArrowUpRight className="w-[19px] h-[19px] text-[#F5B82E]" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[14.5px] font-semibold text-[#f4f4f4] truncate">
                              {row.title}
                            </span>
                            <span className="block font-mono text-[12.5px] text-[#a5a5a5] mt-0.5">
                              {row.date}
                            </span>
                          </span>
                          <span className="text-right shrink-0">
                            <span className="block font-mono text-[14.5px] font-bold text-[#f4f4f4]">
                              {row.sign}
                              {row.amount.toLocaleString(undefined, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                            <span
                              className={`inline-block mt-1 font-mono text-[10px] font-bold tracking-[0.14em] uppercase px-2.5 py-[3px] rounded-full border ${
                                row.status === 'paid'
                                  ? 'border-[#5fe08a]/40 bg-[#5fe08a]/10 text-[#5fe08a]'
                                  : row.status === 'pending' || row.status === 'approved'
                                  ? 'border-[#F5B82E]/40 bg-[#F5B82E]/10 text-[#F5B82E]'
                                  : 'border-[#262626] text-[#a5a5a5]'
                              }`}
                            >
                              {row.status === 'sent'
                                ? 'Sent'
                                : row.status === 'paid'
                                ? 'Paid'
                                : row.status === 'pending'
                                ? 'Pending'
                                : row.status === 'approved'
                                ? 'Approved'
                                : row.status}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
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

      {/* Mobile bottom navigation — floating pill bar. Fixed at the
          bottom, mobile only (lg:hidden); desktop uses the pill dock.
          The ACTIVE menu expands into a labelled gold pill; the others
          are icons. In LIGHT mode the active pill is black bg / white
          text with a 6px gold dot (specimen). Tapping a menu switches
          to that section's default tab. z-40 sits below modals (z-50). */}
      <nav
        aria-label="Creator dashboard navigation"
        className="lg:hidden fixed bottom-3 inset-x-3 z-40"
      >
        <div className="mx-auto max-w-md rounded-full bg-[#121212] border border-[#262626] cd-dock-shadow px-2 py-1.5 flex items-center justify-between">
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
                className={`relative flex items-center gap-2 rounded-full transition-colors min-h-[46px] ${
                  active
                    ? 'bg-[#F5B82E] text-[#1a1200] px-4 py-2.5 [html.light_&]:bg-[#0B0B0B] [html.light_&]:text-white'
                    : 'text-[#a5a5a5] hover:text-[#f4f4f4] px-3 py-2.5'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                {active && (
                  <>
                    <span className="text-xs font-semibold whitespace-nowrap">
                      {item.label}
                    </span>
                    <span
                      aria-hidden="true"
                      className="hidden [html.light_&]:block w-[6px] h-[6px] rounded-full bg-[#F5B82E] shrink-0"
                    />
                  </>
                )}
                {item.id === 'campaigns' && pendingApplications.length > 0 && (
                  <span
                    className={`absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums ${
                      active
                        ? 'bg-[#1a1200] text-[#F5B82E] [html.light_&]:bg-white [html.light_&]:text-[#9A6400]'
                        : 'bg-[#F5B82E] text-[#1a1200]'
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

      {/* Receive USDC — payout wallet address + REAL QR. Desktop: centred
          modal (420px). Mobile: bottom sheet with a grab handle. */}
      {receiveOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-black/80 backdrop-blur-sm lg:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Receive USDC"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReceiveOpen(false);
          }}
        >
          <div className="w-full max-w-[420px] max-h-[88vh] overflow-y-auto rounded-t-[30px] lg:rounded-[26px] bg-[#121212] border border-[#262626] p-[22px] sm:p-7 shadow-2xl">
            <div aria-hidden="true" className="lg:hidden w-[42px] h-[5px] rounded-full bg-[#2b2b2b] mx-auto mb-[18px]" />
            <p className="cd-label text-[#F5B82E]">Receive</p>
            <h3 className="font-display text-[22px] font-bold text-[#f4f4f4] mt-1.5">
              Your USDC address
            </h3>
            <p className="text-sm text-[#a5a5a5] mt-1">
              Share this address or QR to receive USDC payouts.
            </p>
            {walletAddress ? (
              <>
                <div className="mt-4 flex justify-center">
                  <WalletQR address={walletAddress} size={188} />
                </div>
                <div className="mt-4 rounded-[14px] border border-[#262626] bg-[#171717] px-[15px] py-[13px]">
                  <code className="font-mono text-[12.5px] text-[#f4f4f4] break-all">
                    {walletAddress}
                  </code>
                </div>
                <div className="mt-[22px] flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setReceiveOpen(false)}
                    className="flex-1 rounded-full bg-[#171717] border border-[#262626] text-[#f4f4f4] text-sm font-bold min-h-[46px]"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyWallet()}
                    className="flex-1 rounded-full bg-[#F5B82E] text-[#1a1200] text-sm font-bold min-h-[46px] inline-flex items-center justify-center gap-1.5"
                  >
                    {copiedWallet ? (
                      <>
                        <Check className="w-4 h-4" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" /> Copy address
                      </>
                    )}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-[#a5a5a5] mt-4">
                  No payout wallet saved yet. Add the USDC wallet address where
                  your rewards should be sent.
                </p>
                <div className="mt-4">
                  <label
                    htmlFor="receive-wallet-input"
                    className="cd-label block mb-2 text-[#a5a5a5]"
                  >
                    USDC payout wallet address
                  </label>
                  <input
                    id="receive-wallet-input"
                    type="text"
                    value={receiveInput}
                    onChange={(e) => {
                      setReceiveInput(e.target.value);
                      if (receiveError) setReceiveError('');
                    }}
                    placeholder="0x…"
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full rounded-[14px] border border-[#262626] bg-[#171717] px-[15px] py-[13px] font-mono text-[15px] text-[#f4f4f4] placeholder:text-[#a5a5a5] min-h-[48px] focus:outline-none focus:ring-2 focus:ring-[#F5B82E]"
                  />
                  {receiveError && (
                    <p className="text-[13px] text-[#ff8a7a] mt-2">{receiveError}</p>
                  )}
                  <p className="text-xs text-[#a5a5a5] mt-2">
                    EVM (0x…) or Solana address. Letters and numbers only.
                  </p>
                </div>
                <div className="mt-[22px] flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setReceiveOpen(false)}
                    className="flex-1 rounded-full bg-[#171717] border border-[#262626] text-[#f4f4f4] text-sm font-bold min-h-[46px]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveWallet()}
                    disabled={receiveBusy}
                    className="flex-1 rounded-full bg-[#F5B82E] text-[#1a1200] text-sm font-bold min-h-[46px] disabled:opacity-50"
                  >
                    {receiveBusy ? 'Saving…' : 'Save wallet'}
                  </button>
                </div>
              </>
            )}
            {walletAddress && (
              <button
                type="button"
                onClick={() => setReceiveInput(walletAddress)}
                className="mt-4 w-full text-center text-[13.5px] font-semibold text-[#F5B82E] hover:opacity-80"
              >
                Change payout wallet address
              </button>
            )}
          </div>
        </div>
      )}

      {/* Send / Withdraw USDC — 2-step payout request. Step 1: amount +
          destination (validated inline). Step 2: review, then Done creates
          the real payout request for admin review. Desktop: centred modal.
          Mobile: bottom sheet with a grab handle. */}
      {sendOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-black/80 backdrop-blur-sm lg:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Send USDC"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSendOpen(false);
          }}
        >
          <div className="w-full max-w-[420px] max-h-[88vh] overflow-y-auto rounded-t-[30px] lg:rounded-[26px] bg-[#121212] border border-[#262626] p-[22px] sm:p-7 shadow-2xl">
            <div aria-hidden="true" className="lg:hidden w-[42px] h-[5px] rounded-full bg-[#2b2b2b] mx-auto mb-[18px]" />
            <p className="cd-label text-[#F5B82E]">Send · Withdraw USDC</p>
            <h3 className="font-display text-[22px] font-bold text-[#f4f4f4] mt-1.5">
              {sendStep === 1 ? 'Withdraw to wallet' : 'Check the details'}
            </h3>
            <p className="text-sm text-[#a5a5a5] mt-1">
              {sendStep === 1
                ? 'Request a withdrawal of your available rewards. An admin reviews and pays it out.'
                : 'Review the withdrawal before it is sent for admin approval.'}
            </p>
            {sendStep === 1 ? (
              <>
                <div className="mt-4 space-y-4">
                  <div>
                    <label
                      htmlFor="send-amount-input"
                      className="cd-label block mb-2 text-[#a5a5a5]"
                    >
                      Amount · Balance{' '}
                      {pendingRewards.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{' '}
                      USDC
                    </label>
                    <input
                      id="send-amount-input"
                      type="number"
                      min={0}
                      max={pendingRewards}
                      step="any"
                      value={sendAmount}
                      onChange={(e) => {
                        setSendAmount(e.target.value);
                        if (sendErrors.amount) setSendErrors((p) => ({ ...p, amount: undefined }));
                      }}
                      placeholder="0.00"
                      inputMode="decimal"
                      className="w-full rounded-[14px] border border-[#262626] bg-[#171717] px-[15px] py-[13px] font-mono text-[15px] text-[#f4f4f4] placeholder:text-[#a5a5a5] min-h-[52px] focus:outline-none focus:ring-2 focus:ring-[#F5B82E]"
                    />
                    {sendErrors.amount && (
                      <p className="text-[13px] text-[#ff8a7a] mt-2">{sendErrors.amount}</p>
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor="send-dest-input"
                      className="cd-label block mb-2 text-[#a5a5a5]"
                    >
                      Destination wallet
                    </label>
                    <input
                      id="send-dest-input"
                      type="text"
                      value={sendDest}
                      onChange={(e) => {
                        setSendDest(e.target.value);
                        if (sendErrors.dest) setSendErrors((p) => ({ ...p, dest: undefined }));
                      }}
                      placeholder="0x…"
                      autoComplete="off"
                      spellCheck={false}
                      className="w-full rounded-[14px] border border-[#262626] bg-[#171717] px-[15px] py-[13px] font-mono text-[15px] text-[#f4f4f4] placeholder:text-[#a5a5a5] min-h-[52px] focus:outline-none focus:ring-2 focus:ring-[#F5B82E]"
                    />
                    {sendErrors.dest && (
                      <p className="text-[13px] text-[#ff8a7a] mt-2">{sendErrors.dest}</p>
                    )}
                  </div>
                </div>
                <div className="mt-[22px] flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSendOpen(false)}
                    className="flex-1 rounded-full bg-[#171717] border border-[#262626] text-[#f4f4f4] text-sm font-bold min-h-[46px]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSendNext}
                    className="flex-1 rounded-full bg-[#F5B82E] text-[#1a1200] text-sm font-bold min-h-[46px]"
                  >
                    Continue
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="mt-4">
                  <div className="flex items-center justify-between py-[11px] border-b border-[#262626] text-sm">
                    <span className="text-[#a5a5a5]">Amount</span>
                    <span className="font-mono font-bold text-[#f4f4f4]">
                      {Number(sendAmount || 0).toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{' '}
                      USDC
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-[11px] border-b border-[#262626] text-sm">
                    <span className="text-[#a5a5a5] shrink-0">To</span>
                    <span className="font-mono text-[#f4f4f4] truncate" title={sendDest}>
                      {truncateWallet(sendDest)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-[11px] border-b border-[#262626] text-sm">
                    <span className="text-[#a5a5a5]">Network fee</span>
                    <span className="font-semibold text-[#f4f4f4]">
                      Covered by AkatsukiLabs
                    </span>
                  </div>
                </div>
                <p className="text-[13px] text-[#a5a5a5] mt-4">
                  An admin reviews this withdrawal before it is paid to your
                  wallet. You can track it under Rewards → Withdrawal Requests.
                </p>
                <div className="mt-[22px] flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSendStep(1)}
                    className="flex-1 rounded-full bg-[#171717] border border-[#262626] text-[#f4f4f4] text-sm font-bold min-h-[46px]"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendConfirm()}
                    disabled={sendBusy}
                    className="flex-1 rounded-full bg-[#F5B82E] text-[#1a1200] text-sm font-bold min-h-[46px] disabled:opacity-50"
                  >
                    {sendBusy ? 'Requesting…' : 'Done'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}

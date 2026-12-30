import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { useExportWallet, useLinkAccount, useSendTransaction, useWallets } from '@privy-io/react-auth';
import {
  ArrowDownToLine,
  ArrowUpRight,
  Award,
  Bell,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Heart,
  LayoutDashboard,
  LogOut,
  QrCode,
  Search,
  ShieldAlert,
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
  CampaignTask,
  CreatorProfile,
  PayoutRequest,
  Reward,
  Submission,
} from '../types/builders';
import { useAuth } from '../context/AuthContext';
import {
  applyToCampaign,
  createCampaignSubmission,
  fetchCampaignEligibility,
  fetchCampaignTasks,
  fetchCreatorCampaignApplications,
  fetchCreatorCampaigns,
  fetchCreatorPayoutRequests,
  fetchCreatorRewards,
  fetchCreatorSubmissions,
  fetchPublicProfiles,
  markNotificationRead,
  resubmitCampaignSubmission,
  submitCreatorApplication,
  updateOwnCreatorProfile,
  withdrawCampaignApplication,
} from '../services/firestoreService';
import {
  creatorApplicationSchema,
  formatAccountAge,
  formatNumberCompact,
  formatRelativeTime,
  profileEditSchema,
  submissionSchema,
  walletAddressSchema,
} from '../lib/validation';
import {
  followerGrowth,
  followerSparkline30d,
  getCampaignPosts,
  getCreator,
  getCreators,
  getCreatorSnapshots,
  getManualCreatorMetric,
  isFreshManualMetrics,
  postsInLast7Days,
  type CampaignPost,
  type CreatorDoc,
  type CreatorSnapshot,
  type FollowerGrowth,
  type ManualCreatorMetrics,
} from '../lib/creatorData';
import { unavatarUrl } from '../lib/xAvatar';
import type { CampaignEligibilityResult } from '../lib/campaignEligibility';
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
import { UnderReviewGate } from '../components/dashboard/ReviewCountdownGate';
import { FullPageLoader } from '../components/ui/FullPageLoader';
import { findEmbeddedWallet, isPrivyXUser, PRIVY_X_ENABLED } from '../lib/privy';

type CreatorTab =
  | 'overview'
  | 'verification'
  | 'profile'
  | 'programs'
  | 'applications'
  | 'campaigns'
  | 'submissions'
  | 'rewards'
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
type DashSection = 'dashboard' | 'campaigns' | 'rewards' | 'profile';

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

/** USDC decimal string -> raw base units (6 decimals), exact via BigInt. */
function usdcToRaw(amountStr: string): bigint | null {
  const s = amountStr.trim();
  if (!/^\d+(\.\d{1,6})?$/.test(s)) return null;
  const [whole = '0', frac = ''] = s.split('.');
  return BigInt(whole || '0') * 1000000n + BigInt((frac + '000000').slice(0, 6) || '0');
}

/** Raw wei -> readable ETH string. Adaptive decimals (up to 12) so a
 * tiny gas fee never truncates to "0" — e.g. 4200000000 wei shows
 * "0.0000042", not "0". A positive amount below 1e-12 ETH shows as
 * "<0.000000000001" rather than 0. */
function formatEth(wei: bigint): string {
  if (wei === 0n) return '0';
  const whole = wei / 1000000000000000000n;
  const frac = wei % 1000000000000000000n;
  const fracStr = frac.toString().padStart(18, '0').slice(0, 12).replace(/0+$/, '');
  if (!fracStr && whole === 0n) return '<0.000000000001';
  return fracStr ? `${whole.toString()}.${fracStr}` : whole.toString();
}

/** ETH decimal string -> wei (18 decimals), exact via BigInt, never float. */
function ethToWei(amountStr: string): bigint | null {
  const s = amountStr.trim();
  if (!/^\d+(\.\d{1,18})?$/.test(s)) return null;
  const [whole = '0', frac = ''] = s.split('.');
  return BigInt(whole || '0') * 1000000000000000000n + BigInt((frac + '000000000000000000').slice(0, 18) || '0');
}

/** USD value of a wei amount at a live ETH price. "< $0.01" under a cent. */
function formatFeeUsd(wei: bigint, ethPriceUsd: number | null): string | null {
  if (ethPriceUsd === null || !(ethPriceUsd > 0)) return null;
  const usd = (Number(wei) / 1e18) * ethPriceUsd;
  if (usd > 0 && usd < 0.01) return '< $0.01';
  return `$${usd.toFixed(usd < 1 ? 4 : 2)}`;
}

/** Official-style token icons as inline SVG (no external hotlink):
 * USDC blue circle with white $, ETH diamond, plus a small Base badge. */
function TokenIcon({ token, size = 28, baseBadge = false }: { token: 'USDC' | 'ETH'; size?: number; baseBadge?: boolean }) {
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      {token === 'USDC' ? (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
          <circle cx="16" cy="16" r="16" fill="#2775CA" />
          <text x="16" y="22.5" textAnchor="middle" fontSize="17" fontWeight="700" fill="#fff" fontFamily="Arial, sans-serif">$</text>
        </svg>
      ) : (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
          <circle cx="16" cy="16" r="16" fill="#627EEA" />
          <polygon points="16,5 16,13.2 23,16.6" fill="#C0CBF6" />
          <polygon points="16,5 9,16.6 16,13.2" fill="#fff" />
          <polygon points="16,19.4 23,17.8 16,27" fill="#C0CBF6" />
          <polygon points="16,19.4 9,17.8 16,27" fill="#fff" />
        </svg>
      )}
      {baseBadge && (
        <span className="absolute -bottom-0.5 -right-0.5 flex items-center justify-center rounded-full bg-[#0052FF] ring-2 ring-[#1c1c1c]" style={{ width: Math.max(12, size * 0.42), height: Math.max(12, size * 0.42) }} aria-hidden="true">
          <span className="block bg-white rounded-[1px]" style={{ width: '55%', height: '18%' }} />
        </span>
      )}
    </span>
  );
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
 * "My Wallet" — the creator's auto-created Privy embedded wallet.
 *
 * Only rendered for approved creators: the dashboard body itself only
 * renders after approval, and this card lives in the Profile tab under
 * the profile form (which only exists once the profile does). Pending
 * creators never see it.
 *
 * Shows the wallet address + a real scannable QR, and a "Show recovery
 * phrase" button that opens Privy's secure export modal — the phrase /
 * private key is shown by Privy in an iframe on a separate domain, so
 * our app never sees, stores, renders, or logs it. The passphrase is
 * never written to Firestore. When there is no embedded wallet (e.g.
 * the creator signed in with Google), the card falls back to the payout
 * address from the profile, with no export button.
 */
function MyWalletCard({
  profileWalletAddress,
  balanceLabel,
  ethBalanceLabel,
}: {
  profileWalletAddress: string;
  balanceLabel: string;
  ethBalanceLabel: string;
}) {
  const { wallets, ready } = useWallets();
  const { exportWallet } = useExportWallet();
  const { showToast } = useToast();
  const [exportBusy, setExportBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const embedded = findEmbeddedWallet(wallets);
  const address = embedded?.address || profileWalletAddress || '';

  const handleCopy = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast({ type: 'error', title: 'Could not copy address' });
    }
  };

  const handleExport = async () => {
    if (!embedded) return;
    setExportBusy(true);
    try {
      // Opens Privy's secure export modal (private key / seed phrase).
      // Resolves when the creator exits the modal.
      await exportWallet({ address: embedded.address });
    } catch {
      showToast({
        type: 'error',
        title: 'Could not open wallet export',
        description: 'Make sure you are signed in with X and try again.',
      });
    } finally {
      setExportBusy(false);
    }
  };

  return (
    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-lg font-semibold text-white">My Wallet</h3>
        {embedded && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 dark:bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-amber-500 dark:text-white">
            <Wallet className="w-3 h-3" />
            Auto-created with your X account
          </span>
        )}
      </div>

      {!ready ? (
        <p className="text-sm text-zinc-400">Loading your wallet…</p>
      ) : !address ? (
        <p className="text-sm text-zinc-400">
          No wallet yet. Connect X to get a wallet created automatically for you.
        </p>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row gap-5">
            <WalletQR address={address} size={148} />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-xs font-mono uppercase tracking-[0.2em] text-zinc-400">
                Wallet address
              </p>
              <p className="font-mono text-sm text-white break-all">{address}</p>
              <div>
                <Button type="button" size="sm" variant="secondary" onClick={handleCopy}>
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copied ? 'Copied' : 'Copy address'}</span>
                </Button>
              </div>
              <p className="text-xs leading-relaxed text-zinc-400">
                {embedded
                  ? 'This wallet was created automatically when you connected X. Your USDC rewards are paid to this address.'
                  : 'This is the payout address you set. Your recovery phrase lives in the wallet app where you created this address — AkatsukiLabs does not hold it.'}
              </p>
            </div>
          </div>

          {/* Live on-chain wallet balance (Base USDC). Separate from
              "Total Balance" (campaign earnings) — this is the money
              actually sitting in the wallet, including direct deposits. */}
          <div className="flex items-baseline justify-between gap-3 border-t border-white/[0.06] pt-4">
            <div>
              <p className="text-xs font-mono uppercase tracking-[0.2em] text-zinc-400">
                Wallet Balance
              </p>
              <p className="text-xs text-zinc-500 mt-1">USDC on Base · live on-chain</p>
            </div>
            <p className="font-display text-lg font-semibold text-white tabular-nums whitespace-nowrap">
              {balanceLabel}
            </p>
          </div>

          {/* Live Base ETH balance — the gas money for payouts. */}
          <div className="flex items-baseline justify-between gap-3 border-t border-white/[0.06] pt-4">
            <div>
              <p className="text-xs font-mono uppercase tracking-[0.2em] text-zinc-400">
                Base ETH
              </p>
              <p className="text-xs text-zinc-500 mt-1">Gas fee balance · live on-chain</p>
            </div>
            <p className="font-display text-lg font-semibold text-white tabular-nums whitespace-nowrap">
              {ethBalanceLabel}
            </p>
          </div>

          {address && (
            <div className="space-y-3 border-t border-white/[0.06] pt-5">
              {embedded ? (
                <Button type="button" onClick={handleExport} disabled={exportBusy}>
                  <ShieldAlert className="w-4 h-4" />
                  <span>{exportBusy ? 'Opening…' : 'Show recovery phrase / private key'}</span>
                </Button>
              ) : (
                <>
                  <p className="text-xs leading-relaxed text-zinc-400">
                    Your recovery phrase / private key is held by your X wallet.
                    Connect X first, then the reveal button will appear here.
                  </p>
                  <PrivyXButton label="Connect X to reveal recovery phrase" />
                </>
              )}
              <p className="flex items-start gap-2 text-xs leading-relaxed text-amber-300 dark:text-white">
                <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>
                  Keep this safe — anyone with this phrase can access your wallet. Never share it
                  with anyone, not even AkatsukiLabs support.
                </span>
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * Gold sparkline (SVG polyline) from a series of numbers. Used in the
 * Your X Profile cards. Returns null when there is no usable series.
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
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-[#F5B82E] dark:text-white"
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
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={dasharray}
        strokeDashoffset={offset}
        style={{ transition: 'stroke-dashoffset 1s ease' }}
        className="text-[#F5B82E] dark:text-white"
      />
      <text
        x="100"
        y="86"
        textAnchor="middle"
        fill="currentColor"
        fontSize="25"
        fontWeight="700"
        fontFamily="'Outfit', sans-serif"
        className="text-[#F5B82E] dark:text-white"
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
        fontFamily="'Inter', sans-serif"
      >
        CAMPAIGN PROGRESS
      </text>
    </svg>
  );
}

interface CreatorDashboardProps {
  onNavigate: (route: AppRoute) => void;
  onSelectCampaign: (camp: Campaign) => void;
  onApplicationSubmitted?: () => void;
}

export function CreatorDashboard({
  onNavigate,
  onSelectCampaign,
  onApplicationSubmitted,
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
    privyLink,
    isLoading: authLoading,
  } = useAuth();
  const { showToast } = useToast();

  // Privy embedded wallet (auto-created on X connect). The overview
  // balance card falls back to it when the profile has no saved
  // address yet — the Firestore save is async and may still be
  // pending — exactly like MyWalletCard does below.
  const { wallets } = useWallets();
  const { exportWallet } = useExportWallet();
  // Account linking (X mandatory, Google optional — 2026-12-28).
  // Hook stays with the others, before every early return (#310).
  const { linkGoogle, linkTwitter } = useLinkAccount();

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
  const [activeCampaigns, setActiveCampaigns] = useState<Campaign[]>([]);
  // Server-computed eligibility per campaign (selected list stays
  // private; the API returns only {eligible, reason} for this creator).
  const [campaignEligibility, setCampaignEligibility] = useState<
    Record<string, CampaignEligibilityResult>
  >({});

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

  // X profile data from the new model (creators collection + daily
  // snapshots + the creator's own tracked campaign posts). Missing
  // data shows "—", never an invented number.
  const [myCreator, setMyCreator] = useState<CreatorDoc | null>(null);
  const [creatorDocsByUid, setCreatorDocsByUid] = useState<Record<string, CreatorDoc>>({});
  const [myManualMetrics, setMyManualMetrics] =
    useState<ManualCreatorMetrics | null>(null);
  const [mySnapshots, setMySnapshots] = useState<CreatorSnapshot[]>([]);
  const [myCampaignPosts, setMyCampaignPosts] = useState<CampaignPost[]>([]);
  const [postUrl, setPostUrl] = useState('');
  const [postCampaignId, setPostCampaignId] = useState('');
  const [postBusy, setPostBusy] = useState(false);
  const [postError, setPostError] = useState('');
  // Campaign tasks for approved campaigns (private briefs).
  const [campaignTasks, setCampaignTasks] = useState<CampaignTask[]>([]);
  const [taskPostUrls, setTaskPostUrls] = useState<Record<string, string>>({});
  const [taskBusyId, setTaskBusyId] = useState('');
  const [taskErrors, setTaskErrors] = useState<Record<string, string>>({});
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
  // Selected wallet token (Base only): drives the wallet card balance,
  // the Payout button label and the whole payout modal.
  const [selectedToken, setSelectedToken] = useState<'USDC' | 'ETH'>('USDC');
  const [walletMenuOpen, setWalletMenuOpen] = useState(false);
  const [tokenSheetOpen, setTokenSheetOpen] = useState(false);
  // Mobile-only: hide the balance amount behind the eye toggle.
  const [balanceHidden, setBalanceHidden] = useState(false);
  // Three-dot wallet options sheet (recovery phrase reveal + address).
  const [walletOptionsOpen, setWalletOptionsOpen] = useState(false);
  const [phraseExportBusy, setPhraseExportBusy] = useState(false);

  // Esc closes any open modal / sheet.
  useEffect(() => {
    if (!receiveOpen && !sendOpen && !walletOptionsOpen && !tokenSheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setReceiveOpen(false);
        setTokenSheetOpen(false);
        setSendOpen(false);
        setWalletOptionsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [receiveOpen, sendOpen, walletOptionsOpen, tokenSheetOpen]);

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
      const [apps, subs, rews, camps, pays] = await Promise.all([
        fetchCreatorCampaignApplications(firebaseUser.uid),
        fetchCreatorSubmissions(firebaseUser.uid),
        fetchCreatorRewards(firebaseUser.uid),
        fetchCreatorCampaigns(),
        fetchCreatorPayoutRequests(firebaseUser.uid),
      ]);
      setApplications(apps);
      // Tasks only for campaigns with an approved application; rules
      // enforce the same boundary server-side.
      const approvedIds = [
        ...new Set(
          apps.filter((a) => a.status === 'approved').map((a) => a.campaignId)
        ),
      ];
      const taskLists = await Promise.all(
        approvedIds.map((id) => fetchCampaignTasks(id).catch(() => []))
      );
      setCampaignTasks(taskLists.flat());
      setSubmissions(subs);
      setRewards(rews);
      setActiveCampaigns(camps);
      // Eligibility for Apply / Not eligible states (server-side).
      fetchCampaignEligibility(camps.map((c) => c.campaignId))
        .then(setCampaignEligibility)
        .catch(() => setCampaignEligibility({}));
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

  // The signed-in creator's X profile data (creators doc + daily
  // snapshots) and their own tracked campaign posts. Loads once; a
  // creator missing from the new collections simply shows "—".
  useEffect(() => {
    if (!firebaseUser?.uid) return;
    let mounted = true;
    (async () => {
      const [doc, allCreators, snaps, posts, manualMetrics] = await Promise.all([
        getCreator(firebaseUser.uid),
        getCreators(),
        getCreatorSnapshots(firebaseUser.uid, 32),
        getCampaignPosts({ creatorUid: firebaseUser.uid }),
        getManualCreatorMetric(firebaseUser.uid),
      ]);
      if (!mounted) return;
      const docsMap: Record<string, CreatorDoc> = {};
      for (const c of allCreators) docsMap[c.uid] = c;
      setCreatorDocsByUid(docsMap);
      setMyCreator(doc);
      setMyManualMetrics(manualMetrics);
      setMySnapshots(snaps);
      setMyCampaignPosts(posts);
    })();
    return () => {
      mounted = false;
    };
  }, [firebaseUser?.uid]);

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

  // Payout wallet address — derived from the profile / Privy embedded
  // wallet. Defined up here (before the early returns below) because
  // the balance hooks below must run unconditionally: Hooks placed
  // after an early return break the Rules of Hooks and crash the
  // dashboard with a minified React error when the gate state changes.
  const walletAddress =
    creatorProfile?.walletAddress || findEmbeddedWallet(wallets)?.address || '';

  // Live on-chain wallet balance (USDC on Base) for this creator's
  // payout wallet. Separate from "Total Balance" (campaign earnings
  // from Firestore) — this is the money actually sitting in the
  // wallet, including direct deposits. Loading or a failed fetch
  // shows "—" — never a fake 0, never an error banner. A real
  // fetched 0 shows as "0.00 USDC".
  //
  // The server route (/api/wallet-balance) is tried FIRST: it reads
  // via Alchemy (authenticated, reliable). The browser RPCs are only
  // a fallback if the server route fails.
  const [walletBalance, setWalletBalance] = useState<string | null>(null);
  const [walletBalanceFailed, setWalletBalanceFailed] = useState(false);
  const [walletBalanceLoading, setWalletBalanceLoading] = useState(false);

  useEffect(() => {
    if (!walletAddress) return;
    let cancelled = false;
    setWalletBalanceLoading(true);
    setWalletBalanceFailed(false);
    const rpcs = [
      'https://mainnet.base.org',
      'https://base.publicnode.com',
      'https://base.llamarpc.com',
      'https://1rpc.io/base',
      'https://base.drpc.org',
    ];
    const usdc = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
    const data =
      '0x70a08231' + walletAddress.slice(2).toLowerCase().padStart(64, '0');
    const formatUsdc = (raw: bigint): string => {
      const whole = raw / 1000000n;
      const frac = raw % 1000000n;
      let hundredths = Number((frac + 5000n) / 10000n);
      let w = whole;
      if (hundredths === 100) {
        hundredths = 0;
        w = whole + 1n;
      }
      return `${w.toString()}.${hundredths.toString().padStart(2, '0')}`;
    };
    const browserBalance = async (): Promise<string> => {
      for (const rpc of rpcs) {
        try {
          const res = await fetch(rpc, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              method: 'eth_call',
              params: [{ to: usdc, data }, 'latest'],
            }),
            signal: AbortSignal.timeout(12000),
          });
          if (!res.ok) continue;
          const body = (await res.json()) as { result?: unknown };
          const result = body.result;
          if (typeof result === 'string' && /^0x[0-9a-fA-F]{64}$/.test(result)) {
            return formatUsdc(BigInt(result));
          }
        } catch {
          // try the next RPC
        }
      }
      throw new Error('all browser RPCs failed');
    };
    const serverBalance = async (): Promise<string> => {
      const r = await fetch(
        `/api/wallet-balance?address=${encodeURIComponent(walletAddress)}`,
      );
      if (!r.ok) throw new Error('balance fetch failed');
      const data = (await r.json()) as { usdc?: unknown };
      if (typeof data?.usdc === 'string' && /^\d+\.\d{2}$/.test(data.usdc)) {
        return data.usdc;
      }
      throw new Error('bad server balance');
    };
    serverBalance()
      .catch(() => browserBalance())
      .then((value) => {
        if (!cancelled) setWalletBalance(value);
      })
      .catch(() => {
        if (!cancelled) setWalletBalanceFailed(true);
      })
      .finally(() => {
        if (!cancelled) setWalletBalanceLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [walletAddress]);

  const walletBalanceLabel =
    walletBalanceLoading || walletBalanceFailed || walletBalance === null
      ? '—'
      : `${walletBalance} USDC`;

  // Live Base ETH balance — the gas money. Shown on the Overview (next
  // to Paid/Pending) and in the My Wallet card, so the creator always
  // sees how much ETH they have for fees without opening Payout.
  const [ethBalance, setEthBalance] = useState<string | null>(null);
  const [ethBalanceWei, setEthBalanceWei] = useState<bigint | null>(null);
  const [ethBalanceLoading, setEthBalanceLoading] = useState(true);

  useEffect(() => {
    if (!walletAddress) {
      setEthBalance(null);
      setEthBalanceLoading(false);
      return;
    }
    let cancelled = false;
    setEthBalanceLoading(true);
    const rpcs = [
      'https://mainnet.base.org',
      'https://base.publicnode.com',
      'https://base.llamarpc.com',
      'https://1rpc.io/base',
      'https://base.drpc.org',
    ];
    (async () => {
      for (const rpc of rpcs) {
        try {
          const res = await fetch(rpc, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              method: 'eth_getBalance',
              params: [walletAddress, 'latest'],
            }),
            signal: AbortSignal.timeout(10000),
          });
          if (!res.ok) continue;
          const body = (await res.json()) as { result?: unknown };
          if (typeof body.result === 'string' && /^0x[0-9a-fA-F]+$/.test(body.result)) {
            if (!cancelled) { setEthBalanceWei(BigInt(body.result)); setEthBalance(formatEth(BigInt(body.result))); }
            return;
          }
        } catch {
          // try the next RPC
        }
      }
      // every RPC failed — leave the balance as null ('—')
    })().finally(() => {
      if (!cancelled) setEthBalanceLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [walletAddress]);

  const ethBalanceLabel =
    ethBalanceLoading || ethBalance === null ? '—' : `${ethBalance} ETH`;

  // Gas estimate for the Payout transfer — so the creator sees BEFORE
  // sending exactly how much Base ETH the transfer needs. Runs when
  // the review step (step 2) opens: estimates the USDC `transfer` gas
  // via a Base RPC, multiplies by the live gas price, and also reads
  // the wallet's ETH balance so we can warn when it cannot cover gas.
  // A 20% buffer is added to the estimate (actual gas varies slightly).
  const [gasFeeWei, setGasFeeWei] = useState<bigint | null>(null);
  const [gasLoading, setGasLoading] = useState(false);
  const [gasFailed, setGasFailed] = useState(false);
  const [ethPriceUsd, setEthPriceUsd] = useState<number | null>(null);
  const [priceFailed, setPriceFailed] = useState(false);
  // Embedded-wallet balances (the only wallet that can send).
  const [embeddedEthWei, setEmbeddedEthWei] = useState<bigint | null>(null);
  const [embeddedUsdcRaw, setEmbeddedUsdcRaw] = useState<bigint | null>(null);
  const embeddedAddress = findEmbeddedWallet(wallets)?.address || '';
  const savedWalletMismatch =
    Boolean(walletAddress) && Boolean(embeddedAddress) &&
    walletAddress.toLowerCase() !== embeddedAddress.toLowerCase();

  useEffect(() => {
    if (!sendOpen || !embeddedAddress) return;
    let cancelled = false;
    setGasLoading(true);
    setGasFailed(false);
    const rpcs = [
      'https://mainnet.base.org',
      'https://base.publicnode.com',
      'https://base.llamarpc.com',
      'https://1rpc.io/base',
      'https://base.drpc.org',
    ];
    const usdc = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
    const dest = /^0x[0-9a-fA-F]{40}$/.test(sendDest.trim()) ? sendDest.trim() : embeddedAddress;
    const isEth = selectedToken === 'ETH';
    const rawAmount = isEth ? (ethToWei(sendAmount) ?? 0n) : (usdcToRaw(sendAmount) ?? 0n);
    const data = isEth
      ? '0x'
      : '0xa9059cbb' + dest.slice(2).toLowerCase().padStart(64, '0') + rawAmount.toString(16).padStart(64, '0');
    const txParams = isEth
      ? { from: embeddedAddress, to: dest, value: '0x' + rawAmount.toString(16) }
      : { from: embeddedAddress, to: usdc, data };
    const rpcCall = async (method: string, params: unknown[]): Promise<string> => {
      for (const rpc of rpcs) {
        try {
          const res = await fetch(rpc, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
            signal: AbortSignal.timeout(10000),
          });
          if (!res.ok) continue;
          const body = (await res.json()) as { result?: unknown };
          if (typeof body.result === 'string' && /^0x[0-9a-fA-F]+$/.test(body.result)) return body.result;
        } catch { /* next RPC */ }
      }
      throw new Error('all RPCs failed');
    };
    (async () => {
      try {
        // L1 data fee via Base GasPriceOracle getL1Fee(bytes) 0x49948e0e,
        // fed the tx calldata bytes as an approximation of the unsigned tx.
        const payload = data.slice(2);
        const l1Data =
          '0x49948e0e' +
          (32).toString(16).padStart(64, '0') +
          (payload.length / 2).toString(16).padStart(64, '0') +
          payload.padEnd(Math.ceil(payload.length / 64) * 64 || 64, '0');
        const [gasHex, priceHex, balHex, usdcHex, l1Hex] = await Promise.all([
          rpcCall('eth_estimateGas', [txParams]).catch(() => isEth ? '0x5208' : '0x11170'),
          rpcCall('eth_gasPrice', []),
          rpcCall('eth_getBalance', [embeddedAddress, 'latest']),
          rpcCall('eth_call', [{ to: usdc, data: '0x70a08231' + embeddedAddress.slice(2).toLowerCase().padStart(64, '0') }, 'latest']),
          rpcCall('eth_call', [{ to: '0x420000000000000000000000000000000000000F', data: l1Data }, 'latest']).catch(() => '0x0'),
        ]);
        if (cancelled) return;
        const l2Fee = BigInt(gasHex) * BigInt(priceHex);
        const total = l2Fee + BigInt(l1Hex);
        setGasFeeWei((total * 120n) / 100n); // +20% safety buffer
        setEmbeddedEthWei(BigInt(balHex));
        setEmbeddedUsdcRaw(BigInt(usdcHex));
      } catch {
        if (!cancelled) { setGasFeeWei(null); setGasFailed(true); }
      } finally {
        if (!cancelled) setGasLoading(false);
      }
    })();
    // Live ETH price for USD fee display — never hardcoded.
    fetch('https://api.coinbase.com/v2/prices/ETH-USD/spot', { signal: AbortSignal.timeout(10000) })
      .then((r) => r.json())
      .then((j) => {
        const amt = Number(j?.data?.amount);
        if (!cancelled) {
          if (amt > 0) { setEthPriceUsd(amt); setPriceFailed(false); }
          else setPriceFailed(true);
        }
      })
      .catch(() => { if (!cancelled) setPriceFailed(true); });
    return () => { cancelled = true; };
  }, [sendOpen, sendStep, sendAmount, sendDest, selectedToken, embeddedAddress]);

  const gasFeeEth = gasFeeWei === null ? null : formatEth(gasFeeWei);
  const ethBalEth = embeddedEthWei === null ? null : formatEth(embeddedEthWei);
  const feeUsdLabel = gasFeeWei === null ? null : formatFeeUsd(gasFeeWei, ethPriceUsd);
  // Insufficient gas: USDC send needs fee in ETH; ETH send needs amount+fee.
  const sendAmountWei = selectedToken === 'ETH' ? ethToWei(sendAmount) : null;
  const gasInsufficient =
    gasFeeWei !== null && embeddedEthWei !== null &&
    (selectedToken === 'USDC'
      ? embeddedEthWei < gasFeeWei
      : sendAmountWei !== null && sendAmountWei > 0n && sendAmountWei + gasFeeWei > embeddedEthWei);

  // --- Payout modal UI labels (display only; sending logic unchanged) ---
  const sendAmountRaw = selectedToken === 'USDC' ? usdcToRaw(sendAmount) : null;
  const amountParsed = selectedToken === 'ETH' ? sendAmountWei : sendAmountRaw;
  const amountEmpty = amountParsed === null || amountParsed <= 0n;
  const insufficientBalance =
    !amountEmpty &&
    (selectedToken === 'ETH'
      ? embeddedEthWei !== null && sendAmountWei !== null && sendAmountWei > embeddedEthWei
      : embeddedUsdcRaw !== null && sendAmountRaw !== null && sendAmountRaw > embeddedUsdcRaw);
  const destValid = /^0x[0-9a-fA-F]{40}$/.test(sendDest.trim());
  const sendButtonLabel = amountEmpty
    ? 'Enter amount'
    : insufficientBalance
      ? 'Insufficient balance'
      : gasInsufficient
        ? 'Not enough ETH for gas'
        : !destValid
          ? 'Enter destination'
          : 'Review';
  const sendButtonDisabled =
    amountEmpty || insufficientBalance || gasInsufficient || !destValid || !embeddedAddress || savedWalletMismatch;
  const tokenBalanceLabel = (t: 'USDC' | 'ETH') =>
    t === 'USDC'
      ? embeddedUsdcRaw === null ? '—' : (Number(embeddedUsdcRaw) / 1e6).toFixed(2)
      : embeddedEthWei === null ? '—' : formatEth(embeddedEthWei);
  const tokenBalanceUsd = (t: 'USDC' | 'ETH') => {
    if (t === 'USDC') return embeddedUsdcRaw === null ? '—' : `$${(Number(embeddedUsdcRaw) / 1e6).toFixed(2)}`;
    if (embeddedEthWei === null || ethPriceUsd === null) return '—';
    return `$${((Number(embeddedEthWei) / 1e18) * ethPriceUsd).toFixed(2)}`;
  };
  const amountUsdLabel = (() => {
    if (amountEmpty) return '$0.00';
    if (selectedToken === 'USDC') return `$${(Number(sendAmountRaw) / 1e6).toFixed(2)}`;
    if (ethPriceUsd === null || sendAmountWei === null) return '—';
    const usd = (Number(sendAmountWei) / 1e18) * ethPriceUsd;
    return usd > 0 && usd < 0.01 ? '< $0.01' : `$${usd.toFixed(2)}`;
  })();
  const feeLineLabel = (() => {
    if (gasLoading) return 'Network: Base · Fee …';
    if (gasFailed || gasFeeWei === null) return 'Network: Base · Fee unavailable';
    if (ethPriceUsd === null) return 'Network: Base · Fee price unavailable';
    const usd = (Number(gasFeeWei) / 1e18) * ethPriceUsd;
    return `Network: Base · Fee ${usd < 0.01 ? '< $0.01' : `$${usd.toFixed(2)}`}`;
  })();

  // Privy: send a transaction from the creator's embedded wallet.
  // MUST live up here (before the early returns below) — a Hook placed
  // after a gate breaks the Rules of Hooks and crashes the dashboard
  // with minified React error #310 (this exact bug came back once
  // before when a hook was added after the gates).
  const { sendTransaction } = useSendTransaction();

  // While the account/profile/application records are still loading,
  // show the site loader — never flash the Join form at a verified
  // creator whose profile simply has not arrived yet.
  if (authLoading) {
    return <FullPageLoader />;
  }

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

  // Google-only sign-in: X is mandatory for creators, so the
  // dashboard/Join stay closed until X is connected to this account.
  if (privyLink.needsXLink && !isApprovedCreator) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20">
        <div className="rounded-xl bg-[#111115] border border-amber-400/30 p-8 space-y-5 text-center">
          <h1 className="font-display text-xl font-bold text-white">
            Connect your X account
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            You signed in with Google
            {privyLink.googleEmail ? ` (${privyLink.googleEmail})` : ''}. An X
            account is required for creators — connect X to open your
            dashboard. After that, either X or Google sign-in reaches this
            same account.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button onClick={() => linkTwitter()}>Connect X</Button>
            <Button variant="secondary" onClick={() => void logout()}>
              Sign Out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Strict Approval Gate: show the manual-review screen or onboarding
  // form until approved. AuthContext listens to the application doc in
  // realtime, so approval unlocks this dashboard without a refresh.
  if (!isApprovedCreator) {
    if (creatorApplication?.status === 'pending') {
      return (
        <UnderReviewGate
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
              Complete your creator onboarding dossier for manual review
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
                  Provide your Email, X handle, Telegram, Name, and Country for
                  manual verification.
                </p>
              </div>
              {creatorApplication && (
                <StatusLabel status={creatorApplication.status} />
              )}
            </div>

            {creatorApplication?.adminFeedback && (
              <div className="rounded-xl bg-[#14141A] border border-amber-400/30 dark:border-white/30 p-4 text-sm text-amber-200 dark:text-white">
                <p className="font-medium text-amber-300 dark:text-white">Reviewer Feedback</p>
                <p className="mt-1 text-xs leading-relaxed">
                  {creatorApplication.adminFeedback}
                </p>
              </div>
            )}

            <CreatorOnboardingForm
              onSubmitted={() => void refreshUserRecords()}
              onApplicationSubmitted={onApplicationSubmitted}
            />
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

  // This creator's X profile numbers (new model). Missing = null,
  // shown as "—", never invented. Growth needs snapshot history, so it
  // is null until the snapshots span enough days.
  const myFollowers = myCreator?.profile.followers ?? null;
  const myFollowing = myCreator?.profile.following ?? null;
  const myPostsCount = myCreator?.profile.postsCount ?? null;
  // 7-day figures use only the last ~9 days of snapshots: followerGrowth
  // takes the OLDEST snapshot at least `days` old, so feeding it the
  // full 32-day list would measure ~31 days of growth, not 7.
  const mySnaps7d = mySnapshots.slice(0, 9);
  const myGrowth7d: FollowerGrowth | null = followerGrowth(mySnaps7d, 7);
  const myGrowth30d: FollowerGrowth | null = followerGrowth(mySnapshots, 30);
  const myPosts7d = postsInLast7Days(mySnaps7d);
  const mySparkline30d = followerSparkline30d(mySnapshots);
  const myUpdatedLabel = formatRelativeTime(myCreator?.lastGoodAt);
  const myFreshManualMetrics = isFreshManualMetrics(myManualMetrics)
    ? myManualMetrics
    : null;
  const myManualUpdatedLabel = formatRelativeTime(myManualMetrics?.checkedAt);

  const currentSection = sectionForTab(tab);


  // Tracked campaign posts = the creator's own posts in campaignPosts
  // (submitted through the new API route, metrics from the mirror).
  const campaignPostsCount = myCampaignPosts.length;

  // Submit a campaign post URL for tracking. The server verifies the
  // post belongs to the connected X account; an author mismatch comes
  // back with its exact message, shown as-is.
  const handleCampaignPostSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPostError('');
    if (!postCampaignId || !postUrl.trim()) {
      setPostError('Choose a campaign and paste the X post URL.');
      return;
    }
    setPostBusy(true);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/submit-campaign-post', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ campaignId: postCampaignId, url: postUrl.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        post?: CampaignPost;
      };
      if (!res.ok) {
        setPostError(
          typeof data?.error === 'string' && data.error
            ? data.error
            : 'Could not submit this post. Please try again.',
        );
        return;
      }
      if (data.post) {
        setMyCampaignPosts((prev) => [data.post as CampaignPost, ...prev]);
      }
      setPostUrl('');
      showToast({ type: 'success', title: 'Campaign post submitted for tracking' });
    } catch {
      setPostError('Could not submit this post. Please try again.');
    } finally {
      setPostBusy(false);
    }
  };
  // Submit one X post for a campaign task. Server enforces approved
  // application, eligibility, task deadline, authorship, duplicate /
  // postsRequired limits and wallet-on-file; revision resubmits pass
  // the submissionId and update the same submission doc.
  const handleTaskSubmit = async (
    task: CampaignTask,
    revisionSub?: Submission,
    urlOverride?: string
  ) => {
    const url = (urlOverride ?? taskPostUrls[task.taskId] ?? '').trim();
    if (!url) {
      setTaskErrors((prev) => ({
        ...prev,
        [task.taskId]: 'Paste your X post link first.',
      }));
      return;
    }
    if (!creatorProfile?.walletAddress) {
      setTaskErrors((prev) => ({
        ...prev,
        [task.taskId]:
          'Add your USDC wallet address before submitting.',
      }));
      return;
    }
    setTaskBusyId(task.taskId);
    setTaskErrors((prev) => ({ ...prev, [task.taskId]: '' }));
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/submit-campaign-post', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          campaignId: task.campaignId,
          taskId: task.taskId,
          submissionId: revisionSub?.submissionId,
          url,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!res.ok) {
        setTaskErrors((prev) => ({
          ...prev,
          [task.taskId]:
            typeof data?.error === 'string' && data.error
              ? data.error
              : 'Could not submit this post. Please try again.',
        }));
        return;
      }
      setTaskPostUrls((prev) => ({ ...prev, [task.taskId]: '' }));
      showToast({ type: 'success', title: 'Task post submitted for review' });
      await loadDashboardData();
    } catch {
      setTaskErrors((prev) => ({
        ...prev,
        [task.taskId]: 'Could not submit this post. Please try again.',
      }));
    } finally {
      setTaskBusyId('');
    }
  };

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

  // ---- New-design derived values (all real data, missing → "—") ----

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
      // Country/niche are staff-controlled eligibility inputs and are
      // never sent from the creator profile edit.
      const { country: _country, ...profilePatch } = parsed.data;
      await updateOwnCreatorProfile(firebaseUser.uid, profilePatch);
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
      if (editingSub?.taskId) {
        const task = campaignTasks.find((t) => t.taskId === editingSub.taskId);
        if (!task) throw new Error('That campaign task was not found.');
        await handleTaskSubmit(
          task,
          editingSub.status === 'revision_requested' ? editingSub : undefined,
          parsed.data.postUrl
        );
        setEditingSub(null);
      } else if (editingSub) {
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

  // ---- Recovery phrase (three-dot wallet options) ----
  // The phrase itself is only ever shown inside Privy's secure export
  // modal (an iframe on a separate domain): it starts hidden there,
  // the creator clicks to reveal it, and can copy it from that window.
  // Our app never sees, renders, stores, or logs the phrase.
  const handleRevealPhrase = async () => {
    const embedded = findEmbeddedWallet(wallets);
    if (!embedded) return;
    setPhraseExportBusy(true);
    setWalletOptionsOpen(false);
    try {
      await exportWallet({ address: embedded.address });
    } catch {
      showToast({
        type: 'error',
        title: 'Could not open wallet export',
        description: 'Make sure you are signed in with X and try again.',
      });
    } finally {
      setPhraseExportBusy(false);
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

  // ---- Send / Withdraw (USDC payout) — 2 steps, DIRECT on-chain ----
  // Step 1: amount + destination. The destination starts EMPTY — the
  // creator types their payout address; nothing is pre-filled.
  // Step 2: review, then Done sends the USDC straight from the
  // creator's embedded wallet on Base — no admin, no pending request.
  // The creator needs a little Base ETH in the wallet for the gas fee.
  const openSend = () => {
    if (!walletAddress) {
      showToast({
        type: 'error',
        title: 'Add your payout wallet first',
        description: 'Set your wallet address in Receive before withdrawing.',
      });
      openReceive();
      return;
    }
    setSendAmount('');
    setSendDest('');
    setSendErrors({});
    setSendStep(1);
    setTokenSheetOpen(false);
    setSendOpen(true);
  };

  /** Step 1 validation — inline red errors; valid input advances to review.
   * The limit is the live on-chain wallet balance (not campaign earnings):
   * this is a direct wallet-to-wallet transfer. */
  const handleSendNext = () => {
    const errs: { amount?: string; dest?: string } = {};
    if (!embeddedAddress) {
      errs.amount = 'No embedded wallet found. Connect X to create your wallet before sending.';
    } else if (savedWalletMismatch) {
      errs.amount = 'Your saved payout address is different from your embedded wallet, so sending is disabled. Only the embedded wallet can send.';
    } else if (selectedToken === 'ETH') {
      const wei = ethToWei(sendAmount);
      if (wei === null || wei <= 0n) {
        errs.amount = 'Enter an amount greater than 0 ETH';
      } else if (embeddedEthWei !== null && wei > embeddedEthWei) {
        errs.amount = `Amount exceeds wallet balance (${formatEth(embeddedEthWei)} ETH)`;
      } else if (gasFeeWei !== null && embeddedEthWei !== null && wei + gasFeeWei > embeddedEthWei) {
        errs.amount = 'Amount leaves no ETH for the network fee. Lower the amount or use Max.';
      }
    } else {
      const rawAmount = usdcToRaw(sendAmount);
      const availableRaw = embeddedUsdcRaw ?? usdcToRaw(walletBalance ?? '0');
      if (rawAmount === null || rawAmount <= 0n) {
        errs.amount = 'Enter an amount greater than 0 USDC';
      } else if (availableRaw !== null && rawAmount > availableRaw) {
        errs.amount = `Amount exceeds wallet balance (${walletBalance ?? '0'} USDC)`;
      }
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
    if (Object.keys(errs).length > 0 || gasInsufficient) return;
    setSendStep(2);
  };

  const handleSendMax = () => {
    if (selectedToken === 'ETH') {
      if (embeddedEthWei === null || gasFeeWei === null) return;
      const max = embeddedEthWei - gasFeeWei;
      setSendAmount(max > 0n ? formatEth(max) : '0');
    } else if (embeddedUsdcRaw !== null) {
      const whole = embeddedUsdcRaw / 1000000n;
      const frac = (embeddedUsdcRaw % 1000000n).toString().padStart(6, '0').replace(/0+$/, '');
      setSendAmount(frac ? `${whole}.${frac}` : whole.toString());
    }
    setSendErrors((prev) => ({ ...prev, amount: undefined }));
  };

  const handlePasteDest = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setSendDest(text.trim());
        setSendErrors((prev) => ({ ...prev, dest: undefined }));
      }
    } catch {
      setSendErrors((prev) => ({ ...prev, dest: 'Paste not allowed here — long-press the field and tap Paste.' }));
    }
  };

  /** Step 2 Done — sends the USDC DIRECTLY on-chain from the creator's
   * embedded wallet (USDC `transfer` on Base). No admin, no pending
   * request: the user signs in Privy's prompt and the tx broadcasts.
   * Needs a little Base ETH in the wallet for gas. */
  const handleSendConfirm = async () => {
    const dest = sendDest.trim();
    const from = embeddedAddress;
    if (!from || !dest || savedWalletMismatch || gasInsufficient) return;
    setSendBusy(true);
    try {
      let hash: string;
      if (selectedToken === 'ETH') {
        const wei = ethToWei(sendAmount);
        if (wei === null || wei <= 0n) return;
        if (embeddedEthWei !== null && gasFeeWei !== null && wei + gasFeeWei > embeddedEthWei) {
          showToast({ type: 'error', title: 'Not enough ETH for amount + fee', description: 'Lower the amount so the network fee is covered.' });
          return;
        }
        ({ hash } = await sendTransaction(
          { to: dest as `0x${string}`, value: wei, chainId: 8453 },
          { address: from },
        ));
      } else {
        const rawAmount = usdcToRaw(sendAmount);
        if (rawAmount === null || rawAmount <= 0n) return;
        const usdc = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
        const data =
          '0xa9059cbb' +
          dest.slice(2).toLowerCase().padStart(64, '0') +
          rawAmount.toString(16).padStart(64, '0');
        ({ hash } = await sendTransaction(
          { to: usdc as `0x${string}`, data: data as `0x${string}`, value: 0n, chainId: 8453 },
          { address: from },
        ));
      }
      showToast({
        type: 'success',
        title: `${selectedToken} sent on-chain`,
        description: `${sendAmount} ${selectedToken} → ${truncateWallet(dest)} · tx ${hash.slice(0, 10)}…`,
      });
      setSendAmount('');
      setSendDest('');
      setSendErrors({});
      setSendStep(1);
      setSendOpen(false);
      await loadDashboardData();
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      const isGas = /insufficient funds|insufficient balance|gas|exceeds balance|intrinsic gas/i.test(msg);
      showToast({
        type: 'error',
        title: 'Payout failed',
        description: isGas
          ? 'Not enough Base ETH in your wallet for the network (gas) fee. Add a little ETH to this wallet and try again.'
          : msg || 'Could not send the transaction. Try again.',
      });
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
            className="hidden lg:flex flex-col items-center gap-1.5 sticky top-8 self-start rounded-full bg-[#121212] border border-[#262626] cd-dock-shadow px-2 py-2.5 shrink-0"
          >
            {/* Home — gold Akatsuki cloud. The site navbar is hidden on
                the dashboard, so this is the way back to the public site. */}
            <button
              type="button"
              onClick={() => onNavigate('home')}
              aria-label="Go to home page"
              className="group relative w-[52px] h-[52px] rounded-full flex items-center justify-center shrink-0"
            >
              <img
                src="/src/assets/images/akatsuki-cloud.webp"
                alt=""
                aria-hidden="true"
                className="w-[34px] h-[22px] object-contain"
              />
              <span className="pointer-events-none absolute left-[calc(100%+14px)] top-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-[#171717] border border-[#262626] px-3 py-1.5 text-xs font-semibold text-[#f4f4f4] opacity-0 group-hover:opacity-100 transition-opacity shadow-xl z-10">
                Home
              </span>
            </button>
            <div aria-hidden="true" className="w-[26px] h-px bg-[#262626] my-1" />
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
                    <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-[#F5B82E] dark:bg-white text-[#1a1200] text-[10px] font-bold flex items-center justify-center tabular-nums">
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
              className="w-[52px] h-[52px] rounded-full border border-[#F5B82E] dark:border-white bg-[#F5B82E]/10 dark:bg-white/10 flex items-center justify-center overflow-hidden shrink-0"
            >
              {sidebarAvatar ? (
                <ResilientImage
                  src={sidebarAvatar}
                  alt={creatorProfile?.displayName || 'Creator'}
                  className="w-full h-full object-cover"
                  fallbackTitle={(creatorProfile?.displayName || 'C')[0]}
                />
              ) : (
                <span className="font-display text-[15px] font-bold text-[#F5B82E] dark:text-white">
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
          {/* The old sidebar profile card is REMOVED (and so is the
              Creator ID card that briefly replaced it). The admin
              console button lives in the title row, next to the bell. */}

        {/* Main Viewport — pb-24 on mobile clears the fixed bottom nav */}
        <div className="flex-1 min-w-0 space-y-4 pb-24 lg:pb-0">
          {/* Title row — DESKTOP ONLY (hidden on mobile). Full width now
              (the Creator ID card was removed). The mobile overview
              starts with the phone header instead. The bell (only way
              into Notifications) sits top-right here on desktop; on
              mobile it lives in the phone header (overview) and in the
              compact mobile header below (other tabs). */}
          <div className="hidden lg:flex items-start justify-between gap-[26px]">
            <div className="min-w-0">
              <p className="cd-label text-[#F5B82E] dark:text-white">
                {tab === 'overview'
                  ? 'Creator Dashboard'
                  : currentSection === 'campaigns'
                  ? 'Campaigns'
                  : currentSection === 'rewards'
                  ? 'Rewards'
                  : currentSection === 'profile'
                  ? 'Profile'
                  : 'Notifications'}
              </p>
              {tab === 'overview' ? (
                <h1 className="cd-title-grad font-display font-extrabold leading-[0.94] tracking-[-0.02em] text-[clamp(36px,4.5vw,60px)] mt-1.5 mb-2">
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
                <span className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#F5B82E] dark:border-white bg-[#F5B82E]/10 dark:bg-white/10 px-3.5 py-2 font-mono text-[11px] font-bold tracking-[0.16em] uppercase text-[#F5B82E] dark:text-white">
                  <Clock className="w-3.5 h-3.5" />
                  Under review
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 shrink-0 pt-1">
              {isAdmin && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onNavigate('admin')}
                >
                  Open Admin Console
                </Button>
              )}
              <button
                type="button"
                onClick={() => setTab('notifications')}
                aria-label="Notifications"
                className={`relative w-10 h-10 rounded-full border flex items-center justify-center transition-colors shrink-0 ${
                  tab === 'notifications'
                    ? 'bg-[#F5B82E]/10 dark:bg-white/10 text-[#F5B82E] dark:text-white border-[#F5B82E]/40 dark:border-white/40'
                    : 'bg-[#121212] text-[#a5a5a5] border-[#262626] hover:text-[#f4f4f4]'
                }`}
              >
                <Bell className="w-[18px] h-[18px]" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-[#F5B82E] dark:bg-white text-[#1a1200] text-[11px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>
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
              <div className="flex items-center gap-2.5 shrink-0">
                {/* Home — gold Akatsuki cloud (same as the phone header). */}
                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  aria-label="Go to home page"
                  className="w-11 h-11 rounded-full border border-[#262626] bg-[#121212] flex items-center justify-center shrink-0"
                >
                  <img
                    src="/src/assets/images/akatsuki-cloud.webp"
                    alt=""
                    aria-hidden="true"
                    className="w-[26px] h-[17px] object-contain"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setTab('notifications')}
                  aria-label="Notifications"
                  className="relative w-11 h-11 rounded-full border border-[#262626] bg-[#121212] flex items-center justify-center text-[#a5a5a5] shrink-0"
                >
                  <Bell className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-[10px] right-[11px] w-[7px] h-[7px] rounded-full bg-[#F5B82E] dark:bg-white" />
                  )}
                </button>
              </div>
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
            <div className="rounded-xl bg-[#111115] border border-amber-400/35 dark:border-white/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
            <div className="space-y-5 lg:space-y-5">
              {/* Mobile phone header — avatar, handle + verified, name,
                  QR button + bell. Desktop uses the title row above. */}
              <div className="lg:hidden flex items-center gap-3">
                {/* Home — gold Akatsuki cloud. The site navbar is hidden
                    on the dashboard, so this is the way back to the
                    public site on mobile. */}
                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  aria-label="Go to home page"
                  className="shrink-0"
                >
                  <img
                    src="/src/assets/images/akatsuki-cloud.webp"
                    alt=""
                    aria-hidden="true"
                    className="w-[30px] h-[20px] object-contain"
                  />
                </button>
                <ResilientImage
                  src={sidebarAvatar}
                  alt={creatorProfile?.displayName || 'Creator'}
                  className="w-[46px] h-[46px] rounded-full object-cover border-[1.5px] border-[#F5B82E] dark:border-white bg-[#F5B82E]/10 dark:bg-white/10 shrink-0"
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
                  className="w-11 h-11 rounded-full border border-[#262626] bg-[#121212] flex items-center justify-center text-[#F5B82E] dark:text-white shrink-0"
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
                    <span className="absolute top-[10px] right-[11px] w-[7px] h-[7px] rounded-full bg-[#F5B82E] dark:bg-white" />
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
                    <span className="relative">
                      <button type="button" onClick={() => setWalletMenuOpen((v) => !v)} aria-haspopup="listbox" aria-expanded={walletMenuOpen} className="inline-flex items-center gap-2 rounded-full border border-[#262626] bg-[#171717] px-3.5 py-2 text-[13px] font-semibold text-[#f4f4f4] min-h-[40px]">
                        <span className={`w-[9px] h-[9px] rounded-full ${selectedToken === 'USDC' ? 'bg-[#F5B82E] dark:bg-white' : 'bg-[#627EEA]'}`} />
                        {selectedToken} Wallet
                        <span aria-hidden="true" className="text-[#a5a5a5]">▾</span>
                      </button>
                      {walletMenuOpen && (
                        <span role="listbox" className="absolute left-0 top-[calc(100%+6px)] z-20 block w-44 rounded-2xl border border-[#262626] bg-[#171717] p-1.5 shadow-2xl">
                          {(['USDC', 'ETH'] as const).map((t) => (
                            <button key={t} type="button" role="option" aria-selected={selectedToken === t} onClick={() => { setSelectedToken(t); setWalletMenuOpen(false); }} className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[13px] font-semibold ${selectedToken === t ? 'bg-white/[0.08] text-[#f4f4f4]' : 'text-[#a5a5a5]'}`}>
                              <span className={`w-[9px] h-[9px] rounded-full ${t === 'USDC' ? 'bg-[#F5B82E]' : 'bg-[#627EEA]'}`} />
                              {t} Wallet
                              <span className="ml-auto text-[11px] text-[#a5a5a5]">Base</span>
                            </button>
                          ))}
                        </span>
                      )}
                    </span>
                    {weekEarnings > 0 && (
                      <span className="rounded-full border border-[#5fe08a]/40 bg-[#5fe08a]/10 px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#5fe08a] whitespace-nowrap">
                        +{weekEarnings.toFixed(2)} this week
                      </span>
                    )}
                  </div>
                  <div className="grid gap-[30px] lg:grid-cols-[minmax(0,1fr)_auto]">
                    <div className="min-w-0">
                      <p className="cd-label text-[#F5B82E] dark:text-white">Total Balance</p>
                      <div className="mt-3 flex items-center gap-3.5">
                        <p className="font-doto font-extrabold leading-none text-[#F5B82E] tracking-[0.01em] text-[clamp(46px,6vw,64px)] tabular-nums">
                          {balanceHidden ? (
                            '••.••'
                          ) : (
                            <>{selectedToken === 'USDC' ? (walletBalance ?? '—') : (ethBalance ?? '—')}</>
                          )}
                          <span className="font-display font-bold text-[24px] text-[#f4f4f4] ml-3.5">
                            {selectedToken}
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
                        <span
                          className="inline-flex items-center gap-2 rounded-full border border-[#262626] bg-[#171717] px-3.5 py-2 text-[13.5px] font-semibold text-[#f4f4f4]"
                          title="Base ETH in your wallet — the gas fee for payouts"
                        >
                          <span className="w-2 h-2 rounded-full bg-[#627EEA]" />
                          Base ETH
                          <span className="font-mono text-[13px] text-[#a5a5a5]">
                            {ethBalanceLabel}
                          </span>
                        </span>
                      </div>
                      {walletAddress ? (
                        <p className="mt-[18px] flex flex-wrap items-center gap-2.5 text-sm text-[#a5a5a5]">
                          <span className="cd-label !text-[11px]">Payout wallet</span>
                          <span className="font-mono text-[13.5px] text-[#f4f4f4]">
                            {truncateWallet(walletAddress)}
                          </span>
                        </p>
                      ) : (
                        <div className="mt-[18px] rounded-2xl border border-dashed border-[#F5B82E] dark:border-white bg-[#F5B82E]/10 dark:bg-white/10 px-4.5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
                          <p className="text-sm font-semibold text-[#f4f4f4] flex-1">
                            Add your wallet to receive USDC or ETH payouts (Base).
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
                    {/* Desktop actions — compact pills (normal button row). */}
                    <div className="hidden lg:flex gap-3 items-center">
                      <button
                        type="button"
                        onClick={openReceive}
                        className="rounded-full bg-[#F5B82E] text-[#1a1200] pl-5 pr-6 min-h-[56px] inline-flex items-center gap-2.5 hover:opacity-90 transition-opacity"
                      >
                        <ArrowDownToLine className="w-5 h-5 shrink-0" />
                        <span className="text-left leading-tight">
                          <span className="block font-display text-[15px] font-bold">
                            Receive
                          </span>
                          <span className="block text-[11.5px] text-[#1a1200]/70">
                            Show address &amp; QR
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={openSend}
                        disabled={!walletAddress}
                        className="rounded-full bg-[#171717] border border-[#262626] text-[#f4f4f4] pl-5 pr-6 min-h-[56px] inline-flex items-center gap-2.5 hover:border-[#F5B82E] transition-colors disabled:opacity-40 disabled:hover:border-[#262626]"
                      >
                        <ArrowUpRight className="w-5 h-5 shrink-0 text-[#F5B82E]" />
                        <span className="text-left leading-tight">
                          <span className="block font-display text-[15px] font-bold">
                            Payout
                          </span>
                          <span className="block text-[11.5px] text-[#a5a5a5]">
                            Withdraw {selectedToken}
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
                        className="flex-1 rounded-full bg-[#171717] border border-[#262626] text-[#f4f4f4] text-[15px] font-bold min-h-[50px] disabled:opacity-40"
                      >
                        Payout
                      </button>
                      <button
                        type="button"
                        onClick={() => setWalletOptionsOpen(true)}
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
                        myFollowers != null
                          ? myFollowers.toLocaleString()
                          : '—',
                    },
                    {
                      k: 'Followers +7d',
                      v:
                        myGrowth7d != null
                          ? `${myGrowth7d.absolute >= 0 ? '+' : ''}${myGrowth7d.absolute.toLocaleString()}`
                          : '—',
                    },
                    {
                      k: 'Following',
                      v: myFollowing != null ? myFollowing.toLocaleString() : '—',
                    },
                    {
                      k: 'Posts in 7d',
                      v: myPosts7d != null ? String(myPosts7d) : '—',
                    },
                    { k: 'Campaign posts', v: String(campaignPostsCount) },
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
                          myFollowers != null
                            ? myFollowers.toLocaleString()
                            : '—',
                      },
                      {
                        k: 'Followers +7d',
                        v:
                          myGrowth7d != null
                            ? `${myGrowth7d.absolute >= 0 ? '+' : ''}${myGrowth7d.absolute.toLocaleString()}`
                            : '—',
                      },
                      {
                        k: 'Following',
                        v: myFollowing != null ? myFollowing.toLocaleString() : '—',
                      },
                      {
                        k: 'Posts in 7d',
                        v: myPosts7d != null ? String(myPosts7d) : '—',
                      },
                      { k: 'Campaign posts', v: String(campaignPostsCount) },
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
                        <b className="text-[#F5B82E] dark:text-white font-bold">{item.v}</b>
                      </span>
                    ))}
                </div>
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
                <div className="rounded-xl bg-[#111115] border border-amber-500/30 dark:border-white/30 p-4 text-sm text-amber-200 dark:text-white">
                  <p className="font-medium text-amber-300 dark:text-white">Reviewer Feedback</p>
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
                    <FormField
                      label="Country"
                      hint="Set by AkatsukiLabs staff — contact support to change."
                    >
                      <input
                        type="text"
                        value={creatorProfile.country || '—'}
                        disabled
                        className={`${inputBaseClass} opacity-60 cursor-not-allowed`}
                      />
                    </FormField>
                    <FormField
                      label="Niche"
                      hint="Set by AkatsukiLabs staff — contact support to change."
                    >
                      <input
                        type="text"
                        value={creatorProfile.niche || '—'}
                        disabled
                        className={`${inputBaseClass} opacity-60 cursor-not-allowed`}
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
                        className="rounded border-white/20 bg-[#0A0A0D] text-amber-400 dark:text-white"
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
                        className="rounded border-white/20 bg-[#0A0A0D] text-amber-400 dark:text-white"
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

              {/* My Wallet — auto-created Privy embedded wallet. Approved
                  creators only (the dashboard body only renders after
                  approval); the passphrase is revealed only through
                  Privy's secure export modal, never stored or shown here. */}
              {/* Account security — Google is optional; linking it lets
                  the creator sign in with Google too and reveal the
                  recovery phrase without connecting X again. */}
              {PRIVY_X_ENABLED && (
                <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-4">
                  <h3 className="font-display text-lg font-semibold text-white">
                    Account Security
                  </h3>
                  {privyLink.googleLinked ? (
                    <p className="text-sm text-zinc-300">
                      Google connected
                      {privyLink.googleEmail ? (
                        <>
                          :{' '}
                          <span className="font-medium text-white">
                            {privyLink.googleEmail}
                          </span>
                        </>
                      ) : null}
                      . You can sign in with X or Google — both open this
                      same account and wallet.
                    </p>
                  ) : (
                    <>
                      <p className="text-sm text-zinc-400 leading-relaxed">
                        Secure your account with Google (optional). After
                        linking, you can also sign in with Google and reveal
                        your recovery phrase without connecting X again. Your
                        X account stays required.
                      </p>
                      <Button type="button" onClick={() => linkGoogle()}>
                        Secure with Google
                      </Button>
                    </>
                  )}
                </div>
              )}

              {PRIVY_X_ENABLED && (
                <MyWalletCard
                  profileWalletAddress={walletAddress}
                  balanceLabel={walletBalanceLabel}
                  ethBalanceLabel={ethBalanceLabel}
                />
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
                  title="No Active or Upcoming Campaigns"
                  description="Check back soon or ask an administrator to publish new programs."
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {activeCampaigns.map((camp) => {
                    const existingApp = applications.find(
                      (a) => a.campaignId === camp.campaignId
                    );
                    const remaining = Math.max(0, camp.maxSlots - camp.filledSlots);
                    const eligibility = campaignEligibility[camp.campaignId];
                    const notEligible =
                      isApprovedCreator && eligibility && !eligibility.eligible;
                    return (
                      <div
                        key={camp.campaignId}
                        className="rounded-xl bg-[#111115] border border-white/[0.08] p-5 flex flex-col justify-between space-y-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs text-zinc-400">
                            <span>
                              {camp.projectName} · {camp.platforms.join(' / ')}
                              {camp.status === 'upcoming' ? ' · Upcoming' : ''}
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
                            {existingApp ? (
                              <StatusLabel status={existingApp.status} />
                            ) : notEligible ? (
                              <span className="text-right">
                                <span className="block text-xs font-semibold text-zinc-300">
                                  Not eligible
                                </span>
                                {eligibility?.reason && (
                                  <span className="block text-[11px] text-zinc-500">
                                    {eligibility.reason}
                                  </span>
                                )}
                              </span>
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
                                Apply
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
              {/* Campaign tasks — private briefs for approved
                  participants only (rules + API enforce). */}
              {approvedApplications.length > 0 && (
                <div className="space-y-4">
                  <h2 className="font-display text-lg font-semibold text-white">
                    Campaign Tasks
                  </h2>
                  {campaignTasks.length === 0 ? (
                    <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 text-sm text-zinc-400">
                      No tasks for your approved campaigns yet.
                    </div>
                  ) : (
                    campaignTasks.map((task) => {
                      const app = approvedApplications.find(
                        (a) => a.campaignId === task.campaignId
                      );
                      const taskSubs = submissions.filter(
                        (sub) => sub.taskId === task.taskId
                      );
                      const activeCount = taskSubs.filter(
                        (sub) => sub.status !== 'rejected'
                      ).length;
                      const approvedCount = taskSubs.filter(
                        (sub) => sub.status === 'approved'
                      ).length;
                      const revisionSub = taskSubs.find(
                        (sub) => sub.status === 'revision_requested'
                      );
                      const deadlineMs = /^\d{4}-\d{2}-\d{2}$/.test(task.deadline)
                        ? Date.parse(`${task.deadline}T23:59:59.999Z`)
                        : Date.parse(task.deadline);
                      const deadlinePassed =
                        Number.isFinite(deadlineMs) && Date.now() > deadlineMs;
                      const canSubmit =
                        !deadlinePassed &&
                        (Boolean(revisionSub) || activeCount < task.postsRequired);
                      const taskStatus =
                        approvedCount >= task.postsRequired
                          ? 'approved'
                          : revisionSub
                            ? 'revision_requested'
                            : taskSubs.some((sub) => sub.status === 'pending_review')
                              ? 'pending_review'
                              : taskSubs.length > 0 &&
                                  taskSubs.every((sub) => sub.status === 'rejected')
                                ? 'rejected'
                                : null;
                      return (
                        <div
                          key={task.taskId}
                          className="rounded-xl bg-[#111115] border border-white/[0.08] p-5 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <p className="text-xs text-zinc-500">
                                {app?.campaignTitle || 'Campaign'}
                              </p>
                              <h3 className="font-display text-base font-semibold text-white">
                                {task.title}
                              </h3>
                              <p className="text-xs text-zinc-400">
                                Deadline: {task.deadline}
                                {deadlinePassed ? ' (passed)' : ''} ·{' '}
                                {approvedCount}/{task.postsRequired} posts approved
                                {task.rewardAmount
                                  ? ` · Reward ${task.rewardAmount} ${task.rewardCurrency || 'USDC'}`
                                  : ''}
                              </p>
                            </div>
                            {taskStatus ? (
                              <StatusLabel status={taskStatus} />
                            ) : (
                              <span className="text-xs font-semibold text-zinc-300">
                                Not submitted
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-zinc-300 whitespace-pre-line">
                            {task.instructions}
                          </p>
                          {(task.hashtags?.length || task.mentions?.length) ? (
                            <p className="text-xs text-zinc-400">
                              {task.hashtags?.length
                                ? `Hashtags: ${task.hashtags.join(' ')}`
                                : ''}
                              {task.hashtags?.length && task.mentions?.length
                                ? ' · '
                                : ''}
                              {task.mentions?.length
                                ? `Mentions: ${task.mentions.join(' ')}`
                                : ''}
                            </p>
                          ) : null}
                          {task.dos && (
                            <p className="text-xs text-zinc-400 whitespace-pre-line">
                              <span className="font-semibold text-zinc-200">Dos:</span>{' '}
                              {task.dos}
                            </p>
                          )}
                          {task.donts && (
                            <p className="text-xs text-zinc-400 whitespace-pre-line">
                              <span className="font-semibold text-zinc-200">
                                Don&apos;ts:
                              </span>{' '}
                              {task.donts}
                            </p>
                          )}
                          {task.referenceLinks && task.referenceLinks.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {task.referenceLinks.map((link, i) => (
                                <a
                                  key={`${link.url}-${i}`}
                                  href={link.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-xs text-amber-400 hover:underline"
                                >
                                  {link.label || link.url}
                                </a>
                              ))}
                            </div>
                          )}
                          {taskSubs.length > 0 && (
                            <div className="space-y-1.5 border-t border-white/[0.06] pt-3">
                              {taskSubs.map((sub) => (
                                <div
                                  key={sub.submissionId}
                                  className="flex flex-wrap items-center gap-2 text-xs"
                                >
                                  <StatusLabel status={sub.status} />
                                  <a
                                    href={sub.postUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-amber-400 hover:underline truncate"
                                  >
                                    {sub.postUrl}
                                  </a>
                                  {sub.adminFeedback && (
                                    <span className="text-amber-300">
                                      Reviewer note: {sub.adminFeedback}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                          {!creatorProfile?.walletAddress && (
                            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-400/30 bg-amber-400/[0.06] px-3 py-2">
                              <p className="text-xs text-amber-200">
                                Add your USDC wallet address before submitting
                                task posts.
                              </p>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setReceiveOpen(true)}
                              >
                                Add Wallet
                              </Button>
                            </div>
                          )}
                          {canSubmit && (
                            <div className="space-y-2">
                              <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                  type="url"
                                  value={taskPostUrls[task.taskId] || ''}
                                  onChange={(e) =>
                                    setTaskPostUrls((prev) => ({
                                      ...prev,
                                      [task.taskId]: e.target.value,
                                    }))
                                  }
                                  placeholder="https://x.com/username/status/..."
                                  aria-label={`Submit post link for ${task.title}`}
                                  className={`${inputBaseClass} flex-1`}
                                />
                                <Button
                                  size="sm"
                                  disabled={taskBusyId === task.taskId}
                                  onClick={() =>
                                    void handleTaskSubmit(task, revisionSub)
                                  }
                                >
                                  {taskBusyId === task.taskId
                                    ? 'Submitting...'
                                    : revisionSub
                                      ? 'Resubmit Post Link'
                                      : 'Submit Post Link'}
                                </Button>
                              </div>
                              {taskErrors[task.taskId] && (
                                <p className="text-sm text-rose-400">
                                  {taskErrors[task.taskId]}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
              {/* My campaign posts — the creator's own tracked posts
                  (campaignPosts, filtered by their UID). Each row links
                  to the X post and shows its status + tracked metrics;
                  missing metrics show "—". Submit a new post URL below —
                  the server verifies it belongs to the connected X
                  account. */}
              <div className="space-y-4">
                <h2 className="font-display text-lg font-semibold text-white">
                  My campaign posts
                </h2>
                {approvedApplications.length > 0 && (
                  <form
                    onSubmit={handleCampaignPostSubmit}
                    className="rounded-xl bg-[#111115] border border-white/[0.08] p-5 space-y-4"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FormField label="Approved Campaign" required>
                        <select
                          value={postCampaignId}
                          onChange={(e) => setPostCampaignId(e.target.value)}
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
                      <FormField label="X Post URL" required>
                        <input
                          type="url"
                          value={postUrl}
                          onChange={(e) => setPostUrl(e.target.value)}
                          placeholder="https://x.com/username/status/..."
                          className={inputBaseClass}
                        />
                      </FormField>
                    </div>
                    {postError && (
                      <p className="text-sm text-rose-400">{postError}</p>
                    )}
                    <Button type="submit" disabled={postBusy}>
                      {postBusy ? 'Submitting...' : 'Submit Post for Tracking'}
                    </Button>
                  </form>
                )}
                {myCampaignPosts.length === 0 ? (
                  <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 text-sm text-zinc-400">
                    No campaign posts tracked yet. Submit an X post URL above
                    to start tracking it.
                  </div>
                ) : (
                  <div className="rounded-xl bg-[#111115] border border-white/[0.08] divide-y divide-white/[0.06]">
                    {myCampaignPosts.map((post) => (
                      <div
                        key={post.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">
                            <a
                              href={post.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-amber-400 hover:underline"
                            >
                              View post on X
                            </a>
                          </p>
                          <p className="text-xs text-zinc-400 mt-0.5">
                            Status: {post.status}
                            {post.metrics?.fetchedAt
                              ? ` · Updated ${formatRelativeTime(post.metrics.fetchedAt) ?? '—'}`
                              : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-5 text-xs font-mono tabular-nums text-zinc-300 shrink-0">
                          <span>
                            {post.metrics?.views != null
                              ? `${formatNumberCompact(post.metrics.views)} views`
                              : '— views'}
                          </span>
                          <span>
                            {post.metrics?.likes != null
                              ? `${formatNumberCompact(post.metrics.likes)} likes`
                              : '— likes'}
                          </span>
                          <span>
                            {post.metrics?.replies != null
                              ? `${formatNumberCompact(post.metrics.replies)} replies`
                              : '— replies'}
                          </span>
                          <span>
                            {post.metrics?.reposts != null
                              ? `${formatNumberCompact(post.metrics.reposts)} reposts`
                              : '— reposts'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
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
                            className="text-amber-400 dark:text-white hover:underline"
                          >
                            {sub.postUrl}
                          </a>
                        </p>
                        {sub.adminFeedback && (
                          <p className="text-xs text-amber-300 dark:text-white pt-1">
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

              {/* Payouts — direct on-chain USDC sends from the wallet.
                  (Older admin-reviewed requests, if any, still list below.) */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-base font-semibold text-white">
                    Payouts
                  </h2>
                  <Button
                    size="sm"
                    onClick={openSend}
                    disabled={!walletAddress || Number(walletBalance ?? '0') <= 0}
                  >
                    Payout
                  </Button>
                </div>
                {payouts.length === 0 ? (
                  <p className="text-sm text-zinc-500">
                    Payouts send USDC directly on-chain from your wallet — no
                    waiting, no approval. Use Payout on your Dashboard whenever
                    you want. You just need a little Base ETH for the gas fee.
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
                        !n.isRead ? 'bg-amber-400/[0.06] dark:bg-white/[0.06]' : ''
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
                        ? 'bg-[#1a1200] text-[#F5B82E] dark:text-white [html.light_&]:bg-white [html.light_&]:text-[#9A6400]'
                        : 'bg-[#F5B82E] dark:bg-white text-[#1a1200]'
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

      {/* Wallet options — opened from the three-dot button on the
          balance card. The recovery phrase stays hidden here; clicking
          "Click to reveal" opens Privy's secure export window, where
          the creator reveals and copies the phrase themselves. */}
      {walletOptionsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-black/80 backdrop-blur-sm lg:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Wallet options"
          onClick={(e) => {
            if (e.target === e.currentTarget) setWalletOptionsOpen(false);
          }}
        >
          <div className="w-full max-w-[420px] max-h-[88vh] overflow-y-auto rounded-t-[30px] lg:rounded-[26px] bg-[#121212] border border-[#262626] p-[22px] sm:p-7 shadow-2xl">
            <div aria-hidden="true" className="lg:hidden w-[42px] h-[5px] rounded-full bg-[#2b2b2b] mx-auto mb-[18px]" />
            <p className="cd-label text-[#F5B82E] dark:text-white">Wallet</p>
            <h3 className="font-display text-[22px] font-bold text-[#f4f4f4] mt-1.5">
              Recovery phrase
            </h3>
            {findEmbeddedWallet(wallets) ? (
              <>
                <div className="mt-4 rounded-[14px] border border-[#262626] bg-[#171717] px-[15px] py-[18px] text-center">
                  <p aria-hidden="true" className="font-mono text-[15px] tracking-[0.3em] text-[#a5a5a5] select-none">
                    •••• •••• •••• ••••
                  </p>
                  <p className="text-xs text-[#a5a5a5] mt-2">
                    Your phrase is hidden. Reveal and copy it in the secure
                    window — AkatsukiLabs never sees it.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRevealPhrase()}
                  disabled={phraseExportBusy}
                  className="mt-[18px] w-full rounded-full bg-[#F5B82E] text-[#1a1200] text-sm font-bold min-h-[48px] inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50"
                >
                  <Eye className="w-4 h-4" />
                  {phraseExportBusy ? 'Opening…' : 'Click to reveal'}
                </button>
                <p className="flex items-start gap-2 text-xs leading-relaxed text-[#F5B82E] mt-3.5">
                  <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  <span>
                    Keep this safe — anyone with this phrase can access your
                    wallet. Never share it with anyone, not even AkatsukiLabs
                    support.
                  </span>
                </p>
              </>
            ) : (
              <>
                <p className="text-sm text-[#a5a5a5] mt-3 leading-relaxed">
                  Your recovery phrase / private key is held by your X wallet.
                  Connect X first, then reopen this to reveal it in the secure
                  window — AkatsukiLabs never sees it.
                </p>
                <div className="mt-4">
                  <PrivyXButton label="Connect X to reveal recovery phrase" />
                </div>
              </>
            )}
            <div className="mt-[22px] flex gap-2.5">
              <button
                type="button"
                onClick={() => setWalletOptionsOpen(false)}
                className="flex-1 rounded-full bg-[#171717] border border-[#262626] text-[#f4f4f4] text-sm font-bold min-h-[46px]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setWalletOptionsOpen(false);
                  openReceive();
                }}
                className="flex-1 rounded-full bg-[#171717] border border-[#262626] text-[#f4f4f4] text-sm font-bold min-h-[46px] inline-flex items-center justify-center gap-1.5"
              >
                <QrCode className="w-4 h-4" /> Address &amp; QR
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receive USDC — payout wallet address + REAL QR. Desktop: centred
          modal (420px). Mobile: bottom sheet with a grab handle. */}
      {receiveOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-black/80 backdrop-blur-sm lg:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Receive USDC or ETH"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReceiveOpen(false);
          }}
        >
          <div className="w-full max-w-[420px] max-h-[88vh] overflow-y-auto rounded-t-[30px] lg:rounded-[26px] bg-[#121212] border border-[#262626] p-[22px] sm:p-7 shadow-2xl">
            <div aria-hidden="true" className="lg:hidden w-[42px] h-[5px] rounded-full bg-[#2b2b2b] mx-auto mb-[18px]" />
            <p className="cd-label text-[#F5B82E] dark:text-white">Receive</p>
            <h3 className="font-display text-[22px] font-bold text-[#f4f4f4] mt-1.5">
              Your wallet address
            </h3>
            <p className="text-sm text-[#a5a5a5] mt-1">
              Share this address or QR to receive USDC or ETH. Base network only — sending on another network may lose funds.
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
                  No payout wallet saved yet. Add the wallet address (USDC and ETH, Base network only) where
                  your rewards should be sent.
                </p>
                <div className="mt-4">
                  <label
                    htmlFor="receive-wallet-input"
                    className="cd-label block mb-2 text-[#a5a5a5]"
                  >
                    Payout wallet address (Base)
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
                    className="w-full rounded-[14px] border border-[#262626] bg-[#171717] px-[15px] py-[13px] font-mono text-[15px] text-[#f4f4f4] placeholder:text-[#a5a5a5] min-h-[48px] focus:outline-none focus:ring-2 focus:ring-[#F5B82E] dark:focus:ring-white"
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
          </div>
        </div>
      )}

      {/* Payout / Withdraw USDC — 2-step DIRECT on-chain payout. Step 1:
          amount + destination (validated inline against the live wallet
          balance). Step 2: review, then Done sends the USDC straight from
          the creator's embedded wallet on Base — no admin, no request.
          Desktop: centred modal. Mobile: bottom sheet with a grab handle. */}
      {sendOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-black/80 backdrop-blur-sm lg:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Payout ${selectedToken}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSendOpen(false);
          }}
        >
          <div className="w-full max-w-[420px] max-h-[88vh] overflow-y-auto rounded-t-[30px] lg:rounded-[26px] bg-[#121212] border border-[#262626] p-[22px] sm:p-7 shadow-2xl">
            <div aria-hidden="true" className="lg:hidden w-[42px] h-[5px] rounded-full bg-[#2b2b2b] mx-auto mb-[18px]" />
            <p className="cd-label text-[#F5B82E] dark:text-white">Payout · Withdraw {selectedToken}</p>
            <h3 className="font-display text-[22px] font-bold text-[#f4f4f4] mt-1.5">
              {sendStep === 1 ? 'Withdraw to wallet' : 'Check the details'}
            </h3>
            {sendStep === 1 ? (
              <>
                {(!embeddedAddress || savedWalletMismatch) && (
                  <p className="text-[13px] text-[#ff8a7a] mt-3">
                    {!embeddedAddress
                      ? 'No embedded wallet found. Connect X to create your wallet before sending.'
                      : 'Your saved payout address is different from your embedded wallet, so sending is disabled. Only the embedded wallet can send.'}
                  </p>
                )}
                {/* Amount card — swap style */}
                <div className="mt-4 rounded-[20px] border border-[#262626] bg-[#171717] px-4 py-3.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="send-amount-input" className="text-[13px] font-semibold text-[#a5a5a5]">You send</label>
                    <button type="button" onClick={handleSendMax} className="text-[13px] font-bold text-[#F5B82E]">Max</button>
                  </div>
                  <div className="mt-1 flex items-center gap-3">
                    <input
                      id="send-amount-input"
                      type="text"
                      value={sendAmount}
                      onChange={(e) => {
                        const v = e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
                        setSendAmount(v);
                        if (sendErrors.amount) setSendErrors((prev) => ({ ...prev, amount: undefined }));
                      }}
                      placeholder="0"
                      inputMode="decimal"
                      autoComplete="off"
                      className="min-w-0 flex-1 bg-transparent font-display text-[34px] font-bold leading-tight text-[#f4f4f4] placeholder:text-[#555] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setTokenSheetOpen(true)}
                      aria-haspopup="dialog"
                      className="flex shrink-0 items-center gap-2 rounded-full border border-[#2b2b2b] bg-[#1c1c1c] py-1.5 pl-1.5 pr-2.5"
                    >
                      <TokenIcon token={selectedToken} size={26} baseBadge />
                      <span className="text-[15px] font-bold text-[#f4f4f4]">{selectedToken}</span>
                      <ChevronDown className="h-4 w-4 text-[#a5a5a5]" />
                    </button>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[13px] text-[#a5a5a5]">
                    <span>{amountUsdLabel}</span>
                    <span>Balance: {tokenBalanceLabel(selectedToken)}</span>
                  </div>
                </div>
                {sendErrors.amount && (
                  <p className="text-[13px] text-[#ff8a7a] mt-2">{sendErrors.amount}</p>
                )}
                {/* Destination card */}
                <div className="mt-3 rounded-[20px] border border-[#262626] bg-[#171717] px-4 py-3.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="send-dest-input" className="text-[13px] font-semibold text-[#a5a5a5]">To</label>
                    <button type="button" onClick={() => void handlePasteDest()} className="text-[13px] font-bold text-[#F5B82E]">Paste</button>
                  </div>
                  <input
                    id="send-dest-input"
                    type="text"
                    value={sendDest}
                    onChange={(e) => {
                      setSendDest(e.target.value);
                      if (sendErrors.dest) setSendErrors((prev) => ({ ...prev, dest: undefined }));
                    }}
                    placeholder="0x…"
                    autoComplete="off"
                    spellCheck={false}
                    className="mt-1 w-full min-w-0 bg-transparent font-mono text-[15px] text-[#f4f4f4] placeholder:text-[#555] focus:outline-none"
                  />
                </div>
                {sendErrors.dest && (
                  <p className="text-[13px] text-[#ff8a7a] mt-2">{sendErrors.dest}</p>
                )}
                <p className="mt-3 text-[13px] text-[#a5a5a5]">{feeLineLabel}</p>
                {gasInsufficient && (
                  <p className="mt-1.5 text-[13px] font-semibold text-[#ff8a7a]">
                    Not enough ETH for gas{' '}
                    <button type="button" onClick={() => { setSendOpen(false); openReceive(); }} className="font-bold text-[#F5B82E] underline underline-offset-2">Receive ETH</button>
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleSendNext}
                  disabled={sendButtonDisabled}
                  className="mt-5 w-full rounded-full bg-[#F5B82E] text-[#1a1200] text-[15px] font-bold min-h-[52px] disabled:opacity-40"
                >
                  {sendButtonLabel}
                </button>
              </>
            ) : (
              <>
                <div className="mt-4">
                  <div className="flex items-center justify-between py-[11px] border-b border-[#262626] text-sm">
                    <span className="text-[#a5a5a5]">Amount</span>
                    <span className="font-mono font-bold text-[#f4f4f4]">
                      {sendAmount || '0'} {selectedToken}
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
                    <span className="font-mono font-semibold text-[#f4f4f4]">
                      {gasLoading
                        ? 'Estimating…'
                        : gasFeeEth
                          ? `${feeUsdLabel && feeUsdLabel.startsWith('<') ? feeUsdLabel : `≈ ${feeUsdLabel ?? ''}`} (${gasFeeEth} ETH)`
                          : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-[11px] border-b border-[#262626] text-sm">
                    <span className="text-[#a5a5a5]">Your Base ETH</span>
                    <span className="font-mono font-semibold text-[#f4f4f4]">
                      {ethBalEth === null ? '—' : `${ethBalEth} ETH`}
                    </span>
                  </div>
                </div>
                {gasInsufficient && (
                  <p className="mt-3 text-[13px] font-semibold text-[#ff8a7a]">
                    Not enough ETH for gas{' '}
                    <button type="button" onClick={() => { setSendOpen(false); openReceive(); }} className="font-bold text-[#F5B82E] underline underline-offset-2">Receive ETH</button>
                  </p>
                )}
                <p className="text-[13px] text-[#a5a5a5] mt-4">
                  This sends {selectedToken} directly on-chain from your wallet. You will
                  confirm the transaction in the Privy prompt.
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
                    disabled={sendBusy || gasInsufficient || !embeddedAddress || savedWalletMismatch}
                    className="flex-1 rounded-full bg-[#F5B82E] text-[#1a1200] text-sm font-bold min-h-[46px] disabled:opacity-50"
                  >
                    {sendBusy ? 'Sending…' : `Send ${selectedToken}`}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Select token bottom sheet */}
      {sendOpen && tokenSheetOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-end lg:items-center justify-center bg-black/70 backdrop-blur-sm lg:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Select token"
          onClick={(e) => { if (e.target === e.currentTarget) setTokenSheetOpen(false); }}
        >
          <div className="w-full max-w-[420px] rounded-t-[30px] lg:rounded-[26px] bg-[#121212] border border-[#262626] p-[22px] shadow-2xl">
            <div aria-hidden="true" className="lg:hidden w-[42px] h-[5px] rounded-full bg-[#2b2b2b] mx-auto mb-[18px]" />
            <div className="flex items-center justify-between">
              <h3 className="font-display text-[18px] font-bold text-[#f4f4f4]">Select token</h3>
              <button type="button" aria-label="Close" onClick={() => setTokenSheetOpen(false)} className="rounded-full bg-[#171717] border border-[#262626] p-1.5 text-[#a5a5a5]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-1" role="listbox" aria-label="Select token">
              {(['USDC', 'ETH'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="option"
                  aria-selected={selectedToken === t}
                  onClick={() => { setSelectedToken(t); setTokenSheetOpen(false); setSendErrors((prev) => ({ ...prev, amount: undefined })); }}
                  className={`flex w-full items-center gap-3 rounded-[16px] px-3 py-3 text-left ${selectedToken === t ? 'bg-[#F5B82E]/10' : ''}`}
                >
                  <TokenIcon token={t} size={36} baseBadge />
                  <span className="min-w-0">
                    <span className="block text-[15px] font-bold text-[#f4f4f4]">{t === 'USDC' ? 'USD Coin' : 'Ethereum'}</span>
                    <span className="block text-[13px] text-[#a5a5a5]">Base</span>
                  </span>
                  <span className="ml-auto text-right">
                    <span className="block font-mono text-[14px] font-semibold text-[#f4f4f4]">{tokenBalanceLabel(t)}</span>
                    <span className="block text-[13px] text-[#a5a5a5]">{tokenBalanceUsd(t)}</span>
                  </span>
                  {selectedToken === t && <Check className="h-5 w-5 shrink-0 text-[#F5B82E]" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  Lock,
  Wallet,
} from 'lucide-react';
import type {
  Campaign,
  CampaignApplication,
  CampaignTask,
  Reward,
  Submission,
} from '../../types/builders';
import type { CampaignEligibilityResult } from '../../lib/campaignEligibility';
import type { CampaignPost } from '../../lib/creatorData';

export type CampaignFilter = 'explore' | 'applied' | 'selected';

interface CampaignsSectionProps {
  campaigns: Campaign[];
  applications: CampaignApplication[];
  eligibility: Record<string, CampaignEligibilityResult>;
  tasks: CampaignTask[];
  submissions: Submission[];
  rewards: Reward[];
  campaignPosts: CampaignPost[];
  isApprovedCreator: boolean;
  hasWallet: boolean;
  loading: boolean;
  filter: CampaignFilter;
  onFilterChange: (filter: CampaignFilter) => void;
  briefCampaignId: string | null;
  onOpenBrief: (campaignId: string) => void;
  onCloseBrief: () => void;
  onApply: (campaign: Campaign) => Promise<void>;
  applyingId: string;
  onWithdraw: (application: CampaignApplication) => void;
  onSubmitTask: (
    task: CampaignTask,
    revisionSub: Submission | undefined,
    url: string
  ) => Promise<boolean>;
  taskBusyId: string;
  taskErrors: Record<string, string>;
  onAddWallet: () => void;
  onOpenDirectory: () => void;
}

interface Entry {
  campaignId: string;
  campaign?: Campaign;
  application?: CampaignApplication;
}

/** Parse a campaign/task date. Date-only values close at end of day. */
function parseDeadline(value?: string): number | null {
  if (!value) return null;
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? Date.parse(`${value}T23:59:59.999Z`)
    : Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function countdownShort(value: string | undefined, now: number): string | null {
  const ms = parseDeadline(value);
  if (ms === null) return null;
  const diff = ms - now;
  if (diff <= 0) return 'Ended';
  const minutes = Math.floor(diff / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${Math.max(1, mins)}m`;
}

function countdownLabel(value: string | undefined, now: number): string | null {
  const ms = parseDeadline(value);
  if (ms === null) return null;
  if (ms - now <= 0) return 'Deadline passed';
  return `${countdownShort(value, now)} left`;
}

function deadlineDateLabel(value?: string): string | null {
  const ms = parseDeadline(value);
  if (ms === null) return null;
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function deadlineShortLabel(value?: string): string | null {
  const ms = parseDeadline(value);
  if (ms === null) return null;
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function brandInitial(name: string): string {
  return (name.trim()[0] || 'A').toUpperCase();
}

/** Reward pool in the wallet-card dotted style, e.g. 10.000 */
function formatReward(value: number): string {
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

/**
 * Only platforms a post can actually be submitted from.
 * api/submit-campaign-post.ts accepts x.com / twitter.com status URLs
 * only, so anything else on the campaign is not shown.
 */
function submittablePlatforms(campaign?: Campaign): string[] {
  if (!campaign?.platforms?.length) return [];
  const hasX = campaign.platforms.some((p) => {
    const v = p.trim().toLowerCase();
    return v === 'x' || v === 'twitter' || v === 'x (twitter)' || v === 'twitter/x';
  });
  return hasX ? ['X'] : [];
}

function submissionStatusLabel(status: Submission['status']): string {
  switch (status) {
    case 'pending_review':
      return 'In review';
    case 'approved':
      return 'Approved';
    case 'revision_requested':
      return 'Revision needed';
    case 'rejected':
      return 'Rejected';
  }
}

function submissionStatusClass(status: Submission['status']): string {
  switch (status) {
    case 'approved':
      return 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300';
    case 'revision_requested':
      return 'border-amber-400/40 bg-amber-400/10 text-amber-300';
    case 'rejected':
      return 'border-rose-400/40 bg-rose-400/10 text-rose-300';
    default:
      return 'border-[#262626] bg-[#171717] text-[#a5a5a5]';
  }
}

const goldPillClass =
  'flex min-h-[56px] w-full items-center justify-center gap-2 rounded-full bg-[#F5B82E] px-5 text-[15px] font-bold text-[#1a1200] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40';
const darkPillClass =
  'flex min-h-[56px] w-full items-center justify-center gap-2 rounded-full border border-[#262626] bg-[#171717] px-5 text-[15px] font-bold text-[#f4f4f4] transition-colors hover:border-[#F5B82E] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#262626]';
const cardClass =
  'overflow-hidden rounded-[26px] border border-[#262626] bg-[#121212]';

function StatusChip({ dotClass, label }: { dotClass: string; label: string }) {
  return (
    <span className="absolute right-4 top-4 z-10 inline-flex items-center gap-2 rounded-full bg-black/85 px-3.5 py-2 text-[13px] font-semibold text-white">
      <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
      {label}
    </span>
  );
}

function CampaignBanner({
  campaign,
  chip,
}: {
  campaign?: Campaign;
  chip: React.ReactNode;
}) {
  return (
    <div className="relative h-[176px] shrink-0 overflow-hidden bg-[#171106] sm:h-[190px]">
      {campaign?.bannerUrl ? (
        <img
          src={campaign.bannerUrl}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <>
          <div className="cd-halftone absolute inset-y-0 right-0 w-[58%]" aria-hidden="true" />
          <svg
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 400 190"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            <path
              d="M-10 150 C 90 95, 170 175, 260 130 S 380 80, 420 105"
              fill="none"
              stroke="rgba(245,184,46,0.35)"
              strokeWidth="1.2"
            />
            <circle cx="305" cy="88" r="78" fill="none" stroke="rgba(245,184,46,0.28)" strokeWidth="1.2" />
            <circle cx="305" cy="88" r="52" fill="none" stroke="rgba(245,184,46,0.4)" strokeWidth="1.2" />
            <circle cx="305" cy="88" r="17" fill="#F5B82E" />
          </svg>
        </>
      )}
      {chip}
    </div>
  );
}

function LogoTitle({
  campaign,
  title,
  brand,
}: {
  campaign?: Campaign;
  title: string;
  brand: string;
}) {
  const platforms = submittablePlatforms(campaign);
  const subtitle = [brand, ...platforms].filter(Boolean).join(' · ');
  return (
    <div className="flex items-center gap-4">
      {campaign?.projectLogoUrl ? (
        <img
          src={campaign.projectLogoUrl}
          alt=""
          className="h-14 w-14 shrink-0 rounded-2xl bg-white object-cover"
        />
      ) : (
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white font-display text-xl font-extrabold text-black">
          {brandInitial(brand || title)}
        </span>
      )}
      <div className="min-w-0">
        <h2 className="truncate font-display text-[22px] font-extrabold leading-tight text-[#f4f4f4]">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-0.5 truncate text-sm text-[#a5a5a5]">{subtitle}</p>
        )}
      </div>
    </div>
  );
}

function RewardPool({ campaign }: { campaign?: Campaign }) {
  return (
    <div>
      <p className="cd-label text-[#a5a5a5]">Reward pool</p>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-3">
        <span className="font-doto text-[clamp(44px,13vw,60px)] font-extrabold leading-none tabular-nums text-[#F5B82E]">
          {campaign && campaign.rewardPool > 0 ? formatReward(campaign.rewardPool) : '—'}
        </span>
        <span className="font-display text-[22px] font-extrabold text-[#f4f4f4]">
          {campaign?.currency || 'USDC'}
        </span>
      </p>
    </div>
  );
}

function StatColumns({
  stats,
}: {
  stats: { label: string; value: string }[];
}) {
  return (
    <div className="grid grid-cols-3 gap-3 border-y border-[#262626] py-4">
      {stats.map((stat) => (
        <div key={stat.label} className="min-w-0">
          <p className="cd-label text-[#a5a5a5]">{stat.label}</p>
          <p className="mt-1.5 truncate text-[17px] font-bold tabular-nums text-[#f4f4f4]">
            {stat.value}
          </p>
        </div>
      ))}
    </div>
  );
}

function TimelineStep({
  state,
  title,
  subtitle,
}: {
  state: 'done' | 'current' | 'upcoming' | 'rejected';
  title: string;
  subtitle?: string;
}) {
  return (
    <li className="flex items-start gap-4">
      {state === 'done' ? (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#5fe08a] text-black">
          <Check className="h-4 w-4" strokeWidth={3} />
        </span>
      ) : state === 'current' ? (
        <span className="h-8 w-8 shrink-0 rounded-full bg-[#F5B82E]" aria-hidden="true" />
      ) : state === 'rejected' ? (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose-400 font-bold text-black">
          !
        </span>
      ) : (
        <span
          className="h-8 w-8 shrink-0 rounded-full border-2 border-[#262626]"
          aria-hidden="true"
        />
      )}
      <div className="min-w-0 pt-0.5">
        <p className="text-[16px] font-bold leading-snug text-[#f4f4f4]">{title}</p>
        {subtitle && (
          <p className="mt-0.5 text-sm leading-relaxed text-[#a5a5a5]">{subtitle}</p>
        )}
      </div>
    </li>
  );
}

export function CampaignsSection(props: CampaignsSectionProps) {
  const {
    campaigns,
    applications,
    eligibility,
    tasks,
    submissions,
    rewards,
    campaignPosts,
    isApprovedCreator,
    hasWallet,
    loading,
    filter,
    onFilterChange,
    briefCampaignId,
    onOpenBrief,
    onCloseBrief,
    onApply,
    applyingId,
    onWithdraw,
    onSubmitTask,
    taskBusyId,
    taskErrors,
    onAddWallet,
  } = props;

  const [now, setNow] = useState(() => Date.now());
  const [copiedKey, setCopiedKey] = useState('');
  const [postUrls, setPostUrls] = useState<Record<string, string>>({});
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);

  const entries = useMemo<Entry[]>(() => {
    const byId = new Map<string, Entry>();
    for (const campaign of campaigns) {
      byId.set(campaign.campaignId, { campaignId: campaign.campaignId, campaign });
    }
    for (const application of applications) {
      if (application.status === 'withdrawn') continue;
      const existing = byId.get(application.campaignId);
      if (existing) existing.application = application;
      else byId.set(application.campaignId, { campaignId: application.campaignId, application });
    }
    const rank = (entry: Entry): number => {
      const status = entry.application?.status;
      if (status === 'approved') return 0;
      if (status === 'pending') return 1;
      if (!status) {
        const result = eligibility[entry.campaignId];
        return result && !result.eligible ? 3 : 2;
      }
      return 4; // rejected
    };
    return [...byId.values()].sort((a, b) => {
      const byRank = rank(a) - rank(b);
      if (byRank !== 0) return byRank;
      const aDeadline = parseDeadline(a.campaign?.applicationDeadline) ?? Infinity;
      const bDeadline = parseDeadline(b.campaign?.applicationDeadline) ?? Infinity;
      return aDeadline - bDeadline;
    });
  }, [campaigns, applications, eligibility]);

  const counts = useMemo(
    () => ({
      explore: entries.length,
      applied: entries.filter(
        (e) => e.application?.status === 'pending' || e.application?.status === 'rejected'
      ).length,
      selected: entries.filter((e) => e.application?.status === 'approved').length,
    }),
    [entries]
  );

  const visibleEntries = entries.filter((entry) => {
    if (filter === 'applied') {
      return (
        entry.application?.status === 'pending' ||
        entry.application?.status === 'rejected'
      );
    }
    if (filter === 'selected') return entry.application?.status === 'approved';
    return true;
  });

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((k) => (k === key ? '' : k)), 1600);
    } catch {
      setCopiedKey('');
    }
  };

  const toggleRow = (key: string) =>
    setExpandedRows((prev) => ({ ...prev, [key]: !prev[key] }));

  // ---------- Campaign Brief (approved participants only) ----------
  if (briefCampaignId) {
    const entry = entries.find((e) => e.campaignId === briefCampaignId);
    const campaign = entry?.campaign;
    const application = entry?.application;
    const isSelected = application?.status === 'approved';

    const backRow = (
      <div className="flex items-center gap-3.5">
        <button
          type="button"
          onClick={onCloseBrief}
          aria-label="Back to campaigns"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#262626] bg-[#121212] text-[#f4f4f4] transition-colors hover:border-[#F5B82E]"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <p className="cd-label text-[#a5a5a5]">Campaign brief</p>
      </div>
    );

    if (loading) {
      return (
        <div className="space-y-4">
          {backRow}
          <div className="cd-skeleton h-72 rounded-[26px] bg-[#121212]" aria-label="Loading brief" />
          <div className="cd-skeleton h-64 rounded-[26px] bg-[#121212]" />
        </div>
      );
    }

    // Security gate: the brief (and its private tasks) render only for
    // a creator with an approved application. Tasks are also only
    // fetched for approved campaigns in CreatorDashboard, and
    // firestore.rules gate campaignTasks reads to approved
    // participants + staff — opening this URL without approval shows
    // nothing private.
    if (!isSelected) {
      return (
        <div className="space-y-4">
          {backRow}
          <div className={`${cardClass} space-y-3 p-8 text-center`}>
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#262626] bg-[#171717] text-[#a5a5a5]">
              <Lock className="h-5 w-5" />
            </span>
            <h2 className="font-display text-lg font-bold text-[#f4f4f4]">
              Brief not available
            </h2>
            <p className="mx-auto max-w-[42ch] text-sm leading-relaxed text-[#a5a5a5]">
              This campaign brief is private and opens only for creators
              selected for the campaign.
            </p>
          </div>
        </div>
      );
    }

    const briefTasks = tasks
      .filter((t) => t.campaignId === briefCampaignId)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const briefSubmissions = submissions.filter(
      (s) => s.campaignId === briefCampaignId
    );
    const briefRewards = rewards.filter((r) => r.campaignId === briefCampaignId);
    const briefPosts = campaignPosts.filter(
      (p) => p.campaignId === briefCampaignId
    );
    const title = campaign?.title || application?.campaignTitle || 'Campaign';
    const brand = campaign?.projectName || '';

    const hasSubmission = briefSubmissions.length > 0;
    const hasApprovedSubmission = briefSubmissions.some((s) => s.status === 'approved');
    const hasPaidReward = briefRewards.some((r) => r.status === 'paid');
    const hasReward = briefRewards.some((r) => r.status !== 'cancelled');
    // Segment state derived from real submission/reward status.
    const segments: { label: string; state: 'done' | 'current' | 'upcoming' }[] = [
      { label: 'Selected', state: 'done' },
      {
        label: 'Post',
        state: hasSubmission ? 'done' : 'current',
      },
      {
        label: 'Review',
        state:
          hasApprovedSubmission || hasReward || hasPaidReward
            ? 'done'
            : hasSubmission
              ? 'current'
              : 'upcoming',
      },
      {
        label: 'Reward',
        state: hasPaidReward
          ? 'done'
          : hasApprovedSubmission || hasReward
            ? 'current'
            : 'upcoming',
      },
    ];

    return (
      <div className="space-y-4">
        {backRow}

        {/* Hero */}
        <section className={cardClass}>
          <CampaignBanner
            campaign={campaign}
            chip={<StatusChip dotClass="bg-[#F5B82E]" label="Selected" />}
          />
          <div className="space-y-[18px] p-[22px]">
            <LogoTitle campaign={campaign} title={title} brand={brand} />
            <RewardPool campaign={campaign} />
            <ol className="grid grid-cols-4 gap-2.5" aria-label="Campaign progress">
              {segments.map((segment) => (
                <li key={segment.label} className="min-w-0">
                  <span
                    aria-hidden="true"
                    className={`block h-[5px] rounded-full ${
                      segment.state === 'done'
                        ? 'bg-[#F5B82E]'
                        : segment.state === 'current'
                          ? 'bg-[#f4f4f4]'
                          : 'bg-[#262626]'
                    }`}
                  />
                  <span
                    className={`mt-2 block truncate text-[15px] font-bold ${
                      segment.state === 'upcoming'
                        ? 'text-[#a5a5a5]'
                        : 'text-[#f4f4f4]'
                    }`}
                  >
                    {segment.label}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {briefTasks.length === 0 ? (
          <section className={`${cardClass} space-y-2 p-8 text-center`}>
            <h3 className="font-display text-lg font-bold text-[#f4f4f4]">
              Brief coming soon
            </h3>
            <p className="mx-auto max-w-[44ch] text-sm leading-relaxed text-[#a5a5a5]">
              You&apos;re selected for this campaign. The team has not added
              the task brief yet. It will appear here as soon as it is ready.
            </p>
          </section>
        ) : (
          briefTasks.map((task) => {
            const taskSubs = briefSubmissions.filter((s) => s.taskId === task.taskId);
            const activeCount = taskSubs.filter((s) => s.status !== 'rejected').length;
            const approvedCount = taskSubs.filter((s) => s.status === 'approved').length;
            const revisionSub = taskSubs.find((s) => s.status === 'revision_requested');
            const deadlineMs = parseDeadline(task.deadline);
            const deadlinePassed = deadlineMs !== null && now > deadlineMs;
            const complete = approvedCount >= task.postsRequired;
            const canSubmit =
              !complete &&
              !deadlinePassed &&
              (Boolean(revisionSub) || activeCount < task.postsRequired);
            const taskCountdown = countdownLabel(task.deadline, now);
            const chips: { key: string; text: string }[] = [
              ...(task.hashtags || []).map((h) => ({
                key: `tag-${h}`,
                text: h.startsWith('#') ? h : `#${h}`,
              })),
              ...(task.mentions || []).map((m) => ({
                key: `mention-${m}`,
                text: m.startsWith('@') ? m : `@${m}`,
              })),
            ];
            const hasRules = Boolean(
              task.dos || task.donts || (task.referenceLinks && task.referenceLinks.length > 0)
            );
            return (
              <React.Fragment key={task.taskId}>
                {/* What to post */}
                <section className={`${cardClass} space-y-4 p-[22px]`}>
                  <div className="space-y-2">
                    <p className="cd-label text-[#a5a5a5]">What to post</p>
                    <h3 className="font-display text-lg font-bold text-[#f4f4f4]">
                      {task.title}
                    </h3>
                    <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#a5a5a5]">
                      <span>
                        {approvedCount}/{task.postsRequired} posts approved ·{' '}
                        {task.postsRequired} required
                      </span>
                      {taskCountdown && (
                        <span className={deadlinePassed ? 'text-rose-300' : ''}>
                          {taskCountdown}
                          {deadlineDateLabel(task.deadline)
                            ? ` · ${deadlineDateLabel(task.deadline)}`
                            : ''}
                        </span>
                      )}
                      {task.rewardAmount ? (
                        <span>
                          Reward {task.rewardAmount.toLocaleString()}{' '}
                          {task.rewardCurrency || 'USDC'}
                        </span>
                      ) : null}
                    </p>
                  </div>

                  {task.instructions && (
                    <p className="whitespace-pre-line text-[15px] leading-relaxed text-[#f4f4f4]">
                      {task.instructions}
                    </p>
                  )}

                  {chips.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap gap-2">
                        {chips.map((chip) => (
                          <button
                            key={chip.key}
                            type="button"
                            onClick={() => void copyText(`${task.taskId}-${chip.key}`, chip.text)}
                            aria-label={`Copy ${chip.text}`}
                            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#262626] bg-[#171717] px-4 py-2 text-sm font-semibold text-[#f4f4f4] transition-colors hover:border-[#F5B82E]"
                          >
                            {chip.text}
                            {copiedKey === `${task.taskId}-${chip.key}` ? (
                              <Check className="h-3.5 w-3.5 text-[#5fe08a]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 text-[#a5a5a5]" />
                            )}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(
                            `all-${task.taskId}`,
                            chips.map((c) => c.text).join(' ')
                          )
                        }
                        className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[#a5a5a5] hover:text-[#f4f4f4]"
                      >
                        {copiedKey === `all-${task.taskId}` ? (
                          <Check className="h-3.5 w-3.5 text-[#5fe08a]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === `all-${task.taskId}` ? 'Copied' : 'Copy all'}
                      </button>
                    </div>
                  )}
                </section>

                {/* Rules & files */}
                {hasRules && (
                  <section className={`${cardClass} p-[22px]`}>
                    <p className="cd-label text-[#a5a5a5]">Rules &amp; files</p>
                    <div className="mt-2 divide-y divide-[#262626]">
                      {task.dos && (
                        <div>
                          <button
                            type="button"
                            aria-expanded={Boolean(expandedRows[`dos-${task.taskId}`])}
                            onClick={() => toggleRow(`dos-${task.taskId}`)}
                            className="flex min-h-[52px] w-full items-center gap-3 py-2 text-left"
                          >
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#5fe08a]" />
                            <span className="flex-1 text-[16px] font-medium text-[#f4f4f4]">
                              Do
                            </span>
                            <ChevronRight
                              className={`h-4 w-4 shrink-0 text-[#a5a5a5] transition-transform ${
                                expandedRows[`dos-${task.taskId}`] ? 'rotate-90' : ''
                              }`}
                            />
                          </button>
                          {expandedRows[`dos-${task.taskId}`] && (
                            <p className="whitespace-pre-line pb-4 pl-[22px] text-sm leading-relaxed text-[#a5a5a5]">
                              {task.dos}
                            </p>
                          )}
                        </div>
                      )}
                      {task.donts && (
                        <div>
                          <button
                            type="button"
                            aria-expanded={Boolean(expandedRows[`donts-${task.taskId}`])}
                            onClick={() => toggleRow(`donts-${task.taskId}`)}
                            className="flex min-h-[52px] w-full items-center gap-3 py-2 text-left"
                          >
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-rose-300" />
                            <span className="flex-1 text-[16px] font-medium text-[#f4f4f4]">
                              Don&apos;t
                            </span>
                            <ChevronRight
                              className={`h-4 w-4 shrink-0 text-[#a5a5a5] transition-transform ${
                                expandedRows[`donts-${task.taskId}`] ? 'rotate-90' : ''
                              }`}
                            />
                          </button>
                          {expandedRows[`donts-${task.taskId}`] && (
                            <p className="whitespace-pre-line pb-4 pl-[22px] text-sm leading-relaxed text-[#a5a5a5]">
                              {task.donts}
                            </p>
                          )}
                        </div>
                      )}
                      {task.referenceLinks?.map((link, i) => (
                        <a
                          key={`${link.url}-${i}`}
                          href={link.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex min-h-[52px] items-center gap-3 py-2"
                        >
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-blue-400" />
                          <span className="min-w-0 flex-1 truncate text-[16px] font-medium text-[#f4f4f4]">
                            {link.label || 'Reference file'}
                          </span>
                          <ArrowUpRight className="h-4 w-4 shrink-0 text-[#a5a5a5]" />
                        </a>
                      ))}
                    </div>
                  </section>
                )}

                {/* Submit your post */}
                <section className={`${cardClass} space-y-4 p-[22px]`}>
                  <p className="cd-label text-[#a5a5a5]">Submit your post</p>
                  {taskSubs.length > 0 && (
                    <ul className="space-y-2">
                      {taskSubs.map((sub) => (
                        <li
                          key={sub.submissionId}
                          className="space-y-1.5 rounded-2xl border border-[#262626] bg-[#171717] p-3.5"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${submissionStatusClass(sub.status)}`}
                            >
                              {submissionStatusLabel(sub.status)}
                            </span>
                            <a
                              href={sub.postUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="min-w-0 flex-1 truncate text-sm text-[#F5B82E] hover:underline"
                            >
                              {sub.postUrl}
                            </a>
                          </div>
                          {sub.adminFeedback && (
                            <p className="text-xs leading-relaxed text-amber-200">
                              Admin note: {sub.adminFeedback}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {!hasWallet ? (
                    <div className="space-y-3 rounded-2xl border border-[#F5B82E]/35 bg-[#F5B82E]/10 p-4">
                      <p className="flex items-start gap-2 text-sm text-[#f4f4f4]">
                        <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-[#F5B82E]" />
                        Add your wallet address before submitting your post.
                      </p>
                      <button type="button" onClick={onAddWallet} className={goldPillClass}>
                        Add wallet
                      </button>
                    </div>
                  ) : complete ? (
                    <p className="flex items-center gap-2 text-sm font-medium text-[#5fe08a]">
                      <Check className="h-4 w-4" />
                      All required posts approved.
                    </p>
                  ) : deadlinePassed ? (
                    <p className="text-sm text-rose-300">
                      The submission deadline for this task has passed.
                    </p>
                  ) : canSubmit ? (
                    <form
                      className="space-y-3"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const ok = await onSubmitTask(
                          task,
                          revisionSub,
                          (postUrls[task.taskId] || '').trim()
                        );
                        if (ok) {
                          setPostUrls((prev) => ({ ...prev, [task.taskId]: '' }));
                        }
                      }}
                    >
                      <input
                        type="url"
                        inputMode="url"
                        value={postUrls[task.taskId] || ''}
                        onChange={(e) =>
                          setPostUrls((prev) => ({
                            ...prev,
                            [task.taskId]: e.target.value,
                          }))
                        }
                        placeholder="https://x.com/..."
                        aria-label={`X post link for ${task.title}`}
                        className="min-h-[56px] w-full rounded-2xl border border-[#262626] bg-[#171717] px-4 text-[15px] text-[#f4f4f4] placeholder:text-[#a5a5a5] focus:border-[#F5B82E] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={taskBusyId === task.taskId}
                        className={goldPillClass}
                      >
                        {taskBusyId === task.taskId
                          ? 'Submitting…'
                          : revisionSub
                            ? 'Resubmit for review'
                            : 'Submit for review'}
                      </button>
                      {revisionSub && (
                        <p className="text-xs text-amber-200">
                          Revision needed. Paste the updated post link and resubmit.
                        </p>
                      )}
                      {taskErrors[task.taskId] && (
                        <p className="text-sm text-rose-400">{taskErrors[task.taskId]}</p>
                      )}
                    </form>
                  ) : (
                    <p className="text-sm text-[#a5a5a5]">
                      Your submitted post is in review.
                    </p>
                  )}
                </section>
              </React.Fragment>
            );
          })
        )}

        {/* Legacy (non-task) submissions for this campaign */}
        {briefSubmissions.some((s) => !s.taskId) && (
          <section className={`${cardClass} space-y-3 p-[22px]`}>
            <p className="cd-label text-[#a5a5a5]">Your submissions</p>
            <ul className="space-y-2">
              {briefSubmissions
                .filter((s) => !s.taskId)
                .map((sub) => (
                  <li
                    key={sub.submissionId}
                    className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#262626] bg-[#171717] p-3.5"
                  >
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${submissionStatusClass(sub.status)}`}
                    >
                      {submissionStatusLabel(sub.status)}
                    </span>
                    <a
                      href={sub.postUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="min-w-0 flex-1 truncate text-sm text-[#F5B82E] hover:underline"
                    >
                      {sub.postUrl}
                    </a>
                    {sub.adminFeedback && (
                      <span className="w-full text-xs text-amber-200">
                        Admin note: {sub.adminFeedback}
                      </span>
                    )}
                  </li>
                ))}
            </ul>
          </section>
        )}

        {briefPosts.length > 0 && (
          <section className={`${cardClass} space-y-3 p-[22px]`}>
            <p className="cd-label text-[#a5a5a5]">Tracked posts</p>
            <ul className="space-y-2">
              {briefPosts.map((post) => (
                <li
                  key={post.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#262626] bg-[#171717] p-3.5 text-sm"
                >
                  <a
                    href={post.url}
                    target="_blank"
                    rel="noreferrer"
                    className="min-w-0 flex-1 truncate text-[#F5B82E] hover:underline"
                  >
                    View post on X
                  </a>
                  <span className="text-xs tabular-nums text-[#a5a5a5]">
                    {post.metrics?.views != null
                      ? `${post.metrics.views.toLocaleString()} views`
                      : '— views'}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  // ---------- Campaign list ----------
  const tabs: { id: CampaignFilter; label: string; count: number }[] = [
    { id: 'explore', label: 'Explore', count: counts.explore },
    { id: 'applied', label: 'Applied', count: counts.applied },
    { id: 'selected', label: 'Selected', count: counts.selected },
  ];

  const emptyCopy =
    filter === 'selected'
      ? {
          label: 'Selected',
          title: 'No selected campaigns yet',
          description:
            'When you are selected for a campaign, it will appear here with its brief.',
        }
      : filter === 'applied'
        ? {
            label: 'Applied',
            title: 'No applications yet',
            description: 'Apply to an open campaign and track its review here.',
          }
        : {
            label: 'Explore',
            title: 'No campaigns to explore yet',
            description: 'Check back soon for new campaigns.',
          };

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Campaigns"
        className="grid grid-cols-3 gap-1 rounded-full border border-[#262626] bg-[#121212] p-1"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={filter === t.id}
            onClick={() => onFilterChange(t.id)}
            className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-full px-2 text-[15px] font-bold transition-colors ${
              filter === t.id
                ? 'bg-[#F5B82E] text-[#1a1200]'
                : 'text-[#a5a5a5] hover:text-[#f4f4f4]'
            }`}
          >
            {t.label}
            <span
              className={`tabular-nums ${
                filter === t.id ? 'text-[#1a1200]/55' : 'text-[#a5a5a5]/70'
              }`}
            >
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2" aria-label="Loading campaigns">
          <div className="cd-skeleton h-[430px] rounded-[26px] bg-[#121212]" />
          <div className="cd-skeleton h-[430px] rounded-[26px] bg-[#121212]" />
        </div>
      ) : visibleEntries.length === 0 ? (
        <section className={`${cardClass} space-y-3 p-[22px]`}>
          <p className="cd-label text-[#a5a5a5]">{emptyCopy.label}</p>
          <h2 className="font-display text-xl font-extrabold text-[#f4f4f4]">
            {emptyCopy.title}
          </h2>
          <p className="text-sm leading-relaxed text-[#a5a5a5]">
            {emptyCopy.description}
          </p>
          {filter !== 'explore' && (
            <button
              type="button"
              onClick={() => onFilterChange('explore')}
              className={darkPillClass}
            >
              Explore campaigns
            </button>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {visibleEntries.map((entry) => {
            const camp = entry.campaign;
            const app = entry.application;
            const status = app?.status;
            const selected = status === 'approved';
            const pending = status === 'pending';
            const rejected = status === 'rejected';
            const title = camp?.title || app?.campaignTitle || 'Campaign';
            const brand = camp?.projectName || '';
            const result = eligibility[entry.campaignId];
            const notEligible = !app && isApprovedCreator && result && !result.eligible;
            const slotsKnown =
              camp !== undefined &&
              Number.isFinite(camp.maxSlots) &&
              camp.maxSlots > 0 &&
              Number.isFinite(camp.filledSlots);
            const remaining = slotsKnown
              ? Math.max(0, camp.maxSlots - camp.filledSlots)
              : null;
            const applyEndsIn = countdownShort(camp?.applicationDeadline, now);
            const applyDate = deadlineShortLabel(camp?.applicationDeadline);
            const deadlinePassed =
              parseDeadline(camp?.applicationDeadline) !== null &&
              now > (parseDeadline(camp?.applicationDeadline) as number);
            const selectedEndsIn = countdownShort(
              camp?.endDate || camp?.applicationDeadline,
              now
            );
            const campaignTasks = tasks.filter(
              (t) => t.campaignId === entry.campaignId
            );
            const postsRequired = campaignTasks.reduce(
              (sum, t) => sum + (t.postsRequired || 0),
              0
            );
            const postsApproved = submissions.filter(
              (s) => s.campaignId === entry.campaignId && s.status === 'approved'
            ).length;

            const chip = selected ? (
              <StatusChip dotClass="bg-[#F5B82E]" label="Selected" />
            ) : pending ? (
              <StatusChip dotClass="bg-[#F5B82E]" label="Under review" />
            ) : rejected ? (
              <StatusChip dotClass="bg-rose-400" label="Not selected" />
            ) : notEligible ? (
              <StatusChip dotClass="bg-rose-400" label="Not eligible" />
            ) : camp?.status === 'active' ? (
              <StatusChip dotClass="bg-[#5fe08a]" label="Live" />
            ) : camp ? (
              <StatusChip dotClass="bg-[#a5a5a5]" label="Upcoming" />
            ) : null;

            return (
              <article
                key={entry.campaignId}
                {...(selected
                  ? {
                      role: 'button' as const,
                      tabIndex: 0,
                      'aria-label': `Open brief for ${title}`,
                      onClick: () => onOpenBrief(entry.campaignId),
                      onKeyDown: (e: React.KeyboardEvent) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenBrief(entry.campaignId);
                        }
                      },
                    }
                  : {})}
                className={`${cardClass} flex flex-col ${
                  selected ? 'campaign-selected-card cursor-pointer' : ''
                }`}
              >
                <CampaignBanner campaign={camp} chip={chip} />
                <div className="flex flex-1 flex-col gap-[18px] p-[22px]">
                  <LogoTitle campaign={camp} title={title} brand={brand} />

                  {pending || rejected ? (
                    <>
                      <div className="border-t border-[#262626]" />
                      <ol className="space-y-5">
                        <TimelineStep
                          state="done"
                          title="Application sent"
                          subtitle="Waiting in the team's queue"
                        />
                        <TimelineStep
                          state={rejected ? 'done' : 'current'}
                          title="Team review"
                          subtitle={rejected ? 'Review complete' : 'In progress'}
                        />
                        {rejected ? (
                          <TimelineStep
                            state="rejected"
                            title="Not selected"
                            subtitle={app?.adminFeedback || 'You were not selected for this campaign'}
                          />
                        ) : (
                          <TimelineStep
                            state="upcoming"
                            title="Selection"
                            subtitle="You will get a notification"
                          />
                        )}
                      </ol>
                      {pending && app && (
                        <button
                          type="button"
                          onClick={() => onWithdraw(app)}
                          className={`${darkPillClass} mt-auto`}
                        >
                          Withdraw application
                        </button>
                      )}
                    </>
                  ) : selected ? (
                    <>
                      <RewardPool campaign={camp} />
                      <StatColumns
                        stats={[
                          { label: 'Status', value: 'Approved' },
                          { label: 'Ends in', value: selectedEndsIn || '—' },
                          {
                            label: 'Posts',
                            value: `${postsApproved} / ${postsRequired > 0 ? postsRequired : '—'}`,
                          },
                        ]}
                      />
                      <button
                        type="button"
                        className={`${goldPillClass} mt-auto`}
                        onClick={(e: React.MouseEvent) => {
                          e.stopPropagation();
                          onOpenBrief(entry.campaignId);
                        }}
                      >
                        Open brief
                        <ArrowRight className="h-5 w-5" />
                      </button>
                    </>
                  ) : (
                    <>
                      <RewardPool campaign={camp} />
                      <StatColumns
                        stats={[
                          {
                            label: 'Spots',
                            value:
                              slotsKnown && remaining !== null && camp
                                ? `${remaining} / ${camp.maxSlots}`
                                : '—',
                          },
                          { label: 'Ends in', value: applyEndsIn || '—' },
                          { label: 'Deadline', value: applyDate || '—' },
                        ]}
                      />
                      {notEligible ? (
                        result?.reason ? (
                          <p className="text-sm leading-relaxed text-[#a5a5a5]">
                            {result.reason}
                          </p>
                        ) : null
                      ) : remaining === 0 ? (
                        <button type="button" disabled className={`${darkPillClass} mt-auto`}>
                          Slots full
                        </button>
                      ) : deadlinePassed ? (
                        <button type="button" disabled className={`${darkPillClass} mt-auto`}>
                          Applications closed
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={
                            !isApprovedCreator ||
                            !camp ||
                            applyingId === entry.campaignId
                          }
                          onClick={() => camp && void onApply(camp)}
                          className={`${goldPillClass} mt-auto`}
                        >
                          {applyingId === entry.campaignId ? 'Applying…' : 'Apply now'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Plus,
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

function brandInitial(name: string): string {
  return (name.trim()[0] || 'A').toUpperCase();
}

/** Reward pool with thousands separators, e.g. 10,000 */
function formatReward(value: number): string {
  return value.toLocaleString(undefined, {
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
      return 'border-[#262626] bg-[#171717] text-[#f4f4f4]';
    case 'rejected':
      return 'border-rose-400/40 bg-rose-400/10 text-rose-300';
    default:
      return 'border-[#262626] bg-[#171717] text-[#a5a5a5]';
  }
}

const whitePillClass =
  'flex min-h-[56px] w-full items-center justify-center gap-2 rounded-full bg-white px-5 text-[15px] font-bold text-black transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 [html.light_&]:bg-[#0b0b0b] [html.light_&]:text-white';
const darkPillClass =
  'flex min-h-[56px] w-full items-center justify-center gap-2 rounded-full border border-[#262626] bg-transparent px-5 text-[15px] font-bold text-[#f4f4f4] transition-colors hover:border-white/40 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#262626]';
const cardClass =
  'overflow-hidden rounded-[24px] border border-[#262626] bg-[#121212]';
const labelClass = 'text-[11px] font-semibold uppercase tracking-[0.22em] text-[#a5a5a5]';

function StatusText({ dotClass, label }: { dotClass: string; label: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] text-[#a5a5a5]">
      <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
      {label}
    </span>
  );
}

function CampaignBanner({ campaign }: { campaign?: Campaign }) {
  return (
    <div className="relative h-[150px] shrink-0 overflow-hidden bg-black sm:h-[170px]">
      {campaign?.bannerUrl ? (
        <img
          src={campaign.bannerUrl}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <>
          {/* Fallback art: faint grid, soft gold glow, thin horizon arc.
              Gold appears only here and in small status dots. */}
          <div
            className="absolute inset-0"
            style={{
              backgroundImage:
                'linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)',
              backgroundSize: '72px 72px',
            }}
            aria-hidden="true"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 75% 62% at 50% 112%, rgba(245,184,46,0.28), rgba(245,184,46,0.07) 55%, transparent 75%)',
            }}
            aria-hidden="true"
          />
          <svg
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 400 150"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M-10 138 Q 200 92 410 138"
              fill="none"
              stroke="rgba(245,184,46,0.75)"
              strokeWidth="1.2"
            />
          </svg>
        </>
      )}
    </div>
  );
}

function LogoTitle({
  campaign,
  title,
  brand,
  status,
  large = false,
  onPlatform = false,
}: {
  campaign?: Campaign;
  title: string;
  brand: string;
  status?: React.ReactNode;
  large?: boolean;
  onPlatform?: boolean;
}) {
  const platforms = submittablePlatforms(campaign);
  const subtitle = [
    brand,
    ...platforms.map((p) => (onPlatform ? `on ${p}` : p)),
  ]
    .filter(Boolean)
    .join(' · ');
  const tileClass = large
    ? 'h-16 w-16 shrink-0 rounded-[18px]'
    : 'h-12 w-12 shrink-0 rounded-2xl';
  return (
    <div className="flex items-center gap-3.5">
      {campaign?.projectLogoUrl ? (
        <img
          src={campaign.projectLogoUrl}
          alt=""
          className={`${tileClass} bg-white object-cover`}
        />
      ) : (
        <span
          className={`${tileClass} flex items-center justify-center bg-white font-display font-extrabold text-black ${
            large ? 'text-2xl' : 'text-xl'
          }`}
        >
          {brandInitial(brand || title)}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <h2
          className={`font-display truncate font-bold leading-snug text-[#f4f4f4] ${
            large ? 'text-[22px]' : 'text-[18px]'
          }`}
        >
          {title}
        </h2>
        {subtitle && (
          <p className="mt-0.5 truncate text-sm text-[#a5a5a5]">{subtitle}</p>
        )}
      </div>
      {status}
    </div>
  );
}

/** Explore card reward: huge white number, gold currency accent. */
function RewardPool({ campaign }: { campaign?: Campaign }) {
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-display text-[clamp(48px,14vw,60px)] font-bold leading-none tracking-[-0.02em] tabular-nums text-[#f4f4f4]">
          {campaign && campaign.rewardPool > 0 ? formatReward(campaign.rewardPool) : '—'}
        </span>
        <span className="text-xl font-bold text-[#F5B82E]">
          {campaign?.currency || 'USDC'}
        </span>
      </p>
      <p className="mt-2.5 text-[15px] text-[#a5a5a5]">Reward pool</p>
    </div>
  );
}

/**
 * Explore spots meter. Total of 10 or less: one gold segment per
 * remaining spot. Above 10: a single thin gold progress bar.
 */
function SpotsMeter({ remaining, total }: { remaining: number; total: number }) {
  if (total <= 0) return null;
  if (total <= 10) {
    return (
      <div className="flex gap-1.5" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={`h-[5px] flex-1 rounded-full ${
              i < remaining ? 'bg-[#F5B82E]' : 'bg-[#2b2b2b]'
            }`}
          />
        ))}
      </div>
    );
  }
  const pct = Math.min(100, Math.max(0, (remaining / total) * 100));
  return (
    <div className="h-[5px] overflow-hidden rounded-full bg-[#2b2b2b]" aria-hidden="true">
      <div
        className="h-full rounded-full bg-[#F5B82E]"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function StatRows({
  stats,
}: {
  stats: { label: string; value: string }[];
}) {
  return (
    <dl>
      {stats.map((stat) => (
        <div
          key={stat.label}
          className="flex items-center justify-between gap-4 border-t border-[#262626] py-4"
        >
          <dt className="text-[15px] text-[#a5a5a5]">{stat.label}</dt>
          <dd className="text-[15px] font-bold tabular-nums text-[#f4f4f4]">
            {stat.value}
          </dd>
        </div>
      ))}
    </dl>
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
      {state === 'upcoming' ? (
        <span
          className="mt-[7px] h-2.5 w-2.5 shrink-0 rounded-full border border-[#a5a5a5]"
          aria-hidden="true"
        />
      ) : (
        <span
          className={`mt-[7px] h-2.5 w-2.5 shrink-0 rounded-full ${
            state === 'rejected' ? 'bg-rose-400' : 'bg-white [html.light_&]:bg-[#0b0b0b]'
          }`}
          aria-hidden="true"
        />
      )}
      <div className="min-w-0">
        <p
          className={`text-[16px] font-bold leading-snug ${
            state === 'upcoming'
              ? 'text-[#a5a5a5]'
              : state === 'rejected'
                ? 'text-rose-300'
                : 'text-[#f4f4f4]'
          }`}
        >
          {title}
        </p>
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
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#262626] bg-[#121212] text-[#f4f4f4] transition-colors hover:border-white/40"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <p className="truncate text-[15px] text-[#a5a5a5]">
          {campaign?.projectName || 'Campaigns'}
        </p>
      </div>
    );

    if (loading) {
      return (
        <div className="space-y-6">
          {backRow}
          <div className="cd-skeleton h-40 rounded-[24px] bg-[#121212]" aria-label="Loading brief" />
          <div className="cd-skeleton h-64 rounded-[24px] bg-[#121212]" />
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
        <div className="space-y-6">
          {backRow}
          <div className="space-y-3 border-t border-[#262626] pt-10 text-center">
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

    const briefEndsIn = countdownShort(
      campaign?.endDate || campaign?.applicationDeadline,
      now
    );
    const briefMeta = [
      campaign && campaign.rewardPool > 0
        ? `${formatReward(campaign.rewardPool)} ${campaign.currency || 'USDC'} pool`
        : null,
      briefEndsIn ? `${briefEndsIn} left` : null,
    ]
      .filter(Boolean)
      .join(' · ');

    return (
      <div className="space-y-10">
        {backRow}

        {/* Brief header: gradient title, meta line, step segments.
            No hero card, no banner. */}
        <header className="space-y-6">
          <div className="space-y-3">
            <h2 className="bg-gradient-to-b from-white via-zinc-200 to-zinc-500 bg-clip-text font-display text-[clamp(34px,9vw,48px)] font-bold leading-[1.05] tracking-[-0.02em] text-transparent [html.light_&]:from-zinc-900 [html.light_&]:via-zinc-700 [html.light_&]:to-zinc-500">
              {title}
            </h2>
            {briefMeta && <p className="text-[15px] text-[#a5a5a5]">{briefMeta}</p>}
          </div>
          <ol className="grid grid-cols-4 gap-2.5" aria-label="Campaign progress">
            {segments.map((segment) => (
              <li key={segment.label} className="min-w-0">
                <span
                  aria-hidden="true"
                  className={`block h-[3px] rounded-full ${
                    segment.state === 'upcoming'
                      ? 'bg-[#262626]'
                      : 'bg-white [html.light_&]:bg-[#0b0b0b]'
                  }`}
                />
                <span
                  className={`mt-2.5 block truncate text-[15px] ${
                    segment.state === 'upcoming'
                      ? 'text-[#a5a5a5]'
                      : 'font-medium text-[#f4f4f4]'
                  }`}
                >
                  {segment.label}
                </span>
              </li>
            ))}
          </ol>
        </header>

        {briefTasks.length === 0 ? (
          <section className="space-y-2 border-t border-[#262626] pt-8">
            <h3 className="font-display text-lg font-bold text-[#f4f4f4]">
              Brief coming soon
            </h3>
            <p className="max-w-[44ch] text-sm leading-relaxed text-[#a5a5a5]">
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
                <section className="space-y-4">
                  <div className="space-y-2">
                    <p className={labelClass}>What to post</p>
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
                    <p className="whitespace-pre-line text-[16px] leading-relaxed text-[#f4f4f4]">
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
                            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#262626] bg-transparent px-4 py-2 text-sm font-medium text-[#f4f4f4] transition-colors hover:border-white/40"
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
                  <section>
                    <p className={labelClass}>Rules &amp; files</p>
                    <div className="mt-3 divide-y divide-[#262626] border-y border-[#262626]">
                      {task.dos && (
                        <div>
                          <button
                            type="button"
                            aria-expanded={Boolean(expandedRows[`dos-${task.taskId}`])}
                            onClick={() => toggleRow(`dos-${task.taskId}`)}
                            className="flex min-h-[52px] w-full items-center gap-3 py-2 text-left"
                          >
                            <span className="flex-1 text-[16px] font-medium text-[#f4f4f4]">
                              Do
                            </span>
                            <Plus
                              className={`h-4 w-4 shrink-0 text-[#a5a5a5] transition-transform ${
                                expandedRows[`dos-${task.taskId}`] ? 'rotate-45' : ''
                              }`}
                            />
                          </button>
                          {expandedRows[`dos-${task.taskId}`] && (
                            <p className="whitespace-pre-line pb-4 text-sm leading-relaxed text-[#a5a5a5]">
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
                            <span className="flex-1 text-[16px] font-medium text-[#f4f4f4]">
                              Don&apos;t
                            </span>
                            <Plus
                              className={`h-4 w-4 shrink-0 text-[#a5a5a5] transition-transform ${
                                expandedRows[`donts-${task.taskId}`] ? 'rotate-45' : ''
                              }`}
                            />
                          </button>
                          {expandedRows[`donts-${task.taskId}`] && (
                            <p className="whitespace-pre-line pb-4 text-sm leading-relaxed text-[#a5a5a5]">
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
                <section className="space-y-4">
                  <p className={labelClass}>Submit your post</p>
                  {taskSubs.length > 0 && (
                    <ul className="space-y-2">
                      {taskSubs.map((sub) => (
                        <li
                          key={sub.submissionId}
                          className="space-y-1.5 border-t border-[#262626] py-3.5"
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
                              className="min-w-0 flex-1 truncate text-sm text-[#f4f4f4] underline decoration-[#262626] underline-offset-4 hover:decoration-white/60"
                            >
                              {sub.postUrl}
                            </a>
                          </div>
                          {sub.adminFeedback && (
                            <p className="text-xs leading-relaxed text-[#a5a5a5]">
                              Admin note: {sub.adminFeedback}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {!hasWallet ? (
                    <div className="space-y-3 rounded-2xl border border-[#262626] p-4">
                      <p className="flex items-start gap-2 text-sm text-[#f4f4f4]">
                        <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-[#a5a5a5]" />
                        Add your wallet address before submitting your post.
                      </p>
                      <button type="button" onClick={onAddWallet} className={whitePillClass}>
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
                        placeholder="https://x.com/handle/status/..."
                        aria-label={`X post link for ${task.title}`}
                        className="min-h-[56px] w-full rounded-2xl border border-[#262626] bg-[#121212] px-4 text-[15px] text-[#f4f4f4] placeholder:text-[#a5a5a5] focus:border-white/40 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={taskBusyId === task.taskId}
                        className={whitePillClass}
                      >
                        {taskBusyId === task.taskId
                          ? 'Submitting…'
                          : revisionSub
                            ? 'Resubmit for review'
                            : 'Submit for review'}
                        <ArrowRight className="h-5 w-5" />
                      </button>
                      {revisionSub && (
                        <p className="text-xs text-[#a5a5a5]">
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
          <section className="space-y-3">
            <p className={labelClass}>Your submissions</p>
            <ul className="space-y-2">
              {briefSubmissions
                .filter((s) => !s.taskId)
                .map((sub) => (
                  <li
                    key={sub.submissionId}
                    className="flex flex-wrap items-center gap-2 border-t border-[#262626] py-3.5"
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
                      className="min-w-0 flex-1 truncate text-sm text-[#f4f4f4] underline decoration-[#262626] underline-offset-4 hover:decoration-white/60"
                    >
                      {sub.postUrl}
                    </a>
                    {sub.adminFeedback && (
                      <span className="w-full text-xs text-[#a5a5a5]">
                        Admin note: {sub.adminFeedback}
                      </span>
                    )}
                  </li>
                ))}
            </ul>
          </section>
        )}

        {briefPosts.length > 0 && (
          <section className="space-y-3">
            <p className={labelClass}>Tracked posts</p>
            <ul className="space-y-2">
              {briefPosts.map((post) => (
                <li
                  key={post.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-[#262626] py-3.5 text-sm"
                >
                  <a
                    href={post.url}
                    target="_blank"
                    rel="noreferrer"
                    className="min-w-0 flex-1 truncate text-[#f4f4f4] underline decoration-[#262626] underline-offset-4 hover:decoration-white/60"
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
  const tabs: { id: CampaignFilter; label: string }[] = [
    { id: 'explore', label: 'Explore' },
    { id: 'applied', label: 'Applied' },
    { id: 'selected', label: 'Selected' },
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
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Campaigns"
        className="flex gap-8 border-b border-[#262626]"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={filter === t.id}
            onClick={() => onFilterChange(t.id)}
            className={`-mb-px min-h-[48px] border-b-2 pb-3 text-[16px] transition-colors ${
              filter === t.id
                ? 'border-white font-semibold text-[#f4f4f4] [html.light_&]:border-[#0b0b0b]'
                : 'border-transparent font-medium text-[#a5a5a5] hover:text-[#f4f4f4]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2" aria-label="Loading campaigns">
          <div className="cd-skeleton h-[430px] rounded-[24px] bg-[#121212]" />
          <div className="cd-skeleton h-[430px] rounded-[24px] bg-[#121212]" />
        </div>
      ) : visibleEntries.length === 0 ? (
        <section className="space-y-3 py-6">
          <p className={labelClass}>{emptyCopy.label}</p>
          <h2 className="font-display text-xl font-bold text-[#f4f4f4]">
            {emptyCopy.title}
          </h2>
          <p className="text-sm leading-relaxed text-[#a5a5a5]">
            {emptyCopy.description}
          </p>
          {filter !== 'explore' && (
            <button
              type="button"
              onClick={() => onFilterChange('explore')}
              className={`${whitePillClass} max-w-xs`}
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

            const isExploreCard =
              filter === 'explore' && !selected && !pending && !rejected;
            const isFull = remaining === 0;

            const statusText = selected ? (
              <StatusText dotClass="bg-[#F5B82E]" label="Selected" />
            ) : pending ? (
              <StatusText dotClass="bg-[#F5B82E]" label="Under review" />
            ) : rejected ? (
              <StatusText dotClass="bg-rose-400" label="Not selected" />
            ) : notEligible ? (
              <StatusText dotClass="bg-rose-400" label="Not eligible" />
            ) : camp?.status === 'active' ? (
              <StatusText dotClass="bg-[#5fe08a]" label="Live" />
            ) : camp ? (
              <StatusText dotClass="bg-[#a5a5a5]" label="Upcoming" />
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
                className={`${
                  isExploreCard
                    ? 'relative overflow-hidden rounded-[26px] border border-[#262626] bg-[#121212] shadow-[inset_0_1px_0_rgba(245,184,46,0.22),inset_1px_0_0_rgba(245,184,46,0.10)]'
                    : cardClass
                } flex flex-col ${selected ? 'cursor-pointer' : ''}`}
              >
                {isExploreCard ? (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(ellipse 70% 45% at 0% 0%, rgba(245,184,46,0.13), transparent 65%)',
                    }}
                    aria-hidden="true"
                  />
                ) : (
                  <CampaignBanner campaign={camp} />
                )}
                <div
                  className={`relative flex flex-1 flex-col ${
                    isExploreCard ? 'gap-6 p-6' : 'gap-5 p-5 sm:p-[22px]'
                  }`}
                >
                  <LogoTitle
                    campaign={camp}
                    title={title}
                    brand={brand}
                    large={isExploreCard}
                    onPlatform={isExploreCard}
                    status={
                      isExploreCard && !notEligible && camp?.status === 'active'
                        ? null
                        : statusText
                    }
                  />

                  {pending || rejected ? (
                    <>
                      <div className="border-t border-[#262626]" />
                      <ol className="space-y-6">
                        <TimelineStep
                          state="done"
                          title="Application sent"
                          subtitle="The team has your request"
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
                            subtitle="We will notify you"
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
                      <div>
                        <h3 className="font-display text-[30px] font-bold leading-tight tracking-[-0.01em] text-[#f4f4f4]">
                          You&apos;re selected
                        </h3>
                        <p className="mt-1.5 text-[15px] text-[#a5a5a5]">
                          Your brief is ready. Read it and post on X.
                        </p>
                      </div>
                      <StatRows
                        stats={[
                          {
                            label: 'Reward pool',
                            value:
                              camp && camp.rewardPool > 0
                                ? `${formatReward(camp.rewardPool)} ${camp.currency || 'USDC'}`
                                : '—',
                          },
                          { label: 'Closes in', value: selectedEndsIn || '—' },
                          {
                            label: 'Posts',
                            value: `${postsApproved} of ${postsRequired > 0 ? postsRequired : '—'}`,
                          },
                        ]}
                      />
                      <button
                        type="button"
                        className={`${whitePillClass} mt-auto`}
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

                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-[15px] text-[#a5a5a5]">
                            Spots left
                          </span>
                          <span className="text-[15px] font-bold tabular-nums text-[#f4f4f4]">
                            {isFull
                              ? 'Full'
                              : slotsKnown && remaining !== null && camp
                                ? `${remaining} of ${camp.maxSlots}`
                                : '—'}
                          </span>
                        </div>
                        {slotsKnown && remaining !== null && camp && (
                          <SpotsMeter remaining={remaining} total={camp.maxSlots} />
                        )}
                      </div>

                      {notEligible && result?.reason && (
                        <p className="text-sm leading-relaxed text-[#a5a5a5]">
                          {result.reason}
                        </p>
                      )}

                      <div className="mt-auto grid grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)] items-center gap-4 pt-1">
                        <div className="min-w-0">
                          <p className="truncate text-xl font-bold tabular-nums text-[#f4f4f4]">
                            {applyEndsIn || '—'}
                          </p>
                          <p className="mt-0.5 truncate text-sm text-[#a5a5a5]">
                            {deadlinePassed ? 'deadline passed' : 'left to apply'}
                          </p>
                        </div>
                        {notEligible && !isFull ? (
                          <span aria-hidden="true" />
                        ) : isFull ? (
                          <button
                            type="button"
                            disabled
                            className={darkPillClass}
                          >
                            Full
                          </button>
                        ) : deadlinePassed ? (
                          <button
                            type="button"
                            disabled
                            className={darkPillClass}
                          >
                            Closed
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
                            className={whitePillClass}
                          >
                            {applyingId === entry.campaignId
                              ? 'Applying…'
                              : 'Apply now'}
                            <ArrowRight className="h-5 w-5" />
                          </button>
                        )}
                      </div>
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

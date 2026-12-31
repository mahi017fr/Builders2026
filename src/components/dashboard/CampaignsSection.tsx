import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Lock,
  Sparkles,
  Users,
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
import { Button, EmptyState, inputBaseClass } from '../ui/Primitives';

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

function countdownLabel(value: string | undefined, now: number): string | null {
  const ms = parseDeadline(value);
  if (ms === null) return null;
  const diff = ms - now;
  if (diff <= 0) return 'Deadline passed';
  const minutes = Math.floor(diff / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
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
      return 'border-white/[0.12] bg-white/[0.05] text-zinc-300';
  }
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
    onOpenDirectory,
  } = props;

  const [now, setNow] = useState(() => Date.now());
  const [copiedKey, setCopiedKey] = useState('');
  const [postUrls, setPostUrls] = useState<Record<string, string>>({});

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

  // ---------- Campaign Brief (approved participants only) ----------
  if (briefCampaignId) {
    const entry = entries.find((e) => e.campaignId === briefCampaignId);
    const campaign = entry?.campaign;
    const application = entry?.application;
    const isSelected = application?.status === 'approved';

    const backButton = (
      <button
        type="button"
        onClick={onCloseBrief}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.03] px-4 py-2 text-sm font-semibold text-zinc-200 transition-colors hover:bg-white/[0.07]"
      >
        <ArrowLeft className="h-4 w-4" />
        Campaigns
      </button>
    );

    if (loading) {
      return (
        <div className="space-y-4">
          {backButton}
          <div className="cd-skeleton h-44 rounded-3xl bg-[#121212]" aria-label="Loading brief" />
          <div className="cd-skeleton h-64 rounded-3xl bg-[#121212]" />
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
          {backButton}
          <div className="rounded-3xl border border-white/[0.08] bg-[#111115] p-8 text-center space-y-3">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.04] text-zinc-300">
              <Lock className="h-5 w-5" />
            </span>
            <h2 className="font-display text-lg font-bold text-white">
              Brief not available
            </h2>
            <p className="mx-auto max-w-[42ch] text-sm leading-relaxed text-zinc-400">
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
    const earliestTaskDeadline = briefTasks
      .map((t) => t.deadline)
      .filter(Boolean)
      .sort()[0];
    const briefDeadline = earliestTaskDeadline || campaign?.endDate;
    const briefCountdown = countdownLabel(briefDeadline, now);
    const briefDeadlineDate = deadlineDateLabel(briefDeadline);

    const hasSubmission = briefSubmissions.length > 0;
    const hasApprovedSubmission = briefSubmissions.some((s) => s.status === 'approved');
    const hasPaidReward = briefRewards.some((r) => r.status === 'paid');
    const hasReward = briefRewards.some((r) => r.status !== 'cancelled');
    // Step index that is "current"; earlier steps are done.
    const currentStep = hasPaidReward
      ? 5
      : hasApprovedSubmission || hasReward
        ? 4
        : hasSubmission
          ? 3
          : 1;
    const steps = ['Selected', 'Create post', 'Submit link', 'Review', 'Rewarded'];

    return (
      <div className="space-y-5">
        {backButton}

        {/* Hero */}
        <section className="campaign-selected-card relative overflow-hidden rounded-3xl bg-[#111115] p-5 sm:p-7">
          <div className="relative space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F5B82E]/50 bg-[#F5B82E]/10 px-3 py-1 text-xs font-bold text-[#F5B82E]">
              <Sparkles className="h-3.5 w-3.5" />
              You&apos;re selected
            </span>
            <div className="flex items-start gap-4">
              {campaign?.projectLogoUrl ? (
                <img
                  src={campaign.projectLogoUrl}
                  alt=""
                  className="h-14 w-14 shrink-0 rounded-2xl border border-white/[0.1] object-cover"
                />
              ) : (
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#F5B82E]/40 bg-[#F5B82E]/10 font-display text-xl font-extrabold text-[#F5B82E]">
                  {brandInitial(brand || title)}
                </span>
              )}
              <div className="min-w-0">
                {brand && (
                  <p className="text-sm font-semibold text-zinc-400">{brand}</p>
                )}
                <h2 className="font-display text-2xl font-extrabold leading-tight text-white sm:text-3xl">
                  {title}
                </h2>
              </div>
            </div>
            {(campaign?.projectDescription ||
              campaign?.projectWebsite ||
              campaign?.projectXUrl ||
              campaign?.projectTelegram ||
              campaign?.projectDiscord) && (
              <div className="space-y-2">
                {campaign?.projectDescription && (
                  <p className="max-w-[65ch] text-sm leading-relaxed text-zinc-400">
                    {campaign.projectDescription}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ['Website', campaign?.projectWebsite],
                    ['X', campaign?.projectXUrl],
                    [
                      'Telegram',
                      campaign?.projectTelegram
                        ? campaign.projectTelegram.startsWith('http')
                          ? campaign.projectTelegram
                          : `https://t.me/${campaign.projectTelegram.replace(/^@/, '')}`
                        : undefined,
                    ],
                    [
                      'Discord',
                      campaign?.projectDiscord?.startsWith('http')
                        ? campaign.projectDiscord
                        : undefined,
                    ],
                  ]
                    .filter(([, url]) => Boolean(url))
                    .map(([label, url]) => (
                      <a
                        key={label as string}
                        href={url as string}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-full border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-zinc-200"
                      >
                        {label} ↗
                      </a>
                    ))}
                  {campaign?.projectCategory && (
                    <span className="rounded-full border border-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-zinc-500">
                      {campaign.projectCategory}
                    </span>
                  )}
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {campaign && campaign.rewardPool > 0 ? (
                <p className="flex items-baseline gap-2">
                  <span className="font-display text-3xl font-extrabold tabular-nums text-white">
                    {campaign.rewardPool.toLocaleString()}
                  </span>
                  <span className="rounded-md border border-[#F5B82E]/50 bg-[#F5B82E]/10 px-2 py-0.5 text-xs font-bold text-[#F5B82E]">
                    {campaign.currency || 'USDC'}
                  </span>
                  <span className="text-xs text-zinc-500">reward pool</span>
                </p>
              ) : (
                <p className="text-sm text-zinc-400">Reward: —</p>
              )}
              {briefCountdown && (
                <p className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-300">
                  <Clock className="h-4 w-4 text-[#F5B82E]" />
                  {briefCountdown}
                  {briefDeadlineDate ? (
                    <span className="text-zinc-500">· {briefDeadlineDate}</span>
                  ) : null}
                </p>
              )}
            </div>

            {/* Step tracker */}
            <ol className="grid grid-cols-5 gap-1 pt-2" aria-label="Campaign progress">
              {steps.map((label, i) => {
                const done = i < currentStep;
                const current = i === currentStep;
                return (
                  <li key={label} className="relative flex flex-col items-center gap-1.5 text-center">
                    {i > 0 && (
                      <span
                        aria-hidden="true"
                        className={`absolute right-1/2 top-3.5 h-px w-full ${
                          i <= currentStep ? 'bg-[#F5B82E]/70' : 'bg-white/[0.12]'
                        }`}
                      />
                    )}
                    <span
                      className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full border text-[11px] font-bold ${
                        done
                          ? 'border-[#F5B82E] bg-[#F5B82E] text-[#1a1200]'
                          : current
                            ? 'border-[#F5B82E] bg-[#111115] text-[#F5B82E]'
                            : 'border-white/[0.15] bg-[#111115] text-zinc-500'
                      }`}
                    >
                      {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                    </span>
                    <span
                      className={`text-[10px] font-semibold leading-tight sm:text-[11px] ${
                        done || current ? 'text-zinc-100' : 'text-zinc-500'
                      }`}
                    >
                      {label}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {briefTasks.length === 0 ? (
          <section className="rounded-3xl border border-white/[0.08] bg-[#111115] p-8 text-center space-y-2">
            <h3 className="font-display text-lg font-bold text-white">
              Brief coming soon
            </h3>
            <p className="mx-auto max-w-[44ch] text-sm leading-relaxed text-zinc-400">
              You&apos;re selected for this campaign. The team has not added
              the task brief yet — it will appear here as soon as it is ready.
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
            return (
              <section
                key={task.taskId}
                className="rounded-3xl border border-white/[0.08] bg-[#111115] p-5 sm:p-6 space-y-5"
              >
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-bold text-white">{task.title}</h3>
                  <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-400">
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
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">
                      Instructions
                    </h4>
                    <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-200">
                      {task.instructions}
                    </p>
                  </div>
                )}

                {chips.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">
                        Required hashtags &amp; mentions
                      </h4>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(
                            `all-${task.taskId}`,
                            chips.map((c) => c.text).join(' ')
                          )
                        }
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-white/[0.1] px-3 py-1 text-xs font-semibold text-zinc-200 hover:bg-white/[0.06]"
                      >
                        {copiedKey === `all-${task.taskId}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-300" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === `all-${task.taskId}` ? 'Copied' : 'Copy all'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {chips.map((chip) => (
                        <button
                          key={chip.key}
                          type="button"
                          onClick={() => void copyText(`${task.taskId}-${chip.key}`, chip.text)}
                          aria-label={`Copy ${chip.text}`}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#F5B82E]/35 bg-[#F5B82E]/[0.07] px-3.5 py-1.5 text-sm font-semibold text-[#F5B82E] hover:bg-[#F5B82E]/[0.14]"
                        >
                          {chip.text}
                          {copiedKey === `${task.taskId}-${chip.key}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-300" />
                          ) : (
                            <Copy className="h-3.5 w-3.5 opacity-70" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {(task.dos || task.donts) && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {task.dos && (
                      <div className="rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.05] p-4 space-y-1.5">
                        <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-300">
                          Do
                        </h4>
                        <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-200">
                          {task.dos}
                        </p>
                      </div>
                    )}
                    {task.donts && (
                      <div className="rounded-2xl border border-rose-400/25 bg-rose-400/[0.05] p-4 space-y-1.5">
                        <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-rose-300">
                          Don&apos;t
                        </h4>
                        <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-200">
                          {task.donts}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {task.referenceLinks && task.referenceLinks.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">
                      Reference links
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {task.referenceLinks.map((link, i) => (
                        <a
                          key={`${link.url}-${i}`}
                          href={link.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] px-3.5 py-1.5 text-sm font-medium text-zinc-100 hover:bg-white/[0.08]"
                        >
                          {link.label || link.url}
                          <ExternalLink className="h-3.5 w-3.5 text-zinc-400" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Submit your post */}
                <div className="space-y-3 border-t border-white/[0.07] pt-5">
                  <h4 className="font-display text-base font-bold text-white">
                    Submit your post
                  </h4>
                  {taskSubs.length > 0 && (
                    <ul className="space-y-2">
                      {taskSubs.map((sub) => (
                        <li
                          key={sub.submissionId}
                          className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3.5 space-y-1.5"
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
                    <div className="flex flex-col gap-3 rounded-2xl border border-[#F5B82E]/35 bg-[#F5B82E]/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
                      <p className="flex items-start gap-2 text-sm text-amber-100">
                        <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-[#F5B82E]" />
                        Add your wallet address before submitting your post.
                      </p>
                      <Button size="sm" onClick={onAddWallet}>
                        Add wallet
                      </Button>
                    </div>
                  ) : complete ? (
                    <p className="flex items-center gap-2 text-sm font-medium text-emerald-300">
                      <Check className="h-4 w-4" />
                      All required posts approved.
                    </p>
                  ) : deadlinePassed ? (
                    <p className="text-sm text-rose-300">
                      The submission deadline for this task has passed.
                    </p>
                  ) : canSubmit ? (
                    <form
                      className="space-y-2.5"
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
                      <div className="flex flex-col gap-2.5 sm:flex-row">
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
                          placeholder="Paste your X post link"
                          aria-label={`X post link for ${task.title}`}
                          className={`${inputBaseClass} min-h-[48px] flex-1`}
                        />
                        <Button
                          type="submit"
                          disabled={taskBusyId === task.taskId}
                          className="campaign-gold-btn min-h-[48px] w-full sm:w-auto"
                        >
                          {taskBusyId === task.taskId
                            ? 'Submitting…'
                            : revisionSub
                              ? 'Resubmit'
                              : 'Submit'}
                        </Button>
                      </div>
                      {revisionSub && (
                        <p className="text-xs text-amber-200">
                          Revision needed — paste the updated post link and resubmit.
                        </p>
                      )}
                      {taskErrors[task.taskId] && (
                        <p className="text-sm text-rose-400">{taskErrors[task.taskId]}</p>
                      )}
                    </form>
                  ) : (
                    <p className="text-sm text-zinc-400">
                      Your submitted post is in review.
                    </p>
                  )}
                </div>
              </section>
            );
          })
        )}

        {/* Legacy (non-task) submissions for this campaign */}
        {briefSubmissions.some((s) => !s.taskId) && (
          <section className="rounded-3xl border border-white/[0.08] bg-[#111115] p-5 sm:p-6 space-y-3">
            <h3 className="font-display text-base font-bold text-white">Your submissions</h3>
            <ul className="space-y-2">
              {briefSubmissions
                .filter((s) => !s.taskId)
                .map((sub) => (
                  <li
                    key={sub.submissionId}
                    className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3.5"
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
          <section className="rounded-3xl border border-white/[0.08] bg-[#111115] p-5 sm:p-6 space-y-3">
            <h3 className="font-display text-base font-bold text-white">Tracked posts</h3>
            <ul className="space-y-2">
              {briefPosts.map((post) => (
                <li
                  key={post.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3.5 text-sm"
                >
                  <a
                    href={post.url}
                    target="_blank"
                    rel="noreferrer"
                    className="min-w-0 flex-1 truncate text-[#F5B82E] hover:underline"
                  >
                    View post on X
                  </a>
                  <span className="text-xs tabular-nums text-zinc-400">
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

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Campaigns"
        className="grid grid-cols-3 gap-1 rounded-full border border-white/[0.08] bg-[#111115] p-1"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={filter === t.id}
            onClick={() => onFilterChange(t.id)}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-2 text-sm font-semibold transition-colors ${
              filter === t.id
                ? 'bg-[#F5B82E] text-[#1a1200]'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            {t.label}
            <span
              className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                filter === t.id
                  ? 'bg-black/15 text-[#1a1200]'
                  : 'bg-white/[0.07] text-zinc-300'
              }`}
            >
              {t.count}
            </span>
          </button>
        ))}
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onOpenDirectory}
          className="text-xs font-medium text-zinc-500 underline-offset-4 hover:text-zinc-300 hover:underline"
        >
          Open full directory
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2" aria-label="Loading campaigns">
          <div className="cd-skeleton h-56 rounded-3xl bg-[#121212]" />
          <div className="cd-skeleton h-56 rounded-3xl bg-[#121212]" />
        </div>
      ) : visibleEntries.length === 0 ? (
        <EmptyState
          title={
            filter === 'selected'
              ? 'No selected campaigns yet'
              : filter === 'applied'
                ? 'No applications yet'
                : 'No active or upcoming campaigns'
          }
          description={
            filter === 'selected'
              ? 'When you are selected for a campaign, it will appear here with its brief.'
              : filter === 'applied'
                ? 'Apply to an open campaign and track its review here.'
                : 'Check back soon for new AkatsukiLabs campaigns.'
          }
          actionLabel={filter !== 'explore' ? 'Explore campaigns' : undefined}
          onAction={filter !== 'explore' ? () => onFilterChange('explore') : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {visibleEntries.map((entry) => {
            const camp = entry.campaign;
            const app = entry.application;
            const status = app?.status;
            const selected = status === 'approved';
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
            const slotsPct =
              slotsKnown && remaining !== null
                ? Math.min(100, Math.max(0, (remaining / camp.maxSlots) * 100))
                : 0;
            const applyCountdown = countdownLabel(camp?.applicationDeadline, now);
            const applyDate = deadlineDateLabel(camp?.applicationDeadline);
            const deadlinePassed =
              parseDeadline(camp?.applicationDeadline) !== null &&
              now > (parseDeadline(camp?.applicationDeadline) as number);

            let button: React.ReactNode;
            if (selected) {
              button = (
                <Button
                  className="campaign-gold-btn min-h-[48px] w-full"
                  onClick={(e: React.MouseEvent) => {
                    e.stopPropagation();
                    onOpenBrief(entry.campaignId);
                  }}
                >
                  View Brief →
                </Button>
              );
            } else if (status === 'pending') {
              button = (
                <Button className="min-h-[48px] w-full" disabled>
                  Application under review
                </Button>
              );
            } else if (status === 'rejected') {
              button = (
                <Button className="min-h-[48px] w-full" disabled variant="secondary">
                  Not selected
                </Button>
              );
            } else if (notEligible) {
              button = (
                <div className="space-y-1.5">
                  <Button className="min-h-[48px] w-full" disabled variant="secondary">
                    Not eligible
                  </Button>
                  {result?.reason && (
                    <p className="text-center text-xs leading-relaxed text-zinc-500">
                      {result.reason}
                    </p>
                  )}
                </div>
              );
            } else if (remaining === 0) {
              button = (
                <Button className="min-h-[48px] w-full" disabled variant="secondary">
                  Slots full
                </Button>
              );
            } else if (deadlinePassed) {
              button = (
                <Button className="min-h-[48px] w-full" disabled variant="secondary">
                  Applications closed
                </Button>
              );
            } else {
              button = (
                <Button
                  className="campaign-gold-btn min-h-[48px] w-full"
                  disabled={!isApprovedCreator || !camp || applyingId === entry.campaignId}
                  onClick={() => camp && void onApply(camp)}
                >
                  {applyingId === entry.campaignId ? 'Applying…' : 'Apply'}
                </Button>
              );
            }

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
                className={`group relative flex flex-col gap-4 overflow-hidden rounded-[28px] bg-gradient-to-b from-[#17171c] to-[#0a0a0d] p-5 pb-0 transition-all duration-300 hover:-translate-y-1 hover:border-[#F5B82E]/40 hover:shadow-[0_20px_50px_-20px_rgba(245,184,46,0.35)] sm:p-6 ${
                  selected
                    ? 'campaign-selected-card cursor-pointer'
                    : 'border border-white/[0.08]'
                }`}
              >
                <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-transparent via-[#F5B82E] to-transparent opacity-80" />
                <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-[#F5B82E]/10 blur-3xl transition-opacity duration-300 group-hover:opacity-100" />
                <div className="flex items-start gap-3.5">
                  {camp?.projectLogoUrl ? (
                    <img
                      src={camp.projectLogoUrl}
                      alt=""
                      className="h-12 w-12 shrink-0 rounded-2xl border border-white/[0.1] object-cover"
                    />
                  ) : (
                    <span
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border font-display text-lg font-extrabold ${
                        selected
                          ? 'border-[#F5B82E]/50 bg-[#F5B82E]/10 text-[#F5B82E]'
                          : 'border-white/[0.12] bg-white/[0.04] text-zinc-200'
                      }`}
                    >
                      {brandInitial(brand || title)}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="min-w-0 truncate text-sm font-semibold text-zinc-300">
                        {brand || 'AkatsukiLabs campaign'}
                      </p>
                      {selected ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#F5B82E]/60 bg-[#F5B82E]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#F5B82E]">
                          ✦ You&apos;re selected
                        </span>
                      ) : status === 'pending' ? (
                        <span className="shrink-0 rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                          Under review
                        </span>
                      ) : status === 'rejected' ? (
                        <span className="shrink-0 rounded-full border border-white/[0.14] bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-bold text-zinc-400">
                          Not selected
                        </span>
                      ) : camp ? (
                        <span
                          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                            camp.status === 'active'
                              ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300'
                              : 'border-white/[0.14] bg-white/[0.05] text-zinc-300'
                          }`}
                        >
                          {camp.status === 'active' ? 'Active' : 'Upcoming'}
                        </span>
                      ) : null}
                    </div>
                    <h2 className="mt-1.5 font-display text-[21px] font-extrabold leading-snug tracking-tight text-white">
                      {title}
                    </h2>
                    {camp?.platforms && camp.platforms.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {camp.platforms.map((platform) => (
                          <span
                            key={platform}
                            className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-semibold text-zinc-300"
                          >
                            {platform}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {camp?.summary && (
                  <p className="line-clamp-2 text-sm leading-relaxed text-zinc-400">
                    {camp.summary}
                  </p>
                )}

                <div className="mt-auto space-y-3.5 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    {camp && camp.rewardPool > 0 ? (
                      <p className="flex items-baseline gap-2">
                        <span className="font-display text-[36px] font-extrabold tracking-tight leading-none tabular-nums text-white">
                          {camp.rewardPool.toLocaleString()}
                        </span>
                        <span className="rounded-md border border-[#F5B82E]/50 bg-[#F5B82E]/10 px-2 py-0.5 text-xs font-bold text-[#F5B82E]">
                          {camp.currency || 'USDC'}
                        </span>
                      </p>
                    ) : (
                      <p className="font-display text-2xl font-extrabold text-zinc-500">—</p>
                    )}
                    {applyCountdown && (
                      <p className="inline-flex items-center gap-1.5 pb-1 text-xs font-medium text-zinc-400">
                        <Clock className="h-3.5 w-3.5 text-[#F5B82E]" />
                        {applyCountdown}
                        {applyDate ? <span className="text-zinc-600">· {applyDate}</span> : null}
                      </p>
                    )}
                  </div>

                  {slotsKnown && remaining !== null ? (
                    <div className="space-y-1.5">
                      <div
                        className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={camp.maxSlots}
                        aria-valuenow={remaining}
                        aria-label={`${remaining} of ${camp.maxSlots} slots left`}
                      >
                        <div
                          className={`h-full rounded-full ${
                            remaining === 0 ? 'bg-zinc-600' : 'bg-[#F5B82E]'
                          }`}
                          style={{ width: `${slotsPct}%` }}
                        />
                      </div>
                      <p className="flex items-center gap-1.5 text-xs text-zinc-400">
                        <Users className="h-3.5 w-3.5" />
                        {remaining} of {camp.maxSlots} slots left
                      </p>
                    </div>
                  ) : (
                    <p className="flex items-center gap-1.5 text-xs text-zinc-500">
                      <Users className="h-3.5 w-3.5" />
                      Slots: —
                    </p>
                  )}

                  <div className="-mx-4 -mb-4 mt-1 rounded-b-[28px] bg-gradient-to-b from-[#f3e3bd] to-[#e7cf9b] p-3 [&_button]:!bg-transparent [&_button]:font-bold [&_button]:!text-[#1a1200] [&_button]:shadow-none">
                    {button}
                  </div>
                  {status === 'pending' && app && (
                    <button
                      type="button"
                      onClick={() => onWithdraw(app)}
                      className="mx-auto block text-xs font-medium text-zinc-500 underline-offset-4 hover:text-zinc-300 hover:underline"
                    >
                      Withdraw application
                    </button>
                  )}
                  {status === 'rejected' && app?.adminFeedback && (
                    <p className="text-center text-xs leading-relaxed text-zinc-500">
                      {app.adminFeedback}
                    </p>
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

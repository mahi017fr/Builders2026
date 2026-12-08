import React, { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Check,
  ClipboardCheck,
  FileSearch,
  LifeBuoy,
  Lock,
  LogOut,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { CreatorApplication } from '../../types/builders';
import { useToast } from '../ui/Primitives';

interface UnderReviewGateProps {
  application: CreatorApplication;
  onRefresh?: () => Promise<void> | void;
  onSignOut?: () => void;
}

type StepState = 'done' | 'active' | 'pending';

interface ReviewStep {
  title: string;
  caption: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

const REVIEW_STEPS: ReviewStep[] = [
  {
    title: 'Application submitted',
    caption: 'Your creator dossier is with our team.',
    icon: ClipboardCheck,
  },
  {
    title: 'X account verification',
    caption: 'We are checking your connected X profile.',
    icon: UserCheck,
  },
  {
    title: 'Telegram & dossier check',
    caption: 'We will confirm your contact and creator details.',
    icon: FileSearch,
  },
  {
    title: 'Dashboard unlocked',
    caption: 'Campaigns and rewards open after approval.',
    icon: Lock,
  },
];

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function handleFromUrl(value: string, host: string): string {
  if (!value) return '';
  try {
    const url = new URL(value);
    if (!url.hostname.toLowerCase().endsWith(host)) return '';
    return url.pathname.split('/').filter(Boolean)[0] || '';
  } catch {
    return '';
  }
}

function normalizeHandle(value: string): string {
  return value.trim().replace(/^@/, '').replace(/\/$/, '');
}

function resolveXHandle(application: CreatorApplication): string {
  return normalizeHandle(
    cleanText(application.xUsername) ||
      handleFromUrl(cleanText(application.xUrl), 'x.com') ||
      handleFromUrl(cleanText(application.xUrl), 'twitter.com')
  );
}

function resolveTelegramHandle(application: CreatorApplication): string {
  const telegram = cleanText(application.telegram);
  return normalizeHandle(handleFromUrl(telegram, 't.me') || telegram);
}

function resolveSubmittedAt(application: CreatorApplication): Date | null {
  const candidates = [application.updatedAt, application.createdAt];

  for (const candidate of candidates) {
    if (!candidate) continue;
    if (candidate instanceof Date && !Number.isNaN(candidate.getTime())) {
      return candidate;
    }
    if (typeof candidate.toDate === 'function') {
      const date = candidate.toDate();
      if (date instanceof Date && !Number.isNaN(date.getTime())) return date;
    }
    if (typeof candidate.toMillis === 'function') {
      const date = new Date(candidate.toMillis());
      if (!Number.isNaN(date.getTime())) return date;
    }
    if (typeof candidate.seconds === 'number') {
      const date = new Date(candidate.seconds * 1000);
      if (!Number.isNaN(date.getTime())) return date;
    }
    if (typeof candidate === 'number' || typeof candidate === 'string') {
      const date = new Date(candidate);
      if (!Number.isNaN(date.getTime())) return date;
    }
  }

  return null;
}

function activeStepIndex(status: string): number {
  switch (status.toLowerCase()) {
    case 'submitted':
    case 'pending':
    case 'verifying':
      return 1;
    case 'reviewing':
      return 2;
    case 'approved':
      return REVIEW_STEPS.length;
    default:
      return 1;
  }
}

function stepState(index: number, activeIndex: number): StepState {
  if (index < activeIndex) return 'done';
  if (index === activeIndex) return 'active';
  return 'pending';
}

function XIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
    </svg>
  );
}

export function UnderReviewGate({
  application,
  onRefresh,
  onSignOut,
}: UnderReviewGateProps) {
  const { showToast } = useToast();
  const [refreshing, setRefreshing] = useState(false);
  const statusRef = useRef(application.status);
  const mountedRef = useRef(true);

  useEffect(() => {
    statusRef.current = application.status;
  }, [application.status]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const activeIndex = activeStepIndex(application.status);
  const fullName =
    cleanText(application.fullName) || cleanText(application.displayName) || '—';
  const xHandle = resolveXHandle(application);
  const telegramHandle = resolveTelegramHandle(application);
  const submittedAt = resolveSubmittedAt(application);
  const submittedLabel = submittedAt
    ? submittedAt.toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '—';
  const xProfileUrl = cleanText(application.xUrl) ||
    (xHandle ? `https://x.com/${xHandle}` : '');

  const handleManualRefresh = async () => {
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
      // AuthContext already listens to creatorApplications/{uid} in
      // realtime. Give that listener a brief moment to unlock the
      // dashboard before reporting that the review is still pending.
      await new Promise((resolve) => window.setTimeout(resolve, 350));
      if (mountedRef.current && statusRef.current === 'pending') {
        showToast({
          type: 'info',
          title: 'Still under review',
          description:
            'Reviews are done manually. You will be unlocked automatically once approved.',
        });
      }
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  };

  return (
    <section className="relative isolate overflow-hidden bg-[#050507] text-zinc-100">
      <div className="relative z-10 mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
        <div
          className="under-review-enter flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#0D0D12] px-4 py-3 shadow-[0_10px_30px_rgba(0,0,0,0.10)] sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="flex min-w-0 items-center gap-2.5 text-sm font-medium text-zinc-300">
            <Lock className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
            <span>Creator Dashboard is locked until review approval</span>
          </p>
          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 self-start rounded-full border border-white/[0.08] bg-white/[0.03] px-4 text-sm font-semibold text-zinc-300 transition hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 sm:self-auto"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign Out
            </button>
          )}
        </div>

        <div
          className="under-review-enter relative overflow-hidden rounded-[28px] border border-amber-400/25 bg-[#0D0D12] p-6 shadow-[0_18px_50px_rgba(0,0,0,0.16)] sm:p-8 lg:p-10"
          style={{ animationDelay: '60ms' }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-10 h-44 w-44 rounded-full bg-amber-400/10 blur-3xl"
          />
          <div className="relative">
            <span className="relative inline-flex items-center gap-2.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-amber-300 shadow-[0_0_28px_rgba(255,179,0,0.14)]">
              <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-gradient-to-br from-[#FFC21A] to-[#FFB300]" />
              </span>
              Under review
            </span>

            <h1 className="mt-6 max-w-3xl font-display text-4xl font-semibold leading-[1.02] tracking-[-0.04em] text-white sm:text-5xl lg:text-6xl">
              Application <span className="text-amber-400">received.</span>
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-zinc-400 sm:text-lg">
              Our team is manually verifying your X account, Telegram contact
              and creator profile. Your dashboard unlocks automatically once
              you&apos;re approved.
            </p>
          </div>
        </div>

        <section
          aria-labelledby="under-review-progress-heading"
          aria-live="polite"
          className="under-review-enter rounded-[28px] border border-white/[0.08] bg-[#0D0D12] p-6 shadow-[0_18px_50px_rgba(0,0,0,0.14)] sm:p-8"
          style={{ animationDelay: '120ms' }}
        >
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-400">
            Review progress
          </p>
          <h2
            id="under-review-progress-heading"
            className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-white"
          >
            What we are checking
          </h2>

          <ol className="mt-8 grid gap-0 md:grid-cols-4 md:gap-5">
            {REVIEW_STEPS.map((step, index) => {
              const state = stepState(index, activeIndex);
              const StepIcon = step.icon;
              const isLast = index === REVIEW_STEPS.length - 1;

              return (
                <li
                  key={step.title}
                  className="relative flex gap-4 pb-7 last:pb-0 md:flex-col md:gap-0 md:pb-0"
                  aria-current={state === 'active' ? 'step' : undefined}
                >
                  {!isLast && (
                    <span
                      aria-hidden="true"
                      className={`absolute left-[21px] top-12 h-[calc(100%-3rem)] w-px md:left-[calc(50%+28px)] md:right-[calc(-50%+28px)] md:top-[21px] md:h-px md:w-auto ${
                        state === 'done' ? 'bg-amber-400' : 'bg-white/[0.08]'
                      }`}
                    />
                  )}

                  <span
                    className={`relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border md:mx-auto ${
                      state === 'done'
                        ? 'border-amber-400 bg-gradient-to-br from-[#FFC21A] to-[#FFB300] text-zinc-950 shadow-[0_0_24px_rgba(255,179,0,0.20)]'
                        : state === 'active'
                          ? 'border-amber-400 bg-amber-400/10 text-amber-300 shadow-[0_0_0_6px_rgba(255,179,0,0.08),0_0_28px_rgba(255,179,0,0.16)]'
                          : 'border-white/[0.12] bg-[#14141A] text-zinc-400'
                    }`}
                  >
                    {state === 'active' && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full border border-amber-400/50 motion-safe:animate-ping"
                      />
                    )}
                    {state === 'done' ? (
                      <Check className="relative h-5 w-5" aria-hidden={true} />
                    ) : (
                      <StepIcon className="relative h-5 w-5" aria-hidden={true} />
                    )}
                  </span>

                  <div className="min-w-0 pt-1 md:pt-4 md:text-center">
                    <h3
                      className={`text-sm font-semibold leading-snug ${
                        state === 'pending' ? 'text-zinc-400' : 'text-white'
                      }`}
                    >
                      {step.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                      {step.caption}
                    </p>
                    <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                      {state === 'done'
                        ? 'Done'
                        : state === 'active'
                          ? 'In progress'
                          : 'Pending'}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        <section
          aria-labelledby="under-review-submission-heading"
          className="under-review-enter rounded-[28px] border border-white/[0.08] bg-[#0D0D12] p-6 shadow-[0_18px_50px_rgba(0,0,0,0.14)] sm:p-8"
          style={{ animationDelay: '180ms' }}
        >
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-400">
            Your submission
          </p>
          <h2
            id="under-review-submission-heading"
            className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-white"
          >
            Details we received
          </h2>

          <dl className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-400">
                Full name
              </dt>
              <dd className="mt-1.5 break-words text-base font-medium text-zinc-100">
                {fullName}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-400">
                X handle
              </dt>
              <dd className="mt-1.5 flex min-w-0 items-center gap-2 break-all text-base font-medium text-zinc-100">
                <XIcon className="h-4 w-4 shrink-0 text-zinc-400" />
                <span>{xHandle ? `@${xHandle}` : '—'}</span>
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-400">
                Telegram handle
              </dt>
              <dd className="mt-1.5 break-all text-base font-medium text-zinc-100">
                {telegramHandle ? `@${telegramHandle}` : '—'}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-400">
                Submitted on
              </dt>
              <dd className="mt-1.5 break-words text-base font-medium text-zinc-100">
                {submittedLabel}
              </dd>
            </div>
          </dl>
        </section>

        <div
          className="under-review-enter flex flex-wrap items-center gap-3"
          style={{ animationDelay: '240ms' }}
        >
          {onRefresh && (
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshing}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#FFC21A] to-[#FFB300] px-6 text-sm font-bold text-zinc-950 shadow-[0_12px_32px_rgba(255,179,0,0.20)] transition hover:shadow-[0_16px_38px_rgba(255,179,0,0.26)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#050507] disabled:cursor-not-allowed disabled:opacity-60 motion-safe:hover:-translate-y-0.5"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? 'motion-safe:animate-spin' : ''}`}
                aria-hidden="true"
              />
              {refreshing ? 'Checking…' : 'Check Approval Status'}
            </button>
          )}

          <div className="flex items-center gap-2.5">
            {xProfileUrl && (
              <a
                href={xProfileUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="View your X profile"
                title="View your X profile"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.08] bg-[#14141A] text-zinc-300 transition hover:border-amber-400/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 motion-safe:hover:-translate-y-0.5"
              >
                <XIcon className="h-4 w-4" />
              </a>
            )}
            {telegramHandle && (
              <a
                href={`https://t.me/${telegramHandle}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open your Telegram profile"
                title="Open your Telegram profile"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.08] bg-[#14141A] text-zinc-300 transition hover:border-amber-400/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 motion-safe:hover:-translate-y-0.5"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>

        <section
          aria-labelledby="under-review-next-heading"
          className="under-review-enter rounded-[28px] border border-white/[0.08] bg-[#0D0D12] p-6 shadow-[0_18px_50px_rgba(0,0,0,0.14)] sm:p-8"
          style={{ animationDelay: '300ms' }}
        >
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-400">
            What happens next
          </p>
          <h2
            id="under-review-next-heading"
            className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-white"
          >
            While you wait
          </h2>

          <ul className="mt-6 space-y-4 text-sm leading-relaxed text-zinc-400 sm:text-base">
            <li className="flex gap-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-400/25 bg-amber-400/10 text-amber-300">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="pt-1.5">
                Approval unlocks your Creator Dashboard, campaigns and rewards.
              </span>
            </li>
            <li className="flex gap-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-400/25 bg-amber-400/10 text-amber-300">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="pt-1.5">
                Make sure your X profile is public and your Telegram username
                is correct.
              </span>
            </li>
            <li className="flex gap-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-400/25 bg-amber-400/10 text-amber-300">
                <LifeBuoy className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="pt-1.5">
                Need help? Contact us on Telegram.
              </span>
            </li>
          </ul>

          <p className="mt-6 flex items-center gap-2 border-t border-white/[0.08] pt-5 text-sm text-zinc-400">
            <BadgeCheck className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
            Reviews are done manually, and you&apos;ll be unlocked automatically
            once approved.
          </p>
        </section>
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none relative z-0 h-[clamp(4.25rem,12vw,9.5rem)] select-none overflow-hidden"
      >
        <p className="review-giant-word translate-y-[16%] text-center font-display font-bold leading-none whitespace-nowrap">
          Wishlist
        </p>
      </div>
    </section>
  );
}

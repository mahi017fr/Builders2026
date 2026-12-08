import React, { useEffect, useRef, useState } from 'react';
import { CreatorApplication } from '../../types/builders';
import { useToast } from '../ui/Primitives';

interface UnderReviewGateProps {
  application: CreatorApplication;
  onRefresh?: () => Promise<void> | void;
  onSignOut?: () => void;
}

const STATUS_STEPS = ['Submitted', 'Verifying', 'Unlocked'] as const;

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

function resolveXHandle(application: CreatorApplication): string {
  const handle =
    cleanText(application.xUsername) ||
    handleFromUrl(cleanText(application.xUrl), 'x.com') ||
    handleFromUrl(cleanText(application.xUrl), 'twitter.com');
  return handle.replace(/^@/, '').replace(/\/$/, '');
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

function HorizonArc() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative h-[120px] shrink-0 select-none overflow-hidden sm:h-[160px]"
    >
      <p
        className="review-giant-word absolute inset-x-0 bottom-8 translate-y-[28%] text-center font-display font-bold leading-none whitespace-nowrap sm:bottom-0"
        style={{ fontSize: 'clamp(3rem, 12vw, 9rem)' }}
      >
        Wishlist
      </p>

      <div
        className="absolute inset-x-0 bottom-8 h-40"
        style={{
          background:
            'radial-gradient(ellipse 62% 100% at 50% 100%, rgba(250, 204, 21, 0.18), rgba(217, 119, 6, 0.06) 55%, transparent 82%)',
        }}
      />

      <svg
        viewBox="0 0 1440 165"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 block h-[96px] w-full sm:h-[145px]"
      >
        <defs>
          <linearGradient
            id="underReviewHorizonCore"
            x1="0%"
            y1="0%"
            x2="100%"
            y2="0%"
          >
            <stop offset="0%" stopColor="#F59E0B" stopOpacity="0" />
            <stop offset="18%" stopColor="#D97706" stopOpacity="0.65" />
            <stop offset="50%" stopColor="#FEF08A" stopOpacity="1" />
            <stop offset="82%" stopColor="#D97706" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </linearGradient>
          <linearGradient
            id="underReviewHorizonAura"
            x1="0%"
            y1="0%"
            x2="100%"
            y2="0%"
          >
            <stop offset="0%" stopColor="#F59E0B" stopOpacity="0" />
            <stop offset="22%" stopColor="#F59E0B" stopOpacity="0.45" />
            <stop offset="50%" stopColor="#FACC15" stopOpacity="0.9" />
            <stop offset="78%" stopColor="#F59E0B" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </linearGradient>
          <filter
            id="underReviewArcGlowSm"
            x="-10%"
            y="-80%"
            width="120%"
            height="260%"
          >
            <feGaussianBlur stdDeviation="5" />
          </filter>
          <filter
            id="underReviewArcGlowLg"
            x="-10%"
            y="-120%"
            width="120%"
            height="340%"
          >
            <feGaussianBlur stdDeviation="14" />
          </filter>
        </defs>

        <path
          d="M -40 165 Q 720 -10 1480 165 L 1480 175 L -40 175 Z"
          fill="#000000"
        />
        <path
          d="M -40 165 Q 720 -10 1480 165"
          fill="none"
          stroke="url(#underReviewHorizonAura)"
          strokeWidth="18"
          filter="url(#underReviewArcGlowLg)"
          opacity="0.55"
        />
        <path
          d="M -40 165 Q 720 -10 1480 165"
          fill="none"
          stroke="url(#underReviewHorizonAura)"
          strokeWidth="6"
          filter="url(#underReviewArcGlowSm)"
          opacity="0.85"
        />
        <path
          d="M -40 165 Q 720 -10 1480 165"
          fill="none"
          stroke="url(#underReviewHorizonCore)"
          strokeWidth="2.2"
        />
      </svg>
    </div>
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

  const xHandle = resolveXHandle(application);
  const isApproved = application.status === 'approved';
  const activeStep = isApproved ? STATUS_STEPS.length : 1;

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
          description: "You'll be unlocked automatically once approved.",
        });
      }
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  };

  return (
    <section className="under-review-page relative isolate flex min-h-[calc(100dvh-84px)] flex-col overflow-hidden bg-black text-zinc-100">
      <div className="relative z-10 grid flex-1 place-items-center px-5 py-6 sm:px-6 sm:py-8 lg:py-6">
        <div className="under-review-enter flex w-full max-w-5xl flex-col items-center text-center">
          <p className="flex items-center gap-2.5 font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500 sm:text-[11px] sm:tracking-[0.22em]">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-amber-400 motion-safe:animate-pulse"
            />
            Under review
          </p>

          <h1 className="mt-4 font-display text-[32px] font-light leading-[1.1] tracking-[-0.03em] sm:mt-6 sm:text-5xl sm:leading-[1.03] lg:mt-5 lg:whitespace-nowrap lg:text-[clamp(56px,6vw,84px)]">
            <span className="block bg-gradient-to-b from-white via-zinc-200 to-zinc-300 bg-clip-text text-transparent lg:inline">
              Application
            </span>{' '}
            <span className="block bg-gradient-to-b from-zinc-300 via-zinc-400 to-zinc-500 bg-clip-text text-transparent lg:inline">
              received.
            </span>
          </h1>

          <p className="mt-3 max-w-[280px] text-sm leading-relaxed text-zinc-400 sm:mt-5 sm:max-w-lg sm:text-base lg:mt-4 lg:max-w-[520px]">
            We&apos;re verifying your X account. You&apos;ll be unlocked
            automatically once approved.
          </p>

          <ol
            aria-label="Review status"
            aria-live="polite"
            className="relative mt-6 grid w-[260px] max-w-full grid-cols-3 sm:mt-9 sm:w-full sm:max-w-md lg:mt-7 lg:w-[380px] lg:max-w-[380px]"
          >
            <span
              aria-hidden="true"
              className="absolute left-[16.666%] right-[16.666%] top-[2.5px] h-px bg-white/[0.08] sm:top-[3px]"
            />
            {STATUS_STEPS.map((label, index) => {
              const isDone = index < activeStep;
              const isActive = index === activeStep;

              return (
                <li
                  key={label}
                  className="relative z-10 flex flex-col items-center"
                  aria-current={isActive ? 'step' : undefined}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full sm:h-2 sm:w-2 ${
                      isDone
                        ? 'bg-white'
                        : isActive
                          ? 'bg-amber-400'
                          : 'bg-zinc-600'
                    }`}
                  />
                  <span
                    className={`mt-2 font-mono text-[9px] uppercase tracking-[0.14em] sm:mt-3 sm:text-[11px] sm:tracking-[0.18em] ${
                      isActive
                        ? 'text-zinc-100'
                        : isDone
                          ? 'text-zinc-300'
                          : 'text-zinc-500'
                    }`}
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>

          <p className="mt-5 inline-flex max-w-full items-center gap-2 text-[13px] text-zinc-400 sm:mt-7 sm:text-sm lg:mt-5">
            <XIcon className="h-3 w-3 shrink-0 text-zinc-300 sm:h-3.5 sm:w-3.5" />
            <span className="truncate">{xHandle ? `@${xHandle}` : '—'}</span>
          </p>

          <div className="mt-6 flex flex-nowrap items-center justify-center gap-2 sm:mt-8 sm:gap-3.5 lg:mt-6">
            {onRefresh && (
              <button
                type="button"
                onClick={() => void handleManualRefresh()}
                disabled={refreshing}
                className="inline-flex h-10 min-h-10 items-center justify-center whitespace-nowrap rounded-full bg-white px-[18px] text-[13px] font-semibold text-zinc-950 shadow-[0_0_24px_rgba(255,255,255,0.16)] transition-colors hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 disabled:cursor-not-allowed disabled:opacity-60 sm:h-11 sm:min-h-11 sm:px-6 sm:text-sm"
              >
                {refreshing ? 'Checking…' : 'Check Approval Status'}
              </button>
            )}
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex h-10 min-h-10 items-center justify-center whitespace-nowrap rounded-full border border-white/[0.14] bg-[#0B0B10]/90 px-[18px] text-[13px] font-medium text-zinc-200 transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 sm:h-11 sm:min-h-11 sm:px-6 sm:text-sm"
              >
                Sign Out
              </button>
            )}
          </div>
        </div>
      </div>

      <HorizonArc />
    </section>
  );
}

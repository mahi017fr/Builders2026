import React, { useEffect, useRef, useState } from 'react';
import { Check, Lock, LogOut, RefreshCw } from 'lucide-react';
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
    <section className="relative isolate flex min-h-[calc(100dvh-84px)] flex-col overflow-hidden bg-[#050507] text-zinc-100">
      <div className="relative z-10 grid flex-1 place-items-center px-4 py-6 sm:px-6">
        <div className="under-review-enter relative w-full max-w-xl rounded-[28px] border border-amber-400/25 bg-[#0D0D12] p-6 text-center shadow-[0_18px_50px_rgba(0,0,0,0.16)] sm:p-8">
          <div className="flex min-h-11 items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-amber-300 shadow-[0_0_28px_rgba(255,179,0,0.14)]">
              <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-gradient-to-br from-[#FFC21A] to-[#FFB300]" />
              </span>
              Under review
            </span>

            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold text-zinc-400 transition hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign Out
              </button>
            )}
          </div>

          <h1 className="mt-7 font-display text-4xl font-semibold leading-[1.02] tracking-[-0.04em] text-white sm:text-5xl">
            Application <span className="text-amber-400">received.</span>
          </h1>
          <p className="mx-auto mt-3 max-w-md text-base leading-relaxed text-zinc-400">
            We&apos;re verifying your X account. You&apos;ll be unlocked
            automatically once approved.
          </p>

          <ol
            aria-label="Review status"
            aria-live="polite"
            className="relative mx-auto mt-8 grid max-w-md grid-cols-3"
          >
            <span
              aria-hidden="true"
              className="absolute left-[16.666%] right-[16.666%] top-[13px] h-px bg-white/[0.08]"
            />
            <span
              aria-hidden="true"
              className="absolute left-[16.666%] top-[13px] h-px w-1/3 bg-amber-400"
            />
            {STATUS_STEPS.map((label, index) => {
              const isDone = index < activeStep;
              const isActive = index === activeStep;

              return (
                <li
                  key={label}
                  className="relative z-10 flex flex-col items-center gap-2"
                  aria-current={isActive ? 'step' : undefined}
                >
                  <span
                    className={`relative flex h-7 w-7 items-center justify-center rounded-full border ${
                      isDone
                        ? 'border-amber-400 bg-gradient-to-br from-[#FFC21A] to-[#FFB300] text-[#1a1200]'
                        : isActive
                          ? 'border-amber-400 bg-amber-400/10 shadow-[0_0_0_5px_rgba(255,179,0,0.08),0_0_24px_rgba(255,179,0,0.16)]'
                          : 'border-white/[0.12] bg-[#14141A] text-zinc-400'
                    }`}
                  >
                    {isDone ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : isActive ? (
                      <>
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full border border-amber-400/50 motion-safe:animate-ping"
                        />
                        <span
                          aria-hidden="true"
                          className="relative h-2.5 w-2.5 rounded-full bg-gradient-to-br from-[#FFC21A] to-[#FFB300]"
                        />
                      </>
                    ) : (
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      isActive
                        ? 'text-amber-300'
                        : isDone
                          ? 'text-zinc-100'
                          : 'text-zinc-400'
                    }`}
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>

          <div className="mt-7">
            <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3.5 py-2 text-sm font-medium text-zinc-300">
              <XIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <span className="truncate">{xHandle ? `@${xHandle}` : '—'}</span>
            </span>
          </div>

          {onRefresh && (
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshing}
              className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#FFC21A] to-[#FFB300] px-6 text-sm font-bold text-[#1a1200] shadow-[0_12px_32px_rgba(255,179,0,0.20)] transition hover:shadow-[0_16px_38px_rgba(255,179,0,0.26)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#050507] disabled:cursor-not-allowed disabled:opacity-60 motion-safe:hover:-translate-y-0.5 sm:w-auto"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? 'motion-safe:animate-spin' : ''}`}
                aria-hidden="true"
              />
              {refreshing ? 'Checking…' : 'Check Approval Status'}
            </button>
          )}
        </div>
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none relative z-0 h-[clamp(3.75rem,12vw,9.5rem)] shrink-0 select-none overflow-hidden"
      >
        <p className="review-giant-word translate-y-[18%] text-center font-display font-bold leading-none whitespace-nowrap">
          Wishlist
        </p>
      </div>
    </section>
  );
}

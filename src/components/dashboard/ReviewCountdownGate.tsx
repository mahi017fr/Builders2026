import React, { useEffect, useState } from 'react';
import { LogOut, RefreshCw, Send } from 'lucide-react';
import { CreatorApplication } from '../../types/builders';
import { Button, StatusLabel } from '../ui/Primitives';

interface ReviewCountdownGateProps {
  application: CreatorApplication;
  onRefresh?: () => Promise<void> | void;
  /** Sign out from inside the review card (the header bar above the
      gate was removed, so this is the only way out). */
  onSignOut?: () => void;
}

const REVIEW_WINDOW_MS = 24 * 60 * 60 * 1000;

function resolveSubmittedAtMs(application: CreatorApplication): number {
  const updated = application.updatedAt as any;
  if (updated && typeof updated.toMillis === 'function') {
    return updated.toMillis();
  }
  if (updated && typeof updated.seconds === 'number') {
    return updated.seconds * 1000;
  }
  const created = application.createdAt as any;
  if (created && typeof created.toMillis === 'function') {
    return created.toMillis();
  }
  if (created && typeof created.seconds === 'number') {
    return created.seconds * 1000;
  }
  return Date.now();
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function ReviewCountdownGate({
  application,
  onRefresh,
  onSignOut,
}: ReviewCountdownGateProps) {
  const submittedAtMs = resolveSubmittedAtMs(application);
  const deadlineMs = submittedAtMs + REVIEW_WINDOW_MS;

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [submittedAtMs]);

  const remainingMs = Math.max(0, deadlineMs - nowMs);
  const elapsedMs = Math.min(REVIEW_WINDOW_MS, Math.max(0, nowMs - submittedAtMs));
  const progressPct = Math.min(100, Math.max(2, Math.round((elapsedMs / REVIEW_WINDOW_MS) * 100)));

  const totalSeconds = Math.floor(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const handleManualRefresh = async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const estimatedCompletionText = new Date(deadlineMs).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const telegramHandle = (application.telegram || '').replace(/^@/, '');

  return (
    // 24h review hero — full-screen waitlist-style stage: golden silk
    // glow, giant heading, frosted glass card, socials, giant
    // background word. Inter font + silver word, exactly like the
    // reference; yellow accents go white in dark mode, stay amber in
    // light mode. The stage is edge-to-edge (no rounded card, no
    // max-width) so the giant word fits properly on mobile.
    <div className="relative overflow-hidden bg-black font-inter min-h-[100dvh] w-full flex flex-col">
        {/* Golden silk glow — layered blurred waves across the top.
            Golden (amber/yellow), never orange, to match the site theme. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute left-1/2 top-[-190px] h-[430px] w-[760px] -translate-x-1/2 rounded-full bg-amber-500/25 blur-[90px]" />
          <div className="absolute left-1/2 top-[-70px] h-[230px] w-[920px] -translate-x-1/2 -rotate-6 rounded-full bg-amber-400/20 blur-[70px]" />
          <div className="absolute left-1/2 top-[30px] h-[170px] w-[720px] -translate-x-1/2 rotate-6 rounded-full bg-yellow-500/15 blur-[60px]" />
          <div className="absolute left-1/2 top-[120px] h-[120px] w-[480px] -translate-x-1/2 rounded-full bg-yellow-300/10 blur-[50px]" />
        </div>

        <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 sm:px-8 pt-10 sm:pt-14 pb-6 text-center">
          {/* Giant heading — same font + metallic color style as the
              hero "Become a rewarded creator" headline (Outfit, metallic
              white→zinc gradient, shine). The hero itself is untouched. */}
          <div className="relative inline-block">
            <h1
              className="font-display font-normal tracking-[-0.03em] leading-[1.03] bg-gradient-to-b from-white via-zinc-200 to-zinc-500 bg-clip-text text-transparent"
              style={{
                fontSize: 'clamp(2.75rem, 5.6vw, 4.75rem)',
                textWrap: 'balance',
              }}
            >
              Under review!
            </h1>
            <span
              aria-hidden="true"
              className="hero-text-shine pointer-events-none select-none absolute inset-0 font-display font-normal tracking-[-0.03em] leading-[1.03]"
              style={{
                fontSize: 'clamp(2.75rem, 5.6vw, 4.75rem)',
                textWrap: 'balance',
              }}
            >
              Under review!
            </span>
          </div>

          {/* Frosted glass card — the countdown lives here */}
          <div className="mt-8 w-full max-w-lg rounded-3xl border border-white/10 bg-white/[0.06] backdrop-blur-xl p-6 sm:p-8 shadow-[0_24px_80px_rgba(0,0,0,0.55)]">
            <h2 className="font-inter text-lg sm:text-xl font-semibold text-white">
              Your spot is in line!
            </h2>
            <p className="mt-1.5 text-sm text-zinc-400 leading-relaxed">
              We&apos;re verifying your X handle, Telegram contact, and creator
              dossier. Your full Creator Dashboard unlocks automatically once
              you&apos;re approved.
            </p>

            {/* Ticking HH : MM : SS clock */}
            <div className="mt-6 grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="rounded-2xl bg-[#0D0D12] border border-white/[0.08] px-3 py-3.5">
                <p className="text-3xl sm:text-4xl font-bold text-amber-400 dark:text-white tabular-nums tracking-tight">
                  {pad2(hours)}
                </p>
                <p className="text-[10px] uppercase tracking-widest text-zinc-500 mt-1">
                  Hours
                </p>
              </div>
              <div className="rounded-2xl bg-[#0D0D12] border border-white/[0.08] px-3 py-3.5">
                <p className="text-3xl sm:text-4xl font-bold text-white tabular-nums tracking-tight">
                  {pad2(minutes)}
                </p>
                <p className="text-[10px] uppercase tracking-widest text-zinc-500 mt-1">
                  Minutes
                </p>
              </div>
              <div className="rounded-2xl bg-[#0D0D12] border border-white/[0.08] px-3 py-3.5">
                <p className="text-3xl sm:text-4xl font-bold text-amber-300 dark:text-white tabular-nums tracking-tight">
                  {pad2(seconds)}
                </p>
                <p className="text-[10px] uppercase tracking-widest text-zinc-500 mt-1">
                  Seconds
                </p>
              </div>
            </div>

            {/* 24h progress */}
            <div className="mt-5 space-y-2">
              <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-200 dark:from-white dark:via-white dark:to-white transition-all duration-700"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-zinc-500 tabular-nums">
                <span>{progressPct}% of 24h window elapsed</span>
                <span>Target: {estimatedCompletionText}</span>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <StatusLabel status={application.status} className="dark:text-white" />
              {onRefresh && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleManualRefresh()}
                  disabled={refreshing}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>{refreshing ? 'Checking...' : 'Check Approval Status'}</span>
                </Button>
              )}
            </div>

            {/* Sign Out lives inside the card — the header bar above
                the gate was removed, so this is the way out. */}
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="mt-4 inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            )}
          </div>

          {/* Socials — the creator's own X + Telegram */}
          <div className="mt-5 flex items-center gap-2.5">
            <a
              href={application.xUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="View X profile"
              className="flex items-center justify-center w-9 h-9 rounded-lg bg-white/[0.06] border border-white/10 text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
            >
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="w-4 h-4"
              >
                <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
              </svg>
            </a>
            {telegramHandle && (
              <a
                href={`https://t.me/${telegramHandle}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open Telegram"
                className="flex items-center justify-center w-9 h-9 rounded-lg bg-white/[0.06] border border-white/10 text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
              >
                <Send className="w-4 h-4" />
              </a>
            )}
          </div>
        </div>

        {/* Giant background word — silver, like the reference */}
        <div
          aria-hidden="true"
          className="pointer-events-none relative z-0 select-none overflow-hidden -mb-4 sm:-mb-8"
        >
          <p className="review-giant-word text-center font-inter font-bold leading-none whitespace-nowrap">
            Wishlist
          </p>
        </div>
      </div>
  );
}

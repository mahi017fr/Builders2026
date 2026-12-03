import React, { useEffect, useState } from 'react';
import {
  Clock,
  ExternalLink,
  Globe,
  Mail,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { CreatorApplication } from '../../types/builders';
import { Button, StatusLabel } from '../ui/Primitives';

interface ReviewCountdownGateProps {
  application: CreatorApplication;
  onRefresh?: () => Promise<void> | void;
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
    <div className="space-y-6">
      {/* 24h review hero — waitlist-style: dark stage, amber silk glow,
          pill badge, giant heading, frosted glass card, socials, giant
          background word. */}
      <div className="relative overflow-hidden rounded-3xl bg-black border border-white/[0.08]">
        {/* Amber silk glow — layered blurred waves across the top */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute left-1/2 top-[-190px] h-[430px] w-[760px] -translate-x-1/2 rounded-full bg-orange-500/25 blur-[90px]" />
          <div className="absolute left-1/2 top-[-70px] h-[230px] w-[920px] -translate-x-1/2 -rotate-6 rounded-full bg-amber-400/20 blur-[70px]" />
          <div className="absolute left-1/2 top-[30px] h-[170px] w-[720px] -translate-x-1/2 rotate-6 rounded-full bg-orange-600/15 blur-[60px]" />
          <div className="absolute left-1/2 top-[120px] h-[120px] w-[480px] -translate-x-1/2 rounded-full bg-yellow-300/10 blur-[50px]" />
        </div>

        <div className="relative z-10 flex flex-col items-center px-4 sm:px-8 pt-10 sm:pt-14 pb-6 text-center">
          {/* Pill badge */}
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/10 px-3 py-1 text-[11px] font-medium text-zinc-300">
            <Zap className="w-3 h-3 text-amber-400" />
            <span>
              {remainingMs > 0
                ? 'Under Review'
                : '24-Hour Window Reached · Finalizing Review'}
            </span>
          </div>

          {/* Giant heading */}
          <h1 className="mt-5 font-display text-5xl sm:text-6xl lg:text-7xl font-bold text-white tracking-tight leading-none">
            Under review!
          </h1>

          {/* Frosted glass card — the countdown lives here */}
          <div className="mt-8 w-full max-w-lg rounded-3xl border border-white/10 bg-white/[0.06] backdrop-blur-xl p-6 sm:p-8 shadow-[0_24px_80px_rgba(0,0,0,0.55)]">
            <h2 className="font-display text-lg sm:text-xl font-semibold text-white">
              Your spot is in line!
            </h2>
            <p className="mt-1.5 text-sm text-zinc-400 leading-relaxed">
              We&apos;re verifying your X handle, Telegram contact, and creator
              dossier. Your full Creator Dashboard unlocks automatically once
              you&apos;re approved.
            </p>

            {/* Ticking HH : MM : SS clock */}
            <div className="mt-6 grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="rounded-2xl bg-black/50 border border-white/[0.08] px-3 py-3.5">
                <p className="font-mono text-3xl sm:text-4xl font-bold text-amber-400 tabular-nums tracking-tight">
                  {pad2(hours)}
                </p>
                <p className="text-[10px] uppercase tracking-widest text-zinc-500 mt-1">
                  Hours
                </p>
              </div>
              <div className="rounded-2xl bg-black/50 border border-white/[0.08] px-3 py-3.5">
                <p className="font-mono text-3xl sm:text-4xl font-bold text-white tabular-nums tracking-tight">
                  {pad2(minutes)}
                </p>
                <p className="text-[10px] uppercase tracking-widest text-zinc-500 mt-1">
                  Minutes
                </p>
              </div>
              <div className="rounded-2xl bg-black/50 border border-white/[0.08] px-3 py-3.5">
                <p className="font-mono text-3xl sm:text-4xl font-bold text-amber-300 tabular-nums tracking-tight">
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
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-200 transition-all duration-700"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-zinc-500 font-mono tabular-nums">
                <span>{progressPct}% of 24h window elapsed</span>
                <span>Target: {estimatedCompletionText}</span>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <StatusLabel status={application.status} />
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

        {/* Giant background word */}
        <div
          aria-hidden="true"
          className="pointer-events-none relative z-0 select-none overflow-hidden -mb-4 sm:-mb-8"
        >
          <p
            className="text-center font-display font-bold leading-none whitespace-nowrap text-transparent"
            style={{
              fontSize: 'clamp(5.5rem, 20vw, 15rem)',
              WebkitTextStroke: '1px rgba(255,255,255,0.09)',
            }}
          >
            REVIEW
          </p>
        </div>
      </div>

      {/* Submitted Application Summary */}
      <div className="rounded-2xl bg-[#111115] border border-white/[0.08] p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-400" />
            <h2 className="font-display text-base font-semibold text-white">
              Submitted Creator Dossier
            </h2>
          </div>
          <span className="text-xs font-mono text-zinc-400">@{application.username}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
          <div className="rounded-xl bg-[#09090D] border border-white/[0.06] p-3.5 space-y-1">
            <p className="text-xs text-zinc-500">Full Name</p>
            <p className="text-zinc-100 font-medium truncate">{application.fullName}</p>
          </div>
          <div className="rounded-xl bg-[#09090D] border border-white/[0.06] p-3.5 space-y-1">
            <p className="text-xs text-zinc-500 flex items-center gap-1">
              <Mail className="w-3 h-3" /> Email
            </p>
            <p className="text-zinc-100 font-medium truncate">
              {application.email || 'Verified account email'}
            </p>
          </div>
          <div className="rounded-xl bg-[#09090D] border border-white/[0.06] p-3.5 space-y-1">
            <p className="text-xs text-zinc-500">X Account</p>
            <a
              href={application.xUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-amber-400 hover:underline font-medium inline-flex items-center gap-1 truncate max-w-full"
            >
              <span>{application.xUsername || application.xUrl}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>
          <div className="rounded-xl bg-[#09090D] border border-white/[0.06] p-3.5 space-y-1">
            <p className="text-xs text-zinc-500">Telegram</p>
            <p className="text-zinc-100 font-medium truncate">
              {application.telegram || '—'}
            </p>
          </div>
          <div className="rounded-xl bg-[#09090D] border border-white/[0.06] p-3.5 space-y-1">
            <p className="text-xs text-zinc-500 flex items-center gap-1">
              <Globe className="w-3 h-3" /> Country
            </p>
            <p className="text-zinc-100 font-medium truncate">{application.country}</p>
          </div>
          <div className="rounded-xl bg-[#09090D] border border-white/[0.06] p-3.5 space-y-1">
            <p className="text-xs text-zinc-500 flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> Niche & Followers
            </p>
            <p className="text-zinc-100 font-medium truncate">
              {application.audienceSummary} ({application.estimatedFollowers.toLocaleString()})
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import {
  Clock,
  ExternalLink,
  Globe,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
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

  return (
    <div className="space-y-6">
      {/* Main 24-Hour Countdown Card */}
      <div className="relative overflow-hidden rounded-2xl bg-[#0D0D12] border border-amber-400/25 p-6 sm:p-10 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
        {/* Subtle Golden Top Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-44"
          style={{
            background:
              'radial-gradient(ellipse 65% 85% at 50% 0%, rgba(250, 204, 21, 0.12), transparent 75%)',
          }}
        />

        <div className="relative z-10 flex flex-col items-center text-center space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-amber-400/10 border border-amber-400/25 px-3.5 py-1.5 text-xs font-medium text-amber-300">
            <Clock className="w-3.5 h-3.5" />
            <span>
              {remainingMs > 0
                ? '24-Hour Creator Review Countdown Active'
                : '24-Hour Window Reached · Finalizing Review'}
            </span>
          </div>

          <div className="space-y-2 max-w-xl">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Your Creator Application Is Under Review
            </h1>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Our review team is verifying your X handle, Telegram contact, and creator
              dossier. Once approved, your full Creator Dashboard unlocks automatically.
            </p>
          </div>

          {/* Ticking HH : MM : SS Clock */}
          <div className="grid grid-cols-3 gap-3 sm:gap-5 pt-1">
            <div className="rounded-xl bg-[#050507] border border-white/[0.08] px-5 sm:px-7 py-4 min-w-[88px] sm:min-w-[116px]">
              <p className="font-mono text-3xl sm:text-5xl font-bold text-amber-400 tabular-nums tracking-tight">
                {pad2(hours)}
              </p>
              <p className="text-[11px] uppercase tracking-widest text-zinc-500 mt-1">
                Hours
              </p>
            </div>
            <div className="rounded-xl bg-[#050507] border border-white/[0.08] px-5 sm:px-7 py-4 min-w-[88px] sm:min-w-[116px]">
              <p className="font-mono text-3xl sm:text-5xl font-bold text-white tabular-nums tracking-tight">
                {pad2(minutes)}
              </p>
              <p className="text-[11px] uppercase tracking-widest text-zinc-500 mt-1">
                Minutes
              </p>
            </div>
            <div className="rounded-xl bg-[#050507] border border-white/[0.08] px-5 sm:px-7 py-4 min-w-[88px] sm:min-w-[116px]">
              <p className="font-mono text-3xl sm:text-5xl font-bold text-amber-300 tabular-nums tracking-tight">
                {pad2(seconds)}
              </p>
              <p className="text-[11px] uppercase tracking-widest text-zinc-500 mt-1">
                Seconds
              </p>
            </div>
          </div>

          {/* 24h Progress Bar */}
          <div className="w-full max-w-lg space-y-2">
            <div className="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-200 transition-all duration-700"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-zinc-500 font-mono tabular-nums">
              <span>{progressPct}% of 24h window elapsed</span>
              <span>Target: {estimatedCompletionText}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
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

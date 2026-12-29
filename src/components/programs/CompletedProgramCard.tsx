import React, { useState } from 'react';
import { CalendarDays, CheckCircle2 } from 'lucide-react';
import { CompletedCampaign } from '../../types/builders';

/**
 * Public card for a COMPLETED campaign with its real results
 * (server-computed in api/completed-campaigns.ts). Same frosted
 * glass style as ProgramGlassCard; no apply action — completed
 * campaigns are results only. Active/upcoming campaigns are never
 * shown publicly.
 */

function shortDate(iso: string) {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function ProjectLogo({
  name,
  logoUrl,
  fallbackImage,
}: {
  name: string;
  logoUrl?: string;
  fallbackImage?: string;
}) {
  const [failed, setFailed] = useState(false);
  const initials =
    name
      .split(/\s+/)
      .map((w) => w[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'B';
  const src = logoUrl || fallbackImage;
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={`${name} logo`}
        onError={() => setFailed(true)}
        className="w-11 h-11 rounded-xl object-cover border border-white/[0.12] bg-white/[0.04] shrink-0"
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className="card-logo-tile w-11 h-11 rounded-xl border flex items-center justify-center font-display font-bold text-sm shrink-0"
    >
      {initials}
    </div>
  );
}

function ResultStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="font-mono text-base font-semibold text-white tabular-nums">
        {value}
      </p>
      <p className="text-[11px] text-zinc-500">{label}</p>
    </div>
  );
}

export function CompletedProgramCard({
  campaign,
  onViewResults,
}: {
  campaign: CompletedCampaign;
  onViewResults?: (campaign: CompletedCampaign) => void;
}) {
  const r = campaign.results;
  const fmt = (n: number) => n.toLocaleString();
  return (
    <article className="group relative rounded-[24px] bg-[#060609]/60 backdrop-blur-2xl px-6 py-5 sm:px-7 sm:py-6 flex flex-col justify-between overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.85)] transition-transform duration-200 hover:-translate-y-0.5">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[24px]"
        style={{
          padding: '1px',
          background:
            'linear-gradient(135deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.09) 50%, rgba(255,255,255,0.14) 100%)',
          WebkitMask:
            'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          maskComposite: 'exclude',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-8 top-0 h-16 bg-gradient-to-b from-white/[0.06] to-transparent blur-md"
      />

      <div className="relative z-10">
        <div className="flex items-center gap-3 min-w-0">
          <ProjectLogo
            name={campaign.projectName}
            logoUrl={campaign.projectLogoUrl}
            fallbackImage={campaign.bannerUrl}
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">
              {campaign.projectName}
            </p>
            <p className="text-[11.5px] text-zinc-500 truncate inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              Completed campaign
            </p>
          </div>
        </div>

        <h3 className="mt-4 text-[17px] sm:text-lg font-semibold text-zinc-100 leading-snug line-clamp-2">
          {campaign.title}
        </h3>

        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="w-3.5 h-3.5 card-accent-icon" />
            {shortDate(campaign.startDate)} – {shortDate(campaign.endDate)}
          </span>
        </div>

        <div className="mt-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400">
            Reward Paid
          </p>
          <p className="mt-1 font-display text-[2rem] font-bold text-white tracking-[-0.02em] leading-none tabular-nums">
            {fmt(r.rewardPaid)}
            <span className="text-xl font-medium text-zinc-300 ml-1.5">
              {campaign.currency}
            </span>
          </p>
        </div>

        <div className="h-px w-full bg-white/[0.12] my-4" />

        <div className="grid grid-cols-3 gap-3">
          <ResultStat label="Creators joined" value={fmt(r.creatorsJoined)} />
          <ResultStat label="Posts" value={fmt(r.posts)} />
          <ResultStat label="Views" value={fmt(r.views)} />
          <ResultStat label="Likes" value={fmt(r.likes)} />
          <ResultStat label="Replies" value={fmt(r.replies)} />
          <ResultStat label="Reposts" value={fmt(r.reposts)} />
        </div>
      </div>

      {onViewResults && (
        <div className="relative z-10 mt-5">
          <button
            type="button"
            onClick={() => onViewResults(campaign)}
            className="w-full rounded-full py-3 px-5 text-xs sm:text-sm font-semibold bg-white hover:bg-zinc-200 text-zinc-950 shadow-[0_0_24px_rgba(255,255,255,0.16)] transition-colors cursor-pointer"
          >
            View Results
          </button>
        </div>
      )}
    </article>
  );
}

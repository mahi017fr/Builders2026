import React, { useState } from 'react';
import { CalendarDays, CheckCircle2, Clock } from 'lucide-react';
import { Campaign, CampaignApplication } from '../../types/builders';

interface ProgramGlassCardProps {
  campaign: Campaign;
  existingApplication?: CampaignApplication;
  isApprovedCreator: boolean;
  onApply: (campaign: Campaign) => void;
  onViewBrief: (campaign: Campaign) => void;
  onOpenDashboard: () => void;
}

function shortDate(iso: string) {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/* Project logo as a picture: the real logo when the campaign has one,
   otherwise the campaign's own banner image as the tile picture.
   Initials are only the last resort when there is no image at all. */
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

export function ProgramGlassCard({
  campaign,
  existingApplication,
  isApprovedCreator,
  onApply,
  onViewBrief,
  onOpenDashboard,
}: ProgramGlassCardProps) {
  const remainingSpots = Math.max(0, campaign.maxSlots - campaign.filledSlots);
  const filledPct =
    campaign.maxSlots > 0
      ? Math.min(
          100,
          Math.round((campaign.filledSlots / campaign.maxSlots) * 100),
        )
      : 0;
  const perCreator =
    campaign.maxSlots > 0
      ? Math.round(campaign.rewardPool / campaign.maxSlots)
      : campaign.rewardPool;
  const todayStr = new Date().toISOString().slice(0, 10);
  const deadlinePassed = campaign.applicationDeadline < todayStr;
  const isOpenForApply =
    campaign.status === 'active' && remainingSpots > 0 && !deadlinePassed;

  const closedLabel =
    campaign.status === 'upcoming'
      ? 'Opens Soon · View Brief'
      : campaign.status === 'completed'
      ? 'Completed · View Brief'
      : remainingSpots === 0
      ? 'Spots Full · View Brief'
      : deadlinePassed
      ? 'Deadline Passed'
      : 'View Details';

  return (
    <article className="group relative rounded-[24px] bg-[#060609]/60 backdrop-blur-2xl px-6 py-5 sm:px-7 sm:py-6 flex flex-col justify-between overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.85)] transition-transform duration-200 hover:-translate-y-0.5">
      {/* Clean Frosted Glass Edge Highlight */}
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

      {/* Subtle Top Glass Specular Sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-8 top-0 h-16 bg-gradient-to-b from-white/[0.06] to-transparent blur-md"
      />

      <div className="relative z-10">
        {/* Project header: logo picture + project name */}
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
            <p className="text-[11.5px] text-zinc-500 truncate">
              {campaign.platforms.length > 0
                ? campaign.platforms.slice(0, 3).join(' · ')
                : 'Creator campaign'}
            </p>
          </div>
        </div>

        {/* Campaign title */}
        <h3 className="mt-4 text-[17px] sm:text-lg font-semibold text-zinc-100 leading-snug line-clamp-2">
          {campaign.title}
        </h3>

        {/* Reward pool — the number a creator looks for first */}
        <div className="mt-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400">
            Total Reward Pool
          </p>
          <p className="mt-1 font-display text-[2rem] font-bold text-white tracking-[-0.02em] leading-none tabular-nums">
            {campaign.rewardPool.toLocaleString()}
            <span className="text-xl font-medium text-zinc-300 ml-1.5">
              {campaign.currency}
            </span>
          </p>
          <p className="mt-1.5 text-[13px] font-medium card-accent-text">
            ≈ {perCreator.toLocaleString()} {campaign.currency} per creator
            · for {campaign.maxSlots}{' '}
            {campaign.maxSlots === 1 ? 'creator' : 'creators'}
          </p>
        </div>

        {/* Spots: how many creators already joined, how many places left */}
        <div className="mt-4">
          <div className="flex items-center justify-between gap-3 text-[12.5px]">
            <span className="text-zinc-300">
              <span className="font-semibold text-white tabular-nums">
                {campaign.filledSlots}
              </span>{' '}
              of {campaign.maxSlots} creators joined
            </span>
            <span className="font-semibold card-accent-text tabular-nums shrink-0">
              {remainingSpots > 0
                ? `${remainingSpots} ${
                    remainingSpots === 1 ? 'spot' : 'spots'
                  } left`
                : 'Full'}
            </span>
          </div>
          <div
            className="mt-2 h-2 w-full rounded-full bg-white/[0.08] overflow-hidden"
            role="progressbar"
            aria-valuenow={filledPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${campaign.filledSlots} of ${campaign.maxSlots} creator spots filled`}
          >
            <div
              className="card-accent-fill h-full rounded-full transition-all"
              style={{ width: `${filledPct}%` }}
            />
          </div>
        </div>

        {/* Clean Horizontal Hairline Divider */}
        <div className="h-px w-full bg-white/[0.12] my-4" />

        {/* Campaign dates + what the project wants, in one glance */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="w-3.5 h-3.5 card-accent-icon" />
            Apply by {shortDate(campaign.applicationDeadline)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 card-accent-icon" />
            Ends {shortDate(campaign.endDate)}
          </span>
        </div>
        <p className="mt-3 text-[13px] text-zinc-400 leading-relaxed line-clamp-2">
          {campaign.summary}
        </p>
      </div>

      {/* Direct Apply CTA + View Brief */}
      <div className="relative z-10 mt-5 space-y-3">
        {existingApplication ? (
          <button
            type="button"
            onClick={onOpenDashboard}
            className="w-full rounded-full py-3 px-5 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 bg-white/[0.1] hover:bg-white/[0.16] text-white border border-white/[0.18] transition-colors cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span className="capitalize">
              Applied · {existingApplication.status}
            </span>
          </button>
        ) : !isOpenForApply ? (
          <button
            type="button"
            onClick={() => onViewBrief(campaign)}
            className="w-full rounded-full py-3 px-5 text-xs sm:text-sm font-semibold bg-white hover:bg-zinc-200 text-zinc-950 shadow-[0_0_24px_rgba(255,255,255,0.16)] transition-colors cursor-pointer"
          >
            {closedLabel}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onApply(campaign)}
            className="w-full rounded-full py-3 px-5 text-xs sm:text-sm font-semibold bg-white hover:bg-zinc-200 text-zinc-950 shadow-[0_0_24px_rgba(255,255,255,0.18)] transition-colors cursor-pointer"
          >
            {isApprovedCreator ? 'Apply Now' : 'Apply Program'}
          </button>
        )}

        <button
          type="button"
          onClick={() => onViewBrief(campaign)}
          className="block w-full text-center text-[11.5px] text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer"
        >
          View full brief
        </button>
      </div>
    </article>
  );
}

import React, { useState } from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  Sparkles,
  Users,
} from 'lucide-react';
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
      <div className="relative shrink-0">
        <img
          src={src}
          alt={`${name} logo`}
          onError={() => setFailed(true)}
          className="w-11 h-11 rounded-xl object-cover border border-white/[0.14] bg-white/[0.04] shadow-md"
        />
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className="card-logo-tile w-11 h-11 rounded-xl border flex items-center justify-center font-display font-bold text-sm shrink-0 shadow-sm"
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
  const [bannerFailed, setBannerFailed] = useState(false);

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

  const statusMeta = isOpenForApply
    ? {
        label: 'Live',
        className:
          'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30',
        dot: 'bg-emerald-400',
        pulse: true,
      }
    : campaign.status === 'upcoming'
    ? {
        label: 'Upcoming',
        className: 'bg-amber-400/12 text-amber-300 border border-amber-400/30',
        dot: 'bg-amber-400',
        pulse: false,
      }
    : campaign.status === 'completed'
    ? {
        label: 'Completed',
        className: 'bg-white/[0.06] text-zinc-400 border border-white/[0.12]',
        dot: 'bg-zinc-400',
        pulse: false,
      }
    : remainingSpots === 0
    ? {
        label: 'Full',
        className: 'bg-white/[0.06] text-zinc-300 border border-white/[0.12]',
        dot: 'bg-zinc-400',
        pulse: false,
      }
    : {
        label: 'Closed',
        className: 'bg-white/[0.06] text-zinc-400 border border-white/[0.12]',
        dot: 'bg-zinc-500',
        pulse: false,
      };

  const closedLabel =
    campaign.status === 'upcoming'
      ? 'Opens Soon · View Brief'
      : campaign.status === 'completed'
      ? 'Completed · View Brief'
      : remainingSpots === 0
      ? 'Spots Full · View Brief'
      : deadlinePassed
      ? 'Deadline Passed · View Brief'
      : 'View Details';

  const visiblePlatforms = campaign.platforms.slice(0, 2);
  const extraPlatforms = Math.max(0, campaign.platforms.length - visiblePlatforms.length);

  return (
    <article className="program-card group relative rounded-[24px] backdrop-blur-2xl p-6 sm:p-7 flex flex-col justify-between overflow-hidden transition-all duration-300 hover:-translate-y-1">
      {/* Subtle Ambient Campaign Banner Header */}
      {campaign.bannerUrl && !bannerFailed && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-36 overflow-hidden rounded-t-[24px]"
        >
          <img
            src={campaign.bannerUrl}
            alt=""
            onError={() => setBannerFailed(true)}
            className="w-full h-full object-cover opacity-30 saturate-[0.8] scale-100 transition-transform duration-500 ease-out group-hover:scale-105"
          />
          <div className="program-card-banner-scrim absolute inset-0" />
        </div>
      )}

      {/* Default & Hover Precision Gradient Border */}
      <div
        aria-hidden="true"
        className="program-card-ring pointer-events-none absolute inset-0 rounded-[24px] opacity-100 group-hover:opacity-0"
      />
      <div
        aria-hidden="true"
        className="program-card-ring-hover pointer-events-none absolute inset-0 rounded-[24px] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
      />

      {/* Crisp Top Specular Edge Highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-12 top-0 h-14 bg-gradient-to-b from-white/[0.05] to-transparent blur-md"
      />

      {/* Top Content Stack */}
      <div className="relative z-10 flex flex-col">
        {/* Header Row: Project Identity + Status Pill */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ProjectLogo
              name={campaign.projectName}
              logoUrl={campaign.projectLogoUrl}
              fallbackImage={campaign.bannerUrl}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {campaign.projectName}
                </p>
                {campaign.pinned && (
                  <Sparkles
                    className="w-3.5 h-3.5 text-amber-400 shrink-0"
                    aria-label="Featured program"
                  />
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {visiblePlatforms.length > 0 ? (
                  <>
                    {visiblePlatforms.map((platform) => (
                      <span
                        key={platform}
                        className="inline-flex items-center rounded-md bg-white/[0.06] border border-white/[0.08] px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-zinc-300 leading-none"
                      >
                        {platform}
                      </span>
                    ))}
                    {extraPlatforms > 0 && (
                      <span className="text-[10px] font-medium text-zinc-500">
                        +{extraPlatforms}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-[11px] text-zinc-500">
                    Creator campaign
                  </span>
                )}
              </div>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] shrink-0 ${statusMeta.className}`}
          >
            <span className="relative flex h-1.5 w-1.5">
              {statusMeta.pulse && (
                <span
                  aria-hidden="true"
                  className={`absolute inline-flex h-full w-full rounded-full ${statusMeta.dot} opacity-75 animate-ping`}
                />
              )}
              <span
                className={`relative inline-flex rounded-full h-1.5 w-1.5 ${statusMeta.dot}`}
              />
            </span>
            {statusMeta.label}
          </span>
        </div>

        {/* Campaign Title */}
        <h3 className="mt-5 font-display text-[19px] sm:text-[20px] font-semibold text-white tracking-[-0.015em] leading-[1.28] line-clamp-2 min-h-[2.56em]">
          {campaign.title}
        </h3>

        {/* Recessed Reward Pool Hero Panel */}
        <div className="program-card-metric mt-4 rounded-2xl p-4 sm:p-[18px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
              Total Reward Pool
            </span>
            <span className="rounded-md bg-white/[0.06] border border-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-200 tracking-wider">
              {campaign.currency}
            </span>
          </div>

          <p className="mt-2 font-display text-[2rem] sm:text-[2.15rem] font-bold text-white tracking-[-0.03em] leading-none tabular-nums">
            {campaign.rewardPool.toLocaleString()}
          </p>

          <div className="program-card-divider h-px w-full my-3" />

          <div className="flex items-center justify-between gap-3 text-[12px]">
            <span className="text-zinc-400">
              Est.{' '}
              <span className="font-semibold card-accent-text tabular-nums">
                {perCreator.toLocaleString()} {campaign.currency}
              </span>{' '}
              / creator
            </span>
            <span className="inline-flex items-center gap-1 text-zinc-400 tabular-nums shrink-0">
              <Users className="w-3.5 h-3.5 text-zinc-500" />
              {campaign.maxSlots}
            </span>
          </div>
        </div>

        {/* Creator Spots Progress */}
        <div className="mt-4">
          <div className="flex items-center justify-between gap-3 text-[12px]">
            <span className="text-zinc-400">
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
            className="mt-2 h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden"
            role="progressbar"
            aria-valuenow={filledPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${campaign.filledSlots} of ${campaign.maxSlots} creator spots filled`}
          >
            <div
              className="card-accent-fill h-full rounded-full transition-all duration-500"
              style={{ width: `${filledPct}%` }}
            />
          </div>
        </div>

        {/* Structured Dates Grid */}
        <div className="program-card-dates mt-4 grid grid-cols-2 rounded-xl overflow-hidden">
          <div className="px-3 py-2.5 flex items-center gap-2 min-w-0">
            <CalendarDays className="w-3.5 h-3.5 card-accent-icon shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-[0.08em] text-zinc-500 leading-none">
                Apply by
              </p>
              <p className="mt-1 text-[12px] font-medium text-zinc-200 tabular-nums truncate">
                {shortDate(campaign.applicationDeadline)}
              </p>
            </div>
          </div>
          <div className="px-3 py-2.5 flex items-center gap-2 min-w-0 border-l border-white/[0.08]">
            <Clock className="w-3.5 h-3.5 card-accent-icon shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-[0.08em] text-zinc-500 leading-none">
                Ends
              </p>
              <p className="mt-1 text-[12px] font-medium text-zinc-200 tabular-nums truncate">
                {shortDate(campaign.endDate)}
              </p>
            </div>
          </div>
        </div>

        {/* Summary */}
        <p className="mt-4 text-[13px] text-zinc-400 leading-relaxed line-clamp-2 min-h-[2.6em]">
          {campaign.summary}
        </p>
      </div>

      {/* Action Footer */}
      <div className="relative z-10 mt-5 pt-4 border-t border-white/[0.06] flex items-center gap-2.5">
        {existingApplication ? (
          <button
            type="button"
            onClick={onOpenDashboard}
            className="flex-1 rounded-full py-2.5 px-4 text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-2 bg-white/[0.08] hover:bg-white/[0.14] text-white border border-white/[0.14] transition-colors cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="capitalize truncate">
              Applied · {existingApplication.status}
            </span>
          </button>
        ) : !isOpenForApply ? (
          <button
            type="button"
            onClick={() => onViewBrief(campaign)}
            className="flex-1 rounded-full py-2.5 px-4 text-xs sm:text-[13px] font-semibold bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 border border-white/[0.12] transition-colors cursor-pointer"
          >
            {closedLabel}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onApply(campaign)}
            className="flex-1 rounded-full py-2.5 px-4 text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 bg-white hover:bg-zinc-200 text-zinc-950 shadow-[0_0_24px_rgba(255,255,255,0.14)] transition-colors cursor-pointer"
          >
            <span>{isApprovedCreator ? 'Apply Now' : 'Apply Program'}</span>
            <ArrowUpRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </button>
        )}

        {(existingApplication || isOpenForApply) && (
          <button
            type="button"
            onClick={() => onViewBrief(campaign)}
            className="program-card-brief-btn shrink-0 rounded-full py-2.5 px-4 text-xs sm:text-[13px] font-medium border border-white/[0.12] text-zinc-300 hover:text-white hover:bg-white/[0.06] hover:border-white/[0.2] transition-colors cursor-pointer whitespace-nowrap"
          >
            Brief
          </button>
        )}
      </div>
    </article>
  );
}

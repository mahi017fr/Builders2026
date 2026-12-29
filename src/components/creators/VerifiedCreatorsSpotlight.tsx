import { ArrowRight, ArrowUpRight, BadgeCheck, BarChart3, Coins } from 'lucide-react';
import type { AppRoute } from '../../types/builders';
import type { ManualMetricsTotals, SiteStats } from '../../lib/creatorData';
import { formatNumberCompact, formatRelativeTime } from '../../lib/validation';

interface VerifiedCreatorsSpotlightProps {
  stats: SiteStats | null;
  manualTotals?: ManualMetricsTotals | null;
  onNavigate: (route: AppRoute) => void;
}

function formatStat(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : formatNumberCompact(value);
}

function formatUpdatedAt(updatedAt: string | null): string | null {
  const rel = formatRelativeTime(updatedAt);
  return rel ? `Updated ${rel}` : null;
}

/**
 * Verified Creators spotlight — heading, description, directory/join CTAs
 * and tracked site stats. The horizontal creator portrait showcase that
 * used to sit between the CTAs and the stats has been removed: no profile
 * images, avatars, cards, sample faces or carousel animation remain here.
 */
export function VerifiedCreatorsSpotlight({
  stats,
  manualTotals = null,
  onNavigate,
}: VerifiedCreatorsSpotlightProps) {
  const updatedLabel = formatUpdatedAt(stats?.updatedAt ?? null);

  // Until there is actual aggregate volume to report, a row of zeroes,
  // dashes and stale timestamps reads as an abandoned product — show
  // qualitative platform highlights instead of the metrics row.
  const hasAggregateVolume =
    (stats?.totalUsdcPaid ?? 0) > 0 ||
    (stats?.totalCampaignPostViews ?? 0) > 0 ||
    (manualTotals?.views7d ?? 0) > 0;

  return (
    <section className="creators-spotlight relative overflow-hidden bg-[#020203] py-16 sm:py-20 border-t border-white/[0.06]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <p className="text-xs font-semibold tracking-[0.2em] uppercase text-amber-400">
          Verified Creators
        </p>
        <h2 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold text-white tracking-tight leading-tight mt-3">
          Real creators. Real audiences.
          <br className="hidden sm:block" /> Verified by AkatsukiLabs.
        </h2>
        <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-2xl mx-auto mt-4">
          Every face in this spotlight passed manual portfolio, audience-authenticity
          and content review — and their X numbers are tracked fresh every day,
          never guessed.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 mt-7">
          <button
            type="button"
            onClick={() => onNavigate('creators')}
            className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold text-white hover:border-amber-400/60 hover:text-amber-300 transition-colors"
          >
            Browse creator directory
            <ArrowUpRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('join')}
            className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-zinc-200 transition-colors"
          >
            Join as Creator
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Stats — profile totals from siteStats/global plus manually
          checked 7-day X totals from Posts-tab posts only (replies to
          other people excluded). Manual totals come from a fresh site
          upload or complete fresh creator metrics; otherwise "—". */}
      {hasAggregateVolume ? (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10 sm:mt-12">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-8 sm:gap-4 lg:divide-x lg:divide-white/[0.08]">
            <div className="text-center sm:text-left sm:px-5 first:pl-0">
              <p className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
                {formatStat(stats?.verifiedCreators)}
              </p>
              <p className="text-sm font-semibold text-zinc-100 mt-2">
                Verified Creators
              </p>
              <p className="text-xs text-zinc-500 mt-1">{updatedLabel ?? '—'}</p>
            </div>
            <div className="text-center sm:text-left sm:px-5">
              <p className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
                {formatStat(stats?.combinedFollowers)}
              </p>
              <p className="text-sm font-semibold text-zinc-100 mt-2">
                Combined Followers
              </p>
              <p className="text-xs text-zinc-500 mt-1">{updatedLabel ?? '—'}</p>
            </div>
            <div className="text-center sm:text-left sm:px-5">
              <p className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
                {formatStat(stats?.totalCampaignPostViews)}
              </p>
              <p className="text-sm font-semibold text-zinc-100 mt-2">
                Campaign Post Views
              </p>
              <p className="text-xs text-zinc-500 mt-1">{updatedLabel ?? '—'}</p>
            </div>
            <div className="text-center sm:text-left sm:px-5">
              <p className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
                {formatStat(manualTotals?.views7d)}
              </p>
              <p className="text-sm font-semibold text-zinc-100 mt-2">
                Weekly Views
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                {manualTotals
                  ? formatUpdatedAt(manualTotals.checkedAt) ?? '—'
                  : 'Manual check pending'}
              </p>
            </div>
            <div className="text-center sm:text-left sm:px-5">
              <p className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
                {formatStat(manualTotals?.averageEngagement7d)}
              </p>
              <p className="text-sm font-semibold text-zinc-100 mt-2">
                Avg Weekly Engagement
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                {manualTotals
                  ? formatUpdatedAt(manualTotals.checkedAt) ?? '—'
                  : 'Manual check pending'}
              </p>
            </div>
            <div className="text-center sm:text-left sm:px-5 last:pr-0">
              <p className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
                {stats ? `${stats.totalUsdcPaid.toLocaleString()} USDC` : '—'}
              </p>
              <p className="text-sm font-semibold text-zinc-100 mt-2">
                Total USDC Paid
              </p>
              <p className="text-xs text-zinc-500 mt-1">{updatedLabel ?? '—'}</p>
            </div>
          </div>
          <p className="text-center text-[11px] text-zinc-500 mt-6">
            Profile data synced daily · 7-day metrics checked manually · never guessed
          </p>
        </div>
      ) : (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10 sm:mt-12">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-0 sm:gap-4 divide-y divide-white/[0.08] sm:divide-y-0 lg:divide-x lg:divide-white/[0.08]">
            <div className="flex items-start gap-3.5 text-left py-4 first:pt-0 sm:block sm:py-0 sm:px-5 sm:first:pl-0">
              <BadgeCheck className="w-6 h-6 text-amber-400 shrink-0" />
              <div><p className="text-sm font-semibold text-zinc-100 sm:mt-3">
                Manually verified creators
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Portfolio, audience-authenticity and content review
              </p></div>
            </div>
            <div className="flex items-start gap-3.5 text-left py-4 sm:block sm:py-0 sm:px-5">
              <BarChart3 className="w-6 h-6 text-amber-400 shrink-0" />
              <div><p className="text-sm font-semibold text-zinc-100 sm:mt-3">
                Tracked X performance
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Creator numbers checked fresh, never guessed
              </p></div>
            </div>
            <div className="flex items-start gap-3.5 text-left py-4 last:pb-0 sm:block sm:py-0 sm:px-5 sm:last:pr-0">
              <Coins className="w-6 h-6 text-amber-400 shrink-0" />
              <div><p className="text-sm font-semibold text-zinc-100 sm:mt-3">
                USDC campaign payouts
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Creators paid in USDC for verified campaign work
              </p></div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

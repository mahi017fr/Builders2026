import React, { useMemo } from 'react';
import { ArrowRight, ArrowUpRight, CheckCircle2 } from 'lucide-react';
import type { AppRoute, CreatorProfile } from '../../types/builders';
import type { CreatorStats } from '../../lib/creatorStats';
import { formatNumberCompact } from '../../lib/validation';
import { ResilientImage } from '../ui/Primitives';

interface VerifiedCreatorsSpotlightProps {
  creators: CreatorProfile[];
  stats: CreatorStats | null;
  onSelectCreator: (creator: CreatorProfile) => void;
  onNavigate: (route: AppRoute) => void;
}

function formatStat(value: number | null): string {
  return value === null ? '—' : formatNumberCompact(value);
}

function formatUpdatedAt(updatedAt: string | null): string | null {
  if (!updatedAt) return null;
  const d = new Date(updatedAt);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Verified Creators spotlight.
 *
 * Pinned creators (chosen in the admin panel) lead the strip; when nothing
 * is pinned yet, the highest-scored verified creators fill it. The strip is
 * an arc — big at both ends, smaller toward the middle — and it scrolls
 * endlessly from one side to the other, pausing on hover.
 */
export function VerifiedCreatorsSpotlight({
  creators,
  stats,
  onSelectCreator,
  onNavigate,
}: VerifiedCreatorsSpotlightProps) {
  const spotlight = useMemo(() => {
    const approved = creators.filter((c) => c.verificationStatus === 'approved');
    const pinned = approved.filter((c) => c.pinned);
    const rest = approved
      .filter((c) => !c.pinned)
      .sort((a, b) => b.creatorScore - a.creatorScore);
    const ordered = [...pinned, ...rest].slice(0, 10);
    return ordered.length > 0 ? ordered : creators.slice(0, 6);
  }, [creators]);

  // One arc "half": repeat the list until it is wide enough to fill the
  // viewport, then duplicate the half so the -50% loop is seamless.
  // With fewer than 3 different creators the marquee is NOT used at all —
  // repeating one face over and over looks broken, so the cards are shown
  // once, centred, with no animation.
  const canMarquee = spotlight.length >= 3;
  const half = useMemo(() => {
    if (spotlight.length === 0) return [];
    const out: CreatorProfile[] = [];
    while (out.length < 8) out.push(...spotlight);
    return out.slice(0, Math.max(8, spotlight.length));
  }, [spotlight]);

  const track = useMemo(
    () => (canMarquee ? [...half, ...half] : spotlight),
    [canMarquee, half, spotlight],
  );

  // Arc: cards grow and rise toward both ends, dip small in the middle.
  const arcStyle = (indexInHalf: number, halfLen: number): React.CSSProperties => {
    const offset = indexInHalf - (halfLen - 1) / 2;
    const abs = Math.abs(offset);
    return {
      transform: `rotateY(${offset * 5}deg) translateY(${-abs * 14}px) scale(${(1 + abs * 0.05).toFixed(3)})`,
    };
  };

  const renderCard = (
    creator: CreatorProfile,
    key: string,
    indexInHalf: number,
    halfLen: number,
    hidden: boolean,
  ) => (
    <button
      key={key}
      type="button"
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : 0}
      onClick={() => onSelectCreator(creator)}
      className="creators-spotlight-card group relative w-36 sm:w-48 shrink-0 overflow-hidden rounded-2xl text-left ring-1 ring-white/10 hover:ring-amber-400/60 transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
      style={arcStyle(indexInHalf, halfLen)}
    >
      {/* Full photo, never cropped: a blurred copy of the same photo fills
          the 3:4 frame behind it, so square or wide avatars are shown whole
          instead of being sliced into a giant face. Portraits that already
          fit 3:4 cover the frame exactly and look unchanged. */}
      {creator.avatarUrl && (
        <img
          src={creator.avatarUrl}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover scale-110 blur-xl opacity-60"
        />
      )}
      <ResilientImage
        src={creator.avatarUrl}
        alt={creator.displayName}
        fallbackTitle={creator.displayName}
        className="relative aspect-[3/4] w-full object-contain"
      />
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-3 pb-3 pt-10">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-white truncate">
          {creator.displayName}
          <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        </p>
        <p className="text-xs text-zinc-300 truncate">@{creator.username}</p>
      </div>
    </button>
  );

  const updatedLabel = formatUpdatedAt(stats?.updatedAt ?? null);

  return (
    <section className="creators-spotlight relative overflow-hidden bg-[#020203] py-16 sm:py-20 border-t border-white/[0.06]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <p className="text-xs font-semibold tracking-[0.2em] uppercase text-amber-400">
          Verified Creators
        </p>
        <h2 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold text-white tracking-tight leading-tight mt-3">
          Real creators. Real audiences.
          <br className="hidden sm:block" /> Verified by BUILDERS.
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
            className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-zinc-200 transition-colors"
          >
            Browse creator directory
            <ArrowUpRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('join')}
            className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold text-white hover:border-amber-400/60 hover:text-amber-300 transition-colors"
          >
            Join as Creator
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Arc marquee — pinned creators, big at both ends, small in the middle.
          With fewer than 3 creators the row is static and centred instead. */}
      <div
        className="creators-spotlight-marquee relative mt-12 sm:mt-14 overflow-hidden"
        style={{ perspective: '1200px' }}
      >
        {canMarquee ? (
          <>
            <div className="creators-spotlight-track flex w-max items-end gap-4 sm:gap-5 py-10 px-2 will-change-transform">
              {track.map((creator, i) => {
                const inHalf = i % half.length;
                const hidden = i >= half.length;
                return renderCard(creator, `${creator.uid}-${i}`, inHalf, half.length, hidden);
              })}
            </div>
            <div className="pointer-events-none absolute inset-y-0 left-0 w-16 sm:w-28 creators-spotlight-fade-left" />
            <div className="pointer-events-none absolute inset-y-0 right-0 w-16 sm:w-28 creators-spotlight-fade-right" />
          </>
        ) : (
          <div className="flex items-end justify-center gap-4 sm:gap-5 py-10 px-2">
            {spotlight.map((creator, i) =>
              renderCard(creator, creator.uid, i, spotlight.length, false),
            )}
          </div>
        )}
      </div>

      {/* Stats — tracked from X every 24h, verified profile totals as fallback */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6 sm:mt-8">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 sm:gap-6 sm:divide-x sm:divide-white/[0.08]">
          <div className="text-center sm:text-left sm:px-6 first:pl-0">
            <p className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
              {formatStat(stats?.totals.avgWeeklyEngagement ?? null)}
            </p>
            <p className="text-sm font-semibold text-zinc-100 mt-2">
              Average Weekly Engagement
            </p>
            <p className="text-xs text-zinc-400 leading-relaxed mt-1">
              Mean likes, replies and reposts across verified creators over the
              last 7 days.
            </p>
          </div>
          <div className="text-center sm:text-left sm:px-6">
            <p className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
              {formatStat(stats?.totals.totalFollowers ?? null)}
            </p>
            <p className="text-sm font-semibold text-zinc-100 mt-2">
              Total Creator Followers
            </p>
            <p className="text-xs text-zinc-400 leading-relaxed mt-1">
              Combined X audience of every verified creator in the directory.
            </p>
          </div>
          <div className="text-center sm:text-left sm:px-6 last:pr-0">
            <p className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
              {formatStat(stats?.totals.weeklyViews ?? null)}
            </p>
            <p className="text-sm font-semibold text-zinc-100 mt-2">
              Weekly Views Rate
            </p>
            <p className="text-xs text-zinc-400 leading-relaxed mt-1">
              Total views on verified creators&rsquo; posts over the last 7 days.
            </p>
          </div>
        </div>
        <p className="text-center text-[11px] text-zinc-500 mt-6">
          {stats?.source === 'x-tracked'
            ? `Tracked from X${updatedLabel ? ` · Updated ${updatedLabel}` : ''} · refreshes every 24 hours`
            : 'Verified profile totals · X tracking refreshes every 24 hours'}
        </p>
      </div>
    </section>
  );
}

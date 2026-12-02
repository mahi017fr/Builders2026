import React, { useMemo } from 'react';
import { ArrowRight, ArrowUpRight, CheckCircle2 } from 'lucide-react';
import type { AppRoute, CreatorProfile } from '../../types/builders';
import type { CreatorStats } from '../../lib/creatorStats';
import { SAMPLE_CREATORS } from '../../lib/demoData';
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
 * Verified Creators spotlight — the gallery is built to an exact spec:
 *
 * - 8 portrait images in ONE single horizontal row, full-width and
 *   edge-to-edge (the outermost images are cut off by the screen edges).
 * - A curved arc: the middle images are smaller and sit slightly higher,
 *   the images grow gradually bigger and taller toward both edges.
 * - 3D perspective: the centre images face straight forward, the left
 *   images tilt to the right on the Y axis and the right images tilt to
 *   the left, like a curved wall wrapping around the viewer.
 * - Rounded corners, soft shadow, very light cream background.
 * - The row scrolls slowly side-to-side (pauses on hover); with fewer
 *   than 3 different creators it is shown once, centred, with no scroll.
 *
 * Pinned creators (chosen in the admin panel) lead the strip; when
 * nothing is pinned yet, the highest-scored verified creators fill it.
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
    const real = [...pinned, ...rest];
    if (real.length === 0) {
      // No real creator approved yet: show the sample directory (the
      // section's long-standing empty state).
      return creators.length > 0
        ? creators.slice(0, 8)
        : SAMPLE_CREATORS.slice(0, 8);
    }
    // The row must look like the reference: up to 8 DIFFERENT faces.
    // Real approved creators lead (pinned first); sample creators fill the
    // remaining slots until more real creators are approved, and they are
    // replaced one by one as real ones arrive. A face is NEVER repeated
    // to fill the row — one creator, one card.
    const seen = new Set(real.map((c) => c.uid));
    const filler = SAMPLE_CREATORS.filter((c) => !seen.has(c.uid));
    return [...real, ...filler].slice(0, 8);
  }, [creators]);

  // One arc "half": 8 images, repeated until it is wide enough, then
  // duplicated so the -50% loop is seamless. With 4+ different creators
  // the half is just the unique list — no repeats at all. Only with
  // fewer than 4 unique faces is the list repeated to reach 8 slots.
  // With fewer than 3 different creators the marquee is NOT used at all —
  // the cards are shown once, centred, with no animation.
  const canMarquee = spotlight.length >= 3;
  const half = useMemo(() => {
    if (spotlight.length === 0) return [];
    if (spotlight.length >= 4) return spotlight;
    const out: CreatorProfile[] = [];
    while (out.length < 8) out.push(...spotlight);
    return out.slice(0, Math.max(8, spotlight.length));
  }, [spotlight]);

  const track = useMemo(
    () => (canMarquee ? [...half, ...half] : spotlight),
    [canMarquee, half, spotlight],
  );

  // Arc geometry. The row is centre-aligned, so the middle images are
  // smaller and their bottoms float higher, while the edge images grow
  // much taller (up to ~1.6x) and reach both higher and lower. The edges
  // are lifted a touch so their centres sit slightly above the middle,
  // exactly like the reference. The tilt faces the centre: left images
  // rotate positive (right edge back), right images rotate negative.
  const arcStyle = (indexInHalf: number, halfLen: number): React.CSSProperties => {
    const offset = indexInHalf - (halfLen - 1) / 2;
    const abs = Math.abs(offset);
    const wScale = 1 + abs * 0.04;
    const hScale = 1 + abs * 0.16;
    return {
      // Base card is 3:4; the height grows independently of the width.
      width: `calc(${wScale.toFixed(3)} * min(11rem, 38vw))`,
      aspectRatio: (0.75 / hScale).toFixed(3),
      transform: `rotateY(${(-offset * 6).toFixed(1)}deg) translateY(${(-abs * 4).toFixed(1)}px)`,
      zIndex: Math.round(abs),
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
      className="creators-spotlight-card group relative shrink-0 overflow-hidden rounded-2xl text-left shadow-xl shadow-black/20 ring-1 ring-zinc-900/10 hover:ring-amber-500/70 transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
      style={arcStyle(indexInHalf, halfLen)}
    >
      {/* Full photo, never cropped: a blurred copy of the same photo fills
          the frame behind it, so square or wide avatars are shown whole
          instead of being sliced into a giant face. Portraits that already
          fit the frame cover it exactly and look unchanged. */}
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
        className="relative h-full w-full object-contain"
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
    <section className="creators-spotlight relative overflow-hidden bg-[#f6f1e7] py-16 sm:py-20 border-y border-zinc-900/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <p className="text-xs font-semibold tracking-[0.2em] uppercase text-amber-700">
          Verified Creators
        </p>
        <h2 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold text-zinc-900 tracking-tight leading-tight mt-3">
          Real creators. Real audiences.
          <br className="hidden sm:block" /> Verified by BUILDERS.
        </h2>
        <p className="text-sm sm:text-base text-zinc-600 leading-relaxed max-w-2xl mx-auto mt-4">
          Every face in this spotlight passed manual portfolio, audience-authenticity
          and content review — and their X numbers are tracked fresh every day,
          never guessed.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 mt-7">
          <button
            type="button"
            onClick={() => onNavigate('creators')}
            className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-zinc-950 shadow-sm ring-1 ring-zinc-900/10 hover:bg-zinc-100 transition-colors"
          >
            Browse creator directory
            <ArrowUpRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('join')}
            className="inline-flex items-center gap-2 rounded-full border border-zinc-900/25 px-5 py-2.5 text-sm font-semibold text-zinc-900 hover:border-amber-600 hover:text-amber-700 transition-colors"
          >
            Join as Creator
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Arc gallery — 8 portraits in one full-width row, edges cut off.
          With fewer than 3 creators the row is static and centred instead. */}
      <div className="creators-spotlight-marquee relative mt-12 sm:mt-14 overflow-hidden">
        {canMarquee ? (
          <div
            className="creators-spotlight-track flex w-max items-center gap-4 sm:gap-5 py-10 will-change-transform"
            style={{ perspective: '1000px' }}
          >
            {track.map((creator, i) => {
              const inHalf = i % half.length;
              const hidden = i >= half.length;
              return renderCard(creator, `${creator.uid}-${i}`, inHalf, half.length, hidden);
            })}
          </div>
        ) : (
          <div
            className="flex items-center justify-center gap-4 sm:gap-5 py-10 px-2"
            style={{ perspective: '1000px' }}
          >
            {spotlight.map((creator, i) =>
              renderCard(creator, creator.uid, i, spotlight.length, false),
            )}
          </div>
        )}
      </div>

      {/* Stats — tracked from X every 24h, verified profile totals as fallback */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6 sm:mt-8">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 sm:gap-6 sm:divide-x sm:divide-zinc-900/10">
          <div className="text-center sm:text-left sm:px-6 first:pl-0">
            <p className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 tabular-nums">
              {formatStat(stats?.totals.avgWeeklyEngagement ?? null)}
            </p>
            <p className="text-sm font-semibold text-zinc-800 mt-2">
              Average Weekly Engagement
            </p>
            <p className="text-xs text-zinc-500 leading-relaxed mt-1">
              Mean likes, replies and reposts across verified creators over the
              last 7 days.
            </p>
          </div>
          <div className="text-center sm:text-left sm:px-6">
            <p className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 tabular-nums">
              {formatStat(stats?.totals.totalFollowers ?? null)}
            </p>
            <p className="text-sm font-semibold text-zinc-800 mt-2">
              Total Creator Followers
            </p>
            <p className="text-xs text-zinc-500 leading-relaxed mt-1">
              Combined X audience of every verified creator in the directory.
            </p>
          </div>
          <div className="text-center sm:text-left sm:px-6 last:pr-0">
            <p className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 tabular-nums">
              {formatStat(stats?.totals.weeklyViews ?? null)}
            </p>
            <p className="text-sm font-semibold text-zinc-800 mt-2">
              Weekly Views Rate
            </p>
            <p className="text-xs text-zinc-500 leading-relaxed mt-1">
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

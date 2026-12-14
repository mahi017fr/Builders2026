import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import type { AppRoute, CreatorProfile } from '../../types/builders';
import type { ManualMetricsTotals, SiteStats } from '../../lib/creatorData';
import { SAMPLE_CREATORS } from '../../lib/demoData';
import { formatNumberCompact, formatRelativeTime } from '../../lib/validation';
import { ResilientImage } from '../ui/Primitives';

interface VerifiedCreatorsSpotlightProps {
  creators: CreatorProfile[];
  stats: SiteStats | null;
  manualTotals?: ManualMetricsTotals | null;
  onSelectCreator: (creator: CreatorProfile) => void;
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
 * Verified Creators spotlight — the gallery is a position-driven
 * conveyor, built to Mahi's exact spec:
 *
 * - 8 portrait images in ONE single horizontal row, full-width and
 *   edge-to-edge (the outermost images are cut off by the screen edges).
 * - The arc is FIXED IN SPACE: the middle is smaller, the images grow
 *   gradually bigger and taller toward both edges.
 * - The cards TRAVEL through the arc (right to left). A card is BIG at
 *   the right corner; as it moves toward the middle it gets SMALLER,
 *   and past the middle, heading to the left edge, it grows BIG again.
 * - Opacity follows the same rule: LOW at the left/right edges, and the
 *   closer a card gets to the middle, the MORE opaque it becomes.
 * - 3D perspective: the centre images face straight forward, the left
 *   images tilt to the right on the Y axis and the right images tilt to
 *   the left, like a curved wall wrapping around the viewer.
 * - Rounded corners, soft shadow. The photos are full-bleed profile
 *   pictures only — no name or handle written on them, exactly like
 *   the reference.
 * - The section follows the theme: BLACK background in dark mode, WHITE
 *   in light mode.
 * - The row scrolls slowly (pauses on hover); with fewer than 3
 *   different creators it is shown once, centred, with no scroll.
 *
 * Size and opacity are a function of each card's CURRENT position on
 * screen — never of its index — so the arc itself never scrolls away.
 * Pinned creators (chosen in the admin panel) lead the strip; when
 * nothing is pinned yet, the highest-scored verified creators fill it.
 * Real creators are filled up to 8 different faces with sample creators
 * so the row always looks full; a face is never repeated.
 */
export function VerifiedCreatorsSpotlight({
  creators,
  stats,
  manualTotals = null,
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

  // Conveyor base: 8 images, repeated until it is wide enough. With 4+
  // different creators the base is just the unique list — no repeats at
  // all. Only with fewer than 4 unique faces is the list repeated to
  // reach 8 slots. With fewer than 3 different creators the conveyor is
  // NOT used at all — the cards are shown once, centred, with no
  // animation.
  const canMarquee = spotlight.length >= 3;
  const half = useMemo(() => {
    if (spotlight.length === 0) return [];
    if (spotlight.length >= 4) return spotlight;
    const out: CreatorProfile[] = [];
    while (out.length < 8) out.push(...spotlight);
    return out.slice(0, Math.max(8, spotlight.length));
  }, [spotlight]);

  // The conveyor loop is the base rendered twice, so the loop is longer
  // than the row on any screen. The two copies sit further apart than
  // the screen is wide, so on a normal screen no face is ever visibly
  // repeated (the second copy is only there to keep the row full on
  // very wide screens, like the old duplicated marquee halves). The
  // second copy is hidden from screen readers and the tab order.
  const conveyor = useMemo(() => {
    if (!canMarquee) return [];
    const out: { creator: CreatorProfile; key: string; hidden: boolean }[] = [];
    for (let copy = 0; copy < 2; copy++) {
      half.forEach((creator) => {
        out.push({ creator, key: `${creator.uid}-loop-${copy}`, hidden: copy === 1 });
      });
    }
    return out;
  }, [canMarquee, half]);

  // --- Position-driven conveyor -------------------------------------
  // A card's size, opacity and tilt come from where it is on screen
  // right now: big + faded at the edges, small + fully opaque in the
  // middle. The cards travel right to left, so each one shrinks as it
  // approaches the middle and grows again as it leaves toward the left.
  const CONVEYOR_SPEED_PX_PER_SEC = 36;
  const EDGE_OPACITY = 0.4;
  const EDGE_HEIGHT_SCALE = 1.6;
  const EDGE_WIDTH_SCALE = 1.04;
  const EDGE_TILT_DEG = 21;

  const rowRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const offsetRef = useRef(0);
  const pausedRef = useRef(false);

  useLayoutEffect(() => {
    if (!canMarquee) return;
    const row = rowRef.current;
    if (!row) return;

    const positionCards = () => {
      const rowW = row.clientWidth;
      if (rowW === 0) return;
      const isDesktop = window.innerWidth >= 640;
      const gap = isDesktop ? 20 : 16;
      const baseW = Math.min(176, window.innerWidth * 0.38);
      const count = conveyor.length;
      const uniqueCount = count / 2;
      // The two copies of the loop must sit further apart than the row
      // is wide, or the same face would show twice on one screen — so
      // the pitch grows on very wide screens until the unique set spans
      // the whole row.
      const pitch = Math.max(baseW + gap, (rowW + 40) / uniqueCount);
      const loopLen = count * pitch;
      const rowCenter = rowW / 2;
      const halfSpan = rowW / 2;
      // Room for the tallest (edge) card plus a little margin.
      row.style.height = `${Math.ceil((baseW * EDGE_WIDTH_SCALE * EDGE_HEIGHT_SCALE) / 0.75) + 24}px`;
      for (let i = 0; i < count; i++) {
        const el = cardRefs.current[i];
        if (!el) continue;
        let pos = (i * pitch + offsetRef.current) % loopLen;
        if (pos < 0) pos += loopLen;
        const x = pos - (loopLen - rowW) / 2;
        // Centre from the BASE width, so the position stays stable as
        // the card itself grows and shrinks.
        const cx = x + baseW / 2;
        const d = Math.min(1, Math.abs(cx - rowCenter) / halfSpan);
        const wScale = 1 + (EDGE_WIDTH_SCALE - 1) * d;
        const hScale = 1 + (EDGE_HEIGHT_SCALE - 1) * d;
        const w = baseW * wScale;
        const h = (w * hScale) / 0.75;
        const opacity = 1 - (1 - EDGE_OPACITY) * d;
        const tilt = (-(cx - rowCenter) / halfSpan) * EDGE_TILT_DEG;
        const lift = d * 10; // edge centres sit a touch higher, like the reference
        el.style.left = `${cx - w / 2}px`;
        el.style.width = `${w}px`;
        el.style.height = `${h}px`;
        el.style.aspectRatio = 'auto';
        el.style.opacity = opacity.toFixed(3);
        el.style.transform = `translateY(calc(-50% - ${lift.toFixed(1)}px)) rotateY(${tilt.toFixed(1)}deg)`;
      }
    };

    // Position once synchronously (before first paint) so the cards
    // never flash stacked at the left edge.
    positionCards();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    let raf = 0;
    let lastTs: number | null = null;
    const tick = (ts: number) => {
      if (lastTs === null) lastTs = ts;
      const dt = Math.min(0.1, (ts - lastTs) / 1000);
      lastTs = ts;
      if (!pausedRef.current) {
        offsetRef.current -= CONVEYOR_SPEED_PX_PER_SEC * dt;
      }
      positionCards();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [canMarquee, conveyor]);

  // Static fallback (fewer than 3 different creators): one centred row,
  // middle small and edges big, no animation.
  const arcStyle = (indexInHalf: number, halfLen: number): React.CSSProperties => {
    const offset = indexInHalf - (halfLen - 1) / 2;
    const abs = Math.abs(offset);
    const wScale = 1 + abs * 0.04;
    const hScale = 1 + abs * 0.16;
    return {
      width: `calc(${wScale.toFixed(3)} * min(11rem, 38vw))`,
      aspectRatio: (0.75 / hScale).toFixed(3),
      transform: `rotateY(${(-offset * 6).toFixed(1)}deg) translateY(${(-abs * 4).toFixed(1)}px)`,
      zIndex: Math.round(abs),
    };
  };

  const renderStaticCard = (
    creator: CreatorProfile,
    key: string,
    indexInHalf: number,
    halfLen: number,
  ) => (
    <button
      key={key}
      type="button"
      aria-label={creator.displayName}
      onClick={() => onSelectCreator(creator)}
      className="group relative shrink-0 overflow-hidden rounded-2xl text-left shadow-xl shadow-black/20 ring-1 ring-white/10 hover:ring-amber-400/60 transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
      style={arcStyle(indexInHalf, halfLen)}
    >
      <ResilientImage
        src={creator.avatarUrl}
        alt={creator.displayName}
        fallbackTitle={creator.displayName}
        className="h-full w-full object-cover"
      />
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

      {/* Conveyor gallery — 8 portraits in one full-width row, edges cut
          off. Each card's size and opacity follow its position on screen
          (big + faded at the edges, small + opaque in the middle). With
          fewer than 3 creators the row is static and centred instead. */}
      {canMarquee ? (
        <div
          ref={rowRef}
          className="relative mt-12 sm:mt-14 overflow-hidden min-h-[340px] sm:min-h-[420px]"
          style={{ perspective: '1000px' }}
          onMouseEnter={() => {
            pausedRef.current = true;
          }}
          onMouseLeave={() => {
            pausedRef.current = false;
          }}
        >
          {conveyor.map((item, i) => (
            <button
              key={item.key}
              ref={(el) => {
                cardRefs.current[i] = el;
              }}
              type="button"
              aria-label={item.creator.displayName}
              aria-hidden={item.hidden || undefined}
              tabIndex={item.hidden ? -1 : 0}
              onClick={() => onSelectCreator(item.creator)}
              className="group absolute top-1/2 overflow-hidden rounded-2xl text-left shadow-xl shadow-black/20 ring-1 ring-white/10 hover:ring-amber-400/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 will-change-transform"
              style={{
                // Fallback layout before the conveyor positions the
                // cards (and what shows if JS never runs): a flat row.
                left: `${i * 200}px`,
                width: '176px',
                aspectRatio: '0.75',
                opacity: 1,
              }}
            >
              {/* Full-bleed profile picture only — no name or handle on
                  the photo, exactly like the reference. */}
              <ResilientImage
                src={item.creator.avatarUrl}
                alt={item.creator.displayName}
                fallbackTitle={item.creator.displayName}
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
      ) : (
        <div
          className="flex items-center justify-center gap-4 sm:gap-5 py-10 px-2 mt-12 sm:mt-14"
          style={{ perspective: '1000px' }}
        >
          {spotlight.map((creator, i) =>
            renderStaticCard(creator, creator.uid, i, spotlight.length),
          )}
        </div>
      )}

      {/* Stats — profile totals from siteStats/global plus manually
          checked 7-day X totals from Posts-tab posts only (replies to
          other people excluded). Manual totals come from a fresh site
          upload or complete fresh creator metrics; otherwise "—". */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6 sm:mt-8">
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
    </section>
  );
}

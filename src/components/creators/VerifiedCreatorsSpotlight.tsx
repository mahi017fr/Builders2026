import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, BadgeCheck, BarChart3, Coins } from 'lucide-react';
import type { AppRoute, CreatorProfile } from '../../types/builders';
import type { ManualMetricsTotals, SiteStats } from '../../lib/creatorData';
import { ResilientImage } from '../ui/Primitives';

interface VerifiedCreatorsSpotlightProps {
  creators: CreatorProfile[];
  stats: SiteStats | null;
  manualTotals?: ManualMetricsTotals | null;
  onSelectCreator: (creator: CreatorProfile) => void;
  onNavigate: (route: AppRoute) => void;
}

const CARDS = [
  {
    icon: BadgeCheck,
    title: 'Manually verified creators',
    body: 'Every creator passes manual portfolio, audience-authenticity and content review before they can join a campaign.',
  },
  {
    icon: BarChart3,
    title: 'Tracked X performance',
    body: 'Views, likes, replies and reposts are checked fresh from real X posts — never guessed, never inflated.',
  },
  {
    icon: Coins,
    title: 'USDC campaign payouts',
    body: 'Creators earn USDC for campaign work and withdraw on-chain from their own wallet, whenever they want.',
  },
];

/**
 * Verified Creators section — hero-matched redesign (2026-12-30):
 * near-black, faint square grid, warm gold accent, soft gold glow.
 * Real approved creators only in the avatar row (no sample faces, no
 * fake numbers); total count is the real approved count.
 */
export function VerifiedCreatorsSpotlight({
  creators,
  stats,
  onSelectCreator,
  onNavigate,
}: VerifiedCreatorsSpotlightProps) {
  const approved = useMemo(
    () =>
      (creators ?? [])
        .filter((c) => c.verificationStatus === 'approved')
        .sort((a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false) || b.creatorScore - a.creatorScore),
    [creators],
  );
  const faces = approved.slice(0, 8);
  const total = approved.length > 0 ? approved.length : stats?.verifiedCreators ?? null;

  const sectionRef = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const fadeUp = (delay: number): React.CSSProperties => ({
    opacity: visible ? 1 : 0,
    transform: visible ? 'translateY(0)' : 'translateY(18px)',
    transition: `opacity 0.7s ease ${delay}ms, transform 0.7s ease ${delay}ms`,
  });

  return (
    <section
      ref={sectionRef}
      className="creators-spotlight relative overflow-hidden bg-[#020203] py-16 sm:py-24 border-t border-white/[0.06]"
    >
      {/* Faint square grid + soft gold glow, matching the hero */}
      <div
        aria-hidden="true"
        className="spotlight-grid pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)',
          backgroundSize: '56px 56px',
          maskImage: 'radial-gradient(ellipse 80% 70% at 50% 40%, black 30%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 80% 70% at 50% 40%, black 30%, transparent 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 h-[420px] w-[720px] max-w-none -translate-x-1/2 rounded-full"
        style={{ background: 'radial-gradient(ellipse at center, rgba(245,184,46,0.13), transparent 65%)' }}
      />

      <div className="relative mx-auto w-full max-w-[1100px] px-4 sm:px-6 text-center">
        <p className="font-doto text-sm sm:text-base font-bold uppercase tracking-[0.35em] text-amber-400" style={fadeUp(0)}>
          Verified Creators
        </p>
        <h2
          className="font-display mt-4 text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08] bg-gradient-to-b from-white via-zinc-200 to-zinc-500 bg-clip-text text-transparent"
          style={fadeUp(80)}
        >
          Real creators. Real audiences.
          <br />
          Verified by AkatsukiLabs.
        </h2>
        <p className="mx-auto mt-5 max-w-[640px] text-base leading-relaxed text-zinc-400" style={fadeUp(160)}>
          Every face in this spotlight passed manual portfolio, audience-authenticity
          and content review — and their X numbers are tracked fresh every day,
          never guessed.
        </p>

        {faces.length > 0 && (
          <div className="mt-9 flex flex-col items-center gap-3" style={fadeUp(240)}>
            <div className="flex items-center justify-center">
              {faces.map((creator, i) => (
                <button
                  key={creator.uid}
                  type="button"
                  aria-label={creator.displayName}
                  title={creator.displayName}
                  onClick={() => onSelectCreator(creator)}
                  className={`relative h-12 w-12 sm:h-14 sm:w-14 shrink-0 overflow-hidden rounded-full ring-2 ring-amber-400/70 transition-transform hover:z-10 hover:scale-110 focus:outline-none focus-visible:ring-amber-300 ${i > 0 ? '-ml-3 sm:-ml-3.5' : ''}`}
                  style={{ zIndex: faces.length - i }}
                >
                  <ResilientImage
                    src={creator.avatarUrl}
                    alt={creator.displayName}
                    fallbackTitle={creator.displayName}
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
            {total !== null && (
              <p className="text-sm text-zinc-400">
                <span className="font-semibold text-white tabular-nums">{total}</span>{' '}
                verified {total === 1 ? 'creator' : 'creators'} and growing
              </p>
            )}
          </div>
        )}

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3" style={fadeUp(320)}>
          <button
            type="button"
            onClick={() => onNavigate('join')}
            className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-zinc-950 hover:bg-zinc-200 transition-colors"
          >
            Join as Creator
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('creators')}
            className="inline-flex items-center gap-2 rounded-full border border-white/20 px-6 py-3 text-sm font-semibold text-white hover:border-amber-400/60 hover:text-amber-300 transition-colors"
          >
            Browse creator directory
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-14 grid grid-cols-1 md:grid-cols-3 gap-5 text-left" style={fadeUp(400)}>
          {CARDS.map(({ icon: Icon, title, body }) => (
            <article
              key={title}
              className="spotlight-card group rounded-[20px] border border-white/[0.08] bg-white/[0.03] p-6 backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:border-amber-400/50 hover:shadow-[0_12px_40px_rgba(245,184,46,0.12)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-400/15 text-amber-400">
                <Icon className="h-6 w-6" />
              </div>
              <h3 className="font-display mt-5 text-lg font-bold text-white">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-300">{body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

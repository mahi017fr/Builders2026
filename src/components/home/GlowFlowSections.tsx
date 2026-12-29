import { useEffect, useRef, useState } from 'react';
import { TrendingUp, Users } from 'lucide-react';
import { AKATSUKI_CLOUD_SRC } from '../ui/BuildersBlockLogo';
import type { AppRoute } from '../../types/builders';

/**
 * Gold glow tagline + CTA section below "How It Works", in the Nexora
 * hero style — but GOLD glow (the site brand), never red.
 *
 * (This file used to hold TWO sections. The first one — "YOUR
 * CAMPAIGNS, ALWAYS RUNNING." glowing flow diagram — was REMOVED on
 * 2026-12-04 at Mahi's request. Only this tagline/CTA section
 * remains, exactly as it was.)
 *
 * A glowing icon row (Akatsuki cloud in the centre, gold glow), the
 * headline "Stop chasing creators. Start flowing.", one line of real
 * copy, and two buttons — solid gold "Join as Creator" (-> /join)
 * and outline "Run Campaign" (-> the Partnership page, where a
 * project applies to run a campaign). "Run Campaign" used to be
 * "See it in action" (it scrolled to the workflow); Mahi renamed it
 * 2026-12-04 ~21:01 and pointed it at the Partnership route instead
 * — the site HAS a separate Partners/Apply route (`partnership`,
 * with the project application form), so the button links there
 * rather than scrolling to the home Partnership CTA card (which
 * itself leads to the same page via "Apply for Partnership").
 *
 * NO fake numbers or claims anywhere (the reference's "Join
 * thousands of ops teams" line is NOT copied — it would be fake).
 *
 * Colours follow the site's theme rules: gold is `amber-400` (the
 * `html.light` remap turns it into a darker amber on white, so it
 * stays readable in light mode). The glow itself is theme-aware via
 * the `.glow-*` classes in index.css (strong gold glow in dark
 * mode, softer in light mode). This section is deliberately GOLD,
 * unlike the workflow section above whose dark-mode accents are
 * WHITE — so the sections stay visually distinct.
 *
 * CORRECTIONS (Mahi, 2026-12-04 ~20:29, from his screenshot):
 * - The cloud is the GOLDEN main logo in BOTH modes (the dark-mode
 *   white filter from the 19:35 change was REVERTED — it did not
 *   match the site's golden logo). Only the two flanking SVG icons
 *   (Users, TrendingUp) are white in dark mode (`dark:text-white`).
 * - The broad yellow wash (`.glow-cta-wash`) is REMOVED — it read as
 *   a smeared yellow band. (At the time, the gold glow came only
 *   from the icon tiles' box-shadows — but the tiles themselves
 *   were removed later, see below, so there is no tile glow either.)
 * - Top padding is small (`pt-6 sm:pt-8`) so the icon row sits close
 *   under the workflow — no big empty gap above the icons.
 * TILES REMOVED (Mahi, 2026-12-04 ~20:37): the icon row's rounded
 * tiles are GONE entirely — no background, no padding, no border,
 * no gold glow. The 3 icons sit BARE on the section background.
 * Colours unchanged (flanking SVGs white in dark / gold in light,
 * cloud golden in both modes); icons sized up so they read clearly
 * without a tile (cloud biggest, h-20 sm:h-24). The `.glow-icon-tile`
 * / `.glow-icon-tile-strong` CSS was removed too.
 */

export function GlowTaglineCta({
  onNavigate,
}: {
  onNavigate: (route: AppRoute) => void;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => setLive(entries.some((e) => e.isIntersecting)),
      { threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <section
      ref={sectionRef}
      className={`cta-flow relative overflow-hidden ${live ? 'cta-live' : 'cta-paused'}`}
      style={{
        maskImage: 'linear-gradient(to bottom, transparent, black 72px, black calc(100% - 72px), transparent)',
        WebkitMaskImage: 'linear-gradient(to bottom, transparent, black 72px, black calc(100% - 72px), transparent)',
      }}
    >
      {/* Flowing light ribbons converging behind the logo */}
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1200 560" preserveAspectRatio="none">
        {[
          'M-40,470 C260,430 420,300 600,190 C780,80 960,60 1240,20',
          'M-40,520 C300,480 460,340 600,215 C740,95 940,110 1240,80',
          'M-40,120 C280,160 450,205 600,205 C760,205 950,160 1240,190',
          'M-40,60 C300,90 460,170 600,180 C760,190 960,250 1240,300',
          'M-40,300 C300,300 470,235 600,200 C740,165 960,300 1240,420',
        ].map((d, i) => (
          <path key={i} className="cta-ribbon" d={d} fill="none"
            stroke={i % 2 ? 'rgba(245,184,46,0.20)' : 'rgba(244,244,245,0.16)'}
            strokeWidth={i === 2 ? 2 : 1.4}
            style={{ animationDuration: `${16 + i * 4}s`, animationDelay: `${i * -3}s` }} />
        ))}
      </svg>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-20 pb-24 sm:pt-24 sm:pb-28 text-center">
        {/* Cloud logo with orbiting users / growth icons */}
        <div className="relative mx-auto h-44 w-72 max-w-full" aria-hidden="true">
          <svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" width="288" height="176" viewBox="0 0 288 176">
            <ellipse cx="144" cy="88" rx="128" ry="46" fill="none" stroke="rgba(245,184,46,0.4)" strokeWidth="1.2" transform="rotate(-14 144 88)" />
          </svg>
          <img
            src={AKATSUKI_CLOUD_SRC}
            alt=""
            className="cta-cloud absolute left-1/2 top-1/2 z-10 h-24 w-24 sm:h-28 sm:w-28 object-contain"
            style={{ filter: 'drop-shadow(0 6px 22px rgba(245,184,46,0.4))' }}
          />
          <span className="cta-orbit-icon cta-orbit-users absolute left-0 top-0 flex h-11 w-11 items-center justify-center rounded-full border border-amber-300/40 bg-white/[0.07] backdrop-blur-sm">
            <Users className="h-5 w-5 text-amber-400 dark:text-white" />
          </span>
          <span className="cta-orbit-icon cta-orbit-growth absolute left-0 top-0 flex h-11 w-11 items-center justify-center rounded-full border border-amber-300/40 bg-white/[0.07] backdrop-blur-sm">
            <TrendingUp className="h-5 w-5 text-amber-400 dark:text-white" />
          </span>
        </div>

        <h2 className="font-display mt-8 text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white text-balance">
          Stop chasing creators.
          <br />
          Start <span className="cta-flowing">flowing.</span>
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-sm sm:text-base text-zinc-400 leading-relaxed">
          Verified creators, live tracking, USDC payouts — no switching
          tabs.
        </p>

        <div className="mt-8 flex flex-col items-center justify-center gap-3 min-[480px]:flex-row">
          <button
            type="button"
            onClick={() => onNavigate('join')}
            className="cta-primary relative w-56 overflow-hidden rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-zinc-900 shadow-[0_0_24px_rgba(250,204,21,0.35)] transition-colors hover:bg-amber-300 dark:bg-white dark:text-zinc-900 dark:shadow-[0_0_24px_rgba(255,255,255,0.35)] dark:hover:bg-zinc-200"
          >
            Join as Creator
          </button>
          <button
            type="button"
            onClick={() => onNavigate('partnership')}
            className="w-56 rounded-full border-2 border-amber-400 px-6 py-3 text-sm font-semibold text-amber-600 transition-colors hover:bg-amber-400/10 dark:border-white dark:text-white dark:hover:bg-white/10"
          >
            Run Campaign
          </button>
        </div>
      </div>
    </section>
  );
}

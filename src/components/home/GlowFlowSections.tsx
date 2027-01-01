import { useEffect, useRef, useState } from 'react';
import { AKATSUKI_CLOUD_SRC } from '../ui/BuildersBlockLogo';
import type { AppRoute } from '../../types/builders';
import { useTheme } from '../../context/ThemeContext';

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
  const { theme } = useTheme();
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
      className={`cta-horizon relative overflow-hidden ${live ? 'cta-live' : 'cta-paused'}`}
    >
      {/* Sparse stars drifting upward */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {Array.from({ length: 42 }).map((_, i) => (
          <span
            key={i}
            className="cta-star"
            style={{
              left: `${(i * 37.7) % 100}%`,
              top: `${(i * 23.3) % 78}%`,
              width: i % 5 === 0 ? 2.5 : 1.5,
              height: i % 5 === 0 ? 2.5 : 1.5,
              animationDuration: `${14 + (i % 7) * 3}s`,
              animationDelay: `${-(i % 11) * 1.7}s`,
              opacity: 0.25 + (i % 4) * 0.15,
            }}
          />
        ))}
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-24 pb-56 sm:pt-28 sm:pb-72 text-center">
        <img
          src={AKATSUKI_CLOUD_SRC}
          alt=""
          aria-hidden="true"
          className="mx-auto h-12 w-12 object-contain"
          style={{ filter: 'drop-shadow(0 4px 16px rgba(232,211,160,0.35))' }}
        />
        <h2 className="font-display mt-8 text-[2rem] leading-[1.12] sm:text-5xl lg:text-6xl font-bold tracking-tight text-white text-balance">
          Stop chasing creators.
          <br />
          Start <span className="cta-flowing">flowing.</span>
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-sm sm:text-base text-zinc-400 leading-relaxed">
          Verified creators, live tracking, USDC payouts — no switching
          tabs.
        </p>
        <div className="mt-9 flex flex-col items-center justify-center gap-3 min-[480px]:flex-row">
          <button
            type="button"
            onClick={() => onNavigate('join')}
            className="cta-primary relative w-56 overflow-hidden rounded-full px-6 py-3 text-sm font-semibold transition-colors" style={
              theme === 'dark'
                ? { backgroundColor: '#ffffff', color: '#18181b' }
                : { backgroundColor: '#18181b', color: '#ffffff' }
            }
          >
            Join as Creator
          </button>
          <button
            type="button"
            onClick={() => onNavigate('partnership')}
            className="w-56 rounded-full border border-zinc-400 px-6 py-3 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-900/5 dark:border-white/60 dark:text-white dark:hover:bg-white/10"
          >
            Run Campaign
          </button>
        </div>
      </div>

      {/* Planet horizon */}
      <svg aria-hidden="true" className="pointer-events-none absolute bottom-0 left-1/2 w-[160%] max-w-none -translate-x-1/2 sm:w-[120%]" viewBox="0 0 1200 260" preserveAspectRatio="none">
        <defs>
          <linearGradient id="cta-rim" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F59E0B" stopOpacity="0" />
            <stop offset="18%" stopColor="#D97706" stopOpacity="0.65" />
            <stop offset="50%" stopColor="#FEF08A" stopOpacity="1" />
            <stop offset="82%" stopColor="#D97706" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="cta-aura" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F59E0B" stopOpacity="0" />
            <stop offset="22%" stopColor="#F59E0B" stopOpacity="0.45" />
            <stop offset="50%" stopColor="#FACC15" stopOpacity="0.9" />
            <stop offset="78%" stopColor="#F59E0B" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </linearGradient>
          <filter id="ctaArcGlowSm" x="-10%" y="-80%" width="120%" height="260%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
          <filter id="ctaArcGlowLg" x="-10%" y="-120%" width="120%" height="340%">
            <feGaussianBlur stdDeviation="14" />
          </filter>
          <radialGradient id="cta-planet" cx="50%" cy="0%" r="90%">
            <stop offset="0%" stopColor="rgba(232,211,160,0.14)" />
            <stop offset="45%" stopColor="rgba(184,188,198,0.05)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0)" />
          </radialGradient>
        </defs>
        <path d="M-40,262 L-40,210 Q600,-60 1240,210 L1240,262 Z" fill="url(#cta-planet)" />
        <path className="cta-horizon-glow" d="M-40,210 Q600,-60 1240,210" fill="none" stroke="url(#cta-aura)" strokeWidth="7" filter="url(#ctaArcGlowLg)" opacity="0.55" />
        <path d="M-40,210 Q600,-60 1240,210" fill="none" stroke="url(#cta-aura)" strokeWidth="3" filter="url(#ctaArcGlowSm)" opacity="0.85" />
        <path d="M-40,210 Q600,-60 1240,210" fill="none" stroke="url(#cta-rim)" strokeWidth="2.2" />
        <path className="cta-horizon-travel" d="M-40,210 Q600,-60 1240,210" fill="none" stroke="#FDE68A" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="90 1150" />
      </svg>
    </section>
  );
}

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
 * and outline "See it in action" (smooth-scrolls to the workflow).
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
 *   a smeared yellow band. The gold glow now comes ONLY from the
 *   icon tiles' own box-shadows (`.glow-icon-tile` /
 *   `.glow-icon-tile-strong`), tight around the icons.
 * - Top padding is small (`pt-6 sm:pt-8`) so the icon row sits close
 *   under the workflow — no big empty gap above the icons.
 */

export function GlowTaglineCta({
  onNavigate,
}: {
  onNavigate: (route: AppRoute) => void;
}) {
  const scrollToWorkflow = () => {
    document
      .getElementById('how-it-works')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section className="relative overflow-hidden border-t border-white/[0.06]">
      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-16 sm:pt-8 sm:pb-24 text-center">
        {/* Glowing icon row: Akatsuki cloud in the centre */}
        <div className="flex items-center justify-center gap-4 sm:gap-6">
          <span className="glow-icon-tile flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-2xl border border-amber-400/50 bg-[#0D0D11] text-amber-400 dark:text-white">
            <Users className="h-6 w-6" />
          </span>
          <span className="glow-icon-tile-strong flex h-20 w-20 sm:h-24 sm:w-24 items-center justify-center rounded-2xl border border-amber-400/60 bg-[#0D0D11]">
            <img
              src={AKATSUKI_CLOUD_SRC}
              alt="Akatsuki cloud"
              className="h-14 w-14 sm:h-16 sm:w-16 object-contain"
              style={{ filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.30))' }}
            />
          </span>
          <span className="glow-icon-tile flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-2xl border border-amber-400/50 bg-[#0D0D11] text-amber-400 dark:text-white">
            <TrendingUp className="h-6 w-6" />
          </span>
        </div>

        <h2
          className="font-display mt-8 text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white"
          style={{ textWrap: 'balance' }}
        >
          Stop chasing creators.
          <br />
          Start <span className="text-amber-400">flowing.</span>
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-sm sm:text-base text-zinc-400 leading-relaxed">
          Verified creators, live tracking, USDC payouts — no switching
          tabs.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('join')}
            className="rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-zinc-900 shadow-[0_0_24px_rgba(250,204,21,0.35)] transition-colors hover:bg-amber-300"
          >
            Join as Creator
          </button>
          <button
            type="button"
            onClick={scrollToWorkflow}
            className="rounded-full border-2 border-amber-400 px-6 py-3 text-sm font-semibold text-amber-600 transition-colors hover:bg-amber-400/10 dark:text-amber-400"
          >
            See it in action
          </button>
        </div>
      </div>
    </section>
  );
}

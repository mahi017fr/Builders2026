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
  return (
    <section className="flow-anim relative overflow-hidden border-t border-white/[0.06]">
      {/* Same backdrop animation as the hero above "Become a
          rewarded creator": grid, glitch boxes, line streaks. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255, 255, 255, 0.016) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.016) 1px, transparent 1px)',
          backgroundSize: '72px 72px',
          maskImage:
            'radial-gradient(ellipse 85% 75% at 50% 42%, black 35%, transparent 85%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 85% 75% at 50% 42%, black 35%, transparent 85%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="hero-box-glitch absolute top-[18%] left-[14%] w-[72px] h-[72px] bg-white/[0.02] border border-white/[0.05]" />
        <div
          className="hero-box-glitch absolute top-[36%] left-[24%] w-[72px] h-[72px] bg-amber-400/[0.028] border border-amber-400/[0.08]"
          style={{ animationDelay: '-2.2s' }}
        />
        <div
          className="hero-box-glitch absolute top-[24%] right-[18%] w-[72px] h-[72px] bg-white/[0.02] border border-white/[0.05]"
          style={{ animationDelay: '-3.8s' }}
        />
        <div
          className="hero-box-glitch absolute top-[48%] right-[26%] w-[72px] h-[72px] bg-amber-400/[0.025] border border-amber-400/[0.07]"
          style={{ animationDelay: '-1.3s' }}
        />
        <div className="animate-bg-streak-a hero-line-shine absolute top-[28%] left-[10%] w-48 sm:w-72 h-px bg-gradient-to-r from-transparent via-amber-400/45 to-transparent" />
        <div
          className="animate-bg-streak-b hero-line-shine absolute top-[54%] right-[12%] w-44 sm:w-64 h-[1.5px] bg-gradient-to-r from-transparent via-white/30 to-transparent"
          style={{ animationDelay: '-1.8s' }}
        />
        <div
          className="animate-line-v-glitch absolute top-[20%] left-[24%] w-px h-36 sm:h-48 bg-gradient-to-b from-transparent via-white/25 to-transparent"
          style={{ animationDelay: '-1.1s' }}
        />
        <div
          className="animate-line-v-glitch absolute top-[26%] right-[22%] w-px h-36 sm:h-48 bg-gradient-to-b from-transparent via-amber-300/35 to-transparent"
          style={{ animationDelay: '-3.9s' }}
        />
        {/* Extra boxes/streaks so the sides are not empty */}
        <div className="hero-box-glitch absolute top-[58%] left-[8%] w-[72px] h-[72px] bg-amber-400/[0.03] border border-amber-400/[0.09]" style={{ animationDelay: '-0.7s' }} />
        <div className="hero-box-glitch absolute top-[72%] left-[20%] w-[72px] h-[72px] bg-white/[0.02] border border-white/[0.05]" style={{ animationDelay: '-3.1s' }} />
        <div className="hero-box-glitch absolute top-[64%] right-[10%] w-[72px] h-[72px] bg-amber-400/[0.03] border border-amber-400/[0.09]" style={{ animationDelay: '-1.9s' }} />
        <div className="hero-box-glitch absolute top-[78%] right-[24%] w-[72px] h-[72px] bg-white/[0.02] border border-white/[0.05]" style={{ animationDelay: '-4.4s' }} />
        <div className="animate-bg-streak-b hero-line-shine absolute top-[82%] left-[12%] w-48 sm:w-72 h-px bg-gradient-to-r from-transparent via-amber-400/45 to-transparent" style={{ animationDelay: '-2.4s' }} />
        <div className="animate-bg-streak-a hero-line-shine absolute top-[70%] right-[10%] w-44 sm:w-64 h-[1.5px] bg-gradient-to-r from-transparent via-white/30 to-transparent" style={{ animationDelay: '-0.9s' }} />
        <div className="animate-line-v-glitch absolute top-[55%] left-[30%] w-px h-36 sm:h-48 bg-gradient-to-b from-transparent via-amber-300/35 to-transparent" style={{ animationDelay: '-2.8s' }} />
        <div className="animate-line-v-glitch absolute top-[58%] right-[30%] w-px h-36 sm:h-48 bg-gradient-to-b from-transparent via-white/25 to-transparent" style={{ animationDelay: '-1.5s' }} />
      </div>
      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-16 sm:pt-8 sm:pb-24 text-center">
        {/* Bare icon row — NO tiles: the icons sit directly on the
            section background (no bg, no padding, no border, no
            glow). Flanking SVGs are white in dark mode / gold in
            light; the centre cloud is the golden main logo in both
            modes. Icons are sized up so they read clearly without
            a tile around them (cloud biggest). */}
        {/* 3D glowing icon tiles (Nexora-style, site gold): centre
            cloud tile lit up, side tiles dimmer and tilted away. */}
        <div className="flow3d-row" aria-hidden="true">
          <span className="flow3d-tile flow3d-side flow3d-left">
            <Users className="h-8 w-8 sm:h-10 sm:w-10" />
          </span>
          <span className="flow3d-tile flow3d-center">
            <img
              src={AKATSUKI_CLOUD_SRC}
              alt=""
              className="h-14 w-14 sm:h-20 sm:w-20 object-contain"
            />
          </span>
          <span className="flow3d-tile flow3d-side flow3d-right">
            <TrendingUp className="h-8 w-8 sm:h-10 sm:w-10" />
          </span>
        </div>

        <div className="relative inline-block mt-8">
          <h2
            className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white"
            style={{ textWrap: 'balance' }}
          >
            Stop chasing creators.
            <br />
            Start <span className="text-amber-400">flowing.</span>
          </h2>
          <span
            aria-hidden="true"
            className="hero-text-shine pointer-events-none select-none absolute inset-0 font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight"
            style={{ textWrap: 'balance' }}
          >
            Stop chasing creators.
            <br />
            Start flowing.
          </span>
        </div>
        <p className="mx-auto mt-4 max-w-xl text-sm sm:text-base text-zinc-400 leading-relaxed">
          Verified creators, live tracking, USDC payouts — no switching
          tabs.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('join')}
            className="rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-zinc-900 shadow-[0_0_24px_rgba(250,204,21,0.35)] transition-colors hover:bg-amber-300 dark:bg-white dark:text-zinc-900 dark:shadow-[0_0_24px_rgba(255,255,255,0.35)] dark:hover:bg-zinc-200"
          >
            Join as Creator
          </button>
          <button
            type="button"
            onClick={() => onNavigate('partnership')}
            className="rounded-full border-2 border-amber-400 px-6 py-3 text-sm font-semibold text-amber-600 transition-colors hover:bg-amber-400/10 dark:border-white dark:text-white dark:hover:bg-white/10"
          >
            Run Campaign
          </button>
        </div>
      </div>
    </section>
  );
}

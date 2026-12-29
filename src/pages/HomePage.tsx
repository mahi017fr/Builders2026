import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { AppRoute, Campaign, CompletedCampaign, CreatorProfile } from '../types/builders';
import {
  fetchCompletedCampaigns,
  fetchPublicProfiles,
} from '../services/firestoreService';
import { BuildersBlockLogo } from '../components/ui/BuildersBlockLogo';
import { CompletedProgramCard } from '../components/programs/CompletedProgramCard';
import { VerifiedCreatorsSpotlight } from '../components/creators/VerifiedCreatorsSpotlight';
import { HowItWorksWorkflow } from '../components/home/HowItWorksWorkflow';
import { GlowTaglineCta } from '../components/home/GlowFlowSections';
import { PromoVideoSection } from '../components/home/PromoVideoSection';
import {
  getManualCreatorMetrics,
  getManualSiteMetrics,
  getSiteStats,
  resolveManualMetricsTotals,
  type ManualMetricsTotals,
  type SiteStats,
} from '../lib/creatorData';

interface HomePageProps {
  onNavigate: (route: AppRoute) => void;
  onSelectCampaign: (campaign: Campaign) => void;
  onSelectCreator: (profile: CreatorProfile) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

export function HomePage({
  onNavigate,
  onSelectCampaign,
  onSelectCreator,
  onOpenAuth,
}: HomePageProps) {

  const [campaigns, setCampaigns] = useState<CompletedCampaign[]>([]);
  const [creators, setCreators] = useState<CreatorProfile[]>([]);
  const [siteStats, setSiteStats] = useState<SiteStats | null>(null);
  const [manualTotals, setManualTotals] = useState<ManualMetricsTotals | null>(null);

  /* Public Programs section: ONLY completed campaigns with real
     results (server-computed). Active/upcoming campaigns are never
     public — approved creators see them in their dashboard. */
  const featuredCampaigns = useMemo(() => campaigns.slice(0, 3), [campaigns]);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const [completed, profRes] = await Promise.all([
          fetchCompletedCampaigns(),
          fetchPublicProfiles({ pageSize: 12, sortBy: 'creatorScore' }),
        ]);
        if (!mounted) return;
        // No fake/sample campaigns, ever. Only completed campaigns
        // with real results show here; when there are none the whole
        // Programs section is hidden.
        setCampaigns(completed);
        setCreators(profRes.items);
      } catch {
        if (!mounted) return;
        setCampaigns([]);
        setCreators([]);
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    getSiteStats().then((tracked) => {
      if (mounted && tracked) setSiteStats(tracked);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [metrics, siteMetrics, profiles] = await Promise.all([
        getManualCreatorMetrics(),
        getManualSiteMetrics(),
        fetchPublicProfiles({ pageSize: 100, sortBy: 'creatorScore' }).catch(
          () => null,
        ),
      ]);
      if (!mounted || !profiles) return;
      const approvedUids = profiles.items
        .filter(
          (profile) =>
            profile.verificationStatus === 'approved' && profile.isPublic,
        )
        .map((profile) => profile.uid);
      setManualTotals(
        resolveManualMetricsTotals(siteMetrics, metrics, approvedUids),
      );
    })();
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="bg-[#050507]">
      {/* Hero Section — Classic Architectural Grid & Golden Orbital Horizon */}
      <section className="relative overflow-hidden bg-[#020203]">
        {/* Very Faint Architectural Grid Backdrop with Radial Vignette */}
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

        {/* Subtle Glitch & Shine Box Tiles + Line Streaks */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {/* Architectural Grid Box Objects with Glitch + Diagonal Shine */}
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

          {/* Horizontal & Vertical Line Objects with Glitch + Subtle Shine */}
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
        </div>

        {/* Main Centered Hero Content */}
        <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 sm:pt-16 pb-20 sm:pb-24 text-center flex flex-col items-center">
          {/* Preserved Golden Square-Block AkatsukiLabs Logo */}
          <div className="mb-8 flex justify-center">
            <BuildersBlockLogo className="justify-center [&_svg]:max-w-[190px] sm:[&_svg]:max-w-[215px]" />
          </div>

          {/* Classic Two-Line Metallic Gradient Headline with Subtle Shine */}
          <div className="relative inline-block">
            <h1
              className="font-display font-normal tracking-[-0.03em] leading-[1.03] bg-gradient-to-b from-white via-zinc-200 to-zinc-500 bg-clip-text text-transparent"
              style={{
                fontSize: 'clamp(2.75rem, 5.6vw, 4.75rem)',
                textWrap: 'balance',
              }}
            >
              Become a
              <br />
              rewarded creator
            </h1>
            <span
              aria-hidden="true"
              className="hero-text-shine pointer-events-none select-none absolute inset-0 font-display font-normal tracking-[-0.03em] leading-[1.03]"
              style={{
                fontSize: 'clamp(2.75rem, 5.6vw, 4.75rem)',
                textWrap: 'balance',
              }}
            >
              Become a
              <br />
              rewarded creator
            </span>
          </div>

          {/* Hero Value Proposition */}
          <p className="mt-5 text-sm sm:text-base text-zinc-400 leading-relaxed max-w-lg mx-auto">
            Join thousands of creators earning securely with your creativity,
            growing faster, and building their brand with AkatsukiLabs
          </p>

          {/* Classic Dual Action Buttons */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <button
              type="button"
              onClick={() => onNavigate('join')}
              className="rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-sm px-6 py-2.5 transition-colors shadow-[0_0_24px_rgba(255,255,255,0.16)] cursor-pointer whitespace-nowrap"
            >
              Join Creator
            </button>
            <button
              type="button"
              onClick={() => onNavigate('partnership')}
              className="rounded-full bg-[#0B0B10]/90 hover:bg-white/[0.06] text-zinc-200 border border-white/25 hover:border-amber-400/40 font-medium text-sm px-6 py-2.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              Run Campaign
            </button>
          </div>
        </div>

        {/* Luminous Golden Orbital Horizon Curve */}
        <div className="relative w-full pointer-events-none select-none -mt-10 sm:-mt-16">
          {/* Atmospheric upward bloom above the arc */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-8 h-40"
            style={{
              background:
                'radial-gradient(ellipse 62% 100% at 50% 100%, rgba(250, 204, 21, 0.18), rgba(217, 119, 6, 0.06) 55%, transparent 82%)',
            }}
          />

          <svg
            viewBox="0 0 1440 165"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="relative block w-full h-[96px] sm:h-[145px]"
          >
            <defs>
              <linearGradient id="buildersHorizonCore" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#F59E0B" stopOpacity="0" />
                <stop offset="18%" stopColor="#D97706" stopOpacity="0.65" />
                <stop offset="50%" stopColor="#FEF08A" stopOpacity="1" />
                <stop offset="82%" stopColor="#D97706" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="buildersHorizonAura" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#F59E0B" stopOpacity="0" />
                <stop offset="22%" stopColor="#F59E0B" stopOpacity="0.45" />
                <stop offset="50%" stopColor="#FACC15" stopOpacity="0.9" />
                <stop offset="78%" stopColor="#F59E0B" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
              </linearGradient>
              <filter id="buildersArcGlowSm" x="-10%" y="-80%" width="120%" height="260%">
                <feGaussianBlur stdDeviation="5" />
              </filter>
              <filter id="buildersArcGlowLg" x="-10%" y="-120%" width="120%" height="340%">
                <feGaussianBlur stdDeviation="14" />
              </filter>
            </defs>

            {/* Solid black planetary foreground below the arc */}
            <path d="M -40 165 Q 720 -10 1480 165 L 1480 175 L -40 175 Z" fill="#000000" />

            {/* Wide golden atmospheric rim glow */}
            <path
              d="M -40 165 Q 720 -10 1480 165"
              fill="none"
              stroke="url(#buildersHorizonAura)"
              strokeWidth="18"
              filter="url(#buildersArcGlowLg)"
              opacity="0.55"
            />
            <path
              d="M -40 165 Q 720 -10 1480 165"
              fill="none"
              stroke="url(#buildersHorizonAura)"
              strokeWidth="6"
              filter="url(#buildersArcGlowSm)"
              opacity="0.85"
            />
            {/* Crisp luminous golden-champagne horizon rim */}
            <path
              d="M -40 165 Q 720 -10 1480 165"
              fill="none"
              stroke="url(#buildersHorizonCore)"
              strokeWidth="2.2"
            />
          </svg>
        </div>

        {/* Partnerships — Upcoming */}
        <div className="relative z-10 bg-black pt-2 pb-10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-white/40 text-center">
              Partnerships
            </p>
            <div className="mt-5 flex items-center justify-center gap-4 sm:gap-6">
              <span
                aria-hidden="true"
                className="h-px w-10 sm:w-16 bg-gradient-to-r from-transparent to-zinc-500/50"
              />
              <span className="pl-[0.35em] font-display text-base sm:text-lg font-bold tracking-[0.35em] uppercase text-white/70 whitespace-nowrap select-none">
                Upcoming
              </span>
              <span
                aria-hidden="true"
                className="h-px w-10 sm:w-16 bg-gradient-to-l from-transparent to-zinc-500/50"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Completed Programs — real results only; hidden entirely when
          nothing has completed yet. */}
      {featuredCampaigns.length > 0 && (
      <section className="relative overflow-hidden bg-[#000000] py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">

          {/* Giant Overlapping Section Title */}
          <h2
            className="relative z-0 text-center font-display font-bold bg-gradient-to-b from-white via-zinc-100 to-zinc-300/90 bg-clip-text text-transparent -mb-3 sm:-mb-5 lg:-mb-7 leading-none tracking-[-0.02em]"
            style={{ fontSize: 'clamp(3.75rem, 12vw, 9.25rem)' }}
          >
            Programs
          </h2>

          {/* 3 Frosted Liquid-Glass Program Cards */}
          <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {featuredCampaigns.map((camp) => (
              <CompletedProgramCard
                key={camp.campaignId}
                campaign={camp}
                onViewResults={onSelectCampaign}
              />
            ))}
          </div>

          {/* Centered Bottom Action Pill */}
          <div className="relative z-10 mt-10 flex justify-center">
            <button
              type="button"
              onClick={() => onNavigate('programs')}
              className="inline-flex items-center gap-2 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs sm:text-sm px-6 py-3 shadow-[0_0_24px_rgba(255,255,255,0.16)] transition-colors cursor-pointer"
            >
              <span>View all completed programs</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>

        </div>
      </section>

      )}

      {/* Verified Creators Spotlight — heading, CTAs and tracked stats (no image gallery) */}
      <VerifiedCreatorsSpotlight
        creators={creators}
        stats={siteStats}
        manualTotals={manualTotals}
        onSelectCreator={onSelectCreator}
        onNavigate={onNavigate}
      />

      {/* How AkatsukiLabs Works — connected workflow (two lanes) */}
      <HowItWorksWorkflow creators={creators} />

      {/* Gold glow tagline + CTA ("Stop chasing creators. Start
          flowing.") — the "YOUR CAMPAIGNS, ALWAYS RUNNING." flow
          diagram that used to sit here was removed 2026-12-04 at
          Mahi's request; this section is untouched. */}
      <GlowTaglineCta onNavigate={onNavigate} />

      {/* Promo film — the 20s AkatsukiLabs video, embedded with a player.
          Last section on the page, before the footer. */}
      <PromoVideoSection onNavigate={onNavigate} />
    </div>
  );
}

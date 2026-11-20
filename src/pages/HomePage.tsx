import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Check, CheckCircle2 } from 'lucide-react';
import { AppRoute, Campaign, CampaignApplication, CreatorProfile } from '../types/builders';
import {
  applyToCampaign,
  fetchCreatorCampaignApplications,
  fetchPublicCampaigns,
  fetchPublicProfiles,
} from '../services/firestoreService';
import { formatNumberCompact } from '../lib/validation';
import { useAuth } from '../context/AuthContext';
import { BuildersBlockLogo } from '../components/ui/BuildersBlockLogo';
import {
  Button,
  FormField,
  inputBaseClass,
  ResilientImage,
  useToast,
} from '../components/ui/Primitives';

interface HomePageProps {
  onNavigate: (route: AppRoute) => void;
  onSelectCampaign: (campaign: Campaign) => void;
  onSelectCreator: (profile: CreatorProfile) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

const HERO_PARTNERS = [
  'MICA',
  'BASE',
  'ALCHEMY',
  'CREATORWIRE',
  'ARBITRUM',
  'OPTIMISM',
  'CHAINLINK',
  'SOLANA',
];

export function HomePage({
  onNavigate,
  onSelectCampaign,
  onSelectCreator,
  onOpenAuth,
}: HomePageProps) {
  const { firebaseUser, creatorProfile, creatorApplication } = useAuth();
  const { showToast } = useToast();

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [creators, setCreators] = useState<CreatorProfile[]>([]);
  const [myApplications, setMyApplications] = useState<
    Record<string, CampaignApplication>
  >({});

  const [applyingCampaign, setApplyingCampaign] = useState<Campaign | null>(null);
  const [applyPitch, setApplyPitch] = useState('');
  const [applyBusy, setApplyBusy] = useState(false);

  const isApprovedCreator =
    Boolean(firebaseUser?.emailVerified) &&
    creatorProfile?.verificationStatus === 'approved';

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const [campRes, profRes] = await Promise.all([
          fetchPublicCampaigns({ pageSize: 6 }),
          fetchPublicProfiles({ pageSize: 12, sortBy: 'creatorScore' }),
        ]);
        if (!mounted) return;
        setCampaigns(campRes.items);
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
    if (!firebaseUser) {
      setMyApplications({});
      return;
    }
    fetchCreatorCampaignApplications(firebaseUser.uid)
      .then((apps) => {
        if (!mounted) return;
        const map: Record<string, CampaignApplication> = {};
        for (const a of apps) {
          map[a.campaignId] = a;
        }
        setMyApplications(map);
      })
      .catch(() => {
        if (mounted) setMyApplications({});
      });
    return () => {
      mounted = false;
    };
  }, [firebaseUser]);

  const handleQuickApplyClick = (camp: Campaign) => {
    if (!firebaseUser) {
      showToast({
        type: 'info',
        title: 'Sign in required',
        description: 'Sign in with an approved creator account to apply.',
      });
      onOpenAuth('login');
      return;
    }

    if (!firebaseUser.emailVerified) {
      showToast({
        type: 'error',
        title: 'Email verification required',
        description: 'Verify your email address before applying to campaigns.',
      });
      return;
    }

    if (!isApprovedCreator) {
      showToast({
        type: 'info',
        title:
          creatorApplication?.status === 'pending'
            ? 'Creator review in progress'
            : 'Approved creator account required',
        description:
          creatorApplication?.status === 'pending'
            ? 'Only approved creators can apply. Your 24-hour verification review is active.'
            : 'Complete your creator onboarding and wait for admin approval before applying.',
      });
      onNavigate('dashboard');
      return;
    }

    setApplyingCampaign(camp);
    setApplyPitch('');
  };

  const handleSubmitQuickApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyingCampaign || !creatorProfile || !isApprovedCreator) return;
    setApplyBusy(true);
    try {
      const appId = await applyToCampaign({
        campaign: applyingCampaign,
        profile: creatorProfile,
        message: applyPitch.trim() || undefined,
      });
      setMyApplications((prev) => ({
        ...prev,
        [applyingCampaign.campaignId]: {
          appId,
          campaignId: applyingCampaign.campaignId,
          campaignTitle: applyingCampaign.title,
          creatorUid: creatorProfile.uid,
          creatorName: creatorProfile.displayName,
          creatorUsername: creatorProfile.username,
          creatorAvatarUrl: creatorProfile.avatarUrl,
          message: applyPitch.trim() || undefined,
          portfolioSnapshot: creatorProfile.portfolioUrl || creatorProfile.xUrl,
          status: 'pending',
          createdAt: null,
          updatedAt: null,
        },
      }));
      showToast({
        type: 'success',
        title: 'Application submitted',
        description: `Applied to ${applyingCampaign.title}. Track status in your dashboard.`,
      });
      setApplyingCampaign(null);
      setApplyPitch('');
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Unable to submit application',
        description: err?.message || 'Check eligibility and slot availability.',
      });
    } finally {
      setApplyBusy(false);
    }
  };

  return (
    <div className="bg-[#050507]">
      {/* Hero Section — Classic Architectural Grid & Golden Orbital Horizon */}
      <section className="relative overflow-hidden bg-[#030305]">
        {/* Subtle Architectural Grid Backdrop with Radial Vignette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255, 255, 255, 0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.04) 1px, transparent 1px)',
            backgroundSize: '72px 72px',
            maskImage:
              'radial-gradient(ellipse 85% 75% at 50% 42%, black 35%, transparent 85%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 85% 75% at 50% 42%, black 35%, transparent 85%)',
          }}
        />

        {/* Faint CRT Scanline Texture & Subtle Architectural Glitch Tiles */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div
            className="absolute inset-0 opacity-40"
            style={{
              backgroundImage:
                'repeating-linear-gradient(to bottom, transparent 0px, transparent 3px, rgba(250, 204, 21, 0.015) 3px, rgba(250, 204, 21, 0.015) 4px)',
            }}
          />

          <div className="absolute top-[18%] left-[14%] w-[72px] h-[72px] bg-white/[0.03] animate-tile-flicker" />
          <div
            className="absolute top-[36%] left-[24%] w-[72px] h-[72px] bg-amber-400/[0.04] animate-tile-flicker"
            style={{ animationDelay: '-2.6s' }}
          />
          <div
            className="absolute top-[24%] right-[18%] w-[72px] h-[72px] bg-white/[0.03] animate-tile-flicker"
            style={{ animationDelay: '-4.2s' }}
          />
          <div
            className="absolute top-[48%] right-[26%] w-[72px] h-[72px] bg-amber-400/[0.035] animate-tile-flicker"
            style={{ animationDelay: '-1.4s' }}
          />

          {/* Subtle horizontal background glitch streaks */}
          <div className="animate-bg-streak-a absolute top-[28%] left-[10%] w-48 sm:w-72 h-px bg-gradient-to-r from-transparent via-amber-400/35 to-transparent" />
          <div className="animate-bg-streak-b absolute top-[54%] right-[12%] w-40 sm:w-64 h-[2px] bg-gradient-to-r from-transparent via-white/20 to-transparent" />
        </div>

        {/* Main Centered Hero Content */}
        <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 sm:pt-16 pb-20 sm:pb-24 text-center flex flex-col items-center">
          {/* Preserved Golden Square-Block BUILDERS Logo */}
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
            growing faster, and building their brand with BUILDERS
          </p>

          {/* Classic Dual Action Buttons */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <button
              type="button"
              onClick={() => onNavigate('programs')}
              className="rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-sm px-6 py-2.5 transition-colors shadow-[0_0_24px_rgba(255,255,255,0.16)] cursor-pointer whitespace-nowrap"
            >
              Get Started
            </button>
            <button
              type="button"
              onClick={() => onNavigate('join')}
              className="rounded-full bg-[#0B0B10]/90 hover:bg-white/[0.06] text-zinc-200 border border-white/[0.14] hover:border-amber-400/40 font-medium text-sm px-6 py-2.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              Join the community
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

        {/* Partnership With — Seamless Right-to-Left Wordmark Marquee inside Dark Horizon */}
        <div className="relative z-10 bg-black pt-2 pb-10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-white/40 text-center">
              Partnership with
            </p>
            <div
              className="creator-marquee-group mt-5 overflow-hidden"
              style={{
                maskImage:
                  'linear-gradient(to right, transparent, black 12%, black 88%, transparent)',
                WebkitMaskImage:
                  'linear-gradient(to right, transparent, black 12%, black 88%, transparent)',
              }}
            >
              <div className="animate-creator-left flex w-max items-center">
                {[...HERO_PARTNERS, ...HERO_PARTNERS].map((partner, idx) => (
                  <span
                    key={`${partner}-${idx}`}
                    className="px-7 sm:px-11 font-display text-base sm:text-lg font-bold tracking-[0.22em] uppercase text-white/30 hover:text-white/55 transition-colors whitespace-nowrap select-none"
                  >
                    {partner}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Creator Programs — Overlapping Giant Typography & Frosted Liquid Glass Cards */}
      <section className="relative overflow-hidden bg-[#000000] py-16 sm:py-24">
        <div className="max-w-[1640px] mx-auto px-4 sm:px-6 relative">

          {/* Quiet Section Label */}
          <p className="relative z-10 text-center text-xs sm:text-sm font-medium tracking-[0.04em] text-zinc-400 mb-3">
            Featured Creator Programs
          </p>

          {/* Giant Metallic Display Heading Overlapping Behind Top Glass Edge */}
          <h2
            className="relative z-0 text-center font-display font-bold tracking-[-0.045em] leading-[0.98] select-none bg-gradient-to-b from-white via-zinc-100 to-zinc-300/90 bg-clip-text text-transparent -mb-3 sm:-mb-4 lg:-mb-6"
            style={{ fontSize: 'clamp(4.25rem, 13.5vw, 10.25rem)' }}
          >
            Programs
          </h2>

          {/* 3 Frosted Liquid-Glass Program Cards */}
          <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            {campaigns.slice(0, 3).map((camp) => {
              const remainingSpots = Math.max(0, camp.maxSlots - camp.filledSlots);
              const todayStr = new Date().toISOString().slice(0, 10);
              const deadlinePassed = camp.applicationDeadline < todayStr;
              const existingApp = myApplications[camp.campaignId];
              const isOpenForApply =
                camp.status === 'active' && remainingSpots > 0 && !deadlinePassed;

              const checklistRows = [
                remainingSpots > 0
                  ? `${remainingSpots} creator ${remainingSpots === 1 ? 'spot' : 'spots'} left`
                  : '0 spots left (Full)',
                camp.rewardTerms,
                camp.status === 'active'
                  ? 'Approved BUILDERS creators eligible'
                  : 'Upcoming · Opening soon',
                camp.summary,
              ];

              return (
                <article
                  key={camp.campaignId}
                  className="group relative rounded-[24px] bg-[#060609]/60 backdrop-blur-2xl px-7 py-6 sm:px-8 sm:py-7 flex flex-col justify-between overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.85)] transition-transform duration-200 hover:-translate-y-0.5"
                >
                  {/* Clean Frosted Glass Edge Highlight */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-[24px]"
                    style={{
                      padding: '1px',
                      background:
                        'linear-gradient(135deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.09) 50%, rgba(255,255,255,0.14) 100%)',
                      WebkitMask:
                        'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
                      WebkitMaskComposite: 'xor',
                      mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
                      maskComposite: 'exclude',
                    }}
                  />

                  {/* Subtle Top Glass Specular Sheen */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-8 top-0 h-16 bg-gradient-to-b from-white/[0.06] to-transparent blur-md"
                  />

                  <div className="relative z-10">
                    {/* Hero Prize Pool & Campaign Name */}
                    <div className="pt-2">
                      <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400 mb-1.5">
                        Total Reward Pool
                      </p>
                      <p className="font-display text-3xl sm:text-[38px] font-bold text-white tracking-[-0.03em] leading-none tabular-nums flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <span>
                          {camp.rewardPool.toLocaleString()}
                          <span className="text-lg sm:text-xl font-medium text-zinc-300 ml-1.5">
                            {camp.currency}
                          </span>
                        </span>
                        <span className="font-sans text-xs sm:text-[13px] font-normal text-zinc-400 tracking-normal">
                          for {camp.maxSlots}{' '}
                          {camp.maxSlots === 1 ? 'creator' : 'creators'}
                        </span>
                      </p>
                      <h3 className="mt-2.5 text-sm font-medium text-zinc-300 line-clamp-1">
                        {camp.title}
                      </h3>
                    </div>

                    {/* Campaign Visual Image Slot */}
                    <div className="relative mt-5 h-36 sm:h-40 w-full rounded-2xl overflow-hidden bg-white/[0.03] border border-white/[0.08]">
                      <ResilientImage
                        src={camp.bannerUrl}
                        alt={camp.title}
                        fallbackTitle={camp.projectName}
                        className="w-full h-full object-cover opacity-90 group-hover:scale-[1.03] transition-transform duration-500"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060609]/70 via-transparent to-transparent"
                      />
                    </div>

                    {/* Clean Horizontal Hairline Divider */}
                    <div className="h-px w-full bg-white/[0.12] my-5" />

                    {/* Key Program Highlights */}
                    <ul className="space-y-3">
                      {checklistRows.map((row, rowIdx) => (
                        <li key={rowIdx} className="flex items-start gap-3">
                          <span
                            aria-hidden="true"
                            className="w-5 h-5 rounded-full bg-white/[0.08] border border-white/[0.14] flex items-center justify-center shrink-0 mt-0.5"
                          >
                            <Check className="w-3 h-3 text-zinc-200 stroke-[2.25]" />
                          </span>
                          <span className="text-[13px] sm:text-[13.5px] text-zinc-300 leading-snug line-clamp-1">
                            {row}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Bottom Full-Pill CTA + Subtle End Date & Capacity */}
                  <div className="relative z-10 mt-6 space-y-3">
                    {existingApp ? (
                      <button
                        type="button"
                        onClick={() => onNavigate('dashboard')}
                        className="w-full rounded-full py-3 px-5 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 bg-white/[0.1] hover:bg-white/[0.16] text-white border border-white/[0.18] transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        <span className="capitalize">
                          Applied · {existingApp.status}
                        </span>
                      </button>
                    ) : !isOpenForApply ? (
                      <button
                        type="button"
                        onClick={() => onSelectCampaign(camp)}
                        className="w-full rounded-full py-3 px-5 text-xs sm:text-sm font-semibold bg-white hover:bg-zinc-200 text-zinc-950 shadow-[0_0_24px_rgba(255,255,255,0.16)] transition-colors cursor-pointer"
                      >
                        {camp.status === 'upcoming'
                          ? 'Opens Soon · View Brief'
                          : remainingSpots === 0
                          ? 'Spots Full · View Brief'
                          : deadlinePassed
                          ? 'Deadline Passed'
                          : 'View Details'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleQuickApplyClick(camp)}
                        className="w-full rounded-full py-3 px-5 text-xs sm:text-sm font-semibold bg-white hover:bg-zinc-200 text-zinc-950 shadow-[0_0_24px_rgba(255,255,255,0.18)] transition-colors cursor-pointer"
                      >
                        {isApprovedCreator ? 'Apply Now' : 'Apply Program'}
                      </button>
                    )}

                    <div className="flex items-center justify-between gap-3 pt-0.5 text-[11.5px] text-zinc-400/80">
                      <span className="tabular-nums">Ends {camp.endDate}</span>
                      <span className="tabular-nums">
                        {remainingSpots > 0
                          ? `${remainingSpots} ${remainingSpots === 1 ? 'spot' : 'spots'} left`
                          : '0 spots left'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectCampaign(camp)}
                      className="block w-full text-center text-[11.5px] text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer"
                    >
                      View full brief
                    </button>
                  </div>
                </article>
              );
            })}
            {campaigns.length === 0 && (
              <p className="relative z-10 rounded-[24px] bg-[#060609]/60 backdrop-blur-2xl border border-white/[0.08] px-7 py-12 text-center text-sm text-zinc-400">
                No campaigns yet
              </p>
            )}
          </div>

          {/* Centered Bottom Action Pill */}
          <div className="relative z-10 mt-10 flex justify-center">
            <button
              type="button"
              onClick={() => onNavigate('programs')}
              className="inline-flex items-center gap-2 rounded-full bg-[#0A0A0F]/90 hover:bg-white/[0.1] border border-white/[0.14] px-5 py-2 text-xs sm:text-sm font-medium text-zinc-200 hover:text-white transition-colors cursor-pointer"
            >
              <span>View all creator programs</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Quick Apply Modal for Approved Creators */}
      {applyingCampaign && isApprovedCreator && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-apply-title"
        >
          <form
            onSubmit={handleSubmitQuickApply}
            className="w-full max-w-lg rounded-xl bg-[#0B0B10] border border-white/[0.12] p-6 space-y-5 shadow-2xl"
          >
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-amber-300">
                {applyingCampaign.projectName} ·{' '}
                {applyingCampaign.rewardPool.toLocaleString()}{' '}
                {applyingCampaign.currency} Prize Pool
              </p>
              <h3
                id="quick-apply-title"
                className="font-display text-xl font-semibold text-white"
              >
                Apply to {applyingCampaign.title}
              </h3>
              <p className="text-xs text-zinc-400">
                Applying as verified creator @{creatorProfile?.username}. One
                application per creator per program.
              </p>
            </div>

            <FormField
              label="Content Angle or Proposal (optional)"
              htmlFor="home-apply-pitch"
              hint="Briefly share your proposed thread, video, or distribution plan."
            >
              <textarea
                id="home-apply-pitch"
                rows={4}
                maxLength={1000}
                value={applyPitch}
                onChange={(e) => setApplyPitch(e.target.value)}
                placeholder="Outline your planned format, target angles, and prior ecosystem coverage..."
                className={inputBaseClass}
              />
            </FormField>

            <div className="flex items-center justify-end gap-3 pt-1">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setApplyingCampaign(null)}
                disabled={applyBusy}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={applyBusy}>
                {applyBusy ? 'Submitting...' : 'Submit Application'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Featured Verified Creators & Leaderboard Preview */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 border-t border-white/[0.06]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-2">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Verified Creators
              </h2>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Every creator in the BUILDERS directory passes manual portfolio,
                audience authenticity, and content quality review before applying to campaigns.
              </p>
            </div>

            <div className="space-y-3">
              {creators.slice(0, 3).map((creator) => (
                <button
                  key={creator.uid}
                  type="button"
                  onClick={() => onSelectCreator(creator)}
                  className="w-full text-left rounded-xl bg-[#0D0D11] border border-white/[0.08] p-4 flex items-center gap-4 hover:border-amber-400/40 transition-colors"
                >
                  <div className="w-12 h-12 rounded-full p-0.5 bg-gradient-to-br from-amber-300 to-amber-500 shrink-0">
                    <ResilientImage
                      src={creator.avatarUrl}
                      alt={creator.displayName}
                      className="w-full h-full rounded-full object-cover border border-[#0D0D11]"
                      fallbackTitle={creator.displayName[0]}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-white truncate">
                        {creator.displayName}
                      </p>
                      <CheckCircle2
                        className="w-3.5 h-3.5 text-amber-400 shrink-0"
                        aria-label="Verified creator"
                      />
                    </div>
                    <p className="text-xs text-zinc-400 truncate mt-0.5">
                      @{creator.username} · {creator.specialty || 'Web3 Creator'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-semibold text-amber-400 tabular-nums">
                      {creator.creatorScore.toLocaleString()}
                    </p>
                    <p className="text-[11px] text-zinc-500">Score</p>
                  </div>
                </button>
              ))}
              {creators.length === 0 && (
                <p className="rounded-xl bg-[#0D0D11] border border-white/[0.08] p-4 text-sm text-zinc-400">
                  No creators yet
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigate('creators')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-400 hover:text-amber-300"
            >
              <span>Browse creator directory</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>

          <div className="lg:col-span-7 space-y-5">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-white tracking-tight">
                  Leaderboard Preview
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Rankings calculated strictly from admin-verified campaign metrics.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('leaderboard')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-400 hover:text-amber-300 whitespace-nowrap"
              >
                <span>Full leaderboard</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#0D0D11] border border-white/[0.08] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                    <th className="py-3 px-4 font-medium">Rank</th>
                    <th className="py-3 px-4 font-medium">Creator</th>
                    <th className="py-3 px-4 font-medium text-right">Verified Views</th>
                    <th className="py-3 px-4 font-medium text-right">Campaigns</th>
                    <th className="py-3 px-4 font-medium text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-sm">
                  {creators.slice(0, 5).map((c, idx) => (
                    <tr
                      key={c.uid}
                      onClick={() => onSelectCreator(c)}
                      className="hover:bg-white/[0.03] cursor-pointer transition-colors"
                    >
                      <td className="py-3.5 px-4 font-mono text-zinc-400 tabular-nums">
                        #{idx + 1}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <ResilientImage
                            src={c.avatarUrl}
                            alt={c.displayName}
                            className="w-8 h-8 rounded-full object-cover shrink-0 ring-1 ring-amber-400/50"
                          />
                          <div className="min-w-0">
                            <p className="font-medium text-white truncate">
                              {c.displayName}
                            </p>
                            <p className="text-xs text-zinc-500 truncate">
                              @{c.username}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-zinc-300 tabular-nums">
                        {formatNumberCompact(c.verifiedViews)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-zinc-300 tabular-nums">
                        {c.completedCampaigns}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold text-amber-400 tabular-nums">
                        {c.creatorScore.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                  {creators.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 px-4 text-center text-sm text-zinc-400">
                        No creators yet
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* How BUILDERS Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 border-t border-white/[0.06]">
        <div className="max-w-2xl mb-10 space-y-2">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            How BUILDERS Works
          </h2>
          <p className="text-sm text-zinc-400">
            Structured execution for Web3 protocol teams and verified independent creators.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="rounded-xl bg-[#0D0D11] border border-white/[0.08] p-7 space-y-6">
            <div className="space-y-1">
              <p className="text-xs font-medium text-amber-400">For Creators</p>
              <h3 className="font-display text-xl font-semibold text-white">
                Creator Verification & Execution Path
              </h3>
            </div>
            <ol className="space-y-4 text-sm">
              <li className="flex gap-3">
                <span className="font-mono text-xs text-amber-400 pt-0.5">01.</span>
                <div>
                  <p className="font-medium text-zinc-100">Submit Verification Profile</p>
                  <p className="text-zinc-400 mt-0.5">
                    Share your X, YouTube, or technical writing portfolio for admin vetting.
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs text-amber-400 pt-0.5">02.</span>
                <div>
                  <p className="font-medium text-zinc-100">Apply to Eligible Programs</p>
                  <p className="text-zinc-400 mt-0.5">
                    Browse active reward pools, deliverables, and available creator slots.
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs text-amber-400 pt-0.5">03.</span>
                <div>
                  <p className="font-medium text-zinc-100">Publish & Submit Proof</p>
                  <p className="text-zinc-400 mt-0.5">
                    Deliver content within campaign timelines and submit post URLs for audit.
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs text-amber-400 pt-0.5">04.</span>
                <div>
                  <p className="font-medium text-zinc-100">Earn Verified Score & Rewards</p>
                  <p className="text-zinc-400 mt-0.5">
                    Approved deliverables update your public leaderboard rank and reward status.
                  </p>
                </div>
              </li>
            </ol>
          </div>

          <div className="rounded-xl bg-[#0D0D11] border border-white/[0.08] p-7 space-y-6">
            <div className="space-y-1">
              <p className="text-xs font-medium text-amber-400">For Web3 Projects</p>
              <h3 className="font-display text-xl font-semibold text-white">
                Managed Campaign Partnership Path
              </h3>
            </div>
            <ol className="space-y-4 text-sm">
              <li className="flex gap-3">
                <span className="font-mono text-xs text-amber-400 pt-0.5">01.</span>
                <div>
                  <p className="font-medium text-zinc-100">Submit Partnership Brief</p>
                  <p className="text-zinc-400 mt-0.5">
                    Outline campaign objectives, target channels, timeline, and reward budget.
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs text-amber-400 pt-0.5">02.</span>
                <div>
                  <p className="font-medium text-zinc-100">Campaign Structuring by BUILDERS</p>
                  <p className="text-zinc-400 mt-0.5">
                    Administrators configure slot caps, eligibility criteria, and deliverable specs.
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs text-amber-400 pt-0.5">03.</span>
                <div>
                  <p className="font-medium text-zinc-100">Curated Creator Allocation</p>
                  <p className="text-zinc-400 mt-0.5">
                    Only vetted creators whose strengths match the technical brief are approved.
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs text-amber-400 pt-0.5">04.</span>
                <div>
                  <p className="font-medium text-zinc-100">Audited Reporting & Settlement</p>
                  <p className="text-zinc-400 mt-0.5">
                    Every view, engagement, and reward payout is verified before entering analytics.
                  </p>
                </div>
              </li>
            </ol>
          </div>
        </div>
      </section>

      {/* Partnership CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 border-t border-white/[0.06]">
        <div className="rounded-xl bg-[#0D0D11] border border-amber-400/25 p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="space-y-3 max-w-2xl">
            <h2
              className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Launch Your Next Campaign With BUILDERS.
            </h2>
            <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
              Partner with our operations team to deploy structured creator programs,
              verified technical threads, and measurable ecosystem growth without noisy
              unvetted marketplaces.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Button size="lg" onClick={() => onNavigate('partnership')}>
              Apply for Partnership
            </Button>
            <Button
              size="lg"
              variant="secondary"
              onClick={() => onNavigate('about')}
            >
              Read Methodology
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

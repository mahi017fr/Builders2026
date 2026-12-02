import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, CheckCircle2 } from 'lucide-react';
import { AppRoute, Campaign, CampaignApplication, CreatorProfile } from '../types/builders';
import {
  applyToCampaign,
  fetchCreatorCampaignApplications,
  fetchPublicCampaigns,
  fetchPublicProfiles,
} from '../services/firestoreService';
import {
  SAMPLE_CAMPAIGNS,
  SAMPLE_CREATORS,
} from '../lib/demoData';
import { formatNumberCompact } from '../lib/validation';
import { useAuth } from '../context/AuthContext';
import { BuildersBlockLogo } from '../components/ui/BuildersBlockLogo';
import { ProgramGlassCard } from '../components/programs/ProgramGlassCard';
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

  /* Featured section shows the top 3 campaigns that are running right
     now: pinned campaigns first, then live (active) campaigns, ending
     soonest on top, then upcoming ones fill any remaining slots. */
  const featuredCampaigns = useMemo(() => {
    const rank = (c: Campaign) =>
      c.status === 'active' ? 0 : c.status === 'upcoming' ? 1 : 2;
    return [...campaigns]
      .sort(
        (a, b) =>
          Number(b.pinned ?? false) - Number(a.pinned ?? false) ||
          rank(a) - rank(b) ||
          a.endDate.localeCompare(b.endDate)
      )
      .slice(0, 3);
  }, [campaigns]);


  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const [campRes, profRes] = await Promise.all([
          fetchPublicCampaigns({ pageSize: 6 }),
          fetchPublicProfiles({ pageSize: 12, sortBy: 'creatorScore' }),
        ]);
        if (!mounted) return;
        if (campRes.items.length === 0 && profRes.items.length === 0) {
          setCampaigns(SAMPLE_CAMPAIGNS);
          setCreators(SAMPLE_CREATORS);
        } else {
          setCampaigns(campRes.items.length > 0 ? campRes.items : SAMPLE_CAMPAIGNS);
          setCreators(profRes.items.length > 0 ? profRes.items : SAMPLE_CREATORS);
        }
      } catch {
        if (!mounted) return;
        setCampaigns(SAMPLE_CAMPAIGNS);
        setCreators(SAMPLE_CREATORS);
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

    if (camp.createdBy === 'system_seed') {
      showToast({
        type: 'info',
        title: 'Showcase program preview',
        description:
          'Publish live campaigns from Admin Console to accept live creator applications.',
      });
      onSelectCampaign(camp);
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
              className="mt-5 overflow-hidden w-full"
              style={{
                maskImage:
                  'linear-gradient(to right, transparent, black 12%, black 88%, transparent)',
                WebkitMaskImage:
                  'linear-gradient(to right, transparent, black 12%, black 88%, transparent)',
              }}
            >
              <div className="animate-partner-marquee flex w-max items-center">
                {[
                  ...HERO_PARTNERS,
                  ...HERO_PARTNERS,
                  ...HERO_PARTNERS,
                  ...HERO_PARTNERS,
                ].map((partner, idx) => (
                  <span
                    key={`${partner}-${idx}`}
                    className="px-7 sm:px-11 font-display text-base sm:text-lg font-bold tracking-[0.22em] uppercase text-white/40 hover:text-white/70 transition-colors whitespace-nowrap select-none shrink-0"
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
        <div className="max-w-[1920px] mx-auto px-3 sm:px-4 relative">

          {/* Quiet Section Label */}
          <div className="relative z-10 text-center">
            <p className="text-xs sm:text-sm font-medium tracking-[0.18em] uppercase text-zinc-400">
              Featured Creator Programs
            </p>
          </div>

          {/* Giant Overlapping Section Title */}
          <h2
            className="relative z-0 text-center font-display font-bold bg-gradient-to-b from-white via-zinc-100 to-zinc-300/90 bg-clip-text text-transparent -mb-3 sm:-mb-4 lg:-mb-6 leading-none tracking-[-0.02em]"
            style={{ fontSize: 'clamp(4.25rem, 13.5vw, 10.25rem)' }}
          >
            Programs
          </h2>

          {/* 3 Frosted Liquid-Glass Program Cards */}
          <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {featuredCampaigns.map((camp) => (
              <ProgramGlassCard
                key={camp.campaignId}
                campaign={camp}
                existingApplication={myApplications[camp.campaignId]}
                isApprovedCreator={isApprovedCreator}
                onApply={handleQuickApplyClick}
                onViewBrief={onSelectCampaign}
                onOpenDashboard={() => onNavigate('dashboard')}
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

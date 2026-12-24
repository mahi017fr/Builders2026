import React, { useEffect } from 'react';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { AppRoute } from '../types/builders';
import { useAuth } from '../context/AuthContext';
import { CreatorOnboardingForm } from '../components/auth/CreatorOnboardingForm';
import { UnderReviewGate } from '../components/dashboard/ReviewCountdownGate';
import { BuildersBlockLogo } from '../components/ui/BuildersBlockLogo';
import { Button } from '../components/ui/Primitives';

interface JoinCreatorPageProps {
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onApplicationSubmitted?: () => void;
  onApprovedRedirect?: () => void;
}

export function JoinCreatorPage({
  onNavigate,
  onOpenAuth,
  onApplicationSubmitted,
  onApprovedRedirect,
}: JoinCreatorPageProps) {
  const {
    firebaseUser,
    creatorProfile,
    creatorApplication,
    refreshUserRecords,
    logout,
  } = useAuth();

  const isApproved = creatorProfile?.verificationStatus === 'approved';
  const isPending = creatorApplication?.status === 'pending';

  // Approved creators never stay on the join page — send them straight
  // to their dashboard (the button below is just a fallback).
  useEffect(() => {
    if (firebaseUser && isApproved) onApprovedRedirect?.();
  }, [firebaseUser, isApproved, onApprovedRedirect]);

  return (
    <div className="min-h-screen bg-[#000000] text-zinc-100 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Side — Luminous Halftone Dot-Matrix Light-Wave Panel with Top-Left AkatsukiLabs Logo */}
      <aside className="join-panel relative lg:col-span-5 bg-[#020204] flex flex-col justify-between px-8 sm:px-12 lg:px-14 py-10 lg:py-12 overflow-hidden">
        {/* Layer 1: Underlying Soft Light Waves (Warm Cream-Gold, White-Gold & Subtle Cool Slate) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {/* Upper-right sweeping luminous white-gold wave */}
          <div
            className="absolute -top-[14%] -right-[18%] w-[120%] h-[58%] rotate-[26deg] blur-2xl opacity-95"
            style={{
              background:
                'radial-gradient(ellipse 65% 48% at 58% 45%, rgba(255, 251, 235, 0.96) 0%, rgba(253, 224, 71, 0.55) 36%, rgba(148, 175, 215, 0.34) 64%, transparent 85%)',
            }}
          />

          {/* Secondary upper-center cool slate-blue shimmer */}
          <div
            className="absolute top-[12%] left-[20%] w-[78%] h-[42%] -rotate-[18deg] blur-2xl opacity-75"
            style={{
              background:
                'radial-gradient(ellipse 60% 45% at 55% 50%, rgba(147, 197, 253, 0.28) 0%, rgba(250, 204, 21, 0.16) 45%, transparent 78%)',
            }}
          />

          {/* Lower-left sweeping luminous warm cream-amber wave */}
          <div
            className="absolute -bottom-[14%] -left-[22%] w-[115%] h-[60%] rotate-[28deg] blur-2xl opacity-95"
            style={{
              background:
                'radial-gradient(ellipse 65% 48% at 45% 52%, rgba(255, 251, 235, 0.95) 0%, rgba(251, 191, 36, 0.52) 38%, rgba(148, 175, 215, 0.28) 66%, transparent 86%)',
            }}
          />

          {/* Deep dark diagonal corridor to keep headline & brand crisp */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 68% 46% at 32% 48%, rgba(2, 2, 4, 0.88) 0%, rgba(2, 2, 4, 0.58) 55%, transparent 90%)',
            }}
          />
        </div>

        {/* Layer 2: Halftone Circular Dot-Matrix Screen Mask */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(circle at center, transparent 0px, transparent 2.4px, rgba(2, 2, 4, 0.97) 4.1px)',
            backgroundSize: '10px 10px',
          }}
        />

        {/* Smooth Right & Bottom Edge Fade into Pure Black */}
        <div
          aria-hidden="true"
          className="pointer-events-none hidden lg:block absolute inset-y-0 right-0 w-40 bg-gradient-to-r from-transparent via-[#000000]/75 to-[#000000]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none lg:hidden absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-[#000000]"
        />

        {/* Layer 3: Subtle Contrast Scrim Behind Top Logo & Headline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#020204]/80 to-transparent"
        />

        {/* Top-Left AkatsukiLabs Logo */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-lg cursor-pointer"
            aria-label="Return to AkatsukiLabs home"
          >
            <BuildersBlockLogo className="[&_svg]:max-w-[140px]" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Home</span>
          </button>
        </div>

        {/* Light Editorial Content */}
        <div className="relative z-10 py-14 lg:py-0 max-w-sm space-y-4">
          <h1
            className="font-display font-bold text-white tracking-[-0.03em] leading-[1.05]"
            style={{
              fontSize: 'clamp(2.25rem, 3.6vw, 3.25rem)',
              textWrap: 'balance',
            }}
          >
            Get Rewarded
            <br />
            by posting
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed max-w-xs">
            Publish threads, insights, and campaign content for leading Web3
            protocols and earn verified payouts.
          </p>
        </div>

        {/* Minimal Footer Caption */}
        <div className="relative z-10">
          <p className="font-mono text-[11px] tracking-[0.22em] text-zinc-500 uppercase">
            Post. Verify. Earn.
          </p>
        </div>
      </aside>

      {/* Right Side — Pure Black Canvas, Borderless Form Directly on Background */}
      <main className="lg:col-span-7 bg-[#000000] flex items-center justify-center px-6 sm:px-10 lg:px-14 py-10 lg:py-12">
        <div className={`w-full ${isPending ? 'max-w-2xl' : 'max-w-xl'}`}>
          {firebaseUser && isApproved ? (
            <div className="space-y-4 py-6">
              <div className="flex items-center gap-2.5 text-emerald-400">
                <CheckCircle2 className="w-5 h-5" />
                <h2 className="font-display text-2xl font-bold text-white">
                  Creator Profile Approved
                </h2>
              </div>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Your creator handle{' '}
                <span className="text-white font-medium">
                  @{creatorProfile?.username}
                </span>{' '}
                is verified and ready.
              </p>
              <div className="pt-2">
                <Button onClick={() => onNavigate('dashboard')}>
                  Open Creator Dashboard
                </Button>
              </div>
            </div>
          ) : firebaseUser && isPending && creatorApplication ? (
            <UnderReviewGate
              application={creatorApplication}
              onRefresh={refreshUserRecords}
              onSignOut={() => void logout()}
            />
          ) : (
            <div className="space-y-5">
              {creatorApplication?.adminFeedback && (
                <div className="rounded-xl bg-[#0B0B10] border border-amber-400/30 px-4 py-3 text-xs text-amber-200">
                  <p className="font-semibold text-amber-300">Reviewer Note</p>
                  <p className="mt-1 leading-relaxed">
                    {creatorApplication.adminFeedback}
                  </p>
                </div>
              )}

              <CreatorOnboardingForm
                onSubmitted={() => onNavigate('dashboard')}
                onApplicationSubmitted={onApplicationSubmitted}
                onSignIn={() => onOpenAuth('login')}
              />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

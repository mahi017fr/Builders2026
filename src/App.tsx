/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { AppRoute, Campaign, CreatorProfile } from './types/builders';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/ui/Primitives';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { AuthModal } from './components/auth/AuthModal';
import { PrivySessionSync } from './components/auth/PrivySessionSync';
import { isPrivyXUser, PRIVY_X_ENABLED } from './lib/privy';
import { fetchCompletedCampaigns, fetchPublicProfiles } from './services/firestoreService';
import { getSiteStats } from './lib/creatorData';
import { FullPageLoader } from './components/ui/FullPageLoader';
import { HomePage } from './pages/HomePage';
import { ProgramsPage } from './pages/ProgramsPage';
import { CreatorsPage } from './pages/CreatorsPage';
import { PartnershipPage } from './pages/PartnershipPage';
import { AboutLegalPage } from './pages/AboutLegalPage';
import { CreatorDashboard } from './pages/CreatorDashboard';
import { AdminDashboard } from './pages/AdminDashboard';
import { JoinCreatorPage } from './pages/JoinCreatorPage';

type ParsedRoute = { route: AppRoute; campaign: Campaign | null; creator: CreatorProfile | null };

const noSelection = (route: AppRoute): ParsedRoute => ({ route, campaign: null, creator: null });

/** Map a URL path to the app route it should open (deep links like /admin, /programs/...). */
function parseRoute(pathname: string): ParsedRoute {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) return noSelection('home');
  const [first, second] = segments;
  if (first === 'programs') {
    // Deep links resolve against completed campaigns only (fetched in
    // the shell below); non-completed campaigns are never public.
    if (!second) return noSelection('programs');
    return { route: 'program-detail', campaign: null, creator: null };
  }
  if (first === 'creators') {
    if (!second) return noSelection('creators');
    return noSelection('creators');
  }
  const simple: AppRoute[] = ['join', 'partnership', 'about', 'terms', 'privacy', 'dashboard', 'admin'];
  if (simple.includes(first as AppRoute)) return noSelection(first as AppRoute);
  return noSelection('home');
}

/** The URL path for a route, so in-app navigation keeps the address bar in sync. */
function pathFor(route: AppRoute, campaign: Campaign | null, creator: CreatorProfile | null): string {
  switch (route) {
    case 'home':
      return '/';
    case 'program-detail':
      return campaign ? `/programs/${campaign.campaignId}` : '/programs';
    case 'creator-detail':
      return creator ? `/creators/${creator.username}` : '/creators';
    default:
      return `/${route}`;
  }
}

function BuildersAppShell() {
  const [initial] = useState(() => parseRoute(window.location.pathname));
  const [route, setRoute] = useState<AppRoute>(initial.route);
  // Per-page SEO title/description (SPA: update head on route change).
  useEffect(() => {
    const meta: Partial<Record<AppRoute, [string, string]>> = {
      home: ['AkatsukiLabs — Where Web3 Projects Meet Creators', 'AkatsukiLabs connects ambitious Web3 projects with verified creators to build communities, amplify campaigns, and drive measurable growth.'],
      creators: ['Verified Creators — AkatsukiLabs', 'Browse verified Web3 creators on AkatsukiLabs with live X stats, followers and specialties.'],
      programs: ['Creator Programs — AkatsukiLabs', 'Active and completed creator campaign programs on AkatsukiLabs with USDC rewards.'],
      join: ['Join as Creator — AkatsukiLabs', 'Apply to join AkatsukiLabs as a verified creator and earn USDC from Web3 campaigns.'],
      partnership: ['Run a Campaign — AkatsukiLabs', 'Partner with AkatsukiLabs to run creator campaigns for your Web3 project.'],
      about: ['About — AkatsukiLabs', 'About AkatsukiLabs, the marketplace where Web3 projects meet verified creators.'],
      terms: ['Terms — AkatsukiLabs', 'Terms of service for AkatsukiLabs.'],
      privacy: ['Privacy — AkatsukiLabs', 'Privacy policy for AkatsukiLabs.'],
    };
    const entry = meta[route];
    if (entry) {
      document.title = entry[0];
      document.querySelector('meta[name="description"]')?.setAttribute('content', entry[1]);
    }
  }, [route]);
  const [selectedCampaign, setSelectedCampaign] = useState<Campaign | null>(initial.campaign);
  // /programs/{id} deep link: resolve only against completed
  // campaigns (public). Anything else stays unselected and the
  // Programs page shows its empty state.
  useEffect(() => {
    const segments = window.location.pathname.split('/').filter(Boolean);
    if (segments[0] !== 'programs' || !segments[1]) return;
    let cancelled = false;
    fetchCompletedCampaigns().then((items) => {
      if (cancelled) return;
      const found = items.find((c) => c.campaignId === segments[1]);
      if (found) setSelectedCampaign(found);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const [selectedCreator, setSelectedCreator] = useState<CreatorProfile | null>(initial.creator);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');

  // Full-page boot loader: the whole page stays black/white with only
  // the logo animation until auth is ready AND the real data has
  // loaded. Minimum 2s so the cloud-draw is actually seen (the cloud
  // is fully revealed by ~62% of its 3.2s cycle); hard cap 10s so a
  // slow/failed source never hangs the site.
  const {
    isLoading: authLoading,
    firebaseUser,
    userAccount,
    creatorProfile,
    creatorApplication,
  } = useAuth();
  const [dataDone, setDataDone] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [booted, setBooted] = useState(false);
  const [submitLoaderVisible, setSubmitLoaderVisible] = useState(false);
  const [submitLoaderLeaving, setSubmitLoaderLeaving] = useState(false);
  const submitLoaderTimers = useRef<number[]>([]);
  const bootStartedAt = useRef(Date.now());
  const BOOT_MIN_MS = 2000;
  const BOOT_MAX_MS = 10000;

  // Kick off the real-data fetch once (same core data the home page
  // needs: campaigns + public profiles + tracked creator stats).
  // allSettled so a failed source never blocks; the cap forces it done.
  useEffect(() => {
    let cancelled = false;
    const cap = setTimeout(() => {
      if (!cancelled) setDataDone(true);
    }, BOOT_MAX_MS);
    void Promise.allSettled([
      fetchCompletedCampaigns(),
      fetchPublicProfiles({ pageSize: 12, sortBy: 'creatorScore' }),
      getSiteStats(),
    ]).then(() => {
      if (!cancelled) setDataDone(true);
    });
    return () => {
      cancelled = true;
      clearTimeout(cap);
    };
  }, []);

  // Hide the loader once auth is ready and the real data has settled
  // (and the animation has had its minimum moment), then fade it out.
  useEffect(() => {
    if (booted || leaving) return;
    if (authLoading || !dataDone) return;
    const remaining = BOOT_MIN_MS - (Date.now() - bootStartedAt.current);
    const t = setTimeout(() => setLeaving(true), Math.max(0, remaining));
    return () => clearTimeout(t);
  }, [authLoading, dataDone, booted, leaving]);

  // Unmount the overlay after the fade finishes.
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setBooted(true), 500);
    return () => clearTimeout(t);
  }, [leaving]);

  // Back/forward buttons: follow the URL back to its route.
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseRoute(window.location.pathname);
      setRoute(parsed.route);
      setSelectedCampaign(parsed.campaign);
      setSelectedCreator(parsed.creator);
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = (next: AppRoute) => {
    const campaign = next === 'program-detail' ? selectedCampaign : null;
    const creator = next === 'creator-detail' ? selectedCreator : null;
    if (next !== 'program-detail') setSelectedCampaign(null);
    if (next !== 'creator-detail') setSelectedCreator(null);
    setRoute(next);
    window.history.pushState(null, '', pathFor(next, campaign, creator));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // After a successful application submit, reuse the same full-screen
  // loader as app boot for 1.5s, then navigate to the waitlist page
  // while the loader fades out over 500ms.
  useEffect(
    () => () => {
      submitLoaderTimers.current.forEach((timer) => window.clearTimeout(timer));
    },
    []
  );

  const handleApplicationSubmitted = () => {
    submitLoaderTimers.current.forEach((timer) => window.clearTimeout(timer));
    submitLoaderTimers.current = [];
    setSubmitLoaderLeaving(false);
    setSubmitLoaderVisible(true);

    const navigateTimer = window.setTimeout(() => {
      if (route !== 'dashboard') {
        navigateTo('dashboard');
      } else {
        window.scrollTo({ top: 0 });
      }
      setSubmitLoaderLeaving(true);
      const hideTimer = window.setTimeout(() => {
        setSubmitLoaderVisible(false);
        setSubmitLoaderLeaving(false);
      }, 500);
      submitLoaderTimers.current.push(hideTimer);
    }, 1500);
    submitLoaderTimers.current.push(navigateTimer);
  };

  const handleSelectCampaign = (camp: Campaign | null) => {
    setSelectedCampaign(camp);
    setRoute(camp ? 'program-detail' : 'programs');
    window.history.pushState(null, '', camp ? `/programs/${camp.campaignId}` : '/programs');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCreator = (profile: CreatorProfile | null) => {
    setSelectedCreator(profile);
    setRoute(profile ? 'creator-detail' : 'creators');
    window.history.pushState(null, '', profile ? `/creators/${profile.username}` : '/creators');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAuth = (mode: 'login' | 'signup') => {
    if (mode === 'signup') {
      navigateTo('join');
      return;
    }
    setAuthMode('login');
    setAuthModalOpen(true);
  };

  const isFullscreenJoin = route === 'join';
  // The approved dashboard has its own chrome (pill dock + home cloud)
  // and no site navbar. The pending-review screen is the exception: it
  // keeps the same floating pill navbar as the main site.
  const isDashboard = route === 'dashboard';
  // Admin panel has its own sidebar/topbar — no site navbar/menu or footer,
  // including the signed-out admin login screen.
  const isAdmin = route === 'admin';
  const isPendingReview =
    isDashboard &&
    Boolean(firebaseUser) &&
    Boolean(firebaseUser?.emailVerified || isPrivyXUser(firebaseUser)) &&
    userAccount?.accountStatus !== 'suspended' &&
    creatorProfile?.verificationStatus !== 'approved' &&
    creatorApplication?.status === 'pending';

  return (
    <div className="min-h-screen flex flex-col bg-[#050507] text-zinc-100">
      {!booted && <FullPageLoader leaving={leaving} />}
      {submitLoaderVisible && (
        <FullPageLoader leaving={submitLoaderLeaving} />
      )}

      {!isFullscreenJoin && !isAdmin && (!isDashboard || isPendingReview) && (
        <Navbar
          currentRoute={route}
          onNavigate={navigateTo}
          onOpenAuth={openAuth}
        />
      )}

      <div className="flex-1">
        {route === 'home' && (
          <HomePage
            onNavigate={navigateTo}
            onSelectCampaign={(camp) => handleSelectCampaign(camp)}
            onSelectCreator={(prof) => handleSelectCreator(prof)}
            onOpenAuth={openAuth}
          />
        )}

        {route === 'join' && (
          <JoinCreatorPage
            onNavigate={navigateTo}
            onOpenAuth={openAuth}
            onApplicationSubmitted={handleApplicationSubmitted}
          />
        )}

        {(route === 'programs' || route === 'program-detail') && (
          <ProgramsPage
            selectedCampaign={selectedCampaign}
            onSelectCampaign={handleSelectCampaign}
            onOpenAuth={openAuth}
            onGoDashboard={() => navigateTo('dashboard')}
          />
        )}

        {(route === 'creators' || route === 'creator-detail') && (
          <CreatorsPage
            selectedCreator={selectedCreator}
            onSelectCreator={handleSelectCreator}
          />
        )}

        {route === 'partnership' && <PartnershipPage />}

        {(route === 'about' || route === 'terms' || route === 'privacy') && (
          <AboutLegalPage mode={route} onNavigate={navigateTo} />
        )}

        {route === 'dashboard' && (
          <CreatorDashboard
            onNavigate={navigateTo}
            onSelectCampaign={(camp) => handleSelectCampaign(camp)}
            onApplicationSubmitted={handleApplicationSubmitted}
          />
        )}

        {route === 'admin' && (
          <AdminDashboard onBackToSite={() => navigateTo('home')} />
        )}
      </div>

      {!isFullscreenJoin && !isDashboard && !isAdmin && (
        <Footer onNavigate={navigateTo} onOpenAuth={openAuth} />
      )}

      <AuthModal
        open={authModalOpen}
        initialMode={authMode}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={() => navigateTo('dashboard')}
        onGoJoin={() => {
          setAuthModalOpen(false);
          navigateTo('join');
        }}
      />
    </div>
  );
}


export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <ThemeProvider>
          <AuthProvider>
            {PRIVY_X_ENABLED && <PrivySessionSync />}
            <BuildersAppShell />
          </AuthProvider>
        </ThemeProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { AppRoute, Campaign, CreatorProfile } from './types/builders';
import { SAMPLE_CAMPAIGNS, SAMPLE_CREATORS } from './lib/demoData';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/ui/Primitives';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { AuthModal } from './components/auth/AuthModal';
import { PrivySessionSync } from './components/auth/PrivySessionSync';
import { PRIVY_X_ENABLED } from './lib/privy';
import { HomePage } from './pages/HomePage';
import { ProgramsPage } from './pages/ProgramsPage';
import { CreatorsPage } from './pages/CreatorsPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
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
    if (!second) return noSelection('programs');
    const campaign = SAMPLE_CAMPAIGNS.find((c) => c.campaignId === second) ?? null;
    return campaign ? { route: 'program-detail', campaign, creator: null } : noSelection('programs');
  }
  if (first === 'creators') {
    if (!second) return noSelection('creators');
    const creator = SAMPLE_CREATORS.find((c) => c.uid === second || c.username === second) ?? null;
    return creator ? { route: 'creator-detail', campaign: null, creator } : noSelection('creators');
  }
  const simple: AppRoute[] = ['join', 'leaderboard', 'partnership', 'about', 'terms', 'privacy', 'dashboard', 'admin'];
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
  const [selectedCampaign, setSelectedCampaign] = useState<Campaign | null>(initial.campaign);
  const [selectedCreator, setSelectedCreator] = useState<CreatorProfile | null>(initial.creator);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');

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

  return (
    <div className="min-h-screen flex flex-col bg-[#050507] text-zinc-100">
      {!isFullscreenJoin && (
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
          <JoinCreatorPage onNavigate={navigateTo} onOpenAuth={openAuth} />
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

        {route === 'leaderboard' && (
          <LeaderboardPage
            onSelectCreator={(prof) => handleSelectCreator(prof)}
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
          />
        )}

        {route === 'admin' && (
          <AdminDashboard onBackToSite={() => navigateTo('home')} />
        )}
      </div>

      {!isFullscreenJoin && (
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

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AppRoute, Campaign, CreatorProfile } from './types/builders';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/ui/Primitives';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { AuthModal } from './components/auth/AuthModal';
import { HomePage } from './pages/HomePage';
import { ProgramsPage } from './pages/ProgramsPage';
import { CreatorsPage } from './pages/CreatorsPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { PartnershipPage } from './pages/PartnershipPage';
import { AboutLegalPage } from './pages/AboutLegalPage';
import { CreatorDashboard } from './pages/CreatorDashboard';
import { AdminDashboard } from './pages/AdminDashboard';
import { JoinCreatorPage } from './pages/JoinCreatorPage';

function BuildersAppShell() {
  const [route, setRoute] = useState<AppRoute>('home');
  const [selectedCampaign, setSelectedCampaign] = useState<Campaign | null>(null);
  const [selectedCreator, setSelectedCreator] = useState<CreatorProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');

  const navigateTo = (next: AppRoute) => {
    if (next !== 'program-detail') setSelectedCampaign(null);
    if (next !== 'creator-detail') setSelectedCreator(null);
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCampaign = (camp: Campaign | null) => {
    setSelectedCampaign(camp);
    setRoute(camp ? 'program-detail' : 'programs');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCreator = (profile: CreatorProfile | null) => {
    setSelectedCreator(profile);
    setRoute(profile ? 'creator-detail' : 'creators');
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
            <BuildersAppShell />
          </AuthProvider>
        </ThemeProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}

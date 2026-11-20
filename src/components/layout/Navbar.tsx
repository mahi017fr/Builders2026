import React, { useState } from 'react';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import { AppRoute } from '../../types/builders';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../ui/Primitives';

interface NavbarProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

export function Navbar({ currentRoute, onNavigate, onOpenAuth }: NavbarProps) {
  const { firebaseUser, isAdmin, unreadCount } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { label: string; route: AppRoute }[] = [
    { label: 'Programs', route: 'programs' },
    { label: 'Creators', route: 'creators' },
    { label: 'Leaderboard', route: 'leaderboard' },
    { label: 'Partners', route: 'partnership' },
    { label: 'About', route: 'about' },
  ];

  const handleNav = (route: AppRoute) => {
    setMobileOpen(false);
    onNavigate(route);
  };

  return (
    <header className="sticky top-0 z-40 px-4 sm:px-6 lg:px-8 pt-3.5 pb-2 bg-gradient-to-b from-[#000000] via-[#000000]/90 to-transparent pointer-events-none">
      <div className="max-w-5xl mx-auto rounded-full bg-[#000000] border border-white/[0.08] px-2.5 sm:px-3 py-2 flex items-center justify-between gap-6 shadow-[0_14px_40px_rgba(0,0,0,0.85)] pointer-events-auto">
        {/* Zone 1: Emblem + BUILDERS Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="inline-flex items-center gap-2.5 pl-1 pr-2 py-0.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="w-9 h-9 inline-flex items-center justify-center shrink-0"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <rect x="0" y="0" width="6" height="6" rx="1" fill="#FACC15" />
              <rect x="8" y="0" width="6" height="6" rx="1" fill="#FACC15" />
              <rect x="0" y="8" width="6" height="6" rx="1" fill="#FACC15" />
              <rect x="8" y="8" width="6" height="6" rx="1" fill="#FACC15" />
            </svg>
          </span>
          <span className="font-display text-base font-bold tracking-tight text-white">
            BUILDERS
          </span>
        </button>

        {/* Zone 2: 5 concise single-line nav links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-6 lg:gap-7 text-sm font-medium"
        >
          {navItems.map((item) => {
            const active = currentRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNav(item.route)}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded cursor-pointer ${
                  active
                    ? 'text-amber-400 font-semibold'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Capsule CTA button with circular arrow badge */}
        <div className="hidden md:flex items-center shrink-0">
          {firebaseUser ? (
            <button
              type="button"
              onClick={() => handleNav('dashboard')}
              className="rounded-full bg-white/[0.08] hover:bg-white/[0.14] pl-4 pr-1.5 py-1.5 inline-flex items-center gap-3 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <span>Dashboard</span>
              {unreadCount > 0 && (
                <span className="font-mono text-[11px] bg-amber-400/20 text-amber-300 px-1.5 py-0.5 rounded-full">
                  {unreadCount}
                </span>
              )}
              <span className="w-8 h-8 rounded-full bg-white text-zinc-950 flex items-center justify-center shrink-0">
                <ArrowUpRight className="w-4 h-4 stroke-[2.25]" />
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNav('join')}
              className="rounded-full bg-white/[0.08] hover:bg-white/[0.14] pl-4 pr-1.5 py-1.5 inline-flex items-center gap-3 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <span>Join as Creator</span>
              <span className="w-8 h-8 rounded-full bg-white text-zinc-950 flex items-center justify-center shrink-0">
                <ArrowUpRight className="w-4 h-4 stroke-[2.25]" />
              </span>
            </button>
          )}
        </div>

        {/* Mobile menu trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileOpen}
          className="md:hidden p-2 text-zinc-300 hover:text-amber-300 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 mr-1"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden max-w-5xl mx-auto mt-2 rounded-2xl bg-[#000000] border border-white/[0.08] p-4 space-y-1.5 shadow-[0_18px_45px_rgba(0,0,0,0.9)] pointer-events-auto">
          <button
            type="button"
            onClick={() => handleNav('home')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-zinc-200 hover:bg-white/[0.06] rounded-xl"
          >
            Home
          </button>
          {navItems.map((item) => (
            <button
              key={item.route}
              type="button"
              onClick={() => handleNav(item.route)}
              className={`block w-full text-left px-3 py-2.5 text-sm font-medium rounded-xl ${
                currentRoute === item.route
                  ? 'bg-amber-400/15 text-amber-300'
                  : 'text-zinc-300 hover:bg-white/[0.06]'
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="pt-2 flex flex-col gap-2">
            {firebaseUser ? (
              <>
                <Button onClick={() => handleNav('dashboard')} className="w-full rounded-full">
                  Creator Dashboard
                </Button>
                {isAdmin && (
                  <Button
                    variant="secondary"
                    onClick={() => handleNav('admin')}
                    className="w-full rounded-full"
                  >
                    Admin Console
                  </Button>
                )}
              </>
            ) : (
              <>
                <Button
                  onClick={() => handleNav('join')}
                  className="w-full rounded-full"
                >
                  Join as Creator
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenAuth('login');
                  }}
                  className="w-full rounded-full"
                >
                  Log in
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

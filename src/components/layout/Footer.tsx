import React from 'react';
import { AppRoute } from '../../types/builders';
import { AKATSUKI_CLOUD_SRC } from '../ui/BuildersBlockLogo';

interface FooterProps {
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

export function Footer({ onNavigate, onOpenAuth }: FooterProps) {
  return (
    <footer className="border-t border-amber-400/15 bg-[#050507]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10">
          <div className="md:col-span-2 space-y-3">
            <p className="font-display text-lg font-bold text-amber-400 tracking-tight inline-flex items-center gap-2.5">
              <img
                src={AKATSUKI_CLOUD_SRC}
                alt=""
                aria-hidden="true"
                className="h-5 w-auto shrink-0 [filter:drop-shadow(0_1px_4px_rgba(0,0,0,0.35))]"
              />
              AKATSUKI
            </p>
            <p className="text-sm text-zinc-400 max-w-sm leading-relaxed">
              Where Web3 Projects Meet Creators. One platform. Verified creators.
              Real campaigns. Measurable growth.
            </p>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold text-zinc-300 tracking-wide">
              Platform
            </p>
            <ul className="space-y-2 text-sm text-zinc-400">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('programs')}
                  className="hover:text-white transition-colors"
                >
                  Creator Programs
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('creators')}
                  className="hover:text-white transition-colors"
                >
                  Creators
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('leaderboard')}
                  className="hover:text-white transition-colors"
                >
                  Leaderboard
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('partnership')}
                  className="hover:text-white transition-colors"
                >
                  Project Partnership
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold text-zinc-300 tracking-wide">
              Governance & Access
            </p>
            <ul className="space-y-2 text-sm text-zinc-400">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="hover:text-white transition-colors"
                >
                  About AkatsukiLabs
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('terms')}
                  className="hover:text-white transition-colors"
                >
                  Terms of Service
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('privacy')}
                  className="hover:text-white transition-colors"
                >
                  Privacy Policy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="hover:text-white transition-colors"
                >
                  Creator Sign In
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-white/[0.06] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-zinc-500">
          <p>© {new Date().getFullYear()} AkatsukiLabs. All rights reserved.</p>
          <div className="flex items-center gap-5">
            <a
              href="https://x.com"
              target="_blank"
              rel="noreferrer"
              className="hover:text-zinc-300 transition-colors"
            >
              X (Twitter)
            </a>
            <a
              href="https://discord.com"
              target="_blank"
              rel="noreferrer"
              className="hover:text-zinc-300 transition-colors"
            >
              Discord
            </a>
            <a
              href="https://t.me"
              target="_blank"
              rel="noreferrer"
              className="hover:text-zinc-300 transition-colors"
            >
              Telegram
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

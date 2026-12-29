import React from 'react';
import { AppRoute } from '../../types/builders';
import { AKATSUKI_CLOUD_SRC } from '../ui/BuildersBlockLogo';

interface FooterProps {
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

/**
 * Site footer — brand + link columns on top, copyright row, then the
 * giant AKATSUKILABS wordmark in white (gold in light mode), fading
 * edges. Colours use the utilities the light theme already remaps in
 * index.css (bg-[#050507], text-white, text-zinc-*), and the giant
 * word's gradient has its own html.light variant there, so the footer
 * reads correctly in both dark and white mode.
 */
export function Footer({ onNavigate, onOpenAuth }: FooterProps) {
  const linkClass =
    'hover:text-amber-400 transition-colors text-left inline-block py-1 lg:py-0';
  const headingClass =
    'font-display text-[15px] lg:text-base font-semibold text-white mb-3 lg:mb-4';
  const listClass = 'space-y-1.5 lg:space-y-3 text-sm lg:text-[15px] text-zinc-400';

  return (
    <footer className="border-t border-amber-400/15 bg-[#050507] overflow-hidden">
      <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 pt-12 lg:pt-16">
        <div className="grid grid-cols-1 lg:grid-cols-[1.7fr_repeat(4,1fr)] gap-y-8 lg:gap-x-8 lg:gap-y-12">
          <div className="pr-0 lg:pr-10">
            <p className="font-display text-2xl lg:text-[28px] font-extrabold text-white tracking-tight inline-flex items-center gap-2.5">
              <img
                src={AKATSUKI_CLOUD_SRC}
                alt=""
                aria-hidden="true"
                className="h-6 w-auto shrink-0 [filter:drop-shadow(0_1px_4px_rgba(0,0,0,0.35))]"
              />
              AKATSUKILABS
            </p>
            <p className="text-sm lg:text-[15px] text-zinc-400 max-w-sm leading-relaxed mt-3 lg:mt-4">
              AkatsukiLabs is where Web3 projects meet verified creators —
              real campaigns, USDC payouts, and measurable growth.
            </p>
          </div>

          <div className="pb-7 border-b border-white/[0.08] lg:pb-0 lg:border-b-0">
            <p className={headingClass}>Quick link</p>
            <ul className={listClass}>
              <li>
                <button type="button" onClick={() => onNavigate('home')} className={linkClass}>
                  Home
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('creators')} className={linkClass}>
                  Creators
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('programs')} className={linkClass}>
                  Creator Programs
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('join')} className={linkClass}>
                  Join as Creator
                </button>
              </li>
            </ul>
          </div>

          <div className="pb-7 border-b border-white/[0.08] lg:pb-0 lg:border-b-0">
            <p className={headingClass}>Company</p>
            <ul className={listClass}>
              <li>
                <button type="button" onClick={() => onNavigate('about')} className={linkClass}>
                  About us
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('partnership')} className={linkClass}>
                  Project Partnership
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onOpenAuth('login')} className={linkClass}>
                  Creator Sign In
                </button>
              </li>
            </ul>
          </div>

          <div className="pb-7 border-b border-white/[0.08] lg:pb-0 lg:border-b-0">
            <p className={headingClass}>Others</p>
            <ul className={listClass}>
              <li>
                <button type="button" onClick={() => onNavigate('terms')} className={linkClass}>
                  Terms of Service
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('privacy')} className={linkClass}>
                  Privacy Policy
                </button>
              </li>
            </ul>
          </div>

          <div className="pb-7 border-b border-white/[0.08] lg:pb-0 lg:border-b-0">
            <p className={headingClass}>Social</p>
            <ul className={listClass}>
              <li>
                <a href="https://x.com/labsakatsukigg" target="_blank" rel="noreferrer" className={linkClass}>
                  X (Twitter)
                </a>
              </li>
              <li>
                <a href="https://t.me/akatsukilabsgg" target="_blank" rel="noreferrer" className={linkClass}>
                  Telegram
                </a>
              </li>
              <li>
                <a href="https://discord.gg/GZ5a47dUq" target="_blank" rel="noreferrer" className={linkClass}>
                  Discord
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 lg:mt-16 pt-6 lg:pt-0 border-t border-white/[0.06] lg:border-t-0 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 sm:gap-3 text-left text-[13px] lg:text-sm text-zinc-400">
          <p>© {new Date().getFullYear()} AkatsukiLabs. All rights reserved.</p>
          <p>Where Web3 Projects Meet Creators</p>
        </div>

        <p aria-hidden="true" className="footer-giant-word">
          AKATSUKILABS
        </p>
      </div>
    </footer>
  );
}

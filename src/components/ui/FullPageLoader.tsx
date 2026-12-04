import React from 'react';
import { LogoLoader } from './LogoLoader';
import { BuildersBlockLogo } from './BuildersBlockLogo';

// Full-page loading screen — shown while the app boots (auth + real
// data). The whole page is black (dark mode) or white (light mode) and
// ONLY the logo animation shows, centred, with the hero's gold
// block-letter AKATSUKI wordmark underneath. `leaving` fades it out;
// the parent unmounts it after the fade.
export function FullPageLoader({ leaving = false }: { leaving?: boolean }) {
  return (
    <div
      role="status"
      aria-label="Loading AkatsukiLabs"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center gap-5 bg-black transition-opacity duration-500 ${
        leaving ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <LogoLoader size={60} />
      <BuildersBlockLogo lettersOnly className="justify-center [&_svg]:max-w-[150px]" />
    </div>
  );
}

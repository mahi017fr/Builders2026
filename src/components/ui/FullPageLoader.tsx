import React from 'react';
import { LogoLoader } from './LogoLoader';

// Full-page loading screen — shown while the app boots (auth + real
// data). The whole page is black (dark mode) or white (light mode) and
// ONLY the logo animation shows, centred. `leaving` fades it out;
// the parent unmounts it after the fade.
export function FullPageLoader({ leaving = false }: { leaving?: boolean }) {
  return (
    <div
      role="status"
      aria-label="Loading BUILDERS"
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-black transition-opacity duration-500 ${
        leaving ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <LogoLoader size={120} />
    </div>
  );
}

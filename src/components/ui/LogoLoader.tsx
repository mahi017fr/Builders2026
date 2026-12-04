import React from 'react';
import { AKATSUKI_CLOUD_SRC } from './BuildersBlockLogo';

// Akatsuki logo loading animation — 1 box -> 4 boxes -> shine -> cloud.
//
// The 4 gold squares split from one box and a shine sweeps across, then
// the squares fade out and the gold Akatsuki cloud fades in as the final
// logo (the cloud is the brand mark now). The block-letter AKATSUKI
// wordmark sits below the animation in FullPageLoader.
//
// Cycle (3.2s, loops): single box fades in at the centre and pulses,
// splits into 4 solid squares, a shine sweeps across, the cloud fades in
// (squares fade out), the cloud holds, then everything fades and the
// cycle restarts. Sizes derive from the `size` prop; the keyframes live
// in src/index.css (logo-loader).

interface LogoLoaderProps {
  /** Emblem size in px (the 2x2 grid). Default 96. */
  size?: number;
  className?: string;
  label?: string;
}

export function LogoLoader({ size = 96, className = '', label = 'AkatsukiLabs loading' }: LogoLoaderProps) {
  // 34-unit emblem: square 15, gap 4, radius 1.5, centre offset 9.5.
  const sq = (size * 15) / 34;
  const gap = (size * 4) / 34;
  const r = (size * 1.5) / 34;
  const c = (sq + gap) / 2;
  // The cloud is wider than the square emblem; ~1.5x the emblem width
  // keeps it the same visual height as the boxes it replaces.
  const cloudW = size * 1.5;

  const vars = {
    '--ll-sq': `${sq}px`,
    '--ll-gap': `${gap}px`,
    '--ll-r': `${r}px`,
    '--ll-c': `${c}px`,
  } as React.CSSProperties;

  // Per-square centre offsets: each square starts at the emblem centre
  // (all four stacked = one box) and moves out to its grid corner.
  const off = (dx: string, dy: string) =>
    ({ '--dx': dx, '--dy': dy } as React.CSSProperties);

  return (
    <div
      className={`logo-loader ${className}`}
      style={{ ...vars, width: size, height: size }}
      role="img"
      aria-label={label}
    >
      {/* Four solid gold squares (the split) */}
      <div className="ll-square ll-tl ll-solid" style={off('var(--ll-c)', 'var(--ll-c)')} />
      <div className="ll-square ll-tr ll-solid" style={off('calc(var(--ll-c) * -1)', 'var(--ll-c)')} />
      <div className="ll-square ll-bl ll-solid" style={off('var(--ll-c)', 'calc(var(--ll-c) * -1)')} />
      <div className="ll-square ll-br ll-solid" style={off('calc(var(--ll-c) * -1)', 'calc(var(--ll-c) * -1)')} />
      {/* Shine sweep, clipped to the emblem bounds */}
      <div className="ll-shine-clip" aria-hidden="true">
        <div className="ll-shine" />
      </div>
      {/* Gold Akatsuki cloud — the final logo. Fades in as the squares
          fade out, holds, then fades with the loop reset. */}
      <img
        src={AKATSUKI_CLOUD_SRC}
        alt=""
        aria-hidden="true"
        className="ll-cloud"
        style={{ width: cloudW }}
      />
    </div>
  );
}

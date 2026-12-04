import React from 'react';

// BUILDERS logo loading animation — 1 box -> 4 boxes -> shine -> exact logo.
//
// The emblem geometry mirrors BuildersBlockLogo.tsx exactly (the 4-square
// mark): 4 squares of 15 units, 4-unit gap, rx 1.5, stroke 1.2, gold
// gradient #FDE047 -> #FACC15 -> #D97706, outline squares #FACC15 fill
// @ 0.35 + #FACC15 stroke. All sizes derive from the `size` prop so the
// animation scales; the keyframes live in src/index.css (logo-loader).
//
// Cycle (3.2s, loops): single box fades in at the centre and pulses,
// splits into 4 solid squares, a shine sweeps across while the two
// anti-diagonal squares morph solid -> outline (the logo forms), the
// logo holds, then everything collapses back to the centre and fades.

interface LogoLoaderProps {
  /** Emblem size in px (the 2x2 grid). Default 96. */
  size?: number;
  className?: string;
  label?: string;
}

export function LogoLoader({ size = 96, className = '', label = 'BUILDERS loading' }: LogoLoaderProps) {
  // 34-unit emblem: square 15, gap 4, radius 1.5, stroke 1.2, centre offset 9.5.
  const sq = (size * 15) / 34;
  const gap = (size * 4) / 34;
  const r = (size * 1.5) / 34;
  const stroke = (size * 1.2) / 34;
  const c = (sq + gap) / 2;

  const vars = {
    '--ll-sq': `${sq}px`,
    '--ll-gap': `${gap}px`,
    '--ll-r': `${r}px`,
    '--ll-stroke': `${stroke}px`,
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
      {/* Top-left: solid gold */}
      <div className="ll-square ll-tl ll-solid" style={off('var(--ll-c)', 'var(--ll-c)')} />
      {/* Top-right: solid -> outline (cross-fade) */}
      <div className="ll-square ll-tr" style={off('calc(var(--ll-c) * -1)', 'var(--ll-c)')}>
        <div className="ll-layer ll-layer-solid" />
        <div className="ll-layer ll-layer-outline" />
      </div>
      {/* Bottom-left: solid -> outline (cross-fade) */}
      <div className="ll-square ll-bl" style={off('var(--ll-c)', 'calc(var(--ll-c) * -1)')}>
        <div className="ll-layer ll-layer-solid" />
        <div className="ll-layer ll-layer-outline" />
      </div>
      {/* Bottom-right: solid gold */}
      <div className="ll-square ll-br ll-solid" style={off('calc(var(--ll-c) * -1)', 'calc(var(--ll-c) * -1)')} />
      {/* Shine sweep, clipped to the emblem bounds */}
      <div className="ll-shine-clip" aria-hidden="true">
        <div className="ll-shine" />
      </div>
    </div>
  );
}

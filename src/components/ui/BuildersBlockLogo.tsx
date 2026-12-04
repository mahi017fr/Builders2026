import React from 'react';

// Akatsuki cloud mark + modular square-block wordmark.
// The cloud is the transparent gold Akatsuki cloud image
// (src/assets/images/akatsuki-cloud.webp); the wordmark spells AKATSUKI
// in the same 5-column x 5-row block letters the old BUILDERS wordmark
// used. (Component kept its original name — only the displayed brand
// changed, per the rebrand: routes, file and variable names unchanged.)

// 5-column x 5-row modular square-block matrix for the letters.
const LETTER_GRIDS: Record<string, number[][]> = {
  A: [
    [0, 1, 1, 1, 0],
    [1, 0, 0, 0, 1],
    [1, 1, 1, 1, 1],
    [1, 0, 0, 0, 1],
    [1, 0, 0, 0, 1],
  ],
  K: [
    [1, 0, 0, 0, 1],
    [1, 0, 0, 1, 0],
    [1, 1, 1, 0, 0],
    [1, 0, 0, 1, 0],
    [1, 0, 0, 0, 1],
  ],
  T: [
    [1, 1, 1, 1, 1],
    [0, 0, 1, 0, 0],
    [0, 0, 1, 0, 0],
    [0, 0, 1, 0, 0],
    [0, 0, 1, 0, 0],
  ],
  S: [
    [0, 1, 1, 1, 1],
    [1, 0, 0, 0, 0],
    [0, 1, 1, 1, 0],
    [0, 0, 0, 0, 1],
    [1, 1, 1, 1, 0],
  ],
  U: [
    [1, 0, 0, 0, 1],
    [1, 0, 0, 0, 1],
    [1, 0, 0, 0, 1],
    [1, 0, 0, 0, 1],
    [0, 1, 1, 1, 0],
  ],
  I: [
    [1, 1, 1, 1, 1],
    [0, 0, 1, 0, 0],
    [0, 0, 1, 0, 0],
    [0, 0, 1, 0, 0],
    [1, 1, 1, 1, 1],
  ],
  B: [
    [1, 1, 1, 1, 0],
    [1, 0, 0, 0, 1],
    [1, 1, 1, 1, 0],
    [1, 0, 0, 0, 1],
    [1, 1, 1, 1, 0],
  ],
  L: [
    [1, 0, 0, 0, 0],
    [1, 0, 0, 0, 0],
    [1, 0, 0, 0, 0],
    [1, 0, 0, 0, 0],
    [1, 1, 1, 1, 1],
  ],
  D: [
    [1, 1, 1, 1, 0],
    [1, 0, 0, 0, 1],
    [1, 0, 0, 0, 1],
    [1, 0, 0, 0, 1],
    [1, 1, 1, 1, 0],
  ],
  E: [
    [1, 1, 1, 1, 1],
    [1, 0, 0, 0, 0],
    [1, 1, 1, 1, 0],
    [1, 0, 0, 0, 0],
    [1, 1, 1, 1, 1],
  ],
  R: [
    [1, 1, 1, 1, 0],
    [1, 0, 0, 0, 1],
    [1, 1, 1, 1, 0],
    [1, 0, 0, 1, 0],
    [1, 0, 0, 0, 1],
  ],
};

// Transparent gold Akatsuki cloud (black background removed). The vite
// config copies src/assets into dist, so this root-relative URL resolves
// in dev and production, like the creator portraits.
export const AKATSUKI_CLOUD_SRC = '/src/assets/images/akatsuki-cloud.webp';

export function BuildersBlockLogo({
  className = '',
  lettersOnly = false,
}: {
  className?: string;
  /** Render only the "AKATSUKI" block letters (no cloud mark) — for use under the logo loader. */
  lettersOnly?: boolean;
}) {
  const letters = ['A', 'K', 'A', 'T', 'S', 'U', 'K', 'I'];
  const blockSize = 6;
  const gap = 1.5;
  const step = blockSize + gap;
  const letterWidth = 5 * step;
  const letterGap = 8;

  // Cloud mark: the source image is 1433x940 (~1.52:1). Rendered 73x48
  // units so it stands just taller than the 41.5-unit letterforms.
  const cloudWidth = 73;
  const cloudHeight = 48;
  const cloudGap = 10;
  const lettersOffset = cloudWidth + cloudGap;
  const lettersWidth = letters.length * letterWidth + (letters.length - 1) * letterGap;
  const totalWidth = lettersOffset + lettersWidth;
  const totalHeight = cloudHeight;

  const renderLogoArtwork = (gradientId: string) => (
    <>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FDE047" />
          <stop offset="55%" stopColor="#FACC15" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
      </defs>

      {/* Gold Akatsuki cloud mark. The drop-shadow keeps the cloud's white
          outline readable on light backgrounds (invisible on dark). */}
      {!lettersOnly && (
        <image
          href={AKATSUKI_CLOUD_SRC}
          x="0"
          y="0"
          width={cloudWidth}
          height={cloudHeight}
          preserveAspectRatio="xMidYMid meet"
          style={{ filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.30))' }}
        />
      )}

      {/* Modular square-block letterforms spelling AKATSUKI */}
      <g transform={`translate(${lettersOnly ? 0 : lettersOffset}, 2)`}>
        {letters.map((char, letterIndex) => {
          const grid = LETTER_GRIDS[char];
          const xOffset = letterIndex * (letterWidth + letterGap);
          return (
            <g key={`${char}-${letterIndex}`} transform={`translate(${xOffset}, 0)`}>
              {grid.map((row, rIdx) =>
                row.map((cell, cIdx) => {
                  if (!cell) return null;
                  return (
                    <rect
                      key={`${rIdx}-${cIdx}`}
                      x={cIdx * step}
                      y={rIdx * step}
                      width={blockSize}
                      height={blockSize}
                      rx="1"
                      fill={`url(#${gradientId})`}
                    />
                  );
                })
              )}
            </g>
          );
        })}
      </g>
    </>
  );

  return (
    <div className={`inline-flex items-center ${className}`}>
      <div className={`relative inline-flex items-center ${lettersOnly ? '' : 'animate-logo-jitter'}`}>
        <svg
          viewBox={`0 0 ${lettersOnly ? lettersWidth : totalWidth} ${totalHeight}`}
          className="w-full max-w-[280px] sm:max-w-[320px] h-auto select-none relative z-10"
          role="img"
          aria-label="Akatsuki cloud logo and AKATSUKI modular golden square-block wordmark"
        >
          {renderLogoArtwork('akatsukiGoldBlock')}
        </svg>
      </div>
    </div>
  );
}

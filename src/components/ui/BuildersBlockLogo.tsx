import React from 'react';

// 5-column x 5-row modular square-block matrix for "B U I L D E R S"
const LETTER_GRIDS: Record<string, number[][]> = {
  B: [
    [1, 1, 1, 1, 0],
    [1, 0, 0, 0, 1],
    [1, 1, 1, 1, 0],
    [1, 0, 0, 0, 1],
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
  S: [
    [0, 1, 1, 1, 1],
    [1, 0, 0, 0, 0],
    [0, 1, 1, 1, 0],
    [0, 0, 0, 0, 1],
    [1, 1, 1, 1, 0],
  ],
};

export function BuildersBlockLogo({
  className = '',
  lettersOnly = false,
}: {
  className?: string;
  /** Render only the "BUILDERS" block letters (no 4-square emblem, no glitch slices) — for use under the logo loader. */
  lettersOnly?: boolean;
}) {
  const letters = ['B', 'U', 'I', 'L', 'D', 'E', 'R', 'S'];
  const blockSize = 6;
  const gap = 1.5;
  const step = blockSize + gap;
  const letterWidth = 5 * step;
  const letterGap = 8;

  // 4-square architectural corner block emblem on the left
  const emblemOffset = 46;
  const lettersWidth = letters.length * letterWidth + (letters.length - 1) * letterGap;
  const totalWidth = emblemOffset + lettersWidth;
  const totalHeight = 5 * step + 4;

  const renderLogoArtwork = (gradientId: string, overrideFill?: string) => (
    <>
      {!overrideFill && (
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FDE047" />
            <stop offset="55%" stopColor="#FACC15" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
        </defs>
      )}

      {/* Four-corner architectural square block mark */}
      {!lettersOnly && (
        <g transform="translate(0, 2)">
          <rect
            x="0"
            y="0"
            width="15"
            height="15"
            rx="1.5"
            fill={overrideFill || `url(#${gradientId})`}
          />
          <rect
            x="19"
            y="0"
            width="15"
            height="15"
            rx="1.5"
            fill={overrideFill || '#FACC15'}
            fillOpacity="0.35"
            stroke={overrideFill || '#FACC15'}
            strokeWidth="1.2"
          />
          <rect
            x="0"
            y="19"
            width="15"
            height="15"
            rx="1.5"
            fill={overrideFill || '#FACC15'}
            fillOpacity="0.35"
            stroke={overrideFill || '#FACC15'}
            strokeWidth="1.2"
          />
          <rect
            x="19"
            y="19"
            width="15"
            height="15"
            rx="1.5"
            fill={overrideFill || `url(#${gradientId})`}
          />
        </g>
      )}

      {/* Modular square-block letterforms spelling BUILDERS */}
      <g transform={`translate(${lettersOnly ? 0 : emblemOffset}, 2)`}>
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
                      fill={overrideFill || `url(#${gradientId})`}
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
          aria-label="BUILDERS modular golden square-block logo"
        >
          {renderLogoArtwork('buildersGoldBlock')}
        </svg>

        {!lettersOnly && (
          <>
            {/* Subtle upper glitch slice */}
            <svg
              viewBox={`0 0 ${totalWidth} ${totalHeight}`}
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 w-full h-full animate-logo-slice-a"
              style={{ clipPath: 'inset(0 0 54% 0)' }}
            >
              {renderLogoArtwork('buildersGoldGlitchTop', '#FEF08A')}
            </svg>

            {/* Subtle lower glitch slice */}
            <svg
              viewBox={`0 0 ${totalWidth} ${totalHeight}`}
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 w-full h-full animate-logo-slice-b"
              style={{ clipPath: 'inset(52% 0 0 0)' }}
            >
              {renderLogoArtwork('buildersGoldGlitchBot', '#F59E0B')}
            </svg>
          </>
        )}
      </div>
    </div>
  );
}

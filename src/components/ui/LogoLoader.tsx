import React from 'react';

// Akatsuki "Cloud Aka" loading animation — the cloud draws itself in
// pure SVG/CSS. NO raster image is used in the loader. Cycle 3.2s,
// loops until the data loads:
//
//   1. The gold outline draws like a pen (outer cloud edge).
//   2. The three white inner swirls draw.
//   3. A gold fill sweeps in left-to-right inside the outline.
//   4. A white outline fades in over the gold one (the logo's white
//      border) + a shine sweep, clipped to the cloud shape.
//   5. Hold, then fade + reset for the next loop.
//
// The outline path is traced from the real cloud image, so the drawn
// shape matches the logo exactly. The AKATSUKI block-letter wordmark
// sits below the animation in FullPageLoader. Sizes derive from the
// `size` prop; keyframes live in src/index.css.

interface LogoLoaderProps {
  /** Emblem size in px (the 2x2 grid the old animation used). Default 96. */
  size?: number;
  className?: string;
  label?: string;
}

// Outer cloud edge, traced from src/assets/images/akatsuki-cloud.webp
// (viewBox 1433x940). 88 points, path length ~3890 units.
const CLOUD_OUTLINE =
  'M 1410.0 372.0 L 1394.0 327.0 L 1374.0 290.0 L 1347.0 255.0 L 1321.0 230.0 L 1275.0 199.0 L 1231.0 181.0 L 1186.0 172.0 L 1136.0 171.0 L 1121.0 137.0 L 1096.0 101.0 L 1070.0 74.0 L 1032.0 46.0 L 989.0 26.0 L 949.0 15.0 L 905.0 10.0 L 830.0 12.0 L 773.0 25.0 L 721.0 50.0 L 698.0 67.0 L 672.0 92.0 L 643.0 131.0 L 580.0 132.0 L 546.0 137.0 L 504.0 151.0 L 462.0 176.0 L 426.0 211.0 L 398.0 257.0 L 383.0 306.0 L 379.0 359.0 L 335.0 367.0 L 286.0 388.0 L 260.0 407.0 L 225.0 444.0 L 200.0 463.0 L 174.0 474.0 L 157.0 477.0 L 126.0 478.0 L 102.0 475.0 L 67.0 464.0 L 43.0 452.0 L 13.0 431.0 L 13.0 562.0 L 25.0 613.0 L 50.0 669.0 L 83.0 717.0 L 121.0 755.0 L 143.0 771.0 L 175.0 788.0 L 212.0 800.0 L 238.0 804.0 L 324.0 802.0 L 347.0 844.0 L 379.0 879.0 L 410.0 901.0 L 442.0 916.0 L 476.0 925.0 L 512.0 929.0 L 558.0 929.0 L 596.0 925.0 L 626.0 917.0 L 656.0 903.0 L 703.0 870.0 L 721.0 886.0 L 749.0 903.0 L 802.0 922.0 L 863.0 929.0 L 941.0 925.0 L 979.0 917.0 L 1005.0 908.0 L 1037.0 892.0 L 1062.0 875.0 L 1088.0 850.0 L 1107.0 824.0 L 1121.0 797.0 L 1131.0 767.0 L 1197.0 765.0 L 1253.0 751.0 L 1280.0 739.0 L 1312.0 719.0 L 1356.0 677.0 L 1381.0 641.0 L 1396.0 612.0 L 1410.0 573.0 L 1417.0 541.0 L 1422.0 494.0 L 1422.0 449.0 L 1419.0 416.0 Z';

// The three white inner swirls (centre-lines, traced from the image's
// white curls). Drawn white — visible on dark; on light they blend into
// the page, exactly like the real image's swirls do.
const SWIRLS = [
  // Top curl.
  'M 680 245 C 665 310, 690 370, 760 380 C 830 390, 900 360, 898 290 C 896 245, 870 225, 848 245 C 832 260, 835 285, 855 292',
  // Right curl.
  'M 1120 480 C 1050 500, 990 540, 988 610 C 986 675, 1025 715, 1072 700 C 1105 688, 1112 650, 1090 632 C 1072 618, 1048 625, 1042 648',
  // Bottom-left curl.
  'M 575 620 C 510 600, 430 605, 395 650 C 368 685, 385 720, 425 715 C 458 711, 478 688, 465 665 C 455 648, 432 648, 425 668',
];

export function LogoLoader({ size = 96, className = '', label = 'AkatsukiLabs loading' }: LogoLoaderProps) {
  // The cloud is wider than the old square emblem; ~1.5x the emblem
  // width keeps it the same visual height.
  const cloudW = size * 1.5;
  const cloudH = (cloudW * 940) / 1433;

  return (
    <div
      className={`logo-loader ${className}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={label}
    >
      <svg
        className="ll-cloud-svg"
        style={{ width: cloudW, height: cloudH }}
        viewBox="0 0 1433 940"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="ll-draw-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FDE047" />
            <stop offset="55%" stopColor="#FACC15" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
          <linearGradient id="ll-draw-shine" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="35%" stopColor="#ffffff" stopOpacity="0.55" />
            <stop offset="50%" stopColor="#FDE047" stopOpacity="0.85" />
            <stop offset="65%" stopColor="#ffffff" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <clipPath id="ll-cloud-clip">
            <path d={CLOUD_OUTLINE} />
          </clipPath>
        </defs>

        {/* Gold fill, swept in left-to-right under the drawn lines. */}
        <path d={CLOUD_OUTLINE} fill="url(#ll-draw-gold)" className="ll-draw-fill" />

        {/* Gold outline, drawn like a pen; fades out as the white one fades in. */}
        <path
          d={CLOUD_OUTLINE}
          fill="none"
          stroke="url(#ll-draw-gold)"
          strokeWidth={22}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={100}
          className="ll-draw-outline"
        />

        {/* White inner swirls, drawn after the outline. */}
        {SWIRLS.map((d, i) => (
          <path
            key={i}
            d={d}
            fill="none"
            stroke="#ffffff"
            strokeWidth={20}
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={100}
            className="ll-draw-swirl"
          />
        ))}

        {/* The logo's white border, faded in over the gold draw once the fill is in. */}
        <path
          d={CLOUD_OUTLINE}
          fill="none"
          stroke="#ffffff"
          strokeWidth={44}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="ll-draw-outline-white"
        />

        {/* Shine sweep, clipped to the cloud shape. */}
        <g clipPath="url(#ll-cloud-clip)">
          <rect
            className="ll-draw-shine"
            x="-320"
            y="-100"
            width="380"
            height="1140"
            fill="url(#ll-draw-shine)"
          />
        </g>
      </svg>
    </div>
  );
}

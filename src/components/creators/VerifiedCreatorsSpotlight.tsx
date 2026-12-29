import React, { useEffect, useRef, useState } from 'react';
import createGlobe from 'cobe';
import type { AppRoute, CreatorProfile } from '../../types/builders';
import type { ManualMetricsTotals, SiteStats } from '../../lib/creatorData';

interface VerifiedCreatorsSpotlightProps {
  creators?: CreatorProfile[];
  stats?: SiteStats | null;
  manualTotals?: ManualMetricsTotals | null;
  onSelectCreator?: (creator: CreatorProfile) => void;
  onNavigate?: (route: AppRoute) => void;
}

/**
 * Signal Core section (2026-12-30): rotating 3D Earth (cobe, real land
 * shapes in gold dots) with animated arcs between cities, elbow leader
 * labels, and three elevated illustration cards. Decorative only — no
 * creator names/avatars, no numbers or percentages.
 */

// City coordinates [lat, lng] across continents
const CITIES: [number, number][] = [
  [23.8, 90.4], // Dhaka
  [35.7, 139.7], // Tokyo
  [51.5, -0.1], // London
  [40.7, -74.0], // New York
  [-23.5, -46.6], // São Paulo
  [6.5, 3.4], // Lagos
  [-33.9, 151.2], // Sydney
  [25.2, 55.3], // Dubai
];
const ARC_PAIRS: [number, number][] = [
  [0, 2], [0, 3], [1, 6], [2, 5], [3, 4], [7, 1], [5, 0],
];

function EarthGlobe() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isLight = () => document.documentElement.classList.contains('light');
    let phi = 0;
    let raf = 0;
    let running = false;
    let destroyed = false;

    const size = () => {
      const rect = canvas.getBoundingClientRect();
      return Math.max(280, Math.round(rect.width));
    };
    const s = size();
    canvas.width = s;
    canvas.height = s;

    const globe = createGlobe(canvas, {
      width: s,
      height: s,
      phi: 0,
      theta: 0.28,
      dark: isLight() ? 0 : 1,
      diffuse: 1.2,
      mapSamples: 16000,
      mapBrightness: 5,
      mapBaseBrightness: 0.08,
      baseColor: isLight() ? [0.85, 0.62, 0.2] : [0.98, 0.76, 0.32],
      markerColor: [1, 0.72, 0.18],
      glowColor: isLight() ? [0.98, 0.9, 0.75] : [0.45, 0.32, 0.1],
      arcColor: [1, 0.72, 0.18],
      arcWidth: 1.4,
      arcHeight: 0.35,
      markers: CITIES.map((location) => ({ location, size: 0.045 })),
      arcs: ARC_PAIRS.map(([a, b]) => ({ from: CITIES[a], to: CITIES[b], progress: [0, 0.3] as [number, number] })),
      devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
    });

    const themeObserver = new MutationObserver(() => {
      if (destroyed) return;
      globe.update({
        dark: isLight() ? 0 : 1,
        baseColor: isLight() ? [0.85, 0.62, 0.2] : [0.98, 0.76, 0.32],
        glowColor: isLight() ? [0.98, 0.9, 0.75] : [0.45, 0.32, 0.1],
      });
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    const frame = (t: number) => {
      if (!running || destroyed) return;
      phi += 0.0032;
      const arcs = ARC_PAIRS.map(([a, b], i) => {
        const p = ((t * 0.00016 + i / ARC_PAIRS.length) % 1.35);
        const end = Math.min(1, p);
        const start = Math.max(0, p - 0.32);
        return { from: CITIES[a], to: CITIES[b], progress: [start, end] as [number, number] };
      });
      globe.update({ phi, arcs });
      raf = requestAnimationFrame(frame);
    };

    let io: IntersectionObserver | null = null;
    if (reduced) {
      globe.update({
        phi: 0.6,
        arcs: ARC_PAIRS.map(([a, b]) => ({ from: CITIES[a], to: CITIES[b], progress: 1 })),
      });
    } else {
      io = new IntersectionObserver(
        (entries) => {
          const visible = entries.some((e) => e.isIntersecting);
          if (visible && !running) {
            running = true;
            raf = requestAnimationFrame(frame);
          } else if (!visible && running) {
            running = false;
            cancelAnimationFrame(raf);
          }
        },
        { threshold: 0.05 },
      );
      io.observe(canvas);
    }

    return () => {
      destroyed = true;
      running = false;
      cancelAnimationFrame(raf);
      io?.disconnect();
      themeObserver.disconnect();
      globe.destroy();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="mx-auto block aspect-square w-full max-w-[520px]"
      style={{ contain: 'layout paint size' }}
    />
  );
}

function LeaderLabel({
  text, className, flip = false,
}: { text: string; className: string; flip?: boolean }) {
  return (
    <div className={`pointer-events-none absolute z-10 flex items-center gap-0 ${flip ? 'flex-row-reverse' : ''} ${className}`} aria-hidden="true">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(245,184,46,0.9)]" />
      <span className={`h-px w-6 sm:w-12 bg-amber-400/70 ${flip ? '' : ''}`} />
      <span className={`h-4 w-px bg-amber-400/70 self-start ${flip ? '-ml-px' : '-ml-px'}`} style={{ transform: 'translateY(-100%)' }} />
      <span className="whitespace-nowrap rounded-full border border-amber-400/40 bg-black/55 px-2.5 py-1 text-[11px] sm:text-xs font-semibold text-amber-200 backdrop-blur-sm">
        {text}
      </span>
    </div>
  );
}

const CARDS = [
  {
    title: 'Reach',
    body: 'Your project, seen across regions',
    chart: (
      <svg viewBox="0 0 200 80" className="h-20 w-full" aria-hidden="true">
        <path className="signal-chart-fill" d="M0,68 C35,62 55,48 85,42 C115,36 140,22 200,8 L200,80 L0,80 Z" fill="rgba(245,184,46,0.16)" />
        <path className="signal-chart-line" d="M0,68 C35,62 55,48 85,42 C115,36 140,22 200,8" fill="none" stroke="#f5b82e" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    title: 'Community',
    body: 'Creators bring their audiences in',
    chart: (
      <svg viewBox="0 0 200 80" className="h-20 w-full" aria-hidden="true">
        <path className="signal-chart-fill" d="M0,72 C30,70 50,58 80,52 C110,46 130,30 165,20 L200,12 L200,80 L0,80 Z" fill="rgba(249,115,22,0.15)" />
        <path className="signal-chart-line" d="M0,72 C30,70 50,58 80,52 C110,46 130,30 165,20 L200,12" fill="none" stroke="#f97316" strokeWidth="2.5" strokeLinecap="round" />
        <path className="signal-chart-line" d="M0,76 C40,74 70,66 105,58 C140,50 170,40 200,34" fill="none" stroke="rgba(253,224,171,0.7)" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    title: 'Momentum',
    body: 'Campaigns that keep building',
    chart: (
      <svg viewBox="0 0 200 80" className="h-20 w-full" aria-hidden="true">
        {[26, 36, 32, 48, 44, 60, 70].map((h, i) => (
          <rect
            key={i}
            className="signal-chart-bar"
            x={8 + i * 27}
            y={80 - h}
            width="16"
            height={h}
            rx="4"
            fill={i === 6 ? '#f5b82e' : 'rgba(245,184,46,0.45)'}
            style={{ transitionDelay: `${i * 90}ms` }}
          />
        ))}
      </svg>
    ),
  },
];

export function VerifiedCreatorsSpotlight(_props: VerifiedCreatorsSpotlightProps) {
  const cardsRef = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const el = cardsRef.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDrawn(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setDrawn(true);
          io.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <section className="creators-spotlight relative overflow-hidden bg-[#020203] pb-16 pt-28 sm:pb-24 sm:pt-32 border-t border-white/[0.06] scroll-mt-24">
      <div
        aria-hidden="true"
        className="spotlight-grid pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)',
          backgroundSize: '56px 56px',
          maskImage: 'radial-gradient(ellipse 80% 70% at 50% 40%, black 30%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 80% 70% at 50% 40%, black 30%, transparent 100%)',
        }}
      />
      <div className="relative mx-auto w-full max-w-[1100px] px-4 sm:px-6 text-center">
        <p className="font-doto text-sm sm:text-base font-bold uppercase tracking-[0.35em] text-amber-400">
          The Akatsuki Network
        </p>
        <h2 className="font-display mt-4 text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08] bg-gradient-to-b from-white via-zinc-200 to-zinc-500 bg-clip-text text-transparent">
          One network, every corner
        </h2>

        <div className="relative mx-auto mt-4 w-full max-w-[760px]">
          <EarthGlobe />
          <LeaderLabel text="Creators worldwide" className="left-0 top-[16%] sm:left-[2%]" />
          <LeaderLabel text="One campaign" className="right-0 top-[38%] sm:right-[2%]" flip />
          <LeaderLabel text="Your project grows" className="left-0 bottom-[14%] sm:left-[4%]" />
        </div>

        <div
          ref={cardsRef}
          className={`mt-10 grid grid-cols-1 md:grid-cols-3 gap-6 text-left ${drawn ? 'signal-cards-drawn' : ''}`}
        >
          {CARDS.map((card) => (
            <article
              key={card.title}
              className="spotlight-card rounded-[20px] border border-white/[0.08] border-b-4 border-b-amber-400 bg-white/[0.04] p-6 shadow-[0_24px_50px_rgba(0,0,0,0.45)] backdrop-blur-sm transition-transform duration-300 hover:-translate-y-1.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              <h3 className="font-display text-xl font-bold text-white">{card.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-300">{card.body}</p>
              <div className="mt-5">{card.chart}</div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

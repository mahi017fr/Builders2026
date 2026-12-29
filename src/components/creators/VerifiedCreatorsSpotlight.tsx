import React, { useEffect, useRef } from 'react';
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
 * Signal Core section (2026-12-30): futuristic gold-particle globe with
 * tilted orbit rings and comet trails, plus two decorative bento tiles
 * (authenticity radar, live reach waveform). Purely decorative — no
 * creator avatars, names, counts, or fake numbers.
 * Canvas 2D, DPR-capped, paused off-screen, reduced-motion aware.
 */
function SignalGlobe() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tiltRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let raf = 0;
    let running = false;
    let angle = 0;

    // Gold particles on a sphere (Fibonacci distribution)
    const N = 900;
    const pts: { x: number; y: number; z: number }[] = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      pts.push({ x: Math.cos(theta) * r, y, z: Math.sin(theta) * r });
    }

    const orbits = [
      { tiltX: 1.25, tiltZ: 0.35, radius: 1.28, speed: 0.55, phase: 0.0 },
      { tiltX: 1.45, tiltZ: -0.5, radius: 1.42, speed: -0.4, phase: 2.1 },
      { tiltX: 1.05, tiltZ: 0.9, radius: 1.56, speed: 0.3, phase: 4.2 },
    ];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
    };
    resize();
    const ro = new ResizeObserver(() => {
      resize();
      if (reduced) draw(0);
    });
    ro.observe(canvas);

    const project = (
      x: number, y: number, z: number,
      cx: number, cy: number, R: number,
      cosA: number, sinA: number, cosT: number, sinT: number,
    ) => {
      // rotate around Y (spin), then tilt around X (cursor)
      const x1 = x * cosA + z * sinA;
      const z1 = -x * sinA + z * cosA;
      const y2 = y * cosT - z1 * sinT;
      const z2 = y * sinT + z1 * cosT;
      return { sx: cx + x1 * R, sy: cy + y2 * R, depth: z2 };
    };

    const draw = (t: number) => {
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const R = Math.min(w, h) * 0.3;
      ctx.clearRect(0, 0, w, h);

      // soft amber glow
      const glow = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 2.1);
      glow.addColorStop(0, 'rgba(245,184,46,0.20)');
      glow.addColorStop(0.55, 'rgba(245,158,11,0.07)');
      glow.addColorStop(1, 'rgba(245,158,11,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      const tilt = tiltRef.current;
      tilt.x += (tilt.tx - tilt.x) * 0.05;
      tilt.y += (tilt.ty - tilt.y) * 0.05;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const tiltX = 0.32 + tilt.x;
      const cosT = Math.cos(tiltX);
      const sinT = Math.sin(tiltX);
      const shiftX = tilt.y * R * 0.35;

      // orbit rings + comets (behind/front split by depth)
      for (const orbit of orbits) {
        const cosOX = Math.cos(orbit.tiltX + tilt.x * 0.6);
        const sinOX = Math.sin(orbit.tiltX + tilt.x * 0.6);
        const cosOZ = Math.cos(orbit.tiltZ);
        const sinOZ = Math.sin(orbit.tiltZ);
        const ringPoint = (a: number) => {
          const px = Math.cos(a) * orbit.radius;
          const py = Math.sin(a) * orbit.radius;
          // tilt around X, then Z
          const y1 = py * cosOX;
          const z1 = py * sinOX;
          const x2 = px * cosOZ - y1 * sinOZ;
          const y2 = px * sinOZ + y1 * cosOZ;
          return { sx: cx + shiftX + x2 * R, sy: cy + y2 * R, depth: z1 };
        };
        // ring
        ctx.beginPath();
        for (let i = 0; i <= 128; i++) {
          const p = ringPoint((i / 128) * Math.PI * 2);
          if (i === 0) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        }
        ctx.strokeStyle = 'rgba(245,184,46,0.22)';
        ctx.lineWidth = Math.max(1, dpr * 0.7);
        ctx.stroke();
        // comet head + trail
        const head = orbit.phase + t * 0.001 * orbit.speed;
        for (let i = 26; i >= 0; i--) {
          const a = head - Math.sign(orbit.speed) * i * 0.035;
          const p = ringPoint(a);
          const fade = 1 - i / 27;
          const size = (i === 0 ? 3.2 : 2.2 * fade) * dpr;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, Math.max(0.4, size), 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255,${190 + Math.round(40 * fade)},60,${0.75 * fade * fade})`;
          ctx.fill();
        }
      }

      // globe particles
      for (const p of pts) {
        const pr = project(p.x, p.y, p.z, cx + shiftX, cy, R, cosA, sinA, cosT, sinT);
        const front = (pr.depth + 1) / 2; // 0 back, 1 front
        const alpha = 0.12 + front * 0.78;
        const size = (0.7 + front * 1.5) * dpr;
        ctx.beginPath();
        ctx.arc(pr.sx, pr.sy, size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(245,${170 + Math.round(front * 50)},46,${alpha})`;
        ctx.fill();
      }

      // core highlight
      const core = ctx.createRadialGradient(cx + shiftX - R * 0.3, cy - R * 0.35, 0, cx + shiftX, cy, R);
      core.addColorStop(0, 'rgba(255,230,170,0.20)');
      core.addColorStop(0.5, 'rgba(255,200,90,0.05)');
      core.addColorStop(1, 'rgba(255,200,90,0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx + shiftX, cy, R, 0, Math.PI * 2);
      ctx.fill();
    };

    const loop = (t: number) => {
      if (!running) return;
      angle += 0.0035;
      draw(t);
      raf = requestAnimationFrame(loop);
    };

    if (reduced) {
      draw(0);
    } else {
      const io = new IntersectionObserver(
        (entries) => {
          const visible = entries.some((e) => e.isIntersecting);
          if (visible && !running) {
            running = true;
            raf = requestAnimationFrame(loop);
          } else if (!visible && running) {
            running = false;
            cancelAnimationFrame(raf);
          }
        },
        { threshold: 0.05 },
      );
      io.observe(canvas);
      const onMove = (e: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        tiltRef.current.tx = ((e.clientY - rect.top) / rect.height - 0.5) * 0.35;
        tiltRef.current.ty = ((e.clientX - rect.left) / rect.width - 0.5) * 0.5;
      };
      const onLeave = () => {
        tiltRef.current.tx = 0;
        tiltRef.current.ty = 0;
      };
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerleave', onLeave);
      return () => {
        running = false;
        cancelAnimationFrame(raf);
        io.disconnect();
        ro.disconnect();
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerleave', onLeave);
      };
    }
    return () => ro.disconnect();
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="mx-auto block h-[340px] w-full max-w-[640px] sm:h-[440px]"
    />
  );
}

const RADAR_DOTS = [
  { left: '30%', top: '38%', delay: '0s' },
  { left: '62%', top: '26%', delay: '0.9s' },
  { left: '70%', top: '60%', delay: '1.7s' },
  { left: '42%', top: '68%', delay: '2.4s' },
  { left: '54%', top: '46%', delay: '3.1s' },
];

function RadarTile() {
  return (
    <article className="spotlight-card rounded-[20px] border border-amber-400/25 bg-white/[0.03] p-6 backdrop-blur-sm">
      <h3 className="font-display text-lg font-bold text-white">Authenticity radar</h3>
      <p className="mt-1 text-sm text-zinc-400">Real audiences only — fakes never make it through the sweep.</p>
      <div className="relative mx-auto mt-5 h-44 w-44" aria-hidden="true">
        {[100, 72, 44].map((s) => (
          <div
            key={s}
            className="absolute rounded-full border border-amber-400/25"
            style={{ width: `${s}%`, height: `${s}%`, left: `${(100 - s) / 2}%`, top: `${(100 - s) / 2}%` }}
          />
        ))}
        <div className="absolute left-1/2 top-0 h-full w-px bg-amber-400/15" />
        <div className="absolute left-0 top-1/2 h-px w-full bg-amber-400/15" />
        <div className="signal-radar-sweep absolute inset-0 rounded-full" />
        {RADAR_DOTS.map((d, i) => (
          <span
            key={i}
            className="signal-radar-dot absolute h-2 w-2 rounded-full bg-amber-300"
            style={{ left: d.left, top: d.top, animationDelay: d.delay }}
          />
        ))}
        <span className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400 shadow-[0_0_14px_rgba(245,184,46,0.9)]" />
      </div>
    </article>
  );
}

function WaveformTile() {
  return (
    <article className="spotlight-card rounded-[20px] border border-amber-400/25 bg-white/[0.03] p-6 backdrop-blur-sm">
      <h3 className="font-display text-lg font-bold text-white">Live reach signal</h3>
      <p className="mt-1 text-sm text-zinc-400">Attention, measured as it moves — a signal, not a guess.</p>
      <div className="relative mt-5 h-44 overflow-hidden" aria-hidden="true">
        <svg className="signal-wave signal-wave-a absolute inset-0 h-full w-[200%]" viewBox="0 0 800 176" preserveAspectRatio="none">
          <path d="M0,110 C60,60 110,150 170,95 C230,40 280,140 340,90 C400,45 450,135 510,85 C570,40 620,130 680,88 C730,55 770,105 800,90 L800,176 L0,176 Z" fill="rgba(245,184,46,0.14)" />
          <path d="M0,110 C60,60 110,150 170,95 C230,40 280,140 340,90 C400,45 450,135 510,85 C570,40 620,130 680,88 C730,55 770,105 800,90" fill="none" stroke="rgba(245,184,46,0.9)" strokeWidth="2" />
        </svg>
        <svg className="signal-wave signal-wave-b absolute inset-0 h-full w-[200%]" viewBox="0 0 800 176" preserveAspectRatio="none">
          <path d="M0,130 C70,95 120,155 190,115 C260,75 310,150 380,110 C450,72 500,148 570,108 C640,70 690,142 800,105 L800,176 L0,176 Z" fill="rgba(249,115,22,0.12)" />
          <path d="M0,130 C70,95 120,155 190,115 C260,75 310,150 380,110 C450,72 500,148 570,108 C640,70 690,142 800,105" fill="none" stroke="rgba(249,115,22,0.85)" strokeWidth="2" />
        </svg>
        <svg className="signal-wave signal-wave-c absolute inset-0 h-full w-[200%]" viewBox="0 0 800 176" preserveAspectRatio="none">
          <path d="M0,88 C80,55 140,120 220,82 C300,45 360,115 440,78 C520,42 580,110 660,75 C720,50 765,85 800,72" fill="none" stroke="rgba(253,224,171,0.55)" strokeWidth="1.5" />
        </svg>
      </div>
    </article>
  );
}

export function VerifiedCreatorsSpotlight(_props: VerifiedCreatorsSpotlightProps) {
  return (
    <section className="creators-spotlight relative overflow-hidden bg-[#020203] py-16 sm:py-24 border-t border-white/[0.06]">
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
          Where attention becomes signal
        </h2>

        <div className="mt-6">
          <SignalGlobe />
        </div>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-5 text-left">
          <RadarTile />
          <WaveformTile />
        </div>
      </div>
    </section>
  );
}

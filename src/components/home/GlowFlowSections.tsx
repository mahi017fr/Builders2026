import { useEffect, useRef } from 'react';
import { Activity, Megaphone, ShieldCheck, TrendingUp, Users, Wallet } from 'lucide-react';
import { AKATSUKI_CLOUD_SRC } from '../ui/BuildersBlockLogo';
import type { AppRoute } from '../../types/builders';

/**
 * Two new sections below "How It Works", in the Nexora reference style
 * — but GOLD glow (the site brand), never red.
 *
 * Section 1 — "YOUR CAMPAIGNS, ALWAYS RUNNING." — a glowing flow
 * diagram of the real AkatsukiLabs flow: New Campaign -> Verify
 * Creators -> Track Live -> Pay in USDC. Nodes are gold-bordered
 * cards with a gold glow; a glowing gold connector line runs between
 * them (curved SVG on desktop, vertical line on mobile) with a small
 * gold dot travelling along it, so the flow feels "always running".
 *
 * Section 2 — big tagline + CTA, like the Nexora hero: a glowing
 * icon row (Akatsuki cloud in the centre, gold glow), the headline
 * "Stop chasing creators. Start flowing.", one line of real copy,
 * and two buttons — solid gold "Join as Creator" (-> /join) and
 * outline "See it in action" (smooth-scrolls to the workflow).
 *
 * NO fake numbers or claims anywhere (the reference's "Join
 * thousands of ops teams" line is NOT copied — it would be fake).
 *
 * Colours follow the site's theme rules: gold is `amber-400` (the
 * `html.light` remap turns it into a darker amber on white, so it
 * stays readable in light mode). The glow itself is theme-aware via
 * the `.glow-*` classes in index.css (strong gold glow in dark
 * mode, softer in light mode). These sections are deliberately
 * GOLD, unlike the workflow section above whose dark-mode accents
 * are WHITE — so the sections stay visually distinct.
 */

// ---------- Section 1: glowing flow diagram ----------

const FLOW_STEPS = [
  { icon: Megaphone, label: 'New Campaign' },
  { icon: ShieldCheck, label: 'Verify Creators' },
  { icon: Activity, label: 'Track Live' },
  { icon: Wallet, label: 'Pay in USDC' },
];

function CampaignGlowFlow() {
  // The travelling gold dot on the desktop connector line. It is moved
  // with requestAnimationFrame + path.getPointAtLength() (SMIL
  // <animateMotion> did not advance in the live browser, so the dot is
  // driven in JS instead — deterministic and verifiable). Respects
  // prefers-reduced-motion (dot stays hidden at the path start).
  const pathRef = useRef<SVGPathElement>(null);
  const dotRef = useRef<SVGGElement>(null);
  useEffect(() => {
    const path = pathRef.current;
    const dot = dotRef.current;
    if (!path || !dot) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const len = path.getTotalLength();
    const dur = 3500;
    const start = performance.now();
    dot.style.opacity = '1';
    let raf = 0;
    const tick = (now: number) => {
      const t = ((now - start) % dur) / dur;
      const pt = path.getPointAtLength(t * len);
      dot.setAttribute('transform', `translate(${pt.x} ${pt.y})`);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <section className="relative overflow-hidden border-t border-white/[0.06]">
      <div aria-hidden="true" className="glow-flow-wash pointer-events-none absolute inset-0" />
      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
        <div className="max-w-2xl">
          <h2
            className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-white leading-[1.05]"
            style={{ textWrap: 'balance' }}
          >
            YOUR <span className="text-amber-400">CAMPAIGNS,</span>
            <br />
            ALWAYS RUNNING.
          </h2>
          <p className="mt-3 text-sm sm:text-base text-zinc-400 leading-relaxed">
            Verified creators, live tracking, and USDC payouts — your
            campaign keeps running, end to end.
          </p>
        </div>

        {/* Flow diagram: glowing connector + 4 nodes */}
        <div className="relative mt-12">
          {/* Desktop: curved glowing line (SVG) with a travelling dot */}
          <svg
            className="glow-flow-line pointer-events-none absolute inset-x-0 top-1/2 hidden h-[100px] w-full -translate-y-1/2 lg:block"
            viewBox="0 0 1200 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <path
                ref={pathRef}
                id="glowFlowPath"
                d="M 0 50 C 200 10, 400 90, 600 50 S 1000 10, 1200 50"
                fill="none"
              />
            </defs>
            <use
              href="#glowFlowPath"
              stroke="rgba(250,204,21,0.22)"
              strokeWidth="10"
              strokeLinecap="round"
            />
            <use
              href="#glowFlowPath"
              stroke="#facc15"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <g ref={dotRef} className="glow-flow-dot" style={{ opacity: 0 }}>
              <circle r="10" fill="rgba(250,204,21,0.25)" />
              <circle r="4.5" fill="#facc15" />
            </g>
          </svg>

          {/* Mobile: vertical glowing line with a travelling dot */}
          <div
            aria-hidden="true"
            className="glow-vline absolute left-1/2 top-2 bottom-2 w-[2px] -translate-x-1/2 lg:hidden"
          >
            <span className="glow-flow-dot-y absolute left-1/2 top-0 h-[10px] w-[10px] -translate-x-1/2 rounded-full bg-amber-400 shadow-[0_0_12px_rgba(250,204,21,0.9)]" />
          </div>

          {/* Nodes */}
          <div className="relative z-10 flex flex-col items-stretch gap-5 lg:flex-row lg:gap-4">
            {FLOW_STEPS.map((step) => (
              <div
                key={step.label}
                className="glow-node relative flex-1 rounded-2xl border border-amber-400/50 bg-[#0D0D11] px-4 py-5 flex flex-col items-center text-center gap-2.5"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-400/10 text-amber-400 ring-1 ring-amber-400/40">
                  <step.icon className="h-5 w-5" />
                </span>
                <span className="font-display text-sm font-semibold text-white">
                  {step.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------- Section 2: big tagline + CTA ----------

function GlowTaglineCta({
  onNavigate,
}: {
  onNavigate: (route: AppRoute) => void;
}) {
  const scrollToWorkflow = () => {
    document
      .getElementById('how-it-works')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section className="relative overflow-hidden border-t border-white/[0.06]">
      <div aria-hidden="true" className="glow-cta-wash pointer-events-none absolute inset-0" />
      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24 text-center">
        {/* Glowing icon row: Akatsuki cloud in the centre */}
        <div className="flex items-center justify-center gap-4 sm:gap-6">
          <span className="glow-icon-tile flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-2xl border border-amber-400/50 bg-[#0D0D11] text-amber-400">
            <Users className="h-6 w-6" />
          </span>
          <span className="glow-icon-tile-strong flex h-20 w-20 sm:h-24 sm:w-24 items-center justify-center rounded-2xl border border-amber-400/60 bg-[#0D0D11]">
            <img
              src={AKATSUKI_CLOUD_SRC}
              alt="Akatsuki cloud"
              className="h-14 w-14 sm:h-16 sm:w-16 object-contain"
              style={{ filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.30))' }}
            />
          </span>
          <span className="glow-icon-tile flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-2xl border border-amber-400/50 bg-[#0D0D11] text-amber-400">
            <TrendingUp className="h-6 w-6" />
          </span>
        </div>

        <h2
          className="font-display mt-8 text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white"
          style={{ textWrap: 'balance' }}
        >
          Stop chasing creators.
          <br />
          Start <span className="text-amber-400">flowing.</span>
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-sm sm:text-base text-zinc-400 leading-relaxed">
          Verified creators, live tracking, USDC payouts — no switching
          tabs.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('join')}
            className="rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-zinc-900 shadow-[0_0_24px_rgba(250,204,21,0.35)] transition-colors hover:bg-amber-300"
          >
            Join as Creator
          </button>
          <button
            type="button"
            onClick={scrollToWorkflow}
            className="rounded-full border-2 border-amber-400 px-6 py-3 text-sm font-semibold text-amber-600 transition-colors hover:bg-amber-400/10 dark:text-amber-400"
          >
            See it in action
          </button>
        </div>
      </div>
    </section>
  );
}

// ---------- both sections, in order ----------

export function HomeGlowSections({
  onNavigate,
}: {
  onNavigate: (route: AppRoute) => void;
}) {
  return (
    <>
      <CampaignGlowFlow />
      <GlowTaglineCta onNavigate={onNavigate} />
    </>
  );
}

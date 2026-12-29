import type { ReactNode } from 'react';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Check,
  FileText,
  Megaphone,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import type { CreatorProfile } from '../../types/builders';
import { ResilientImage } from '../ui/Primitives';
import { PICK_PFPS } from './pickPfps';

/**
 * "How AkatsukiLabs Works" as a compact connected workflow — two lanes
 * (Creators + Campaign Runners), max 4 steps each, one horizontal row
 * per lane on desktop (arrows between cards) and a vertical stack with
 * down-arrows on mobile. Descriptions are one line; the inner visuals
 * are small and simple, kept only on the key cards (Track chart,
 * Payout, Insights). Everything else is just an icon + a pill.
 *
 * NO fake numbers: the reference mockups' "1.2M views" and "$2,400"
 * are never shown. Charts are illustrative (no axis numbers); the only
 * numbers are the step numbers; review is manual, with no fixed window.
 * Where a visual needs a value it uses real site data (real creator
 * avatars) or no value at all.
 *
 * Colours follow the site's theme-remap rules (see index.css): the
 * card uses bg-[#0D0D11] (remaps to white in light mode) — never
 * `bg-white`, which the remap turns dark in light mode. Titles use
 * `text-white` (the site standard); badges and action pills are gold
 * (bg-amber-400, not remapped, visible in both modes).
 */

// ---------- small visuals (SVG/CSS, number-free, compact) ----------

function Squiggle({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 200 24"
      fill="none"
      className={`w-full ${className}`}
      aria-hidden="true"
    >
      <path
        d="M2 14 C 22 6, 42 20, 62 12 S 102 6, 122 14 S 162 20, 182 10 S 198 14, 198 14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function BarChartVisual() {
  const bars = [34, 54, 40, 68, 48, 74];
  return (
    <div>
      <div className="flex items-end gap-1.5 h-10">
        {bars.map((h, i) => (
          <div
            key={i}
            className="flex-1 rounded-t-md bg-amber-400/90"
            style={{ height: `${h}%` }}
          />
        ))}
      </div>
      <Squiggle className="mt-1 h-3 text-amber-400/80" />
    </div>
  );
}

function LiveBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
      Live
    </span>
  );
}

function XMark({ className = '' }: { className?: string }) {
  // The X is always white on a dark square — the stroke is set
  // explicitly (not currentColor) so the light-theme remap, which
  // turns `text-white` dark, can never hide it.
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5 5 L19 19 M19 5 L5 19"
        stroke="#ffffff"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PayoutVisual() {
  return (
    <div className="space-y-1.5">
      <p className="text-[10px] font-semibold tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
        PAYOUT
      </p>
      <div className="flex items-center gap-2">
        <span className="w-6 h-6 rounded-full bg-amber-400 dark:bg-white text-zinc-900 flex items-center justify-center text-xs font-bold">
          $
        </span>
        <span className="font-display text-base font-bold text-zinc-900 dark:text-white">
          USDC
        </span>
        <span className="ml-auto flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          Paid instantly
        </span>
      </div>
    </div>
  );
}

function InsightsVisual() {
  return (
    <div className="relative">
      <div className="h-2.5 rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500" />
      <Squiggle className="mt-1.5 h-3 text-amber-400/80" />
      <span className="absolute -bottom-1.5 right-1 rounded-full bg-zinc-100 dark:bg-white/10 border border-zinc-200 dark:border-white/10 px-2 py-0.5 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 shadow-sm">
        Insights
      </span>
    </div>
  );
}

// ---------- step card (compact) ----------

type StepDef = {
  num: string;
  title: string;
  desc: string;
  icon: ReactNode;
  visual: ReactNode;
};

function StepCard({ step }: { step: StepDef }) {
  return (
    <div className="wf-card relative flex-1 rounded-3xl p-5 pt-6 flex flex-col">
      <span className="absolute -top-3 left-4 w-8 h-8 rounded-full bg-white text-zinc-900 text-xs font-bold flex items-center justify-center shadow-md">
        {step.num}
      </span>
      <span className="wf-dot" aria-hidden="true" />
      <div className="flex items-start gap-3">
        <span className="wf-icon-tile">{step.icon}</span>
        <div>
          <h4 className="font-display text-[15px] font-semibold text-white leading-snug">
            {step.title}
          </h4>
          <p className="text-xs text-zinc-400 mt-1 leading-relaxed">{step.desc}</p>
        </div>
      </div>
      <div className="mt-auto pt-3">
        <div className="rounded-xl bg-zinc-50 dark:bg-white/[0.03] border border-zinc-100 dark:border-white/[0.06] px-2.5 py-2">
          {step.visual}
        </div>
      </div>
    </div>
  );
}

// ---------- connector: right on desktop, down on mobile ----------

function StepConnector() {
  return (
    <div className="wf-connector" aria-hidden="true">
      <span className="wf-connector-dot" />
    </div>
  );
}

// ---------- lane flow: one row of (max 4) steps ----------

function LaneFlow({ steps }: { steps: StepDef[] }) {
  return (
    <div className="pt-4">
      <div className="flex flex-col lg:flex-row items-stretch gap-2.5 lg:gap-0">
        {steps.map((s, i) => (
          <div key={s.num} className="contents">
            <StepCard step={s} />
            {i < steps.length - 1 && <StepConnector />}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- the section ----------

export function HowItWorksWorkflow({
  creators,
}: {
  creators: CreatorProfile[];
}) {
  const realCreators = creators.filter(
    (c) => c.verificationStatus === 'approved' && !c.uid.startsWith('sample_'),
  );

  const creatorSteps: StepDef[] = [
    {
      num: '01',
      title: 'Connect X & Get Verified',
      desc: 'Link your X account — our team reviews your creator profile manually.',
      icon: <XMark className="w-6 h-6" />,
      visual: (
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg bg-zinc-900 flex items-center justify-center shrink-0">
            <XMark className="w-4 h-4" />
          </span>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-400 dark:bg-white text-zinc-900">
            Connect X
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="w-3.5 h-3.5" /> Manual review
          </span>
        </div>
      ),
    },
    {
      num: '02',
      title: 'Join a Campaign',
      desc: 'Apply to live reward pools that fit your niche and audience.',
      icon: <Megaphone className="w-6 h-6" />,
      visual: (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
            Reward pool · USDC
          </span>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-400 dark:bg-white text-zinc-900">
            Join
          </span>
        </div>
      ),
    },
    {
      num: '03',
      title: 'Post & Track Live',
      desc: 'Publish on X and watch views and engagement update live.',
      icon: <BarChart3 className="w-6 h-6" />,
      visual: (
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200">
              <span className="w-5 h-5 rounded-md bg-zinc-900 flex items-center justify-center">
                <XMark className="w-3 h-3" />
              </span>
              Track
            </span>
            <LiveBadge />
          </div>
          <BarChartVisual />
        </div>
      ),
    },
    {
      num: '04',
      title: 'Get Paid in USDC',
      desc: 'Approved deliverables pay out in USDC, instantly.',
      icon: <Wallet className="w-6 h-6" />,
      visual: <PayoutVisual />,
    },
  ];

  const runnerSteps: StepDef[] = [
    {
      num: '01',
      title: 'Apply & Set Brief',
      desc: 'Share your goals and reward pool — we shape the brief.',
      icon: <FileText className="w-6 h-6" />,
      visual: (
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-amber-400/15 dark:bg-white/10 text-amber-500 dark:text-white flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </span>
          <div className="space-y-1 flex-1">
            <div className="h-1.5 w-full rounded bg-zinc-200 dark:bg-white/15" />
            <div className="h-1.5 w-2/3 rounded bg-zinc-200 dark:bg-white/15" />
          </div>
          <span className="w-8 h-8 rounded-xl bg-amber-400/15 dark:bg-white/10 text-amber-500 dark:text-white flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </span>
        </div>
      ),
    },
    {
      num: '02',
      title: 'Pick Verified Creators',
      desc: 'Choose vetted creators who match your brief and audience.',
      icon: <Users className="w-6 h-6" />,
      visual: (
        <div className="flex items-center gap-1.5">
          {PICK_PFPS.map(
            (src, i) => (
              <span key={src} className="relative shrink-0">
                <ResilientImage
                  src={src}
                  alt=""
                  className="w-8 h-8 rounded-full object-cover ring-2 ring-white dark:ring-[#17171C]"
                />
                {i === 0 && (
                  <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 text-white flex items-center justify-center ring-2 ring-white dark:ring-[#17171C]">
                    <Check className="w-2 h-2" strokeWidth={3.5} />
                  </span>
                )}
              </span>
            )
          )}
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500 ml-1">
            verified only
          </span>
        </div>
      ),
    },
    {
      num: '03',
      title: 'Track Performance Live',
      desc: 'Views, engagement, and submissions update live.',
      icon: <TrendingUp className="w-6 h-6" />,
      visual: <InsightsVisual />,
    },
    {
      num: '04',
      title: 'Pay Instantly on Approval',
      desc: 'Approve a deliverable — the creator is paid in USDC.',
      icon: <Wallet className="w-6 h-6" />,
      visual: <PayoutVisual />,
    },
  ];

  return (
    <section id="how-it-works" className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-white/[0.06] overflow-hidden scroll-mt-24">
      {/* dotted canvas background, like the reference workflow board */}
      <div aria-hidden="true" className="workflow-dots pointer-events-none absolute inset-0" />
      <div className="relative mb-10 text-center space-y-3">
        <span className="wf-pill">
          <Zap className="w-3.5 h-3.5 text-amber-400" />
          AkatsukiLabs Protocol
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
        </span>
        <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-tight">
          How AkatsukiLabs Works
        </h2>
        <p className="text-sm sm:text-base text-zinc-400">
          Structured execution for Web3 protocol teams and verified independent creators.
        </p>
      </div>

      <div className="relative space-y-10">
        {/* Creator lane */}
        <div>
          <div className="flex items-center gap-3 mb-1">
            <span className="wf-lane-icon">
              <Users className="w-7 h-7" />
            </span>
            <div>
              <p className="text-xs font-medium text-amber-400 dark:text-white">For Creators</p>
              <h3 className="font-display text-xl font-semibold text-white">
                Creator Verification &amp; Execution Path
              </h3>
            </div>
          </div>
          <LaneFlow steps={creatorSteps} />
        </div>

        {/* Campaign Runner lane */}
        <div>
          <div className="flex items-center gap-3 mb-1">
            <span className="wf-lane-icon">
              <Briefcase className="w-7 h-7" />
            </span>
            <div>
              <p className="text-xs font-medium text-amber-400 dark:text-white">
                For Campaign Runners
              </p>
              <h3 className="font-display text-xl font-semibold text-white">
                Managed Campaign Partnership Path
              </h3>
            </div>
          </div>
          <LaneFlow steps={runnerSteps} />
        </div>
      </div>
    </section>
  );
}

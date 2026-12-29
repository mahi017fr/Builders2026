import type { ReactNode } from 'react';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Check,
  FileText,
  Link2,
  Megaphone,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import type { CreatorProfile } from '../../types/builders';
import { ResilientImage } from '../ui/Primitives';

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
            className="flex-1 rounded-t-md bg-zinc-400/70 dark:bg-[#B8BCC6]/60"
            style={{ height: `${h}%` }}
          />
        ))}
      </div>
      <Squiggle className="mt-1 h-3 text-zinc-400 dark:text-zinc-500" />
    </div>
  );
}

function LiveBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 dark:border-white/15 bg-zinc-100 dark:bg-white/[0.06] px-2 py-0.5 text-[11px] font-semibold text-zinc-600 dark:text-zinc-200">
      <span className="w-1.5 h-1.5 rounded-full bg-zinc-500 dark:bg-zinc-100" />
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
        d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"
        fill="#ffffff"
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
        <span className="ml-auto flex items-center gap-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-200">
          <span className="w-1.5 h-1.5 rounded-full bg-zinc-500 dark:bg-zinc-100" />
          Paid instantly
        </span>
      </div>
    </div>
  );
}

function InsightsVisual() {
  return (
    <div className="relative">
      <div className="h-2.5 rounded-full bg-gradient-to-r from-zinc-300 via-zinc-400 to-zinc-200 dark:from-zinc-500 dark:via-[#B8BCC6] dark:to-zinc-100" />
      <Squiggle className="mt-1.5 h-3 text-zinc-400 dark:text-zinc-500" />
      <span className="absolute -bottom-1.5 right-1 rounded-full bg-zinc-100 dark:bg-white/10 border border-zinc-200 dark:border-white/10 px-2 py-0.5 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 shadow-sm">
        Insights
      </span>
    </div>
  );
}

const PICK_AVATARS = [
  'data:image/jpeg;base64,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',
  'data:image/jpeg;base64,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',
  'data:image/jpeg;base64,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',
];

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
    <div className="relative flex-1 rounded-2xl bg-[#0D0D11] border border-white/[0.08] shadow-[0_2px_16px_rgba(0,0,0,0.06)] p-5 pt-6 flex flex-col min-h-[190px]">
      <span className="absolute -top-3 -left-3 w-8 h-8 rounded-full bg-amber-400 dark:bg-white text-zinc-900 text-xs font-bold flex items-center justify-center shadow-md ring-4 ring-white dark:ring-[#050507]">
        {step.num}
      </span>
      <span className="absolute top-4 right-4 text-zinc-500 dark:text-zinc-300">{step.icon}</span>
      <h4 className="font-display text-base font-semibold text-white leading-snug pr-8">
        {step.title}
      </h4>
      <p className="text-[13px] text-zinc-400 mt-1.5 leading-relaxed">{step.desc}</p>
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
    <div className="shrink-0 w-7 h-7 self-center flex items-center justify-center">
      <ArrowRight className="w-5 h-5 text-zinc-400 dark:text-zinc-500 rotate-90 lg:rotate-0" />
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
  const realCreators = (creators ?? []).filter(
    (c) => c.verificationStatus === 'approved' && !c.uid.startsWith('sample_'),
  );
  const pickAvatars = realCreators.slice(0, 3);

  const creatorSteps: StepDef[] = [
    {
      num: '01',
      title: 'Connect X & Get Verified',
      icon: <Link2 className="w-6 h-6" strokeWidth={1.6} />,
      desc: 'Link your X account — our team reviews your creator profile manually.',
      visual: (
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg bg-zinc-900 flex items-center justify-center shrink-0">
            <XMark className="w-4 h-4" />
          </span>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-400 dark:bg-white text-zinc-900 whitespace-nowrap">
            Connect X
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-200">
            <ShieldCheck className="w-3.5 h-3.5" /> Manual review
          </span>
        </div>
      ),
    },
    {
      num: '02',
      title: 'Join a Campaign',
      icon: <Megaphone className="w-6 h-6" strokeWidth={1.6} />,
      desc: 'Apply to live reward pools that fit your niche and audience.',
      visual: (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
            Reward pool · USDC
          </span>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-400 dark:bg-white text-zinc-900 whitespace-nowrap">
            Join
          </span>
        </div>
      ),
    },
    {
      num: '03',
      title: 'Post & Track Live',
      icon: <BarChart3 className="w-6 h-6" strokeWidth={1.6} />,
      desc: 'Publish on X and watch views and engagement update live.',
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
      icon: <Wallet className="w-6 h-6" strokeWidth={1.6} />,
      desc: 'Approved deliverables pay out in USDC, instantly.',
      visual: <PayoutVisual />,
    },
  ];

  const runnerSteps: StepDef[] = [
    {
      num: '01',
      title: 'Apply & Set Brief',
      icon: <FileText className="w-6 h-6" strokeWidth={1.6} />,
      desc: 'Share your goals and reward pool — we shape the brief.',
      visual: (
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-white/[0.07] text-zinc-600 dark:text-zinc-100 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </span>
          <div className="space-y-1 flex-1">
            <div className="h-1.5 w-full rounded bg-zinc-200 dark:bg-white/15" />
            <div className="h-1.5 w-2/3 rounded bg-zinc-200 dark:bg-white/15" />
          </div>
          <span className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-white/[0.07] text-zinc-600 dark:text-zinc-100 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </span>
        </div>
      ),
    },
    {
      num: '02',
      title: 'Pick Verified Creators',
      icon: <Users className="w-6 h-6" strokeWidth={1.6} />,
      desc: 'Choose vetted creators who match your brief and audience.',
      visual: (
        <div className="flex items-center gap-1.5">
          {PICK_AVATARS.map((src, i) => (
            <span key={i} className="relative shrink-0">
              <img
                src={src}
                alt="Verified creator"
                className="w-8 h-8 rounded-full object-cover ring-2 ring-white dark:ring-[#17171C]"
              />
              <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#1d9bf0] text-white flex items-center justify-center ring-2 ring-white dark:ring-[#17171C]">
                <Check className="w-2 h-2" strokeWidth={3.5} />
              </span>
            </span>
          ))}
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-200 ml-1">
            <ShieldCheck className="w-3.5 h-3.5" /> verified only
          </span>
        </div>
      ),
    },
    {
      num: '03',
      title: 'Track Performance Live',
      icon: <TrendingUp className="w-6 h-6" strokeWidth={1.6} />,
      desc: 'Views, engagement, and submissions update live.',
      visual: <InsightsVisual />,
    },
    {
      num: '04',
      title: 'Pay Instantly on Approval',
      icon: <Wallet className="w-6 h-6" strokeWidth={1.6} />,
      desc: 'Approve a deliverable — the creator is paid in USDC.',
      visual: <PayoutVisual />,
    },
  ];

  return (
    <section id="how-it-works" className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-white/[0.06] overflow-hidden scroll-mt-24">
      {/* dotted canvas background, like the reference workflow board */}
      <div aria-hidden="true" className="workflow-dots pointer-events-none absolute inset-0" />
      <div className="relative max-w-2xl mx-auto mb-12 space-y-3 text-center">
        <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-tight">
          How AkatsukiLabs Works
        </h2>
        <p className="text-sm sm:text-base text-zinc-400">
          Structured execution for Web3 protocol teams and verified independent creators.
        </p>
        <div aria-hidden="true" className="mx-auto h-px w-16 bg-zinc-400/70 dark:bg-zinc-200/70" />
      </div>

      <div className="relative space-y-10">
        {/* Creator lane */}
        <div>
          <div className="flex items-center gap-3 mb-1">
            <span className="w-9 h-9 rounded-xl bg-zinc-100 dark:bg-white/[0.07] text-zinc-600 dark:text-zinc-100 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-300">For Creators</p>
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
            <span className="w-9 h-9 rounded-xl bg-zinc-100 dark:bg-white/[0.07] text-zinc-600 dark:text-zinc-100 flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-300">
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

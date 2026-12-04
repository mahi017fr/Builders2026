import type { ReactNode } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  FileText,
  Send,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import type { CreatorProfile } from '../../types/builders';
import { ResilientImage } from '../ui/Primitives';

/**
 * "How AkatsukiLabs Works" as a connected workflow (two lanes, flow
 * diagram style). Each lane is a sequence of step cards joined by
 * arrows, with step numbers (01, 02, ...) — on desktop the flow runs
 * left-to-right and snakes down to a second row; on mobile it is a
 * single vertical column with down-arrows.
 *
 * The card visuals follow the reference mockups (Track card with a bar
 * chart + Live badge, Payout card, Insights dashboard card) — but
 * NO fake numbers: the reference's "1.2M views" and "$2,400" are
 * mockup figures and are never shown. Charts are illustrative
 * (no axis numbers); the only numbers are the step numbers and the
 * real "24h" review window. Where a visual needs a value, it uses the
 * site's real data (real creator avatars) or no value at all.
 */

// ---------- small visuals (SVG/CSS, number-free) ----------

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
      <div className="flex items-end gap-1.5 h-14">
        {bars.map((h, i) => (
          <div
            key={i}
            className="flex-1 rounded-t-md bg-violet-400/90 dark:bg-violet-400/80"
            style={{ height: `${h}%` }}
          />
        ))}
      </div>
      <Squiggle className="mt-1 h-4 text-violet-500/80" />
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
    <div className="space-y-2">
      <p className="text-[10px] font-semibold tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
        PAYOUT
      </p>
      <div className="flex items-center gap-2">
        <span className="w-7 h-7 rounded-full bg-amber-400 text-zinc-900 flex items-center justify-center text-sm font-bold">
          $
        </span>
        <span className="font-display text-lg font-bold text-zinc-900 dark:text-white">
          USDC
        </span>
      </div>
      <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
        Paid instantly
      </p>
      <div className="space-y-1.5 pt-0.5">
        <div className="h-2 rounded bg-zinc-200 dark:bg-white/10" />
        <div className="h-2 w-2/3 rounded bg-zinc-200 dark:bg-white/10" />
      </div>
    </div>
  );
}

function InsightsVisual() {
  return (
    <div className="relative">
      <div className="h-3 rounded-full bg-gradient-to-r from-violet-400 via-violet-500 to-purple-500" />
      <div className="mt-3 space-y-1.5">
        <div className="h-2 w-4/5 rounded bg-zinc-200 dark:bg-white/10" />
        <div className="h-2 w-3/5 rounded bg-zinc-200 dark:bg-white/10" />
      </div>
      <Squiggle className="mt-2 h-4 text-violet-500/80" />
      <span className="absolute -bottom-2 right-1 rounded-full bg-zinc-100 dark:bg-white/10 border border-zinc-200 dark:border-white/10 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 shadow-sm">
        Insights
      </span>
    </div>
  );
}

// ---------- step card ----------

type StepDef = {
  num: string;
  title: string;
  desc: string;
  visual: ReactNode;
};

function StepCard({ step }: { step: StepDef }) {
  // Card surface uses the site's card colour (bg-[#0D0D11] remaps to
  // white in light mode). Do NOT use `bg-white` here — the theme
  // remap turns `bg-white` dark in light mode. Likewise the title
  // uses `text-white` (the site standard: white in dark, dark in
  // light) and the badge is gold (visible in both modes without any
  // remap).
  return (
    <div className="relative flex-1 rounded-2xl bg-[#0D0D11] border border-white/[0.08] shadow-[0_2px_16px_rgba(0,0,0,0.06)] p-5 pt-6 flex flex-col">
      <span className="absolute -top-3 -left-3 w-8 h-8 rounded-full bg-amber-400 text-zinc-900 text-xs font-bold flex items-center justify-center shadow-md ring-4 ring-white dark:ring-[#050507]">
        {step.num}
      </span>
      <h4 className="font-display text-base font-semibold text-white">
        {step.title}
      </h4>
      <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
        {step.desc}
      </p>
      <div className="mt-auto pt-4">
        <div className="rounded-xl bg-zinc-50 dark:bg-white/[0.03] border border-zinc-100 dark:border-white/[0.06] p-3">
          {step.visual}
        </div>
      </div>
    </div>
  );
}

// ---------- connectors ----------

function StepConnector({ dir }: { dir: 'right' | 'left' }) {
  const Icon = dir === 'right' ? ArrowRight : ArrowLeft;
  // Mobile: the arrow points down. Desktop: it points in `dir`.
  const rotate = dir === 'right' ? 'rotate-90 lg:rotate-0' : '-rotate-90 lg:rotate-0';
  return (
    <div className="shrink-0 w-8 h-8 self-center flex items-center justify-center">
      <Icon className={`w-5 h-5 text-zinc-400 dark:text-zinc-500 ${rotate}`} />
    </div>
  );
}

// ---------- lane flow (serpentine) ----------

function LaneFlow({ steps }: { steps: StepDef[] }) {
  const row1 = steps.slice(0, 3);
  const row2 = steps.slice(3);
  return (
    <div className="pt-4">
      {/* Row 1: steps 1-3, left -> right */}
      <div className="flex flex-col lg:flex-row items-stretch gap-3 lg:gap-0">
        {row1.map((s, i) => (
          <div key={s.num} className="contents">
            <StepCard step={s} />
            {i < row1.length - 1 && <StepConnector dir="right" />}
          </div>
        ))}
      </div>
      {/* Turn: down to row 2 (right side on desktop, centred on mobile) */}
      {row2.length > 0 && (
        <div className="flex justify-center lg:justify-end lg:pr-[calc(100%/6-16px)] py-1">
          <span className="w-8 h-8 flex items-center justify-center">
            <ArrowDown className="w-5 h-5 text-zinc-400 dark:text-zinc-500" />
          </span>
        </div>
      )}
      {/* Row 2: remaining steps, right -> left on desktop (serpentine) */}
      {row2.length > 0 && (
        <div className="flex flex-col lg:flex-row-reverse items-stretch gap-3 lg:gap-0">
          {row2.map((s, i) => (
            <div key={s.num} className="contents">
              <StepCard step={s} />
              {i < row2.length - 1 && <StepConnector dir="left" />}
            </div>
          ))}
        </div>
      )}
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
  const pickAvatars = realCreators.slice(0, 3);

  const creatorSteps: StepDef[] = [
    {
      num: '01',
      title: 'Connect X',
      desc: 'Link your X account in one click. Your photo and handle come straight from X — no manual uploads.',
      visual: (
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-lg bg-zinc-900 flex items-center justify-center shrink-0">
            <XMark className="w-5 h-5" />
          </span>
          <span className="text-xs font-semibold px-2.5 py-1.5 rounded-full bg-amber-400 text-zinc-900">
            Connect X
          </span>
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
            one click
          </span>
        </div>
      ),
    },
    {
      num: '02',
      title: '24h Verification',
      desc: 'Our team reviews your profile within 24 hours. Once approved, you join the verified creator reserve.',
      visual: (
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-amber-400/15 text-amber-500 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </span>
          <span className="text-xs font-semibold px-2.5 py-1.5 rounded-full bg-zinc-100 dark:bg-white/10 text-zinc-700 dark:text-zinc-200">
            24h review
          </span>
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
            admin checked
          </span>
        </div>
      ),
    },
    {
      num: '03',
      title: 'Join a Campaign',
      desc: 'Browse live reward pools and apply to campaigns that fit your niche. Slots are limited per campaign.',
      visual: (
        <div className="space-y-2">
          <div className="h-2.5 w-3/4 rounded bg-zinc-200 dark:bg-white/15" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
              Reward pool · USDC
            </span>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-400 text-zinc-900">
              Join
            </span>
          </div>
        </div>
      ),
    },
    {
      num: '04',
      title: 'Post Content',
      desc: 'Publish on X inside the campaign window, then submit your post link for audit.',
      visual: (
        <div className="space-y-2">
          <div className="h-2 rounded bg-zinc-200 dark:bg-white/15" />
          <div className="h-2 w-2/3 rounded bg-zinc-200 dark:bg-white/15" />
          <div className="h-9 rounded-lg bg-violet-400/15 dark:bg-violet-400/10 flex items-center justify-end px-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-400 text-zinc-900">
              <Send className="w-3 h-3" /> Post
            </span>
          </div>
        </div>
      ),
    },
    {
      num: '05',
      title: 'Live Track',
      desc: 'Views and engagement are tracked from X in real time, so you always see where you stand.',
      visual: (
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200">
              <span className="w-6 h-6 rounded-md bg-zinc-900 flex items-center justify-center">
                <XMark className="w-3.5 h-3.5" />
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
      num: '06',
      title: 'Get Paid in USDC',
      desc: 'Approved deliverables pay out in USDC — instantly, straight to your wallet.',
      visual: <PayoutVisual />,
    },
  ];

  const runnerSteps: StepDef[] = [
    {
      num: '01',
      title: 'Apply for Partnership',
      desc: 'Tell us your goals, channels, and timeline. Every partnership request is reviewed.',
      visual: (
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-amber-400/15 text-amber-500 flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </span>
          <div className="space-y-1.5 flex-1">
            <div className="h-2 w-full rounded bg-zinc-200 dark:bg-white/15" />
            <div className="h-2 w-2/3 rounded bg-zinc-200 dark:bg-white/15" />
          </div>
        </div>
      ),
    },
    {
      num: '02',
      title: 'Brief + Reward Pool',
      desc: 'We shape your brief and set the USDC reward pool, slot caps, and deliverable specs.',
      visual: (
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-amber-400/15 text-amber-500 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </span>
          <div className="space-y-1.5 flex-1">
            <div className="h-2 w-full rounded bg-zinc-200 dark:bg-white/15" />
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                Reward pool · USDC
              </span>
              <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                brief set
              </span>
            </div>
          </div>
        </div>
      ),
    },
    {
      num: '03',
      title: 'Pick Verified Creators',
      desc: 'Choose from vetted creators whose audience and strengths match your brief.',
      visual: (
        <div className="flex items-center gap-2">
          {pickAvatars.length > 0 ? (
            pickAvatars.map((c, i) => (
              <span key={c.uid} className="relative shrink-0">
                <ResilientImage
                  src={c.avatarUrl}
                  alt={c.displayName}
                  className="w-9 h-9 rounded-full object-cover ring-2 ring-white dark:ring-[#17171C]"
                />
                {i === 0 && (
                  <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center ring-2 ring-white dark:ring-[#17171C]">
                    <Check className="w-2.5 h-2.5" strokeWidth={3.5} />
                  </span>
                )}
              </span>
            ))
          ) : (
            <>
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="w-9 h-9 rounded-full bg-zinc-200 dark:bg-white/10 ring-2 ring-white dark:ring-[#17171C] shrink-0"
                />
              ))}
            </>
          )}
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500 ml-1">
            verified only
          </span>
        </div>
      ),
    },
    {
      num: '04',
      title: 'Live Performance Track',
      desc: 'Watch views, engagement, and submissions update live in your insights dashboard.',
      visual: <InsightsVisual />,
    },
    {
      num: '05',
      title: 'Instant Pay on Approval',
      desc: 'Approve a deliverable and the creator is paid instantly in USDC. Every payout is audited.',
      visual: <PayoutVisual />,
    },
  ];

  return (
    <section className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 border-t border-white/[0.06] overflow-hidden">
      {/* dotted canvas background, like the reference workflow board */}
      <div aria-hidden="true" className="workflow-dots pointer-events-none absolute inset-0" />
      <div className="relative max-w-2xl mb-10 space-y-2">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
          How AkatsukiLabs Works
        </h2>
        <p className="text-sm text-zinc-400">
          Structured execution for Web3 protocol teams and verified independent creators.
        </p>
      </div>

      <div className="relative space-y-14">
        {/* Creator lane */}
        <div>
          <div className="flex items-center gap-3 mb-2">
            <span className="w-9 h-9 rounded-xl bg-amber-400/15 text-amber-500 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-amber-400">For Creators</p>
              <h3 className="font-display text-xl font-semibold text-white">
                Creator Verification &amp; Execution Path
              </h3>
            </div>
          </div>
          <LaneFlow steps={creatorSteps} />
        </div>

        {/* Campaign Runner lane */}
        <div>
          <div className="flex items-center gap-3 mb-2">
            <span className="w-9 h-9 rounded-xl bg-amber-400/15 text-amber-500 flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-amber-400">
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

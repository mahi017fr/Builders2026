import React from 'react';
import { AppRoute } from '../types/builders';
import { Button } from '../components/ui/Primitives';

export function AboutLegalPage({
  mode,
  onNavigate,
}: {
  mode: 'about' | 'terms' | 'privacy';
  onNavigate: (route: AppRoute) => void;
}) {
  if (mode === 'terms') {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
        <h1 className="font-display text-3xl font-bold text-white">
          Terms of Service
        </h1>
        <p className="text-sm text-zinc-400 leading-relaxed">
          Participation in AkatsukiLabs campaigns requires an approved creator verification
          profile and strict adherence to published campaign guidelines.
        </p>
        <div className="space-y-4 text-sm text-zinc-300 leading-relaxed">
          <p>
            1. Verification & Conduct: Creators must provide accurate portfolio, social,
            and audience disclosures. Artificially inflated engagement or plagiarized
            content results in immediate suspension.
          </p>
          <p>
            2. Campaign Deliverables & Audits: Rewards and leaderboard points accrue only
            for approved submissions whose metrics have been reviewed by AkatsukiLabs
            administrators.
          </p>
          <p>
            3. Reward Administration: Reward allocations and payout statuses are managed
            according to each campaign's published reward terms and verification records.
          </p>
        </div>
      </div>
    );
  }

  if (mode === 'privacy') {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
        <h1 className="font-display text-3xl font-bold text-white">Privacy Policy</h1>
        <p className="text-sm text-zinc-400 leading-relaxed">
          AkatsukiLabs separates private account credentials and contact records from public
          creator profiles.
        </p>
        <div className="space-y-4 text-sm text-zinc-300 leading-relaxed">
          <p>
            1. Private Account Data: Email addresses, private verification applications,
            and project partnership contact details are restricted to account owners and
            authorized administrators.
          </p>
          <p>
            2. Public Profiles: Only creators who have been approved—and whose public
            profile toggle is enabled—appear in the Creator Directory and Leaderboard.
          </p>
          <p>
            3. Audit Integrity: Administrative actions on applications, submissions, and
            rewards are recorded in immutable audit logs for operational accountability.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
      <div className="space-y-4">
        <p className="text-xs font-medium text-amber-400">About AkatsukiLabs</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
          Built for Credible Web3 Growth.
        </h1>
        <p className="text-base text-zinc-400 leading-relaxed">
          Web3 projects routinely struggle to separate authentic technical educators from
          low-signal promotional networks. AkatsukiLabs replaces opaque bounty sheets with
          an audited creator marketplace where every participant is vetted, every
          deliverable is reviewed, and every metric is verified before entering public
          leaderboards.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-2">
          <h2 className="font-display text-base font-semibold text-white">
            01. Vetted Creator Network
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Creators submit a dedicated verification dossier covering prior work, social
            channels, and technical focus before unlocking campaign access.
          </p>
        </div>
        <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-2">
          <h2 className="font-display text-base font-semibold text-white">
            02. Audited Metrics Only
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Pending or rejected posts never count toward campaign reach or creator scores.
            Metrics are entered and verified explicitly by administrators.
          </p>
        </div>
        <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 space-y-2">
          <h2 className="font-display text-base font-semibold text-white">
            03. Managed Partnerships
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Protocol teams submit campaign briefs directly while AkatsukiLabs handles slot
            allocation, revision workflows, and reward tracking.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-4 pt-2">
        <Button onClick={() => onNavigate('programs')}>Explore Programs</Button>
        <Button variant="secondary" onClick={() => onNavigate('partnership')}>
          Partner With AkatsukiLabs
        </Button>
      </div>
    </div>
  );
}

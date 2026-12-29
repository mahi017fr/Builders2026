import React, { useEffect, useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { Campaign, CompletedCampaign } from '../types/builders';
import { fetchCompletedCampaigns } from '../services/firestoreService';
import { CompletedProgramCard } from '../components/programs/CompletedProgramCard';
import {
  Button,
  EmptyState,
  inputBaseClass,
  LoadingRows,
  ResilientImage,
  StatusLabel,
} from '../components/ui/Primitives';

interface ProgramsPageProps {
  selectedCampaign: Campaign | null;
  onSelectCampaign: (camp: Campaign | null) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onGoDashboard: () => void;
}

/**
 * Public Programs page: COMPLETED campaigns with real results only.
 * Active/upcoming campaigns are never public — approved creators see
 * and apply to them in the creator dashboard, and firestore.rules
 * blocks public reads of non-completed campaigns. A deep link to a
 * non-completed campaign renders nothing but the empty state here.
 */
export function ProgramsPage({
  selectedCampaign,
  onSelectCampaign,
}: ProgramsPageProps) {
  const [campaigns, setCampaigns] = useState<CompletedCampaign[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    fetchCompletedCampaigns()
      .then((items) => {
        if (mounted) setCampaigns(items);
      })
      .catch(() => {
        if (mounted) setCampaigns([]);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const filtered = campaigns.filter((c) => {
    const q = searchQuery.trim().toLowerCase();
    return (
      !q ||
      c.title.toLowerCase().includes(q) ||
      c.projectName.toLowerCase().includes(q) ||
      c.summary.toLowerCase().includes(q)
    );
  });

  // Detail view: only a completed campaign (with results) may render.
  const selected =
    selectedCampaign && selectedCampaign.status === 'completed'
      ? campaigns.find((c) => c.campaignId === selectedCampaign.campaignId) ||
        null
      : null;

  if (selectedCampaign && !loading && !selected) {
    return (
      <div className="bg-[#000000] min-h-screen">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
          <button
            type="button"
            onClick={() => onSelectCampaign(null)}
            className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Completed Programs</span>
          </button>
          <EmptyState
            title="Program not available"
            description="Only completed campaigns are shown publicly. Approved creators can see live campaigns in their dashboard."
            actionLabel="View Completed Programs"
            onAction={() => onSelectCampaign(null)}
          />
        </div>
      </div>
    );
  }

  if (selected) {
    const r = selected.results;
    const fmt = (n: number) => n.toLocaleString();
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <button
          type="button"
          onClick={() => onSelectCampaign(null)}
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Completed Programs</span>
        </button>

        <div className="rounded-xl bg-[#111115] border border-white/[0.08] overflow-hidden">
          {selected.bannerUrl && (
            <div className="h-56 sm:h-72 w-full border-b border-white/[0.06]">
              <ResilientImage
                src={selected.bannerUrl}
                alt={selected.title}
                className="w-full h-full object-cover"
                fallbackTitle={selected.projectName}
              />
            </div>
          )}

          <div className="p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  {selected.projectLogoUrl && (
                    <img
                      src={selected.projectLogoUrl}
                      alt={`${selected.projectName} logo`}
                      className="w-6 h-6 rounded-md object-cover border border-white/[0.12]"
                    />
                  )}
                  <span>{selected.projectName}</span>
                  <span>·</span>
                  <span>{selected.platforms.join(' / ')}</span>
                  <span>·</span>
                  <StatusLabel status={selected.status} />
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  {selected.title}
                </h1>
              </div>
            </div>

            <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
              {selected.summary}
            </p>

            {/* Real results */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-white/[0.08]">
              <div>
                <p className="text-xs text-zinc-500">Reward Paid</p>
                <p className="font-mono text-lg font-semibold text-white mt-1 tabular-nums">
                  {fmt(r.rewardPaid)} {selected.currency}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Creators Joined</p>
                <p className="font-mono text-lg font-semibold text-white mt-1 tabular-nums">
                  {fmt(r.creatorsJoined)}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Posts</p>
                <p className="font-mono text-lg font-semibold text-white mt-1 tabular-nums">
                  {fmt(r.posts)}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Campaign Window</p>
                <p className="font-mono text-sm font-medium text-zinc-200 mt-1.5 tabular-nums">
                  {selected.startDate} to {selected.endDate}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Views</p>
                <p className="font-mono text-lg font-semibold text-white mt-1 tabular-nums">
                  {fmt(r.views)}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Likes</p>
                <p className="font-mono text-lg font-semibold text-white mt-1 tabular-nums">
                  {fmt(r.likes)}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Replies</p>
                <p className="font-mono text-lg font-semibold text-white mt-1 tabular-nums">
                  {fmt(r.replies)}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Reposts</p>
                <p className="font-mono text-lg font-semibold text-white mt-1 tabular-nums">
                  {fmt(r.reposts)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-6 border-t border-white/[0.08]">
              <div className="space-y-5">
                <div>
                  <h2 className="text-sm font-semibold text-white">Campaign Goals</h2>
                  <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed whitespace-pre-line">
                    {selected.goals}
                  </p>
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Deliverable Requirements
                  </h2>
                  <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed whitespace-pre-line">
                    {selected.requirements}
                  </p>
                </div>
              </div>
              <div className="space-y-5">
                <div>
                  <h2 className="text-sm font-semibold text-white">Eligibility</h2>
                  <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed">
                    {selected.eligibility}
                  </p>
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Reward Terms & Distribution
                  </h2>
                  <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed">
                    {selected.rewardTerms}
                  </p>
                  {selected.rewardDistribution && (
                    <p className="text-xs text-zinc-500 mt-1">
                      Distribution method: {selected.rewardDistribution}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#000000] min-h-screen">
      <div className="max-w-[1920px] mx-auto px-3 sm:px-4 py-12 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="font-display text-3xl font-bold text-white tracking-tight">
              Completed Programs
            </h1>
            <p className="text-sm text-zinc-400 max-w-2xl">
              Real results from finished AkatsukiLabs campaigns — creators,
              posts, engagement and rewards paid. Live campaigns are visible
              to approved creators in their dashboard.
            </p>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search completed campaigns or projects..."
              aria-label="Search completed campaigns"
              className={`${inputBaseClass} pl-9 sm:w-72`}
            />
          </div>
        </div>

        {loading ? (
          <LoadingRows count={4} />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No completed programs yet"
            description="Completed campaigns with their real results will appear here. Approved creators can see live campaigns in their dashboard."
            actionLabel={searchQuery ? 'Reset Search' : undefined}
            onAction={searchQuery ? () => setSearchQuery('') : undefined}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {filtered.map((camp) => (
              <CompletedProgramCard
                key={camp.campaignId}
                campaign={camp}
                onViewResults={onSelectCampaign}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

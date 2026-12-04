import React, { useEffect, useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { Campaign, CampaignApplication, CampaignStatus } from '../types/builders';
import {
  applyToCampaign,
  fetchCreatorCampaignApplications,
  fetchPublicCampaigns,
  fetchApprovedSubmissionsForCampaignOrCreator,
} from '../services/firestoreService';
import { useAuth } from '../context/AuthContext';
import { isPrivyXUser } from '../lib/privy';
import { ProgramGlassCard } from '../components/programs/ProgramGlassCard';
import {
  Button,
  EmptyState,
  FormField,
  inputBaseClass,
  LoadingRows,
  ResilientImage,
  StatusLabel,
  useToast,
} from '../components/ui/Primitives';

interface ProgramsPageProps {
  selectedCampaign: Campaign | null;
  onSelectCampaign: (camp: Campaign | null) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onGoDashboard: () => void;
}

export function ProgramsPage({
  selectedCampaign,
  onSelectCampaign,
  onOpenAuth,
  onGoDashboard,
}: ProgramsPageProps) {
  const { firebaseUser, creatorProfile, creatorApplication } = useAuth();
  const { showToast } = useToast();

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [statusFilter, setStatusFilter] = useState<CampaignStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [lastDoc, setLastDoc] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isSample, setIsSample] = useState(false);

  const [myApplications, setMyApplications] = useState<
    Record<string, CampaignApplication>
  >({});
  const [applyingCampaign, setApplyingCampaign] = useState<Campaign | null>(null);
  const [quickApplyMsg, setQuickApplyMsg] = useState('');
  const [quickApplyBusy, setQuickApplyBusy] = useState(false);

  const [applyOpen, setApplyOpen] = useState(false);
  const [applyMsg, setApplyMsg] = useState('');
  const [applyBusy, setApplyBusy] = useState(false);
  const [approvedCount, setApprovedCount] = useState<number>(0);

  // X users (Privy) have no real email — the X OAuth IS their
  // verification, so an approved X creator counts as verified here.
  const isApprovedCreator =
    Boolean(
      firebaseUser && (firebaseUser.emailVerified || isPrivyXUser(firebaseUser))
    ) && creatorProfile?.verificationStatus === 'approved';

  const loadCampaigns = async (reset = true) => {
    if (reset) setLoading(true);
    try {
      const res = await fetchPublicCampaigns({
        statusFilter,
        pageSize: 9,
        cursor: reset ? null : lastDoc,
      });
      if (reset && res.items.length === 0 && statusFilter === 'all') {
        // No fake/sample campaigns, ever. Only real campaigns published
        // from the admin panel show here. When there are none, the page
        // is blank (no boxes) — never sample data.
        setCampaigns([]);
        setIsSample(false);
        setHasMore(false);
      } else {
        setIsSample(false);
        setCampaigns((prev) => (reset ? res.items : [...prev, ...res.items]));
        setLastDoc(res.lastDoc);
        setHasMore(res.hasMore);
      }
    } catch {
      if (reset) {
        setCampaigns([]);
        setIsSample(false);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCampaigns(true);
  }, [statusFilter]);

  useEffect(() => {
    if (!selectedCampaign) return;
    fetchApprovedSubmissionsForCampaignOrCreator({
      campaignId: selectedCampaign.campaignId,
    })
      .then((subs) => setApprovedCount(subs.length))
      .catch(() => setApprovedCount(0));
  }, [selectedCampaign]);

  useEffect(() => {
    let mounted = true;
    if (!firebaseUser) {
      setMyApplications({});
      return;
    }
    fetchCreatorCampaignApplications(firebaseUser.uid)
      .then((apps) => {
        if (!mounted) return;
        const map: Record<string, CampaignApplication> = {};
        for (const a of apps) {
          map[a.campaignId] = a;
        }
        setMyApplications(map);
      })
      .catch(() => {
        if (mounted) setMyApplications({});
      });
    return () => {
      mounted = false;
    };
  }, [firebaseUser]);

  const handleQuickApplyClick = (camp: Campaign) => {
    if (!firebaseUser) {
      showToast({
        type: 'info',
        title: 'Sign in required',
        description: 'Sign in with an approved creator account to apply.',
      });
      onOpenAuth('login');
      return;
    }

    // X users (Privy) have no real email — the X OAuth IS their
    // verification, so they are never blocked by the email gate.
    if (!firebaseUser.emailVerified && !isPrivyXUser(firebaseUser)) {
      showToast({
        type: 'error',
        title: 'Email verification required',
        description: 'Verify your email address before applying to campaigns.',
      });
      return;
    }

    if (!isApprovedCreator) {
      showToast({
        type: 'info',
        title:
          creatorApplication?.status === 'pending'
            ? 'Creator review in progress'
            : 'Approved creator account required',
        description:
          creatorApplication?.status === 'pending'
            ? 'Only approved creators can apply. Your 24-hour verification review is active.'
            : 'Complete your creator onboarding and wait for admin approval before applying.',
      });
      onGoDashboard();
      return;
    }

    if (camp.createdBy === 'system_seed') {
      showToast({
        type: 'info',
        title: 'Showcase program preview',
        description:
          'Publish live campaigns from Admin Console to accept live creator applications.',
      });
      onSelectCampaign(camp);
      return;
    }

    setApplyingCampaign(camp);
    setQuickApplyMsg('');
  };

  const handleSubmitQuickApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyingCampaign || !creatorProfile || !isApprovedCreator) return;
    setQuickApplyBusy(true);
    try {
      const appId = await applyToCampaign({
        campaign: applyingCampaign,
        profile: creatorProfile,
        message: quickApplyMsg.trim() || undefined,
      });
      setMyApplications((prev) => ({
        ...prev,
        [applyingCampaign.campaignId]: {
          appId,
          campaignId: applyingCampaign.campaignId,
          campaignTitle: applyingCampaign.title,
          creatorUid: creatorProfile.uid,
          creatorName: creatorProfile.displayName,
          creatorUsername: creatorProfile.username,
          creatorAvatarUrl: creatorProfile.avatarUrl,
          message: quickApplyMsg.trim() || undefined,
          portfolioSnapshot: creatorProfile.portfolioUrl || creatorProfile.xUrl,
          status: 'pending',
          createdAt: null,
          updatedAt: null,
        },
      }));
      showToast({
        type: 'success',
        title: 'Application submitted',
        description: `Applied to ${applyingCampaign.title}. Track status in your dashboard.`,
      });
      setApplyingCampaign(null);
      setQuickApplyMsg('');
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Unable to submit application',
        description: err?.message || 'Check eligibility and slot availability.',
      });
    } finally {
      setQuickApplyBusy(false);
    }
  };

  const filtered = campaigns.filter((c) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      c.title.toLowerCase().includes(q) ||
      c.projectName.toLowerCase().includes(q) ||
      c.summary.toLowerCase().includes(q);
    const matchesPlatform =
      platformFilter === 'all' || c.platforms.includes(platformFilter);
    return matchesSearch && matchesPlatform;
  });

  /* Pinned campaigns first, then live ones ending soonest. */
  const sorted = [...filtered].sort((a, b) => {
    const rank = (c: Campaign) =>
      c.status === 'active' ? 0 : c.status === 'upcoming' ? 1 : 2;
    return (
      Number(b.pinned ?? false) - Number(a.pinned ?? false) ||
      rank(a) - rank(b) ||
      a.endDate.localeCompare(b.endDate)
    );
  });

  const handleApplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCampaign || !creatorProfile) return;
    setApplyBusy(true);
    try {
      await applyToCampaign({
        campaign: selectedCampaign,
        profile: creatorProfile,
        message: applyMsg.trim() || undefined,
      });
      showToast({
        type: 'success',
        title: 'Campaign Application Submitted',
        description: `Applied to ${selectedCampaign.title}. Track review status in your dashboard.`,
      });
      setApplyOpen(false);
      setApplyMsg('');
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Unable to apply',
        description: err?.message || 'Check eligibility and slot availability.',
      });
    } finally {
      setApplyBusy(false);
    }
  };

  if (selectedCampaign) {
    const remainingSlots = Math.max(
      0,
      selectedCampaign.maxSlots - selectedCampaign.filledSlots
    );
    const deadlinePassed =
      new Date(selectedCampaign.applicationDeadline) <
      new Date(new Date().toISOString().slice(0, 10));
    const isEligibleStatus = selectedCampaign.status === 'active';
    const isSampleCampaign = isSample || selectedCampaign.createdBy === 'system_seed';
    const canApply =
      isEligibleStatus &&
      remainingSlots > 0 &&
      !deadlinePassed &&
      !isSampleCampaign &&
      Boolean(firebaseUser?.emailVerified) &&
      creatorProfile?.verificationStatus === 'approved';

    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <button
          type="button"
          onClick={() => onSelectCampaign(null)}
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Creator Programs</span>
        </button>

        <div className="rounded-xl bg-[#111115] border border-white/[0.08] overflow-hidden">
          {selectedCampaign.bannerUrl && (
            <div className="h-56 sm:h-72 w-full border-b border-white/[0.06]">
              <ResilientImage
                src={selectedCampaign.bannerUrl}
                alt={selectedCampaign.title}
                className="w-full h-full object-cover"
                fallbackTitle={selectedCampaign.projectName}
              />
            </div>
          )}

          <div className="p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  <span>{selectedCampaign.projectName}</span>
                  <span>·</span>
                  <span>{selectedCampaign.platforms.join(' / ')}</span>
                  <span>·</span>
                  <StatusLabel status={selectedCampaign.status} />
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  {selectedCampaign.title}
                </h1>
              </div>

              <div className="shrink-0">
                {!firebaseUser ? (
                  <Button onClick={() => onOpenAuth('login')}>
                    Sign in to Apply
                  </Button>
                ) : creatorProfile?.verificationStatus !== 'approved' ? (
                  <Button variant="secondary" onClick={onGoDashboard}>
                    Complete Creator Verification
                  </Button>
                ) : isSampleCampaign ? (
                  <Button disabled>Sample Program Preview</Button>
                ) : !isEligibleStatus || remainingSlots === 0 || deadlinePassed ? (
                  <Button disabled>
                    {remainingSlots === 0
                      ? 'Slots Full'
                      : deadlinePassed
                      ? 'Deadline Passed'
                      : 'Applications Closed'}
                  </Button>
                ) : (
                  <Button onClick={() => setApplyOpen(true)}>
                    Apply to Campaign
                  </Button>
                )}
              </div>
            </div>

            <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
              {selectedCampaign.summary}
            </p>

            {/* Key Facts Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-white/[0.08]">
              <div>
                <p className="text-xs text-zinc-500">Reward Pool</p>
                <p className="font-mono text-lg font-semibold text-white mt-1 tabular-nums">
                  {selectedCampaign.rewardPool.toLocaleString()}{' '}
                  {selectedCampaign.currency}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Creator Slots</p>
                <p className="font-mono text-lg font-semibold text-white mt-1 tabular-nums">
                  {remainingSlots} of {selectedCampaign.maxSlots} left
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Application Deadline</p>
                <p className="font-mono text-sm font-medium text-zinc-200 mt-1.5 tabular-nums">
                  {selectedCampaign.applicationDeadline}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Campaign Window</p>
                <p className="font-mono text-sm font-medium text-zinc-200 mt-1.5 tabular-nums">
                  {selectedCampaign.startDate} to {selectedCampaign.endDate}
                </p>
              </div>
            </div>

            {/* Structured Brief */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-6 border-t border-white/[0.08]">
              <div className="space-y-5">
                <div>
                  <h2 className="text-sm font-semibold text-white">Campaign Goals</h2>
                  <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed whitespace-pre-line">
                    {selectedCampaign.goals}
                  </p>
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Deliverable Requirements
                  </h2>
                  <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed whitespace-pre-line">
                    {selectedCampaign.requirements}
                  </p>
                </div>
              </div>

              <div className="space-y-5">
                <div>
                  <h2 className="text-sm font-semibold text-white">Eligibility</h2>
                  <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed">
                    {selectedCampaign.eligibility}
                  </p>
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Reward Terms & Distribution
                  </h2>
                  <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed">
                    {selectedCampaign.rewardTerms}
                  </p>
                  {selectedCampaign.rewardDistribution && (
                    <p className="text-xs text-zinc-500 mt-1">
                      Distribution method: {selectedCampaign.rewardDistribution}
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-zinc-500">
                    Verified deliverables recorded so far:{' '}
                    <span className="font-mono text-zinc-300 tabular-nums">
                      {approvedCount}
                    </span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Apply Modal */}
        {applyOpen && canApply && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            role="dialog"
            aria-modal="true"
          >
            <form
              onSubmit={handleApplySubmit}
              className="w-full max-w-lg rounded-xl bg-[#121217] border border-white/10 p-6 space-y-5"
            >
              <div className="space-y-1">
                <h3 className="font-display text-lg font-semibold text-white">
                  Apply to {selectedCampaign.title}
                </h3>
                <p className="text-xs text-zinc-400">
                  Applying as @{creatorProfile?.username}. One application per creator
                  per campaign.
                </p>
              </div>
              <FormField
                label="Pitch or Content Angle (optional)"
                htmlFor="apply-message"
                hint="Briefly outline the angle or format you plan to publish."
              >
                <textarea
                  id="apply-message"
                  rows={4}
                  maxLength={1000}
                  value={applyMsg}
                  onChange={(e) => setApplyMsg(e.target.value)}
                  placeholder="Share your proposed thread outline, video format, or relevant prior protocol coverage..."
                  className={inputBaseClass}
                />
              </FormField>
              <div className="flex justify-end gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setApplyOpen(false)}
                  disabled={applyBusy}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={applyBusy}>
                  {applyBusy ? 'Submitting...' : 'Submit Application'}
                </Button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-[#000000] min-h-screen">
      <div className="max-w-[1920px] mx-auto px-3 sm:px-4 py-12 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="font-display text-3xl font-bold text-white tracking-tight">
              Creator Programs
            </h1>
            <p className="text-sm text-zinc-400 max-w-2xl">
              Browse verified Web3 campaign briefs, reward pools, and creator slot
              availability.
            </p>
            {isSample && (
              <p className="text-xs text-amber-400">
                Sample showcase programs shown. Sign in as admin to publish live campaigns.
              </p>
            )}
          </div>
        </div>

        {/* Filters Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B0B10] border border-white/[0.08] rounded-lg w-fit">
            {(['all', 'active', 'upcoming', 'completed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {st === 'all' ? 'All Programs' : st.charAt(0).toUpperCase() + st.slice(1)}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search campaigns or projects..."
                aria-label="Search campaigns"
                className={`${inputBaseClass} pl-9 sm:w-64`}
              />
            </div>

            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              aria-label="Filter by platform"
              className={`${inputBaseClass} sm:w-40`}
            >
              <option value="all">All Platforms</option>
              <option value="X">X (Twitter)</option>
              <option value="YouTube">YouTube</option>
              <option value="Substack">Substack</option>
              <option value="Discord">Discord</option>
              <option value="Telegram">Telegram</option>
            </select>
          </div>
        </div>

        {loading ? (
          <LoadingRows count={4} />
        ) : sorted.length === 0 ? (
          <EmptyState
            title="No matching programs"
            description="Adjust your status or platform filter to explore other AkatsukiLabs campaigns."
            actionLabel="Reset Filters"
            onAction={() => {
              setStatusFilter('all');
              setPlatformFilter('all');
              setSearchQuery('');
            }}
          />
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
              {sorted.map((camp) => (
                <ProgramGlassCard
                  key={camp.campaignId}
                  campaign={camp}
                  existingApplication={myApplications[camp.campaignId]}
                  isApprovedCreator={isApprovedCreator}
                  onApply={handleQuickApplyClick}
                  onViewBrief={onSelectCampaign}
                  onOpenDashboard={onGoDashboard}
                />
              ))}
            </div>

            {hasMore && (
              <div className="flex justify-center pt-4">
                <Button variant="secondary" onClick={() => void loadCampaigns(false)}>
                  Load More Programs
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Quick Apply Modal for Approved Creators */}
      {applyingCampaign && isApprovedCreator && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="programs-quick-apply-title"
        >
          <form
            onSubmit={handleSubmitQuickApply}
            className="w-full max-w-lg rounded-xl bg-[#0B0B10] border border-white/[0.12] p-6 space-y-5 shadow-2xl"
          >
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-amber-300">
                {applyingCampaign.projectName} ·{' '}
                {applyingCampaign.rewardPool.toLocaleString()}{' '}
                {applyingCampaign.currency} Prize Pool
              </p>
              <h3
                id="programs-quick-apply-title"
                className="font-display text-xl font-semibold text-white"
              >
                Apply to {applyingCampaign.title}
              </h3>
              <p className="text-xs text-zinc-400">
                Applying as verified creator @{creatorProfile?.username}. One
                application per creator per program.
              </p>
            </div>

            <FormField
              label="Content Angle or Proposal (optional)"
              htmlFor="programs-apply-pitch"
              hint="Briefly share your proposed thread, video, or distribution plan."
            >
              <textarea
                id="programs-apply-pitch"
                rows={4}
                maxLength={1000}
                value={quickApplyMsg}
                onChange={(e) => setQuickApplyMsg(e.target.value)}
                placeholder="Outline your planned format, target angles, and prior ecosystem coverage..."
                className={inputBaseClass}
              />
            </FormField>

            <div className="flex items-center justify-end gap-3 pt-1">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setApplyingCampaign(null)}
                disabled={quickApplyBusy}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={quickApplyBusy}>
                {quickApplyBusy ? 'Submitting...' : 'Submit Application'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

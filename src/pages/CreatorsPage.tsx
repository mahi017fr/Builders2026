import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, ExternalLink, Search } from 'lucide-react';
import { QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { CreatorProfile, Submission } from '../types/builders';
import {
  fetchApprovedSubmissionsForCampaignOrCreator,
  fetchCreatorProfileByUsername,
  fetchPublicProfiles,
} from '../services/firestoreService';
import { SAMPLE_CREATORS } from '../lib/demoData';
import { formatNumberCompact } from '../lib/validation';
import {
  Button,
  EmptyState,
  inputBaseClass,
  LoadingRows,
  ResilientImage,
} from '../components/ui/Primitives';

interface CreatorsPageProps {
  selectedCreator: CreatorProfile | null;
  onSelectCreator: (profile: CreatorProfile | null) => void;
}

export function CreatorsPage({
  selectedCreator,
  onSelectCreator,
}: CreatorsPageProps) {
  const [creators, setCreators] = useState<CreatorProfile[]>([]);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'creatorScore' | 'verifiedViews'>('creatorScore');
  const [lastDoc, setLastDoc] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isSample, setIsSample] = useState(false);

  const [verifiedSubs, setVerifiedSubs] = useState<Submission[]>([]);

  const loadCreators = async (reset = true) => {
    if (reset) setLoading(true);
    try {
      const res = await fetchPublicProfiles({
        pageSize: 18,
        sortBy,
        cursor: reset ? null : lastDoc,
      });
      if (reset && res.items.length === 0) {
        setCreators(SAMPLE_CREATORS);
        setIsSample(true);
        setHasMore(false);
      } else {
        setIsSample(false);
        setCreators((prev) => (reset ? res.items : [...prev, ...res.items]));
        setLastDoc(res.lastDoc);
        setHasMore(res.hasMore);
      }
    } catch {
      if (reset) {
        setCreators(SAMPLE_CREATORS);
        setIsSample(true);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCreators(true);
  }, [sortBy]);

  // Deep link: on a fresh load of /creators/{username} the app shell
  // cannot resolve a real (non-sample) creator synchronously, so the
  // route lands on the directory with no creator selected. Resolve it
  // here by fetching the profile by username and selecting it. A
  // username that does not match a public profile simply stays on the
  // directory (correct fallback).
  useEffect(() => {
    if (selectedCreator) return;
    const segments = window.location.pathname.split('/').filter(Boolean);
    if (segments[0] !== 'creators' || !segments[1]) return;
    const username = decodeURIComponent(segments[1]);
    let cancelled = false;
    fetchCreatorProfileByUsername(username)
      .then((profile) => {
        if (!cancelled && profile) onSelectCreator(profile);
      })
      .catch(() => {
        // Stay on the directory on any fetch failure.
      });
    return () => {
      cancelled = true;
    };
    // Run once on mount (the deep link only matters on a fresh load).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedCreator) return;
    fetchApprovedSubmissionsForCampaignOrCreator({
      creatorUid: selectedCreator.uid,
    })
      .then(setVerifiedSubs)
      .catch(() => setVerifiedSubs([]));
  }, [selectedCreator]);

  if (selectedCreator) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <button
          type="button"
          onClick={() => onSelectCreator(null)}
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Creator Directory</span>
        </button>

        <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-6">
            <div className="w-20 h-20 rounded-full p-0.5 bg-gradient-to-br from-amber-300 to-amber-500 shrink-0">
              <ResilientImage
                src={selectedCreator.avatarUrl}
                alt={selectedCreator.displayName}
                className="w-full h-full rounded-full object-cover border-2 border-[#0D0D11]"
                fallbackTitle={selectedCreator.displayName[0]}
              />
            </div>
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex items-center gap-2">
                <h1 className="font-display text-2xl font-bold text-white truncate">
                  {selectedCreator.displayName}
                </h1>
                <CheckCircle2
                  className="w-5 h-5 text-amber-400 shrink-0"
                  aria-label="Verified AkatsukiLabs Creator"
                />
              </div>
              <p className="text-sm text-zinc-400">
                @{selectedCreator.username}
                {selectedCreator.showCountry && selectedCreator.country
                  ? ` · ${selectedCreator.country}`
                  : ''}
                {selectedCreator.specialty ? ` · ${selectedCreator.specialty}` : ''}
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                <a
                  href={selectedCreator.xUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300"
                >
                  <span>X Profile</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                {selectedCreator.youtubeUrl && (
                  <a
                    href={selectedCreator.youtubeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300"
                  >
                    <span>YouTube</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {selectedCreator.portfolioUrl && (
                  <a
                    href={selectedCreator.portfolioUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300"
                  >
                    <span>Portfolio</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </div>

          <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
            {selectedCreator.bio}
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 border-t border-white/[0.08]">
            <div>
              <p className="text-xs text-zinc-500">Creator Score</p>
              <p className="font-mono text-xl font-semibold text-amber-400 mt-1 tabular-nums">
                {selectedCreator.creatorScore.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Verified Views</p>
              <p className="font-mono text-xl font-semibold text-white mt-1 tabular-nums">
                {formatNumberCompact(selectedCreator.verifiedViews)}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Verified Engagement</p>
              <p className="font-mono text-xl font-semibold text-white mt-1 tabular-nums">
                {formatNumberCompact(selectedCreator.verifiedEngagement)}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Completed Campaigns</p>
              <p className="font-mono text-xl font-semibold text-white mt-1 tabular-nums">
                {selectedCreator.completedCampaigns}
              </p>
            </div>
          </div>

          {typeof selectedCreator.reviewedAudienceSize === 'number' && (
            <p className="text-xs text-zinc-500 pt-2">
              Reviewed combined audience reach:{' '}
              <span className="font-mono text-zinc-300 tabular-nums">
                {selectedCreator.reviewedAudienceSize.toLocaleString()}
              </span>{' '}
              (verified during creator onboarding review)
            </p>
          )}
        </div>

        <div className="space-y-4">
          <h2 className="font-display text-lg font-semibold text-white">
            Verified Campaign Deliverables
          </h2>
          {verifiedSubs.length === 0 ? (
            <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 text-sm text-zinc-400">
              No approved campaign deliverables recorded yet for this creator.
            </div>
          ) : (
            <div className="rounded-xl bg-[#111115] border border-white/[0.08] divide-y divide-white/[0.06]">
              {verifiedSubs.map((sub) => (
                <div
                  key={sub.submissionId}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {sub.campaignTitle}
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {sub.platform} ·{' '}
                      <a
                        href={sub.postUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-amber-400 hover:underline"
                      >
                        View published post
                      </a>
                    </p>
                  </div>
                  <div className="flex items-center gap-5 text-xs font-mono tabular-nums text-zinc-300 shrink-0">
                    <span>{formatNumberCompact(sub.verifiedViews)} views</span>
                    <span>{formatNumberCompact(sub.verifiedEngagement)} eng.</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const filtered = creators.filter((c) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      c.displayName.toLowerCase().includes(q) ||
      c.username.toLowerCase().includes(q) ||
      (c.specialty || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="space-y-1.5">
        <h1 className="font-display text-3xl font-bold text-white tracking-tight">
          Verified Creators
        </h1>
        <p className="text-sm text-zinc-400 max-w-2xl">
          Approved Web3 researchers, educators, and video producers vetted by the AkatsukiLabs
          review team.
        </p>
        {isSample && (
          <p className="text-xs text-amber-400">
            Sample creator profiles displayed until live profiles are approved in Firestore.
          </p>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, @handle, or specialty..."
            aria-label="Search creators"
            className={`${inputBaseClass} pl-9 sm:w-80`}
          />
        </div>
        <select
          value={sortBy}
          onChange={(e) =>
            setSortBy(e.target.value as 'creatorScore' | 'verifiedViews')
          }
          aria-label="Sort creators"
          className={`${inputBaseClass} sm:w-48`}
        >
          <option value="creatorScore">Sort by Creator Score</option>
          <option value="verifiedViews">Sort by Verified Views</option>
        </select>
      </div>

      {loading ? (
        <LoadingRows count={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No creators found"
          description="Try a different search query or reset filters."
          actionLabel="Clear Search"
          onAction={() => setSearch('')}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((creator) => (
              <button
                key={creator.uid}
                type="button"
                onClick={() => onSelectCreator(creator)}
                className="text-left rounded-xl bg-[#111115] border border-white/[0.08] p-5 flex flex-col justify-between space-y-5 hover:border-white/20 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-full p-0.5 bg-gradient-to-br from-amber-300 to-amber-500 shrink-0">
                      <ResilientImage
                        src={creator.avatarUrl}
                        alt={creator.displayName}
                        className="w-full h-full rounded-full object-cover border border-[#0D0D11]"
                        fallbackTitle={creator.displayName[0]}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h2 className="font-display text-base font-semibold text-white truncate">
                          {creator.displayName}
                        </h2>
                        <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                      </div>
                      <p className="text-xs text-zinc-400 truncate">
                        @{creator.username}
                        {creator.specialty ? ` · ${creator.specialty}` : ''}
                      </p>
                    </div>
                  </div>
                  <p className="text-sm text-zinc-400 line-clamp-2 leading-relaxed">
                    {creator.bio}
                  </p>
                </div>

                <div className="pt-3 border-t border-white/[0.06] grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <p className="text-zinc-500">Score</p>
                    <p className="font-mono font-semibold text-amber-400 mt-0.5 tabular-nums">
                      {creator.creatorScore.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-zinc-500">Views</p>
                    <p className="font-mono font-semibold text-zinc-200 mt-0.5 tabular-nums">
                      {formatNumberCompact(creator.verifiedViews)}
                    </p>
                  </div>
                  <div>
                    <p className="text-zinc-500">Campaigns</p>
                    <p className="font-mono font-semibold text-zinc-200 mt-0.5 tabular-nums">
                      {creator.completedCampaigns}
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-4">
              <Button variant="secondary" onClick={() => void loadCreators(false)}>
                Load More Creators
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

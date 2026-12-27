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
import { formatAccountAge, formatNumberCompact, formatRelativeTime } from '../lib/validation';
import {
  followerGrowth,
  getCreator,
  getCreators,
  getCreatorSnapshots,
  type CreatorDoc,
  type CreatorSnapshot,
  type FollowerGrowth,
} from '../lib/creatorData';
import {
  Button,
  EmptyState,
  inputBaseClass,
  LoadingRows,
  ResilientImage,
} from '../components/ui/Primitives';

/**
 * One creator chip in the scrolling rows: square avatar, @handle, and
 * the real follower / following counts from the tracked X data
 * ("—" when a count is not known yet — never an invented number).
 */
function CreatorChip({
  creator,
  doc,
  onSelect,
  tabIndex,
}: {
  creator: CreatorProfile;
  doc?: CreatorDoc;
  onSelect: (c: CreatorProfile) => void;
  tabIndex?: number;
}) {
  const followers = doc?.profile.followers ?? null;
  const following = doc?.profile.following ?? null;
  return (
    <button
      type="button"
      tabIndex={tabIndex}
      onClick={() => onSelect(creator)}
      className="shrink-0 mr-3 sm:mr-4 flex items-center gap-3 sm:gap-3.5 rounded-2xl bg-[#111115] border border-white/[0.08] px-3.5 py-3 sm:px-4 sm:py-3.5 text-left hover:border-amber-400/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
      aria-label={`${creator.displayName} (@${creator.username}) — view profile`}
    >
      <ResilientImage
        src={doc?.profile.avatarUrl || creator.avatarUrl}
        alt={creator.displayName}
        className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl object-cover shrink-0"
        fallbackTitle={creator.displayName[0]}
      />
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 font-display text-sm sm:text-[15px] font-bold text-white whitespace-nowrap">
          @{creator.username}
          {doc?.profile.verified === true && (
            <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" aria-label="Verified on X" />
          )}
        </span>
        <span className="block text-xs sm:text-[13px] text-zinc-400 whitespace-nowrap tabular-nums mt-0.5">
          {followers != null ? followers.toLocaleString() : '—'} followers
        </span>
        <span className="block text-xs sm:text-[13px] text-zinc-500 whitespace-nowrap tabular-nums">
          {following != null ? following.toLocaleString() : '—'} following
        </span>
      </span>
    </button>
  );
}

/**
 * One scrolling row of creator chips. The track holds two identical
 * halves and translates by exactly -50% (the .marquee-track classes in
 * index.css), so the loop is seamless; the top row travels one way,
 * the bottom row the other. Pauses on hover.
 */
function CreatorChipRow({
  creators,
  creatorDocs,
  reverse,
  onSelect,
}: {
  creators: CreatorProfile[];
  creatorDocs: Record<string, CreatorDoc>;
  reverse: boolean;
  onSelect: (c: CreatorProfile) => void;
}) {
  if (creators.length === 0) return null;
  const reps = Math.max(1, Math.ceil(8 / creators.length));
  const half: CreatorProfile[] = [];
  for (let i = 0; i < reps; i++) half.push(...creators);
  const track = [...half, ...half];
  return (
    <div className="marquee-row overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_6%,black_94%,transparent)]">
      <div
        className={`flex w-max py-1 ${reverse ? 'marquee-track-reverse' : 'marquee-track'}`}
        style={{ animationDuration: `${Math.max(24, half.length * 5)}s` }}
      >
        {track.map((creator, i) => (
          <CreatorChip
            key={`${creator.uid}-${i}`}
            creator={creator}
            doc={creatorDocs[(creator.username || '').toLowerCase()]}
            onSelect={onSelect}
            tabIndex={i >= half.length ? -1 : undefined}
          />
        ))}
      </div>
    </div>
  );
}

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
  const [sortBy, setSortBy] = useState<'followers' | 'posts'>('followers');
  // Profile-level X data from the creators collection, keyed by handle.
  const [creatorDocs, setCreatorDocs] = useState<Record<string, CreatorDoc>>({});
  // Selected creator's doc + snapshots (detail view only).
  const [detailDoc, setDetailDoc] = useState<CreatorDoc | null>(null);
  const [detailSnaps, setDetailSnaps] = useState<CreatorSnapshot[]>([]);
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

  // Profile-level X data for every creator (followers, following,
  // posts). Missing creators simply show "—" on their cards.
  useEffect(() => {
    let mounted = true;
    getCreators().then((docs) => {
      if (!mounted) return;
      const map: Record<string, CreatorDoc> = {};
      for (const d of docs) map[d.xHandle.toLowerCase()] = d;
      setCreatorDocs(map);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Detail view: the selected creator's doc + daily snapshots (for the
  // 7d/30d follower growth). Growth is null until enough history exists.
  useEffect(() => {
    if (!selectedCreator) {
      setDetailDoc(null);
      setDetailSnaps([]);
      return;
    }
    let mounted = true;
    (async () => {
      const [doc, snaps] = await Promise.all([
        getCreator(selectedCreator.uid),
        getCreatorSnapshots(selectedCreator.uid, 32),
      ]);
      if (!mounted) return;
      setDetailDoc(doc);
      setDetailSnaps(snaps);
    })();
    return () => {
      mounted = false;
    };
  }, [selectedCreator?.uid]);

  useEffect(() => {
    if (!selectedCreator) return;
    fetchApprovedSubmissionsForCampaignOrCreator({
      creatorUid: selectedCreator.uid,
    })
      .then(setVerifiedSubs)
      .catch(() => setVerifiedSubs([]));
  }, [selectedCreator]);

  const docFor = (c: CreatorProfile): CreatorDoc | undefined =>
    creatorDocs[(c.username || '').toLowerCase()];

  // 7-day growth uses only the last ~9 days of snapshots: followerGrowth
  // takes the OLDEST snapshot at least `days` old, so the full 32-day
  // list would measure ~31 days of growth, not 7.
  const growth7d: FollowerGrowth | null = followerGrowth(detailSnaps.slice(0, 9), 7);
  const growth30d: FollowerGrowth | null = followerGrowth(detailSnaps, 30);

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
            {detailDoc?.profile.bio || selectedCreator.bio}
          </p>
          {(detailDoc?.profile.location || detailDoc?.profile.website) && (
            <p className="text-xs text-zinc-400">
              {detailDoc.profile.location}
              {detailDoc.profile.location && detailDoc.profile.website ? ' · ' : ''}
              {detailDoc.profile.website && (
                <a
                  href={
                    detailDoc.profile.website.startsWith('http')
                      ? detailDoc.profile.website
                      : `https://${detailDoc.profile.website}`
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-400 hover:underline"
                >
                  {detailDoc.profile.website}
                </a>
              )}
            </p>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 border-t border-white/[0.08]">
            <div>
              <p className="text-xs text-zinc-500">Followers</p>
              <p className="font-mono text-xl font-semibold text-white mt-1 tabular-nums">
                {detailDoc?.profile.followers != null
                  ? formatNumberCompact(detailDoc.profile.followers)
                  : '—'}
              </p>
              <p className="text-[11px] text-zinc-500 mt-1">
                {growth7d != null
                  ? `${growth7d.absolute >= 0 ? '+' : ''}${formatNumberCompact(growth7d.absolute)} in 7d`
                  : '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Following</p>
              <p className="font-mono text-xl font-semibold text-white mt-1 tabular-nums">
                {detailDoc?.profile.following != null
                  ? formatNumberCompact(detailDoc.profile.following)
                  : '—'}
              </p>
              <p className="text-[11px] text-zinc-500 mt-1">
                {growth30d != null
                  ? `${growth30d.absolute >= 0 ? '+' : ''}${formatNumberCompact(growth30d.absolute)} in 30d`
                  : '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Total Posts</p>
              <p className="font-mono text-xl font-semibold text-white mt-1 tabular-nums">
                {detailDoc?.profile.postsCount != null
                  ? formatNumberCompact(detailDoc.profile.postsCount)
                  : '—'}
              </p>
              <p className="text-[11px] text-zinc-500 mt-1">
                {detailDoc?.lastGoodAt
                  ? `Updated ${formatRelativeTime(detailDoc.lastGoodAt) ?? '—'}`
                  : '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Account</p>
              <p className="font-mono text-xl font-semibold text-amber-400 mt-1 tabular-nums">
                {detailDoc?.profile.verified === true
                  ? 'Verified on X'
                  : detailDoc?.profile.verified === false
                    ? 'Not verified'
                    : '—'}
              </p>
              <p className="text-[11px] text-zinc-500 mt-1">
                {detailDoc?.profile.joinedAt
                  ? `On X ${formatAccountAge(detailDoc.profile.joinedAt) ?? ''}`
                  : '—'}
              </p>
            </div>
          </div>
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

  const filtered = creators
    .filter((c) => {
      const q = search.trim().toLowerCase();
      return (
        !q ||
        c.displayName.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q) ||
        (c.specialty || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const da = docFor(a);
      const db = docFor(b);
      if (sortBy === 'posts') {
        return (db?.profile.postsCount ?? -1) - (da?.profile.postsCount ?? -1);
      }
      return (db?.profile.followers ?? -1) - (da?.profile.followers ?? -1);
    });

  // Real headline numbers from the loaded creators + tracked X data.
  const verifiedOnX = creators.filter(
    (c) => docFor(c)?.profile.verified === true
  ).length;
  const combinedFollowers = creators.reduce(
    (sum, c) => sum + (docFor(c)?.profile.followers ?? 0),
    0
  );
  const byFollowers = [...creators].sort(
    (a, b) =>
      (docFor(b)?.profile.followers ?? -1) -
      (docFor(a)?.profile.followers ?? -1)
  );
  const marqueeTop = byFollowers.filter((_, i) => i % 2 === 0);
  const marqueeBottom = byFollowers.filter((_, i) => i % 2 === 1);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8 sm:space-y-10">
      <div className="text-center space-y-3 sm:space-y-4">
        <h1 className="font-display text-[34px] leading-[1.12] sm:text-5xl lg:text-6xl font-bold text-white tracking-tight">
          Verified creators, ready to launch
        </h1>
        <p className="text-[15px] sm:text-lg text-zinc-400 max-w-2xl mx-auto leading-relaxed px-1 sm:px-0">
          Hand-reviewed by AkatsukiLabs and measured with real X
          engagement data — pick your creators and start your campaign
          without the screening work.
        </p>
        {isSample && (
          <p className="text-xs text-amber-400">
            Sample creator profiles displayed until live profiles are approved in Firestore.
          </p>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-4 max-w-3xl mx-auto text-center">
        <div>
          <p className="font-display text-[26px] sm:text-5xl font-extrabold text-white tabular-nums">
            {loading ? '—' : `${creators.length}${hasMore ? '+' : ''}`}
          </p>
          <p className="text-[10px] leading-snug sm:text-xs font-semibold tracking-[0.12em] sm:tracking-[0.14em] text-zinc-500 mt-1.5 sm:mt-2">
            VETTED CREATORS
          </p>
        </div>
        <div>
          <p className="font-display text-[26px] sm:text-5xl font-extrabold text-white tabular-nums">
            {loading ? '—' : verifiedOnX}
          </p>
          <p className="text-[10px] leading-snug sm:text-xs font-semibold tracking-[0.12em] sm:tracking-[0.14em] text-zinc-500 mt-1.5 sm:mt-2">
            VERIFIED ON X
          </p>
        </div>
        <div>
          <p className="font-display text-[26px] sm:text-5xl font-extrabold text-white tabular-nums">
            {loading || combinedFollowers === 0
              ? '—'
              : formatNumberCompact(combinedFollowers)}
          </p>
          <p className="text-[10px] leading-snug sm:text-xs font-semibold tracking-[0.12em] sm:tracking-[0.14em] text-zinc-500 mt-1.5 sm:mt-2">
            COMBINED FOLLOWERS
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 sm:gap-3 max-w-2xl mx-auto">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, @handle, or specialty..."
            aria-label="Search creators"
            className={`${inputBaseClass} pl-11 rounded-full! w-full`}
          />
        </div>
        <select
          value={sortBy}
          onChange={(e) =>
            setSortBy(e.target.value as 'followers' | 'posts')
          }
          aria-label="Sort creators"
          className={`${inputBaseClass} rounded-full! sm:w-48`}
        >
          <option value="followers">Sort by Followers</option>
          <option value="posts">Sort by Total Posts</option>
        </select>
      </div>

      {!loading && !search.trim() && creators.length > 0 && (
        <div className="relative left-1/2 w-screen -translate-x-1/2 space-y-3 sm:space-y-4">
          <CreatorChipRow
            creators={marqueeTop}
            creatorDocs={creatorDocs}
            reverse={false}
            onSelect={onSelectCreator}
          />
          <CreatorChipRow
            creators={marqueeBottom.length > 0 ? marqueeBottom : marqueeTop}
            creatorDocs={creatorDocs}
            reverse
            onSelect={onSelectCreator}
          />
        </div>
      )}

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
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {filtered.map((creator) => (
              <button
                key={creator.uid}
                type="button"
                onClick={() => onSelectCreator(creator)}
                className="text-left rounded-xl bg-[#111115] border border-white/[0.08] p-4 sm:p-5 flex flex-col justify-between space-y-4 sm:space-y-5 hover:border-white/20 transition-colors"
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
                    <p className="text-zinc-500">Followers</p>
                    <p className="font-mono font-semibold text-amber-400 mt-0.5 tabular-nums">
                      {docFor(creator)?.profile.followers != null
                        ? formatNumberCompact(docFor(creator)!.profile.followers as number)
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-zinc-500">Following</p>
                    <p className="font-mono font-semibold text-zinc-200 mt-0.5 tabular-nums">
                      {docFor(creator)?.profile.following != null
                        ? formatNumberCompact(docFor(creator)!.profile.following as number)
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-zinc-500">Posts</p>
                    <p className="font-mono font-semibold text-zinc-200 mt-0.5 tabular-nums">
                      {docFor(creator)?.profile.postsCount != null
                        ? formatNumberCompact(docFor(creator)!.profile.postsCount as number)
                        : '—'}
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

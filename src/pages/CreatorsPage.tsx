import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { CreatorProfile, Submission } from '../types/builders';
import {
  fetchApprovedSubmissionsForCampaignOrCreator,
  fetchCreatorProfileByUsername,
  fetchPublicProfiles,
} from '../services/firestoreService';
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
import { inputBaseClass, ResilientImage } from '../components/ui/Primitives';
import {
  CreatorBubbles,
  type BubbleCreator,
} from '../components/creators/CreatorBubbles';
import { useTheme } from '../context/ThemeContext';
import { FullPageLoader } from '../components/ui/FullPageLoader';

/** High-resolution X avatar: strip the size suffix ("_normal" etc.). */
function fullSizeAvatar(url: string | undefined): string {
  if (!url) return '';
  return url.replace(/_(normal|bigger|mini|400x400)(\.[a-z]+)(\?.*)?$/i, '$2$3');
}

/**
 * A stored picture that is not the creator's real X photo: empty, a
 * Google photo, or an unavatar.io placeholder (which renders as a
 * letter). These get refetched server-side by X username.
 */
function isPlaceholderAvatar(url: string | undefined): boolean {
  return (
    !url ||
    url.includes('googleusercontent.com') ||
    url.includes('unavatar.io')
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
  const [categories, setCategories] = useState<string[]>([]);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [followerRange, setFollowerRange] = useState<[number, number] | null>(
    null
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Bubble click opens this creator card (like the reference box);
  // "View full profile" inside it goes to the detail page.
  const [cardCreator, setCardCreator] = useState<CreatorProfile | null>(null);
  const { theme } = useTheme();
  // Profile-level X data from the creators collection, keyed by handle.
  const [creatorDocs, setCreatorDocs] = useState<Record<string, CreatorDoc>>({});
  // Selected creator's doc + snapshots (detail view only).
  const [detailDoc, setDetailDoc] = useState<CreatorDoc | null>(null);
  const [detailSnaps, setDetailSnaps] = useState<CreatorSnapshot[]>([]);
  const [lastDoc, setLastDoc] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isSample, setIsSample] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [docsLoaded, setDocsLoaded] = useState(false);
  // X pictures fetched server-side for creators whose stored picture
  // is missing/placeholder, keyed by handle.
  const [resolvedAvatars, setResolvedAvatars] = useState<
    Record<string, string>
  >({});
  // Live X counts fetched on page load so follower changes show
  // here without waiting for the daily sync.
  const [liveStats, setLiveStats] = useState<
    Record<string, { followers: number | null; following: number | null; postsCount: number | null; joinedAt: string | null; verified: boolean | null }>
  >({});
  const [avatarsSettled, setAvatarsSettled] = useState(false);
  const [loaderLeaving, setLoaderLeaving] = useState(false);
  const [loaderGone, setLoaderGone] = useState(false);

  const [verifiedSubs, setVerifiedSubs] = useState<Submission[]>([]);

  const loadCreators = async (reset = true) => {
    if (reset) {
      setLoading(true);
      setLoadError(false);
    }
    try {
      const res = await fetchPublicProfiles({
        pageSize: 200,
        cursor: reset ? null : lastDoc,
      });
      if (reset && res.items.length === 0) {
        // No sample creators in production: show the empty state.
        setCreators([]);
        setIsSample(false);
        setHasMore(false);
      } else {
        setIsSample(false);
        setCreators((prev) => (reset ? res.items : [...prev, ...res.items]));
        setLastDoc(res.lastDoc);
        setHasMore(res.hasMore);
      }
    } catch {
      if (reset) setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCreators(true);
  }, []);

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
      setDocsLoaded(true);
      const map: Record<string, CreatorDoc> = {};
      for (const d of docs) {
        map[d.xHandle.toLowerCase()] = d;
        if (d.uid) map[`uid:${d.uid}`] = d;
      }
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
    creatorDocs[`uid:${c.uid}`] ||
    creatorDocs[(c.username || '').toLowerCase()];

  /**
   * X identity, always from X itself — never the name/username typed
   * at account creation, and unchanged if the user edits those.
   */
  const xNameFor = (c: CreatorProfile): string =>
    docFor(c)?.profile.displayName || c.displayName;
  const xHandleFor = (c: CreatorProfile): string =>
    docFor(c)?.xHandle ||
    (c.username || '').trim().replace(/^@/, '');

  /** The creator's current X picture, high-resolution. */
  const avatarFor = (c: CreatorProfile): string => {
    const handle = (c.username || '').trim().replace(/^@/, '').toLowerCase();
    const docAvatar = docFor(c)?.profile.avatarUrl;
    if (!isPlaceholderAvatar(docAvatar)) return fullSizeAvatar(docAvatar);
    if (resolvedAvatars[handle]) return resolvedAvatars[handle];
    return '';
  };

  // Fill in missing X pictures server-side by username (same Fx/Vx
  // mirrors as the sync; CDN-cached). Runs for existing creators with
  // a missing/placeholder picture and for newly approved creators
  // whose sync has not stored one yet.
  useEffect(() => {
    if (loading || !docsLoaded || isSample) return;
    const missing = creators.filter((c) => {
      const handle = xHandleFor(c).toLowerCase();
      return handle && !liveStats[handle];
    });
    if (missing.length === 0) {
      setAvatarsSettled(true);
      return;
    }
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(
        missing.map(async (c) => {
          const handle = xHandleFor(c).toLowerCase();
          try {
            const res = await fetch(
              `/api/x-avatar?handle=${encodeURIComponent(handle)}`
            );
            const data = await res.json().catch(() => null);
            return [
              handle,
              data?.avatarUrl || '',
              {
                followers: data?.followers ?? null,
                following: data?.following ?? null,
                postsCount: data?.postsCount ?? null,
                joinedAt: data?.joinedAt ?? null,
                verified: typeof data?.verified === 'boolean' ? data.verified : null,
              },
            ] as const;
          } catch {
            return [handle, '', null] as const;
          }
        })
      );
      if (cancelled) return;
      setResolvedAvatars((prev) => {
        const next = { ...prev };
        for (const [handle, url] of entries) if (url) next[handle] = url;
        return next;
      });
      setLiveStats((prev) => {
        const next = { ...prev };
        for (const [handle, , stats] of entries) {
          if (stats && stats.followers != null) next[handle] = stats;
        }
        return next;
      });
      setAvatarsSettled(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, docsLoaded, creators, creatorDocs, isSample]);

  // Hold the Akatsuki loader until data is in and avatar images are
  // preloaded (5s cap so one slow/broken image never blocks the page),
  // then fade into the bubbles.
  const dataReady =
    !loading && docsLoaded && (isSample || avatarsSettled) && !loadError;
  useEffect(() => {
    if (!dataReady || loaderGone) return;
    let cancelled = false;
    const urls = creators.map((c) => avatarFor(c)).filter(Boolean);
    const preload = Promise.all(
      urls.map(
        (url) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => resolve();
            img.onerror = () => resolve();
            img.src = url;
          })
      )
    );
    const timeout = new Promise<void>((resolve) =>
      window.setTimeout(resolve, 5000)
    );
    Promise.race([preload, timeout]).then(() => {
      if (cancelled) return;
      setLoaderLeaving(true);
      window.setTimeout(() => {
        if (!cancelled) setLoaderGone(true);
      }, 550);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataReady]);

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

  // ---- Filters ----
  const followersOf = (c: CreatorProfile) =>
    liveStats[xHandleFor(c).toLowerCase()]?.followers ??
    docFor(c)?.profile.followers ??
    null;
  const maxFollowers = Math.max(
    1000,
    ...creators.map((c) => followersOf(c) ?? 0)
  );
  const range: [number, number] = followerRange ?? [0, maxFollowers];
  const allCategories = [
    ...new Set(
      creators
        .map((c) => (c.specialty || '').trim())
        // Only short specialty labels become category chips — a
        // bio-length specialty text is not a category.
        .filter((v) => v && v.length <= 40)
    ),
  ].sort();

  const matches = (c: CreatorProfile) => {
    const q = search.trim().toLowerCase();
    if (
      q &&
      !c.displayName.toLowerCase().includes(q) &&
      !c.username.toLowerCase().includes(q)
    ) {
      return false;
    }
    const f = followersOf(c);
    if (f != null && (f < range[0] || f > range[1])) return false;
    if (f == null && range[0] > 0) return false;
    if (
      categories.length > 0 &&
      !categories.includes((c.specialty || '').trim())
    ) {
      return false;
    }
    if (
      verifiedOnly &&
      (liveStats[xHandleFor(c).toLowerCase()]?.verified ??
        docFor(c)?.profile.verified) !== true
    )
      return false;
    return true;
  };

  const bubbleItems: BubbleCreator[] = [...creators]
    .sort((a, b) => (followersOf(b) ?? -1) - (followersOf(a) ?? -1))
    .map((c) => ({
      creator: c,
      followers: followersOf(c),
      verified:
        liveStats[xHandleFor(c).toLowerCase()]?.verified ??
        docFor(c)?.profile.verified === true,
      avatarUrl: avatarFor(c),
      displayName: xNameFor(c),
      handle: xHandleFor(c),
      match: matches(c),
    }));
  const matchCount = bubbleItems.filter((i) => i.match).length;
  const activeFilterCount =
    categories.length +
    (verifiedOnly ? 1 : 0) +
    (followerRange ? 1 : 0) +
    (search.trim() ? 1 : 0);

  const resetFilters = () => {
    setSearch('');
    setCategories([]);
    setVerifiedOnly(false);
    setFollowerRange(null);
  };

  const setRange = (next: [number, number]) => {
    const lo = Math.max(0, Math.min(next[0], next[1]));
    const hi = Math.min(maxFollowers, Math.max(next[0], next[1]));
    setFollowerRange(lo === 0 && hi === maxFollowers ? null : [lo, hi]);
  };

  const filterPanel = (
    <div className="space-y-7">
      <div>
        <h1 className="font-display text-2xl font-bold text-white tracking-tight">
          Verified Creators
        </h1>
        <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed">
          Every bubble is an approved creator, sized by followers. Click
          one to open their profile.
        </p>
        {isSample && (
          <p className="text-xs text-amber-400 mt-2">
            Sample creator profiles displayed until live profiles are
            approved in Firestore.
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="creator-search"
          className="text-xs font-semibold tracking-wide text-zinc-300"
        >
          Search
        </label>
        <div className="relative mt-2">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            id="creator-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name or @username"
            className={`${inputBaseClass} pl-10 rounded-full!`}
          />
        </div>
      </div>

      <div>
        <p className="text-xs font-semibold tracking-wide text-zinc-300">
          Follower range
        </p>
        <div className="relative mt-4 h-6">
          <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/10" />
          <div
            className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full"
            style={{
              backgroundColor: theme === 'dark' ? '#ffffff' : '#f5b82e',
              left: `${(range[0] / maxFollowers) * 100}%`,
              right: `${100 - (range[1] / maxFollowers) * 100}%`,
            }}
          />
          <input
            type="range"
            min={0}
            max={maxFollowers}
            step={100}
            value={range[0]}
            onChange={(e) => setRange([Number(e.target.value), range[1]])}
            aria-label="Minimum followers"
            className="bubble-range absolute inset-0 w-full"
          />
          <input
            type="range"
            min={0}
            max={maxFollowers}
            step={100}
            value={range[1]}
            onChange={(e) => setRange([range[0], Number(e.target.value)])}
            aria-label="Maximum followers"
            className="bubble-range absolute inset-0 w-full"
          />
        </div>
        <div className="mt-2 flex items-center gap-2">
          <input
            type="number"
            min={0}
            max={maxFollowers}
            value={range[0]}
            onChange={(e) => setRange([Number(e.target.value) || 0, range[1]])}
            aria-label="Minimum followers value"
            className={`${inputBaseClass} rounded-full! text-center tabular-nums`}
          />
          <span className="text-zinc-500 text-sm">–</span>
          <input
            type="number"
            min={0}
            max={maxFollowers}
            value={range[1]}
            onChange={(e) =>
              setRange([range[0], Number(e.target.value) || 0])
            }
            aria-label="Maximum followers value"
            className={`${inputBaseClass} rounded-full! text-center tabular-nums`}
          />
        </div>
      </div>

      {allCategories.length > 0 && (
        <div>
          <p className="text-xs font-semibold tracking-wide text-zinc-300">
            Category
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {allCategories.map((cat) => {
              const active = categories.includes(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setCategories((prev) =>
                      active
                        ? prev.filter((x) => x !== cat)
                        : [...prev, cat]
                    )
                  }
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-amber-400 bg-amber-400 text-[#1a1200]'
                      : 'border-white/15 text-zinc-300 hover:border-amber-400/60 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-zinc-300">Verified on X</span>
        <button
          type="button"
          role="switch"
          aria-checked={verifiedOnly}
          aria-label="Verified on X only"
          onClick={() => setVerifiedOnly((v) => !v)}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
            verifiedOnly ? 'bg-amber-400' : 'bg-white/15'
          }`}
        >
          <span
            className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
              verifiedOnly ? 'left-6' : 'left-1'
            }`}
          />
        </button>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-white/[0.08] pt-5">
        <p className="text-sm text-zinc-400 tabular-nums" aria-live="polite">
          {loading
            ? 'Loading creators…'
            : `${matchCount} of ${creators.length} creators`}
        </p>
        <button
          type="button"
          onClick={resetFilters}
          disabled={activeFilterCount === 0}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-400 hover:text-amber-300 disabled:opacity-40 disabled:hover:text-amber-400 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset filters
        </button>
      </div>
    </div>
  );

  if (loadError) {
    return (
      <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="font-display text-xl font-bold text-white">
          Could not load creators
        </p>
        <p className="text-sm text-zinc-400 max-w-xs">
          Something went wrong fetching creator data. Check your
          connection and try again.
        </p>
        <button
          type="button"
          onClick={() => void loadCreators(true)}
          className="mt-1 rounded-full bg-amber-400 px-5 py-2.5 text-sm font-bold text-[#1a1200] hover:opacity-90"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-stretch">
      {!loaderGone && <FullPageLoader leaving={loaderLeaving} />}
      {/* Desktop filter sidebar */}
      <aside className="hidden lg:block w-[280px] shrink-0 border-r border-white/[0.08] px-6 py-8">
        <div className="sticky top-24">{filterPanel}</div>
      </aside>

      {/* Bubble canvas */}
      <section className="relative flex-1 min-w-0">
        <div className="lg:hidden flex items-center justify-between gap-3 px-4 pt-4">
          <h1 className="font-display text-xl font-bold text-white">
            Verified Creators
          </h1>
          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm font-medium text-white"
          >
            <SlidersHorizontal className="w-4 h-4" />
            Filters
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-amber-400 px-1.5 text-xs font-bold text-[#1a1200]">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        <div className="relative h-[calc(100dvh-150px)] lg:h-[calc(100dvh-76px)] min-h-[480px]">
          <CreatorBubbles
            items={bubbleItems}
            theme={theme}
            onSelect={setCardCreator}
          />
          {!loading && matchCount === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="font-display text-xl font-bold text-white">
                No creators match
              </p>
              <p className="text-sm text-zinc-400 max-w-xs">
                Try a different search, or widen the follower range.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-5 py-2.5 text-sm font-bold text-[#1a1200] hover:opacity-90"
              >
                <RotateCcw className="w-4 h-4" />
                Reset filters
              </button>
            </div>
          )}
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center">
              <p className="text-sm text-zinc-400">Loading creators…</p>
            </div>
          )}
        </div>
      </section>

      {/* Creator card — opens when a bubble is clicked */}
      {cardCreator && (() => {
        const doc = docFor(cardCreator);
        const prof = doc?.profile;
        const stats: [string, string][] = [
          ['Followers', (liveStats[xHandleFor(cardCreator).toLowerCase()]?.followers ?? prof?.followers) != null ? (liveStats[xHandleFor(cardCreator).toLowerCase()]?.followers ?? prof?.followers)!.toLocaleString() : '—'],
          ['Following', (liveStats[xHandleFor(cardCreator).toLowerCase()]?.following ?? prof?.following) != null ? (liveStats[xHandleFor(cardCreator).toLowerCase()]?.following ?? prof?.following)!.toLocaleString() : '—'],
          ['Total Posts', (liveStats[xHandleFor(cardCreator).toLowerCase()]?.postsCount ?? prof?.postsCount) != null ? (liveStats[xHandleFor(cardCreator).toLowerCase()]?.postsCount ?? prof?.postsCount)!.toLocaleString() : '—'],
          [
            'Account',
            (() => {
              const joined =
                liveStats[xHandleFor(cardCreator).toLowerCase()]?.joinedAt ||
                prof?.joinedAt;
              if (!joined) return '—';
              const days = Math.floor(
                (Date.now() - new Date(joined).getTime()) / 86400000
              );
              if (!Number.isFinite(days) || days < 0) return '—';
              const years = Math.floor(days / 365);
              const remDays = days % 365;
              return years > 0
                ? `${years}y ${remDays}d old`
                : `${days}d old`;
            })(),
          ],
        ];
        const details: [string, string][] = [
          [
            'Specialty',
            cardCreator.specialty && cardCreator.specialty.length <= 40
              ? cardCreator.specialty
              : '—',
          ],
          ['Country', cardCreator.showCountry ? cardCreator.country || '—' : '—'],
          ...(cardCreator.portfolioUrl
            ? [['Portfolio', cardCreator.portfolioUrl] as [string, string]]
            : []),
        ];
        return (
          <div
            className="fixed inset-0 z-[95] flex items-center justify-center bg-black/30 p-4"
            onClick={() => setCardCreator(null)}
            role="dialog"
            aria-modal="true"
            aria-label={`${cardCreator.displayName} profile card`}
          >
            <div
              className="max-h-[92dvh] w-full max-w-[300px] overflow-y-auto rounded-[24px] border border-white/15 bg-[#0D0D11] shadow-2xl sm:max-w-[330px]"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Banner in the site's gold theme */}
              <div className="relative h-16 bg-[radial-gradient(circle_at_85%_0%,rgba(245,184,46,0.85),rgba(120,72,0,0.55)_45%,rgba(13,13,17,0)_100%)]">
                <button
                  type="button"
                  onClick={() => setCardCreator(null)}
                  aria-label="Close"
                  className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="px-5 pb-5">
                <div className="mb-2 mt-3 flex items-end justify-between">
                  {avatarFor(cardCreator) ? (
                    <img
                      src={avatarFor(cardCreator)}
                      alt={cardCreator.displayName}
                      className="h-16 w-16 rounded-full object-cover ring-2 ring-amber-400/70 shadow-lg"
                    />
                  ) : (
                    <span className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-amber-600 font-display text-3xl font-bold text-[#1a1200] ring-2 ring-amber-400/70 shadow-lg">
                      {(cardCreator.displayName || '?')[0].toUpperCase()}
                    </span>
                  )}
                  <a
                    href={`https://x.com/${xHandleFor(cardCreator)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mb-1 inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-bold hover:opacity-90"
                    style={
                      theme === 'dark'
                        ? { backgroundColor: '#ffffff', color: '#000000' }
                        : { backgroundColor: '#18181b', color: '#ffffff' }
                    }
                  >
                    Follow on X
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
                <p className="flex items-center gap-1.5 font-display text-xl font-bold text-white">
                  {xNameFor(cardCreator)}
                  {(liveStats[xHandleFor(cardCreator).toLowerCase()]?.verified ?? prof?.verified) && <CheckCircle2 className="h-5 w-5 fill-sky-500 text-white" />}
                </p>
                <p className="text-sm text-zinc-400">@{xHandleFor(cardCreator)}</p>
                <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3">
                  {stats.map(([label, value]) => (
                    <div key={label}>
                      <p className="font-display text-base font-bold text-white">{value}</p>
                      <p className="text-xs text-zinc-500">{label}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 space-y-1.5 border-t border-white/10 pt-4">
                  {details.map(([label, value]) => (
                    <p key={label} className="flex justify-between text-sm">
                      <span className="text-zinc-500">{label}</span>
                      {label === 'Portfolio' ? (
                        <a
                          href={value}
                          target="_blank"
                          rel="noreferrer"
                          className="max-w-[170px] truncate font-medium text-amber-300 hover:underline"
                        >
                          {value.replace(/^https?:\/\//, '')}
                        </a>
                      ) : (
                        <span className="font-medium text-zinc-200">{value}</span>
                      )}
                    </p>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Mobile filter drawer */}
      {filtersOpen && (
        <div
          className="fixed inset-0 z-[90] lg:hidden flex items-end bg-black/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Creator filters"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFiltersOpen(false);
          }}
        >
          <div className="w-full max-h-[86dvh] overflow-y-auto rounded-t-[26px] border-t border-white/10 bg-[#0D0D11] px-5 pt-3 pb-7">
            <div
              aria-hidden="true"
              className="mx-auto mb-4 h-[5px] w-[42px] rounded-full bg-white/20"
            />
            <button
              type="button"
              onClick={() => setFiltersOpen(false)}
              aria-label="Close filters"
              className="float-right rounded-full border border-white/15 p-2 text-zinc-300"
            >
              <X className="w-4 h-4" />
            </button>
            {filterPanel}
            <button
              type="button"
              onClick={() => setFiltersOpen(false)}
              className="mt-6 w-full rounded-full bg-amber-400 py-3 text-sm font-bold text-[#1a1200]"
            >
              Show {matchCount} creators
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

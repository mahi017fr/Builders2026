import { useEffect, useMemo, useState } from 'react';
import type { CreatorProfile } from '../../types/builders';
import {
  followerGrowth,
  getCreators,
  getCreatorSnapshots,
  type CreatorDoc,
  type CreatorSnapshot,
  type FollowerGrowth,
} from '../../lib/creatorData';
import { ResilientImage } from '../ui/Primitives';

/**
 * Two-row scrolling creators marquee (home page, in place of the removed
 * Leaderboard Preview). The top row scrolls right-to-left, the bottom
 * row left-to-right; continuous loop, pauses on hover.
 *
 * DIRECTION (verified by precise live measurement, 2026-12-04, twice):
 * the top row uses the forward track class and the bottom row the
 * reverse one, so live the top row travels right-to-left and the
 * bottom row left-to-right, exactly as specified. DO NOT swap these:
 * a swap made 2026-12-04 on a visual impression was measured live as
 * wrong (top row went left-to-right) and was reverted the same day.
 *
 * Data is REAL approved creators only, from Firestore (public profiles).
 * Sample/demo creators are filtered out — they never appear here. A
 * creator approved from /admin shows up automatically on the next load:
 * no manual list, no code change. When there are few creators, the real
 * list is repeated so the loop stays seamless — but no fake creator is
 * ever invented.
 *
 * Card lines are profile-level data from the new model (creators
 * collection): followers first, then the 7-day follower growth when
 * enough snapshot history exists. When growth history does not exist
 * yet, only the followers line is shown — no growth is ever guessed.
 */

const CARD_PX = 296; // card width (280) + right margin (16)
const SPEED_PX_PER_S = 40;

function MarqueeCard({
  creator,
  creatorDoc,
  growth7d,
  onSelect,
  tabIndex,
}: {
  creator: CreatorProfile;
  creatorDoc?: CreatorDoc;
  growth7d?: FollowerGrowth | null;
  onSelect?: (c: CreatorProfile) => void;
  tabIndex?: number;
}) {
  // Followers: the tracked X count from the creators collection first;
  // the admin-verified number on the profile only when nothing is
  // tracked yet. (A tracked 0 is a real 0 — ?? must NOT fall back on
  // 0, so 0 renders as "0 followers", not the stale stored number.)
  const reviewed = creator.reviewedAudienceSize ?? 0;
  const followers =
    creatorDoc?.profile.followers ?? (reviewed > 0 ? reviewed : null);
  return (
    <button
      type="button"
      tabIndex={tabIndex}
      onClick={() => onSelect?.(creator)}
      className="flex items-center gap-3 w-[280px] shrink-0 mr-4 rounded-2xl bg-[#0D0D11] border border-white/[0.08] px-4 py-3 text-left shadow-[0_2px_12px_rgba(0,0,0,0.08)] hover:border-amber-400/40 transition-colors"
      aria-label={`${creator.displayName} (@${creator.username})`}
    >
      <ResilientImage
        src={creator.avatarUrl}
        alt={creator.displayName}
        className="w-12 h-12 rounded-xl object-cover shrink-0"
      />
      <span className="min-w-0 flex flex-col">
        <span className="font-semibold text-sm text-white truncate">
          @{creator.username}
        </span>
        <span className="text-xs text-zinc-400 truncate">
          {followers !== null
            ? `${followers.toLocaleString()} followers`
            : '—'}
        </span>
        {growth7d ? (
          <span className="text-xs text-zinc-400 truncate">
            {growth7d.absolute >= 0 ? '+' : ''}
            {growth7d.absolute.toLocaleString()} in 7d
          </span>
        ) : null}
      </span>
    </button>
  );
}

function MarqueeRow({
  creators,
  creatorDocs,
  growthByHandle,
  reverse,
  onSelect,
}: {
  creators: CreatorProfile[];
  creatorDocs: Record<string, CreatorDoc>;
  growthByHandle: Record<string, FollowerGrowth | null>;
  reverse: boolean;
  onSelect?: (c: CreatorProfile) => void;
}) {
  // One half of the track repeats the row's real creators enough times
  // to be at least ~3,000px wide (covers a wide viewport). The track
  // holds two identical halves and animates by exactly -50%, so the
  // loop restarts seamlessly. The second half is aria-hidden (and out
  // of the tab order) so screen readers meet each creator once; it
  // stays mouse-clickable like the spotlight's duplicate copy.
  const half = useMemo(() => {
    const reps = Math.max(1, Math.ceil(10 / Math.max(1, creators.length)));
    const out: CreatorProfile[] = [];
    for (let i = 0; i < reps; i++) out.push(...creators);
    return out;
  }, [creators]);
  const durationSec = Math.max(
    20,
    Math.round((half.length * CARD_PX) / SPEED_PX_PER_S),
  );
  return (
    <div className="marquee-row overflow-hidden">
      <div
        className={`flex w-max ${
          reverse ? 'marquee-track-reverse' : 'marquee-track'
        }`}
        style={{ animationDuration: `${durationSec}s` }}
      >
        <div className="flex">
          {half.map((c, i) => (
            <MarqueeCard
              key={`${c.uid}-${i}`}
              creator={c}
              creatorDoc={creatorDocs[(c.username || '').toLowerCase()]}
              growth7d={growthByHandle[(c.username || '').toLowerCase()]}
              onSelect={onSelect}
            />
          ))}
        </div>
        <div className="flex" aria-hidden="true">
          {half.map((c, i) => (
            <MarqueeCard
              key={`${c.uid}-dup-${i}`}
              creator={c}
              creatorDoc={creatorDocs[(c.username || '').toLowerCase()]}
              growth7d={growthByHandle[(c.username || '').toLowerCase()]}
              onSelect={onSelect}
              tabIndex={-1}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function CreatorsMarquee({
  creators,
  onSelectCreator,
}: {
  creators: CreatorProfile[];
  onSelectCreator?: (creator: CreatorProfile) => void;
}) {
  const [creatorDocs, setCreatorDocs] = useState<Record<string, CreatorDoc>>(
    {},
  );
  const [growthByHandle, setGrowthByHandle] = useState<
    Record<string, FollowerGrowth | null>
  >({});
  useEffect(() => {
    let mounted = true;
    (async () => {
      // Profile data from the creators collection; 7d growth from each
      // creator's daily snapshots. A creator without enough snapshot
      // history simply gets no growth line — never a guessed number.
      const docs = await getCreators();
      if (!mounted) return;
      const byHandle: Record<string, CreatorDoc> = {};
      for (const d of docs) byHandle[d.xHandle.toLowerCase()] = d;
      setCreatorDocs(byHandle);
      const growth: Record<string, FollowerGrowth | null> = {};
      await Promise.all(
        docs.map(async (d) => {
          const snaps: CreatorSnapshot[] = await getCreatorSnapshots(d.uid, 9);
          growth[d.xHandle.toLowerCase()] = followerGrowth(snaps, 7);
        }),
      );
      if (mounted) setGrowthByHandle(growth);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Real approved creators only — sample/demo faces never appear here.
  const real = useMemo(
    () =>
      creators.filter(
        (c) =>
          c.verificationStatus === 'approved' &&
          !c.uid.startsWith('sample_'),
      ),
    [creators],
  );
  // Both rows hold ALL real approved creators (never a single-creator
  // row repeating one face). The bottom row is rotated by half the list
  // so it starts at a different creator and the two rows look offset.
  const row1 = real;
  const row2 = useMemo(() => {
    if (real.length <= 1) return real;
    const shift = Math.max(1, Math.floor(real.length / 2));
    return [...real.slice(shift), ...real.slice(0, shift)];
  }, [real]);

  if (real.length === 0) return null;

  return (
    <section className="overflow-hidden py-14 border-t border-white/[0.06]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div>
          <h2 className="font-display text-2xl font-bold text-white tracking-tight">
            Creators on AkatsukiLabs
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Verified creators in the reserve pool — their X numbers are
            tracked fresh every day, never guessed.
          </p>
        </div>
      </div>
      <div className="mt-5 space-y-4 w-screen relative left-1/2 -translate-x-1/2">
        <MarqueeRow
          creators={row1}
          creatorDocs={creatorDocs}
          growthByHandle={growthByHandle}
          reverse={false}
          onSelect={onSelectCreator}
        />
        <MarqueeRow
          creators={row2}
          creatorDocs={creatorDocs}
          growthByHandle={growthByHandle}
          reverse
          onSelect={onSelectCreator}
        />
      </div>
    </section>
  );
}

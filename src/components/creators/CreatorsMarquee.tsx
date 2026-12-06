import { useEffect, useMemo, useState } from 'react';
import type { CreatorProfile } from '../../types/builders';
import {
  getCreatorTrackedMap,
  type CreatorTrackedStats,
} from '../../lib/creatorStats';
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
 * The second stat line is a REAL tracked metric only: 7d engagement
 * (tracked daily in creator-stats.json), falling back to 7d views when
 * engagement is not tracked yet, and "—" when nothing is tracked yet.
 * The site does not track "smart followers", so that number is never
 * shown and the label is always the metric's real name.
 */

const CARD_PX = 296; // card width (280) + right margin (16)
const SPEED_PX_PER_S = 40;

function MarqueeCard({
  creator,
  tracked,
  onSelect,
  tabIndex,
}: {
  creator: CreatorProfile;
  tracked?: CreatorTrackedStats;
  onSelect?: (c: CreatorProfile) => void;
  tabIndex?: number;
}) {
  // Followers: the freshly tracked X count first; the admin-verified
  // number on the profile only when nothing is tracked yet.
  // (tracked?.followers can legitimately be 0 — ?? must NOT fall back
  // on 0, so 0 renders as "0 followers", not the stale stored number.)
  const reviewed = creator.reviewedAudienceSize ?? 0;
  const followers = tracked?.followers ?? (reviewed > 0 ? reviewed : null);
  const engagement = tracked?.engagement7d ?? null;
  const views = tracked?.views7d ?? null;
  // Second line is ALWAYS shown — never hidden. A real tracked metric
  // when one exists; otherwise "—" (no tracked data yet). The stored
  // verifiedEngagement on the profile (0 for every creator) is never
  // shown — it would read as "zero engagement" when the truth is
  // "no data". The site does not track "smart followers", so that
  // number is never shown and the label is the metric's real name.
  const second =
    engagement !== null
      ? { value: engagement, label: '7d engagement' }
      : views !== null
        ? { value: views, label: '7d views' }
        : null;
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
        <span className="text-xs text-zinc-400 truncate">
          {second ? `${second.value.toLocaleString()} ${second.label}` : '—'}
        </span>
      </span>
    </button>
  );
}

function MarqueeRow({
  creators,
  tracked,
  reverse,
  onSelect,
}: {
  creators: CreatorProfile[];
  tracked: Record<string, CreatorTrackedStats>;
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
              tracked={tracked[(c.username || '').toLowerCase()]}
              onSelect={onSelect}
            />
          ))}
        </div>
        <div className="flex" aria-hidden="true">
          {half.map((c, i) => (
            <MarqueeCard
              key={`${c.uid}-dup-${i}`}
              creator={c}
              tracked={tracked[(c.username || '').toLowerCase()]}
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
  const [tracked, setTracked] = useState<
    Record<string, CreatorTrackedStats>
  >({});
  useEffect(() => {
    let mounted = true;
    getCreatorTrackedMap().then((map) => {
      if (mounted) setTracked(map);
    });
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
          tracked={tracked}
          reverse={false}
          onSelect={onSelectCreator}
        />
        <MarqueeRow
          creators={row2}
          tracked={tracked}
          reverse
          onSelect={onSelectCreator}
        />
      </div>
    </section>
  );
}

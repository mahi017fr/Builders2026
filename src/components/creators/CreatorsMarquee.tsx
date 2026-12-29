import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, BadgeCheck, X } from 'lucide-react';
import type { CreatorProfile } from '../../types/builders';
import {
  followerGrowth,
  getCreators,
  getCreatorSnapshots,
  type CreatorDoc,
  type CreatorSnapshot,
  type FollowerGrowth,
} from '../../lib/creatorData';
import {
  formatAccountAge,
  formatNumberCompact,
  formatRelativeTime,
} from '../../lib/validation';
import { ResilientImage } from '../ui/Primitives';

/**
 * Two-row scrolling creators marquee (home page, in place of the removed
 * Leaderboard Preview). Each item is a ROUND avatar profile — no text on
 * the marquee itself. Clicking (or hovering on desktop) a round avatar
 * opens a creator detail popup with all the info, Movera-card style
 * but in the AkatsukiLabs theme (dark card, gold accent).
 *
 * The top row scrolls right-to-left, the bottom row left-to-right;
 * continuous loop, pauses on hover.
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
 * Popup data is profile-level data from the new model (creators
 * collection). A missing metric is "—", never a guessed number.
 */

// Round avatar diameter (px) + right margin (32) = track step.
const AVATAR_PX = 80;
const CARD_PX = AVATAR_PX + 32;
const SPEED_PX_PER_S = 40;
// Hover must rest on an avatar this long before the popup opens, so
// the marquee scrolling under a still cursor never pops a card open.
const HOVER_OPEN_MS = 350;

// True only on devices with a real hover pointer (desktop) — touch
// devices open the popup by tap only.
const CAN_HOVER =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(hover: hover)').matches;

function displayWebsite(raw: string): string {
  if (!raw) return '';
  try {
    return new URL(raw).hostname.replace(/^www\./, '');
  } catch {
    return raw.replace(/^https?:\/\//, '').replace(/^www\./, '');
  }
}

function MarqueeAvatar({
  creator,
  creatorDoc,
  onOpen,
  tabIndex,
}: {
  creator: CreatorProfile;
  creatorDoc?: CreatorDoc;
  onOpen?: (c: CreatorProfile) => void;
  tabIndex?: number;
}) {
  const hoverTimer = useRef<number | null>(null);
  const clearHoverTimer = () => {
    if (hoverTimer.current !== null) {
      window.clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
  };
  useEffect(() => clearHoverTimer, []);

  // The avatar itself shows no text; the numbers live in the popup.
  // Avatar: the tracked X photo first, the profile photo as fallback.

  return (
    <button
      type="button"
      tabIndex={tabIndex}
      onClick={() => onOpen?.(creator)}
      onMouseEnter={() => {
        if (!CAN_HOVER) return;
        clearHoverTimer();
        hoverTimer.current = window.setTimeout(
          () => onOpen?.(creator),
          HOVER_OPEN_MS,
        );
      }}
      onMouseLeave={clearHoverTimer}
      onFocus={() => {
        // Keyboard users open with Enter/Space (the click handler) —
        // focus alone never pops the card open.
      }}
      className="shrink-0 mr-8 w-20 h-20 rounded-full ring-2 ring-amber-400/60 hover:ring-amber-400 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black transition-all duration-200"
      aria-label={`${creator.displayName} (@${creator.username}) — view details`}
    >
      <ResilientImage
        src={creatorDoc?.profile.avatarUrl || creator.avatarUrl}
        alt={creator.displayName}
        className="w-full h-full rounded-full object-cover"
      />
    </button>
  );
}

export function CreatorDetailPopup({
  creator,
  creatorDoc,
  growth7d,
  onClose,
  onViewProfile,
}: {
  creator: CreatorProfile;
  creatorDoc?: CreatorDoc;
  growth7d?: FollowerGrowth | null;
  onClose: () => void;
  onViewProfile: (c: CreatorProfile) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const profile = creatorDoc?.profile;
  const handle = creator.username || creatorDoc?.xHandle || '';
  const displayName = profile?.displayName || creator.displayName;
  const avatarUrl = profile?.avatarUrl || creator.avatarUrl;
  const reviewed = creator.reviewedAudienceSize ?? 0;
  const followers =
    profile?.followers ?? (reviewed > 0 ? reviewed : null);
  const following = profile?.following ?? null;
  const posts = profile?.postsCount ?? null;
  const verified = profile?.verified === true;
  const bio = (profile?.bio || '').trim();
  const website = (profile?.website || '').trim();
  const age = formatAccountAge(profile?.joinedAt ?? null);
  const updated = formatRelativeTime(creatorDoc?.lastGoodAt ?? null);
  const status = profile?.status ?? 'active';
  const xUrl = handle ? `https://x.com/${handle}` : null;

  // Movera-style inline stat: "8.4K Followers" — number in white,
  // label in muted grey on the same baseline.
  const stat = (label: string, value: number | null, sub?: string | null) => (
    <div>
      <p className="text-sm tabular-nums whitespace-nowrap">
        <span className="font-semibold text-white">
          {value !== null ? formatNumberCompact(value) : '—'}
        </span>{' '}
        <span className="text-zinc-500">{label}</span>
      </p>
      {sub ? <p className="text-[11px] text-emerald-400 mt-0.5">{sub}</p> : null}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${displayName} (@${handle})`}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Gold gradient glow behind the card — Movera-style glass mockup
            (gold accent, not the reference's red). */}
        <div
          aria-hidden="true"
          className="absolute -inset-10 sm:-inset-14 rounded-[3rem] bg-[radial-gradient(55%_55%_at_72%_0%,rgba(245,158,11,0.5),transparent_70%)] blur-2xl pointer-events-none"
        />
        {/* Glass card: translucent dark, thin light border, large radius,
            Inter typography (the reference's clean geometric sans). */}
        <div className="relative w-full rounded-[2.5rem] border border-white/20 bg-[#0D0D11]/75 backdrop-blur-2xl p-6 sm:p-7 shadow-2xl font-inter">
        {/* Close — floats on the panel's top-right corner. */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute -top-3 -right-3 w-9 h-9 rounded-full bg-[#0D0D11] border border-amber-400/60 text-zinc-200 shadow-lg flex items-center justify-center hover:bg-amber-400 hover:text-zinc-900 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Top row: big round avatar + Follow on X (Movera layout). */}
        <div className="flex items-center justify-between gap-4">
          <ResilientImage
            src={avatarUrl}
            alt={displayName}
            className="w-20 h-20 rounded-full object-cover ring-2 ring-amber-400/70 shrink-0"
          />
          {xUrl ? (
            <a
              href={xUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-full bg-amber-400 px-5 py-2.5 text-sm font-semibold text-zinc-900 hover:bg-amber-300 transition-colors shrink-0"
            >
              Follow on X
            </a>
          ) : null}
        </div>

        {/* Name + verified, handle, bio. */}
        <div className="mt-5">
          <p className="flex items-center gap-1.5 text-xl font-medium text-white">
            <span className="truncate">{displayName}</span>
            {verified ? (
              <BadgeCheck
                className="w-5 h-5 text-amber-400 shrink-0"
                aria-label="Verified on X"
              />
            ) : null}
          </p>
          <p className="text-sm text-zinc-400 mt-0.5">@{handle}</p>
          {bio ? (
            <p className="text-sm text-zinc-300 leading-relaxed mt-3">{bio}</p>
          ) : null}
          {status !== 'active' ? (
            <p className="text-xs text-amber-400/90 mt-2">
              {status === 'protected'
                ? 'Protected account'
                : 'Suspended account'}
            </p>
          ) : null}
        </div>

        {/* Stats: followers / following / posts — Movera-style inline. */}
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 mt-5">
          {stat(
            'Followers',
            followers,
            growth7d
              ? `${growth7d.absolute >= 0 ? '+' : ''}${growth7d.absolute.toLocaleString()} in 7d`
              : null,
          )}
          {stat('Following', following)}
          {stat('Posts', posts)}
        </div>

        {/* Bottom row: account meta + view full profile. */}
        <div className="flex items-end justify-between gap-4 mt-6 pt-5 border-t border-white/[0.08]">
          <div className="min-w-0 text-xs text-zinc-500 space-y-1">
            {age ? <p>On X · {age}</p> : null}
            {website ? (
              <p className="truncate">
                <a
                  href={website}
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-400 hover:underline"
                >
                  {displayWebsite(website)}
                </a>
              </p>
            ) : null}
            {updated ? <p>Updated {updated}</p> : null}
          </div>
          <button
            type="button"
            onClick={() => onViewProfile(creator)}
            aria-label={`View ${displayName}'s full profile`}
            className="w-11 h-11 shrink-0 rounded-full bg-amber-400 text-zinc-900 flex items-center justify-center hover:bg-amber-300 transition-colors"
          >
            <ArrowUpRight className="w-5 h-5" />
          </button>
        </div>
        </div>
      </div>
    </div>
  );
}

function MarqueeRow({
  creators,
  creatorDocs,
  reverse,
  onOpen,
}: {
  creators: CreatorProfile[];
  creatorDocs: Record<string, CreatorDoc>;
  reverse: boolean;
  onOpen?: (c: CreatorProfile) => void;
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
        <div className="flex items-center">
          {half.map((c, i) => (
            <MarqueeAvatar
              key={`${c.uid}-${i}`}
              creator={c}
              creatorDoc={creatorDocs[(c.username || '').toLowerCase()]}
              onOpen={onOpen}
            />
          ))}
        </div>
        <div className="flex items-center" aria-hidden="true">
          {half.map((c, i) => (
            <MarqueeAvatar
              key={`${c.uid}-dup-${i}`}
              creator={c}
              creatorDoc={creatorDocs[(c.username || '').toLowerCase()]}
              onOpen={onOpen}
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
  const [selected, setSelected] = useState<CreatorProfile | null>(null);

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
      (creators ?? []).filter(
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

  const selectedDoc = selected
    ? creatorDocs[(selected.username || '').toLowerCase()]
    : undefined;
  const selectedGrowth = selected
    ? growthByHandle[(selected.username || '').toLowerCase()]
    : null;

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
          reverse={false}
          onOpen={setSelected}
        />
        <MarqueeRow
          creators={row2}
          creatorDocs={creatorDocs}
          reverse
          onOpen={setSelected}
        />
      </div>

      {selected ? (
        <CreatorDetailPopup
          creator={selected}
          creatorDoc={selectedDoc}
          growth7d={selectedGrowth}
          onClose={() => setSelected(null)}
          onViewProfile={(c) => {
            setSelected(null);
            onSelectCreator?.(c);
          }}
        />
      ) : null}
    </section>
  );
}

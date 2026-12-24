import React, { useEffect, useState } from 'react';
import { CheckCircle2, Info } from 'lucide-react';
import {
  CreatorProfile,
  LeaderboardPeriod,
  PlatformSettings,
} from '../types/builders';
import {
  fetchPlatformSettings,
  fetchPublicProfiles,
} from '../services/firestoreService';
import { SAMPLE_CREATORS } from '../lib/demoData';
import {
  DEFAULT_PLATFORM_SETTINGS,
  formatNumberCompact,
  resolveLeaderboardIdentity,
} from '../lib/validation';
import { getCreators, type CreatorDoc } from '../lib/creatorData';
import { LoadingRows, ResilientImage } from '../components/ui/Primitives';

interface LeaderboardPageProps {
  onSelectCreator: (profile: CreatorProfile) => void;
}

export function LeaderboardPage({ onSelectCreator }: LeaderboardPageProps) {
  const [period, setPeriod] = useState<LeaderboardPeriod>('all_time');
  const [profiles, setProfiles] = useState<CreatorProfile[]>([]);
  const [creatorDocsByUid, setCreatorDocsByUid] = useState<Record<string, CreatorDoc>>({});
  const [settings, setSettings] = useState<PlatformSettings>({
    ...DEFAULT_PLATFORM_SETTINGS,
    updatedBy: 'default',
    updatedAt: null,
  });
  const [loading, setLoading] = useState(true);
  const [isSample, setIsSample] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoading(true);
      const sortField =
        period === 'weekly'
          ? 'weeklyScore'
          : period === 'monthly'
          ? 'monthlyScore'
          : 'creatorScore';
      try {
        const [profRes, cfg, creatorDocs] = await Promise.all([
          fetchPublicProfiles({ pageSize: 50, sortBy: sortField }),
          fetchPlatformSettings(),
          getCreators(),
        ]);
        if (!mounted) return;
        const docsMap: Record<string, CreatorDoc> = {};
        for (const docItem of creatorDocs) {
          docsMap[docItem.uid] = docItem;
        }
        setCreatorDocsByUid(docsMap);
        setSettings(cfg);
        if (profRes.items.length === 0) {
          const sortedSample = [...SAMPLE_CREATORS].sort(
            (a, b) => (b[sortField] ?? 0) - (a[sortField] ?? 0)
          );
          setProfiles(sortedSample);
          setIsSample(true);
        } else {
          setProfiles(profRes.items);
          setIsSample(false);
        }
      } catch {
        if (!mounted) return;
        setProfiles(SAMPLE_CREATORS);
        setIsSample(true);
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, [period]);

  const getPeriodScore = (p: CreatorProfile) =>
    period === 'weekly'
      ? p.weeklyScore
      : period === 'monthly'
      ? p.monthlyScore
      : p.creatorScore;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="font-display text-3xl font-bold text-white tracking-tight">
            Creator Leaderboard
          </h1>
          <p className="text-sm text-zinc-400">
            Rankings computed strictly from approved submissions and admin-audited metrics.
          </p>
          {isSample && (
            <p className="text-xs text-amber-400">
              Showing sample leaderboard data until verified campaign records are published.
            </p>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#111115] border border-white/[0.08] rounded-lg w-fit">
          {(
            [
              { id: 'weekly', label: 'Weekly' },
              { id: 'monthly', label: 'Monthly' },
              { id: 'all_time', label: 'All Time' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPeriod(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                period === tab.id
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scoring Formula Documentation */}
      <div className="rounded-xl bg-[#111115] border border-white/[0.08] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-zinc-400 space-y-1">
            <p className="font-medium text-zinc-200">Transparent Scoring Basis</p>
            <p className="font-mono">
              Score = (Views × {settings.viewWeight}) + (Likes × {settings.likeWeight}) +
              (Comments × {settings.commentWeight}) + (Shares × {settings.shareWeight}) +
              (Campaigns × {settings.campaignBonus})
            </p>
          </div>
        </div>
        <p className="text-xs text-zinc-500 shrink-0">
          Pending or unverified posts count as 0
        </p>
      </div>

      {loading ? (
        <LoadingRows count={5} />
      ) : (
        <div className="rounded-xl bg-[#111115] border border-white/[0.08] overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                <th className="py-3.5 px-5 font-medium">Rank</th>
                <th className="py-3.5 px-5 font-medium">Creator</th>
                <th className="py-3.5 px-5 font-medium text-right">Verified Views</th>
                <th className="py-3.5 px-5 font-medium text-right">Engagement</th>
                <th className="py-3.5 px-5 font-medium text-right">Completed</th>
                <th className="py-3.5 px-5 font-medium text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-sm">
              {profiles.map((creator, idx) => {
                const identity = resolveLeaderboardIdentity(creator, {
                  creatorDoc: creatorDocsByUid[creator.uid],
                });
                return (
                <tr
                  key={creator.uid}
                  onClick={() => onSelectCreator(creator)}
                  className="hover:bg-white/[0.03] cursor-pointer transition-colors"
                >
                  <td className="py-4 px-5 font-mono text-zinc-400 tabular-nums">
                    #{idx + 1}
                  </td>
                  <td className="py-4 px-5">
                    <div className="flex items-center gap-3">
                      <ResilientImage
                        src={identity.avatarUrl}
                        alt={identity.displayName}
                        className="w-9 h-9 rounded-full object-cover shrink-0 ring-1 ring-amber-400/50"
                        fallbackTitle={identity.displayName[0]}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-white truncate">
                            {identity.displayName}
                          </span>
                          <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        </div>
                        <p className="text-xs text-zinc-500 truncate">
                          @{identity.xHandle}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-4 px-5 text-right font-mono text-zinc-300 tabular-nums">
                    {formatNumberCompact(creator.verifiedViews)}
                  </td>
                  <td className="py-4 px-5 text-right font-mono text-zinc-300 tabular-nums">
                    {formatNumberCompact(creator.verifiedEngagement)}
                  </td>
                  <td className="py-4 px-5 text-right font-mono text-zinc-300 tabular-nums">
                    {creator.completedCampaigns}
                  </td>
                  <td className="py-4 px-5 text-right font-mono font-semibold text-amber-400 tabular-nums">
                    {getPeriodScore(creator).toLocaleString()}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

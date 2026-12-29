import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  decodeFields,
  listCollection,
  loadServiceAccount,
  serverContext,
} from './_lib/campaign.js';

/**
 * GET /api/completed-campaigns
 * Returns: { campaigns: CompletedCampaign[] }
 *
 * Public results for COMPLETED campaigns only — the only campaigns
 * the public may see (homepage Programs section + Programs page).
 * Active/upcoming/draft campaigns are never returned here, and
 * firestore.rules blocks public reads of non-completed campaigns.
 *
 * Real numbers only, computed server-side with the service account
 * (rewards/campaignApplications are not publicly readable):
 *   creatorsJoined — distinct creators with an APPROVED campaign
 *     application; if none, distinct creators with an approved post.
 *   posts/views/likes/replies/reposts — from APPROVED submissions
 *     (verifiedViews/Likes/Comments/Shares); if a campaign has no
 *     approved submissions, from campaignPosts with status
 *     'approved' (metrics.views/likes/replies/reposts). The two
 *     sources are never summed together (same post could be in both).
 *   rewardPaid — sum of rewards with status 'paid' for the campaign.
 * No sample or estimated numbers: a metric that was never recorded
 * contributes 0 to its total, and campaigns with no completed
 * results simply show their real (possibly zero) totals.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const sa = loadServiceAccount();
    if (!sa) {
      return res.status(200).json({ campaigns: [] });
    }
    const ctx = await serverContext(sa);
    const [campaignDocs, submissionDocs, postDocs, rewardDocs, appDocs] =
      await Promise.all([
        listCollection(ctx, 'campaigns'),
        listCollection(ctx, 'submissions'),
        listCollection(ctx, 'campaignPosts'),
        listCollection(ctx, 'rewards'),
        listCollection(ctx, 'campaignApplications'),
      ]);

    const completed = campaignDocs
      .map((d) => ({ id: d.id, data: decodeFields(d.fields) }))
      .filter((c) => c.data.status === 'completed')
      .sort((a, b) =>
        String(b.data.endDate || '').localeCompare(String(a.data.endDate || '')),
      );
    if (completed.length === 0) {
      return res.status(200).json({ campaigns: [] });
    }
    const completedIds = new Set(completed.map((c) => c.id));

    const num = (v: unknown) =>
      typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;

    interface Acc {
      joined: Set<string>;
      postCreators: Set<string>;
      subPosts: number;
      subViews: number;
      subLikes: number;
      subReplies: number;
      subReposts: number;
      cpPosts: number;
      cpViews: number;
      cpLikes: number;
      cpReplies: number;
      cpReposts: number;
      rewardPaid: number;
    }
    const acc = new Map<string, Acc>();
    const get = (id: string): Acc => {
      let a = acc.get(id);
      if (!a) {
        a = {
          joined: new Set(),
          postCreators: new Set(),
          subPosts: 0,
          subViews: 0,
          subLikes: 0,
          subReplies: 0,
          subReposts: 0,
          cpPosts: 0,
          cpViews: 0,
          cpLikes: 0,
          cpReplies: 0,
          cpReposts: 0,
          rewardPaid: 0,
        };
        acc.set(id, a);
      }
      return a;
    };

    for (const d of appDocs) {
      const a = decodeFields(d.fields);
      if (a.status === 'approved' && completedIds.has(a.campaignId) && a.creatorUid) {
        get(a.campaignId).joined.add(String(a.creatorUid));
      }
    }
    for (const d of submissionDocs) {
      const s = decodeFields(d.fields);
      if (s.status !== 'approved' || !completedIds.has(s.campaignId)) continue;
      const a = get(s.campaignId);
      a.subPosts += 1;
      a.subViews += num(s.verifiedViews);
      a.subLikes += num(s.verifiedLikes);
      a.subReplies += num(s.verifiedComments);
      a.subReposts += num(s.verifiedShares);
      if (s.creatorUid) a.postCreators.add(String(s.creatorUid));
    }
    for (const d of postDocs) {
      const p = decodeFields(d.fields);
      if (p.status !== 'approved' || !completedIds.has(p.campaignId)) continue;
      const a = get(p.campaignId);
      const m = (p.metrics || {}) as Record<string, unknown>;
      a.cpPosts += 1;
      a.cpViews += num(m.views);
      a.cpLikes += num(m.likes);
      a.cpReplies += num(m.replies);
      a.cpReposts += num(m.reposts);
      if (p.creatorUid) a.postCreators.add(String(p.creatorUid));
    }
    for (const d of rewardDocs) {
      const r = decodeFields(d.fields);
      if (r.status === 'paid' && completedIds.has(r.campaignId)) {
        get(r.campaignId).rewardPaid += num(r.amount);
      }
    }

    const campaigns = completed.map(({ id, data }) => {
      const a = get(id);
      const useSubmissions = a.subPosts > 0;
      // Never expose audience/rules internals publicly.
      const {
        audienceType: _audienceType,
        eligibilityRules: _rules,
        sendNotification: _notify,
        ...publicCampaign
      } = data;
      return {
        ...publicCampaign,
        campaignId: id,
        results: {
          creatorsJoined:
            a.joined.size > 0 ? a.joined.size : a.postCreators.size,
          posts: useSubmissions ? a.subPosts : a.cpPosts,
          views: useSubmissions ? a.subViews : a.cpViews,
          likes: useSubmissions ? a.subLikes : a.cpLikes,
          replies: useSubmissions ? a.subReplies : a.cpReplies,
          reposts: useSubmissions ? a.subReposts : a.cpReposts,
          rewardPaid: a.rewardPaid,
        },
      };
    });

    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
    return res.status(200).json({ campaigns });
  } catch (err) {
    console.error('completed-campaigns error:', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Could not load completed campaigns.' });
  }
}

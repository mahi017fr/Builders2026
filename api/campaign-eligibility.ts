import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  checkCampaignEligibility,
  decodeFields,
  loadEligibilitySubject,
  loadServiceAccount,
  readDoc,
  serverContext,
  verifyCallerUid,
} from './_lib/campaign.js';

/**
 * POST /api/campaign-eligibility
 * Body: { campaignIds: string[] }
 * Returns: { results: { [campaignId]: { eligible, reason } } }
 *
 * The creator dashboard uses this to show Apply vs "Not eligible"
 * without ever reading the private selected-creator list
 * (campaignAudience/{id} is staff-only in firestore.rules). The
 * caller UID comes from the verified Firebase ID token; followers
 * come from the server-synced creators/{uid} doc.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const sa = loadServiceAccount();
    if (!sa) {
      return res.status(503).json({ error: 'Campaign eligibility is not configured yet.' });
    }
    const uid = await verifyCallerUid(req.headers.authorization, sa.project_id || '');
    if (!uid) {
      return res.status(401).json({ error: 'Sign in to check campaign eligibility.' });
    }
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const campaignIds: string[] = Array.isArray(body?.campaignIds)
      ? body.campaignIds.filter((v: unknown) => typeof v === 'string').slice(0, 100)
      : [];
    if (campaignIds.length === 0) {
      return res.status(200).json({ results: {} });
    }

    const ctx = await serverContext(sa);
    const subject = await loadEligibilitySubject(ctx, uid);
    const results: Record<string, { eligible: boolean; reason: string | null }> = {};
    await Promise.all(
      campaignIds.map(async (campaignId) => {
        const fields = await readDoc(
          ctx,
          `campaigns/${encodeURIComponent(campaignId)}`,
        );
        if (!fields) {
          results[campaignId] = { eligible: false, reason: 'Campaign not found' };
          return;
        }
        results[campaignId] = await checkCampaignEligibility(
          ctx,
          uid,
          campaignId,
          decodeFields(fields),
          subject,
        );
      }),
    );
    return res.status(200).json({ results });
  } catch (err) {
    console.error('campaign-eligibility error:', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Could not check eligibility. Please try again.' });
  }
}

import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  checkCampaignEligibility,
  createDoc,
  decodeFields,
  loadEligibilitySubject,
  loadServiceAccount,
  patchDoc,
  readDoc,
  serverContext,
  verifyCallerUid,
} from './_lib/campaign.js';

/**
 * POST /api/apply-campaign
 * Body: { campaignId: string, message?: string }
 * Returns: { appId }
 *
 * The ONLY way a campaign application is created (direct client
 * creates are blocked in firestore.rules). Server-side enforcement:
 *   - caller UID from the verified Firebase ID token
 *   - creator must be approved (profiles/{uid}.verificationStatus)
 *   - campaign must be active or upcoming, deadline not passed,
 *     slots available
 *   - audience + eligibility rules (selected list, country, niche,
 *     minimum followers from the server-synced creators/{uid} doc)
 * Creates campaignApplications/{campaignId}_{uid} as 'pending'.
 * A withdrawn application is reactivated to 'pending'.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const sa = loadServiceAccount();
    if (!sa) {
      return res.status(503).json({ error: 'Campaign applications are not configured yet.' });
    }
    const uid = await verifyCallerUid(req.headers.authorization, sa.project_id || '');
    if (!uid) {
      return res.status(401).json({ error: 'Sign in to apply to a campaign.' });
    }
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const campaignId =
      typeof body?.campaignId === 'string' ? body.campaignId.trim() : '';
    const message =
      typeof body?.message === 'string' ? body.message.trim().slice(0, 1000) : '';
    if (!campaignId) {
      return res.status(400).json({ error: 'A campaign is required.' });
    }

    const ctx = await serverContext(sa);
    const [campaignFields, subject] = await Promise.all([
      readDoc(ctx, `campaigns/${encodeURIComponent(campaignId)}`),
      loadEligibilitySubject(ctx, uid),
    ]);
    if (!campaignFields) {
      return res.status(404).json({ error: 'Campaign not found.' });
    }
    const campaign = decodeFields(campaignFields);
    if (!subject.approved || !subject.profile) {
      return res.status(403).json({ error: 'Only approved creators can apply to campaigns.' });
    }
    if (campaign.status !== 'active' && campaign.status !== 'upcoming') {
      return res.status(400).json({ error: 'This campaign is not open for applications.' });
    }
    const today = new Date().toISOString().slice(0, 10);
    if (
      typeof campaign.applicationDeadline === 'string' &&
      campaign.applicationDeadline < today
    ) {
      return res.status(400).json({ error: 'The application deadline has passed.' });
    }
    if (
      typeof campaign.maxSlots === 'number' &&
      typeof campaign.filledSlots === 'number' &&
      campaign.filledSlots >= campaign.maxSlots
    ) {
      return res.status(400).json({ error: 'This campaign has no creator slots left.' });
    }

    const eligibility = await checkCampaignEligibility(
      ctx,
      uid,
      campaignId,
      campaign,
      subject,
    );
    if (!eligibility.eligible) {
      return res.status(403).json({
        error: eligibility.reason
          ? `Not eligible: ${eligibility.reason}.`
          : 'You are not eligible for this campaign.',
        reason: eligibility.reason,
      });
    }

    const appId = `${campaignId}_${uid}`;
    const existingFields = await readDoc(
      ctx,
      `campaignApplications/${encodeURIComponent(appId)}`,
    );
    const now = new Date();
    if (existingFields) {
      const existing = decodeFields(existingFields);
      if (existing.status !== 'withdrawn') {
        return res.status(409).json({ error: 'You have already applied to this campaign.' });
      }
      const status = await patchDoc(
        ctx,
        `campaignApplications/${encodeURIComponent(appId)}`,
        {
          status: 'pending',
          ...(message ? { message } : {}),
          updatedAt: now,
        },
      );
      if (status >= 300) {
        return res.status(502).json({ error: 'Could not submit the application. Try again.' });
      }
      return res.status(200).json({ appId });
    }

    const profile = subject.profile;
    const status = await createDoc(ctx, 'campaignApplications', appId, {
      appId,
      campaignId,
      campaignTitle: typeof campaign.title === 'string' ? campaign.title : '',
      creatorUid: uid,
      creatorName:
        typeof profile.displayName === 'string' ? profile.displayName : '',
      creatorUsername:
        typeof profile.username === 'string' ? profile.username : '',
      ...(typeof profile.avatarUrl === 'string' && profile.avatarUrl
        ? { creatorAvatarUrl: profile.avatarUrl }
        : {}),
      ...(message ? { message } : {}),
      portfolioSnapshot:
        (typeof profile.portfolioUrl === 'string' && profile.portfolioUrl) ||
        (typeof profile.xUrl === 'string' ? profile.xUrl : ''),
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    if (status === 409) {
      return res.status(409).json({ error: 'You have already applied to this campaign.' });
    }
    if (status >= 300) {
      return res.status(502).json({ error: 'Could not submit the application. Try again.' });
    }
    return res.status(200).json({ appId });
  } catch (err) {
    console.error('apply-campaign error:', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Could not submit the application. Please try again.' });
  }
}

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from 'jose';
import {
  checkCampaignEligibility,
  decodeFields,
  encodeFields,
  loadEligibilitySubject,
} from './_lib/campaign.js';

/**
 * POST /api/submit-campaign-post
 *
 * Submit one X post URL for campaign tracking. The server — never the
 * browser — verifies the post belongs to the creator's connected X
 * account and fetches its metrics, then writes the campaignPosts doc.
 *
 * Flow:
 *   1. Firebase ID token (Authorization: Bearer) is verified against
 *      Google's securetoken JWKS; the caller's UID comes from it.
 *   2. The caller's connected X handle is read server-side from
 *      profiles/{uid} (or users/{uid}): the xUsername field first, else
 *      derived from the synthetic {handle}@x.privy email — the same
 *      derivation the Join form uses (CreatorOnboardingForm). A
 *      browser-sent handle is never trusted.
 *   3. The URL must be an x.com / twitter.com status URL; the tweetId
 *      (and handle segment, if present) is extracted from it.
 *   4. The tweet is fetched from the FxTwitter mirror
 *      (GET https://api.fxtwitter.com/2/status/{id}); on failure it
 *      falls back to VxTwitter (GET https://api.vxtwitter.com/{handle}/status/{id}).
 *      VxTwitter has NO views field, so views is null there — never 0.
 *   5. If the tweet author's screen_name (case-insensitive) differs
 *      from the creator's connected X handle, the request is rejected
 *      with 400 + "This post is not from your connected account".
 *   6. On success the metrics are fetched immediately and the
 *      campaignPosts/{campaignId}_{tweetId} doc is written (status
 *      "submitted") with the service account. Metrics are written only
 *      here, server-side — there is no client-writable metrics path.
 *
 * Task submissions (body.taskId): same endpoint/flow, additionally
 * verifies the task belongs to the campaign, the deadline has not
 * passed, the creator has a wallet in profilePrivate, the post URL
 * is not a duplicate, and the postsRequired count is not exceeded;
 * then creates/updates the submissions doc (taskId/taskTitle set,
 * status pending_review) that admin review already uses.
 * Resubmission is allowed only for a revision_requested submission
 * (body.submissionId, or the same post URL) and updates that doc.
 * Wallet addresses are never copied onto submission docs.
 *
 * Env vars (Vercel, never in code):
 *   FIREBASE_SERVICE_ACCOUNT — the Firebase service-account JSON
 *                             (project gen-lang-client-0498826206)
 */

const NOT_YOUR_POST = 'This post is not from your connected account';

interface ServiceAccount {
  client_email?: string;
  private_key?: string;
  private_key_id?: string;
  project_id?: string;
}

// OAuth2 access token for the service account (for Firestore REST
// reads/writes). Same pattern as api/firebase-token.ts.
async function getAccessToken(
  serviceAccount: ServiceAccount,
  attempts = 3,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const key = await importPKCS8(serviceAccount.private_key || '', 'RS256');
  const jwt = await new SignJWT({
    scope: 'https://www.googleapis.com/auth/cloud-platform',
  })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT', kid: serviceAccount.private_key_id || '' })
    .setIssuer(serviceAccount.client_email || '')
    .setSubject(serviceAccount.client_email || '')
    .setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  let lastErr: unknown = null;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion: jwt,
        }),
      });
      const data = await res.json();
      if (!res.ok)
        throw new Error('token exchange failed: ' + (data.error_description || data.error || res.status));
      return data.access_token as string;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
  throw lastErr;
}

function firestoreBase(projectId: string): string {
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
}

// Read one Firestore document via REST. Returns the raw fields map, or
// null when the document does not exist / cannot be read.
async function readDoc(
  accessToken: string,
  projectId: string,
  path: string,
): Promise<Record<string, unknown> | null> {
  const res = await fetch(`${firestoreBase(projectId)}/${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { fields?: Record<string, unknown> };
  return (data.fields as Record<string, unknown>) || null;
}

async function queryByCreatorUid(
  accessToken: string,
  projectId: string,
  collectionId: string,
  uid: string,
): Promise<{ id: string; fields: Record<string, unknown> }[]> {
  const res = await fetch(`${firestoreBase(projectId)}:runQuery`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'creatorUid' },
            op: 'EQUAL',
            value: { stringValue: uid },
          },
        },
        limit: 500,
      },
    }),
  });
  if (!res.ok) return [];
  const rows = (await res.json().catch(() => [])) as any[];
  return rows
    .filter((r) => r.document)
    .map((r) => ({
      id: String(r.document.name || '').split('/').pop() || '',
      fields: r.document.fields || {},
    }));
}

function stringField(fields: Record<string, unknown> | null, name: string): string {
  if (!fields) return '';
  const v = fields[name] as { stringValue?: unknown } | undefined;
  return typeof v?.stringValue === 'string' ? v.stringValue : '';
}

// The connected X handle, from the caller's own docs. Priority (same as
// the Join form): the xUsername field, else the synthetic
// {handle}@x.privy email. Returns '' when no connected handle is found.
function connectedHandleFromDocs(
  profileFields: Record<string, unknown> | null,
  userFields: Record<string, unknown> | null,
): string {
  const normalize = (h: string) => h.trim().replace(/^@/, '').toLowerCase();
  const fromField =
    stringField(profileFields, 'xUsername') ||
    stringField(userFields, 'xUsername');
  if (fromField) return normalize(fromField);
  const email =
    stringField(profileFields, 'email') || stringField(userFields, 'email');
  if (email.endsWith('@x.privy')) return normalize(email.replace(/@x\.privy$/, ''));
  return '';
}

// Accept only x.com / twitter.com status URLs. Returns the tweetId and
// the handle segment (when present), or null when the URL is not a
// status URL.
function parseStatusUrl(raw: string): { tweetId: string; handle: string } | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'x.com' && host !== 'twitter.com') return null;
  const m = url.pathname.match(/^\/([^/]+)\/status\/(\d+)/);
  if (!m) return null;
  return { handle: m[1].toLowerCase(), tweetId: m[2] };
}

interface MirrorTweet {
  authorHandle: string;
  views: number | null;
  likes: number | null;
  replies: number | null;
  reposts: number | null;
}

function asNonNegativeInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : null;
}

// Pull the author + metrics out of a mirror response, tolerating the
// `status` / `tweet` / top-level shapes. Returns null when the response
// carries no usable tweet.
function parseMirrorTweet(data: unknown): MirrorTweet | null {
  if (!data || typeof data !== 'object') return null;
  const root = data as Record<string, unknown>;
  const tweet = (root.status ?? root.tweet ?? root) as Record<string, unknown>;
  if (!tweet || typeof tweet !== 'object') return null;
  const author = (tweet.author ?? tweet.user ?? {}) as Record<string, unknown>;
  // FxTwitter: status.author.screen_name. VxTwitter: top-level
  // user_screen_name (no author object). Both verified live 2026-12-07.
  const authorHandle = String(
    author.screen_name ??
      author.username ??
      tweet.user_screen_name ??
      '',
  )
    .trim()
    .replace(/^@/, '')
    .toLowerCase();
  if (!authorHandle) return null;
  return {
    authorHandle,
    // FxTwitter reports views; VxTwitter does not — null, never 0.
    views: asNonNegativeInt(tweet.views),
    likes: asNonNegativeInt(tweet.likes ?? tweet.favorite_count),
    replies: asNonNegativeInt(tweet.replies ?? tweet.reply_count),
    // FxTwitter: reposts. VxTwitter: retweets.
    reposts: asNonNegativeInt(
      tweet.reposts ?? tweet.retweets ?? tweet.retweet_count,
    ),
  };
}

// Fetch one tweet from the mirrors: FxTwitter first (has views), then
// VxTwitter. Returns null when neither mirror answers with a tweet.
async function fetchTweet(
  tweetId: string,
  handle: string,
): Promise<{ tweet: MirrorTweet; source: string } | null> {
  try {
    const fx = await fetch(`https://api.fxtwitter.com/2/status/${tweetId}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    if (fx.ok) {
      const parsed = parseMirrorTweet(await fx.json().catch(() => null));
      if (parsed) return { tweet: parsed, source: 'fxtwitter' };
    }
  } catch {
    // Fall through to VxTwitter.
  }
  if (handle) {
    try {
      const vx = await fetch(
        `https://api.vxtwitter.com/${encodeURIComponent(handle)}/status/${tweetId}`,
        {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(15000),
        },
      );
      if (vx.ok) {
        const parsed = parseMirrorTweet(await vx.json().catch(() => null));
        if (parsed) return { tweet: parsed, source: 'vxtwitter' };
      }
    } catch {
      // No mirror answered.
    }
  }
  return null;
}

function firestoreValue(value: string | number | null): Record<string, unknown> {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'number') return { integerValue: String(Math.floor(value)) };
  return { stringValue: value };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT || '';
    if (!serviceAccountRaw) {
      return res.status(503).json({ error: 'Campaign post submission is not configured yet.' });
    }
    const serviceAccount = JSON.parse(serviceAccountRaw) as ServiceAccount;
    const projectId = serviceAccount.project_id || '';
    if (!serviceAccount.client_email || !serviceAccount.private_key || !projectId) {
      return res.status(503).json({ error: 'Campaign post submission is not configured yet.' });
    }

    // 1. Verify the caller's Firebase ID token — the UID comes from
    //    this token, never from the request body.
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : '';
    if (!idToken) {
      return res.status(401).json({ error: 'Sign in to submit a campaign post.' });
    }
    const jwks = createRemoteJWKSet(
      new URL(
        'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
      ),
    );
    let uid = '';
    try {
      const { payload } = await jwtVerify(idToken, jwks, {
        issuer: `https://securetoken.google.com/${projectId}`,
        audience: projectId,
        algorithms: ['RS256'],
      });
      uid = typeof payload.sub === 'string' ? payload.sub : '';
    } catch {
      return res.status(401).json({ error: 'Your session has expired. Sign in again.' });
    }
    if (!uid) {
      return res.status(401).json({ error: 'Invalid sign-in token.' });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const campaignId = typeof body?.campaignId === 'string' ? body.campaignId.trim() : '';
    const taskId = typeof body?.taskId === 'string' ? body.taskId.trim() : '';
    const resubmitId =
      typeof body?.submissionId === 'string' ? body.submissionId.trim() : '';
    const url = typeof body?.url === 'string' ? body.url.trim() : '';
    if (!campaignId || !url) {
      return res.status(400).json({ error: 'A campaign and an X post URL are required.' });
    }
    const parsed = parseStatusUrl(url);
    if (!parsed) {
      return res.status(400).json({ error: 'That is not a valid X post URL.' });
    }

    // 2. The caller's connected X handle, read server-side from their
    //    own profile/user docs. Never trust a browser-sent handle.
    const accessToken = await getAccessToken(serviceAccount);
    const [profileFields, userFields, creatorFields, campaignFields, campaignAppFields] =
      await Promise.all([
        readDoc(accessToken, projectId, `profiles/${uid}`),
        readDoc(accessToken, projectId, `users/${uid}`),
        readDoc(accessToken, projectId, `creators/${uid}`),
        readDoc(accessToken, projectId, `campaigns/${encodeURIComponent(campaignId)}`),
        // Doc ID format verified in firestoreService.applyToCampaign:
        // `${campaignId}_${creatorUid}`, status pending -> approved.
        readDoc(accessToken, projectId, `campaignApplications/${encodeURIComponent(`${campaignId}_${uid}`)}`),
      ]);
    if (!campaignAppFields || stringField(campaignAppFields, 'status') !== 'approved') {
      return res.status(403).json({
        error: 'You must be approved for this campaign before submitting a post.',
      });
    }
    // Only approved creators may submit, and only to a live campaign.
    if (!profileFields || stringField(profileFields, 'verificationStatus') !== 'approved') {
      return res.status(403).json({ error: 'Only approved creators can submit campaign posts.' });
    }
    if (!campaignFields || stringField(campaignFields, 'status') !== 'active') {
      return res.status(400).json({ error: 'This campaign is not active.' });
    }
    // Eligibility is re-checked at submission time (audience +
    // country/niche/min-followers rules), not only at apply time:
    // rules or the selected list may have changed since approval.
    // Followers come from the server-synced creators/{uid} doc.
    const subject = await loadEligibilitySubject(
      { accessToken, projectId },
      uid,
    );
    const eligibility = await checkCampaignEligibility(
      { accessToken, projectId },
      uid,
      campaignId,
      decodeFields(campaignFields),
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
    // Task submission checks (all server-side): task exists and
    // belongs to this campaign, deadline open, wallet on file,
    // no duplicate URL, postsRequired not exceeded. Resubmission
    // only for a revision_requested submission.
    let task: Record<string, any> | null = null;
    let taskSubmissions: { id: string; data: Record<string, any> }[] = [];
    let revisionTarget: { id: string; data: Record<string, any> } | null = null;
    if (taskId) {
      const [taskFields, privateFields, mySubs] = await Promise.all([
        readDoc(accessToken, projectId, `campaignTasks/${encodeURIComponent(taskId)}`),
        readDoc(accessToken, projectId, `profilePrivate/${encodeURIComponent(uid)}`),
        queryByCreatorUid(accessToken, projectId, 'submissions', uid),
      ]);
      if (!taskFields) {
        return res.status(404).json({ error: 'That campaign task was not found.' });
      }
      task = decodeFields(taskFields);
      if (task.campaignId !== campaignId) {
        return res.status(400).json({ error: 'That task does not belong to this campaign.' });
      }
      const deadlineRaw = typeof task.deadline === 'string' ? task.deadline : '';
      const deadlineMs = /^\d{4}-\d{2}-\d{2}$/.test(deadlineRaw)
        ? Date.parse(`${deadlineRaw}T23:59:59.999Z`)
        : Date.parse(deadlineRaw);
      if (!Number.isFinite(deadlineMs) || Date.now() > deadlineMs) {
        return res.status(400).json({ error: 'The deadline for this task has passed.' });
      }
      if (!stringField(privateFields, 'walletAddress').trim()) {
        return res.status(400).json({
          error: 'Add your USDC wallet address in your profile before submitting.',
          code: 'WALLET_REQUIRED',
        });
      }
      taskSubmissions = mySubs
        .map((d) => ({ id: d.id, data: decodeFields(d.fields as any) }))
        .filter((d) => d.data.taskId === taskId && d.data.campaignId === campaignId);
      const canonicalUrl = (u: unknown) =>
        typeof u === 'string' ? u.trim().toLowerCase().replace(/\/$/, '') : '';
      const tweetOf = (u: unknown) => {
        const m = canonicalUrl(u).match(/\/status\/(\d+)/);
        return m ? m[1] : '';
      };
      if (resubmitId) {
        revisionTarget =
          taskSubmissions.find((d) => d.id === resubmitId) || null;
        if (!revisionTarget || revisionTarget.data.status !== 'revision_requested') {
          return res.status(400).json({
            error: 'Only a submission with revision requested can be resubmitted.',
          });
        }
      }
      const duplicate = taskSubmissions.find(
        (d) =>
          tweetOf(d.data.postUrl) === parsed.tweetId &&
          d.id !== revisionTarget?.id,
      );
      if (duplicate) {
        if (duplicate.data.status === 'revision_requested' && !revisionTarget) {
          revisionTarget = duplicate;
        } else {
          return res.status(409).json({
            error: 'You already submitted this post for this task.',
          });
        }
      }
      if (!revisionTarget) {
        const postsRequired =
          typeof task.postsRequired === 'number' && task.postsRequired >= 1
            ? Math.floor(task.postsRequired)
            : 1;
        const activeCount = taskSubmissions.filter(
          (d) => d.data.status !== 'rejected',
        ).length;
        if (activeCount >= postsRequired) {
          return res.status(400).json({
            error: `This task requires ${postsRequired} post${postsRequired === 1 ? '' : 's'} and you have already submitted ${activeCount}.`,
          });
        }
      }
    }

    // The connected handle comes from the server-written creators doc
    // first (set from a verified X login, never client-editable); the
    // profile/user fields are self-editable and only a fallback.
    const serverHandle = stringField(creatorFields, 'xHandle')
      .trim().replace(/^@/, '').toLowerCase();
    const connectedHandle = serverHandle || connectedHandleFromDocs(profileFields, userFields);
    if (!connectedHandle) {
      return res.status(400).json({ error: 'Connect your X account before submitting a post.' });
    }

    // 3. Fetch the tweet from the mirrors and check authorship.
    const fetched = await fetchTweet(parsed.tweetId, parsed.handle);
    if (!fetched) {
      return res.status(502).json({ error: 'Could not read that post from X. Try again.' });
    }
    if (fetched.tweet.authorHandle !== connectedHandle) {
      return res.status(400).json({ error: NOT_YOUR_POST });
    }

    // 4a. Task submissions also create/update the submissions doc
    //     (the existing review flow). Deterministic ID per task+post
    //     prevents duplicate-URL races; revision resubmits update the
    //     same doc back to pending_review with history appended.
    let submissionResult: { id: string; status: string; taskId: string } | null =
      null;
    if (taskId && task) {
      const now = new Date();
      const historyEntry = {
        status: 'pending_review',
        timestamp: now.toISOString(),
        actor: connectedHandle,
        note: revisionTarget ? 'Revised and resubmitted by creator' : 'Initial submission',
      };
      const metricsFields = {
        verifiedViews: fetched.tweet.views ?? 0,
        verifiedLikes: fetched.tweet.likes ?? 0,
        verifiedComments: fetched.tweet.replies ?? 0,
        verifiedShares: fetched.tweet.reposts ?? 0,
        verifiedClicks: 0,
        verifiedEngagement:
          (fetched.tweet.likes ?? 0) +
          (fetched.tweet.replies ?? 0) +
          (fetched.tweet.reposts ?? 0),
      };
      const postUrl = `https://x.com/${fetched.tweet.authorHandle}/status/${parsed.tweetId}`;
      if (revisionTarget) {
        const prevHistory = Array.isArray(revisionTarget.data.statusHistory)
          ? revisionTarget.data.statusHistory.slice(-18)
          : [];
        const patch = {
          postUrl,
          status: 'pending_review',
          adminFeedback: '',
          statusHistory: [...prevHistory, historyEntry],
          ...metricsFields,
          updatedAt: now,
        };
        const mask = Object.keys(patch)
          .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
          .join('&');
        const patchRes = await fetch(
          `${firestoreBase(projectId)}/submissions/${encodeURIComponent(revisionTarget.id)}?${mask}`,
          {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ fields: encodeFields(patch) }),
          },
        );
        if (!patchRes.ok) {
          return res.status(502).json({ error: 'Could not save the submission. Try again.' });
        }
        submissionResult = {
          id: revisionTarget.id,
          status: 'pending_review',
          taskId,
        };
      } else {
        const submissionId = `sub_${taskId}_${parsed.tweetId}`.replace(
          /[^A-Za-z0-9_-]/g,
          '_',
        );
        const campaign = decodeFields(campaignFields);
        const profile = decodeFields(profileFields);
        const doc = {
          submissionId,
          campaignId,
          campaignTitle:
            typeof campaign.title === 'string' ? campaign.title : campaignId,
          taskId,
          taskTitle: typeof task.title === 'string' ? task.title : '',
          creatorUid: uid,
          creatorName:
            typeof profile.displayName === 'string' && profile.displayName
              ? profile.displayName
              : connectedHandle,
          creatorUsername:
            typeof profile.username === 'string' && profile.username
              ? profile.username
              : connectedHandle,
          postUrl,
          platform: 'X',
          status: 'pending_review',
          statusHistory: [historyEntry],
          ...metricsFields,
          createdAt: now,
          updatedAt: now,
        };
        const createSubRes = await fetch(
          `${firestoreBase(projectId)}/submissions?documentId=${encodeURIComponent(submissionId)}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ fields: encodeFields(doc) }),
          },
        );
        if (createSubRes.status === 409) {
          return res.status(409).json({
            error: 'You already submitted this post for this task.',
          });
        }
        if (!createSubRes.ok) {
          return res.status(502).json({ error: 'Could not save the submission. Try again.' });
        }
        submissionResult = { id: submissionId, status: 'pending_review', taskId };
      }
    }

    // 4b. Write the campaignPosts doc with the service account. Metrics
    //    come only from the mirror response above — the browser sends
    //    no metrics, and there is no client-writable metrics path.
    const docId = `${campaignId}_${parsed.tweetId}`.replace(/[^A-Za-z0-9_-]/g, '_');
    const nowIso = new Date().toISOString();
    const fields = {
      campaignId: firestoreValue(campaignId),
      creatorUid: firestoreValue(uid),
      tweetId: firestoreValue(parsed.tweetId),
      url: firestoreValue(`https://x.com/${fetched.tweet.authorHandle}/status/${parsed.tweetId}`),
      status: firestoreValue('submitted'),
      ...(taskId ? { taskId: firestoreValue(taskId) } : {}),
      metrics: {
        mapValue: {
          fields: {
            views: firestoreValue(fetched.tweet.views),
            likes: firestoreValue(fetched.tweet.likes),
            replies: firestoreValue(fetched.tweet.replies),
            reposts: firestoreValue(fetched.tweet.reposts),
            fetchedAt: firestoreValue(nowIso),
            source: firestoreValue(fetched.source),
          },
        },
      },
      createdAt: firestoreValue(nowIso),
    };
    const docPath = `campaignPosts/${docId}`;
    const createRes = await fetch(
      `${firestoreBase(projectId)}/campaignPosts?documentId=${encodeURIComponent(docId)}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ fields }),
      },
    );
    if (!createRes.ok && createRes.status === 409) {
      // Already submitted before. Refresh ONLY the metrics (updateMask)
      // and only for the original submitter: a resubmission must never
      // reset a reviewed status (rejected/approved back to submitted)
      // or transfer the post to a different creator.
      const existingFields = await readDoc(accessToken, projectId, docPath);
      if (!existingFields || stringField(existingFields, 'creatorUid') !== uid) {
        return res.status(409).json({ error: 'This post was already submitted.' });
      }
      const mask = 'updateMask.fieldPaths=metrics';
      await fetch(`${firestoreBase(projectId)}/${docPath}?${mask}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ fields: { metrics: fields.metrics } }),
      });
      const existingStatus = stringField(existingFields, 'status') || 'submitted';
      return res.status(200).json({
        submission: submissionResult,
        post: {
          id: docId,
          campaignId,
          creatorUid: uid,
          tweetId: parsed.tweetId,
          url: `https://x.com/${fetched.tweet.authorHandle}/status/${parsed.tweetId}`,
          status: existingStatus,
          metrics: {
            views: fetched.tweet.views,
            likes: fetched.tweet.likes,
            replies: fetched.tweet.replies,
            reposts: fetched.tweet.reposts,
            fetchedAt: nowIso,
            source: fetched.source,
          },
        },
      });
    } else if (!createRes.ok) {
      return res.status(502).json({ error: 'Could not save the campaign post. Try again.' });
    }

    return res.status(200).json({
      submission: submissionResult,
      post: {
        id: docId,
        campaignId,
        creatorUid: uid,
        tweetId: parsed.tweetId,
        url: `https://x.com/${fetched.tweet.authorHandle}/status/${parsed.tweetId}`,
        status: 'submitted',
        metrics: {
          views: fetched.tweet.views,
          likes: fetched.tweet.likes,
          replies: fetched.tweet.replies,
          reposts: fetched.tweet.reposts,
          fetchedAt: nowIso,
          source: fetched.source,
        },
      },
    });
  } catch (err) {
    console.error('submit-campaign-post error:', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Could not submit this post. Please try again.' });
  }
}

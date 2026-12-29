import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from 'jose';
import {
  allocatePayout,
  computePayoutBalance,
  type PayoutRequestLike,
  type PayoutReward,
} from './_lib/payout.js';

/**
 * POST /api/create-payout-request
 *
 * The ONLY way a payout request is created (direct client creates are
 * blocked in firestore.rules). Verifies the caller's Firebase ID
 * token, enforces the 10 USDC minimum, and checks the available
 * balance server-side before writing payoutRequests/{id} as pending.
 *
 * Available balance (api/_lib/payout.ts, unit-tested):
 *   sum(rewards approved + paid) - sum(requests pending+approved+paid),
 *   excluding rewards paid directly without a covering request.
 * Each request stores coveredRewardIds + rewardAllocations (oldest
 * approved rewards first) so a payout is never counted/paid twice.
 * Reads + create run in one Firestore transaction, so parallel
 * requests cannot overdraw.
 *
 * Env: FIREBASE_SERVICE_ACCOUNT (same as other api routes).
 */

const MIN_USDC = 10;

interface ServiceAccount {
  client_email?: string;
  private_key?: string;
  private_key_id?: string;
  project_id?: string;
}

async function getAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const key = await importPKCS8(sa.private_key || '', 'RS256');
  const jwt = await new SignJWT({ scope: 'https://www.googleapis.com/auth/cloud-platform' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT', kid: sa.private_key_id || '' })
    .setIssuer(sa.client_email || '')
    .setSubject(sa.client_email || '')
    .setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('token exchange failed');
  return data.access_token as string;
}

function base(projectId: string): string {
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
}

function numField(fields: Record<string, any> | undefined, name: string): number {
  const v = fields?.[name];
  const n = Number(v?.integerValue ?? v?.doubleValue ?? 0);
  return Number.isFinite(n) ? n : 0;
}
function strField(fields: Record<string, any> | undefined, name: string): string {
  const v = fields?.[name]?.stringValue;
  return typeof v === 'string' ? v : '';
}

function strArrayField(fields: Record<string, any> | undefined, name: string): string[] {
  const values = fields?.[name]?.arrayValue?.values;
  if (!Array.isArray(values)) return [];
  return values
    .map((v: any) => (typeof v?.stringValue === 'string' ? v.stringValue : ''))
    .filter(Boolean);
}
function allocationsField(
  fields: Record<string, any> | undefined,
): { rewardId: string; amount: number }[] {
  const values = fields?.rewardAllocations?.arrayValue?.values;
  if (!Array.isArray(values)) return [];
  return values
    .map((v: any) => {
      const f = v?.mapValue?.fields || {};
      return { rewardId: strField(f, 'rewardId'), amount: numField(f, 'amount') };
    })
    .filter((a) => a.rewardId && a.amount > 0);
}
function createdAtField(fields: Record<string, any> | undefined): string {
  const v = fields?.createdAt;
  return typeof v?.timestampValue === 'string'
    ? v.timestampValue
    : typeof v?.stringValue === 'string'
      ? v.stringValue
      : '';
}

async function queryByCreator(
  token: string,
  projectId: string,
  collectionId: string,
  uid: string,
  transaction: string,
): Promise<{ id: string; fields: Record<string, any> }[]> {
  const res = await fetch(`${base(projectId)}:runQuery`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      transaction,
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
  if (!res.ok) throw new Error(`query ${collectionId} failed`);
  const rows = (await res.json()) as any[];
  return rows
    .filter((r) => r.document)
    .map((r) => ({
      id: String(r.document.name || '').split('/').pop() || '',
      fields: r.document.fields || {},
    }));
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT || '';
    if (!raw) return res.status(503).json({ error: 'Payouts are not configured yet.' });
    const sa = JSON.parse(raw) as ServiceAccount;
    const projectId = sa.project_id || '';
    if (!sa.client_email || !sa.private_key || !projectId) {
      return res.status(503).json({ error: 'Payouts are not configured yet.' });
    }

    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!idToken) return res.status(401).json({ error: 'Sign in to request a payout.' });
    const jwks = createRemoteJWKSet(
      new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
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
    if (!uid) return res.status(401).json({ error: 'Invalid sign-in token.' });

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const amount = Math.floor(Number(body?.amount));
    const walletAddress = typeof body?.walletAddress === 'string' ? body.walletAddress.trim() : '';
    if (!Number.isFinite(amount) || amount < MIN_USDC) {
      return res.status(400).json({ error: `Minimum withdrawal is ${MIN_USDC} USDC.` });
    }
    if (walletAddress.length < 20 || walletAddress.length > 100) {
      return res.status(400).json({ error: 'Add your USDC payout wallet address first.' });
    }

    const token = await getAccessToken(sa);
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

    // One transaction: read rewards + requests, check balance, create
    // the request. Parallel requests contend on the same reads, so
    // Firestore aborts one instead of letting both overdraw; retry the
    // whole transaction once on contention (409 / ABORTED).
    for (let attempt = 0; attempt < 2; attempt++) {
      const beginRes = await fetch(`${base(projectId)}:beginTransaction`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ options: { readWrite: {} } }),
      });
      if (!beginRes.ok) throw new Error('beginTransaction failed');
      const { transaction } = (await beginRes.json()) as { transaction: string };
      const rollback = async () => {
        await fetch(`${base(projectId)}:rollback`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ transaction }),
        }).catch(() => undefined);
      };

      try {
        const [rewards, requests, profileRes] = await Promise.all([
          queryByCreator(token, projectId, 'rewards', uid, transaction),
          queryByCreator(token, projectId, 'payoutRequests', uid, transaction),
          fetch(
            `${base(projectId)}/profiles/${encodeURIComponent(uid)}?transaction=${encodeURIComponent(transaction)}`,
            { headers: { Authorization: `Bearer ${token}` } },
          ),
        ]);
        const rewardLikes: PayoutReward[] = rewards.map((d) => ({
          id: strField(d.fields, 'rewardId') || d.id,
          amount: numField(d.fields, 'amount'),
          status: strField(d.fields, 'status'),
          createdAt: createdAtField(d.fields),
        }));
        const requestLikes: PayoutRequestLike[] = requests.map((d) => ({
          id: strField(d.fields, 'payoutId') || d.id,
          amount: numField(d.fields, 'amount'),
          status: strField(d.fields, 'status'),
          coveredRewardIds: strArrayField(d.fields, 'coveredRewardIds'),
          rewardAllocations: allocationsField(d.fields),
          createdAt: createdAtField(d.fields),
        }));
        const { available } = computePayoutBalance(rewardLikes, requestLikes);
        const allocations = allocatePayout(rewardLikes, requestLikes, amount);
        if (!allocations) {
          await rollback();
          return res.status(400).json({
            error: `Insufficient available balance. You can withdraw up to ${Math.max(0, Math.floor(available))} USDC.`,
          });
        }

        let creatorName = '';
        if (profileRes.ok) {
          const doc = (await profileRes.json()) as any;
          creatorName = strField(doc.fields, 'displayName');
        }
        const payoutId = `payout_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        const now = new Date().toISOString();
        const fields = {
          payoutId: { stringValue: payoutId },
          creatorUid: { stringValue: uid },
          creatorName: { stringValue: creatorName },
          amount: { integerValue: String(amount) },
          currency: { stringValue: 'USDC' },
          walletAddress: { stringValue: walletAddress },
          status: { stringValue: 'pending' },
          coveredRewardIds: {
            arrayValue: {
              values: allocations.map((a) => ({ stringValue: a.rewardId })),
            },
          },
          rewardAllocations: {
            arrayValue: {
              values: allocations.map((a) => ({
                mapValue: {
                  fields: {
                    rewardId: { stringValue: a.rewardId },
                    amount: { integerValue: String(a.amount) },
                  },
                },
              })),
            },
          },
          createdAt: { timestampValue: now },
          updatedAt: { timestampValue: now },
        };
        const commitRes = await fetch(`${base(projectId)}:commit`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            transaction,
            writes: [
              {
                update: {
                  name: `projects/${projectId}/databases/(default)/documents/payoutRequests/${payoutId}`,
                  fields,
                },
                currentDocument: { exists: false },
              },
            ],
          }),
        });
        if (commitRes.ok) {
          return res.status(200).json({ payoutId, amount, availableAfter: available - amount });
        }
        const commitBody = await commitRes.text().catch(() => '');
        const contended =
          commitRes.status === 409 || commitBody.includes('ABORTED');
        if (contended && attempt === 0) continue; // retry once, fresh reads
        if (contended) {
          return res.status(409).json({
            error: 'Another payout request is being processed. Try again in a moment.',
          });
        }
        console.error('create-payout-request commit failed:', commitRes.status, commitBody);
        return res.status(502).json({ error: 'Could not create the payout request. Try again.' });
      } catch (err) {
        await rollback();
        throw err;
      }
    }
    return res.status(409).json({
      error: 'Another payout request is being processed. Try again in a moment.',
    });
  } catch (err) {
    console.error('create-payout-request error:', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Could not create the payout request. Please try again.' });
  }
}

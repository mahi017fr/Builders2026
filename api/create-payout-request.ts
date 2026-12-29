import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from 'jose';

/**
 * POST /api/create-payout-request
 *
 * The ONLY way a payout request is created (direct client creates are
 * blocked in firestore.rules). Verifies the caller's Firebase ID
 * token, enforces the 10 USDC minimum, and checks the available
 * balance server-side before writing payoutRequests/{id} as pending.
 *
 * Available balance formula (conservative):
 *   sum(rewards where creatorUid = uid AND status = 'approved')
 *   - sum(payoutRequests where creatorUid = uid AND status IN ('pending','approved','paid'))
 * 'pending' rewards are NOT yet payable; 'paid' rewards were already
 * paid out (directly or via a request), so neither counts. A pending
 * request reserves its amount so the same balance cannot be
 * requested twice.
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

async function queryByCreator(
  token: string,
  projectId: string,
  collectionId: string,
  uid: string,
): Promise<Record<string, any>[]> {
  const res = await fetch(`${base(projectId)}:runQuery`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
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
  if (!res.ok) throw new Error(`query ${collectionId} failed`);
  const rows = (await res.json()) as any[];
  return rows.filter((r) => r.document).map((r) => r.document.fields || {});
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
    const [rewards, requests, profileRes] = await Promise.all([
      queryByCreator(token, projectId, 'rewards', uid),
      queryByCreator(token, projectId, 'payoutRequests', uid),
      fetch(`${base(projectId)}/profiles/${encodeURIComponent(uid)}`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ]);
    const approved = rewards
      .filter((f) => strField(f, 'status') === 'approved')
      .reduce((sum, f) => sum + numField(f, 'amount'), 0);
    const reserved = requests
      .filter((f) => ['pending', 'approved', 'paid'].includes(strField(f, 'status')))
      .reduce((sum, f) => sum + numField(f, 'amount'), 0);
    const available = approved - reserved;
    if (amount > available) {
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
      createdAt: { timestampValue: now },
      updatedAt: { timestampValue: now },
    };
    const createRes = await fetch(
      `${base(projectId)}/payoutRequests?documentId=${encodeURIComponent(payoutId)}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields }),
      },
    );
    if (!createRes.ok) {
      return res.status(502).json({ error: 'Could not create the payout request. Try again.' });
    }
    return res.status(200).json({ payoutId, amount, availableAfter: available - amount });
  } catch (err) {
    console.error('create-payout-request error:', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Could not create the payout request. Please try again.' });
  }
}

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from 'jose';

// Public Firebase project id (same value shipped to the browser in
// firebase-applet-config.json). Kept as a constant: reading that JSON
// file at runtime depends on Vercel file tracing including it in the
// function bundle, which is not guaranteed.
const FALLBACK_PROJECT_ID = 'gen-lang-client-0498826206';

/**
 * POST /api/moderator-accounts
 *
 * Owner-only moderator account management. Passwords go straight to
 * Firebase Auth through the Identity Toolkit Admin API and are never
 * stored in Firestore or logged. Firestore only stores the moderator
 * profile (username/display name/permissions/active) and a username
 * uniqueness document, both written here with the service account.
 */

const OWNER_ADMIN_EMAIL = 'mahimahi2009ma@gmail.com';
const PERMISSIONS = new Set([
  'overview.view', 'creator_apps.review', 'creators.manage', 'creators.metrics',
  'site.metrics', 'projects.manage', 'project_apps.review', 'campaigns.manage',
  'campaign_apps.review', 'submissions.review', 'analytics.view',
  'leaderboard.view', 'rewards.manage', 'notifications.manage',
  'settings.manage', 'audit.view',
  // moderators.manage is intentionally not grantable to moderators.
]);

type ServiceAccount = {
  project_id?: string;
  client_email?: string;
  private_key?: string;
  private_key_id?: string;
};

function parseServiceAccount(): ServiceAccount {
  let raw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!raw) {
    throw Object.assign(
      new Error('Moderator service is not configured (missing server credential).'),
      { status: 503 }
    );
  }
  // Tolerate a value pasted with surrounding quotes or base64-encoded,
  // the same shapes the creator-stats sync had to survive.
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    raw = raw.slice(1, -1).trim();
  }
  let parsed: ServiceAccount;
  try {
    parsed = JSON.parse(raw) as ServiceAccount;
  } catch {
    try {
      parsed = JSON.parse(Buffer.from(raw, 'base64').toString('utf8')) as ServiceAccount;
    } catch {
      throw Object.assign(
        new Error('Moderator service credential is not valid JSON. Replace it in Vercel env vars.'),
        { status: 503 }
      );
    }
  }
  if (parsed.private_key) parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
  if (!parsed.client_email || !parsed.private_key) {
    throw Object.assign(
      new Error('Moderator service credential is incomplete. Replace it in Vercel env vars.'),
      { status: 503 }
    );
  }
  return parsed;
}

async function getAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const key = await importPKCS8(sa.private_key || '', 'RS256');
  const jwt = await new SignJWT({
    scope: 'https://www.googleapis.com/auth/cloud-platform https://www.googleapis.com/auth/identitytoolkit',
  })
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
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const detail = data?.error_description || data?.error || `HTTP ${res.status}`;
    throw Object.assign(new Error(`Could not authenticate the server account: ${detail}`), { status: 502 });
  }
  return data.access_token as string;
}

async function verifyOwner(req: VercelRequest, projectId: string) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) throw Object.assign(new Error('Sign in as the owner admin first'), { status: 401 });
  const jwks = createRemoteJWKSet(
    new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
  );
  let payload: Record<string, unknown>;
  try {
    ({ payload } = await jwtVerify(token, jwks, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ['RS256'],
    }));
  } catch {
    throw Object.assign(
      new Error('Owner session is invalid or expired. Sign out and sign in again.'),
      { status: 401 }
    );
  }
  if (payload.email !== OWNER_ADMIN_EMAIL || payload.email_verified !== true) {
    throw Object.assign(new Error('Only the owner admin can manage moderators'), { status: 403 });
  }
  return { uid: String(payload.sub || ''), email: String(payload.email) };
}

function encodeValue(value: unknown): any {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === 'object') {
    return { mapValue: { fields: Object.fromEntries(Object.entries(value as any).map(([k, v]) => [k, encodeValue(v)])) } };
  }
  return { stringValue: String(value) };
}

function decodeValue(value: any): any {
  if (!value || typeof value !== 'object') return null;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in value) return decodeFields(value.mapValue.fields || {});
  return null;
}

function decodeFields(fields: Record<string, any>) {
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decodeValue(v)]));
}

class FirestoreRest {
  constructor(private token: string, private projectId: string) {}
  private url(path: string) {
    return `https://firestore.googleapis.com/v1/projects/${this.projectId}/databases/(default)/documents/${path}`;
  }
  async get(path: string) {
    const res = await fetch(this.url(path), { headers: { Authorization: `Bearer ${this.token}` } });
    if (res.status === 404) return null;
    const data = await res.json();
    if (!res.ok) throw Object.assign(new Error(`Firestore read failed (${res.status}): ${data?.error?.message || res.statusText}`), { status: 502 });
    return decodeFields(data.fields || {});
  }
  async list(collection: string) {
    const res = await fetch(`${this.url(collection)}?pageSize=200`, {
      headers: { Authorization: `Bearer ${this.token}` },
    });
    const data = await res.json();
    if (!res.ok) throw Object.assign(new Error(`Firestore list failed (${res.status}): ${data?.error?.message || res.statusText}`), { status: 502 });
    return (data.documents || []).map((d: any) => decodeFields(d.fields || {}));
  }
  async set(path: string, fields: Record<string, unknown>, mustNotExist = false) {
    const suffix = mustNotExist ? '?currentDocument.exists=false' : '';
    const res = await fetch(this.url(path) + suffix, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, encodeValue(v)])),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(`Firestore write failed (${res.status}): ${data?.error?.message || res.statusText}`), { status: 502 });
    return data;
  }
  async delete(path: string) {
    const res = await fetch(this.url(path), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${this.token}` },
    });
    if (!res.ok && res.status !== 404) throw Object.assign(new Error(`Firestore delete failed (${res.status})`), { status: 502 });
  }
}

async function identityRequest(token: string, url: string, body: Record<string, unknown>) {
  // Admin Identity Toolkit calls authenticate with the service-account
  // OAuth token alone. Do NOT append the web API key: a referrer- or
  // API-restricted web key makes Google reject the server call (403)
  // even though the OAuth credential is valid.
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      data?.error?.message || data?.error?.errors?.[0]?.message || res.statusText || 'request failed';
    throw Object.assign(new Error(`Firebase Auth request failed (${res.status}): ${message}`), {
      status: res.status === 400 ? 400 : 502,
    });
  }
  return data;
}

function cleanPermissions(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.filter((p): p is string => typeof p === 'string' && PERMISSIONS.has(p)))];
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  let actionForLog = 'unknown';
  try {
    const sa = parseServiceAccount();
    const projectId = sa.project_id || FALLBACK_PROJECT_ID;
    const owner = await verifyOwner(req, projectId);
    const accessToken = await getAccessToken(sa);
    const db = new FirestoreRest(accessToken, projectId);
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const action = String(body.action || 'list');
    actionForLog = action;

    const audit = async (auditAction: string, targetId: string) => {
      const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      await db.set(`adminLogs/${logId}`, {
        logId,
        actorUid: owner.uid,
        actorEmail: owner.email,
        action: auditAction,
        targetCollection: 'moderatorProfiles',
        targetId,
        createdAt: new Date(),
      }).catch(() => undefined);
    };

    if (action === 'list') {
      const moderators = await db.list('moderatorProfiles');
      moderators.sort((a: any, b: any) => String(a.username).localeCompare(String(b.username)));
      return res.status(200).json({ moderators });
    }

    if (action === 'create') {
      const username = String(body.username || '').trim().toLowerCase().replace(/^@/, '');
      const displayName = String(body.displayName || '').trim();
      const password = String(body.password || '');
      const fullControl = body.fullControl === true;
      const permissions = fullControl ? [...PERMISSIONS] : cleanPermissions(body.permissions);
      if (!/^[a-z][a-z0-9_-]{2,31}$/.test(username)) {
        return res.status(400).json({ error: 'Username must be 3-32 characters: lowercase letters, numbers, _ or -, starting with a letter.' });
      }
      if (displayName.length < 2 || displayName.length > 80) {
        return res.status(400).json({ error: 'Display name must be 2-80 characters.' });
      }
      if (password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters.' });
      }
      if (await db.get(`moderatorUsernames/${username}`)) {
        return res.status(409).json({ error: 'That moderator username is already taken.' });
      }
      const email = `${username}@moderator.akatsukilabs.app`;
      const created = await identityRequest(
        accessToken,
        `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts`,
        { email, password, displayName, emailVerified: true, disabled: false }
      );
      const uid = String(created.localId || '');
      if (!uid) throw new Error('Firebase Auth did not return a moderator UID');
      const now = new Date();
      try {
        await db.set(`moderatorUsernames/${username}`, { username, uid, createdAt: now }, true);
        await db.set(`moderatorProfiles/${uid}`, {
          uid, username, displayName, permissions, fullControl, active: true,
          createdBy: owner.uid, createdAt: now, updatedAt: now,
        });
        await db.set(`users/${uid}`, {
          uid, email, displayName, role: 'moderator', accountStatus: 'active',
          creatorStatus: 'none', createdAt: now, updatedAt: now,
        });
      } catch (err) {
        await identityRequest(
          accessToken,
          `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:delete`,
          { localId: uid }
        ).catch(() => undefined);
        await db.delete(`moderatorUsernames/${username}`).catch(() => undefined);
        await db.delete(`moderatorProfiles/${uid}`).catch(() => undefined);
        await db.delete(`users/${uid}`).catch(() => undefined);
        throw err;
      }
      await audit('moderator.create', uid);
      return res.status(201).json({ moderator: { uid, username, displayName, permissions, fullControl, active: true } });
    }

    const uid = String(body.uid || '');
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) {
      return res.status(400).json({ error: 'Missing moderator UID.' });
    }
    const profile = await db.get(`moderatorProfiles/${uid}`);
    if (!profile) return res.status(404).json({ error: 'Moderator not found.' });

    if (action === 'update') {
      const displayName = String(body.displayName || profile.displayName || '').trim();
      const fullControl = body.fullControl === true;
      const permissions = fullControl ? [...PERMISSIONS] : cleanPermissions(body.permissions);
      const active = body.active !== false;
      if (displayName.length < 2 || displayName.length > 80) {
        return res.status(400).json({ error: 'Display name must be 2-80 characters.' });
      }
      await identityRequest(
        accessToken,
        `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:update`,
        { localId: uid, displayName, disableUser: !active, emailVerified: true }
      );
      const now = new Date();
      await db.set(`moderatorProfiles/${uid}`, { ...profile, displayName, permissions, fullControl, active, updatedAt: now });
      const userDoc = await db.get(`users/${uid}`);
      if (userDoc) {
        await db.set(`users/${uid}`, {
          ...userDoc, displayName,
          accountStatus: active ? 'active' : 'suspended', updatedAt: now,
        });
      }
      await audit(active ? 'moderator.update' : 'moderator.disable', uid);
      return res.status(200).json({ ok: true });
    }

    if (action === 'resetPassword') {
      const password = String(body.password || '');
      if (password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters.' });
      }
      await identityRequest(
        accessToken,
        `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:update`,
        { localId: uid, password }
      );
      await audit('moderator.password_reset', uid);
      return res.status(200).json({ ok: true });
    }

    if (action === 'delete') {
      await identityRequest(
        accessToken,
        `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:delete`,
        { localId: uid }
      );
      await db.delete(`moderatorProfiles/${uid}`);
      await db.delete(`moderatorUsernames/${profile.username}`);
      await db.delete(`users/${uid}`);
      await audit('moderator.delete', uid);
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Unknown moderator action.' });
  } catch (err: any) {
    const status = Number(err?.status) || 500;
    // Log the stage + upstream message only — never the request body,
    // password, or tokens. Previously this catch swallowed the real
    // error, so runtime logs were empty and the toast was generic.
    console.error('[moderator-accounts]', actionForLog, status, err?.message || err);
    return res.status(status).json({
      error: err?.message || 'Moderator account service failed. Please try again.',
    });
  }
}

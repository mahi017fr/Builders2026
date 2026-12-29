import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from 'jose';

/**
 * Shared server helpers for the campaign APIs
 * (campaign-eligibility, apply-campaign, completed-campaigns and the
 * eligibility re-check in submit-campaign-post).
 *
 * Security model:
 *   - The caller UID always comes from a verified Firebase ID token.
 *   - The selected-creator list lives in campaignAudience/{campaignId}
 *     (staff-only in firestore.rules) and is read here with the
 *     service account; it is never returned to a creator.
 *   - Followers come only from the server-synced
 *     creators/{uid}.profile.followers — never from the request body.
 *   - Country/niche come from profiles/{uid} (staff-controlled after
 *     approval; creators cannot edit them — see firestore.rules).
 *
 * Env: FIREBASE_SERVICE_ACCOUNT (same as the other api routes).
 */

export interface ServiceAccount {
  client_email?: string;
  private_key?: string;
  private_key_id?: string;
  project_id?: string;
}

export interface ServerContext {
  accessToken: string;
  projectId: string;
}

export function loadServiceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT || '';
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw) as ServiceAccount;
    if (!sa.client_email || !sa.private_key || !sa.project_id) return null;
    return sa;
  } catch {
    return null;
  }
}

async function getAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const key = await importPKCS8(sa.private_key || '', 'RS256');
  const jwt = await new SignJWT({
    scope: 'https://www.googleapis.com/auth/cloud-platform',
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
  const data = await res.json();
  if (!res.ok) throw new Error('token exchange failed');
  return data.access_token as string;
}

export async function serverContext(sa: ServiceAccount): Promise<ServerContext> {
  return { accessToken: await getAccessToken(sa), projectId: sa.project_id || '' };
}

/** Verify the Authorization: Bearer Firebase ID token. Returns uid or null. */
export async function verifyCallerUid(
  authHeader: string | undefined,
  projectId: string,
): Promise<string | null> {
  const idToken = (authHeader || '').startsWith('Bearer ')
    ? (authHeader || '').slice('Bearer '.length).trim()
    : '';
  if (!idToken) return null;
  const jwks = createRemoteJWKSet(
    new URL(
      'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
    ),
  );
  try {
    const { payload } = await jwtVerify(idToken, jwks, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ['RS256'],
    });
    return typeof payload.sub === 'string' && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
}

export function firestoreBase(projectId: string): string {
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
}

export type Fields = Record<string, any>;

/** Read one doc's raw fields map, or null when missing/unreadable. */
export async function readDoc(
  ctx: ServerContext,
  path: string,
): Promise<Fields | null> {
  const res = await fetch(`${firestoreBase(ctx.projectId)}/${path}`, {
    headers: { Authorization: `Bearer ${ctx.accessToken}` },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { fields?: Fields };
  return data.fields || null;
}

/**
 * List a whole collection (paginated, capped). Used for the public
 * completed-campaign results aggregation; collections here are small.
 */
export async function listCollection(
  ctx: ServerContext,
  collectionId: string,
  cap = 2000,
): Promise<{ id: string; fields: Fields }[]> {
  const out: { id: string; fields: Fields }[] = [];
  let pageToken = '';
  while (out.length < cap) {
    const params = new URLSearchParams({ pageSize: '300' });
    if (pageToken) params.set('pageToken', pageToken);
    const res = await fetch(
      `${firestoreBase(ctx.projectId)}/${collectionId}?${params.toString()}`,
      { headers: { Authorization: `Bearer ${ctx.accessToken}` } },
    );
    if (!res.ok) break;
    const data = (await res.json()) as {
      documents?: { name: string; fields?: Fields }[];
      nextPageToken?: string;
    };
    for (const doc of data.documents || []) {
      out.push({ id: doc.name.split('/').pop() || '', fields: doc.fields || {} });
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return out.slice(0, cap);
}

// ---- Firestore REST value decoding ----

export function decodeValue(v: any): any {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
  return null;
}

export function decodeFields(fields: Fields | null): Record<string, any> {
  const out: Record<string, any> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) out[k] = decodeValue(v);
  return out;
}

export function stringField(fields: Fields | null, name: string): string {
  const v = fields?.[name];
  return typeof v?.stringValue === 'string' ? v.stringValue : '';
}

export function encodeValue(value: unknown): Record<string, unknown> {
  if (value === null || value === undefined) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(encodeValue) } };
  }
  if (typeof value === 'object') {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = encodeValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

export function encodeFields(
  obj: Record<string, unknown>,
): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = encodeValue(v);
  }
  return fields;
}

/** Create a doc; returns HTTP status (409 = already exists). */
export async function createDoc(
  ctx: ServerContext,
  collectionId: string,
  docId: string,
  obj: Record<string, unknown>,
): Promise<number> {
  const res = await fetch(
    `${firestoreBase(ctx.projectId)}/${collectionId}?documentId=${encodeURIComponent(docId)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ctx.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields: encodeFields(obj) }),
    },
  );
  return res.status;
}

/** Patch selected fields of an existing doc (updateMask). */
export async function patchDoc(
  ctx: ServerContext,
  path: string,
  obj: Record<string, unknown>,
): Promise<number> {
  const mask = Object.keys(obj)
    .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
    .join('&');
  const res = await fetch(`${firestoreBase(ctx.projectId)}/${path}?${mask}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${ctx.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: encodeFields(obj) }),
  });
  return res.status;
}

// ---- Eligibility (server-authoritative mirror of
//      src/lib/campaignEligibility.ts evaluateEligibility) ----

export interface EligibilityResult {
  eligible: boolean;
  reason: string | null;
}

const norm = (v: unknown) =>
  typeof v === 'string' ? v.trim().toLowerCase() : '';

export function evaluateEligibilityServer(
  campaign: Record<string, any>,
  subject: {
    approved: boolean;
    country?: string | null;
    niche?: string | null;
    followers?: number | null;
    selected?: boolean;
  },
): EligibilityResult {
  if (!subject.approved) {
    return { eligible: false, reason: 'Approved creators only' };
  }
  if (campaign.audienceType === 'selected' && !subject.selected) {
    return { eligible: false, reason: 'Selected creators only' };
  }
  const rules = (campaign.eligibilityRules || {}) as Record<string, any>;
  const countries: string[] = Array.isArray(rules.countries)
    ? rules.countries.filter(Boolean)
    : [];
  if (countries.length > 0) {
    const mine = norm(subject.country);
    if (!mine || !countries.some((c) => norm(c) === mine)) {
      return { eligible: false, reason: 'Country not eligible' };
    }
  }
  const niches: string[] = Array.isArray(rules.niches)
    ? rules.niches.filter(Boolean)
    : [];
  if (niches.length > 0) {
    const mine = norm(subject.niche);
    if (!mine || !niches.some((n) => norm(n) === mine)) {
      return { eligible: false, reason: 'Niche not eligible' };
    }
  }
  const minFollowers =
    typeof rules.minFollowers === 'number' ? rules.minFollowers : 0;
  if (minFollowers > 0) {
    if (subject.followers === null || subject.followers === undefined) {
      return { eligible: false, reason: 'Follower data unavailable' };
    }
    if (subject.followers < minFollowers) {
      return {
        eligible: false,
        reason: `Minimum ${minFollowers.toLocaleString()} followers`,
      };
    }
  }
  return { eligible: true, reason: null };
}

/**
 * Load everything needed to judge one creator against campaigns:
 * profile (approval/country/niche) + server-synced followers.
 */
export async function loadEligibilitySubject(
  ctx: ServerContext,
  uid: string,
): Promise<{
  approved: boolean;
  country: string | null;
  niche: string | null;
  followers: number | null;
  profile: Record<string, any> | null;
}> {
  const [profileFields, creatorFields] = await Promise.all([
    readDoc(ctx, `profiles/${encodeURIComponent(uid)}`),
    readDoc(ctx, `creators/${encodeURIComponent(uid)}`),
  ]);
  const profile = profileFields ? decodeFields(profileFields) : null;
  const creator = creatorFields ? decodeFields(creatorFields) : null;
  const followersRaw = creator?.profile?.followers;
  return {
    approved: profile?.verificationStatus === 'approved',
    country: typeof profile?.country === 'string' ? profile.country : null,
    niche: typeof profile?.niche === 'string' ? profile.niche : null,
    followers:
      typeof followersRaw === 'number' && Number.isFinite(followersRaw)
        ? followersRaw
        : null,
    profile,
  };
}

/**
 * Eligibility of one creator for one campaign doc (decoded). Reads the
 * private campaignAudience doc only when the campaign is 'selected'.
 */
export async function checkCampaignEligibility(
  ctx: ServerContext,
  uid: string,
  campaignId: string,
  campaign: Record<string, any>,
  subject: Awaited<ReturnType<typeof loadEligibilitySubject>>,
): Promise<EligibilityResult> {
  let selected = false;
  if (campaign.audienceType === 'selected') {
    const audienceFields = await readDoc(
      ctx,
      `campaignAudience/${encodeURIComponent(campaignId)}`,
    );
    const audience = audienceFields ? decodeFields(audienceFields) : null;
    selected =
      Array.isArray(audience?.selectedCreatorIds) &&
      audience.selectedCreatorIds.includes(uid);
  }
  return evaluateEligibilityServer(campaign, { ...subject, selected });
}

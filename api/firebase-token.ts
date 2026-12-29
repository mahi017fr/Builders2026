import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from 'jose';

/**
 * POST /api/firebase-token
 *
 * The bridge between Privy (X login) and Firebase Auth.
 *
 * Why this exists: BUILDERS runs on Firebase Auth + Firestore, and the
 * Firestore rules only trust Firebase Auth tokens. Privy is a separate
 * auth system — its X login gives a Privy user, not a Firebase user.
 * This endpoint verifies the Privy access token, reads the creator's
 * verified X identity from Privy, and mints a Firebase custom token for
 * a stable Firebase UID derived from their Privy DID. The frontend then
 * signs into Firebase with that token, so the creator gets a normal
 * Firebase session (and their X avatar) that works with every rule.
 *
 * No Twitter Developer App is needed for this: Privy manages the X
 * OAuth with its own credentials (default credentials work; the app
 * owner can add their own later in the Privy dashboard).
 *
 * Env vars (Vercel, never in code):
 *   PRIVY_APP_ID            — public App ID from dashboard.privy.io
 *   PRIVY_APP_SECRET        — secret, used to read the user from Privy
 *   FIREBASE_SERVICE_ACCOUNT — the Firebase service-account JSON
 *                             (used only to sign the custom token)
 */

const PRIVY_APP_ID = process.env.PRIVY_APP_ID || '';
const PRIVY_APP_SECRET = process.env.PRIVY_APP_SECRET || '';

function toFullSizeAvatar(url: string): string {
  if (!url) return '';
  const clean = url.replace(/_(normal|bigger|mini|400x400)(\.[a-z]+)(\?.*)?$/i, '$2$3');
  return /^https?:\/\//.test(clean) ? clean : url;
}

// A Privy DID looks like "did:privy:cmabc123...". Firestore document IDs
// and Firebase UIDs only allow [a-zA-Z0-9_-], so ":" becomes "_".
// The result is stable per user, so the same X account always maps to
// the same Firebase UID on every device. Used for brand-new X users who
// have no BUILDERS profile yet.
function firebaseUidForDid(did: string): string {
  return did.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

// Get an OAuth2 access token for the service account (for Firestore
// reads). Retries on the flaky VM proxy; the bridge must not fail a
// sign-in just because one token exchange timed out.
async function getAccessToken(
  serviceAccount: { client_email?: string; private_key?: string; private_key_id?: string },
  attempts = 3
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const key = await importPKCS8(serviceAccount.private_key || '', 'RS256');
  const jwt = await new SignJWT({ scope: 'https://www.googleapis.com/auth/cloud-platform' })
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
      if (!res.ok) throw new Error('token exchange failed: ' + (data.error_description || data.error || res.status));
      return data.access_token as string;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
  throw lastErr;
}

// Find an existing creator profile by X username. Returns the profile's
// document ID — which IS the creator's Firebase UID — or null when there
// is no such profile yet. Used so a creator who already has a BUILDERS
// account (created via Google before, or migrated) keeps that SAME UID
// when they sign in with X, instead of getting a second, empty account.
async function findProfileUidByUsername(
  accessToken: string,
  projectId: string,
  username: string
): Promise<string | null> {
  const res = await fetch(
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'profiles' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'username' },
              op: 'EQUAL',
              value: { stringValue: username },
            },
          },
          limit: 1,
        },
      }),
    }
  );
  if (!res.ok) return null;
  const results = (await res.json()) as Array<{ document?: { name?: string } }>;
  const name = results?.find((r) => r?.document?.name)?.document?.name || '';
  if (!name) return null;
  const parts = name.split('/');
  return parts[parts.length - 1] || null;
}

// Persist the server-verified X account identity into `creators/{uid}`
// (publicly readable, never client-writable per firestore.rules).
// Uses PATCH with updateMask.fieldPaths so existing synced stats
// (followers, following, postsCount, bio, joinedAt, lastGoodAt, etc.)
// are preserved intact. Because creators cannot edit `creators/{uid}`
// from their profile, the leaderboard stays locked to the real X
// account name & username even if they edit their profile settings.
async function upsertCreatorXIdentity(
  accessToken: string,
  projectId: string,
  uid: string,
  identity: { xUsername: string; displayName: string; avatarUrl: string }
): Promise<void> {
  const maskPaths = ['xHandle', 'profile.displayName'];
  const profileFields: Record<string, { stringValue: string }> = {
    displayName: { stringValue: identity.displayName },
  };
  if (identity.avatarUrl) {
    maskPaths.push('profile.avatarUrl');
    profileFields.avatarUrl = { stringValue: identity.avatarUrl };
  }
  const params = maskPaths
    .map((p) => `updateMask.fieldPaths=${encodeURIComponent(p)}`)
    .join('&');
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/creators/${encodeURIComponent(uid)}?${params}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fields: {
        xHandle: { stringValue: identity.xUsername },
        profile: { mapValue: { fields: profileFields } },
      },
    }),
  });
  if (!res.ok) {
    throw new Error(`creators upsert failed: ${res.status}`);
  }
}


// Read one Firestore document's fields via REST (service account).
async function readDocFields(
  accessToken: string,
  projectId: string,
  path: string
): Promise<Record<string, any> | null> {
  const res = await fetch(
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${path}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { fields?: Record<string, any> };
  return data.fields || null;
}

function strField(fields: Record<string, any> | null, name: string): string {
  const v = fields?.[name];
  return typeof v?.stringValue === 'string' ? v.stringValue : '';
}

interface PrivyLinkedAccount {
  type?: string;
  username?: string;
  email?: string;
  name?: string;
  profile_picture_url?: string;
  profilePictureUrl?: string;
  profile_image_url?: string;
  picture?: string;
}

function pickGoogleAccount(user: any): PrivyLinkedAccount | null {
  const accounts: PrivyLinkedAccount[] = Array.isArray(user?.linked_accounts)
    ? user.linked_accounts
    : [];
  return accounts.find((a) => a?.type === 'google_oauth') || null;
}

function pickTwitterAccount(user: any): PrivyLinkedAccount | null {
  const accounts: PrivyLinkedAccount[] = Array.isArray(user?.linked_accounts)
    ? user.linked_accounts
    : [];
  const found =
    accounts.find((a) => a?.type === 'twitter_oauth') ||
    accounts.find((a) => a?.type === 'twitter') ||
    null;
  if (found) return found;
  // Fallbacks: some Privy responses expose the social account at top level.
  if (user?.twitter) return user.twitter as PrivyLinkedAccount;
  return null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT || '';
    if (!PRIVY_APP_ID || !PRIVY_APP_SECRET || !serviceAccountRaw) {
      return res.status(503).json({ error: 'Sign-in with X is not configured yet.' });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const privyAccessToken = typeof body?.privyAccessToken === 'string' ? body.privyAccessToken : '';
    if (!privyAccessToken) {
      return res.status(400).json({ error: 'Missing Privy access token.' });
    }

    // 1. Verify the Privy access token against Privy's JWKS. This proves
    //    the caller really is the Privy user in the token — a forged or
    //    expired token is rejected here.
    const jwks = createRemoteJWKSet(
      new URL(`https://auth.privy.io/api/v1/apps/${PRIVY_APP_ID}/jwks.json`)
    );
    const { payload } = await jwtVerify(privyAccessToken, jwks, {
      issuer: 'privy.io',
      audience: PRIVY_APP_ID,
      algorithms: ['ES256'],
    });
    const did = typeof payload.sub === 'string' ? payload.sub : '';
    if (!did) {
      return res.status(401).json({ error: 'Invalid Privy token.' });
    }

    // 2. Read the authoritative X identity from Privy (server-to-server).
    //    We do NOT trust a handle/avatar sent by the browser — anyone can
    //    edit client code and claim to be another X account. Privy's API
    //    returns the X account that actually completed the OAuth.
    const privyRes = await fetch(
      `https://auth.privy.io/api/v1/users/${encodeURIComponent(did)}`,
      {
        headers: {
          Authorization:
            'Basic ' +
            Buffer.from(`${PRIVY_APP_ID}:${PRIVY_APP_SECRET}`).toString('base64'),
          'privy-app-id': PRIVY_APP_ID,
        },
      }
    );
    if (!privyRes.ok) {
      return res.status(502).json({ error: 'Could not read the X account from Privy.' });
    }
    const privyUser = await privyRes.json();
    const twitter = pickTwitterAccount(privyUser);
    const xUsername = (twitter?.username || '').toLowerCase().replace(/^@/, '');
    const xDisplayName = twitter?.name || xUsername || 'Creator';
    const xAvatarUrl = toFullSizeAvatar(
      twitter?.profile_picture_url ||
        twitter?.profilePictureUrl ||
        twitter?.profile_image_url ||
        twitter?.picture ||
        ''
    );
    const google = pickGoogleAccount(privyUser);
    const googleEmail = (google?.email || '').trim().toLowerCase();
    const googleLinked = Boolean(google && googleEmail);
    if (!xUsername && !googleLinked) {
      return res
        .status(400)
        .json({ error: 'This Privy account has no linked X or Google account.' });
    }

    // 3. Mint a Firebase custom token for the stable UID.
    //    The claims carry the verified X identity into Firebase Auth:
    //    - email: X users have no email, so we use a synthetic address
    //      derived from their verified X handle (the rules only require
    //      a 5-254 char string; it is never used to send mail).
    //    - email_verified: true — the X account IS the verification here.
    //      The Firestore rules require email_verified for the user doc,
    //      the creator application, campaign applications and submissions,
    //      and an X OAuth login is a real verified identity (unlike an
    //      anonymous account). Without this the creator could not apply.
    //    - picture / name: become the Firebase user's photoURL /
    //      displayName, so the X avatar shows everywhere instantly.
    //
    //    UID LINKING: if this X handle already has a BUILDERS profile
    //    (created earlier via Google, or migrated), mint the token for
    //    THAT profile's UID so the creator keeps their existing account,
    //    profile and admin access instead of landing on a second empty
    //    account. For a brand-new X user the UID is derived from the
    //    Privy DID (stable per user). When linking, the token omits the
    //    email claim so the creator's real email is NOT overwritten by
    //    the synthetic {username}@x.privy address.
    const serviceAccount = JSON.parse(serviceAccountRaw) as {
      client_email?: string;
      private_key?: string;
      private_key_id?: string;
      project_id?: string;
    };
    const clientEmail = serviceAccount.client_email || '';
    const privateKey = serviceAccount.private_key || '';
    const privateKeyId = serviceAccount.private_key_id || '';
    if (!clientEmail || !privateKey) {
      return res.status(503).json({ error: 'Sign-in with X is not configured yet.' });
    }

    let uid = firebaseUidForDid(did);
    let linkedToExisting = false;
    const projectId = serviceAccount.project_id || '';
    let accessToken = '';
    try {
      if (projectId) {
        accessToken = await getAccessToken(serviceAccount);
        const existingUid = xUsername ? await findProfileUidByUsername(accessToken, projectId, xUsername) : null;
        if (existingUid && existingUid !== uid) {
          // SECURITY (account takeover): a profile's `username` is
          // chosen by the creator in the Join form, so matching it
          // alone must NEVER hand over that account — anyone could
          // claim a victim's handle as their username (or an X handle
          // could later match the owner's profile username) and the
          // bridge would mint a token for the victim's UID, admin
          // included. Link only when the existing account's
          // SERVER-WRITTEN verified X identity matches: creators/{uid}
          // is writable only by the service account (bridge/sync) and
          // its xHandle comes from a previous verified X login. Staff
          // accounts (admin/moderator/owner email) additionally need
          // the users doc xUsername to match. Otherwise the caller
          // keeps their own DID-derived UID — a fresh account, never
          // someone else's.
          const [creatorFields, userFields, adminFields, moderatorFields] =
            await Promise.all([
              readDocFields(accessToken, projectId, `creators/${existingUid}`),
              readDocFields(accessToken, projectId, `users/${existingUid}`),
              readDocFields(accessToken, projectId, `admins/${existingUid}`),
              readDocFields(accessToken, projectId, `moderatorProfiles/${existingUid}`),
            ]);
          const verifiedHandle = strField(creatorFields, 'xHandle').toLowerCase().replace(/^@/, '');
          const userHandle = strField(userFields, 'xUsername').toLowerCase().replace(/^@/, '');
          const role = strField(userFields, 'role');
          const accountEmail = strField(userFields, 'email').toLowerCase();
          const isStaffAccount =
            (role !== '' && role !== 'creator') ||
            adminFields !== null ||
            moderatorFields !== null ||
            accountEmail === 'mahimahi2009ma@gmail.com';
          const identityMatches = verifiedHandle !== '' && verifiedHandle === xUsername;
          if (identityMatches && (!isStaffAccount || userHandle === xUsername)) {
            uid = existingUid;
            linkedToExisting = true;
          } else {
            console.error(
              'firebase-token: refused username-only link to existing UID (identity not server-verified)'
            );
          }
        } else if (existingUid) {
          linkedToExisting = true;
        }
      }
    } catch (e) {
      // A failed lookup must never block sign-in: fall back to the
      // DID-derived UID (the creator gets a fresh account instead of
      // an error, and can be linked manually later).
      console.error('firebase-token profile lookup failed:', e instanceof Error ? e.message : e);
    }

    // Lock the verified X name, handle, and avatar onto `creators/{uid}`
    // so public leaderboards always display the X login identity even
    // if the creator edits their displayName/xUrl in profile settings.
    if (projectId && accessToken && xUsername) {
      try {
        await upsertCreatorXIdentity(accessToken, projectId, uid, {
          xUsername,
          displayName: xDisplayName,
          avatarUrl: xAvatarUrl,
        });
      } catch (e) {
        console.error('firebase-token creators upsert failed:', e instanceof Error ? e.message : e);
      }
    }
    const now = Math.floor(Date.now() / 1000);
    const key = await importPKCS8(privateKey, 'RS256');
    const needsXLink = !xUsername;
    const claims: Record<string, unknown> = {
      email_verified: true,
      // Google-only: Google display name, and NO picture claim — the
      // creator avatar must only ever come from X, never a Gmail photo.
      name: needsXLink ? google?.name || 'Creator' : xDisplayName,
      provider: 'privy',
      privyDid: did,
      xUsername,
      needsXLink,
      googleLinked,
    };
    if (!needsXLink && xAvatarUrl) claims.picture = xAvatarUrl;
    // Email claim: a linked Google email is real and verified, so use
    // it. X-only new users keep the synthetic {username}@x.privy.
    // Linked-to-existing-profile users: omit email so the profile's
    // existing real email is never overwritten.
    if (!linkedToExisting) {
      claims.email = googleLinked ? googleEmail : `${xUsername}@x.privy`;
    }
    const firebaseToken = await new SignJWT({
      uid,
      claims,
    })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT', kid: privateKeyId })
      .setIssuedAt(now)
      .setIssuer(clientEmail)
      .setSubject(clientEmail)
      .setAudience('https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit')
      .setExpirationTime(now + 3600)
      .sign(key);

    return res.status(200).json({
      firebaseToken,
      uid,
      xUsername,
      xAvatarUrl: needsXLink ? '' : xAvatarUrl,
      displayName: needsXLink ? google?.name || 'Creator' : xDisplayName,
      needsXLink,
      googleLinked,
      googleEmail: googleLinked ? googleEmail : '',
    });
  } catch (err) {
    console.error('firebase-token bridge error:', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
}

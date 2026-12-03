/**
 * Privy (X login) configuration + the token-exchange helper.
 *
 * How X sign-in works here (no Twitter Developer App needed):
 *   1. The creator clicks "Continue with X" -> Privy runs the X OAuth
 *      with Privy's own credentials (dashboard.privy.io, X enabled).
 *   2. Privy returns an access token (a JWT for that creator).
 *   3. The browser sends the token to /api/firebase-token, which verifies
 *      it against Privy's JWKS, reads the creator's verified X identity
 *      from Privy, and mints a Firebase custom token for a stable UID
 *      derived from their Privy DID.
 *   4. The browser signs into Firebase with that custom token, so the
 *      creator gets a normal Firebase session (and their X avatar) that
 *      works with every Firestore rule.
 *
 * The Privy App ID is public (it ships in the client bundle). It is set in
 * Vercel as VITE_PRIVY_APP_ID, and also hardcoded below as a fallback so
 * the X button works even if the env var is not picked up at build time.
 * PRIVY_X_ENABLED is false until then, so the X button stays hidden and
 * the site behaves exactly as before.
 */

export const PRIVY_APP_ID: string =
  (import.meta as any)?.env?.VITE_PRIVY_APP_ID ||
  'cmx7jtk0e00cf0gl22kby48bj';

export const PRIVY_X_ENABLED = PRIVY_APP_ID.length > 0;

export interface FirebaseTokenExchange {
  firebaseToken: string;
  uid: string;
  xUsername: string;
  xAvatarUrl: string;
  displayName: string;
}

/** Send a verified Privy access token to the bridge and get a Firebase custom token back. */
export async function exchangePrivyTokenForFirebase(
  privyAccessToken: string
): Promise<FirebaseTokenExchange> {
  const res = await fetch('/api/firebase-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ privyAccessToken }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string' && data.error
        ? data.error
        : 'X sign-in failed. Please try again.'
    );
  }
  return data as FirebaseTokenExchange;
}
